/** Facebook gets the address of every page the pixel runs on: only public pages without anything personal in it. */
import assert from 'node:assert/strict';
import {pixelAllowed} from '../src/lib/meta-pixel';

for(const path of ['/','/bn','/en','/bn/','/bn/about','/en/courses','/bn/trial-class','/bn/admission','/bn/blog/some-post','/bn/achievements/abc123','/bn/teachers','/bn/teachers/abc123','/en/practice-tests/math-7'])assert(pixelAllowed(path),path);
for(const path of ['','/bn/admin','/bn/admin/leads','/en/dashboard','/bn/parent','/bn/teacher/visitors','/bn/login','/bn/account/security','/bn/forgot-password','/bn/reset-password','/bn/reset-password/abc',
  '/bn/trial-feedback/token','/bn/admission/track','/bn/verify','/bn/study-buddy','/bn/portal','/bn/achievement-preview','/bn/a-page-added-later'].filter(Boolean))assert(!pixelAllowed(path),path);
console.log('Meta pixel: public pages only.');
