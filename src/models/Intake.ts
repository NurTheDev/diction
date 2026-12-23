import mongoose,{Schema,model,models,deleteModel} from 'mongoose';
import {addRecycleFields} from './recycle';
// Explicit schemas keep the persisted application data separate from generic CMS scaffolds.
const admissionSchema=new Schema({reference:{type:String,required:true,unique:true},studentName:{type:String,required:true,maxlength:120},dob:{type:String,required:true},gender:{type:String,required:true},guardianName:{type:String,required:true},phone:{type:String,required:true},whatsapp:String,email:String,relation:String,grade:{type:String,required:true,index:true},school:String,medium:String,previousResult:String,courseType:String,subjects:[String],packageName:String,batchPreference:String,consent:{type:Boolean,required:true},status:{type:String,enum:['pending','contacted','approved','enrolled','rejected'],default:'pending',index:true},notes:{type:String,default:''}},{timestamps:true});addRecycleFields(admissionSchema);
const contactSchema=new Schema({reference:{type:String,required:true,unique:true},name:{type:String,required:true},phone:String,email:String,message:{type:String,required:true},kind:{type:String,enum:['trial_request'],default:undefined},trialGrade:{type:String,default:''},trialNote:{type:String,default:'',maxlength:500},consent:{type:Boolean,required:true},read:{type:Boolean,default:false}},{timestamps:true});addRecycleFields(contactSchema);
contactSchema.index({createdAt:-1});
const limitSchema=new Schema({key:{type:String,required:true,unique:true},count:{type:Number,required:true},expiresAt:{type:Date,required:true}},{timestamps:false});
limitSchema.index({expiresAt:1},{expireAfterSeconds:0});
export const Admission=models.Admission||model('Admission',admissionSchema);
if(models.ContactMessage&&!models.ContactMessage.schema.path('kind'))deleteModel('ContactMessage');
export const ContactMessage=models.ContactMessage||model('ContactMessage',contactSchema);
export const RateLimit=models.RateLimit||model('RateLimit',limitSchema);
