/** On a phone an admin table becomes cards. No card may lose a value, and a wide one must name each value. */
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

const styles=readdirSync('src/styles',{recursive:true,encoding:'utf8'}).filter(name=>name.endsWith('.css'))
  .map(name=>readFileSync(join('src/styles',name),'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g,'');
for(const [,selector,body] of styles.matchAll(/([^{}]*\.admin-table[^{}]*td[^{}]*)\{([^{}]*)\}/g))
  assert.ok(!/nth-child/.test(selector)||!/display:\s*none/.test(body),`a table cell is hidden by its position: ${selector.trim()}`);

/* Tables that lay themselves out on a phone: a grid that scrolls, or a card of their own. */
const OWN_LAYOUT=/matrix-table|scroll-table|list-table|cv-table|exam-list-table|expense-table/;
let checked=0;
for(const name of readdirSync('src',{recursive:true,encoding:'utf8'}).filter(file=>file.endsWith('.tsx'))){
  const source=readFileSync(join('src',name),'utf8');
  for(const [table,classes] of source.matchAll(/<table[^>]*?className="([^"]*\badmin-table\b[^"]*)"[\s\S]*?<\/thead>/g)){
    const columns=[...table.matchAll(/<th[\s>/]/g)].length;
    if(columns<5||OWN_LAYOUT.test(classes)||/data-exam-subjects/.test(table))continue;
    assert.ok(classes.includes('admin-responsive-table'),`${name}: a table of ${columns} columns must label its cells on a phone`);
    checked++;
  }
}
assert.ok(checked>=15,`the wide tables were found (${checked})`);

const payments=readFileSync('src/components/admin/money/center-payment-history.tsx','utf8');
for(const key of ['thFee','thMonth','thReceipt','thAmount','thDate','thStatus'])
  assert.ok(payments.includes(`<td data-label={h('${key}')}>`),`the payment list names ${key} on a phone`);
console.log(`Phone tables: no cell hidden by position; ${checked} wide tables label their cells.`);
