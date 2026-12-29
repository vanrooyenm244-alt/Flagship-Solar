const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync('ops-dashboard.js','utf8');
test('overview validates record responses and distinguishes uninitialised storage from empty',()=>{
 const f=s.match(/function overviewRows\(kind,data\)\{[^\n]+\}/)[0];
 const rows=vm.runInNewContext('('+f+')');assert.equal(rows('quote',{ready:true,records:[]}).length,0);assert.equal(rows('cards',{jobCards:[{}]}).length,1);
 assert.throws(()=>rows('quote',{ready:false,records:[]}),/not initialised/);assert.throws(()=>rows('cards',{records:[]}),/Invalid/);assert.throws(()=>rows('quote',{ok:false}),/Unavailable/);
});
test('overview only performs existing read routes, scope and stale-session checks are present',()=>{
 assert.match(s,/bridge\.read\(kind==='cards'\?\{action:'jobCards',company:'Flagship Solar'\}:\{action:'centralDraftList',kind:kind\}\)/);
 assert.match(s,/bridge\.sessionKey\(\)===owner/);assert.match(s,/overviewAllowed\(pair\[1\]\)/);assert.match(s,/r\.number,r\.customer,r\.status/);
 assert.doesNotMatch(s,/Live totals not connected/);assert.match(s,/Counts are not sales, active jobs or invoices/);
});
