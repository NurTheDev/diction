import {Schema,model,models} from 'mongoose';

/** A reversible new-session move. Before-images live here for just this operation; never recompute
 * yesterday's fees or class timeline from today's destination class. */
const row=new Schema({
  student:{type:Schema.Types.ObjectId,ref:'CenterStudent',required:true},
  beforeFeeHistory:{type:[Schema.Types.Mixed],required:true},
  beforeClassHistory:{type:[Schema.Types.Mixed],required:true},
  beforeExamShift:{type:String,default:''},
  savedRevision:{type:Number,required:true},savedUpdatedAt:{type:Date,required:true},
},{_id:false});
const schema=new Schema({
  source:{type:Schema.Types.ObjectId,ref:'CenterClassGroup',required:true},
  target:{type:Schema.Types.ObjectId,ref:'CenterClassGroup',required:true},
  month:{type:String,required:true,match:/^\d{4}-(0[1-9]|1[0-2])$/},
  reason:{type:String,required:true,trim:true,maxlength:500},
  actor:{type:Schema.Types.ObjectId,ref:'User',required:true},
  status:{type:String,enum:['applied','undone'],default:'applied'},
  archivedSource:{type:Boolean,default:false},
  sourceUpdatedAt:{type:Date,required:true},targetUpdatedAt:{type:Date,required:true},
  rows:{type:[row],required:true,validate:(v:unknown[])=>v.length>0&&v.length<=500},
  undoneAt:Date,undoneBy:{type:Schema.Types.ObjectId,ref:'User'},
},{timestamps:true});
schema.index({source:1,createdAt:-1});
export const CenterSessionMove=models.CenterSessionMove||model('CenterSessionMove',schema);
