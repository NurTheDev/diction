'use client';
/** Published result messages use the same approved push/SMS split as every other staff send. */
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import type {Digits} from '@/lib/admin/format';
import {ResultSmsSample,type SmsSample} from './result-sms-sample';
import SendSmsDialog from '@/components/admin/sms/send-sms-dialog';

export function SendExamResults({exam,published,sample,classes=[],template,canSms=false}:{exam:string;published:boolean;digits:Digits;sample?:SmsSample|null;classes?:{id:string;name:string}[];template?:string;canSms?:boolean}){
  const t=useTranslations('exams');
  const [selected,setSelected]=useState<{id:string;name:string}|null>(null);
  return <div className="center-exam-send" data-exam-send>
    <p className="admin-help">{published?t('results.sendHelp'):t('results.draftHelp')}</p>
    <ResultSmsSample sample={sample}/>
    <p className="admin-help">{t('errors.smsPreviewRequired')}</p>
    {canSms&&template&&classes.map(group=><button type="button" className="admin-mini-button" key={group.id}
      onClick={()=>setSelected(group)} data-result-delivery-class={group.id}>{group.name} · {t('results.sendButton')}</button>)}
    {selected&&template&&<SendSmsDialog open onClose={()=>setSelected(null)}
      request={{source:'examResults',exam,classGroup:selected.id}}
      templates={[{key:'exam_result',name:t('results.heading'),body:template,active:true,edited:false}]}
      defaultTemplateKey="exam_result" title={selected.name} onSent={()=>{window.location.reload()}}/>}
    <p className="admin-help" data-exam-send-links>
      <Link className="admin-mini-button" href="/admin/sms?template=exam_result" data-exam-send-history>{t('results.historyLink')}</Link>
    </p>
  </div>;
}
