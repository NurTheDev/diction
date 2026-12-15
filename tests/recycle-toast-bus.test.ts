import assert from 'node:assert/strict';
import {
  currentRecycleToast,dismissRecycleToast,showRecycleToast,subscribeRecycleToast,
} from '../src/components/admin/toast-bus';

// The admin layout may be revalidated while a client action resolves. Model its
// unmount gap without a browser: no listener exists when the successful write
// announces itself. The new host must still see that exact answer on remount.
const documentEvents=new EventTarget();
const previousDocument=globalThis.document;
const previousNow=Date.now;
try{
  (globalThis as {document:Document}).document=documentEvents as Document;
  let now=1000;
  Date.now=()=>now;
  const answer=(message:string)=>({state:{status:'ok' as const},success:message,error:''});
  showRecycleToast(answer('Student removed'));
  const first=currentRecycleToast();
  assert.equal(first?.success,'Student removed','a toast raised with no mounted host remains available');

  const observed:number[]=[];
  const stop=subscribeRecycleToast(()=>{
    const current=currentRecycleToast();
    if(current)observed.push(current.id);
  });
  assert.equal(currentRecycleToast()?.id,first?.id,'the subscribing host reads the prior answer');
  stop();
  showRecycleToast(answer('Student restored'));
  const second=currentRecycleToast();
  assert.equal(second?.success,'Student restored','a remounted host sees an answer raised during the gap');
  assert.notEqual(second?.id,first?.id);
  dismissRecycleToast(first!.id);
  assert.equal(currentRecycleToast()?.id,second?.id,'a late dismissal cannot erase the newer answer');
  const stopAgain=subscribeRecycleToast(()=>{
    const current=currentRecycleToast();
    if(current)observed.push(current.id);
  });
  showRecycleToast(answer('Student saved'));
  assert.deepEqual(observed,[currentRecycleToast()?.id],'a mounted host hears each new answer');
  dismissRecycleToast(currentRecycleToast()!.id);
  assert.equal(currentRecycleToast(),null,'a dismissed toast is not replayed after remount');
  stopAgain();
  showRecycleToast(answer('Expiring answer'));
  now+=15001;
  assert.equal(currentRecycleToast(),null,'an old toast does not reappear on a later admin visit');
}finally{
  Date.now=previousNow;
  if(previousDocument)(globalThis as {document:Document}).document=previousDocument;
  else delete (globalThis as {document?:Document}).document;
}
console.log('Toast bus: success survives layout remount, old dismissals cannot erase new answers, and dismissed or expired answers stay gone.');
