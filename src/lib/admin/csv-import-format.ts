import {parseCsvGrid} from '@/lib/leads/import-csv';
import {csvCell,CSV_BOM} from '@/lib/leads/funnel-csv';
import {normalizePhone} from '@/lib/center/phone';
import {safeImage} from '@/lib/safe-image';
import {LEAD_SOURCES,LEAD_STATUSES} from '@/lib/leads/vocab';
import {TEACHER_RATINGS,TEACHER_SOURCES,TEACHER_STATUSES} from '@/lib/teachers/vocab';
import {readAvailability,readSubjectsText} from '@/lib/teachers/subjects';

/** Narrow write-only templates: exported audit/relationship columns are intentionally excluded. */
export const importColumns={
  visitors:['Visitor ID','Visit date','Student name','Guardian name','Phone numbers','Class label','Class number','School','Source','Interested in','Status','Do not contact','Next follow-up'],
  students:['Student ID','Name (Bangla)','Name (English)','Class ID','Roll','School','Guardian name','Guardian phone','Student phone','Alternative phone','Email','Address','Admission date','Start month','Monthly fee','SMS opt-out','Notes'],
  classes:['Class ID','Name (Bangla)','Name (English)','Academic year','Level','Shift','Room','Monthly fee','Fee free','Active','Order'],
  candidates:['Candidate ID','Received date','Name','Phone numbers','Email','Department','University','Current institute','Subjects as written','Availability as written','Expected salary','Status','Rating','Source'],
  faculty:['Slug','Name (Bangla)','Name (English)','Qualification (Bangla)','Qualification (English)','Bio (Bangla)','Bio (English)','Director','Published','Order','Photo URL'],
} as const;
export type ImportKind=keyof typeof importColumns;
export const importKinds=Object.keys(importColumns) as ImportKind[];
// i18n-scan-allow-start: example record data in the downloadable CSV, not interface text.
export const importExample:Record<ImportKind,string[]>={
  visitors:['V-2026-0001','2026-12-06','Example Visitor','Example Guardian','01700000000','Class 9','9','','walk_in','','new','false',''],
  students:['ST-0001','উদাহরণ শিক্ষার্থী','Example Student','PASTE_CLASS_ID','','','অভিভাবক','01700000000','','','','','2026-12-06','2026-12','1000','false',''],
  classes:['','নবম শ্রেণি','Class Nine','2026','9','morning','101','1000','false','true','0'],
  candidates:['CV-2026-0001','2026-12-06','Example Applicant','01700000000','','','','','Math','','','new','unrated','walk_in'],
  faculty:['example-teacher','শিক্ষকের নাম','Example Teacher','এমএসসি','MSc','','','false','false','0',''],
};
// i18n-scan-allow-end
export function importTemplate(kind:ImportKind):string{
  return CSV_BOM+[importColumns[kind],importExample[kind]].map(row=>row.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
export type ImportIssue={field:string;code:'required'|'invalid'|'duplicate'|'notFound'|'conflict'|'deleted'|'example'};
export type ParsedImportRow={row:number;identity:string;patch:Record<string,unknown>;issues:ImportIssue[]};
const day=(s:string)=>/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const month=(s:string)=>/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(s);
const email=(s:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)&&s.length<=254;
export function parseImport(kind:ImportKind,text:string):ParsedImportRow[]{
  if(text.length>1024*1024)throw Error('size');
  const grid=parseCsvGrid(text);
  if(!grid.length||grid[0].length!==importColumns[kind].length||grid[0].some((v,i)=>v.trim()!==importColumns[kind][i]))throw Error('headers');
  if(grid.length<2||grid.length>501)throw Error('rows');
  const seen=new Set<string>();
  return grid.slice(1).map((values,index)=>{
    const issues:ImportIssue[]=[];
    const get=(key:string)=>String(values[importColumns[kind].indexOf(key as never)]||'').trim();
    const fail=(field:string,code:ImportIssue['code'])=>issues.push({field,code});
    if(values.length!==grid[0].length)fail('CSV','invalid');
    if(values.length===importExample[kind].length&&values.every((v,i)=>v===importExample[kind][i]))fail('CSV','example');
    const patch:Record<string,unknown>={};
    const plain=(column:string,path:string,max=200,required=false)=>{
      const value=get(column);
      if(!value){if(required)fail(column,'required');return}
      if(value.length>max||/[\u0000-\u0008\u000b\u000e-\u001f]/.test(value))fail(column,'invalid');
      else patch[path]=value;
    };
    const bool=(column:string,path:string)=>{const v=get(column).toLowerCase();if(!v)return;if(!['true','false'].includes(v))fail(column,'invalid');else patch[path]=v==='true'};
    const integer=(column:string,path:string,max=100000000,min=0)=>{const v=get(column);if(!v)return;if(!/^\d+$/.test(v)||Number(v)>max||Number(v)<min)fail(column,'invalid');else patch[path]=Number(v)};
    const date=(column:string,path:string)=>{const v=get(column);if(!v)return;if(!day(v))fail(column,'invalid');else patch[path]=v};
    const phones=(column:string,path:string,required=false)=>{
      const v=get(column);if(!v){if(required)fail(column,'required');return}
      const normalized=v.split(';').map(p=>normalizePhone(p));
      if(normalized.some(p=>!p)||new Set(normalized).size!==normalized.length)fail(column,'invalid');
      else patch[path]=v.split(';').map((p,i)=>({original:p.trim(),normalized:normalized[i]}));
    };
    let identity='';
    switch(kind){
      case 'visitors':{
        identity=get('Visitor ID');if(!/^V-\d{4}-\d{4,8}$/.test(identity))fail('Visitor ID','invalid');
        date('Visit date','date');plain('Student name','studentName',120,true);plain('Guardian name','guardianName',120);
        phones('Phone numbers','phones');plain('Class label','classLabel',80);integer('Class number','classGroup',12,1);
        plain('School','school',160);plain('Interested in','interestedIn',200);
        const source=get('Source'),status=get('Status');if(source){if(!(LEAD_SOURCES as readonly string[]).includes(source))fail('Source','invalid');else patch.source=source}
        if(status){if(!(LEAD_STATUSES as readonly string[]).includes(status))fail('Status','invalid');else patch.status=status}
        bool('Do not contact','doNotContact');date('Next follow-up','nextFollowUp');
        if(status==='do_not_contact')patch.doNotContact=true;
        patch.leadId=identity;break;
      }
      case 'students':{
        identity=get('Student ID');if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(identity))fail('Student ID','invalid');
        plain('Name (Bangla)','name.bn',200,true);plain('Name (English)','name.en',200);
        const classId=get('Class ID');if(!/^[a-f\d]{24}$/i.test(classId))fail('Class ID','invalid');else patch.classGroup=classId;
        plain('Roll','roll',40);plain('School','school',160);plain('Guardian name','guardianName',120);
        for(const [col,path] of [['Guardian phone','guardianPhone'],['Student phone','studentPhone'],['Alternative phone','altPhone']]){
          const raw=get(col);if(raw){const phone=normalizePhone(raw);if(!phone)fail(col,'invalid');else patch[path]=phone}
        }
        const address=get('Email');if(address){if(!email(address))fail('Email','invalid');else patch.email=address.toLowerCase()}
        plain('Address','address',500);date('Admission date','admissionDate');
        const start=get('Start month');if(start){if(!month(start))fail('Start month','invalid');else patch.startMonth={year:Number(start.slice(0,4)),month:Number(start.slice(5))}}
        integer('Monthly fee','monthlyFee');bool('SMS opt-out','smsOptOut');plain('Notes','notes',3000);
        patch.studentId=identity;break;
      }
      case 'classes':{
        identity=get('Class ID');if(identity&&!/^[a-f\d]{24}$/i.test(identity))fail('Class ID','invalid');
        plain('Name (Bangla)','name.bn',200,true);plain('Name (English)','name.en',200);
        integer('Academic year','academicYear',2200,1900);if(!get('Academic year'))fail('Academic year','required');
        plain('Level','level',80);plain('Shift','shift',100);plain('Room','room',80);
        integer('Monthly fee','monthlyFee');bool('Fee free','feeFree');bool('Active','active');integer('Order','order',10000);
        if(!identity)identity=`${get('Name (Bangla)')}|${get('Academic year')}|${get('Shift')}`;
        break;
      }
      case 'candidates':{
        identity=get('Candidate ID');if(!/^CV-\d{4}-\d{4,8}$/.test(identity))fail('Candidate ID','invalid');
        date('Received date','receivedDate');plain('Name','name',120,true);phones('Phone numbers','phones');
        const mail=get('Email');if(mail){if(!email(mail))fail('Email','invalid');else patch.email=mail.toLowerCase()}
        plain('Department','department',120);plain('University','university',160);plain('Current institute','currentInstitute',160);
        plain('Subjects as written','subjectsText',400);plain('Availability as written','availabilityText',200);
        if(patch.subjectsText){const read=readSubjectsText(patch.subjectsText);patch.subjects=read.subjects;patch.classLevels=read.classLevels}
        if(patch.availabilityText)patch.shifts=readAvailability(patch.availabilityText).shifts;
        integer('Expected salary','expectedSalary',10000000);
        for(const [col,path,allowed] of [['Status','status',TEACHER_STATUSES],['Rating','rating',TEACHER_RATINGS],['Source','source',TEACHER_SOURCES]] as const){const v=get(col);if(v){if(!(allowed as readonly string[]).includes(v))fail(col,'invalid');else patch[path]=v}}
        patch.candidateId=identity;break;
      }
      case 'faculty':{
        identity=get('Slug');if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(identity)||identity.length>100)fail('Slug','invalid');
        plain('Name (Bangla)','name.bn',200,true);plain('Name (English)','name.en',200,true);
        plain('Qualification (Bangla)','qualification.bn',200,true);plain('Qualification (English)','qualification.en',200,true);
        plain('Bio (Bangla)','bio.bn',3000);plain('Bio (English)','bio.en',3000);
        if(Boolean(get('Bio (Bangla)'))!==Boolean(get('Bio (English)')))fail('Bio (English)','invalid');
        bool('Director','director');bool('Published','published');integer('Order','order',10000);
        const url=get('Photo URL');if(url){if(url.length>1000||!safeImage(url))fail('Photo URL','invalid');else patch.photoUrl=url}
        patch.slug=identity;break;
      }
    }
    if(seen.has(identity))fail(importColumns[kind][0],'duplicate');
    seen.add(identity);
    return {row:index+2,identity,patch,issues};
  });
}
