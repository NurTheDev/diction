"use client";
import {DayInput} from '@/components/admin/popover';
import {useActionState,useState} from 'react';
import {useTranslations} from 'next-intl';
import {saveAttendance} from '@/actions/academic';
import type {ActionState} from '@/actions/admin';

export type TeacherBatchOption={id:string;name:string;students:{id:string;name:string}[]};
const initial:ActionState={status:'idle'};
function Feedback({state}:{state:ActionState}){
  const t=useTranslations('academic');
  return state.status==='idle'?null:<p role="status" className={`admin-feedback ${state.status==='ok'?'':'error'}`}>
    {state.status==='ok'?t('saved'):t('error')}
  </p>;
}
export function TeacherForms({batches}:{batches:TeacherBatchOption[]}){
  const t=useTranslations('academic');
  const [attendanceBatch,setAttendanceBatch]=useState('');
  const [state,action,pending]=useActionState(saveAttendance,initial);
  const selected=batches.find(batch=>batch.id===attendanceBatch);
  return <div className="portal-actions portal-actions-attendance"><section className="portal-card" id="attendance">
    <div className="portal-card-head"><div className="portal-icon green">✓</div><div>
      <span>{t('teacherPortal')}</span><h2>{t('recordAttendance')}</h2>
    </div></div>
    <form className="admin-edit" action={action}><div className="portal-form-grid">
      <label>{t('batch')}<select className="admin-select" value={attendanceBatch}
        onChange={event=>setAttendanceBatch(event.target.value)} required>
        <option value="">{t('choose')}</option>
        {batches.map(batch=><option key={batch.id} value={batch.id}>{batch.name}</option>)}
      </select><input type="hidden" name="batch" value={attendanceBatch}/></label>
      <label>{t('student')}<select name="student" className="admin-select" required key={attendanceBatch}>
        <option value="">{t('choose')}</option>
        {selected?.students.map(student=><option key={student.id} value={student.id}>{student.name}</option>)}
      </select></label>
      <label>{t('date')}<DayInput name="day" required/></label>
      <label>{t('status')}<select className="admin-select" name="status">
        <option value="present">{t('present')}</option>
        <option value="absent">{t('absent')}</option>
        <option value="late">{t('late')}</option>
      </select></label>
    </div>
    <button className="button button-navy" disabled={pending}>{pending?t('saving'):t('save')}</button>
    <Feedback state={state}/></form>
  </section></div>;
}
