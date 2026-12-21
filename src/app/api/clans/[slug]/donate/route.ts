import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    { error: 'Tính năng SP Coin đã được gỡ bỏ khỏi hệ thống.' },
    { status: 410 }
  );
}
