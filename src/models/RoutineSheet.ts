import {Schema,model,models,type Model,type Types} from 'mongoose';
import {dropStale} from './stale';

/**
 * The spreadsheets the centre makes its routines in: `sheet` for the week, `exams` for the exams of a month.
 * A sheet knows a token, kept here only as a hash. `draft` is what it sent last; it changes nothing until somebody in the office presses "use".
 */
export type SheetKey='sheet'|'exams';
export interface IRoutineSheet{key:SheetKey;tokenHash:string;linkedBy:Types.ObjectId|null;seenAt:Date|null;
  draft:{grid:string;names:string;sentAt:Date}|null;usedAt:Date|null}
const schema=new Schema<IRoutineSheet>({
  key:{type:String,enum:['sheet','exams'],required:true,unique:true},
  tokenHash:{type:String,default:'',match:/^(?:|[a-f0-9]{64})$/},
  linkedBy:{type:Schema.Types.ObjectId,ref:'User',default:null},
  seenAt:{type:Date,default:null},
  draft:{type:new Schema({grid:{type:String,required:true},names:{type:String,required:true},sentAt:{type:Date,required:true}},{_id:false}),default:null},
  usedAt:{type:Date,default:null},
});
dropStale('RoutineSheet',schema);
export const RoutineSheet=(models.RoutineSheet as Model<IRoutineSheet>)||model<IRoutineSheet>('RoutineSheet',schema);
