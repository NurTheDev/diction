import {Schema,model,models} from 'mongoose';
import {MAX_TRIAL_DAYS} from '@/lib/leads/trial-program-rules';

const feedback=new Schema({liked:{type:Boolean,required:true},comment:{type:String,default:'',maxlength:500},respondent:{type:String,enum:['student','guardian','staff'],required:true},at:{type:Date,required:true},by:{type:Schema.Types.ObjectId,ref:'User'}},{_id:false});
const day=new Schema({date:{type:String,required:true,match:/^\d{4}-\d{2}-\d{2}$/},present:{type:Boolean,default:null},staffFeedback:{type:feedback,default:null},selfFeedback:{type:feedback,default:null}},{_id:false});
const schema=new Schema({lead:{type:Schema.Types.ObjectId,ref:'Lead',required:true,unique:true},classGroup:{type:Schema.Types.ObjectId,ref:'CenterClassGroup',required:true},batch:{type:Schema.Types.ObjectId,ref:'Batch',default:null},trialStart:{type:String,default:''},trialEnd:{type:String,default:''},days:{type:[day],required:true,validate:(days:unknown[])=>days.length>=1&&days.length<=MAX_TRIAL_DAYS},status:{type:String,enum:['active','ready','declined','enrolled'],default:'active'},decisionReason:{type:String,default:'',maxlength:500},student:{type:Schema.Types.ObjectId,ref:'CenterStudent',default:null},feedbackTokenHash:{type:String,default:''},feedbackExpiresAt:{type:Date,default:null},createdBy:{type:Schema.Types.ObjectId,ref:'User',required:true}},{timestamps:true});
// 256-bit random tokens are stored only as SHA-256 hashes; the empty default is never a public link.
schema.index({feedbackTokenHash:1});
export const LeadTrial=models.LeadTrial||model('LeadTrial',schema);
