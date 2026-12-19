import {Schema,model,models,type Model} from 'mongoose';

/** A durable channel decision per requestId, including push-only requests (which have no SMS batch). */
export interface ICenterMessageDelivery{
  requestId:string;fingerprint:string;actor:string;pushCount:number;smsCount:number;estimatedCost:number;createdAt:Date;
}
const schema=new Schema<ICenterMessageDelivery>({
  requestId:{type:String,required:true,unique:true},
  fingerprint:{type:String,required:true},
  actor:{type:String,required:true},
  pushCount:{type:Number,required:true,min:0},
  smsCount:{type:Number,required:true,min:0},
  estimatedCost:{type:Number,required:true,min:0},
},{timestamps:{createdAt:true,updatedAt:false}});
schema.index({createdAt:1},{expireAfterSeconds:400*86400});
export const CenterMessageDelivery=(models.CenterMessageDelivery as Model<ICenterMessageDelivery>)||model<ICenterMessageDelivery>('CenterMessageDelivery',schema);
