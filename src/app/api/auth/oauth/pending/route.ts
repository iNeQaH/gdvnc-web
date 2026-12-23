import { NextResponse } from 'next/server';
import { clearPendingOAuthCookie, readPendingOAuthCookie } from '@/lib/oauth';
import { sanitizeToLegalUsername } from '@/lib/username';

export const dynamic = 'force-dynamic';

export async function GET() {
  const pending = await readPendingOAuthCookie();
  if (!pending) {
    return NextResponse.json({ pending: null });
  }

  const rawSeed = pending.label.includes('@') ? pending.label.split('@')[0] : pending.label.split('#')[0];
  const suggestedUsername = sanitizeToLegalUsername(rawSeed);

  return NextResponse.json({
    pending: {
      provider: pending.provider,
      label: pending.label,
      suggestedUsername,
    },
  });
}

export async function DELETE() {
  await clearPendingOAuthCookie();
  return NextResponse.json({ success: true });
}
