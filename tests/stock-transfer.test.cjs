const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 const grid=[[10,2,1],[4,0,2]],ledger=[],formulas=[['','',''],['','','']],copy=x=>JSON.parse(JSON.stringify(x));let writes=0,fail=false;
 const journal={getLastRow:()=>ledger.length,appendRow:r=>ledger.push(r.slice()),getRange:(r,c,n,w)=>({getValues:()=>ledger.slice(r-1,r-1+n).map(x=>x.slice(c-1,c-1+w)),setValue:v=>ledger[r-1][c-1]=v})};
 const book={getSheetByName:n=>n==='Stock_Transfers'&&ledger.length?journal:null,insertSheet:()=>journal};
 const ctx={SpreadsheetApp:{flush(){}},Date,console};vm.createContext(ctx);vm.runInContext(fs.readFileSync('apps-script/Stock.gs','utf8'),ctx);
 ctx.flagshipStockSpreadsheet_=()=>book;ctx.stockRows_=()=>grid.map((r,i)=>({row:i+2,item:['Cable','Breaker'][i],Store:r[0],GWM:r[1],NP200:r[2]}));ctx.stockSheet_=()=>({getLastRow:()=>3,getRange:()=>({getValues:()=>copy(grid),getFormulas:()=>copy(formulas),setValues:v=>{if(fail)throw Error('lost connection');writes++;v.forEach((r,i)=>grid[i]=copy(r));}})});
 const user={username:'admin',role:'Admin'},body={requestId:'transfer-abc12345',from:'Store',to:'GWM',lines:[{item:'Cable',qty:3},{item:'Breaker',qty:1}],reason:'Van restock'};
 return {ctx,grid,ledger,user,body,formulas,writes:()=>writes,fail:()=>{fail=true;}};
}
test('validation has no side effects',()=>{const f=fixture();assert.equal(f.ctx.stockTransfer_(f.user,{...f.body,preview:true}).preview,true);assert.equal(f.writes(),0);assert.equal(f.ledger.length,0);});
test('multi-line transfer conserves totals and duplicate retry does not reapply',()=>{const f=fixture();let r=f.ctx.stockTransfer_(f.user,f.body);assert.equal(r.changed,2);assert.deepEqual(f.grid,[[7,5,1],[3,1,2]]);assert.equal(f.ledger[1][5],'COMPLETED');assert.equal(f.ctx.stockTransfer_(f.user,f.body).unchanged,true);assert.equal(f.writes(),1);});
test('invalid requests never write: source, destination, overdraw, duplicate aggregate, unknown item, fractional or negative',()=>{for(const b of [{from:'Kleinmond'},{to:'Store'},{lines:[{item:'Cable',qty:11}]},{lines:[{item:'Cable',qty:6},{item:'Cable',qty:5}]},{lines:[{item:'No item',qty:1}]},{lines:[{item:'Cable',qty:1.5}]},{lines:[{item:'Cable',qty:-1}]}]){const f=fixture();assert.throws(()=>f.ctx.stockTransfer_(f.user,{...f.body,...b}));assert.equal(f.writes(),0);assert.equal(f.ledger.length,0);}});
test('uncertain write cannot silently reapply',()=>{const f=fixture();f.fail();assert.throws(()=>f.ctx.stockTransfer_(f.user,f.body),/lost connection/);assert.equal(f.ledger[1][5],'PENDING');assert.throws(()=>f.ctx.stockTransfer_(f.user,f.body),/reconcile/);});
test('a reused id cannot change the movement or user',()=>{const f=fixture();f.ctx.stockTransfer_(f.user,f.body);assert.throws(()=>f.ctx.stockTransfer_(f.user,{...f.body,reason:'different'}),/conflict/);assert.throws(()=>f.ctx.stockTransfer_({username:'other'},f.body),/conflict/);});
test('does not overwrite formula-controlled quantity',()=>{const f=fixture();f.formulas[0][0]='=10';assert.throws(()=>f.ctx.stockTransfer_(f.user,f.body),/formula-controlled/);assert.equal(f.ledger.length,0);});
