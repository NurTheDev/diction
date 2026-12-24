import {getTranslations} from 'next-intl/server';
import {Student,Batch,Attendance} from '@/models/Academic';
import {User} from '@/models/User';
import {Pagination} from '@/components/admin/pagination';
import type {Types} from 'mongoose';

type Profile={_id:Types.ObjectId;user:Types.ObjectId;batches:Types.ObjectId[]};
type AttendanceRow={_id:Types.ObjectId;student:Types.ObjectId;batch:Types.ObjectId;day:string;status:'present'|'absent'|'late'};
/** Attendance history for each currently enrolled batch. Centre results have their own portal page. */
export async function AcademicHistory({role,userId,locale,page}:{role:'student'|'parent';userId:string;locale:string;page:number}){
  const [t,academic]=await Promise.all([getTranslations('history'),getTranslations('academic')]);
  const profiles:Profile[]=await Student.find(role==='student'?{user:userId}:{parent:userId})
    .select('user batches').limit(role==='student'?1:50).lean();
  const userDocs=await User.find({_id:{$in:profiles.map(p=>p.user)}}).select('name').lean();
  const userNames=new Map(userDocs.map(user=>[String(user._id),user.name]));
  const names=new Map(profiles.map(p=>[String(p._id),userNames.get(String(p.user))||'—']));
  const path=role==='student'?'/dashboard/history':'/parent/history';
  const scope=profiles.map(p=>({student:p._id,batch:{$in:p.batches}}));
  const [total,attendance]:[number,AttendanceRow[]]=scope.length
    ?await Promise.all([
      Attendance.countDocuments({$or:scope}),
      Attendance.find({$or:scope}).select('student batch day status')
        .sort({day:-1,createdAt:-1,_id:-1}).skip((page-1)*20).limit(20).lean<AttendanceRow[]>(),
    ]):[0,[]];
  const batches=await Batch.find({_id:{$in:attendance.map(row=>row.batch)}}).select('titleBn titleEn').lean();
  const batchNames=new Map(batches.map(batch=>[String(batch._id),locale==='bn'?batch.titleBn:batch.titleEn]));
  return <div className="plain wrap">
    <div className="admin-heading"><div><span className="section-tag">✦ &nbsp; {t('section')}</span>
      <h1>{t('title')}</h1><p>{t('description')}</p></div></div>
    <div className="notice-box">{t('note')}</div>
    <section className="admin-panel"><div className="admin-panel-head"><h2>{t('attendance')}</h2></div>
      {attendance.length?<div className="admin-table-wrap"><table className="admin-table admin-responsive-table">
        <thead><tr>{role==='parent'&&<th>{t('student')}</th>}<th>{t('batch')}</th><th>{t('date')}</th><th>{t('status')}</th></tr></thead>
        <tbody>{attendance.map(row=><tr key={String(row._id)}>
          {role==='parent'&&<td data-label={t('student')}>{names.get(String(row.student))||'—'}</td>}
          <td data-label={t('batch')}>{batchNames.get(String(row.batch))||'—'}</td><td data-label={t('date')}>{row.day}</td><td data-label={t('status')}>{academic(row.status)}</td>
        </tr>)}</tbody>
      </table></div>:<p className="admin-empty">{t('noAttendance')}</p>}
      <Pagination path={path} page={page} totalPages={Math.ceil(total/20)}/>
    </section>
  </div>;
}
