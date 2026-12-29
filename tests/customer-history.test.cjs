const {test}=require('node:test'),assert=require('node:assert/strict'),{groupCards}=require('../customer-history.js');
test('exact customer/site history, descending dates, no accidental combining or copying confidential fields',()=>{
 const x=groupCards([{customer:'Client',site:'A',date:'2026-01-01',status:'DRAFT',data:{password:'secret'}},{customer:'Client',site:'A',date:'2026-12-01',status:'SUBMITTED'},{customer:'Client',site:'B',date:'2026-10-01'},{customer:'Client',site:''},{customer:'client',site:'A'}]);
 assert.equal(x.length,3);const g=x.find(x=>x.customer==='Client'&&x.site==='A');assert.equal(g.rows.length,2);assert.equal(g.rows[0].date,'2026-12-01');assert.ok(!JSON.stringify(x).includes('secret'));
});
