const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
 const source=fs.readFileSync('attendance-review.js','utf8').split("(function(){'use strict';")[0];
 const window={addEventListener(){},removeEventListener(){}};
 vm.runInNewContext(source,{window,console,Promise,Set});
 const turn=()=>new Promise(r=>setImmediate(r));
 test('review queue takes immediate clicks, prevents duplicates, isolates errors and refreshes once',async()=>{
  const order=[],settled=[];let release,drains=0;
  const q=window.createAttendanceReviewQueue(async()=>{drains++;});
  const block=new Promise(r=>{release=r;});
  assert(q.enqueue('A',async()=>{order.push('A');await block;},e=>settled.push(e)));
  assert(q.enqueue('B',async()=>{order.push('B');throw Error('server failed');},e=>settled.push(e.message)));
  assert(!q.enqueue('A',async()=>{},()=>{}));
  assert(q.enqueue('C',async()=>order.push('C'),e=>settled.push(e)));
  assert.equal(q.size,3);
  await turn();assert.deepEqual(order,['A']);assert.equal(drains,0);
  release();await turn();await turn();
  assert.deepEqual(order,['A','B','C']);
  assert.deepEqual(settled,[null,'server failed',null]);assert.equal(drains,1);assert.equal(q.busy,false);
 });
 test('release points to the updated attendance script',()=>{
  const sw=fs.readFileSync('sw.js','utf8'),index=fs.readFileSync('index.html','utf8'),version=JSON.parse(fs.readFileSync('release-notes.json')).version;
  assert(sw.includes('attendance-review.js?release='+version));
  assert(index.includes('attendance-review.js?release='+version));
  assert(index.includes('sessionKey:function'));
 });
