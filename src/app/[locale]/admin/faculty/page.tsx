import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getFeaturePermission,requireFeaturePage} from '@/lib/admin/guard';
import {canChangeArchivedKind} from '@/lib/admin/individual-permissions';
import {pageNumber} from '@/lib/admin/helpers';
import {listHref} from '@/lib/admin/form-box-href';
import {safeImage} from '@/lib/safe-image';
import {findTeachers,teacherDirectory,TEACHER_VIEWS,type TeacherView} from '@/lib/teachers/directory-read';
import {TeacherContent} from '@/models/PublicContent';
import {TeacherCandidate} from '@/models/TeacherCandidate';
import {PortalAccountForm} from '@/components/admin/academic-forms';
import {AccountEdit,AccountToggle,NewPassword} from '@/components/admin/account-toggle';
import {FacultyForm,KeepFirst,TeacherLoginLink} from '@/components/admin/site/faculty-form';
import {FormBox} from '@/components/admin/form-box';
import {NameMark} from '@/components/admin/name-mark';
import {Pagination} from '@/components/admin/pagination';
import {RowControls} from '@/components/admin/row-controls';
import {AdminSectionTabs} from '@/components/admin/section-tabs';

const PER_PAGE=20;
type Query={q?:string;view?:string;page?:string;edit?:string;new?:string;for?:string;login?:string};

/** Every teacher once: the classes they take, their website profile and their login. */
export default async function Teachers({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Query>}){
  const viewer=await requireFeaturePage('faculty'),admin=viewer.role==='admin'||viewer.role==='superadmin',logins=admin||viewer.role==='staff';
  const canArchive=logins&&canChangeArchivedKind(viewer.role,viewer.featurePermissions,'teacher'),canWrite=!!await getFeaturePermission('faculty','write');
  const [{locale},query,t]=await Promise.all([params,searchParams,getTranslations('teacherList')]);
  const word=(pair:{bn:string;en:string})=>(locale==='en'?pair.en:pair.bn)||pair.bn;
  const views=TEACHER_VIEWS.filter(view=>logins||view!=='nologin'),view:TeacherView=views.find(item=>item===query.view)||'all';
  const q=(query.q||'').trim().slice(0,80),{for:forLogin,login:loginFor,...list}=query;
  const every=await teacherDirectory({logins,cvs:admin}),found=findTeachers(every,q,view);
  const pages=Math.ceil(found.length/PER_PAGE),page=Math.min(pageNumber(query.page),Math.max(pages,1)),rows=found.slice((page-1)*PER_PAGE,page*PER_PAGE);
  const href=(form:Record<string,string>={})=>listHref('/admin/faculty',list,form),own=viewer.role==='superadmin';

  const box=await (async()=>{
    if(canWrite&&query.edit){
      const id=every.find(row=>row.profile?.id===query.edit)?.profile?.id,x=id?await TeacherContent.findById(id).lean():null;
      return x&&<FormBox title={t('edit')} help={word(x.name)} closeHref={href()}><FacultyForm teacher={{id:String(x._id),slug:x.slug,nameBn:x.name.bn,nameEn:x.name.en,
        qualificationBn:x.qualification.bn,qualificationEn:x.qualification.en,bioBn:x.bio?.bn||'',bioEn:x.bio?.en||'',director:x.director,published:x.published,order:x.order,photoUrl:x.photoUrl||''}}/></FormBox>;
    }
    if(admin&&loginFor){
      const row=every.find(item=>item.profile?.id===loginFor);
      if(!row?.profile)return null;
      const free=every.flatMap(item=>item.login&&!item.profile?[{id:item.login.id,name:item.login.name,contact:item.login.phone||item.login.email}]:[]);
      const cv=row.cv?await TeacherCandidate.findOne({candidateId:row.cv}).select('email phones').lean<{email?:string;phones?:{normalized:string}[]}|null>():null;
      return <FormBox title={t(row.login?'changeLogin':'makeLogin')} help={word(row.name)} closeHref={href()}><KeepFirst key={row.profile.id}>
        {free.length>0&&<TeacherLoginLink profile={row.profile.id} logins={free}/>}
        {row.login?!free.length&&<p className="admin-empty">{t('noOtherLogin')}</p>:<>
          {free.length>0&&<h3 className="form-box-or">{t('orNewLogin')}</h3>}
          <PortalAccountForm role="teacher" profile={row.profile.id} canManageStaff={own} start={{name:row.name.bn,email:cv?.email,phone:cv?.phones?.[0]?.normalized}}/></>}
      </KeepFirst></FormBox>;
    }
    if(canWrite&&query.new==='1'){
      const login=admin?every.find(row=>!row.profile&&row.login?.id===forLogin)?.login:undefined;
      return <FormBox title={t(login?'addSite':'add')} help={login?.name} closeHref={href()}><FacultyForm login={login&&{id:login.id,name:login.name}} canLogin={admin} canManageStaff={own}/></FormBox>;
    }
    return null;
  })();

  return <>
    <AdminSectionTabs section="classes" role={viewer.role} pathname="/admin/faculty"/>
    <div className="admin-heading"><div><h1>{t('title')}</h1><p>{t(logins?'desc':'descSite')}</p></div>
      {canWrite&&<Link className="button button-navy" href={href({new:'1'})}>+ {t('add')}</Link>}</div>
    {box}
    <form className="admin-filter"><input name="q" className="admin-input" defaultValue={q} placeholder={t(logins?'search':'searchSite')} aria-label={t(logins?'search':'searchSite')}/>
      <select name="view" className="admin-select" defaultValue={view} aria-label={t('show')}>{views.map(item=><option key={item} value={item}>{t(`views.${item}`)}</option>)}</select>
      <button className="admin-mini-button">{t('find')}</button></form>
    <section className="admin-panel">
      {rows.length?<div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-teacher-list>
        <thead><tr><th>{t('teacher')}</th>{logins&&<th>{t('classes')}</th>}<th>{t('website')}</th>{logins&&<th>{t('login')}</th>}<th>{t('action')}</th></tr></thead>
        <tbody>{rows.map(({key,name,profile,login,cv})=>{
          const photo=safeImage(profile?.photoUrl||''),shown=word(name);
          return <tr key={key} data-teacher-row={key}>
            <td data-label={t('teacher')}><div className="content-table-title">{photo?<img src={photo} alt=""/>:<NameMark name={shown}/>}<span><strong>{shown}</strong>
              {profile&&<small>{word(profile.qualification)}</small>}</span></div></td>
            {logins&&<td data-label={t('classes')}>{login?.classes.length?login.classes.map(word).join(', '):<span className="admin-muted">{t('noClasses')}</span>}</td>}
            <td data-label={t('website')}>{profile?<span className={`admin-badge ${profile.published?'enabled':'disabled'}`}>{t(profile.published?'siteOn':'siteOff')}</span>
              :canWrite&&admin?<Link className="admin-mini-button" href={href({new:'1',for:login!.id})}>{t('addSite')}</Link>:t('none')}</td>
            {logins&&<td data-label={t('login')}>{login?<><span className={`admin-badge ${login.active?'enabled':'disabled'}`}>{t(login.active?'loginOn':'loginOff')}</span><br/><small>{login.phone||login.email}</small></>
              :admin?<Link className="admin-mini-button" href={href({login:profile!.id})}>{t('makeLogin')}</Link>:t('none')}</td>}
            <td data-label={t('action')}>{(canWrite||canArchive||admin)&&<details className="account-more"><summary className="admin-mini-button">{t('menu')}</summary><div className="account-more-items">
              {profile&&<>{logins&&<strong>{t('website')}</strong>}
                {canWrite&&<Link className="admin-mini-button" href={href({edit:profile.id})}>{t('edit')}</Link>}
                <RowControls kind="teacher" id={profile.id} name={shown} canDelete={admin} canArchive={canArchive} mode="inline"/></>}
              {login&&(admin||canArchive)&&<><strong>{t('login')}</strong>
                {admin&&<><AccountEdit id={login.id} name={login.name} email={login.email} phone={login.phone} parent={false}/>
                  <NewPassword id={login.id} name={login.name}/><AccountToggle id={login.id} active={login.active}/>
                  <Link className="admin-mini-button" href={`/admin/permissions?person=${login.id}`}>{t('permissions')}</Link>
                  {profile&&<Link className="admin-mini-button" href={href({login:profile.id})}>{t('changeLogin')}</Link>}</>}
                <RowControls kind="portalAccount" id={login.id} name={login.email||login.phone||login.name} canDelete={admin} canArchive={logins} mode="inline"/></>}
              {cv&&<><strong>{t('cv')}</strong><Link className="admin-mini-button" href={`/admin/teacher-cvs?q=${encodeURIComponent(cv)}`}>{t('openCv')}</Link></>}
            </div></details>}</td>
          </tr>})}</tbody></table></div>
      :<div className="admin-empty"><p>{t(q||view!=='all'?'noResults':'empty')}</p>{canWrite&&!q&&view==='all'&&<Link className="button button-navy" href={href({new:'1'})}>+ {t('add')}</Link>}</div>}
      <Pagination path="/admin/faculty" page={page} totalPages={pages} query={{q,view:view==='all'?'':view}}/>
    </section>
  </>;
}
