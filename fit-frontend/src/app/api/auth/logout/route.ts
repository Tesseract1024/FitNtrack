import { NextResponse } from 'next/server';
import { API_URL, clearTokens, readTokens } from '@/lib/server-session';

export async function POST() {
  const { access, refresh } = await readTokens();
  if (access && refresh) {
    // Always name the refresh token: omitting it would sign out every device.
    await fetch(`${API_URL}/auth/logout`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` },
      body: JSON.stringify({ refreshToken: refresh }),
    }).catch(() => undefined);
  }
  await clearTokens();
  return NextResponse.json({ success: true, message: 'Signed out', data: null });
}
