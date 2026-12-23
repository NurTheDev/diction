'use client';
/** Leave a student out of one exam, or bring them back. Nothing typed and saved is lost either way,
    so it is one press with no question asked; the list below the grid is the undo. */
import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {useTranslations} from 'next-intl';
import {formatNumber,type Digits} from '@/lib/admin/format';
import {examParticipationAction} from '@/actions/center-exams';

export function ExamParticipationButton({examId,studentId,name,takesPart,onDone}:{
  examId:string;studentId:string;name:string;takesPart:boolean;onDone?:()=>void;
}){
  const t=useTranslations('exams');
  const router=useRouter();
  const [pending,start]=useTransition();
  const [error,setError]=useState('');
  return <>
    <button type="button" className="admin-mini-button" data-exam-participation={takesPart?'include':'exclude'} data-participant={studentId}
      disabled={pending} aria-label={t(takesPart?'leftOut.includeLabel':'leftOut.excludeLabel',{student:name})}
      onClick={()=>start(async()=>{
        setError('');
        const form=new FormData();
        form.set('exam',examId);form.set('student',studentId);form.set('takesPart',takesPart?'yes':'no');
        const out=await examParticipationAction({status:'idle'},form).catch(()=>({status:'error' as const,messageKey:'errors.failed'}));
        if(out.status==='ok'){onDone?.();router.refresh()}
        else setError(t(out.messageKey||'errors.failed'));
      })}>{t(takesPart?'leftOut.include':'leftOut.exclude')}</button>
    {error&&<span role="alert">{error}</span>}
  </>;
}

export function LeftOutStudents({examId,students,editable,digits}:{
  examId:string;students:{id:string;name:string;roll:string;hasMarks:boolean}[];editable:boolean;digits:Digits;
}){
  const t=useTranslations('exams');
  if(!students.length)return null;
  return <section className="exam-left-out" data-exam-left-out>
    <h3>{t('leftOut.heading',{count:formatNumber(students.length,digits)})}</h3>
    <p className="admin-help">{t('leftOut.help')}</p>
    <ul>{students.map(student=><li key={student.id} data-left-out={student.id}>
      <span>{student.roll?`${student.roll} · `:''}<strong>{student.name}</strong>{student.hasMarks&&<small>{t('leftOut.marksKept')}</small>}</span>
      {editable&&<ExamParticipationButton examId={examId} studentId={student.id} name={student.name} takesPart/>}
    </li>)}</ul>
  </section>;
}
