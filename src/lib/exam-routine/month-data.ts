import 'server-only';
/** What the month maker needs for every class and shift: the exam day, the dates it is closed, and the order of its subjects. */
import type mongoose from 'mongoose';
import {CenterExamRoutine} from '@/models/CenterExamRoutine';
import {classChoices} from '@/lib/classes/class-choices';
import {placeOf,splitsIntoGroups} from '@/lib/classes/class-catalog';
import {classShiftWords} from '@/lib/classes/shift-words';
import {STUDENT_GROUPS,takesSubject,type StudentGroup} from '@/lib/exams/subject-groups';
import {subjectPlan} from '@/lib/exams/subject-plan';
import {centreBoard} from '@/lib/routine/centre-week';
import {examShiftForRoutine} from '@/lib/routine/linked-exams';
import {classDaysOff} from './clash-data';
import type {Department} from '@/lib/routine/centre-plan';
import {ANY_DAY,examOrder,type ExamPlace} from './month-plan';
import {shiftsOf} from './rules';

export interface MonthClass{id:string;name:string;shift:string;
  /** The weekly exam day of this shift, or -1 when it has none. */
  weekday:number;holidays:string[];order:ExamPlace[];
  /** Exams this month already has. */
  written:number;
  /** The departments its class routine has; '' for a class without them. */
  parts:Department[]}

/** Classes are read as in that month, so January is made in December for the classes of the new year. */
const midOf=(month:string)=>new Date(`${month}-15T06:00:00Z`);

export async function monthRows(month:string,allowed:string[]|null){
  const year=Number(month.slice(0,4));
  const all=await classChoices('',allowed?{_id:{$in:allowed}}:{},{now:midOf(month)});
  return all.filter(row=>row.academicYear===year||!row.place||!all.some(other=>other.academicYear===year&&other.place===row.place));
}
export async function monthBoard(month:string,language:'bn'|'en',allowed:string[]|null):Promise<MonthClass[]>{
  const rows=await monthRows(month,allowed);
  const ids=rows.map(row=>String(row._id));
  const [board,words,off,plan,saved]=await Promise.all([centreBoard(language),classShiftWords(),classDaysOff(ids,`${month}-01`),subjectPlan(),
    CenterExamRoutine.aggregate<{_id:{group:mongoose.Types.ObjectId;shift:string};count:number}>([{$match:{month}},{$group:{_id:{group:'$classGroup',shift:'$shift'},count:{$sum:1}}}])]);
  return rows.flatMap(row=>{
    const id=String(row._id),name=(language==='en'&&row.name.en)||row.name.bn,like={id,name:row.name,level:row.level,year:row.academicYear};
    const place=placeOf(like),grade=place==='ssc'?10:place==='hsc'?12:Number(/^c(\d+)$/.exec(place||'')?.[1])||null;
    // Next year's class has no week of its own yet: the same class of this year says the exam day.
    const week=(board.classes.find(item=>item.id===id)||board.classes.find(item=>item.name===name))?.plan.tracks||[];
    const order=examOrder({grade,departments:splitsIntoGroups(like)===true,plan,month});
    const ofShift=(shift:string)=>week.filter(track=>track.on&&examShiftForRoutine({shift:row.shift||'',shifts:shiftsOf(row)},track.shift,words)===shift);
    return shiftsOf(row).map((shift):MonthClass=>({id,name,shift,order,holidays:off.get(id)?.holidays||[],
      weekday:ofShift(shift).find(track=>track.exam>=0)?.exam??ANY_DAY,parts:[...new Set(ofShift(shift).map(track=>track.group))],
      written:saved.find(one=>String(one._id.group)===id&&one._id.shift===shift)?.count||0}));
  });
}

export interface PaperExam{subject:string;syllabus:string;groups:StudentGroup[]}
export interface MonthPaper{classId:string;className:string;shift:string;fullMarks:number;passMarks:number;days:{date:string;exams:PaperExam[]}[]}
/** The saved month of every class and shift, for one small sheet each. */
export async function monthPapers(month:string,language:'bn'|'en',allowed:string[]|null):Promise<MonthPaper[]>{
  const rows=await CenterExamRoutine.find({month,...(allowed?{classGroup:{$in:allowed}}:{})}).select('classGroup shift date subject groups syllabus fullMarks passMarks').sort({date:1,_id:1}).limit(3000)
    .lean<{classGroup:unknown;shift:string;date:string;subject:string;groups?:StudentGroup[];syllabus?:string;fullMarks:number;passMarks:number}[]>();
  if(!rows.length)return [];
  const [classes,plan]=await Promise.all([classChoices('',{_id:{$in:[...new Set(rows.map(row=>String(row.classGroup)))]}},{past:true,now:midOf(month)}),subjectPlan()]);
  const takes=STUDENT_GROUPS.map(group=>({group,sits:takesSubject(plan,{group})}));
  return classes.flatMap(row=>{
    const id=String(row._id),split=splitsIntoGroups({id,name:row.name,level:row.level,year:row.academicYear})===true,mine=rows.filter(one=>String(one.classGroup)===id);
    return shiftsOf(row).concat(mine.map(one=>one.shift)).filter((shift,index,list)=>list.indexOf(shift)===index).flatMap((shift):MonthPaper[]=>{
      const own=mine.filter(one=>one.shift===shift);if(!own.length)return [];
      const groupsOf=(subject:string,own?:StudentGroup[])=>{const groups=split?takes.filter(one=>one.sits(subject,own)).map(one=>one.group):[];return groups.length===STUDENT_GROUPS.length?[]:groups};
      return [{classId:id,className:(language==='en'&&row.name.en)||row.name.bn,shift,fullMarks:own[0].fullMarks,passMarks:own[0].passMarks,
        days:[...new Set(own.map(one=>one.date))].map(date=>({date,exams:own.filter(one=>one.date===date).map(one=>({subject:one.subject,syllabus:one.syllabus||'',groups:groupsOf(one.subject,one.groups)}))}))}];
    });
  });
}
