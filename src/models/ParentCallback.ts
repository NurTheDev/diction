import mongoose,{Schema,model,models} from 'mongoose';

/** Parent requests live beside (not inside) the visitor funnel: one open request per parent. */
const schema=new Schema({
  parent:{type:Schema.Types.ObjectId,ref:'User',required:true},
  name:{type:String,required:true,maxlength:120},
  phone:{type:String,required:true,match:/^01[3-9]\d{8}$/},
  nextFollowUp:{type:String,required:true,match:/^\d{4}-\d{2}-\d{2}$/},
  open:{type:Boolean,default:true},
  handledBy:{type:Schema.Types.ObjectId,ref:'User'},
  handledAt:Date,
},{timestamps:true});
schema.index({parent:1},{unique:true,partialFilterExpression:{open:true}});
schema.index({open:1,nextFollowUp:1,createdAt:1});
export const ParentCallback=(models.ParentCallback as mongoose.Model<{
  parent:mongoose.Types.ObjectId;name:string;phone:string;nextFollowUp:string;open:boolean;handledBy?:mongoose.Types.ObjectId;handledAt?:Date;createdAt:Date;
}>)||model('ParentCallback',schema);
