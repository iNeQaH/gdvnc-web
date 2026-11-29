import { NextResponse } from 'next/server';
import { authorizeCron } from '@/lib/cronAuth';
import { publicApiError } from '@/lib/apiError';
import { checkAndSyncExternalLists } from '@/lib/autoSyncLists';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function GET(req: Request) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const force = searchParams.get('force') === '1';
    const result = await checkAndSyncExternalLists({ force });
    return NextResponse.json({ success: true, result });
  } catch (error) {
    return publicApiError(error, 'External list auto-sync failed.');
  }
}
