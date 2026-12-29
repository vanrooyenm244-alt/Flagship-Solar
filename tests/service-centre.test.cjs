const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
const src=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/ServiceCentre.gs'),'utf8');
function env(){
 const data=new Map(),ctx=vm.createContext({Date,JSON,Math,Number,String,Array,Object,Error,isNaN,Utilities:{DigestAlgorithm:{SHA_256:'SHA'},Charset:{UTF_8:'UTF8'},computeDigest:(_,s)=>[...crypto.createHash('sha256').update(s).digest()],formatDate:()=> '2026-12-29',getUuid:()=>crypto.randomUUID()},auth_:b=>({role:b.user==='admin'?'Admin':'Worker',username:b.user}),permissionAllowed_:u=>u.role==='Admin',LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},ScriptApp:{getService:()=>({getUrl:()=> 'https://example.invalid/exec'})},escXeroHtml_:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),HtmlService:{createHtmlOutput:x=>x}});
 vm.runInContext(src,ctx);ctx.scBook_=()=>({});ctx.scRows_=(b,t,c)=>[...data.values()].filter(x=>x.tab===t&&x.company===c).map(x=>JSON.parse(JSON.stringify(x)));ctx.scPut_=(b,t,c,id,d)=>data.set([t,c,id].join('|'),{tab:t,company:c,id,data:JSON.parse(JSON.stringify(d))});
 const names=[{company:'Flagship Solar',number:'1',customer:'Demo Client',site:'Site A',state:'completed',description:'Solar'},{company:'Flagship Solar',number:'2',customer:'Demo Client',site:'Site A',state:'active',description:'Open quote'},{company:'Hi Service',number:'3',customer:'Demo Client',site:'Site A',state:'completed',description:'Gas'},{company:'Flagship Solar',number:'4',customer:'Missing address',site:'',state:'active'}];
 const cards=[{id:'card1',number:'JC1',customer:'Demo Client',site:'Site A',date:'2025-01-31',status:'SUBMITTED',types:'fullsolar',data:{sections:{fullsolar:{inverter:'Solar inverter',inverterSerial:'SN1',battery:'Battery',batterySerials:'B1\nB2'}}}},{id:'draft',number:'DRAFT',customer:'Demo Client',site:'Site A',date:'2025-01-31',status:'DRAFT',data:{sections:{gas:{appliance:'Draft item'}}}}];
 ctx.scDirectory_=c=>ctx.scBuildDirectory_(c,names,c==='Flagship Solar'?cards:[]);return {ctx,data};
}
const body=(company='Flagship Solar')=>({user:'admin',company});
test('directory links exact site and company; active quote not completed service; draft equipment excluded',()=>{
 let {ctx}=env(),f=ctx.scDashboard_(body()),h=ctx.scDashboard_(body('Hi Service'));
 assert.equal(f.profiles.length,1);assert.equal(f.unlinked,1);assert.equal(f.profiles[0].history.length,4);assert.equal(f.profiles[0].candidates.length,3);assert.equal(h.profiles.length,1);assert.notEqual(f.profiles[0].id,h.profiles[0].id);assert.equal(f.profiles[0].assets.length,0);assert.throws(()=>ctx.scDashboard_({user:'worker',company:'Flagship Solar'}));
});
test('confirmed installation + calendar-month interval; last service moves next date and no invented interval',()=>{
 let {ctx}=env(),b=body(),p=ctx.scDashboard_(b).profiles[0],a={id:p.candidates[0].id,model:'Inverter',serial:'SN1',installedOn:'2025-01-31',intervalMonths:12};
 assert.throws(()=>ctx.scAssetSave_({...b,customerId:p.id,asset:{...a,intervalMonths:121}}));assert.throws(()=>ctx.scAssetSave_({...b,customerId:p.id,asset:{...a,installedOn:'2027-01-01'}}));
 let first=ctx.scAssetSave_({...b,customerId:p.id,asset:a}).asset;assert.equal(first.firstService,'2026-01-31');assert.equal(first.reminder,'Overdue');
 let next=ctx.scAssetSave_({...b,customerId:p.id,asset:{...a,lastService:'2026-01-31'}}).asset;assert.equal(next.firstService,'2026-01-31');assert.equal(next.nextService,'2027-01-31');assert.equal(next.reminder,'60 days');
 assert.equal(ctx.scAddMonths_('2024-01-31',1),'2024-02-29');
});
test('reminders are scoped, idempotent and handled once per due/threshold',()=>{
 let {ctx,data}=env(),b=body(),p=ctx.scDashboard_(b).profiles[0];ctx.scAssetSave_({...b,customerId:p.id,asset:{model:'Pump',installedOn:'2025-01-29',intervalMonths:24}});
 const d=ctx.scDashboard_(b),r=d.reminders[0];assert.equal(r.stage,'60 days');ctx.scDashboard_(b);assert.equal([...data.values()].filter(x=>x.tab==='Reminders').length,1);
 assert.equal(ctx.scDashboard_(body('Hi Service')).reminders.length,0);ctx.scReminderHandled_({...b,reminderId:r.id});assert.equal(ctx.scDashboard_(b).reminders[0].status,'handled');
});
test('customer link and service booking end-to-end in synthetic register: invalid and foreign links blocked, duplicate request prevented, revoke closes access',()=>{
 let {ctx,data}=env(),b=body(),p=ctx.scDashboard_(b).profiles[0],h=ctx.scDashboard_(body('Hi Service')).profiles[0];
 let a=ctx.scAssetSave_({...b,customerId:p.id,asset:{model:'Inverter',installedOn:'2025-01-31',intervalMonths:12}}).asset;
 let foreign=ctx.scAssetSave_({...body('Hi Service'),customerId:h.id,asset:{model:'Gas appliance',installedOn:'2025-01-31',intervalMonths:12}}).asset;
 let link=ctx.scLink_({...b,customerId:p.id}),token=new URL(link.url).searchParams.get('token');assert.equal(ctx.scPublicDashboard_(token).assets.length,1);assert.match(ctx.scHtml_(token,''),/Book my service/);assert.throws(()=>ctx.scRequest_(token,foreign.id,'2027-01-10'));assert.throws(()=>ctx.scRequest_(token,a.id,'2026-12-01'));assert.throws(()=>ctx.scPublicDashboard_('a'.repeat(64)));
 let r=ctx.scRequest_(token,a.id,'2027-01-10'),again=ctx.scRequest_(token,a.id,'2027-01-11');assert.equal(r.reference,again.reference);assert.equal(again.duplicate,true);
 assert.equal(ctx.scDashboard_(b).profiles[0].requests.length,1);assert.equal(ctx.scDashboard_(body('Hi Service')).profiles[0].requests.length,0);
 assert.throws(()=>ctx.scRequestClose_({...body('Hi Service'),requestId:r.reference,note:'fake'}));ctx.scRequestClose_({...b,requestId:r.reference,note:'Calendar booking confirmed separately'});assert.equal(ctx.scDashboard_(b).profiles[0].requests[0].status,'reviewed');
 ctx.scRevoke_({...b,customerId:p.id});assert.throws(()=>ctx.scPublicDashboard_(token));assert.ok([...data.values()].filter(x=>x.tab==='Tokens').every(x=>!JSON.stringify(x).includes(token)));
});
test('router supports authenticated service operations and form POST; never GET mutation',()=>{
 const s=fs.readFileSync(require('node:path').join(__dirname,'../apps-script/AttendanceRoutes.gs'),'utf8');assert.match(s,/body.action==='serviceCentreDashboard'/);assert.match(s,/form.action==='serviceBook'/);assert.match(s,/p.action==='servicePortal'/);assert.doesNotMatch(s,/p.action==='serviceCentreAssetSave'/);
});
test('office scheduling confirms company calendar only after explicit selection; failed calendar leaves request open',()=>{
 const {ctx}=env(),b=body(),p=ctx.scDashboard_(b).profiles[0],asset=ctx.scAssetSave_({...b,customerId:p.id,asset:{model:'Pump',installedOn:'2025-01-31',intervalMonths:12}}).asset;
 const token=new URL(ctx.scLink_({...b,customerId:p.id}).url).searchParams.get('token'),request=ctx.scRequest_(token,asset.id,'2027-01-10');
 let schedule={...b,requestId:request.reference,date:'2027-01-10',startTime:'09:00',endTime:'10:00',assignedUsernames:['tech']};ctx.workCalendarSave_=()=>{throw Error('calendar offline');};assert.throws(()=>ctx.scSchedule_(schedule));assert.equal(ctx.scDashboard_(b).profiles[0].requests[0].status,'requested');
 ctx.workCalendarSave_=x=>{assert.equal(x.company,'Flagship Solar');assert.equal(x.event.id,'service-'+request.reference);assert.equal(x.event.customer,'Demo Client');return {ok:true,id:x.event.id};};assert.equal(ctx.scSchedule_(schedule).ok,true);assert.equal(ctx.scDashboard_(b).profiles[0].requests[0].status,'scheduled');assert.throws(()=>ctx.scSchedule_(schedule));
});

test('unknown plan is saved without false due date; QA company scope cannot change real client or calendar',()=>{
 let {ctx}=env(),b=body(),p=ctx.scDashboard_(b).profiles[0];let a=ctx.scAssetSave_({...b,customerId:p.id,asset:{model:'Known appliance'}}).asset;assert.equal(a.nextService,null);assert.equal(a.reminder,null);assert.equal(ctx.scAdmin_({...b,testMode:true}).company,'QA Flagship Solar');
});
