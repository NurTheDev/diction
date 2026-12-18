import {Schema,model,models} from 'mongoose';
/** Automatic centre-wide last-day snapshot, separate from the opt-in manual class snapshot.
 * A missing month is genuinely missing: never replace it with a recalculation. */
const row=new Schema({student:{type:Schema.Types.ObjectId,required:true,ref:'CenterStudent'},studentId:{type:String,required:true},nameBn:{type:String,required:true},classGroup:{type:Schema.Types.ObjectId,required:true,ref:'CenterClassGroup'},classNameBn:{type:String,required:true},guardianPhone:{type:String,default:''},amountDue:{type:Number,required:true,min:1,validate:Number.isSafeInteger}},{_id:false});
const schema=new Schema({year:{type:Number,required:true,min:1900,max:2200},month:{type:Number,required:true,min:1,max:12},capturedAt:{type:Date,required:true},total:{type:Number,required:true,min:0,validate:Number.isSafeInteger},rows:{type:[row],required:true,immutable:true}},{timestamps:true});
schema.index({year:1,month:1},{unique:true});
for(const operation of ['updateOne','updateMany','findOneAndUpdate','replaceOne','deleteOne','deleteMany','findOneAndDelete'] as const)
 schema.pre(operation,function(){throw Error('MONTH_END_IMMUTABLE')});
schema.pre('save',function(){if(!this.isNew)throw Error('MONTH_END_IMMUTABLE')});
export const CenterMonthEndDue=models.CenterMonthEndDue||model('CenterMonthEndDue',schema);
