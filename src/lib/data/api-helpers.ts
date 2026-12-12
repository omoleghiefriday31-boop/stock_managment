import { NextResponse } from 'next/server';
import { LedgerOperationError } from '@/lib/data/sqlite-store';

export function handleApiError(err: unknown) {
  if (err instanceof LedgerOperationError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status }
    );
  }
  console.error('Unexpected API error:', err);
  return NextResponse.json(
    { error: 'Internal server error processing inventory operation.' },
    { status: 500 }
  );
}
