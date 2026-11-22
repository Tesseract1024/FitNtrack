import { NextResponse, type NextRequest } from 'next/server';

const OPEN = ['/login', '/accept-invite', '/api/'];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (OPEN.some((p) => pathname === p || pathname.startsWith(p.endsWith('/') ? p : p + '/'))) {
    // Already signed in? Skip the login page.
    if (pathname === '/login' && req.cookies.get('fnt_refresh')) {
      return NextResponse.redirect(new URL('/', req.url));
    }
    return NextResponse.next();
  }
  if (!req.cookies.get('fnt_refresh')) {
    const url = new URL('/login', req.url);
    if (pathname !== '/') url.searchParams.set('next', pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
