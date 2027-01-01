import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Runs before every page: keeps the login fresh and sends signed-out visitors away from private areas.
export async function proxy(request: NextRequest) {
  request.headers.set('x-pathname', request.nextUrl.pathname); // company layout reads this for the department tool guard
  let response = NextResponse.next({ request });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  const p = request.nextUrl.pathname;
  const isPrivate = p.startsWith('/workspace') || p.startsWith('/portal') || p.startsWith('/account') || p.startsWith('/sell/dashboard') || p.startsWith('/hq') || p.startsWith('/c/');
  if (!user && isPrivate) {
    const redirect = NextResponse.redirect(new URL('/login', request.url));
    // Carry any refreshed/cleared auth cookies onto the redirect, or the
    // browser keeps presenting the dead session on every return.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
