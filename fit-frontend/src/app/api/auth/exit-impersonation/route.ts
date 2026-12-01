import { NextRequest, NextResponse } from 'next/server';
import { isAccessTokenUnexpired } from '@/lib/jwt-claims';
import {
  API_URL,
  clearCoachTokensBackup,
  clearTokens,
  PRIVATE_NO_STORE_HEADERS,
  readCoachTokensBackup,
  readTokens,
  refreshOnce,
  writeTokens,
} from '@/lib/server-session';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as { clientId?: string } | null;
  const clientId = typeof body?.clientId === 'string' && body.clientId ? body.clientId : null;

  // Best-effort revoke ONLY the impersonation refresh token so we don't log out the real client.
  try {
    const imp = await readTokens();
    if (imp.access && imp.refresh && isAccessTokenUnexpired(imp.access)) {
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${imp.access}` },
        body: JSON.stringify({ refreshToken: imp.refresh }),
        cache: 'no-store',
      }).catch(() => undefined);
    }
  } catch {
    // Best-effort revocation only.
  }

  const coach = await readCoachTokensBackup();
  if (!coach.access && !coach.refresh) {
    await clearTokens();
    return NextResponse.json(
      { success: false, statusCode: 401, error: 'SESSION_EXPIRED', message: 'Coach session expired. Please sign in again.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  if (coach.access && coach.refresh && isAccessTokenUnexpired(coach.access)) {
    await writeTokens({ accessToken: coach.access, refreshToken: coach.refresh, expiresIn: 900 });
    await clearCoachTokensBackup();
  } else if (coach.refresh) {
    const refreshed = await refreshOnce(coach.refresh);
    if (!refreshed) {
      await clearTokens();
      return NextResponse.json(
        { success: false, statusCode: 401, error: 'SESSION_EXPIRED', message: 'Coach session expired. Please sign in again.' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }
    await writeTokens(refreshed);
    await clearCoachTokensBackup();
  } else {
    // Edge case: coach access token is still valid even without a refresh token.
    if (!coach.access || !isAccessTokenUnexpired(coach.access)) {
      await clearTokens();
      return NextResponse.json(
        { success: false, statusCode: 401, error: 'SESSION_EXPIRED', message: 'Coach session expired. Please sign in again.' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
      );
    }
    await writeTokens({ accessToken: coach.access, refreshToken: '', expiresIn: 900 });
    await clearCoachTokensBackup();
  }

  return NextResponse.json(
    {
      success: true,
      message: 'Returned to Coach Console',
      data: { returnTo: clientId ? `/clients/${encodeURIComponent(clientId)}` : '/today' },
    },
    { headers: PRIVATE_NO_STORE_HEADERS },
  );
}
