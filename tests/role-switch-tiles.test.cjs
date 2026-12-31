const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('var EFFECTIVE_PERMISSIONS=null;'),end=html.indexOf('function refreshSupabasePermissions_',start);
function createTile(go,roles=null,hidden=false){
 const cls=new Set(hidden?['hidden']:[]);
 return {getAttribute(k){return k==='data-go'?go:k==='data-role'?roles:null;},classList:{add:k=>cls.add(k),remove:k=>cls.delete(k),contains:k=>cls.has(k),toggle(k,v){if(v)cls.add(k);else cls.delete(k);}},visible:()=>!cls.has('hidden')};
}
function fixture(){
 const tiles=[createTile('stock'),createTile('time'),createTile('admin','Admin',true),createTile('jobcards','Admin,Technician,Worker')];
 const controls=new Map();
 const c={ME:{role:'Worker',permissions:['job_cards.view']},document:{getElementById:id=>{if(!controls.has(id))controls.set(id,{style:{}});return controls.get(id);},querySelectorAll:()=>tiles}};
 vm.createContext(c);vm.runInContext(html.slice(start,end),c);
 return {c,tiles,controls};
}
test('permission refresh restores previously hidden unrestricted-role Stock and Timesheet tiles',()=>{
 const {c,tiles}=fixture();c.applyModulePermissions_();
 assert.equal(tiles[0].visible(),false);assert.equal(tiles[1].visible(),false);
 c.ME={role:'Admin',permissions:['stock.view','timesheets.view_own','users.manage','job_cards.view']};
 c.applyModulePermissions_();
 assert.equal(tiles[0].visible(),true,'stock remains hidden after gaining permission');
 assert.equal(tiles[1].visible(),true,'timesheet remains hidden after gaining permission');
 assert.equal(tiles[2].visible(),true,'users remains hidden after gaining permission');
});
test('role fallback never exposes Admin-only tiles to Worker without explicit rights',()=>{
 const {c,tiles}=fixture();c.ME={role:'Worker'};c.applyModulePermissions_();
 assert.equal(tiles[2].visible(),false);
 assert.equal(tiles[0].visible(),true);
});
test('permission loss hides previously visible tiles and controls',()=>{
 const {c,tiles,controls}=fixture();c.ME={role:'Admin',permissions:['stock.view','stock.count','timesheets.view_own','users.manage']};c.applyModulePermissions_();
 c.ME={role:'Worker',permissions:['job_cards.view']};c.applyModulePermissions_();
 assert.equal(tiles[0].visible(),false);assert.equal(tiles[1].visible(),false);assert.equal(tiles[2].visible(),false);
 assert.equal(controls.get('stSend').style.display,'none');
});
