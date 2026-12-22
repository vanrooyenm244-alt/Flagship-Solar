const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {normalize}=require('../connector/normalize.cjs'),{TimeTreeClient}=require('../connector/timetree-client.cjs'),{publish}=require('../connector/sync.cjs');
function backend(){
  const source=fs.readFileSync('tests/backend-release.test.cjs','utf8').split("test('actual me/login")[0];
  const host={require,console};vm.createContext(host);vm.runInContext(source,host);const b=host.backend();
  for(const sh of b.sheets.values()){sh.getMaxColumns=()=>26;sh.insertColumnsAfter=()=>{};}
  const ss=b.c.SpreadsheetApp.getActiveSpreadsheet(),insert=ss.insertSheet;
  ss.insertSheet=name=>{const sh=insert(name);sh.getMaxColumns=()=>26;sh.insertColumnsAfter=()=>{};return sh;};
  vm.runInContext(fs.readFileSync('apps-script/TimeTree.gs','utf8'),b.c);
  b.c.PropertiesService.getScriptProperties().setProperty('TIMETREE_CONNECTOR_TOKEN_SHA256',b.c.ttDigest_('fixture-token'));
  b.import=events=>b.post({action:'timeTreeImport',connectorToken:'fixture-token',requestId:'fixture',events});return b;
}
function event(overrides={}){return normalize({uuid:'event-1',calendar_id:63108444,title:'Synthetic booking',start_at:1791370800000,end_at:1791374400000,start_timezone:'Africa/Johannesburg',end_timezone:'Africa/Johannesburg',updated_at:100,label_id:1,attendees:[1],note:'Do not lose\nStock required: cable',...overrides},{id:63108444,name:'Scheduling Calender',alias_code:'test',calendar_labels:[{id:1,name:'Flagship Electric'}],calendar_users:[{id:1,name:'Test Worker'}]});}
test('source times, notes, attendees and unmodelled fields survive normalization',()=>{const e=event({unknown:{nested:['original']}});assert.equal(e.startTime,'13:00');assert.equal(e.date,'2026-10-07');assert.equal(e.technician,'Test Worker');assert.deepEqual(e.raw.unknown,{nested:['original']});assert.match(e.notes,/Stock required/);});
test('opening imported booking shows source details without creating a job card',async()=>{const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('var calOpening_='),code=html.slice(start,html.indexOf("document.getElementById('calNew')",start)),elements={};const c={Promise,TimeTreeCalendar:{details:e=>e.notes},get1:async()=>event(),document:{getElementById:id=>elements[id]||(elements[id]={classList:{remove(){}},textContent:'',href:''})},confirm:assert.fail,jcBlank:assert.fail,alert:assert.fail};vm.createContext(c);vm.runInContext(code,c);await c.calOpen_('event-1');assert.match(elements.calTTText.textContent,/Stock required/);assert.match(elements.calTTSource.href,/timetreeapp.com/);});
test('all-day UTC dates do not shift with local timezone',()=>{const e=event({all_day:true,start_at:Date.parse('2026-10-07T00:00:00Z'),end_at:Date.parse('2026-10-08T00:00:00Z')});assert.equal(e.date,'2026-10-07');assert.equal(e.endDate,'2026-10-08');assert.equal(e.startTime,'');});
test('actual import retries do not duplicate mirror or unchanged revision; changes preserve history',()=>{const b=backend(),e=event();assert.equal(b.import([e]).ok,true);assert.equal(b.import([e]).changed,0);const changed=event({title:'Changed booking',updated_at:101});assert.equal(b.import([changed]).changed,1);assert.equal(b.sheets.get('TimeTreeEvents').rows.length,2);assert.equal(b.sheets.get('TimeTreeHistory').rows.length,3);assert.equal(JSON.parse(b.sheets.get('TimeTreeHistory').rows[1][4]).notes,e.notes);assert.equal(b.get({action:'calendar'}).events[0].customer,'Changed booking');assert.equal(b.get({action:'hiCalendar'}).events.length,0);});
test('invalid token and malformed later record leave all source and app rows untouched',()=>{const b=backend(),e=event();assert.equal(b.post({action:'timeTreeImport',connectorToken:'bad',events:[e]}).ok,false);assert.equal(b.import([e,{...event({uuid:'two'}),date:'bad'}]).ok,false);assert.ok(!b.sheets.has('TimeTreeEvents'));assert.equal(b.sheets.get('Calendar').rows.length,1);assert.equal(b.sheets.get('Stock').rows.length,1);});
test('older source cannot overwrite newer booking; missing records do not delete mirror',()=>{const b=backend();b.import([event({updated_at:200,title:'Latest'})]);assert.equal(b.import([event({updated_at:100,title:'Old'})]).changed,0);b.import([event({uuid:'other'})]);assert.equal(b.get({action:'calendar'}).events.length,2);assert.equal(b.get({action:'calendar'}).events.find(e=>e.id.endsWith(':event-1')).customer,'Latest');});
test('calendar routing, explicit view grants and worker assignment are enforced on actual reads',()=>{const b=backend(),a=event();b.adminSheets.get('Users').rows.find(r=>r[0]==='worker')[1]='Andre';a.targets=['Hi Service'];a.jobType='Andre';b.import([a,event({uuid:'unassigned',attendees:[]})]);assert.equal(b.get({action:'calendar'},'worker').events.length,0);assert.equal(b.get({action:'hiCalendar'},'worker').events.length,1);assert.equal(b.post({action:'saveUserPermissions',company:'Hi Service',target:'worker',permissions:[]}).ok,true);assert.equal(b.get({action:'hiCalendar'},'worker').ok,false);});
test('explicit source archive preserves full record and TimeTree identities cannot be manually overwritten',()=>{const b=backend();b.import([event({deactivated_at:123})]);assert.equal(b.get({action:'calendar'}).events[0].status,'ARCHIVED');assert.equal(b.post({action:'calendarSave',event:event()}).ok,false);assert.ok(b.sheets.get('TimeTreeHistory').rows[1][4].includes('deactivated_at'));});
test('pagination loops and malformed responses fail without publishing a partial calendar',async()=>{const c=new TimeTreeClient({fetchImpl:async()=>({ok:true,json:async()=>({events:[],chunk:true,since:1})}),delayMs:0});await assert.rejects(c.events(1),/stopped advancing/);const bad=new TimeTreeClient({fetchImpl:async()=>({ok:true,json:async()=>({events:[]})})});await assert.rejects(bad.events(1),/Unexpected/);});
test('lost or incomplete publish acknowledgement prevents reporting successful import',async()=>{await assert.rejects(publish([event()],{APPS_SCRIPT_URL:'https://script.google.com/macros/s/test/exec',TIMETREE_CONNECTOR_TOKEN:'fixture'},async()=>({ok:true,json:async()=>({ok:true,acceptedIds:[]})})),/not fully acknowledged/);});
test('repeating bookings respect exceptions, keep time and multi-day bookings appear on each day',()=>{global.rrule=require('../vendor/rrule.min.js');const view=require('../timetree-calendar.js');const e=event({all_day:true,start_at:Date.parse('2026-10-03T00:00:00Z'),end_at:Date.parse('2026-10-03T00:00:00Z'),recurrences:['RRULE:FREQ=WEEKLY;INTERVAL=2','EXDATE:20261017T000000Z']});const j=view.entries([e],'2026-10-01','2026-10-31');assert.deepEqual(j.events.map(e=>e.displayDate),['2026-10-03','2026-10-31']);assert.deepEqual(j.errors,[]);const multi=event({all_day:true,start_at:Date.parse('2026-10-01T00:00:00Z'),end_at:Date.parse('2026-10-03T00:00:00Z')});assert.equal(view.entries([multi],'2026-10-01','2026-10-31').events.length,3);});
function nativeBackend(failSecond=false){const b=backend(),props=b.c.PropertiesService.getScriptProperties();props.setProperty('TIMETREE_EMAIL','fixture@example.invalid');props.setProperty('TIMETREE_PASSWORD','fixture-only');b.c.LockService.getUserLock=()=>({waitLock(){},releaseLock(){}});b.c.LockService.getScriptLock=()=>({tryLock:()=>true,waitLock(){},releaseLock(){}});b.c.Utilities.sleep=()=>{};b.c.Utilities.formatDate=(d,tz,fmt)=>{const p=require('../connector/normalize.cjs').dateParts(d.getTime(),tz);return fmt==='yyyy-MM-dd'?p.date:p.time;};vm.runInContext(fs.readFileSync('apps-script/TimeTreeSync.gs','utf8')+'\n'+fs.readFileSync('apps-script/TimeTreeSession.gs','utf8'),b.c);b.c.ttBackupJson_=()=>{};b.c.ttBackupFolder_=()=>({});b.c.UrlFetchApp={fetch(url,options){let json,code=200;if(url.endsWith('/signin')){assert.equal(options.method,'put');json={};}else if(url.includes('/calendars?'))json={calendars:[{id:63108444,name:'Scheduling Calender',alias_code:'test'},{id:96534365,name:'Service and Repair',alias_code:'test2'}]};else if(url.includes('/63108444/'))json={events:[event().raw],chunk:false,since:1};else if(failSecond){json={};code=503;}else json={events:[event({uuid:'second',calendar_id:96534365}).raw],chunk:false,since:1};return {getResponseCode:()=>code,getContentText:()=>JSON.stringify(json),getAllHeaders:()=>({'Set-Cookie':['session=fixture; Secure; HttpOnly']})};}};return b;}
test('native scheduled sync archives before mirroring and unchanged runs do not duplicate archives or history',()=>{const b=nativeBackend();assert.equal(b.c.timeTreeSyncScheduled().changed,2);assert.equal(b.sheets.get('TimeTreeSourceArchive').rows.length,3);assert.equal(b.sheets.get('TimeTreeHistory').rows.length,3);assert.equal(b.c.timeTreeSyncScheduled().changed,0);assert.equal(b.sheets.get('TimeTreeSourceArchive').rows.length,3);assert.equal(b.sheets.get('TimeTreeHistory').rows.length,3);});
test('native timer refuses partial calendar reads and preserves already mirrored bookings',()=>{const b=nativeBackend(true);b.import([event()]);assert.throws(()=>b.c.timeTreeSyncScheduled(),/HTTP 503/);assert.equal(b.sheets.get('TimeTreeEvents').rows.length,2);assert.ok(!b.sheets.has('TimeTreeSourceArchive'));assert.match(b.c.PropertiesService.getScriptProperties().getProperty('TIMETREE_LAST_RUN_STATUS'),/ERROR/);});
if(process.env.TIMETREE_TEST_SNAPSHOT)test('complete private source snapshot survives actual mirror/history functions and retry',()=>{const {buildEvents}=require('../connector/sync.cjs'),events=buildEvents(JSON.parse(fs.readFileSync(process.env.TIMETREE_TEST_SNAPSHOT,'utf8'))),b=backend(),ss=b.c.SpreadsheetApp.getActiveSpreadsheet(),insert=ss.insertSheet;ss.insertSheet=n=>{const s=insert(n);s.getMaxRows=()=>1000000;return s;};assert.equal(b.c.timeTreeApply_(events,'private-dry-run').changed,events.length);assert.equal(b.c.timeTreeApply_(events,'private-retry').changed,0);assert.equal(b.sheets.get('TimeTreeEvents').rows.length,events.length+1);assert.equal(b.sheets.get('TimeTreeHistory').rows.length,events.length+1);for(const e of events){const r=b.sheets.get('TimeTreeEvents').rows.find(r=>r[0]===e.id);assert.deepEqual(JSON.parse(r[3]).raw,e.raw);}console.log('All '+events.length+' source records preserved in memory; no remote writes.');});
test('tag policy enforces company separation and person labels independently of attendees',()=>{
 const b=backend();b.adminSheets.get('Users').rows.find(r=>r[0]==='worker')[1]='Jacobus';
 const types=['Flagship Electric ','Jacobus','Andre','Allaistair - Kai','Freddie / Andre','Birthday\'s'];
 b.import(types.map((tag,i)=>({...event({uuid:'tag-'+i,attendees:[]}),jobType:tag})));
 assert.deepEqual(Array.from(b.get({action:'calendar'},'worker').events,e=>e.jobType),types.slice(0,2));
 assert.deepEqual(Array.from(b.get({action:'hiCalendar'}).events,e=>e.jobType),types.slice(2,5));
 assert.equal(b.get({action:'hiCalendar'},'worker').events.length,0);
 b.adminSheets.get('Users').rows.find(r=>r[0]==='worker')[1]='Andre';
 assert.deepEqual(Array.from(b.get({action:'hiCalendar'},'worker').events,e=>e.jobType),['Andre','Freddie / Andre']);
 assert.equal(b.sheets.get('TimeTreeEvents').rows.length,7);
});
test('day opens its own occurrences and links directly to the original TimeTree booking',()=>{
 const view=require('../timetree-calendar.js');const a=event({uuid:'a'}),b=event({uuid:'b',start_at:Date.parse('2026-10-08T06:00:00Z'),end_at:Date.parse('2026-10-08T07:00:00Z')});
 const html=view.layout([a,b],new Date(2026,9,7),'day','data-cal-open','2026-10-07').html;
 assert.match(html,/data-cal-open="tt:63108444:a"/);assert.ok(!html.includes('data-cal-open="tt:63108444:b"'));assert.match(html,/href="https:\/\/timetreeapp.com\/calendars\/test\/events\/a"/);
 assert.ok(view.visible({...a,jobType:' Flagship Electric  '},'Flagship Solar',{role:'Worker',name:'Jacobus'}));
 assert.ok(!view.visible({...a,jobType:'Andre'},'Flagship Solar',{role:'Admin'}));
 assert.ok(view.visible({...a,jobType:'Freddie  /  André'},'Hi Service',{role:'Worker',name:'Andre'}));
 assert.ok(view.visible({...a,jobType:'Allaistair - Kai'},'Hi Service',{role:'Worker',name:'Kia'}));
 assert.ok(!view.visible({...a,jobType:'Freddie'},'Hi Service',{role:'Admin'}));
});



test('periodic full reconciliation recovers bookings omitted by a successful empty incremental response',()=>{
 const b=nativeBackend(),props=b.c.PropertiesService.getScriptProperties();
 props.setProperty('TIMETREE_ALLOWED_CALENDAR_IDS','63108444');
 assert.equal(b.c.timeTreeSyncScheduled().fullRefresh,true);
 const fetch=b.c.UrlFetchApp.fetch,urls=[];
 b.c.UrlFetchApp.fetch=(url,options)=>{
  if(!url.includes('/events/sync'))return fetch(url,options);
  urls.push(url);
  const full=url.endsWith('since=0');
  const json={events:full?[event().raw,event({uuid:'missed',title:'Recovered booking',updated_at:200}).raw]:[],chunk:false,since:1};
  return {getResponseCode:()=>200,getContentText:()=>JSON.stringify(json),getAllHeaders:()=>({})};
 };
 assert.equal(b.c.timeTreeSyncScheduled().sourceRecords,0);
 assert.ok(!b.sheets.get('TimeTreeEvents').rows.slice(1).some(r=>JSON.parse(r[3]).customer==='Recovered booking'));
 props.setProperty('TT_LAST_FULL_RECONCILE_AT',String(Date.now()-31*60000));
 const recovered=b.c.timeTreeSyncScheduled();
 assert.equal(recovered.fullRefresh,true);assert.equal(recovered.changed,1);
 assert.ok(b.sheets.get('TimeTreeEvents').rows.slice(1).some(r=>JSON.parse(r[3]).customer==='Recovered booking'));
 assert.ok(urls[0].endsWith('since=1'));assert.ok(urls[1].endsWith('since=0'));
});

test('failed reconciliation does not postpone the next full recovery attempt',()=>{
 const b=nativeBackend(true),props=b.c.PropertiesService.getScriptProperties();
 props.setProperty('TT_LAST_FULL_RECONCILE_AT','1');
 assert.throws(()=>b.c.timeTreeSyncScheduled(),/HTTP 503/);
 assert.equal(props.getProperty('TT_LAST_FULL_RECONCILE_AT'),'1');
});

// TimeTree -> Google integration checks; executed by the existing Calendar CI workflow.
;(function(){
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
function harness(){
 const events=new Map(),calls=[],props=new Map(),c={Date,JSON,Math,Error,String,Number,Map,encodeURIComponent,console,Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(a,s)=>Array.from(crypto.createHash('sha256').update(String(s)).digest()),getUuid:()=> 'lease'},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k)})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},auth_:()=>({role:'Admin'}),permissionAllowed_:()=>true,ttCalendarWindow_:()=>null,jobCardAssigned_:()=>false};
 vm.createContext(c);for(const file of ['TimeTree','GoogleCalendar','TimeTreeGoogle'])vm.runInContext(fs.readFileSync('apps-script/'+file+'.gs','utf8'),c);
 let etag=0;c.workGoogleRequest_=(method,path,body,match)=>{calls.push({method,path,body,match});const id=decodeURIComponent(path.split('/events/')[1]?.split('?')[0]||'');const err=code=>{let e=Error('HTTP '+code);e.googleCode=code;throw e;};
 if(method==='get'&&path.startsWith('/events?'))return {items:[...events.values()]};
 if(method==='get'){if(!events.has(id))err(404);return events.get(id);}
 if(method==='post'){if(events.has(body.id))err(409);const e={...body,etag:'v'+(++etag)};events.set(body.id,e);return e;}
 if(method==='patch'){assert.equal(match,events.get(id).etag);const e={...events.get(id),...body,etag:'v'+(++etag)};events.set(id,e);return e;}
 throw Error('Unknown request '+method+' '+path);};
 c.ttEventRecord_=()=>null;c.ttCalendarWindow_=()=>null;c.workCalendarCompany_=()=> 'Flagship Solar';
 return {c,events,calls,props};
}
const snapshot=new Date().toISOString(),date='2026-12-29',startAt=Date.parse(date+'T08:00:00Z'),base={id:'tt:63108444:qa-event',source:'timetree',sourceCalendarId:'63108444',sourceEventId:'qa-event',targets:['Flagship Solar','Hi Service'],jobType:'Flagship Electric',customer:'Synthetic QA',site:'Internal test',notes:'No visit',technician:'Michael',date,endDate:date,startAt,endAt:startAt+3600000,timeZone:'Africa/Johannesburg',sourceUpdatedAt:123,sourceUrl:'https://timetreeapp.com/calendars/test/events/qa-event',status:'SCHEDULED',recurrences:[]};
test('TimeTree source ID is stable across retries and date changes; existing Google event is updated, never duplicated',()=>{
 const {c,events,calls}=harness(),first=c.ttGooglePublish_(base,snapshot,false);
 assert.equal(first.state,'SYNCED');assert.equal(events.size,1);assert.equal(events.get(first.id).reminders.overrides.length,0);assert.match(events.get(first.id).summary,/Flagship Solar/);
 assert.equal(c.ttGooglePublish_(base,snapshot,true).reason,'Unchanged');
 const updated=c.ttGooglePublish_({...base,sourceUpdatedAt:124,customer:'Edited QA',startAt:startAt+3600000,endAt:startAt+7200000},snapshot,true);
 assert.equal(updated.id,first.id);assert.equal(events.size,1);assert.match(events.get(first.id).summary,/Edited QA/);assert.equal(calls.filter(r=>r.method==='post').length,1);assert.equal(calls.filter(r=>r.method==='patch').length,1);
});
test('dual-company TimeTree booking becomes one Google event; unapproved personal tags are not published',()=>{
 const {c,events,calls}=harness(),e={...base,jobType:'Jacobus',notes:'Gas regulator'};
 assert.equal(c.ttGooglePublish_(e,snapshot,false).state,'SYNCED');assert.equal(events.size,1);assert.match([...events.values()][0].summary,/Flagship Solar \/ Hi Service/);
 assert.equal(c.ttGooglePublish_({...base,id:'tt:63108444:private',jobType:'Personal'},snapshot,false).state,'SKIPPED');assert.equal(events.size,1);
});
test('explicit source cancellation cancels only its managed event; missing source rows never cause deletes',()=>{
 const {c,events}=harness(),first=c.ttGooglePublish_(base,snapshot,false);
 const other={...events.get(first.id),id:'unrelated',extendedProperties:{private:{company:'Flagship Solar'}}};events.set(other.id,other);
 assert.equal(c.ttGooglePublish_({...base,status:'ARCHIVED'},snapshot,true).state,'CANCELLED');assert.equal(events.get(first.id).status,'cancelled');assert.notEqual(events.get(other.id).status,'cancelled');
 assert.equal(c.ttGooglePublish_(base,snapshot,true).state,'REVIEW');assert.equal(events.size,2);
});
test('exact pre-existing Google match is flagged, not duplicated or altered; unrelated deterministic ID collision is untouched',()=>{
 const {c,events,calls}=harness(),resource=c.ttGoogleResource_(base,['Flagship Solar']);resource.extendedProperties={private:{company:'Flagship Solar'}};events.set('existing',{...resource,id:'existing',etag:'old'});
 assert.equal(c.ttGooglePublish_(base,snapshot,false).state,'REVIEW');assert.equal(events.size,1);assert.equal(calls.filter(x=>x.method!=='get').length,0);
 events.set(c.workGoogleId_('TimeTree',base.id),{...resource,etag:'other'});assert.equal(c.ttGooglePublish_(base,snapshot,false).state,'REVIEW');
});
test('stale TimeTree source prevents future/recurring booking exports while allowing approved historical snapshot records',()=>{
 const {c,events,calls}=harness(),old='2026-11-09T00:00:00Z';
 assert.equal(c.ttGooglePublish_(base,old,false).state,'DEFERRED');assert.equal(calls.length,0);
 const e={...base,date:'2026-11-01',endDate:'2026-11-01',startAt:Date.parse('2026-11-01T08:00:00Z'),endAt:Date.parse('2026-11-01T09:00:00Z')};
 assert.equal(c.ttGooglePublish_(e,old,false).state,'SYNCED');
 assert.equal(c.ttGooglePublish_({...e,id:'tt:63108444:series',recurrences:['RRULE:FREQ=DAILY']},old,false).state,'DEFERRED');
});
test('all-day inclusive dates and recurrence exceptions convert correctly; unmatched recurring exception is withheld',()=>{
 const {c}=harness(),allDay={...base,allDay:true,endDate:'2026-12-30',recurrences:['RRULE:FREQ=WEEKLY','EXDATE:20261229T000000Z']};
 const r=c.ttGoogleResource_(allDay,['Flagship Solar']);assert.equal(r.end.date,'2026-12-31');assert.equal(r.recurrence[1],'EXDATE;VALUE=DATE:20261229');
 c.ttEventRecord_=()=>({...base,recurrences:['RRULE:FREQ=WEEKLY']});
 assert.equal(c.ttGooglePublish_({...base,recurringUuid:'series'},snapshot,false).state,'REVIEW');
 c.ttEventRecord_=()=>allDay;assert.equal(c.ttGoogleOverrideSafe_({...base,recurringUuid:'series'}),true);
});
test('managed Google copies are not shown twice in the app and cannot be edited or cancelled through native booking API',()=>{
 const {c,events}=harness(),first=c.ttGooglePublish_(base,snapshot,false);
 assert.equal(c.workGoogleList_({role:'Admin'},'Flagship Solar',{}).length,0);
 assert.equal(c.workGoogleFind_({role:'Admin'},'Flagship Solar','gcal:'+first.id),null);
 assert.throws(()=>c.workGoogleCancel_({googleEventId:first.id,googleEtag:events.get(first.id).etag}),/TimeTree/);
 const native={...base,id:'gcal:'+first.id,company:'Flagship Solar',date,endDate:date,startTime:'10:00',endTime:'11:00',assignedUsernames:['mj'],recurrences:[]};
 assert.throws(()=>c.workGoogleSave_(native,{googleEventId:first.id,googleEtag:events.get(first.id).etag}),/TimeTree/);
});
test('sync admin routes fail closed for non-admin users',()=>{
 const {c}=harness();c.auth_=()=>({role:'Worker'});
 assert.throws(()=>c.ttGoogleAdminAction_({action:'timeTreeGoogleSync'}),/Administrator/);assert.throws(()=>c.ttGoogleAdminStatus_({}),/Administrator/);
});
test('automatic publisher cannot run before an administrator enables it',()=>{
 const {c,calls}=harness();assert.equal(c.ttGoogleSyncBatch_(Date.now()+1000).disabled,true);assert.equal(calls.length,0);
});
test('new script and shared calendar client parse, and both admin actions are routed',()=>{
 new vm.Script(fs.readFileSync('app-calendar-tools.js','utf8'));new vm.Script(fs.readFileSync('apps-script/TimeTreeGoogle.gs','utf8'));const routes=fs.readFileSync('apps-script/AttendanceRoutes.gs','utf8');assert.match(routes,/timeTreeGoogleReadSource/);assert.match(routes,/timeTreeGoogleSync/);assert.match(routes,/timeTreeGoogleStatus/);
});

})();

test('explicit TimeTree job-card action prefills a draft and reuses it when live booking refreshes',async()=>{
 const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('var calOpening_='),code=html.slice(start,html.indexOf('function calShiftMonth_',start));
 const cards=[],opened=[],booking={id:'tt:123:fixture',source:'timetree',customer:'Fixture',site:'Test address',date:'2026-12-17',technician:'MJ Flagship',jobType:'Jacobus'};
 let saves=0,refreshes=0;const c={Promise,calOwner_:()=> 'test',CAL_LIVE_OWNER:'test',CAL_LIVE_EVENTS:[booking],get1:async()=>null,getAll:async()=>cards,hasPermission_:()=>true,confirm:()=>true,jcBlank:()=>({id:'random',types:[],sections:{}}),JC_TYPES:[{id:'custom',name:'Jacobus'}],jcRefreshFromSupabase_:async strict=>{assert.equal(strict,true);refreshes++;},jcSaveLocal_:async card=>{cards.push(card);saves++;return true;},jcOpen_:async id=>opened.push(id),alert:assert.fail};
 vm.createContext(c);vm.runInContext(code,c);await c.calOpen_(booking.id,true);
 assert.equal(cards[0].customer,'Fixture');assert.equal(cards[0].site,'Test address');assert.equal(cards[0].technicians,'Jacobus');assert.equal(cards[0].date,'2026-12-17');assert.equal(cards[0].types[0],'custom');assert.equal(cards[0].calendarEventId,booking.id);
 c.CAL_LIVE_EVENTS=[{...booking}];await c.calOpen_(booking.id,true);assert.equal(saves,1);assert.equal(refreshes,1);assert.equal(opened[0],opened[1]);
 cards.length=0;const central={id:'old-random-card',calendarEventId:booking.id};c.jcRefreshFromSupabase_=async()=>cards.push(central);await c.calOpen_(booking.id,true);assert.equal(opened[2],central.id);assert.equal(saves,1);
 assert.equal(c.calBookingTechnicians_({source:'timetree',jobType:'Flagship Electric',technician:'HIS Logistics, MJ Flagship'}),'');assert.equal(c.calBookingTechnicians_({source:'timetree',tags:[{name:'Jacobus'}],technician:'MJ Flagship'}),'Jacobus');assert.equal(c.calBookingTechnicians_({source:'google',technician:'Test Tech'}),'Test Tech');
});

test('native normalization avoids per-field Google calls and preserves timezone semantics',()=>{
 const b=nativeBackend(),c=b.c,parts=require('../connector/normalize.cjs').dateParts;
 c.Utilities.formatDate=()=>assert.fail('must use local date formatting');
 for(const tz of ['UTC','Africa/Johannesburg','America/New_York','Europe/London','Asia/Kolkata'])for(const ms of [Date.parse('2026-01-01T22:30:00Z'),Date.parse('2026-07-01T03:30:00Z')])assert.deepEqual(JSON.parse(JSON.stringify(c.ttSourceDateParts_(ms,tz))),parts(ms,tz));
});
test('large unchanged TimeTree reconciliation avoids per-record digests; changed record is still archived',()=>{
 const b=backend(),sheet=b.c.ttSheet_;b.c.ttSheet_=(...args)=>{const sh=sheet(...args);sh.getMaxRows=()=>100000;return sh;};const items=Array.from({length:7800},(_,i)=>event({uuid:'batch-'+i}));
 b.c.timeTreeApply_(items,'initial');const digest=b.c.ttDigest_;let hashes=0;b.c.ttDigest_=v=>{hashes++;return digest(v);};
 assert.equal(b.c.timeTreeApply_(items,'retry').changed,0);assert.equal(hashes,0);
 items[150]=event({uuid:'batch-150',title:'Updated',updated_at:101});assert.equal(b.c.timeTreeApply_(items,'changed').changed,1);assert.equal(hashes,1);
});
