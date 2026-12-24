import {after,NextResponse} from 'next/server';
import {getTranslations} from 'next-intl/server';
import {practiceBySlug} from '@/lib/content/practice-tests';
import {practiceLeadSchema} from '@/schemas/practice-test';
import {sameOrigin,noStore} from '@/lib/practice-security';
import {boundedJson} from '@/lib/achievement-workflow';
import {checkRateLimit} from '@/lib/rate-limit';
import {practiceLead} from '@/lib/leads/practice-lead';
import {notifyOffice} from '@/lib/push/office';
export const dynamic='force-dynamic';

/** #25 · "Have a teacher call me": a public test's taker leaves a name and number; the office gets a visitor. */
export async function POST(request:Request,{params}:{params:Promise<{slug:string}>}){
  try{
    if(!sameOrigin(request))return NextResponse.json({error:'forbidden'},{status:403,headers:noStore});
    const {slug}=await params,test=await practiceBySlug(slug);
    if(!test)return NextResponse.json({error:'not_found'},{status:404,headers:noStore});
    if(!await checkRateLimit('practice-lead',5))return NextResponse.json({error:'rate'},{status:429,headers:noStore});
    const parsed=practiceLeadSchema.safeParse(await boundedJson(request,4096));
    if(!parsed.success||parsed.data.answers.length!==test.questions.length)return NextResponse.json({error:'invalid'},{status:400,headers:noStore});
    const t=await getTranslations({locale:'bn',namespace:'practicePublic.lead'});
    const result=await practiceLead({name:parsed.data.name,phone:parsed.data.phone,title:test.title,grade:test.grade||'',
      correct:test.questions.map(q=>q.correct),answers:parsed.data.answers},(score,total)=>t('note',{title:test.title,score,total}));
    if(result.status==='error')return NextResponse.json({error:result.code==='BAD_PHONE'||result.code==='NO_PHONE'?'phone':'invalid'},{status:400,headers:noStore});
    after(()=>notifyOffice('practice'));
    return NextResponse.json({ok:true},{headers:noStore});
  }catch{return NextResponse.json({error:'unavailable'},{status:503,headers:noStore})}
}
