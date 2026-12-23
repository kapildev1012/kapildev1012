// node run-tests.js [filter]
const fs = require('fs'), T = require('./tests.js'), want = process.argv[2];
let g = '', bad = 0; const out = [], t0 = Date.now();
for (const t of T.list) {
  if (want && !t.name.toLowerCase().includes(want.toLowerCase())) continue;
  if (t.group !== g) console.log('\n' + (g = t.group));
  const r = T.runSync(t); out.push(r); if (!r.pass) bad++;
  console.log(`  ${r.pass ? 'pass' : 'FAIL'}  ${r.name.padEnd(42)} ${r.detail}  [${r.ms} ms]`);
}
console.log(`\n${out.length - bad} of ${out.length} tests passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (!want) fs.writeFileSync('results.json', JSON.stringify({ node: process.version, when: new Date().toISOString(), results: out }));
process.exit(bad ? 1 : 0);
