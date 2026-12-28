import {CenterExam,CenterExamResult,CenterStudent} from '@/models/CenterRecords';
import {CenterAttendance} from '@/models/CenterAttendance';
import {CenterHomework} from '@/models/CenterHomework';
import {CenterProgress} from '@/models/CenterProgress';
import {classDuring,type Membership} from './membership';
import {previousMonth} from './rules';
import {liveMonth,type LiveMonth,type MonthFacts} from './live-rules';

/** `month` and the ones before it, newest first. */
export function monthsUpTo(month:string,count:number):string[]{
  const list=[month];
  while(list.length<count)list.push(previousMonth(list.at(-1)!));
  return list;
}

/**
 * The months of these students, one read of each source for all of them. `drafts` is for staff screens only:
 * a family sees a teacher's ratings after they are published, and nothing else here is ever unpublished.
 */
export async function liveMonths(ids:readonly string[],months:readonly string[],today:string,drafts:boolean):Promise<Map<string,LiveMonth[]>>{
  if(!ids.length||!months.length)return new Map();
  const sorted=[...months].sort(),from=`${sorted[0]}-01`,to=`${sorted.at(-1)}-31`,until=to<today?to:today;
  const students=await CenterStudent.find({_id:{$in:ids}}).select('classGroup startMonth classHistory').lean<(Membership&{_id:unknown})[]>();
  const during=new Map(students.map(student=>[String(student._id),new Map(sorted.map(month=>[month,classDuring(student,month)]))]));
  const classes=[...new Set([...during.values()].flatMap(rows=>[...rows.values()]))].filter((id):id is string=>!!id);
  const [rolls,homework,exams,reports]=await Promise.all([
    CenterAttendance.find({classGroup:{$in:classes},day:{$gte:from,$lte:until}}).select('day marks.student marks.status').lean<{day:string;marks:{student:unknown;status:string}[]}[]>(),
    // Homework nobody was ticked for was not checked: it says nothing about anybody.
    CenterHomework.find({classGroup:{$in:classes},dueDate:{$gte:from,$lte:until},'submitted.0':{$exists:true}}).select('classGroup dueDate submitted').lean<{classGroup:unknown;dueDate:string;submitted:unknown[]}[]>(),
    CenterExam.find({status:'published',classGroups:{$in:classes},date:{$gte:from,$lte:to}}).select('date').lean<{_id:unknown;date:string}[]>(),
    CenterProgress.find({student:{$in:ids},month:{$in:sorted}}).select(`student month published.assessment${drafts?' draft':''}`)
      .lean<{student:unknown;month:string;draft?:MonthFacts['typed'];published?:{assessment?:MonthFacts['typed']}|null}[]>(),
  ]);
  const results=exams.length?await CenterExamResult.find({student:{$in:ids},exam:{$in:exams.map(exam=>exam._id)}}).select('student exam percentage grade')
    .lean<{student:unknown;exam:unknown;percentage:number;grade?:string}[]>():[];
  const facts=new Map<string,{rolls:string[];exams:(number|null)[];homework:boolean[];typed?:MonthFacts['typed']}>();
  const at=(student:unknown,month:string)=>{const key=`${student}:${month}`;let row=facts.get(key);if(!row)facts.set(key,row={rolls:[],exams:[],homework:[]});return row};
  const asked=new Set(during.keys());
  for(const roll of rolls)for(const mark of roll.marks)if(asked.has(String(mark.student)))at(mark.student,roll.day.slice(0,7)).rolls.push(mark.status);
  const examMonth=new Map(exams.map(exam=>[String(exam._id),exam.date.slice(0,7)]));
  for(const row of results)at(row.student,examMonth.get(String(row.exam))!).exams.push(row.grade==='ABSENT'?null:Number(row.percentage));
  for(const task of homework){
    const month=task.dueDate.slice(0,7),handed=new Set(task.submitted.map(String));
    for(const [student,rows] of during)if(rows.get(month)===String(task.classGroup))at(student,month).homework.push(handed.has(student));
  }
  for(const report of reports)at(report.student,report.month).typed=drafts&&report.draft||report.published?.assessment;
  return new Map([...during.keys()].map(id=>[id,sorted.slice().reverse().map(month=>liveMonth(month,facts.get(`${id}:${month}`)||{rolls:[],exams:[],homework:[]}))]));
}
