import mongoose from 'mongoose';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireAdminPage } from '@/lib/admin/guard';
import { User } from '@/models/User';
import { IndividualPermissionEditor } from '@/components/admin/individual-permission-editor';
import type { ManagedPermissionRole } from '@/lib/admin/individual-permissions';
export const dynamic='force-dynamic';
const managed: ManagedPermissionRole[]=['teacher','staff','content_editor','exam_manager'];
export default async function Permissions({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{person?:string;role?:string;page?:string}>}){
  const [admin,{locale},query,t]=await Promise.all([requireAdminPage(),params,searchParams,getTranslations('individualPermissions')]);
  if(!['admin','superadmin'].includes(admin.role))redirect(`/${locale}/admin`);
  const role=managed.includes(query.role as ManagedPermissionRole)?query.role as ManagedPermissionRole:undefined;
  const person=query.person&&mongoose.isValidObjectId(query.person)?query.person:undefined;
  const page=Math.max(1,Math.min(100,Math.floor(Number(query.page)||1)));
  const filter={role:{$in:role?[role]:managed},active:true,...(person?{_id:person}:{})};
  const [total,people]=await Promise.all([
    User.countDocuments(filter),
    User.find(filter).select('name role email featurePermissions').sort({name:1,_id:1})
      .skip((page-1)*20).limit(20).lean(),
  ]);
  return <div className="ip-page" data-individual-permissions>
    <div className="admin-heading"><div><span className="section-tag">{t('eyebrow')}</span><h1>{t('title')}</h1><p>{t('intro')}</p></div><Link className="admin-mini-button" href="/admin/accounts">{t('back')}</Link></div>
    <div className="ip-help" role="note"><strong>{t('scopeTitle')}</strong><p>{t('scope')}</p></div>
    <nav className="ip-tabs" aria-label={t('filter')}><Link className="admin-mini-button" href="/admin/permissions">{t('all')}</Link>{managed.map(r=><Link key={r} className="admin-mini-button" href={`/admin/permissions?role=${r}`}>{t(`roles.${r}`)}</Link>)}</nav>
    {person&&<p className="ip-selected"><Link href="/admin/permissions" className="text-link">{t('allPeople')} →</Link></p>}
    <div className="ip-list">{people.length?people.map(u=>{
      const id=String(u._id), personRole=u.role as ManagedPermissionRole;
      const features:('content'|'exams')[]=personRole==='staff'?['content','exams']:personRole==='content_editor'?['content']:['exams'];
      return <article className="ip-card" key={id}>
        <header><div className="ip-avatar" aria-hidden="true">{u.name.slice(0,1)}</div><div><h2>{u.name}</h2><p>{u.email||'—'} · {t(`roles.${personRole}`)}</p></div></header>
        <div className="ip-grid">{features.map(feature=><IndividualPermissionEditor key={feature} id={id} role={personRole} feature={feature} overrides={u.featurePermissions||{}}/>)}</div>
      </article>}) : <p className="admin-empty">{t('empty')}</p>}</div>
    <nav className="ip-tabs" aria-label={t('pages')}>{page>1&&<Link href={`/admin/permissions?${role?`role=${role}&`:''}page=${page-1}`} className="admin-mini-button">{t('previous')}</Link>}{page*20<total&&<Link href={`/admin/permissions?${role?`role=${role}&`:''}page=${page+1}`} className="admin-mini-button">{t('next')}</Link>}</nav>
  </div>;
}
