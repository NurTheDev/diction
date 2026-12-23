import assert from 'node:assert/strict';
import {createTranslator} from 'next-intl';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';
import {securePassword,requestResetSchema,completeResetSchema} from '../src/schemas/recovery';
import {newResetToken,hashResetToken,resetUrl} from '../src/lib/recovery';
import {mailConfigured,sendMail} from '../src/lib/mail';

const token=newResetToken();assert.match(token,/^[a-f0-9]{64}$/);assert.notEqual(token,hashResetToken(token));assert.equal(hashResetToken(token),hashResetToken(token));
assert.equal(securePassword.safeParse('short').success,false);assert.equal(securePassword.safeParse('This is a strong passphrase').success,true);assert.equal(securePassword.safeParse('আ'.repeat(30)).success,false);assert.equal(completeResetSchema.safeParse({token,password:'A long safe password',confirm:'different password'}).success,false);assert.equal(completeResetSchema.safeParse({token,password:'A long safe password',confirm:'A long safe password'}).success,true);assert.equal(requestResetSchema.parse({email:' TEST@EXAMPLE.ORG ',locale:'en'}).email,'test@example.org');
process.env.NEXTAUTH_URL='https://coaching.example';assert.equal(resetUrl('bn',token),`https://coaching.example/bn/reset-password#token=${token}`);process.env.NEXTAUTH_URL='http://coaching.example';assert.throws(()=>resetUrl('en',token));

// The link must be alone on its line: anything glued to it becomes part of the token and breaks it.
for(const [locale,messages] of Object.entries({bn,en})){
  const link=`https://coaching.example/${locale}/reset-password#token=${token}`;
  const body=createTranslator({locale,messages,namespace:'recovery'})('mailBody',{link});
  assert.ok(body.split('\n').includes(link),`${locale}: the reset link stands on its own line`);
  assert.ok(!body.includes('\\'),`${locale}: no line break is printed as letters`);
}

async function checkMail(){
  const prevKey=process.env.RESEND_API_KEY,prevFrom=process.env.RESEND_FROM_EMAIL,prevFetch=globalThis.fetch;
  try{
    delete process.env.RESEND_API_KEY;delete process.env.RESEND_FROM_EMAIL;
    assert.equal(mailConfigured(),false);
    assert.equal(await sendMail('user@example.test','Subject','Body'),false);

    process.env.RESEND_API_KEY='re_test_key';process.env.RESEND_FROM_EMAIL='noreply@example.test';
    assert.equal(mailConfigured(),true);

    globalThis.fetch=async()=>new Response(JSON.stringify({message:'Domain not verified'}),{status:403});
    assert.equal(await sendMail('user@example.test','Subject','Body'),false);

    globalThis.fetch=async()=>new Response(JSON.stringify({id:'email_123'}),{status:200});
    assert.equal(await sendMail('user@example.test','Subject','Body'),true);
  }finally{
    if(prevKey===undefined)delete process.env.RESEND_API_KEY;else process.env.RESEND_API_KEY=prevKey;
    if(prevFrom===undefined)delete process.env.RESEND_FROM_EMAIL;else process.env.RESEND_FROM_EMAIL=prevFrom;
    globalThis.fetch=prevFetch;
  }
}

checkMail().then(()=>console.log('Password recovery validation and mail tests passed.')).catch(err=>{console.error(err);process.exit(1)});
