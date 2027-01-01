/** A role switched off in Role Management: one reader, and a failed read must never open the door. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {CenterSettings} from '../src/models/CenterRecords';
import {roleDisabled} from '../src/lib/admin/role-switch';

const answer=(read:()=>Promise<unknown>)=>{(CenterSettings as unknown as {findOne:unknown}).findOne=()=>({select:()=>({lean:read})})};
void (async()=>{
  answer(async()=>({disabledRoles:['teacher']}));
  assert.equal(await roleDisabled('teacher'),true);
  assert.equal(await roleDisabled('staff'),false);
  answer(async()=>null);
  assert.equal(await roleDisabled('teacher'),false,'a new centre with no settings has every role on');
  answer(async()=>{throw new Error('database down')});
  await assert.rejects(roleDisabled('teacher'),/database down/,'a failed read is an error, never "allowed"');
  // Nobody reads the switch on their own again: a second copy is how the two answers drifted apart.
  const readers=execFileSync('git',['grep','-l',"select('disabledRoles')",'--','src'],{encoding:'utf8'}).trim().split('\n');
  assert.deepEqual(readers.filter(file=>file!=='src/lib/admin/role-switch.ts'),[]);
  console.log('role-switch: passed');
})().catch(error=>{console.error(error);process.exit(1)});
