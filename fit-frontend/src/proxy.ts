import { NextResponse, type NextRequest } from 'next/server';
import {
  ACCESS_COOKIE,
  decodeJwtClaims,
  PRIVATE_NO_STORE_HEADERS,
  readValidRefreshClaims,
  REFRESH_COOKIE,
} from '@/lib/jwt-claims';

const OPEN = ['/', '/login', '/reset-password', '/accept-invite', '/offline', '/api/'];
const COACH_ONLY = ['/today', '/tracker', '/clients', '/messages', '/checkins', '/programs', '/exercises', '/settings'];

function matchesPrefix(pathname: string, list: string[]): boolean {
  return list.some((p) => pathname === p || (p !== '/' && pathname.startsWith(p.endsWith('/') ? p : p + '/')));
}

function applyPrivateHeaders(res: NextResponse): NextResponse {
  res.headers.set('Cache-Control', PRIVATE_NO_STORE_HEADERS['Cache-Control']);
  res.headers.set('Pragma', PRIVATE_NO_STORE_HEADERS.Pragma);
  res.headers.set('Vary', 'Cookie');
  return res;
}

function clearAuthCookies(res: NextResponse): NextResponse {
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
  return res;
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith('/api/') || pathname === '/offline') {
    return NextResponse.next();
  }

  const rawRefresh = req.cookies.get(REFRESH_COOKIE)?.value;
  const rawAccess = req.cookies.get(ACCESS_COOKIE)?.value;
  const session = readValidRefreshClaims(rawRefresh);
  const hasInvalidSessionCookies = Boolean(!session && (rawRefresh || rawAccess));

  if (matchesPrefix(pathname, OPEN)) {
    if (pathname === '/login' && session) {
      return applyPrivateHeaders(NextResponse.redirect(new URL(session.role === 'CLIENT' ? '/me' : '/today', req.url)));
    }
    const res = pathname === '/accept-invite' ? NextResponse.next() : applyPrivateHeaders(NextResponse.next());
    if (hasInvalidSessionCookies) clearAuthCookies(res);
    return res;
  }

  if (!session) {
    const url = new URL('/login', req.url);
    if (pathname !== '/') url.searchParams.set('next', pathname + req.nextUrl.search);
    if (rawRefresh && decodeJwtClaims(rawRefresh)?.exp) {
      url.searchParams.set('expired', '1');
    }
    const res = applyPrivateHeaders(NextResponse.redirect(url));
    if (hasInvalidSessionCookies) clearAuthCookies(res);
    return res;
  }

  // Clients cannot enter coach-only routes.
  if (session.role === 'CLIENT' && matchesPrefix(pathname, COACH_ONLY)) {
    return applyPrivateHeaders(NextResponse.redirect(new URL('/me', req.url)));
  }

  return applyPrivateHeaders(NextResponse.next());
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|apple-touch-icon.png|icons/|images/).*)'],
};
