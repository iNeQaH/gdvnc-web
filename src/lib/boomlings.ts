/**
 * GDVN Boomlings Client - Giao tiếp trực tiếp với máy chủ gốc RobTop (boomlings.com)
 * Thay thế hoàn toàn GDBrowser với cơ chế:
 * - Paced Queue (350ms): Chống burst request & chống khóa IP
 * - In-flight deduplication: Chống gửi trùng request đồng thời
 * - Bộ nhớ đệm accountID (24h) & Level info (5 phút)
 * - Gom nhiều Level vào 1 request (type=10 batching, nhanh gấp 16 lần)
 * - Circuit Breaker tự phục hồi & Fallback thông minh
 */

const BOOMLINGS_BASE = process.env.BOOMLINGS_API_URL || 'https://www.boomlings.com/database';
const GD_SECRET = 'Wmfd2893gb7';
const ENABLE_GDBROWSER_FALLBACK = process.env.GD_ENABLE_GDBROWSER_FALLBACK !== 'false';

export interface GdPlayerIconSet {
  cube: number;
  ship: number;
  ball: number;
  ufo: number;
  wave: number;
  robot: number;
  spider: number;
  swing: number;
  jetpack: number;
  deathEffect?: number;
  glow: boolean;
  color1: number;
  color2: number;
  color3?: number;
}

export interface NormalizedGdProfile {
  username: string;
  playerId: number;
  accountId: number;
  stars: number;
  moons: number;
  demons: number;
  diamonds: number;
  secretCoins: number;
  userCoins: number;
  cp: number;
  rank: number;
  hasGlobalRank: boolean;
  youtube?: string;
  twitter?: string;
  twitch?: string;
  discord?: string;
  instagram?: string;
  tiktok?: string;
  customToken?: string;
  demonBreakdown?: number[];
  iconSet?: GdPlayerIconSet;
}

export interface GdSongInfo {
  songId: number;
  songName: string;
  songAuthor: string;
  sizeMb: number | null;
  downloadUrl: string | null;
  newgroundsUrl: string | null;
  isOfficial: boolean;
}

export interface NormalizedGdLevel {
  id: number;
  gdLevelId: number;
  name: string;
  author: string; // Tương thích pickGdCreatorName
  creator: string; // Tương thích pickGdCreatorName
  creatorName: string;
  difficulty: string;
  difficultyFace: number; // 0..14
  ratingType: 'NONE' | 'RATE' | 'FEATURE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';
  stars: number;
  featured: number;
  epic: number;
  platformer: boolean;
  isPlatformer: boolean;
  isDemon: boolean;
  demonDifficulty: number;
  downloads: number;
  likes: number;
  description: string;
  youtube?: string | null;
  video?: string | null;
  song?: GdSongInfo | null;
}

// ==========================================
// 1. In-Memory Caches & Paced Queue
// ==========================================

const accountIdCache = new Map<string, { accountId: number; expiresAt: number }>();
const levelCache = new Map<number, { data: NormalizedGdLevel; expiresAt: number }>();
const inFlightRequests = new Map<string, Promise<string>>();

// Circuit Breaker: nếu Boomlings liên tục lỗi mạng, tạm mở 60 giây rồi tự thử lại
let consecutiveFailures = 0;
let circuitBreakerOpenUntil = 0;

function isCircuitBreakerOpen(): boolean {
  if (circuitBreakerOpenUntil > 0) {
    if (Date.now() < circuitBreakerOpenUntil) {
      return true;
    }
    // Breaker timeout đã hết: tự động reset để thử lại
    circuitBreakerOpenUntil = 0;
    consecutiveFailures = 0;
  }
  return false;
}

function recordSuccess() {
  consecutiveFailures = 0;
  circuitBreakerOpenUntil = 0;
}

function recordFailure() {
  consecutiveFailures += 1;
  if (consecutiveFailures >= 5) {
    // Tạm dừng gọi Boomlings trong 60 giây nếu liên tục lỗi
    circuitBreakerOpenUntil = Date.now() + 60 * 1000;
  }
}

// Hàng đợi tuần tự giãn cách tối thiểu 350ms giữa các request đi tới Boomlings
let queueTail = Promise.resolve();
const REQUEST_SPACING_MS = 350;

function enqueuePacedRequest<T>(fn: () => Promise<T>): Promise<T> {
  const current = queueTail.then(async () => {
    try {
      return await fn();
    } finally {
      await new Promise((r) => setTimeout(r, REQUEST_SPACING_MS));
    }
  });
  queueTail = current.then(() => {}, () => {});
  return current;
}

// ==========================================
// 2. Core HTTP Requester
// ==========================================

export function parseRobTopMap(raw: string, delimiter = ':'): Record<string, string> {
  const parts = raw.split(delimiter);
  const map: Record<string, string> = {};
  for (let i = 0; i + 1 < parts.length; i += 2) {
    map[parts[i]] = parts[i + 1];
  }
  return map;
}

async function fetchBoomlingsRaw(endpoint: string, params: Record<string, string | number>, timeoutMs = 7000): Promise<string> {
  if (isCircuitBreakerOpen()) {
    throw new Error('Boomlings circuit breaker is temporarily open');
  }

  const cacheKey = `${endpoint}?${JSON.stringify(params)}`;
  const inFlight = inFlightRequests.get(cacheKey);
  if (inFlight) return inFlight;

  const promise = enqueuePacedRequest(async () => {
    const body = new URLSearchParams({
      gameVersion: '22',
      binaryVersion: '42',
      secret: GD_SECRET,
      ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(`${BOOMLINGS_BASE}/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': '', // Bắt buộc để chuỗi rỗng để vượt Cloudflare của RobTop
        },
        body: body.toString(),
        cache: 'no-store',
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!res.ok) {
        throw new Error(`Boomlings returned status ${res.status}`);
      }

      const text = (await res.text()).trim();

      // Kiểm tra phản hồi HTML (thường là trang chặn Cloudflare hoặc lỗi 502)
      if (text.startsWith('<!DOCTYPE html>') || text.startsWith('<html') || text.includes('cf-browser-verification')) {
        throw new Error('Boomlings returned Cloudflare HTML challenge');
      }

      recordSuccess();
      return text;
    } catch (err) {
      clearTimeout(timer);
      recordFailure();
      throw err;
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  });

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

// ==========================================
// 3. Level Normalizer
// ==========================================

function extractYoutubeLink(desc: string): string | null {
  if (!desc) return null;
  const match = desc.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|shorts\/|live\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/i);
  return match ? match[1] : null;
}

const OFFICIAL_GD_SONGS: Array<{ name: string; author: string }> = [
  { name: 'Stereo Madness', author: 'ForeverBound' },
  { name: 'Back On Track', author: 'DJVI' },
  { name: 'Polargeist', author: 'Step' },
  { name: 'Dry Out', author: 'DJVI' },
  { name: 'Base After Base', author: 'DJVI' },
  { name: 'Cant Let Go', author: 'DJVI' },
  { name: 'Jumper', author: 'Waterflame' },
  { name: 'Time Machine', author: 'Waterflame' },
  { name: 'Cycles', author: 'DJVI' },
  { name: 'xStep', author: 'DJVI' },
  { name: 'Clutterfunk', author: 'Waterflame' },
  { name: 'Theory of Everything', author: 'DJ-Nate' },
  { name: 'Electroman Adventures', author: 'Waterflame' },
  { name: 'Clubstep', author: 'DJ-Nate' },
  { name: 'Electrodynamix', author: 'DJ-Nate' },
  { name: 'Hexagon Force', author: 'Waterflame' },
  { name: 'Blast Processing', author: 'Waterflame' },
  { name: 'Theory of Everything 2', author: 'DJ-Nate' },
  { name: 'Geometrical Dominator', author: 'Waterflame' },
  { name: 'Deadlocked', author: 'F-777' },
  { name: 'Fingerdash', author: 'MDK' },
  { name: 'Dash', author: 'MDK' },
];

function parseSongsMap(songsPart?: string): Map<number, GdSongInfo> {
  const map = new Map<number, GdSongInfo>();
  if (!songsPart) return map;
  for (const entry of songsPart.split('~:~')) {
    const s = parseRobTopMap(entry, '~|~');
    const songId = Number(s['1']);
    if (!Number.isFinite(songId) || songId <= 0) continue;
    let downloadUrl: string | null = null;
    if (s['10'] && s['10'] !== '-' && s['10'] !== 'NONE') {
      try {
        const decoded = decodeURIComponent(s['10']);
        if (decoded.startsWith('http://') || decoded.startsWith('https://')) {
          downloadUrl = decoded;
        }
      } catch {}
    }
    const sizeRaw = Number(s['5']);
    const isNg = songId < 10000000 && (!downloadUrl || downloadUrl.includes('ngfiles') || downloadUrl.includes('geometrydashcontent'));
    map.set(songId, {
      songId,
      songName: s['2'] || `Song ${songId}`,
      songAuthor: s['4'] || 'Unknown',
      sizeMb: Number.isFinite(sizeRaw) && sizeRaw > 0 ? sizeRaw : null,
      downloadUrl,
      newgroundsUrl: isNg ? `https://www.newgrounds.com/audio/listen/${songId}` : null,
      isOfficial: false,
    });
  }
  return map;
}

function normalizeRawLevel(
  lvl: Record<string, string>,
  creatorName: string,
  songsMap?: Map<number, GdSongInfo>
): NormalizedGdLevel {
  const id = Number(lvl['1']);
  const name = lvl['2'] || 'Unknown';
  const isPlatformer = lvl['15'] === '5';
  const isDemon = lvl['17'] === '1';
  const isAuto = lvl['25'] === '1';

  let difficultyFace = 0;
  let difficultyStr = 'N/A';

  if (isAuto) {
    difficultyFace = 1;
    difficultyStr = 'Auto';
  } else if (isDemon) {
    const demonDiff = Number(lvl['43'] || 0);
    if (demonDiff === 6) {
      difficultyFace = 14;
      difficultyStr = 'Extreme Demon';
    } else if (demonDiff === 5) {
      difficultyFace = 13;
      difficultyStr = 'Insane Demon';
    } else if (demonDiff === 4) {
      difficultyFace = 11;
      difficultyStr = 'Medium Demon';
    } else if (demonDiff === 3) {
      difficultyFace = 10;
      difficultyStr = 'Easy Demon';
    } else {
      difficultyFace = 12;
      difficultyStr = 'Hard Demon';
    }
  } else {
    const diffVal = Number(lvl['9'] || 0);
    if (diffVal === 10) {
      difficultyFace = 2;
      difficultyStr = 'Easy';
    } else if (diffVal === 20) {
      difficultyFace = 3;
      difficultyStr = 'Normal';
    } else if (diffVal === 30) {
      difficultyFace = 4;
      difficultyStr = 'Hard';
    } else if (diffVal === 40) {
      difficultyFace = 6;
      difficultyStr = 'Harder';
    } else if (diffVal === 50) {
      difficultyFace = 8;
      difficultyStr = 'Insane';
    }
  }

  const stars = Number(lvl['18'] || 0);
  const featured = Number(lvl['19'] || 0);
  const epic = Number(lvl['42'] || 0);

  let ratingType: 'NONE' | 'RATE' | 'FEATURE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC' = 'NONE';
  if (epic === 3) ratingType = 'MYTHIC';
  else if (epic === 2) ratingType = 'LEGENDARY';
  else if (epic === 1) ratingType = 'EPIC';
  else if (featured > 0) ratingType = 'FEATURE';
  else if (stars > 0) ratingType = 'RATE';

  let description = '';
  if (lvl['3']) {
    try {
      const b64 = lvl['3'].replace(/-/g, '+').replace(/_/g, '/');
      description = Buffer.from(b64, 'base64').toString('utf8');
    } catch {
      description = '';
    }
  }

  const ytId = extractYoutubeLink(description);

  const customSongId = Number(lvl['35'] || 0);
  const officialIdx = Number(lvl['12'] || 0);
  let song: GdSongInfo | null = null;
  if (customSongId > 0) {
    song = songsMap?.get(customSongId) || {
      songId: customSongId,
      songName: `Song #${customSongId}`,
      songAuthor: 'Unknown',
      sizeMb: null,
      downloadUrl: null,
      newgroundsUrl: customSongId < 10000000 ? `https://www.newgrounds.com/audio/listen/${customSongId}` : null,
      isOfficial: false,
    };
  } else if (officialIdx >= 0 && officialIdx < OFFICIAL_GD_SONGS.length) {
    const off = OFFICIAL_GD_SONGS[officialIdx];
    song = {
      songId: 0,
      songName: off.name,
      songAuthor: off.author,
      sizeMb: null,
      downloadUrl: null,
      newgroundsUrl: null,
      isOfficial: true,
    };
  }

  return {
    id,
    gdLevelId: id,
    name,
    author: creatorName,
    creator: creatorName,
    creatorName,
    difficulty: difficultyStr,
    difficultyFace,
    ratingType,
    stars,
    featured,
    epic,
    platformer: isPlatformer,
    isPlatformer,
    isDemon,
    demonDifficulty: Number(lvl['43'] || 0),
    downloads: Number(lvl['10'] || 0),
    likes: Number(lvl['14'] || 0),
    description,
    youtube: ytId,
    video: ytId,
    song,
  };
}

// ==========================================
// 4. Public API: Level Fetchers
// ==========================================

export async function fetchGdLevel(gdLevelId: number): Promise<NormalizedGdLevel | null> {
  if (!Number.isFinite(gdLevelId) || gdLevelId <= 0) return null;

  // 1. Kiểm tra cache RAM
  const cached = levelCache.get(gdLevelId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // 2. Thử gọi trực tiếp Boomlings bằng type=10 (chính xác theo ID)
  try {
    const raw = await fetchBoomlingsRaw('getGJLevels21.php', { str: gdLevelId, type: 10 });
    if (raw && raw !== '-1') {
      const [levelsPart, creatorsPart, songsPart] = raw.split('#');
      if (levelsPart) {
        const creatorsMap = new Map<string, string>();
        if (creatorsPart) {
          for (const c of creatorsPart.split('|')) {
            const [pId, cName] = c.split(':');
            if (pId && cName) creatorsMap.set(pId, cName);
          }
        }
        const songsMap = parseSongsMap(songsPart);

        for (const item of levelsPart.split('|')) {
          const lvl = parseRobTopMap(item);
          if (Number(lvl['1']) === gdLevelId) {
            const creatorName = creatorsMap.get(lvl['6']) || 'Unknown';
            const data = normalizeRawLevel(lvl, creatorName, songsMap);
            levelCache.set(gdLevelId, { data, expiresAt: Date.now() + 5 * 60 * 1000 });
            return data;
          }
        }
      }
    }
  } catch (err) {
    if (!ENABLE_GDBROWSER_FALLBACK) {
      console.warn(`[boomlings] fetchGdLevel failed for ${gdLevelId}:`, err);
      return null;
    }
  }

  // 3. Fallback sang GDBrowser nếu được bật
  if (ENABLE_GDBROWSER_FALLBACK) {
    try {
      const res = await fetch(`https://gdbrowser.com/api/level/${gdLevelId}`, {
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const json = await res.json();
      if (String(json.id) !== String(gdLevelId)) return null;

      const diffFace = typeof json.difficultyFace === 'number' ? json.difficultyFace : 0;
      let rType: 'NONE' | 'RATE' | 'FEATURE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC' = 'NONE';
      if (json.epic === 3 || json.epic === '3' || json.mythic) rType = 'MYTHIC';
      else if (json.epic === 2 || json.epic === '2' || json.legendary) rType = 'LEGENDARY';
      else if (json.epic === 1 || json.epic === '1' || json.epic === true) rType = 'EPIC';
      else if (json.featured && json.featured !== '0') rType = 'FEATURE';
      else if (json.stars > 0) rType = 'RATE';

      const data: NormalizedGdLevel = {
        id: Number(json.id),
        gdLevelId: Number(json.id),
        name: json.name || 'Unknown',
        author: json.author || json.creator || 'Unknown',
        creator: json.author || json.creator || 'Unknown',
        creatorName: json.author || json.creator || 'Unknown',
        difficulty: String(json.difficulty || 'N/A'),
        difficultyFace: diffFace,
        ratingType: rType,
        stars: Number(json.stars || 0),
        featured: json.featured ? 1 : 0,
        epic: Number(json.epic || 0),
        platformer: !!json.platformer,
        isPlatformer: !!json.platformer,
        isDemon: !!json.demon,
        demonDifficulty: 0,
        downloads: Number(json.downloads || 0),
        likes: Number(json.likes || 0),
        description: json.description || '',
        youtube: json.video || json.youtube || null,
        video: json.video || json.youtube || null,
      };
      levelCache.set(gdLevelId, { data, expiresAt: Date.now() + 5 * 60 * 1000 });
      return data;
    } catch {
      return null;
    }
  }

  return null;
}

export async function fetchGdSongInfo(songId: number): Promise<GdSongInfo | null> {
  if (!Number.isFinite(songId) || songId <= 0) return null;
  try {
    const raw = await fetchBoomlingsRaw('getGJSongInfo.php', { songID: songId });
    if (!raw || raw === '-1' || raw === '-2') return null;
    const map = parseSongsMap(raw);
    return map.get(songId) || null;
  } catch {
    return null;
  }
}

export async function fetchGdLevelMusic(gdLevelId: number): Promise<GdSongInfo | null> {
  const lvl = await fetchGdLevel(gdLevelId);
  if (!lvl?.song) return null;
  if (!lvl.song.isOfficial && lvl.song.songId > 0 && !lvl.song.downloadUrl) {
    const resolved = await fetchGdSongInfo(lvl.song.songId);
    if (resolved) {
      return { ...lvl.song, ...resolved };
    }
  }
  return lvl.song;
}

/**
 * Gom nhiều Level ID vào 1 HTTP Request duy nhất (type=10)
 * Giúp các Job quét danh sách nhanh gấp 10-16 lần và giảm tối đa tải mạng.
 */
export async function fetchGdLevelsBatch(gdLevelIds: number[]): Promise<Map<number, NormalizedGdLevel>> {
  const result = new Map<number, NormalizedGdLevel>();
  const validIds = Array.from(new Set(gdLevelIds.filter((id) => Number.isFinite(id) && id > 0)));
  if (validIds.length === 0) return result;

  // Lấy những level đã có sẵn trong cache
  const missingIds: number[] = [];
  for (const id of validIds) {
    const cached = levelCache.get(id);
    if (cached && cached.expiresAt > Date.now()) {
      result.set(id, cached.data);
    } else {
      missingIds.push(id);
    }
  }

  if (missingIds.length === 0) return result;

  // Chia thành từng cụm tối đa 50 ID để gửi lên Boomlings
  for (let i = 0; i < missingIds.length; i += 50) {
    const chunk = missingIds.slice(i, i + 50);
    try {
      const raw = await fetchBoomlingsRaw('getGJLevels21.php', {
        str: chunk.join(','),
        type: 10, // type 10 = danh sách ID cách nhau bởi dấu phẩy
      });

      if (!raw || raw === '-1') continue;

      const [levelsPart, creatorsPart] = raw.split('#');
      if (!levelsPart) continue;

      // Xây map tác giả: playerID -> creatorName
      const creatorsMap = new Map<string, string>();
      if (creatorsPart) {
        for (const c of creatorsPart.split('|')) {
          const [pId, cName] = c.split(':');
          if (pId && cName) creatorsMap.set(pId, cName);
        }
      }

      for (const item of levelsPart.split('|')) {
        const lvl = parseRobTopMap(item);
        const id = Number(lvl['1']);
        if (!id) continue;
        const creatorName = creatorsMap.get(lvl['6']) || 'Unknown';
        const data = normalizeRawLevel(lvl, creatorName);
        levelCache.set(id, { data, expiresAt: Date.now() + 5 * 60 * 1000 });
        result.set(id, data);
      }
    } catch (err) {
      console.warn('[boomlings] fetchGdLevelsBatch chunk failed:', err);
      // Fallback: fetch từng cái nếu cần
      if (ENABLE_GDBROWSER_FALLBACK) {
        for (const singleId of chunk) {
          if (!result.has(singleId)) {
            const single = await fetchGdLevel(singleId);
            if (single) result.set(singleId, single);
          }
        }
      }
    }
  }

  return result;
}

// ==========================================
// 5. Public API: Profile Fetcher
// ==========================================

export async function fetchGdProfile(username: string, bypassCache = false): Promise<NormalizedGdProfile | null> {
  const cleanUser = username.trim();
  if (!cleanUser) return null;
  const userKey = cleanUser.toLowerCase();

  // 1. Thử gọi trực tiếp Boomlings
  try {
    let accountId: number | null = null;
    let fallbackStatsFromSearch: Record<string, string> | null = null;

    if (!bypassCache) {
      const cachedAcc = accountIdCache.get(userKey);
      if (cachedAcc && cachedAcc.expiresAt > Date.now()) {
        accountId = cachedAcc.accountId;
      }
    }

    // Nếu chưa có accountID trong cache: gọi getGJUsers20.php để tìm
    if (!accountId) {
      const searchRaw = await fetchBoomlingsRaw('getGJUsers20.php', { str: cleanUser });
      if (searchRaw && searchRaw !== '-1') {
        const listStr = searchRaw.split('#')[0];
        for (const item of listStr.split('|')) {
          const parsed = parseRobTopMap(item);
          if (parsed['1']?.toLowerCase() === userKey) {
            const foundAcc = Number(parsed['16'] || 0);
            if (foundAcc > 0) {
              accountId = foundAcc;
              fallbackStatsFromSearch = parsed;
              accountIdCache.set(userKey, { accountId, expiresAt: Date.now() + 24 * 60 * 60 * 1000 });
              break;
            }
          }
        }
      }
    }

    // Nếu đã có accountID: gọi getGJUserInfo20.php để lấy toàn bộ thông số chuẩn
    if (accountId) {
      try {
        const infoRaw = await fetchBoomlingsRaw('getGJUserInfo20.php', { targetAccountID: accountId });
        if (infoRaw && infoRaw !== '-1') {
          const data = parseRobTopMap(infoRaw);

          // Đảm bảo đúng username
          if (data['1']?.toLowerCase() === userKey) {
            const rawRank = Number(data['30'] || 0);
            const hasGlobalRank = !isNaN(rawRank) && rawRank >= 1;

            const iconSet: GdPlayerIconSet = {
              cube: Number(data['21'] || 1),
              ship: Number(data['22'] || 1),
              ball: Number(data['23'] || 1),
              ufo: Number(data['24'] || 1),
              wave: Number(data['25'] || 1),
              robot: Number(data['26'] || 1),
              spider: Number(data['43'] || 1),
              swing: Number(data['53'] || 1),
              jetpack: Number(data['54'] || 1),
              deathEffect: Number(data['48'] || 1),
              glow: data['28'] === '1',
              color1: Number(data['10'] || 0),
              color2: Number(data['11'] || 0),
              color3: Number(data['51'] || 0),
            };

            return {
              username: data['1'],
              playerId: Number(data['2'] || 0),
              accountId,
              stars: Number(data['3'] || 0),
              moons: Number(data['52'] || 0),
              demons: Number(data['4'] || 0),
              diamonds: Number(data['46'] || 0),
              secretCoins: Number(data['13'] || 0),
              userCoins: Number(data['17'] || 0),
              cp: Number(data['8'] || 0),
              rank: rawRank,
              hasGlobalRank,
              youtube: data['20'] || undefined,
              twitter: data['44'] || undefined,
              twitch: data['45'] || undefined,
              discord: data['58'] || undefined,
              instagram: data['59'] || undefined,
              tiktok: data['60'] || undefined,
              customToken: data['61']?.trim() || undefined,
              demonBreakdown: data['55'] ? data['55'].split(',').map(Number) : undefined,
              iconSet,
            };
          } else {
            // Username không khớp nữa (người dùng đổi tên): xóa cache accountId
            accountIdCache.delete(userKey);
          }
        }
      } catch (infoErr) {
        console.warn(`[boomlings] getGJUserInfo20.php error for accountId ${accountId}:`, infoErr);
      }

      // Nếu getGJUserInfo20 không phản hồi nhưng getGJUsers20 có dữ liệu: trả dữ liệu từ getGJUsers20!
      if (fallbackStatsFromSearch) {
        return {
          username: fallbackStatsFromSearch['1'] || cleanUser,
          playerId: Number(fallbackStatsFromSearch['2'] || 0),
          accountId,
          stars: Number(fallbackStatsFromSearch['3'] || 0),
          moons: Number(fallbackStatsFromSearch['52'] || 0),
          demons: Number(fallbackStatsFromSearch['4'] || 0),
          diamonds: Number(fallbackStatsFromSearch['46'] || 0),
          secretCoins: Number(fallbackStatsFromSearch['13'] || 0),
          userCoins: Number(fallbackStatsFromSearch['17'] || 0),
          cp: Number(fallbackStatsFromSearch['8'] || 0),
          rank: 0,
          hasGlobalRank: false,
        };
      }
    }
  } catch (err) {
    if (!ENABLE_GDBROWSER_FALLBACK) {
      console.warn(`[boomlings] fetchGdProfile failed for ${cleanUser}:`, err);
      return null;
    }
  }

  // 2. Fallback sang GDBrowser nếu được bật
  if (ENABLE_GDBROWSER_FALLBACK) {
    try {
      const res = await fetch(`https://gdbrowser.com/api/profile/${encodeURIComponent(cleanUser)}`, {
        signal: AbortSignal.timeout(6000),
        headers: { 'User-Agent': 'GDVN-Web/2.0' },
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || typeof data !== 'object') return null;

      const rawRank = data.rank !== undefined && data.rank !== null ? parseInt(String(data.rank), 10) : 0;
      const hasGlobalRank = !isNaN(rawRank) && rawRank >= 1;

      const fallbackIconSet: GdPlayerIconSet = {
        cube: Number(data.icon || 1),
        ship: Number(data.ship || 1),
        ball: Number(data.ball || 1),
        ufo: Number(data.ufo || 1),
        wave: Number(data.wave || 1),
        robot: Number(data.robot || 1),
        spider: Number(data.spider || 1),
        swing: Number(data.swing || 1),
        jetpack: Number(data.jetpack || 1),
        deathEffect: Number(data.deathEffect || 1),
        glow: !!data.glow,
        color1: Number(data.col1 ?? data.color1 ?? 0),
        color2: Number(data.col2 ?? data.color2 ?? 0),
        color3: Number(data.colG ?? data.col3 ?? data.color3 ?? 0),
      };

      return {
        username: data.username || cleanUser,
        playerId: Number(data.playerID || 0),
        accountId: Number(data.accountID || 0),
        stars: Math.max(0, parseInt(data.stars, 10) || 0),
        moons: Math.max(0, parseInt(data.moons, 10) || 0),
        demons: Math.max(0, parseInt(data.demons, 10) || 0),
        diamonds: Math.max(0, parseInt(data.diamonds, 10) || 0),
        secretCoins: Math.max(0, parseInt(data.coins, 10) || 0),
        userCoins: Math.max(0, parseInt(data.userCoins, 10) || 0),
        cp: data.cp !== undefined ? Math.max(0, parseInt(data.cp, 10) || 0) : 0,
        rank: rawRank,
        hasGlobalRank,
        youtube: data.youtube || undefined,
        twitter: data.twitter || undefined,
        twitch: data.twitch || undefined,
        iconSet: fallbackIconSet,
      };
    } catch {
      return null;
    }
  }

  return null;
}
