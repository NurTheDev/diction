import {NextResponse} from 'next/server';
import {studentQuickCard} from '@/lib/center/student-quick-card';
export const dynamic='force-dynamic';
/** IDs stay in the POST body, not browser history or request URLs. */
export async function POST(request:Request){
 try{
  if(Number(request.headers.get('content-length')||0)>500)return NextResponse.json({error:'invalid'},{status:400});
  const body=await request.text();if(body.length>500)return NextResponse.json({error:'invalid'},{status:400});
  const input=JSON.parse(body) as {kind?:unknown;id?:unknown};
  if(typeof input.kind!=='string'||typeof input.id!=='string')return NextResponse.json({error:'invalid'},{status:400});
  const card=await studentQuickCard(input.kind,input.id);
  return NextResponse.json(card||{error:'not_found'},{status:card?200:404,headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'unavailable'},{status:503,headers:{'Cache-Control':'private, no-store'}})}
}
