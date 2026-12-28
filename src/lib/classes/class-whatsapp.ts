/** What the class's WhatsApp box shows, and the join link a family's own home page shows. */
import mongoose from 'mongoose';
import {CenterClassGroup,CenterStudent} from '@/models/CenterRecords';
import {Lead} from '@/models/Lead';
import {classNumbers,groupInvite,type ClassNumber,type ClassPerson} from './whatsapp-rules';

const RUNNING={$in:['active','on_hold']};

export async function classWhatsappNumbers(classId:string,locale:string):Promise<ClassNumber[]>{
  const rows=await CenterStudent.find({classGroup:classId,status:RUNNING}).select('name studentPhone guardianPhone altPhone hasWhatsapp noWhatsapp')
    .sort({'name.bn':1,_id:1}).limit(500).lean<(Omit<ClassPerson,'name'>&{name:{bn:string;en?:string}})[]>();
  const people=rows.map(row=>({...row,name:(locale==='en'&&row.name.en)||row.name.bn}));
  const numbers=[...new Set(people.flatMap(row=>[row.studentPhone,row.guardianPhone,row.altPhone]).filter(Boolean))];
  // A number ticked "WhatsApp" when the family first came as a visitor is already known.
  const visitors=numbers.length?await Lead.find({phones:{$elemMatch:{normalized:{$in:numbers},whatsapp:true}}}).select('phones').lean<{phones:{normalized:string;whatsapp?:boolean}[]}[]>():[];
  return classNumbers(people,new Set(visitors.flatMap(row=>row.phones.filter(phone=>phone.whatsapp).map(phone=>phone.normalized))));
}

/** The groups of the classes these students are in now. A class without a link is not named. */
export async function familyWhatsappGroups(studentIds:readonly string[],locale:string):Promise<{id:string;name:string;link:string}[]>{
  if(!studentIds.length)return [];
  const classes=await CenterStudent.distinct('classGroup',{_id:{$in:studentIds.map(id=>new mongoose.Types.ObjectId(id))},status:RUNNING});
  const rows=await CenterClassGroup.find({_id:{$in:classes},active:true,whatsappLink:{$gt:''}}).select('name whatsappLink')
    .lean<{_id:unknown;name:{bn:string;en?:string};whatsappLink?:string}[]>();
  return rows.flatMap(row=>{
    const link=groupInvite(row.whatsappLink);
    return link?[{id:String(row._id),name:(locale==='en'&&row.name.en)||row.name.bn,link}]:[];
  });
}
