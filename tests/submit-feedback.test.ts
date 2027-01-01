/**
 * O1 · A write says it is writing, and the answer arrives in the corner.
 *
 * Nothing here needs a browser, and everything here is invisible in a screenshot taken at the wrong
 * moment: the claim is about the shape of every mutating control on the operator's screens. Three things
 * are proved against the source, because a source is the only place all of them can be counted at once —
 *
 * · **A button that writes is disabled while it writes, turns a spinner and changes its own word.** The
 *   centre's screens each grew their own save button, and each one remembered a different half of that
 *   sentence: some were disabled, none said "saving", and a click that appears to do nothing gets clicked
 *   again — which is a second period on the timetable or a second SMS batch, not a harmless repeat. So
 *   there is now one button (`SubmitButton`) and every write named in the brief goes through it. A file
 *   that still holds a raw `<button type="submit" … disabled={pending}>` for one of those hooks fails
 *   here, by name.
 * · **A screen being fetched has a shape.** `loading.tsx` sits above every admin address and paints the
 *   page's own skeleton — a heading, tiles, rows — rather than a white rectangle that reads as a crash.
 * · **A mutation is answered in the top-right corner.** Success says "সংরক্ষণ সম্পন্ন হয়েছে" and failure
 *   says why, in the language being read; the toast is anchored top-right in the stylesheet, out of the
 *   way of the thumb bar and of the table an operator is reading.
 */
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import bn from '../src/messages/bn.json';
import en from '../src/messages/en.json';

const read=(file:string):string=>readFileSync(file,'utf8');

/* Every write the brief names, as the hook it is tested by and the file that holds it. */
const WRITES:[file:string,hook:string,what:string][]=[
  ['src/components/admin/routine/routine-master.tsx','data-period-save','a period of the week'],
  ['src/components/admin/routine/routine-master.tsx','data-save-anyway','a period that clashes, saved anyway'],
  ['src/components/admin/routine/routine-master.tsx','data-day-save','a whole day of the week'],
  ['src/components/admin/routine/routine-daily.tsx','data-daily-save','one date\'s working sheet'],
  ['src/components/admin/routine/routine-daily.tsx','data-save-anyway','a date that clashes, saved anyway'],
  ['src/components/admin/routine/routine-tools.tsx','data-bulk-apply','many periods in one write'],
  ['src/components/admin/routine/routine-tools.tsx','data-replace-run','a teacher replaced everywhere'],
  ['src/components/admin/routine/routine-tools.tsx','data-dayop-run','a day moved or duplicated'],
  ['src/components/admin/exams/center-exam-forms.tsx','data-exam-submit','an exam created or changed'],
  ['src/components/admin/exams/center-exam-forms.tsx','data-publish-submit','results published'],
  ['src/components/admin/exams/center-exam-forms.tsx','data-scale-save','the grading scale'],
  ['src/components/exams/marks-grid.tsx','data-grid-save','a batch of marks'],
  ['src/components/admin/classes/class-management.tsx','data-class-save','a class'],
  ['src/components/admin/classes/class-management.tsx','data-class-batch-save','the batches of a class'],
];

// ── 1. One button, and every write goes through it ────────────────────────────────────────────────
const button=read('src/components/admin/submit-button.tsx');
assert.ok(button.includes('disabled={disabled||pending}'),
  'the shared button is disabled while its own request is in flight');
assert.ok(button.includes('aria-busy={pending||undefined}'),
  'and says so to a screen reader rather than only to the eye');
assert.ok(button.includes('admin-spinner')&&button.includes("common('saving')"),
  'it turns a spinner and changes its own word to the catalog\'s "saving…"');
assert.ok(button.includes('busyLabel??'),
  'a screen may name what it is saving — a period, a class, a batch of marks — instead of one vague word');

for(const [file,hook,what] of WRITES){
  assert.ok(existsSync(file),`${file} exists`);
  const text=read(file);
  /* A hook is a whole attribute: `data-class-batch-save` must not be found inside the paragraph that
     says a batch write is done, which is `data-class-batch-saved`. */
  const at=text.search(new RegExp(`${hook}(?![\\w-])`));
  assert.ok(at>0,`${hook} (${what}) is still on the screen`);
  /* The hook and the button that carries it are one JSX element: look at the tag it sits in. */
  const open=text.lastIndexOf('<',at);
  const tag=text.slice(open,Math.min(text.length,at+240));
  assert.ok(tag.startsWith('<SubmitButton'),
    `${hook} — ${what} — is a SubmitButton, so it is disabled, spinning and saying "saving…" while it writes`);
}

/* And the old shape is gone from those files: a raw submit button gated on `pending` alone, which is a
   button that is disabled but silent. */
for(const file of [...new Set(WRITES.map(([path])=>path))]){
  const text=read(file);
  const raw=text.split('\n').filter(line=>/<button[^>]*type="submit"/.test(line)&&/disabled=\{pending\}/.test(line));
  assert.deepEqual(raw,[],`${file} still holds a raw submit button gated on pending alone: ${raw.join(' | ')}`);
}

/* The SMS dispatch already turned a spinner; what it lacked was a word that says sending rather than
   repeating how many were counted before the click. */
const sms=read('src/components/admin/sms/send-sms-dialog.tsx');
/* Source formatting (Prettier vs dense) is not behavior: compare ignoring whitespace and quote style. */
assert.ok(/sending\s*\?\s*ts\(['"]dialog\.sending['"]\)/.test(sms),
  'the SMS send button says it is sending while it sends');
assert.ok(sms.includes('sms-spin')&&/disabled=\{\s*!canSend\s*\|\|\s*sending\s*\}/.test(sms),
  'and it is disabled and spinning, as it always was');

// ── 2. A screen being fetched has a shape ────────────────────────────────────────────────────────
const LOADING='src/app/[locale]/admin/loading.tsx';
assert.ok(existsSync(LOADING),'one loading boundary sits above every admin address');
const loading=read(LOADING);
assert.ok(loading.includes('data-admin-loading')&&loading.includes('aria-busy="true"'),
  'it announces that the screen is busy rather than looking finished');
for(const part of ['ldg-head','ldg-kpis','ldg-rows'])
  assert.ok(loading.includes(part),`the skeleton has the ${part} a page of this shape is made of`);
assert.ok(/t\(['"]loading['"]\)/.test(loading)&&/t\(['"]loadingHelp['"]\)/.test(loading),
  'and it says what is happening, in both of the catalog\'s own sentences');

/* Whitespace-insensitive: Prettier formatting of the stylesheet must not flip a layout assertion.
   globals.css is an @import manifest over src/styles/**: inline local partials in manifest order. */
const inlineCss=(file:string,seen=new Set<string>()):string=>{
  if(seen.has(file))return '';
  seen.add(file);
  const dir=file.slice(0,file.lastIndexOf('/'));
  return read(file).replace(/@import\s+["'](\.[^"']+)["'];/g,(_m,rel:string)=>{
    const parts=(dir?`${dir}/${rel}`:rel).split('/');
    const norm:string[]=[];
    for(const part of parts){if(part==='.'||!part)continue;if(part==='..')norm.pop();else norm.push(part)}
    return inlineCss(norm.join('/'),seen);
  });
};
const rawCss=inlineCss('src/app/globals.css');
const css=rawCss.replace(/\s+/g,'');
assert.ok(css.includes('.admin-spinner')&&css.includes('@keyframesadmin-spin'),
  'the spinner is drawn and turned by the stylesheet');
assert.ok(/prefers-reduced-motion:reduce\)\{\.admin-spinner\{animation:none/.test(css),
  'and it stops for a reader who asked this machine not to move things');
assert.ok(css.includes('@keyframesldg-shimmer')&&css.includes('.ldg-sk{')
  &&/@media\(prefers-reduced-motion:reduce\)\{\.ldg,\.ldg-sk,\.ldg-barspan,\.ldg-spin\{animation:none/.test(css),
  'the skeleton shimmers while the numbers are fetched, and stops when reduced motion is asked for');

// ── 3. The answer arrives top-right, in the operator's own words ─────────────────────────────────
const toastStart=rawCss.search(/\.admin-toast\s*\{/);
const toastCompact=css.slice(css.indexOf('.admin-toast{'));
assert.ok(toastStart>=0&&/top:24px/.test(toastCompact.slice(0,900))&&!/bottom:24px/.test(toastCompact.slice(0,900)),
  'the toast is anchored to the top-right corner, not the bottom one');
const mobileToast=toastCompact.match(/@media\(max-width:760px\)\{\.admin-toast\{([^}]*)\}/)?.[1]||'';
assert.ok(/inset:calc\(12px\+env\(safe-area-inset-top\)\)16pxauto;/.test(mobileToast),
  'the mobile toast uses a safe-area-aware top inset and an automatic bottom, clear of the thumb bar');
assert.ok(read('src/components/admin/recycle-toast-host.tsx').includes('RECYCLE_TOAST_EVENT'),
  'the host that paints it lives in the shell, so a write that removes its own row still gets an answer');

type CommonWords={common:{saving:string;saved:string;saveFailed:string}};
const bnCommon=(bn as CommonWords).common;
const enCommon=(en as CommonWords).common;
assert.equal(bnCommon.saving,'সেভ হচ্ছে…','the busy word matches the current Bangla catalogue');
assert.equal(enCommon.saving,'Saving…','in English too');
assert.equal(bnCommon.saved,'সেভ হয়েছে','a saved write matches the current Bangla catalogue');
assert.equal(enCommon.saved,'Changes saved successfully','and in English');
assert.ok(bnCommon.saveFailed.length>8&&enCommon.saveFailed.length>8,
  'a refused write has a sentence of its own, because "failed" alone is not a reason');

/* Every mutating screen raises that answer. The routine screens, the class screen and the exam forms
   raise it on the way back from the write — not in an effect waiting on a state a refresh may have
   unmounted — and the marks grid raises it for a save an operator pressed. */
for(const file of ['src/components/admin/routine/routine-master.tsx','src/components/admin/routine/routine-daily.tsx',
  'src/components/admin/routine/routine-tools.tsx','src/components/admin/classes/class-management.tsx',
  'src/components/admin/exams/center-exam-forms.tsx','src/components/exams/marks-grid.tsx'])
  assert.ok(/showRecycleToast|toastOnWrite|useWriteToast/.test(read(file)),
    `${file} answers its own write in the corner`);

console.log(`Submit feedback: ${WRITES.length} mutating controls across `+
  `${new Set(WRITES.map(([file])=>file)).size} screens all go through one button that is disabled, `+
  `spinning and reading "saving…" while it writes, one skeleton sits above every admin address, and the `+
  `answer to every mutation is raised top-right in both languages — success and the reason for a refusal.`);
