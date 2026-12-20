import {Schema,model,models,type Model} from 'mongoose';
import {addRecycleFields} from './recycle';
import type {Localized} from './PublicContent';
import {COURSE_BATCH_GRADES} from '@/lib/content/course-catalog';
export interface ICourse {slug:string;grade:string;subject:string;customSubject?:Localized;title:Localized;description:Localized;schedule:Localized;fee:Localized;published:boolean;order:number;seats?:number;classGroup?:unknown}
const required={bn:{type:String,trim:true,required:true,maxlength:300},en:{type:String,trim:true,required:true,maxlength:300}};
const optional={bn:{type:String,trim:true,default:'',maxlength:500},en:{type:String,trim:true,default:'',maxlength:500}};
const customSubjectField={bn:{type:String,trim:true,default:'',maxlength:80},en:{type:String,trim:true,default:'',maxlength:80}};
const schema=new Schema<ICourse>({slug:{type:String,required:true,unique:true,maxlength:80},grade:{type:String,required:true,enum:COURSE_BATCH_GRADES},subject:{type:String,required:true,trim:true,maxlength:60,match:/^[a-z0-9_]+(?:-[a-z0-9_]+)*$/},customSubject:customSubjectField,title:required,description:required,schedule:optional,fee:optional,published:{type:Boolean,default:false},order:{type:Number,default:0},seats:{type:Number,default:0,min:0,max:1000,validate:Number.isSafeInteger},classGroup:{type:Schema.Types.ObjectId,ref:'CenterClassGroup',default:null}},{timestamps:true});schema.index({published:1,grade:1,subject:1,order:1});addRecycleFields(schema);
export const Course=(models.Course as Model<ICourse>)||model<ICourse>('Course',schema);
