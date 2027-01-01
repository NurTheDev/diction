import mongoose from 'mongoose';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {requireFeaturePage} from '@/lib/admin/guard';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {CenterSessionMove} from '@/models/CenterSessionMove';
import {UndoSessionButton} from '@/components/admin/classes/class-session-move';
import {formatNumber} from '@/lib/admin/format';
import {sessionUndoMs} from '@/lib/classes/new-year-rules';
import {dashboardDigits} from '@/lib/admin/digits';
export const dynamic='force-dynamic';
type Move={_id:mongoose.Types.ObjectId;source:mongoose.Types.ObjectId;target:mongoose.Types.ObjectId;month:string;
  createdAt:Date;status:string;reason:string;auto?:boolean;archivedSource:boolean;rows:{student:mongoose.Types.ObjectId}[]};
export default async function SessionMoveDetail({params}:{params:Promise<{locale:string;id:string}>}){
 const admin=await requireFeaturePage('classes','write');await requireFeaturePage('students','write');await requireFeaturePage('payments','write');
 const {locale,id}=await params,t=await getTranslations('center.sessionMove'),digits=await dashboardDigits(admin.id);
 const move=mongoose.isValidObjectId(id)?await CenterSessionMove.findById(id).lean<Move|null>():null;
 if(!move)return <><Link href="/admin/classes">← {t('source')}</Link><h1>{t('error')}</h1></>;
 const [classes,students]=await Promise.all([
  CenterClassGroup.find({_id:{$in:[move.source,move.target]}}).select('name').lean<{_id:mongoose.Types.ObjectId;name:{bn:string;en?:string}}[]>(),
  CenterStudent.find({_id:{$in:move.rows.map(r=>r.student)}}).select('studentId name').lean<{_id:mongoose.Types.ObjectId;studentId:string;name:{bn:string;en?:string}}[]>()]);
 const label=(key:mongoose.Types.ObjectId)=>{const c=classes.find(x=>String(x._id)===String(key));return (locale==='en'?c?.name.en:c?.name.bn)||c?.name.bn||String(key)};
 const expires=move.createdAt.getTime()+sessionUndoMs(move.auto);
 return <><div className="admin-heading"><div><Link href="/admin/classes">← {t('source')}</Link><h1>{t('detailTitle')}</h1>
  <p className="admin-help">{label(move.source)} → {label(move.target)} · {move.month} · {move.reason}</p></div></div>
  <section className="admin-panel" data-session-detail><div className="admin-panel-body">
   <p>{t('count',{count:formatNumber(move.rows.length,digits)})}</p>
   <p className="admin-help">{t(move.auto?'undoUntilAuto':'undoUntil')}</p>
   <ul>{students.map(s=><li key={String(s._id)}>{(locale==='en'?s.name.en:s.name.bn)||s.name.bn} · {s.studentId}</li>)}</ul>
   {move.status==='undone'?<p>{t('undoAlready')}</p>
    :Date.now()>=expires?<p>{t('expired')}</p>
    :<UndoSessionButton id={id}/>}
  </div></section>
 </>;
}
