import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {addressOf,checkRateLimit} from '@/lib/rate-limit';
import {DEVICE_COOKIE} from '@/lib/teacher-pay/device';
import {learnNetwork} from '@/lib/teacher-pay/write';

/** The centre's own computer saying "I am here, from this address". Only its secret cookie is believed. */
export async function POST(request:Request){
  const secret=(await cookies()).get(DEVICE_COOKIE)?.value;
  if(secret&&await checkRateLimit('centre-network',60))await learnNetwork(secret,addressOf(request.headers));
  return new NextResponse(null,{status:204,headers:{'Cache-Control':'no-store'}});
}
