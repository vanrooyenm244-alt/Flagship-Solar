const {test}=require('node:test'),assert=require('node:assert/strict'),{createDemo}=require('./server.cjs');
test('real HTTP request roundtrip and company isolation, no external requests',async t=>{
 const {server,store}=createDemo();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 const page=await fetch(base+'/quote/alpha');assert.equal(page.status,200);assert.match(await page.text(),/Request reviewed estimate/);
 const a=await (await fetch(base+'/api/public/alpha/catalogue')).json(),b=await (await fetch(base+'/api/public/beta/catalogue')).json();assert.notEqual(a.brand.name,b.brand.name);
 const item=a.items.find(x=>x.name==='Standard service visit'),foreign=b.items[0];
 const req=items=>fetch(base+'/api/public/alpha/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Demo Client',email:'demo@example.invalid',items})});
 const invalid=await req([{itemId:foreign.id,quantity:1}]);assert.equal(invalid.status,400);
 const valid=await req([{itemId:item.id,quantity:2,unitCents:1}]);assert.equal(valid.status,201);let q=await valid.json();assert.equal(q.totalCents,195500);assert.equal(q.state,'review_required');
 assert.equal(store.quoteInbox({userId:'alpha-owner'},'a').length,1);assert.equal(store.quoteInbox({userId:'beta-owner'},'b').length,0);
});
