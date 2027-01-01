import createMiddleware from 'next-intl/middleware';
import NextAuth from 'next-auth';
import { NextResponse, type NextRequest, type NextFetchEvent } from 'next/server';
import { routing } from './i18n/routing';
import { authConfig } from './lib/auth.config';

const intl = createMiddleware(routing);
const { auth } = NextAuth({ ...authConfig, secret: process.env.NEXTAUTH_SECRET });
const AREA = /^\/(bn|en)\/(admin|teacher|dashboard|parent)(?:\/|$)/;

const protectedMiddleware = auth((req) => {
  const path = req.nextUrl.pathname;
  const match = path.match(AREA);
  if (!match) return intl(req);
  const [, locale, area] = match;
  const user = req.auth?.user as { role?: string; mustChangePassword?: boolean } | undefined;
  const role = user?.role;
  const allowed: Record<string, string[]> = {
    admin: ['superadmin', 'admin', 'staff', 'content_editor', 'exam_manager'],
    teacher: ['superadmin', 'admin', 'teacher'],
    dashboard: ['superadmin', 'admin', 'student'],
    parent: ['superadmin', 'admin', 'parent'],
  };
  if (!role)
    return NextResponse.redirect(
      new URL(`/${locale}/login?callbackUrl=${encodeURIComponent(path)}`, req.url),
    );
  if (!allowed[area].includes(role)) return NextResponse.redirect(new URL(`/${locale}`, req.url));
  /* A temporary password opens only the password-change screen, never a workspace. */
  if (user?.mustChangePassword) {
    const target = new URL(`/${locale}/account/security`, req.url);
    target.searchParams.set('forced', '1');
    target.searchParams.set('next', path);
    return NextResponse.redirect(target);
  }
  if (area === 'admin' && (role === 'content_editor' || role === 'exam_manager')) {
    const rest = path.replace(/^\/(bn|en)\/admin/, '');
    const safe =
      role === 'content_editor'
        ? ['/tasks','/content', '/public-sheets','/hero','/faculty','/classes','/routine/master','/routine/daily','/students','/teacher-pay','/sms','/model-tests','/practice-tests','/center-exams']
        : ['/tasks','/model-tests', '/practice-tests', '/center-exams', '/students/progress', '/students/exam-routine','/content','/public-sheets','/hero','/faculty','/classes','/routine/master','/routine/daily','/students','/teacher-pay','/sms'];
    if (rest?.startsWith('/students/') && !/^\/students\/(?:[a-f0-9]{24}|classes\/[a-f0-9]{24}|dues|fees-grid(?:\/export)?|collect|exam-routine|progress)$/.test(rest))
      return NextResponse.redirect(new URL(`/${locale}/admin`, req.url));
    if (rest && rest !== '/' && !safe.some((p) => rest === p || rest.startsWith(p + '/')))
      return NextResponse.redirect(new URL(`/${locale}/admin`, req.url));
  }
  return intl(req);
}) as unknown as (req: NextRequest, event: NextFetchEvent) => ReturnType<typeof intl>;

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  const match = req.nextUrl.pathname.match(AREA);
  if (!match) return intl(req);
  if (!process.env.NEXTAUTH_SECRET)
    return NextResponse.redirect(
      new URL(`/${match[1]}/login?callbackUrl=${encodeURIComponent(req.nextUrl.pathname)}`, req.url),
    );
  return protectedMiddleware(req, event);
}

export const config = { matcher: ['/', '/(bn|en)/:path*', '/((?!api|_next|.*\\..*).*)'] };
