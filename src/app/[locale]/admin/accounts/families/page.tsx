import {getTranslations} from 'next-intl/server';
import mongoose from 'mongoose';
import {AdminSectionTabs} from '@/components/admin/section-tabs';
import {FamilyLogins} from '@/components/admin/students/family-logins';
import {Link} from '@/i18n/navigation';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatNumber} from '@/lib/admin/format';
import {requireAdminPage} from '@/lib/admin/guard';
import {inClassOrder} from '@/lib/classes/class-catalog';
import {siteOrigin} from '@/lib/seo/site-url';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {User} from '@/models/User';

export const dynamic='force-dynamic';
type Row={_id:unknown;name:{bn:string;en?:string};studentId:string;roll?:string;guardianName?:string;guardianPhone?:string};

/** The first logins of a whole class: every guardian and every student who has none yet, with slips to send or print. */
export default async function FamilyLoginsPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{class?:string}>}){
  const admin=await requireAdminPage(),{locale}=await params,{class:wanted}=await searchParams;
  const [t,digits]=await Promise.all([getTranslations('accounts.families'),dashboardDigits(admin.id)]);
  const groups=inClassOrder(await CenterClassGroup.find({active:true}).select('name level academicYear').limit(200)
    .lean<{_id:unknown;name:{bn:string;en?:string};level?:string;academicYear:number}[]>(),group=>({id:String(group._id),name:group.name,level:group.level,year:group.academicYear}));
  const chosen=typeof wanted==='string'&&mongoose.isValidObjectId(wanted)?groups.find(group=>String(group._id)===wanted):undefined;
  const word=(name:{bn:string;en?:string})=>locale==='en'&&name.en||name.bn;
  const students=chosen?await CenterStudent.find({classGroup:chosen._id,status:{$ne:'removed'}}).select('name studentId roll guardianName guardianPhone')
    .collation({locale:'en',numericOrdering:true}).sort({roll:1,_id:1}).limit(500).lean<Row[]>():[];
  const [guardians,logins]=await Promise.all([
    User.find({role:'parent',phone:{$in:students.map(row=>row.guardianPhone).filter(Boolean)}}).distinct('phone'),
    User.find({role:'student',centerStudent:{$in:students.map(row=>row._id)}}).distinct('centerStudent'),
  ]);
  const withGuardian=new Set(guardians.map(String)),withLogin=new Set(logins.map(String));
  return <>
    <AdminSectionTabs section="students" role={admin.role} pathname="/admin/accounts"/>
    <div className="admin-heading"><div><h1>{t('title')}</h1><p>{t('help')}</p></div></div>
    <nav className="wa-chips" aria-label={t('choose')}>{groups.map(group=><Link key={String(group._id)} className="admin-mini-button" href={`/admin/accounts/families?class=${group._id}`}
      aria-current={group===chosen?'page':undefined} data-family-class={String(group._id)}>{word(group.name)}</Link>)}</nav>
    {!chosen?<p className="admin-empty">{t('choose')}</p>:!students.length?<p className="admin-empty">{t('noStudent')}</p>:
      <FamilyLogins key={String(chosen._id)} digits={digits} loginUrl={`${siteOrigin()}/${locale}/login`} summary={t('students',{className:word(chosen.name),count:formatNumber(students.length,digits)})}
        rows={students.map(row=>({id:String(row._id),name:word(row.name),phone:row.guardianPhone||'',
          guardian:withGuardian.has(row.guardianPhone||''),student:withLogin.has(String(row._id))}))}/>}
  </>;
}
