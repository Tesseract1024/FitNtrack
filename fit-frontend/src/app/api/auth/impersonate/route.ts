import { NextRequest, NextResponse } from 'next/server';
import { API_URL, PRIVATE_NO_STORE_HEADERS, readTokens, saveCoachTokensBackup, writeTokens, type TokenPair } from '@/lib/server-session';

export async function POST(req: NextRequest) {
  const { access, refresh } = await readTokens();
  if (!access) {
    return NextResponse.json(
      { success: false, statusCode: 401, error: 'SESSION_EXPIRED', message: 'Your session has ended. Sign in again.' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const body = (await req.json().catch(() => null)) as { clientId?: string } | null;
  const clientId = body?.clientId;
  if (!clientId) {
    return NextResponse.json(
      { success: false, statusCode: 400, message: 'clientId is required' },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}/admin/clients/${encodeURIComponent(clientId)}/impersonate`, {
      method: 'POST',
      headers: { authorization: `Bearer ${access}` },
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json(
      { success: false, statusCode: 503, error: 'UNREACHABLE', message: 'Cannot reach the Fit N Track API.' },
      { status: 503, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data) {
    return NextResponse.json(json ?? { success: false, message: 'Could not open client view' }, {
      status: res.status || 500,
      headers: PRIVATE_NO_STORE_HEADERS,
    });
  }

  const { tokens, user } = json.data as { tokens: TokenPair; user: unknown };
  await saveCoachTokensBackup(access, refresh);
  await writeTokens(tokens);
  return NextResponse.json({ success: true, message: 'Viewing as client', data: user }, { headers: PRIVATE_NO_STORE_HEADERS });
}
