import {Schema,model,models} from 'mongoose';
/** A dated, published syllabus notice. The linked draft CenterExam is for marks, never a published result. */
const version=new Schema({date:String,subject:String,syllabus:String,fullMarks:Number,passMarks:Number,at:Date,by:Schema.Types.ObjectId,reason:String},{_id:false});
const schema=new Schema({
  requestId:{type:String,required:true,unique:true,match:/^[a-f0-9-]{36}$/},
  classGroup:{type:Schema.Types.ObjectId,ref:'CenterClassGroup',required:true,index:true},
  shift:{type:String,required:true,maxlength:100},
  month:{type:String,required:true,match:/^\d{4}-(0[1-9]|1[0-2])$/},
  date:{type:String,required:true,match:/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/},
  subject:{type:String,required:true,trim:true,maxlength:100},
  /** The subject, and the departments when only some sit it (`lineKey`), so two departments may share a day. */
  subjectKey:{type:String,required:true,maxlength:140},
  /** Only these departments sit it; empty means the centre's subject list decides. */
  groups:{type:[{type:String,enum:['science','commerce','arts']}],default:[]},
  /** Empty until the teacher says it; every screen then says it will be told later. */
  syllabus:{type:String,default:'',trim:true,maxlength:1200},
  fullMarks:{type:Number,required:true,min:1,max:10000},passMarks:{type:Number,required:true,min:0,max:10000},
  exam:{type:Schema.Types.ObjectId,ref:'CenterExam',required:true},
  revision:{type:Number,default:1,min:1},history:{type:[version],default:[]},
  createdBy:{type:Schema.Types.ObjectId,ref:'User',required:true},updatedBy:{type:Schema.Types.ObjectId,ref:'User',required:true},
},{timestamps:true});
schema.index({classGroup:1,shift:1,month:1,date:1});
schema.index({classGroup:1,shift:1,date:1,subjectKey:1},{unique:true});
export const CenterExamRoutine=models.CenterExamRoutine||model('CenterExamRoutine',schema);
