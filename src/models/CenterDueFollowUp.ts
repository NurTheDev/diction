import mongoose,{Schema,model,models} from 'mongoose';

export const DUE_CONTACT_OUTCOMES=['promised','no_answer','disputed','later'] as const;
export type DueContactOutcome=typeof DUE_CONTACT_OUTCOMES[number];

/** Staff contact history, not a fee ledger: balances and phone numbers are never stored here. */
const contactSchema=new Schema({
  at:{type:Date,required:true},by:{type:Schema.Types.ObjectId,ref:'User',required:true},
  outcome:{type:String,enum:DUE_CONTACT_OUTCOMES,required:true},
  nextDay:{type:String,required:true,match:/^\d{4}-\d{2}-\d{2}$/},
  note:{type:String,trim:true,maxlength:500,default:''},
  months:{type:[String],default:[]},
},{_id:false});
const schema=new Schema({
  student:{type:Schema.Types.ObjectId,ref:'CenterStudent',required:true,unique:true},
  latest:{type:contactSchema,required:true},
  history:{type:[contactSchema],default:[]},
  nextDay:{type:String,required:true,match:/^\d{4}-\d{2}-\d{2}$/},
},{timestamps:true});
schema.index({nextDay:1,student:1});

export type DueContact={at:Date;by:mongoose.Types.ObjectId;outcome:DueContactOutcome;nextDay:string;note:string;months:string[]};
export type DueFollowUpRecord={student:mongoose.Types.ObjectId;latest:DueContact;history:DueContact[];nextDay:string};
export const CenterDueFollowUp=(models.CenterDueFollowUp as mongoose.Model<DueFollowUpRecord>)||model<DueFollowUpRecord>('CenterDueFollowUp',schema);
