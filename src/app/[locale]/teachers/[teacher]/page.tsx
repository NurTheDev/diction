import { PageScene } from "@/components/public/page-scene";
import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, GraduationCap } from 'lucide-react';
import { ShareLink } from '@/components/public/share-link';
import { Link } from '@/i18n/navigation';
import { getPublicFaculty } from '@/lib/content/faculty';
import { nameInitial } from '@/lib/content/name-initial';
import { siteOrigin } from '@/lib/seo/site-url';

export const revalidate = 3600;
type Params = Promise<{ locale: string; teacher: string }>;
const find = async (locale: string, id: string) => (await getPublicFaculty(locale)).find((person) => person.id === decodeURIComponent(id)) || null;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, teacher } = await params, person = await find(locale, teacher);
  if (!person) return {};
  const picture = person.photoUrl ? [{ url: person.photoUrl, alt: person.name }] : [{ url: '/brand/og.png', width: 1200, height: 630 }];
  return { title: person.name, description: person.qualification, alternates: { canonical: `/${locale}/teachers/${person.id}`, languages: { 'bn-BD': `/bn/teachers/${person.id}`, en: `/en/teachers/${person.id}` } },
    openGraph: { title: person.name, description: person.qualification, images: picture, type: 'profile' }, twitter: { card: 'summary_large_image', title: person.name, description: person.qualification, images: picture.map((one) => one.url) } };
}

/** One teacher, with an address of their own: what a guardian wants to read, and what the teacher shares. */
export default async function TeacherPage({ params }: { params: Params }) {
  const { locale, teacher } = await params;
  setRequestLocale(locale);
  const [person, t, tp] = await Promise.all([find(locale, teacher), getTranslations('pages'), getTranslations('teacherPage')]);
  if (!person) notFound();
  const others = (await getPublicFaculty(locale)).filter((one) => one.id !== person.id).slice(0, 4);
  return <section className="content-section teacher-page page-ground"><div className="wrap">
    <Link className="text-link" href="/teachers">← {tp('all')}</Link>
    <article data-teacher-page={person.id}>
      <div className="teacher-page-photo">{person.photoUrl ? <Image src={person.photoUrl} alt={person.name} fill priority sizes="(max-width: 760px) 92vw, 380px" /> : <b aria-hidden="true">{nameInitial(person.name)}</b>}</div>
      <div><p className="card-kicker">{person.director ? t('directorRole') : t('faculty')}</p><h1>{person.name}</h1>
        <p className="teacher-page-degree"><GraduationCap size={20} aria-hidden="true" />{person.qualification}</p>
        {person.bio && <div className="teacher-page-bio">{person.bio.split(/\n+/).map((line, i) => <p key={i}>{line}</p>)}</div>}
        <div className="teacher-page-next"><Link className="button button-red" href="/trial-class">{tp('trial')} <ArrowRight size={16} aria-hidden="true" /></Link>
          <ShareLink url={`${siteOrigin()}/${locale}/teachers/${person.id}`} title={person.name} labels={{ share: tp('share'), copied: tp('copied'), copy: tp('copy') }} /></div></div>
    </article>
    {others.length > 0 && <nav aria-label={tp('others')}><h2>{tp('others')}</h2><ul>{others.map((one) => <li key={one.id}><Link href={`/teachers/${one.id}`}><strong>{one.name}</strong><span>{one.qualification}</span></Link></li>)}</ul></nav>}
  </div><PageScene name="teachers" /></section>;
}
