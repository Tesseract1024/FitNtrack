import { NextRequest, NextResponse } from 'next/server';
import { API_URL, writeTokens, type TokenPair } from '@/lib/server-session';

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
      { status: 503 },
    );
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data) {
    return NextResponse.json(json ?? { success: false, message: 'Sign in failed' }, { status: res.status || 500 });
  }
  const { tokens, user } = json.data as { tokens: TokenPair; user: { role: string } };
  if (user.role !== 'ADMIN') {
    // Clients use the mobile app. Do not keep their tokens around.
    await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens.accessToken}` },
      body: JSON.stringify({ refreshToken: tokens.refreshToken }),
    }).catch(() => undefined);
    return NextResponse.json(
      { success: false, statusCode: 403, error: 'FORBIDDEN', message: 'This site is for your coach. Use the Fit N Track app to sign in.' },
      { status: 403 },
    );
  }
  await writeTokens(tokens);
  return NextResponse.json({ success: true, message: 'Signed in', data: user });
}
