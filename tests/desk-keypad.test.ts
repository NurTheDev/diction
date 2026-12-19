import assert from 'node:assert/strict';
import {keypadValue} from '../src/lib/center/desk-keypad';
assert.equal(keypadValue('১২','3'),'123');
assert.equal(keypadValue('12','back'),'1');
assert.equal(keypadValue('12','clear'),'');
assert.equal(keypadValue('12','/'),'12');
assert.equal(keypadValue('123456789012','3'),'123456789012');
console.log('Desk keypad: digit entry, Bangla normalization, erase, clear and length bound passed.');
