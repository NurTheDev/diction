import 'server-only';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {classNameYear} from '@/lib/classes/class-shared';
import {formatNumber} from '@/lib/admin/format';
import {searchLeadsByPhone} from './leads';
import {parsePhoneCell} from './lead-phone';

export type PhoneFamily={
  visitors:{id:string;name:string;classLabel:string;date:string;guardianName:string;school:string}[];
  students:{id:string;name:string;className:string}[];
};
export const NO_FAMILY:PhoneFamily={visitors:[],students:[]};

/** Who already holds one full mobile number. Students are read only when `withStudents` says the reader may see them. */
export async function phoneFamily(raw:string,actorId:string,language:'bn'|'en',withStudents:boolean,digits:'bn'|'en'):Promise<PhoneFamily>{
  const phone=parsePhoneCell(raw).phones[0]?.normalized;
  if(!phone)return NO_FAMILY;
  const [found,students]=await Promise.all([
    searchLeadsByPhone(phone,new Date(),5,actorId),
    withStudents?CenterStudent.find({status:{$ne:'removed'},$or:[{guardianPhone:phone},{studentPhone:phone},{altPhone:phone}]})
      .select('name classGroup').limit(5).lean<{_id:unknown;name:{bn:string;en?:string};classGroup:unknown}[]>():[],
  ]);
  const groups=students.length?await CenterClassGroup.find({_id:{$in:students.map(row=>row.classGroup)}}).setOptions({recycleAny:true})
    .select('name academicYear').lean<{_id:unknown;name:{bn:string;en?:string};academicYear:number}[]>():[];
  const title=(name:{bn:string;en?:string})=>(language==='en'?name.en:name.bn)||name.bn;
  return {
    visitors:found.hits.map(hit=>({id:hit.id,name:hit.studentName,classLabel:hit.classLabel,date:hit.date,guardianName:hit.guardianName,school:hit.school})),
    students:students.map(row=>{const group=groups.find(item=>String(item._id)===String(row.classGroup));
      return {id:String(row._id),name:title(row.name),className:group?classNameYear(title(group.name),group.academicYear,formatNumber(group.academicYear,digits)):''}}),
  };
}
