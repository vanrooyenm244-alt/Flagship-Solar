const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(explicit){
 const code=fs.readFileSync('apps-script/Code.gs','utf8');
 const c={out_:x=>x};vm.createContext(c);
 vm.runInContext(code.slice(code.indexOf('var APP_PERMISSION_CATALOG_='),code.indexOf('/** Every request goes through here.')),c);
 c.auth_=()=>({username:'fixture-admin',name:'Fixture Admin',role:'Admin'});
 c.permissionRecord_=()=>explicit?{permissions:['calendar.view','users.manage']}:null;
 c.attendanceLegacyGet_=e=>c.permissionGet_(e.parameter,e.parameter);
 vm.runInContext(fs.readFileSync('apps-script/WorkCalendar.gs','utf8'),c);
 vm.runInContext(fs.readFileSync('apps-script/AttendanceRoutes.gs','utf8'),c);
 return c;
}
function post(c,b){return c.doPost({postData:{contents:JSON.stringify(b)}});}
test('first POST userAccess initializes Hi Service scheduling before returning role defaults',()=>{
 const c=fixture(false),r=post(c,{action:'userAccess',company:'Hi Service'});
 assert.equal(r.ok,true);assert.ok(r.permissions.includes('calendar.edit'));assert.ok(r.catalog.some(p=>p.key==='calendar.edit'));assert.equal(r.catalog.filter(p=>p.key==='calendar.edit').length,1);
});
test('POST userAccess preserves explicit restrictions instead of silently elevating a user',()=>{
 const c=fixture(true),r=post(c,{action:'userAccess',company:'Hi Service'});
 assert.equal(r.ok,true);assert.ok(!r.permissions.includes('calendar.edit'));assert.ok(r.catalog.some(p=>p.key==='calendar.edit'));
});
