import assert from 'node:assert/strict';
import {tidyCaption} from '../src/lib/content/caption';

// A pasted post: its first line is the title again and it ends in hashtags.
assert.equal(tidyCaption('Well done! ✨','Well done! ✨ Our students did it. 👏 #Congrats #Dream_Big2026'),'Our students did it. 👏');
assert.equal(tidyCaption('সাবাস','সাবাস আমাদের শিক্ষার্থীরা। #সাফল্য #ডিকশন'),'আমাদের শিক্ষার্থীরা।'); // i18n-scan-allow
// Ordinary results stay exactly as written.
assert.equal(tidyCaption('Rahim','GPA 5.00, ranked #1 in class'),'GPA 5.00, ranked #1 in class');
assert.equal(tidyCaption('Rahim',''),'');
assert.equal(tidyCaption('Same','Same'),'');
console.log('caption: ok');
