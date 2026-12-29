/** Contemporary poster designs must pass the same consent-protected draft schema as classic cards. */
import assert from 'node:assert/strict';
import {extraTemplates,proTemplates} from '../src/components/achievements/card';
import {cardStateSchema} from '../src/schemas/achievement-record';
import {AchievementRecord} from '../src/models/AchievementRecord';
import en from '../src/messages/en.json';
import bn from '../src/messages/bn.json';

const card={name:'Example learner',className:'8',title:'Excellent result',caption:'Well done',
 date:'2026-12-06',rank:'1st' as const,aspect:'4:5' as const,focusX:50,focusY:35,
 brightness:100,medalSide:'left' as const,showLogo:true,showClass:true,showDate:true,firstNameOnly:false};
const modelTemplates=(AchievementRecord.schema.path('card.template') as unknown as {enumValues:string[]}).enumValues;
for(const {id} of extraTemplates){
 assert(en.achievement.modern[id] && bn.achievement.modern[id],`${id} must have bilingual design labels`);
 assert(cardStateSchema.safeParse({...card,template:id}).success,`${id} must pass the API schema`);
 assert(modelTemplates.includes(id),`${id} must persist in MongoDB`);
}
for(const id of proTemplates){
 assert(en.achievement.pro[id] && bn.achievement.pro[id],id);
 assert(cardStateSchema.safeParse({...card,template:id}).success && modelTemplates.includes(id),`${id} can be saved`);
}
assert(!cardStateSchema.safeParse({...card,template:'unlisted-design'}).success);
console.log(`All ${extraTemplates.length} contemporary designs are persistable; unknown templates are rejected.`);
