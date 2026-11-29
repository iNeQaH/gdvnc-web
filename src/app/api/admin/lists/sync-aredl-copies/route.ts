import { NextResponse } from 'next/server';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { requireSuperAdmin } from '@/lib/auth';
import { getClientIp } from '@/lib/requestIp';
import { rateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { publicApiError } from '@/lib/apiError';
import { syncAllAredlCustomCopies } from '@/lib/aredlCustomCopies';

export const maxDuration = 300;

export async function POST(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    await requireSuperAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const limited = rateLimit(`admin-aredl-copies:${getClientIp(req)}`, 3, 10 * 60_000);
  if (!limited.ok) return rateLimitResponse(limited.retryAfterSec);

  try {
    const stats = await syncAllAredlCustomCopies({ concurrency: 8, delayMs: 25 });
    return NextResponse.json({ success: true, stats });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi đồng bộ Custom Copies từ AREDL.', 502);
  }
}
