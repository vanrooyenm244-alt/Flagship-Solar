const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function backend(data){
 const names=new Map(), rows=data.map(r=>r.slice()), original=JSON.stringify(rows);
 function sheet(name,values=[]){const sh={values,getLastRow(){return this.values.length},getMaxRows(){return 1000},getRange(row,col,n,m){return {getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>sh.values[row+i-1]?.[col+j-1]??'')),setValues(v){v.forEach((r,i)=>{sh.values[row+i-1]??=[];r.forEach((x,j)=>sh.values[row+i-1][col+j-1]=x)});return this}}}};names.set(name,sh);return sh}
 sheet('Stock',[['Item','Category','Unit','Last Price','Store','GWM','NP200','Total','Counted','By'],...rows]);
 const book={getSheetByName:n=>names.get(n),insertSheet:n=>sheet(n)};
 const c=vm.createContext({SpreadsheetApp:{openById:()=>book},permissionAllowed_:u=>!!u.manage,auth_:b=>({manage:b.user==='manager'}),out_:x=>JSON.parse(JSON.stringify(x)),dateStr_:x=>String(x)});
 vm.runInContext(fs.readFileSync('apps-script/Stock.gs','utf8'),c);
 const read=()=>c.stockGet_({action:'stock'},{user:'manager'}),save=(items,revision,user='manager')=>c.stockPost_({action:'stockDisplaySave',user,items,revision});
 return {c,read,save,names,unchanged:()=>assert.equal(JSON.stringify(names.get('Stock').values.slice(1)),original)};
}
const fixture=[['Roof Screws','Roof Structure','each',0,0,40,0,40],['Other','Roof Structure','each',0,4,5,6,15],['tekscrew','Wire & Cable','each',0,0,26,0,26],['Roof Screws wood','Consumable','each',0,0,80,0,80]];
test('real stock renderer handles live spelling and category; preserves original keys and quantities',()=>{
 const b=backend(fixture),r=b.read(),list=r.stock;
 assert.deepEqual(list.map(x=>x.description),['Tek Screws','Roof Screws Wood','Other','tekscrew']);
 assert.equal(list[0].item,'Roof Screws');assert.equal(list[1].item,'Roof Screws wood');assert.equal(list[1].category,'Roof Structure');assert.equal(list[1].GWM,80);assert.equal(list[3].GWM,26);b.unchanged();
});
test('display save persists description and reordering without changing counts or price',()=>{
 const b=backend(fixture),r=b.read();let items=r.stock.map(x=>({item:x.item,description:x.description}));
 items[0].description='Tek Screws Metal';items=[items[2],items[1],items[0],items[3]];
 assert.equal(b.save(items,r.displayRevision).result.saved,4);
 assert.deepEqual(b.read().stock.map(x=>x.description),['Other','Roof Screws Wood','Tek Screws Metal','tekscrew']);
 assert.equal(b.names.get('Stock_Item_Display').values.length,5);b.unchanged();
 assert.throws(()=>b.save(items,r.displayRevision),/changed/);b.unchanged();
});
test('unknown, duplicate, formula, stale, worker and missing items rejected before writes',()=>{
 const b=backend(fixture),r=b.read(),items=r.stock.map(x=>({item:x.item,description:x.description}));
 assert.throws(()=>b.save(items,r.displayRevision,'worker'),/Permission/);
 for(const invalid of [items.slice(1),[{...items[0],item:'unknown'},...items.slice(1)],[{...items[0],description:items[1].description},...items.slice(1)],[{...items[0],description:'=1+1'},...items.slice(1)],[items[1],items[1],...items.slice(2)]])assert.throws(()=>b.save(invalid,r.displayRevision),/Invalid|changed/);
 assert.equal(b.names.has('Stock_Item_Display'),false);b.unchanged();
});
test('frontend and backend connect with stable identifiers and coherent release versions',()=>{
 const html=fs.readFileSync('index.html','utf8'),backend=fs.readFileSync('apps-script/Code.gs','utf8'),sw=fs.readFileSync('sw.js','utf8'),notes=JSON.parse(fs.readFileSync('release-notes.json'));
 assert.match(html,/esc\(it.description\|\|it.item\)/);assert.match(html,/ST.counts\[it.item\]/);assert.match(html,/action:'stockDisplaySave',company:'Flagship Solar',items:items,revision:revision/);assert.match(backend,/"stockDisplaySave":"stock.manage"/);assert.ok(html.includes(notes.version)&&sw.includes(notes.version));
});
if(process.env.STOCK_SNAPSHOT){
 test('read-only production snapshot simulation retains every item key, all counts and categories of the original Sheet',()=>{
 const snapshot=JSON.parse(fs.readFileSync(process.env.STOCK_SNAPSHOT,'utf8')),b=backend(snapshot),r=b.read(),list=r.stock,i=list.findIndex(x=>x.item.toLowerCase()==='roof screws');
 assert.ok(i>=0);assert.equal(list[i].description,'Tek Screws');assert.equal(list[i+1].description,'Roof Screws Wood');assert.equal(list[i+1].category,'Roof Structure');
 assert.equal(list.length,snapshot.length);const items=list.map(x=>({item:x.item,description:x.description}));assert.equal(b.save(items,r.displayRevision).result.saved,snapshot.length);assert.deepEqual(b.read().stock.map(x=>[x.item,x.description]),list.map(x=>[x.item,x.description]));b.unchanged();
 });
}
