import assert from 'node:assert/strict';
import {createSlug} from '../src/lib/admin/slug';
import {safeImage} from '../src/lib/safe-image';
import {updateAdmissionSchema} from '../src/schemas/admin';
const id='507f1f77bcf86cd799439011';
assert.equal(updateAdmissionSchema.safeParse({id,status:'approved',notes:'Reviewed'}).success,true);
assert.equal(updateAdmissionSchema.safeParse({id,status:'admin',notes:'Reviewed'}).success,false);
const slug1=createSlug('Café & Algebra!');const slug2=createSlug('Café & Algebra!');assert.match(slug1,/^cafe-algebra-[a-f0-9]{12}$/);assert.notEqual(slug1,slug2);assert.match(createSlug('বাংলা','item'),/^item-[a-f0-9]{12}$/);assert(createSlug('a'.repeat(200)).length<=80);assert.equal(safeImage('/api/public-media/507f1f77bcf86cd799439011'),'/api/public-media/507f1f77bcf86cd799439011');assert.equal(safeImage('/api/public-media/../../admin'),'');
console.log('Admin validation tests passed.');
