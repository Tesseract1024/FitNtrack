import { NextRequest, NextResponse } from 'next/server';
import { API_URL, PRIVATE_NO_STORE_HEADERS, writeTokens, type TokenPair } from '@/lib/server-session';

export async function POST(req: NextRequest) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await req.text(),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { success: false, statusCode: 503, error: 'UNREACHABLE', message: 'Cannot reach the Fit N Track API. Check that the backend is running.' },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data) {
    return NextResponse.json(json ?? { success: false, message: 'Sign in failed' }, {
      status: res.status || 500,
      headers: PRIVATE_NO_STORE_HEADERS,
    });
  }
  const { tokens, user } = json.data as { tokens: TokenPair; user: { role: 'ADMIN' | 'CLIENT' } };
  await writeTokens(tokens);
  return NextResponse.json({ success: true, message: 'Signed in', data: user }, { headers: PRIVATE_NO_STORE_HEADERS });
}
