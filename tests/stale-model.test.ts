/** A dev server that compiled a model before a field existed must not drop that field without a word. */
import assert from 'node:assert/strict';
import mongoose,{Schema} from 'mongoose';
import {dropStale} from '../src/models/stale';

const shape=(extra:object={},inList:object={})=>new Schema({name:String,list:[{shift:String,...inList}],...extra});
mongoose.model('StaleProbe',shape());
dropStale('StaleProbe',shape());
assert.ok(mongoose.models.StaleProbe,'the same shape stays');
dropStale('StaleProbe',shape({},{title:String}));
assert.ok(!mongoose.models.StaleProbe,'a new field inside a list counts');
mongoose.model('StaleProbe',shape());
dropStale('StaleProbe',shape({byGroup:Boolean}));
assert.ok(!mongoose.models.StaleProbe,'a new field counts');
dropStale('NeverCompiled',shape());
console.log('Stale models: kept when complete, replaced when a field is missing.');
