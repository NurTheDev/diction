import {Schema,model,models,Types,type Model} from 'mongoose';
import {addRecycleFields} from './recycle';
import type {Localized} from './PublicContent';
/** A private notice for one class (every shift, or one of them). Public notices are `Editorial`. */
export interface IPortalNotice {batch?:Types.ObjectId;classGroup?:Types.ObjectId;shift:string;title:Localized;body:Localized;published:boolean;/** A draft that goes out by itself on the morning of this day. */sendOn?:string;createdBy:Types.ObjectId;idempotencyKey:string;createdAt:Date;updatedAt:Date}
const schema=new Schema<IPortalNotice>({
  // Only rows from before notices and PDFs were sent to a class have a batch.
  batch:{type:Schema.Types.ObjectId,ref:'Batch',index:true,required:function(this:{classGroup?:unknown}){return !this.classGroup}},
  classGroup:{type:Schema.Types.ObjectId,ref:'CenterClassGroup'},shift:{type:String,default:'',trim:true,maxlength:100},
  title:{bn:{type:String,required:true,trim:true,maxlength:160},en:{type:String,required:true,trim:true,maxlength:160}},body:{bn:{type:String,required:true,trim:true,maxlength:3000},en:{type:String,required:true,trim:true,maxlength:3000}},published:{type:Boolean,required:true,default:false},sendOn:{type:String,default:'',maxlength:10},createdBy:{type:Schema.Types.ObjectId,ref:'User',required:true},idempotencyKey:{type:String,required:true,unique:true}},{timestamps:true});addRecycleFields(schema);
schema.index({classGroup:1,published:1,createdAt:-1,_id:-1});
schema.index({sendOn:1},{partialFilterExpression:{sendOn:{$gt:''}}});
schema.index({batch:1,published:1,createdAt:-1,_id:-1});
export const PortalNotice=(models.PortalNotice as Model<IPortalNotice>)||model<IPortalNotice>('PortalNotice',schema);
