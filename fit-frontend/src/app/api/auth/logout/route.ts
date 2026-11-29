import { NextResponse } from 'next/server';
import { isAccessTokenUnexpired } from '@/lib/jwt-claims';
import { API_URL, clearTokens, PRIVATE_NO_STORE_HEADERS, readTokens, refreshOnce } from '@/lib/server-session';

async function callBackendLogout(accessToken: string, refreshToken: string): Promise<number> {
  const res = await fetch(`${API_URL}/auth/logout`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ refreshToken }),
    cache: 'no-store',
  });
  return res.status;
}

export async function POST() {
  try {
    const { access, refresh } = await readTokens();
    if (refresh) {
      let revoked = false;

      // Always name the refresh token: omitting it revokes every device session.
      if (access && isAccessTokenUnexpired(access)) {
        try {
          const status = await callBackendLogout(access, refresh);
          revoked = status !== 401;
        } catch {
          revoked = false;
        }
      }

      // If the short-lived access cookie expired or was rejected (401), obtain an
      // ephemeral token pair via single-flight refresh and immediately revoke the
      // newly rotated refresh token without ever writing new cookies.
      if (!revoked) {
        const pair = await refreshOnce(refresh);
        if (pair) {
          await callBackendLogout(pair.accessToken, pair.refreshToken).catch(() => undefined);
        }
      }
    }
  } catch {
    // Never leave stale cookies in the browser even if backend revocation fails.
  } finally {
    await clearTokens();
  }

  return NextResponse.json(
    { success: true, message: 'Signed out', data: null },
    { headers: PRIVATE_NO_STORE_HEADERS },
  );
}
