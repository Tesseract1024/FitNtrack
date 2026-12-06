import { NextRequest, NextResponse } from 'next/server';
import { API_URL, clearTokens, PRIVATE_NO_STORE_HEADERS, readTokens, refreshOnce, writeTokens } from '@/lib/server-session';

export const dynamic = 'force-dynamic';

/** Endpoints a signed-out visitor may call (the invitation page). */
// Every API call from the site needs a signed-in admin.
const PUBLIC: RegExp[] = [/^auth\/password\/(forgot|reset)$/];

async function forward(req: NextRequest, path: string[]) {
  const target = path.join('/');
  const isPublic = PUBLIC.some((p) => p.test(target));
  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.text();

  const call = (token: string | null) =>
    fetch(`${API_URL}/${target}${req.nextUrl.search}`, {
      method: req.method,
      headers: {
        ...(body ? { 'content-type': req.headers.get('content-type') ?? 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body,
      cache: 'no-store',
    });

  let { access, refresh } = await readTokens();
  let rotated = false;

  if (!isPublic) {
    if (!access && refresh) {
      const pair = await refreshOnce(refresh);
      if (!pair) return sessionExpired();
      await writeTokens(pair);
      access = pair.accessToken;
      rotated = true;
    }
    if (!access) return sessionExpired();
  }

  let res: Response;
  try {
    res = await call(access);
  } catch {
    return NextResponse.json(
      { success: false, statusCode: 503, error: 'UNREACHABLE', message: 'Cannot reach the Fit N Track API. Check that the backend is running.' },
      { status: 503, headers: { ...PRIVATE_NO_STORE_HEADERS, Vary: 'Cookie' } },
    );
  }

  if (res.status === 401 && !isPublic && refresh && !rotated) {
    const pair = await refreshOnce(refresh);
    if (!pair) return sessionExpired();
    await writeTokens(pair);
    res = await call(pair.accessToken);
  }

  const bytes = await res.arrayBuffer();
  const headers: Record<string, string> = {
    'content-type': res.headers.get('content-type') ?? 'application/json',
    ...PRIVATE_NO_STORE_HEADERS,
    Vary: 'Cookie',
  };
  const disposition = res.headers.get('content-disposition');
  if (disposition) headers['content-disposition'] = disposition;

  return new NextResponse(bytes.byteLength ? bytes : null, {
    status: res.status,
    headers,
  });
}

async function sessionExpired() {
  await clearTokens();
  return NextResponse.json(
    { success: false, statusCode: 401, error: 'SESSION_EXPIRED', message: 'Your session has ended. Sign in again.' },
    { status: 401, headers: { ...PRIVATE_NO_STORE_HEADERS, Vary: 'Cookie' } },
  );
}

type Ctx = { params: Promise<{ path: string[] }> };
const handler = async (req: NextRequest, ctx: Ctx) => forward(req, (await ctx.params).path);
export { handler as GET, handler as POST, handler as PUT, handler as PATCH, handler as DELETE };
