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
test('customer page: real HTTP, token scope, rejection and no business costs',async t=>{
 const {server,store,demoLinks}=createDemo();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 const page=await fetch(base+'/customer');assert.equal(page.status,200);assert.match(await page.text(),/First service due/);
 const get=token=>fetch(base+'/api/customer/dashboard',{headers:{Authorization:'Bearer '+token}});
 const a=demoLinks.alpha.split('#')[1],b=demoLinks.beta.split('#')[1];
 const ar=await get(a);assert.equal(ar.status,200);assert.equal(ar.headers.get('cache-control'),'no-store');const ad=await ar.json();
 const bd=await (await get(b)).json();assert.equal(ad.customer,'Demo Solar Client');assert.equal(bd.customer,'Demo Plumbing Client');assert.equal(ad.assets[0].first_service,'2026-01-31');assert.equal(ad.history.length,2);assert.ok(!JSON.stringify(ad).includes('revenue'));
 assert.equal((await get('bad')).status,403);assert.equal((await get('a'.repeat(64))).status,403);
 store.revokeCustomerAccess({userId:'alpha-owner'},'a',a);assert.equal((await get(a)).status,403);assert.equal((await get(b)).status,200);
});
