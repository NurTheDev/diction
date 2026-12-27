import {getTranslations} from 'next-intl/server';
import {FormBox} from '@/components/admin/form-box';
import {Pagination} from '@/components/admin/pagination';
import {Link} from '@/i18n/navigation';
import {formatDate} from '@/lib/admin/helpers';
import {postAudienceNames,postClasses,readablePosts} from '@/lib/portal/class-posts';
import {markNoticesSeen,noticeReachFor} from '@/lib/portal/notice-reads';
import {PortalNotice} from '@/models/PortalNotice';
import {NoticeControls,NoticeCreate,NoticeEditor} from './notice-controls';

type Role='admin'|'superadmin'|'teacher'|'student'|'parent';
const HOME:Record<string,string>={teacher:'/teacher/notices',student:'/dashboard/notices',parent:'/parent/notices'};

/** One list for everybody. The office sees every notice; a teacher sees what reached their classes and their own drafts;
    students and parents see what was sent to their class or shift. */
export async function NoticeLibrary({user,locale,page,adding=false}:{user:{id:string;role:Role};locale:string;page:number;adding?:boolean}){
  const [t,academic]=await Promise.all([getTranslations('portalNotices'),getTranslations('academic')]);
  const admin=user.role==='admin'||user.role==='superadmin',writes=admin||user.role==='teacher';
  const path=HOME[user.role]||'/admin/portal-notices',lang=locale==='bn'?'bn':'en';
  const filter=admin?{}:{$and:[user.role==='teacher'?{$or:[{published:true},{createdBy:user.id}]}:{published:true},await readablePosts(user)]};
  const [total,items,classes]=await Promise.all([
    PortalNotice.countDocuments(filter),
    PortalNotice.find(filter).select('title body batch classGroup shift published createdBy createdAt').sort({createdAt:-1,_id:-1}).skip((page-1)*20).limit(20).lean(),
    writes&&adding?postClasses(user,locale):[],
  ]);
  /* Roadmap #20: a portal reader's visit marks what it shows as seen; the office sees how far each notice reached. */
  const published=items.filter(i=>i.published).map(i=>({id:String(i._id),batch:i.batch&&String(i.batch),classGroup:i.classGroup&&String(i.classGroup),shift:i.shift}));
  const [reach,audience]=await Promise.all([
    writes?noticeReachFor(published):null,
    postAudienceNames(items,locale),
    admin?Promise.resolve():markNoticesSeen(user.id,published.map(n=>n.id)),
  ]);
  return <div className={admin?'':'plain wrap'}>
    <div className="admin-heading">
      <div>
        {!admin&&<Link href="/portal" className="text-link">← {academic('backToPortal')}</Link>}
        <h1>{t('title')}</h1><p>{t(writes?'writerHelp':'description')}</p>
      </div>
      {writes&&<Link className="button button-navy" href={`${path}?new=1`} data-notice-new>{t('newTitle')}</Link>}
    </div>
    {adding&&writes&&<FormBox title={t('newTitle')} closeHref={path}>
      {classes.length?<NoticeCreate classes={classes}/>:<p className="admin-empty">{t('noClass')}</p>}
    </FormBox>}
    <section className="admin-panel">
      {items.length?<div className="private-notice-list">{items.map(item=>{
        const id=String(item._id),seen=reach?.get(id),mine=admin||user.role==='teacher'&&String(item.createdBy)===user.id&&!!item.classGroup;
        return <article key={id} className="private-notice">
          <div className="private-notice-heading"><h3>{item.title[lang]}</h3>
            {writes&&!item.published&&<span className="admin-badge disabled">{t('draft')}</span>}</div>
          <p className="private-notice-meta"><span data-notice-audience>{audience(item)}</span> · <time dateTime={item.createdAt.toISOString()}>{formatDate(item.createdAt,locale)}</time>
            {seen&&<> · <span data-notice-reach>{t('seenBy',seen)}</span></>}</p>
          <p className="private-notice-body">{item.body[lang]}</p>
          {mine&&<div className="private-notice-actions">
            {!item.published&&<NoticeEditor id={id} values={{titleBn:item.title.bn,titleEn:item.title.en,bodyBn:item.body.bn,bodyEn:item.body.en}}/>}
            <NoticeControls id={id} published={item.published} canDelete={admin} name={item.title[lang]||item.title.bn}/>
          </div>}
        </article>})}</div>:<p className="admin-empty">{t('empty')}</p>}
      <Pagination path={path} page={page} totalPages={Math.ceil(total/20)}/>
    </section>
  </div>;
}
