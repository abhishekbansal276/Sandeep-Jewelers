// Middleware for route protection
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// This is a placeholder - in a real app, you'd verify Firebase auth token
// For now, we'll use a simple cookie-based approach for demo purposes
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Public paths that don't require authentication
  const publicPaths = ['/login', '/api/auth'];

  // Check if the path is public
  const isPublicPath = publicPaths.some(path => pathname.startsWith(path));

  // For demo purposes, we'll allow all paths
  // In production, you'd check for valid Firebase auth token
  // const authCookie = request.cookies.get('auth-token');
  // if (!isPublicPath && !authCookie) {
  //   return NextResponse.redirect(new URL('/login', request.url));
  // }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|public/).*)',
  ],
};