import mongoose,{Schema,model,models} from 'mongoose';

/** Short-lived operator coordination, not a contact log or payment record.
 * A keyed digest identifies the shared phone; the number itself is never saved. */
export type DueCallClaimRecord={key:string;owner:mongoose.Types.ObjectId;startedAt:Date;expiresAt:Date};
const schema=new Schema<DueCallClaimRecord>({
  key:{type:String,required:true,unique:true,match:/^[a-f0-9]{64}$/},
  owner:{type:Schema.Types.ObjectId,ref:'User',required:true},
  startedAt:{type:Date,required:true},
  expiresAt:{type:Date,required:true},
},{timestamps:true});
schema.index({expiresAt:1},{expireAfterSeconds:0});
export const CenterDueCallClaim=(models.CenterDueCallClaim as mongoose.Model<DueCallClaimRecord>)||model<DueCallClaimRecord>('CenterDueCallClaim',schema);
