import { redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { auth } from '@/lib/auth';
import { ROLE_HOME } from '@/lib/role-home';

export const dynamic = 'force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};

/** Route a successful sign-in by role; destination pages perform fresh DB authorization. */
export default async function Portal({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!process.env.NEXTAUTH_SECRET) redirect(`/${locale}/login`);
  const session = await auth();
  const user = session?.user as { role?: string; mustChangePassword?: boolean } | undefined;
  if (user?.mustChangePassword) redirect(`/${locale}/account/security?forced=1`);
  const role = user?.role;
  const home = ROLE_HOME[role as keyof typeof ROLE_HOME];
  redirect(home ? `/${locale}/${home}` : `/${locale}/login`);
}
