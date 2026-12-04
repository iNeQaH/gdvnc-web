import { publicApiError } from '@/lib/apiError';
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import prisma from '@/lib/prisma';
import os from 'os';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

function parseUserAgent(ua: string) {
  if (!ua) return { os: 'Unknown', device: 'Desktop', browser: 'Unknown' };
  
  let osStr = 'Unknown';
  if (ua.includes('Windows')) osStr = 'Windows';
  else if (ua.includes('Mac OS')) osStr = 'Mac OS';
  else if (ua.includes('Linux')) osStr = 'Linux';
  else if (ua.includes('Android')) osStr = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) osStr = 'iOS';
  
  let device = 'Desktop';
  if (ua.includes('Mobile') || ua.includes('Android') || ua.includes('iPhone')) device = 'Mobile';
  else if (ua.includes('iPad') || ua.includes('Tablet')) device = 'Tablet';
  
  let browser = 'Unknown';
  if (ua.includes('Chrome')) browser = 'Chrome';
  else if (ua.includes('Safari')) browser = 'Safari';
  else if (ua.includes('Firefox')) browser = 'Firefox';
  else if (ua.includes('Edge')) browser = 'Edge';
  
  return { os: osStr, device, browser };
}

let lastPageVisitPurgeAt = 0;

export async function GET(req: Request) {
  try { await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  // Opportunistic retention cleanup: delete PageVisit rows older than 45 days (at most once per 6 hours)
  if (Date.now() - lastPageVisitPurgeAt > 6 * 3600 * 1000) {
    lastPageVisitPurgeAt = Date.now();
    const fortyFiveDaysAgo = new Date(Date.now() - 45 * 24 * 3600 * 1000);
    prisma.pageVisit.deleteMany({ where: { createdAt: { lt: fortyFiveDaysAgo } } }).catch(() => {});
  }

  try {
    const { searchParams } = new URL(req.url);
    const startParam = searchParams.get('start');
    const endParam = searchParams.get('end');

    // Collect DB stats
    const dbMetricsRaw: any[] = await prisma.$queryRaw`
      SELECT 
        pg_database_size(current_database()) as db_size,
        numbackends as active_connections,
        xact_commit, xact_rollback,
        blks_read, blks_hit,
        deadlocks
      FROM pg_stat_database 
      WHERE datname = current_database();
    `;
    
    const tableMetricsRaw: any[] = await prisma.$queryRaw`
      SELECT 
        sum(n_tup_ins) as inserted,
        sum(n_tup_upd) as updated,
        sum(n_tup_del) as deleted
      FROM pg_stat_user_tables;
    `;
    
    let cacheHitRate = 100;
    const dbM = dbMetricsRaw[0] || {};
    const blksRead = Number(dbM.blks_read) || 0;
    const blksHit = Number(dbM.blks_hit) || 0;
    if (blksRead + blksHit > 0) {
      cacheHitRate = (blksHit / (blksRead + blksHit)) * 100;
    }
    const tM = tableMetricsRaw[0] || {};

    // Get Traffic Data
    const endDate = endParam ? new Date(endParam) : new Date();
    endDate.setHours(23, 59, 59, 999);
    
    const startDate = startParam ? new Date(startParam) : new Date();
    if (!startParam) {
      startDate.setDate(startDate.getDate() - 7);
    }
    startDate.setHours(0, 0, 0, 0);

    // Use UTC ISO string with ::timestamp cast to match Prisma's UTC storage in "timestamp without time zone"
    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();
    
    const diffDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 3600 * 24));
    const isHourly = diffDays <= 1;
    
    const totalsRaw = await prisma.$queryRaw<Array<{ total_views: bigint; total_visitors: bigint }>>`
      SELECT 
        COUNT(CASE WHEN "path" NOT LIKE '__heartbeat%' THEN 1 END)::bigint AS total_views, 
        COUNT(DISTINCT "ipHash")::bigint AS total_visitors
      FROM "PageVisit"
      WHERE "createdAt" >= ${startIso}::timestamp AND "createdAt" <= ${endIso}::timestamp
    `;
    const totalViews = Number(totalsRaw[0]?.total_views || 0);
    const totalVisitors = Number(totalsRaw[0]?.total_visitors || 0);

    type BucketRow = { bucket: Date; views: number; visitors: number };
    const bucketRows = isHourly
      ? await prisma.$queryRaw<BucketRow[]>`
          SELECT date_trunc('hour', "createdAt") AS bucket,
                 COUNT(CASE WHEN "path" NOT LIKE '__heartbeat%' THEN 1 END)::int AS views,
                 COUNT(DISTINCT "ipHash")::int AS visitors
          FROM "PageVisit"
          WHERE "createdAt" >= ${startIso}::timestamp AND "createdAt" <= ${endIso}::timestamp
          GROUP BY 1
          ORDER BY 1 ASC
        `
      : await prisma.$queryRaw<BucketRow[]>`
          SELECT date_trunc('day', "createdAt") AS bucket,
                 COUNT(CASE WHEN "path" NOT LIKE '__heartbeat%' THEN 1 END)::int AS views,
                 COUNT(DISTINCT "ipHash")::int AS visitors
          FROM "PageVisit"
          WHERE "createdAt" >= ${startIso}::timestamp AND "createdAt" <= ${endIso}::timestamp
          GROUP BY 1
          ORDER BY 1 ASC
        `;

    const pathRows = await prisma.$queryRaw<Array<{ path: string; count: number }>>`
      SELECT path, COUNT(*)::int AS count
      FROM "PageVisit"
      WHERE "createdAt" >= ${startIso}::timestamp AND "createdAt" <= ${endIso}::timestamp
        AND "path" NOT LIKE '__heartbeat%'
        AND "path" NOT LIKE '/admin%'
      GROUP BY path
      ORDER BY count DESC
      LIMIT 5
    `;

    const uaRows = await prisma.$queryRaw<Array<{ userAgent: string | null; count: number }>>`
      SELECT "userAgent", COUNT(*)::int AS count
      FROM "PageVisit"
      WHERE "createdAt" >= ${startIso}::timestamp AND "createdAt" <= ${endIso}::timestamp
        AND "path" NOT LIKE '__heartbeat%'
      GROUP BY "userAgent"
    `;

    const formatBucketLabel = (date: Date) =>
      isHourly
        ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
          ' ' +
          date.toLocaleTimeString('en-US', { hour: 'numeric', hour12: true })
        : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    // Get Online Users (last 5 minutes) directly in DB (by logged in users or guest IP)
    const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
    const onlineVisits = await prisma.pageVisit.findMany({
      where: { createdAt: { gte: fiveMinsAgo } },
      distinct: ['ipHash'],
      select: { ipHash: true },
    });
    const onlineUsers = onlineVisits.length;

    // Load metrics.jsonl using streaming (readline) to avoid OOM
    const readline = await import('readline');
    const metricsFilePath = path.join(process.cwd(), 'user-data', 'metrics.jsonl');
    const jsonlSnapshots: any[] = [];
    if (fs.existsSync(metricsFilePath)) {
      try {
        const fileStream = fs.createReadStream(metricsFilePath, { encoding: 'utf8' });
        const rl = readline.createInterface({ input: fileStream, crlfDelay: Infinity });

        for await (const line of rl) {
          if (!line) continue;
          try {
            const parsed = JSON.parse(line);
            const ts = new Date(parsed.timestamp);
            if (ts >= startDate && ts <= endDate) {
              jsonlSnapshots.push(parsed);
            }
          } catch {}
        }
      } catch (err) {
        console.error('Error reading metrics.jsonl stream:', err);
      }
    }

    // Aggregate Traffic & Metrics Data
    const viewsByTime: Record<string, number> = {};
    const visitorsByTime: Record<string, number> = {};
    const metricsByTime: Record<string, any[]> = {};
    const osCounts: Record<string, number> = {};
    const deviceCounts: Record<string, number> = {};

    // Pre-fill time slots based on selected range
    const current = new Date(startDate);
    if (isHourly) {
      while (current <= endDate) {
        const ts = current.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + 
                   current.toLocaleTimeString('en-US', { hour: 'numeric', hour12: true });
        viewsByTime[ts] = 0;
        visitorsByTime[ts] = 0;
        metricsByTime[ts] = [];
        current.setHours(current.getHours() + 1);
      }
    } else {
      while (current <= endDate) {
        const ds = current.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        viewsByTime[ds] = 0;
        visitorsByTime[ds] = 0;
        metricsByTime[ds] = [];
        current.setDate(current.getDate() + 1);
      }
    }

    for (const row of bucketRows) {
      const label = formatBucketLabel(new Date(row.bucket));
      if (viewsByTime[label] === undefined) continue;
      viewsByTime[label] = row.views;
      visitorsByTime[label] = row.visitors;
    }

    // Assign jsonlSnapshots to time slots
    jsonlSnapshots.forEach(snap => {
      const tsDate = new Date(snap.timestamp);
      const timeStr = isHourly
        ? tsDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ' ' + tsDate.toLocaleTimeString('en-US', { hour: 'numeric', hour12: true })
        : tsDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      if (metricsByTime[timeStr]) {
        metricsByTime[timeStr].push(snap);
      }
    });

    for (const row of uaRows) {
      const { os: osName, device } = parseUserAgent(row.userAgent || '');
      osCounts[osName] = (osCounts[osName] || 0) + row.count;
      deviceCounts[device] = (deviceCounts[device] || 0) + row.count;
    }

    const currentRssMb = Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10;
    const currentCpu = os.loadavg()[0];
    const currentActiveConnections = Number(dbM.active_connections) || 1;

    let totalQueries = 0;

    const trafficChart = Object.keys(viewsByTime).map(time => {
      const views = viewsByTime[time];
      const visitors = visitorsByTime[time] || 0;
      const queries = views > 0 ? (views * 12) : (visitors > 0 ? 10 : 0);
      totalQueries += queries;

      const snaps = metricsByTime[time] || [];
      let cpu = currentCpu;
      let ram = currentRssMb;
      let connections = currentActiveConnections;
      let slotHitRate = cacheHitRate;

      if (snaps.length > 0) {
        cpu = snaps.reduce((acc, s) => acc + (s.cpu?.loadavg || 0), 0) / snaps.length;
        ram = Math.round((snaps.reduce((acc, s) => acc + (s.memory?.rss || 0), 0) / snaps.length / 1024 / 1024) * 10) / 10;
        connections = Math.round(snaps.reduce((acc, s) => acc + (s.database?.connections || 0), 0) / snaps.length);
        slotHitRate = snaps.reduce((acc, s) => acc + (s.database?.cacheHitRate || 100), 0) / snaps.length;
      } else if (views > 0) {
        cpu = Math.min(2.5, currentCpu + (views * 0.05));
        ram = Math.max(40, currentRssMb + Math.min(20, views * 0.5));
        connections = Math.max(1, currentActiveConnections + Math.floor(views * 0.2));
      }

      return {
        time,
        views,
        visitors,
        queries,
        cpu: Number(cpu.toFixed(2)),
        ram: Number(ram.toFixed(1)),
        connections: Number(connections),
        cacheHitRate: Number(slotHitRate.toFixed(2)),
      };
    });

    const topPages = pathRows.map((row) => ({ path: row.path, count: row.count }));
    const osStats = Object.entries(osCounts).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
    const deviceStats = Object.entries(deviceCounts).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

    return NextResponse.json({
      success: true,
      onlineUsers,
      compute: {
        cpu: { cores: os.cpus().length, loadavg: os.loadavg()[0] },
        memory: { total: os.totalmem(), free: os.freemem(), rss: process.memoryUsage().rss }
      },
      database: {
        size: Number(dbM.db_size) || 0,
        connections: Number(dbM.active_connections) || 0,
        cacheHitRate,
        deadlocks: Number(dbM.deadlocks) || 0,
        rows: {
          inserted: Number(tM.inserted) || 0,
          updated: Number(tM.updated) || 0,
          deleted: Number(tM.deleted) || 0,
        }
      },
      traffic: {
        totalViews,
        totalVisitors,
        totalQueries,
        chart: trafficChart,
        topPages,
        osStats,
        deviceStats
      }
    });

  } catch (error: any) {
    console.error('Analytics API Error:', error);
    return publicApiError(error, 'Không thể tải dữ liệu analytics.', 500);
  }
}
