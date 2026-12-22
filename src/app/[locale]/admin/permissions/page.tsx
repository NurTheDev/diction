import mongoose from 'mongoose';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireAdminPage } from '@/lib/admin/guard';
import { User } from '@/models/User';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import { IndividualPermissionEditor } from '@/components/admin/individual-permission-editor';
import { featureGroups, type IndividualFeature, type ManagedPermissionRole } from '@/lib/admin/individual-permissions';
export const dynamic='force-dynamic';
const managed: ManagedPermissionRole[]=['teacher','staff','content_editor','exam_manager'];
export default async function Permissions({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{person?:string;role?:string;page?:string;q?:string}>}){
  const [admin,query,t,{locale}]=await Promise.all([requireAdminPage(),searchParams,getTranslations('individualPermissions'),params]);
  const role=managed.includes(query.role as ManagedPermissionRole)?query.role as ManagedPermissionRole:undefined;
  const person=query.person&&mongoose.isValidObjectId(query.person)?query.person:undefined;
  const q=(query.q||'').trim().slice(0,70);
  const page=Math.max(1,Math.min(1000,Math.floor(Number(query.page)||1)));
  const filter:Record<string,unknown>={role:{$in:role?[role]:managed},active:true};
  if(q){const safe=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');filter.$or=[{name:{$regex:safe,$options:'i'}},{email:{$regex:safe,$options:'i'}}]}
  const [count,people,selected]=await Promise.all([
    User.countDocuments(filter),
    User.find(filter).select('name role email').sort({name:1,_id:1}).skip((page-1)*18).limit(18).lean(),
    person?User.findOne({_id:person,role:{$in:managed},active:true}).select('name role email featurePermissions').lean():Promise.resolve(null),
  ]);
  const link=(n:number)=>`/admin/permissions?${new URLSearchParams({...(role?{role}:{}),...(q?{q}:{}),page:String(n)}).toString()}`;
  return <div className="ip-page" data-individual-permissions><AdminSectionTabs section="people" role={admin.role} pathname="/admin/permissions"/>
    <div className="admin-heading"><div><span className="section-tag">{t('eyebrow')}</span><h1>{t('title')}</h1><p>{t('intro')}</p></div>{admin.role==='superadmin'&&<Link className="admin-mini-button" href="/admin/roles">{t('manageRoles')} →</Link>}</div>
    <div className="ip-layout" data-selected={!!selected}>
      <aside className="ip-directory"><div className="ip-directory-head"><h2>{t('choosePerson')}</h2><span>{count}</span></div>
        <form method="get" action={`/${locale}/admin/permissions`} className="ip-search">
          {role&&<input type="hidden" name="role" value={role}/>}<input type="search" name="q" defaultValue={q} placeholder={t('search')} aria-label={t('search')}/><button className="admin-mini-button">{t('find')}</button>
        </form>
        <nav className="ip-role-tabs" aria-label={t('filter')}><Link href="/admin/permissions" aria-current={!role?'page':undefined}>{t('all')}</Link>{managed.map(r=><Link key={r} href={`/admin/permissions?role=${r}`} aria-current={role===r?'page':undefined}>{t(`roles.${r}`)}</Link>)}</nav>
        <div className="ip-people">{people.length?people.map(u=>{const id=String(u._id);return <Link key={id} href={`/admin/permissions?person=${id}${role?`&role=${role}`:''}${q?`&q=${encodeURIComponent(q)}`:''}&page=${page}`} className={`ip-person${selected&&String(selected._id)===id?' is-selected':''}`} aria-current={selected&&String(selected._id)===id?'true':undefined}><span className="ip-avatar" aria-hidden="true">{u.name.slice(0,1)}</span><span><strong>{u.name}</strong><small>{t(`roles.${u.role as ManagedPermissionRole}`)} · {u.email||'—'}</small></span></Link>}) : <p className="admin-empty">{t('empty')}</p>}</div>
        <div className="ip-paging">{page>1&&<Link href={link(page-1)}>{t('previous')}</Link>}{page*18<count&&<Link href={link(page+1)}>{t('next')}</Link>}</div>
      </aside>
      <div className="ip-details">{selected? <>
        <Link className="ip-back admin-mini-button" href={link(page)}>{t('backToList')}</Link>
        <header className="ip-profile"><span className="ip-avatar ip-avatar-large" aria-hidden="true">{selected.name.slice(0,1)}</span><div><span className="section-tag">{t('profile')}</span><h2>{selected.name}</h2><p>{selected.email||'—'} · {t(`roles.${selected.role as ManagedPermissionRole}`)}</p></div></header>
        <p className="ip-help">{t('scope')}</p>
        {Object.entries(featureGroups).map(([group,features])=>{
          const allowed=features.filter(f=>selected.role!=='teacher'||['centerExams','examRoutine','students','payments','sms'].includes(f));
          if(!allowed.length)return null;
          return <section className="ip-feature-section" key={group} aria-label={t(`groups.${group}`)}><header><h3>{t(`groups.${group}`)}</h3><span>{allowed.length}</span></header><div className="ip-feature-list">{allowed.map(feature=><IndividualPermissionEditor key={`${String(selected._id)}:${feature}`} id={String(selected._id)} role={selected.role as ManagedPermissionRole} feature={feature as IndividualFeature} overrides={selected.featurePermissions||{}}/>)}</div></section>;
        })}
      </> : <div className="ip-placeholder"><span aria-hidden="true">✦</span><h2>{t('choosePerson')}</h2><p>{t('chooseHint')}</p></div>}</div>
    </div>
  </div>;
}
