/** The page sends a card as JPEG (with a real photo it is over the limit as PNG); a PNG of an older page still works. */
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {pictureType} from '../src/lib/achievement-picture';
import {sanitizeAchievementImages} from '../src/lib/achievement-images';

async function run(){
  const flat=(width:number,height:number)=>sharp({create:{width,height,channels:3,background:'#2e3192'}}),url=(type:string,bytes:Buffer)=>`data:image/${type};base64,${bytes.toString('base64')}`;
  const card={name:'Example',className:'8',title:'First',caption:'',date:'2026-12-06',rank:'1st' as const,template:'cover' as const,aspect:'4:5' as const,focusX:50,focusY:35,brightness:100,
    medalSide:'left' as const,showLogo:true,showClass:true,showDate:true,firstNameOnly:false};
  const photo=url('jpeg',await flat(900,700).jpeg().toBuffer()),clean=async(png:string)=>pictureType((await sanitizeAchievementImages({photo,png,card})).cleanPng);
  assert.equal(await clean(url('jpeg',await flat(1080,1350).jpeg().toBuffer())),'image/jpeg');
  assert.equal(await clean(url('png',await flat(1080,1350).png().toBuffer())),'image/png');
  const wrong=url('jpeg',await flat(1080,1080).jpeg().toBuffer()),fake=url('jpeg',await flat(1080,1350).png().toBuffer());
  await assert.rejects(()=>clean(wrong),'another size is refused');await assert.rejects(()=>clean(fake),'a PNG that calls itself JPEG is refused');
  console.log('Card pictures: JPEG and PNG accepted, wrong size and wrong type refused.');
}
run().catch(error=>{console.error(error);process.exit(1)});
