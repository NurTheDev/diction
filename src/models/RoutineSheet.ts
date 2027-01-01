import {Schema,model,models,type Model,type Types} from 'mongoose';
import {dropStale} from './stale';

/**
 * The one spreadsheet the centre makes its weekly routine in. The sheet knows a token, kept here only as a
 * hash. `draft` is what it sent last; it changes nothing until somebody in the office presses "use".
 */
export interface IRoutineSheet{key:'sheet';tokenHash:string;linkedBy:Types.ObjectId|null;seenAt:Date|null;
  draft:{grid:string;names:string;sentAt:Date}|null;usedAt:Date|null}
const schema=new Schema<IRoutineSheet>({
  key:{type:String,enum:['sheet'],required:true,unique:true},
  tokenHash:{type:String,default:'',match:/^(?:|[a-f0-9]{64})$/},
  linkedBy:{type:Schema.Types.ObjectId,ref:'User',default:null},
  seenAt:{type:Date,default:null},
  draft:{type:new Schema({grid:{type:String,required:true},names:{type:String,required:true},sentAt:{type:Date,required:true}},{_id:false}),default:null},
  usedAt:{type:Date,default:null},
});
dropStale('RoutineSheet',schema);
export const RoutineSheet=(models.RoutineSheet as Model<IRoutineSheet>)||model<IRoutineSheet>('RoutineSheet',schema);
