'use server';
import {cookies,headers} from 'next/headers';
import {revalidatePath} from 'next/cache';
import {redirect} from 'next/navigation';
import {getLocale} from 'next-intl/server';
import {requireFeaturePermission} from '@/lib/admin/guard';
import {requirePortalUser} from '@/lib/portal-guard';
import {qrPath} from '@/lib/qr';
import {addressOf,checkRateLimit} from '@/lib/rate-limit';
import {siteOrigin} from '@/lib/seo/site-url';
import {paySettings} from '@/lib/teacher-pay/data';
import {DEVICE_COOKIE} from '@/lib/teacher-pay/device';
import {readPass,screenCode} from '@/lib/teacher-pay/place';
import {addDevice,cancelPayment,decideClass,dropDevice,markClass,newWallCode,payTeacher,restoreClass,saveClass,saveSettings,setPlace,setRate,signPayment,tapClass,unsignPayment,voidClass,type TapResult} from '@/lib/teacher-pay/write';
import {classSchema,paySchema,rateSchema,reasonSchema,settingsSchema,signatureSchema,spotSchema} from '@/schemas/teacher-pay';

const office=()=>requireFeaturePermission('teacherPay');
const idOf=(form:FormData)=>{const id=String(form.get('id')||'');return /^[a-f\d]{24}$/i.test(id)?id:''};
/** Back to the same page with the answer on it. Only a page of this feature is accepted. */
async function back(form:FormData,outcome:string):Promise<never>{
  const locale=(await getLocale())==='en'?'en':'bn',asked=String(form.get('back')||'');
  for(const each of ['bn','en']){revalidatePath(`/${each}/admin/teacher-pay`,'layout');revalidatePath(`/${each}/teacher/class-time`,'layout')}
  const url=new URL(/^\/admin\/teacher-pay(?:\?[\w=&-]*)?$/.test(asked)?asked:'/admin/teacher-pay','http://here');
  url.searchParams.set('done',outcome);
  redirect(`/${locale}${url.pathname}${url.search}`);
}

/* ── the teacher's phone ── */
export async function tapClassAction(input:{pass:string;act:string;key:string;spot:unknown}):Promise<TapResult|'scan'|'error'>{
  try{
    const user=await requirePortalUser('teacher'),via=readPass(String(input.pass),user.id);
    if(!via||input.act!=='start'&&input.act!=='end'&&input.act!=='extra')return 'scan';
    if(!await checkRateLimit(`class-tap:${user.id}`,40))return 'error';
    const spot=spotSchema.safeParse(input.spot);
    const answer=await tapClass({teacher:user.id,via,act:input.act,key:String(input.key).slice(0,40),ip:addressOf(await headers()),spot:spot.success?spot.data:null});
    for(const locale of ['bn','en'])revalidatePath(`/${locale}/teacher/class-time`,'layout');
    return answer;
  }catch(error){console.error('A class time was not saved.',error);return 'error'}
}
/** "I got the money", from the teacher's own login. */
export async function signMineAction(id:string,drawing:string):Promise<'ok'|'gone'|'invalid'>{
  const user=await requirePortalUser('teacher'),signature=signatureSchema.safeParse(drawing);
  if(!signature.success||!/^[a-f\d]{24}$/i.test(String(id)))return 'invalid';
  const answer=await signPayment({id,how:'login',signature:signature.data,teacher:user.id},user.id);
  for(const locale of ['bn','en']){revalidatePath(`/${locale}/teacher/class-time`,'layout');revalidatePath(`/${locale}/admin/teacher-pay`,'layout')}
  return answer;
}

/* ── the office ── */
export async function saveClassAction(form:FormData):Promise<void>{
  const admin=await office(),parsed=classSchema.safeParse(Object.fromEntries(form));
  return back(form,parsed.success?await saveClass(parsed.data,admin.id):'invalid');
}
export async function markClassAction(form:FormData):Promise<void>{
  const admin=await office(),act=String(form.get('act')),day=String(form.get('day')),planned=String(form.get('planned')),teacher=String(form.get('teacher'));
  if(act!=='start'&&act!=='end'&&act!=='absent'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^\d{2}:\d{2}$/.test(planned)||!/^[a-f\d]{24}$/i.test(teacher))return back(form,'invalid');
  return back(form,await markClass({teacher,day,planned,id:idOf(form),act},admin.id));
}
export async function decideClassAction(form:FormData):Promise<void>{
  const admin=await office(),part=String(form.get('part')),id=idOf(form);
  if(!id||part!=='full'&&part!=='half'&&part!=='none'&&part!=='rules')return back(form,'invalid');
  return back(form,await decideClass(id,part,admin.id));
}
export async function voidClassAction(form:FormData):Promise<void>{
  const admin=await office(),parsed=reasonSchema.safeParse(Object.fromEntries(form));
  return back(form,parsed.success?await voidClass(parsed.data.id,parsed.data.reason,admin.id):'reason');
}
export async function restoreClassAction(form:FormData):Promise<void>{
  const admin=await office(),id=idOf(form);
  return back(form,id?await restoreClass(id,admin.id):'invalid');
}
export async function setRateAction(form:FormData):Promise<void>{
  const admin=await office(),parsed=rateSchema.safeParse(Object.fromEntries(form));
  return back(form,parsed.success?await setRate(parsed.data,admin.id):'invalid');
}
export async function payTeacherAction(form:FormData):Promise<void>{
  const admin=await office(),parsed=paySchema.safeParse(Object.fromEntries(form));
  if(!parsed.success)return back(form,parsed.error.issues.some(issue=>issue.path[0]==='note')?'why':'invalid');
  const answer=await payTeacher(parsed.data,admin.id);
  return back(form,answer.status==='ok'?'paidNow':answer.status);
}
export async function cancelPaymentAction(form:FormData):Promise<void>{
  const admin=await office(),parsed=reasonSchema.safeParse(Object.fromEntries(form));
  return back(form,parsed.success?await cancelPayment(parsed.data.id,parsed.data.reason,admin.id):'reason');
}
export async function signPaymentAction(form:FormData):Promise<void>{
  const admin=await office(),id=idOf(form),how=String(form.get('how'));
  if(id&&how==='paper')return back(form,await signPayment({id,how,signature:''},admin.id));
  if(id&&how==='remove')return back(form,await unsignPayment(id,admin.id));
  const signature=signatureSchema.safeParse(form.get('signature'));
  return back(form,id&&signature.success?await signPayment({id,how:'screen',signature:signature.data},admin.id):'invalid');
}

/* ── settings ── */
export async function saveSettingsAction(form:FormData):Promise<void>{
  const admin=await office(),parsed=settingsSchema.safeParse({...Object.fromEntries(form),checkWifi:form.has('checkWifi'),checkPlace:form.has('checkPlace'),screenOn:form.has('screenOn')});
  if(!parsed.success)return back(form,'invalid');
  await saveSettings(parsed.data,admin.id);
  return back(form,'ok');
}
export async function setPlaceAction(form:FormData):Promise<void>{
  const admin=await office();
  if(form.get('remove')){await setPlace(null,admin.id);return back(form,'ok')}
  const text=String(form.get('spot')||'').split(',').map(part=>part.trim()),spot=spotSchema.safeParse(text.length===2&&text.every(Boolean)?{lat:Number(text[0]),lng:Number(text[1])}:null);
  if(!spot.success)return back(form,'spot');
  await setPlace(spot.data,admin.id);
  return back(form,'ok');
}
export async function newWallCodeAction(form:FormData):Promise<void>{
  const admin=await office();
  await newWallCode(admin.id);
  return back(form,'ok');
}
export async function deviceAction(form:FormData):Promise<void>{
  const admin=await office(),hash=String(form.get('hash')||'');
  if(/^[a-f0-9]{64}$/.test(hash)){await dropDevice(hash,admin.id);return back(form,'ok')}
  const secret=await addDevice(addressOf(await headers()),admin.id);
  if(!secret)return back(form,'network');
  (await cookies()).set(DEVICE_COOKIE,secret,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production'&&process.env.CENTER_DATA_MODE!=='test',path:'/',maxAge:400*86400});
  return back(form,'ok');
}
/** The picture for the office screen; asked again before it goes stale. */
export async function screenQrAction():Promise<string|null>{
  await requireFeaturePermission('teacherPay','read');
  return (await paySettings()).screenOn?qrPath(`${siteOrigin()}/bn/teacher/class-time/${screenCode()}`):null;
}
