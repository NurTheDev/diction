import {getTranslations} from 'next-intl/server';
import {FormBox} from '@/components/admin/form-box';
import {MaterialControls,MaterialUpload} from '@/components/admin/material-controls';
import {Pagination} from '@/components/admin/pagination';
import {Link} from '@/i18n/navigation';
import {formatDate} from '@/lib/admin/helpers';
import {postAudienceNames,postClasses,readablePosts} from '@/lib/portal/class-posts';
import {LearningMaterial} from '@/models/LearningMaterial';

type Role='admin'|'superadmin'|'teacher'|'student'|'parent';
const HOME:Record<string,string>={teacher:'/teacher/materials',student:'/dashboard/materials',parent:'/parent/materials'};

/** PDFs sent to a class or one of its shifts. Students and parents see only what was sent to theirs. */
export async function MaterialLibrary({user,locale,page,adding=false}:{user:{id:string;role:Role};locale:string;page:number;adding?:boolean}){
  const [t,academic]=await Promise.all([getTranslations('materials'),getTranslations('academic')]);
  const admin=user.role==='admin'||user.role==='superadmin',writes=admin||user.role==='teacher';
  const path=HOME[user.role]||'/admin/materials',lang=locale==='bn'?'bn':'en';
  const filter=admin?{}:{$and:[writes?{}:{published:true},await readablePosts(user)]};
  const [total,items,classes]=await Promise.all([
    LearningMaterial.countDocuments(filter),
    LearningMaterial.find(filter).select('title description batch classGroup shift published createdBy createdAt').sort({createdAt:-1,_id:-1}).skip((page-1)*20).limit(20).lean(),
    writes&&adding?postClasses(user,locale):[],
  ]);
  const audience=await postAudienceNames(items,locale);
  return <div className={admin?'':'plain wrap'}>
    <div className="admin-heading">
      <div>
        {!admin&&<Link href="/portal" className="text-link">← {academic('backToPortal')}</Link>}
        <h1>{t('title')}</h1><p>{t(writes?'writerHelp':'description')}</p>
      </div>
      {writes&&<Link className="button button-navy" href={`${path}?new=1`} data-material-new>{t('uploadTitle')}</Link>}
    </div>
    {adding&&writes&&<FormBox title={t('uploadTitle')} closeHref={path}>
      {classes.length?<MaterialUpload classes={classes}/>:<p className="admin-empty">{t('noClass')}</p>}
    </FormBox>}
    <section className="admin-panel">
      {items.length?<div className="admin-table-wrap"><table className="admin-table admin-responsive-table">
        <thead><tr><th>{t('material')}</th><th>{t('class')}</th><th>{t('date')}</th>{writes&&<th>{t('status')}</th>}<th>{t('actions')}</th></tr></thead>
        <tbody>{items.map(item=>{
          const id=String(item._id),mine=admin||user.role==='teacher'&&String(item.createdBy)===user.id&&!!item.classGroup;
          return <tr key={id}>
            <td data-label={t('material')}><div><strong>{item.title[lang]}</strong>{item.description?.[lang]&&<div>{item.description[lang]}</div>}</div></td>
            <td data-label={t('class')}>{audience(item)}</td>
            <td data-label={t('date')}>{formatDate(item.createdAt,locale)}</td>
            {writes&&<td data-label={t('status')}><span className={`admin-badge ${item.published?'enabled':'disabled'}`}>{t(item.published?'published':'draft')}</span></td>}
            <td data-label={t('actions')}><a className="admin-mini-button" href={`/api/materials/${id}`}>{t('download')}</a>
              {mine&&<MaterialControls id={id} published={item.published} canDelete={admin} name={item.title[lang]||item.title.bn}/>}</td>
          </tr>})}</tbody>
      </table></div>:<p className="admin-empty">{t('empty')}</p>}
      <Pagination path={path} page={page} totalPages={Math.ceil(total/20)}/>
    </section>
  </div>;
}
