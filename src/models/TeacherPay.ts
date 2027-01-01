import {Schema,model,models,type Model,type Types} from 'mongoose';
import {dropStale} from './stale';

/**
 * Teachers paid by the class: when a class really began and ended, what each class is worth, and what was paid.
 * These are money records, so none is ever deleted: a wrong one is voided with a reason, like a payment.
 */
const DAY=/^\d{4}-\d{2}-\d{2}$/,CLOCK=/^(?:|([01]\d|2[0-3]):[0-5]\d)$/;
const ref={type:Schema.Types.ObjectId,ref:'User',default:null};
const taka={type:Number,default:null,min:0,max:100000,validate:(value:number|null)=>value===null||Number.isSafeInteger(value)};
const word={bn:{type:String,default:'',maxlength:400},en:{type:String,default:'',maxlength:400}};
/** One edit: what it was and what it became. The screen names the field in its own language. */
export const CHANGE_FIELDS=['start','end','startedAt','endedAt','absent','pay','note','void','perClass','longClass'] as const;
export interface Change{at:Date;byName:string;field:typeof CHANGE_FIELDS[number];from:string;to:string}
const change=new Schema<Change>({at:{type:Date,required:true},byName:{type:String,default:'',maxlength:120},field:{type:String,enum:CHANGE_FIELDS,required:true},
  from:{type:String,default:'',maxlength:500},to:{type:String,default:'',maxlength:500}},{_id:false});
const voided={status:{type:String,enum:['valid','void'],default:'valid'},voidReason:{type:String,default:'',maxlength:500},voidedBy:ref,voidedAt:{type:Date,default:null}};

/** How a time got there. Only the distance is kept, never where the phone was. `ok` is false when it did not match. */
export interface Scan{via:'wall'|'screen'|'office';ok:boolean;wifi:boolean|null;metres:number|null}
const scan=new Schema<Scan>({via:{type:String,enum:['wall','screen','office'],required:true},ok:{type:Boolean,required:true},
  wifi:{type:Boolean,default:null},metres:{type:Number,default:null}},{_id:false});
export interface ITeacherClass{_id:Types.ObjectId;teacher:Types.ObjectId;teacherName:string;day:string;start:string;end:string;
  className:{bn:string;en:string};subject:{bn:string;en:string};extra:boolean;absent:boolean;
  startedAt:Date|null;endedAt:Date|null;startScan:Scan|null;endScan:Scan|null;
  rate:number|null;longRate:number|null;pay:number|null;note:string;changes:Change[];
  payment:Types.ObjectId|null;paid:number|null;status:'valid'|'void';voidReason:string}
const classSchema=new Schema<ITeacherClass>({
  teacher:{type:Schema.Types.ObjectId,ref:'User',required:true},teacherName:{type:String,required:true,maxlength:120},
  day:{type:String,required:true,match:DAY},start:{type:String,required:true,match:CLOCK},/** Empty for an extra class with no fixed end. */end:{type:String,default:'',match:CLOCK},
  className:word,subject:word,extra:{type:Boolean,default:false},absent:{type:Boolean,default:false},
  startedAt:{type:Date,default:null},endedAt:{type:Date,default:null},startScan:{type:scan,default:null},endScan:{type:scan,default:null},
  /** The rate on the day it was taught, so a new rate never changes an old class. */
  rate:taka,longRate:taka,/** What an admin decided for this one class; null follows the rules. */pay:taka,
  note:{type:String,default:'',trim:true,maxlength:300},changes:{type:[change],default:[]},
  payment:{type:Schema.Types.ObjectId,ref:'TeacherPayment',default:null},/** What it was paid at; the rules no longer touch it. */paid:taka,
  ...voided,
} as Record<string,unknown>,{timestamps:true});
classSchema.index({teacher:1,day:1,start:1},{unique:true,partialFilterExpression:{status:'valid'}});
classSchema.index({day:1});
classSchema.index({payment:1});

export interface ITeacherRate{teacher:Types.ObjectId;perClass:number;longClass:number|null;changes:Change[]}
const rateSchema=new Schema<ITeacherRate>({teacher:{type:Schema.Types.ObjectId,ref:'User',required:true,unique:true},
  perClass:{...taka,required:true},/** For a long class (1 hour 30 minutes); null pays the same as any other. */longClass:taka,changes:{type:[change],default:[]}} as Record<string,unknown>,{timestamps:true});

export const PAY_METHODS=['cash','bkash','nagad','bank'] as const;
export interface ITeacherPayment{_id:Types.ObjectId;teacher:Types.ObjectId;teacherName:string;from:string;to:string;classes:number;
  amount:number;adjust:number;method:typeof PAY_METHODS[number];paidOn:string;note:string;
  signature:string;signedHow:''|'screen'|'login'|'paper';signedAt:Date|null;expense:Types.ObjectId;recordedBy:Types.ObjectId;
  status:'valid'|'void';voidReason:string;createdAt:Date}
const paymentSchema=new Schema<ITeacherPayment>({
  teacher:{type:Schema.Types.ObjectId,ref:'User',required:true},teacherName:{type:String,required:true,maxlength:120},
  from:{type:String,required:true,match:DAY},to:{type:String,required:true,match:DAY},classes:{type:Number,required:true,min:1},
  amount:{type:Number,required:true,min:1,max:10000000,validate:Number.isSafeInteger},
  /** More or less than the classes come to, such as a fare; its reason is in `note`. */adjust:{type:Number,default:0,validate:Number.isSafeInteger},
  method:{type:String,enum:PAY_METHODS,default:'cash'},paidOn:{type:String,required:true,match:DAY},note:{type:String,default:'',trim:true,maxlength:300},
  /** The teacher's own signature, drawn with a finger: a small PNG. */
  signature:{type:String,default:'',maxlength:90000},signedHow:{type:String,enum:['','screen','login','paper'],default:''},signedAt:{type:Date,default:null},
  expense:{type:Schema.Types.ObjectId,ref:'CenterExpense',required:true},recordedBy:{type:Schema.Types.ObjectId,ref:'User',required:true},...voided,
} as Record<string,unknown>,{timestamps:true});
paymentSchema.index({teacher:1,createdAt:-1});

/** The one settings record. A `device` is a computer that never leaves the centre: its address is the centre's. */
export interface ITeacherPaySettings{key:'main';lateMinutes:number;shortMinutes:number;longMinutes:number;streak:number;earlyMinutes:number;
  checkWifi:boolean;checkPlace:boolean;metres:number;place:{lat:number;lng:number}|null;wallCode:string;screenOn:boolean;
  devices:{hash:string;ip:string;byName:string;seenAt:Date}[]}
const minutes=(value:number,max=240)=>({type:Number,default:value,min:0,max,validate:Number.isSafeInteger});
const settingsSchema=new Schema<ITeacherPaySettings>({
  key:{type:String,enum:['main'],required:true,unique:true},
  lateMinutes:minutes(10),shortMinutes:minutes(10),longMinutes:minutes(75),/** So many late classes in a row cost one class; 0 is off. */streak:minutes(3,20),earlyMinutes:minutes(30),
  checkWifi:{type:Boolean,default:true},checkPlace:{type:Boolean,default:true},metres:{type:Number,default:150,min:20,max:2000,validate:Number.isSafeInteger},
  place:{type:new Schema({lat:{type:Number,required:true,min:-90,max:90},lng:{type:Number,required:true,min:-180,max:180}},{_id:false}),default:null},
  wallCode:{type:String,default:'',match:/^[a-z0-9]{0,12}$/},screenOn:{type:Boolean,default:false},
  devices:{type:[new Schema({hash:{type:String,required:true},ip:{type:String,required:true},byName:{type:String,default:''},seenAt:{type:Date,required:true}},{_id:false})],default:[]},
} as Record<string,unknown>);

for(const [name,schema] of [['TeacherClass',classSchema],['TeacherRate',rateSchema],['TeacherPayment',paymentSchema],['TeacherPaySettings',settingsSchema]] as const)dropStale(name,schema as unknown as Schema);
export const TeacherClass=(models.TeacherClass as Model<ITeacherClass>)||model<ITeacherClass>('TeacherClass',classSchema);
export const TeacherRate=(models.TeacherRate as Model<ITeacherRate>)||model<ITeacherRate>('TeacherRate',rateSchema);
export const TeacherPayment=(models.TeacherPayment as Model<ITeacherPayment>)||model<ITeacherPayment>('TeacherPayment',paymentSchema);
export const TeacherPaySettings=(models.TeacherPaySettings as Model<ITeacherPaySettings>)||model<ITeacherPaySettings>('TeacherPaySettings',settingsSchema);
