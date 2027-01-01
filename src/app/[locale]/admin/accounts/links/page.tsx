import {getTranslations} from 'next-intl/server';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import {Pagination} from '@/components/admin/pagination';
import {ParentLinkList,ParentLinkSwitch} from '@/components/admin/students/parent-links';
import {Link} from '@/i18n/navigation';
import {dashboardDigits} from '@/lib/admin/digits';
import {asciiDigits,formatDigits,formatNumber} from '@/lib/admin/format';
import {requireAdminPage} from '@/lib/admin/guard';
import {pageNumber} from '@/lib/admin/helpers';
import {confirmedParentsOnly,parentLinks} from '@/lib/family/links';
import {CenterClassGroup} from '@/models/CenterRecords';

export const dynamic='force-dynamic';
const SIZE=50;

/** Which child belongs to which parent login: the pairs to confirm first, and the switch that shows confirmed ones only. */
export default async function ParentLinksPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{show?:string;q?:string;page?:string}>}){
  const admin=await requireAdminPage(),{locale}=await params,query=await searchParams;
  const [t,digits,links,only]=await Promise.all([getTranslations('accounts.links'),dashboardDigits(admin.id),parentLinks(),confirmedParentsOnly()]);
  const waiting=links.filter(row=>row.children.some(child=>!child.confirmed)),show=query.show==='done'||query.show==='all'?query.show:'waiting',q=String(query.q||'').trim().slice(0,80),word=asciiDigits(q).toLowerCase();
  const rows=(show==='waiting'?waiting:show==='done'?links.filter(row=>row.children.every(child=>child.confirmed)):links)
    .filter(row=>!word||[row.name,row.phone,...row.children.flatMap(child=>[child.name.bn,child.name.en||'',child.code])].some(value=>value.toLowerCase().includes(word)));
  const pages=Math.max(1,Math.ceil(rows.length/SIZE)),page=Math.min(pageNumber(query.page),pages),here=rows.slice((page-1)*SIZE,page*SIZE);
  const names=new Map((await CenterClassGroup.find({_id:{$in:here.flatMap(row=>row.children.map(child=>child.classGroup)).filter(Boolean)}}).select('name')
    .lean<{_id:unknown;name:{bn:string;en?:string}}[]>()).map(row=>[String(row._id),locale==='en'&&row.name.en||row.name.bn]));
  const href=(next:string)=>`/admin/accounts/links${next==='waiting'?'':`?show=${next}`}`;
  return <>
    <AdminSectionTabs section="students" role={admin.role} pathname="/admin/accounts"/>
    <div className="admin-heading"><div><Link href="/admin/accounts" className="text-link">← {t('back')}</Link><h1>{t('title')}</h1><p>{t('help')}</p></div></div>
    <ParentLinkSwitch on={only} waiting={formatNumber(waiting.length,digits)} none={!waiting.length}/>
    <nav className="sec-subnav" aria-label={t('title')}>{(['waiting','done','all'] as const).map(key=><Link key={key} href={href(key)} className={`sec-subtab${show===key?' is-active':''}`} aria-current={show===key?'page':undefined} data-link-filter={key}>
      {t(`show.${key}`)}{key==='waiting'&&` (${formatNumber(waiting.length,digits)})`}</Link>)}</nav>
    <form className="admin-filter pl-find" method="get">{show!=='waiting'&&<input type="hidden" name="show" value={show}/>}<label>{t('search')}<input className="admin-input" name="q" type="search" defaultValue={q}/></label><button className="button button-navy">{t('find')}</button></form>
    {here.length?<ParentLinkList key={`${show}|${page}|${q}`} rows={here.map(row=>({id:row.id,name:row.name,phone:formatDigits(row.phone,digits),
      children:row.children.map(child=>({id:child.id,name:locale==='en'&&child.name.en||child.name.bn,className:names.get(child.classGroup)||'',code:child.code,guardian:child.guardian,confirmed:child.confirmed,phone:child.phone}))}))}/>
      :<p className="admin-empty">{t(q?'noMatch':show==='waiting'?'noWaiting':'none')}</p>}
    <Pagination path="/admin/accounts/links" page={page} totalPages={pages} digits={digits} query={{...(show==='waiting'?{}:{show}),...(q?{q}:{})}}/>
  </>;
}
