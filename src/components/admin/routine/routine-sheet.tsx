'use client';
import {useState,useTransition} from 'react';
import {useTranslations} from 'next-intl';
import {useRouter} from '@/i18n/navigation';
import {applySheetAction,dropSheetAction,makeSheetScript} from '@/actions/routine-sheet';
import {applyExamSheetAction,dropExamSheetAction,makeExamSheetScript} from '@/actions/exam-sheet';

/** Start what the sheet sent, or throw it away. */
export function RoutineSheetUse({sign,ready,exams=false}:{sign:string;ready:boolean;/** The spreadsheet of the monthly exams. */exams?:boolean}){
  const t=useTranslations('routine.sheet'),own=useTranslations('examRoutine.sheet'),router=useRouter(),[busy,start]=useTransition();
  const [answer,setAnswer]=useState<'ok'|'none'|'errors'|'changed'|'error'|null>(null);
  const run=(work:()=>Promise<{status:'ok'|'none'|'errors'|'changed'|'error'}>,quiet=false)=>start(async()=>{
    setAnswer(null);
    const {status}=await work().catch(()=>({status:'error' as const}));
    if(!quiet||status!=='ok')setAnswer(status);
    router.refresh();
  });
  return <div className="rs-use">
    {ready&&<p className="admin-help">{(exams?own:t)('useHelp')}</p>}
    {sign&&<div className="report-toolbar">
      {ready&&<button type="button" className="button button-navy" disabled={busy} onClick={()=>run(()=>(exams?applyExamSheetAction:applySheetAction)(sign))} data-sheet-use>{t(busy?'using':'use')}</button>}
      <button type="button" className="button button-outline" disabled={busy} onClick={()=>run(exams?dropExamSheetAction:dropSheetAction,true)} data-sheet-drop>{t('drop')}</button>
    </div>}
    {answer&&<p role="status" className={`admin-feedback${answer==='ok'?'':' error'}`} data-sheet-answer={answer}>{t(`answer.${answer}`)}</p>}
  </div>;
}

/** Connect the spreadsheet once: a script with a token of its own, pasted into Google Sheets. */
export function RoutineSheetSetup({linked,exams=false}:{linked:boolean;exams?:boolean}){
  const t=useTranslations('routine.sheet'),own=useTranslations('examRoutine.sheet'),[busy,start]=useTransition();
  const [script,setScript]=useState(''),[failed,setFailed]=useState(false),[copied,setCopied]=useState(false);
  const make=()=>start(async()=>{const made=await (exams?makeExamSheetScript:makeSheetScript)().catch(()=>({error:true as const,script:undefined}));setFailed(!made.script);setScript(made.script||'')});
  return <details className="cloud-drive" data-sheet-setup open={!linked||!!script||undefined}>
    <summary>{t(linked?'setup.again':'setup.open')}</summary>
    <p>{t('setup.why')}</p>{linked&&!script&&<p>{t('setup.againWarn')}</p>}
    {!script?<><button type="button" className="button button-navy" disabled={busy} onClick={make} data-sheet-start>{t(busy?'setup.working':'setup.start')}</button>
      {failed&&<p role="alert" className="admin-feedback error">{t('setup.error')}</p>}</>:<>
      <label className="cloud-script">{t('setup.script')}<textarea readOnly rows={6} value={script} data-sheet-script onFocus={event=>event.currentTarget.select()}/></label>
      <div className="report-toolbar"><button type="button" className="button button-navy" data-sheet-copy onClick={async()=>{try{await navigator.clipboard.writeText(script);setCopied(true)}catch{/* the box can still be copied by hand */}}}>{t(copied?'setup.copied':'setup.copy')}</button>
        <a className="button button-outline" href={exams?'https://docs.google.com/spreadsheets':'https://sheets.new'} target="_blank" rel="noreferrer">{exams?own('openSheets'):t('setup.newSheet')}</a></div>
      <ol className="cloud-steps">{((exams?own.raw('steps'):t.raw('setup.steps')) as string[]).map(step=><li key={step}>{step}</li>)}</ol></>}
  </details>;
}
