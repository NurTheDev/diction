import assert from 'node:assert/strict';
import {allTemplateChips,namedTemplateBlanks,fillNamedBlanks,validSavedTemplate,validatedBlankValues} from '../src/lib/center/template-blanks';
import {numberTemplateFits} from '../src/lib/center/sms-templates';

assert.deepEqual(allTemplateChips('Exam {date} for {student_name} on {date} — {occasion}'),['date','student_name','occasion']);
assert.deepEqual(namedTemplateBlanks('Exam {date} for {student_name} — {occasion}'),['date','occasion']);
assert.equal(fillNamedBlanks('Exam {date} for {student_name}',{date:' 12 December '}),'Exam 12 December for {student_name}');
assert.equal(validSavedTemplate('Notice {date} {occasion}'),true);
assert.equal(validSavedTemplate('Notice {UpperCase}'),false);
assert.equal(validSavedTemplate('Notice {date'),false);
assert.equal(validSavedTemplate('Notice {a} {b} {c} {d} {e} {f} {g} {h} {i}'),false);
assert.equal(numberTemplateFits('Exam {date} {student_name}',['date']),false,'a typed number has no student identity');
assert.equal(numberTemplateFits('Exam {date} {institute_phone}',['date']),true);
assert.deepEqual(validatedBlankValues({date:' Friday '},['date']),{date:'Friday'});
assert.deepEqual(validatedBlankValues(undefined,['date']),{},'missing blanks are previewable as incomplete');
assert.equal(validatedBlankValues({other:'surprise'},['date']),null);
assert.equal(validatedBlankValues({date:42},['date']),null);
console.log('Saved template named blanks: validation, routing and substitution passed');
