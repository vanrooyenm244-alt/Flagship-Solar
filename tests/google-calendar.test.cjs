const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
function setup(){
 const store=new Map(),calls=[];let responsePages=null;
 const c={console,Date,JSON,Math,Error,encodeURIComponent,APP_PERMISSION_CATALOG_:{'Hi Service':[]},APP_PERMISSION_ACTIONS_:{},
  Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(a,s)=>Array.from(crypto.createHash('sha256').update(s).digest()),formatDate:(d,tz,fmt)=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));return fmt==='HH:mm'?p.hour+':'+p.minute:p.year+'-'+p.month+'-'+p.day;}},
  ScriptApp:{getOAuthToken:()=> 'test-token'},ttCalendarWindow_:b=>b.from?{from:b.from,to:b.to}:null,auth_:()=>({username:'mj',name:'Michael',role:'Admin'}),permissionAllowed_:()=>true,log_(){},jobCardAssigned_:(names,name)=>names.split(', ').includes(name)};
 c.UrlFetchApp={fetch:(url,options)=>{
  assert.ok(url.startsWith('https://www.googleapis.com/calendar/v3/calendars/mjflagship%40gmail.com'));calls.push({url,options});
  let code=200,body={},id=decodeURIComponent(url.split('/events/')[1]?.split('?')[0]||''),payload=options.payload?JSON.parse(options.payload):null;
  if(options.method==='get'&&url.includes('/events?'))body=responsePages?responsePages.shift():{items:Array.from(store.values())};
  else if(options.method==='get'){body=store.get(id);if(!body){code=404;body={error:{message:'Missing'}};}}
  else if(options.method==='post'){if(store.has(payload.id)){code=409;}else{body={...payload,etag:'"v1"',updated:'2026-11-09T06:00:00Z'};store.set(payload.id,body);}}
  else if(options.method==='patch'){let old=store.get(id);if(options.headers['If-Match']!==old.etag){code=412;}else{body={...old,...payload,etag:'"v2"'};store.set(id,body);}}
  return {getResponseCode:()=>code,getContentText:()=>JSON.stringify(body||{})};}};
 vm.createContext(c);vm.runInContext(fs.readFileSync('apps-script/GoogleCalendar.gs','utf8'),c);
 return {c,store,calls,pages:p=>responsePages=p};
}
const event={id:'cal-testbooking',company:'Flagship Solar',customer:'Customer',date:'2026-11-09',endDate:'2026-11-09',startTime:'08:00',endTime:'09:00',site:'Test address',notes:'Bring ladder',assignedUsernames:['mj'],technician:'Michael',jobType:'Site Visit',jobNo:'345',recurrences:[]};
test('create writes to named account and round-trips local time, company, assignment and job ID',()=>{const {c,store}=setup();const saved=c.workGoogleSave_(event,{});assert.equal(store.size,1);assert.equal(saved.id,event.id);assert.equal(saved.startTime,'08:00');assert.equal(saved.company,'Flagship Solar');assert.equal(saved.jobNo,'345');assert.equal(saved.assignedUsernames[0],'mj');});
test('lost acknowledgement retry reuses deterministic event ID and never creates a second event',()=>{const {c,store}=setup();c.workGoogleSave_(event,{});c.workGoogleSave_(event,{});assert.equal(store.size,1);assert.notEqual(c.workGoogleId_('Hi Service',event.id),c.workGoogleId_('Flagship Solar',event.id));});
test('changed retry without a current etag cannot silently overwrite a booking',()=>{const {c}=setup();c.workGoogleSave_(event,{});assert.throws(()=>c.workGoogleSave_({...event,notes:'Other note'},{}),/already exists/);});
test('external edits require matching etag and preserve unrelated private properties',()=>{const {c,store}=setup(),saved=c.workGoogleSave_(event,{}),old=store.get(saved.googleEventId);old.extendedProperties.private.external='keep';old.etag='"google-edited"';assert.throws(()=>c.workGoogleSave_({...event,notes:'Changed'},saved),/changed in Google/);const next=c.workGoogleSave_({...event,notes:'Changed'},{googleEventId:saved.googleEventId,googleEtag:old.etag});assert.equal(store.get(saved.googleEventId).extendedProperties.private.external,'keep');assert.equal(next.notes,'Changed');});
test('cross-company guessed IDs cannot overwrite another company event',()=>{const {c}=setup(),saved=c.workGoogleSave_(event,{});assert.throws(()=>c.workGoogleSave_({...event,company:'Hi Service'},saved),/another company/);});
test('all-day end dates use Google exclusive boundary and return inclusive display dates',()=>{const {c,store}=setup(),saved=c.workGoogleSave_({...event,allDay:true,endDate:'2026-11-11'},{});assert.equal(saved.date,'2026-11-09');assert.equal(saved.endDate,'2026-11-11');assert.equal(store.get(saved.googleEventId).end.date,'2026-11-12');assert.equal(saved.startTime,'');});
test('pagination collects every page and filters private or other-company events',()=>{const {c,pages}=setup();const a={...c.workGoogleResource_(event),id:'abc',etag:'v'};pages([{items:[a,{id:'private',summary:'Dentist',start:{date:'2026-11-09'},end:{date:'2026-11-10'}}],nextPageToken:'page2'},{items:[{...a,id:'def',extendedProperties:{private:{company:'Hi Service'}}}]}]);const all=c.workGoogleList_({role:'Admin'},'Flagship Solar',{from:'2026-11-01',to:'2026-11-30'});assert.equal(all.length,1);});
test('workers cannot see another technician booking from Google',()=>{const {c}=setup();c.workGoogleSave_(event,{});assert.equal(c.workGoogleList_({role:'Worker',username:'other',name:'Other'},'Flagship Solar',{}).length,0);});
test('cancel requires current etag, company permission and changes central event status',()=>{const {c,store}=setup(),saved=c.workGoogleSave_(event,{});c.workCalendarCompany_=()=> 'Hi Service';assert.throws(()=>c.workGoogleCancel_(saved),/another company/);c.workCalendarCompany_=()=> 'Flagship Solar';c.workGoogleCancel_(saved);assert.equal(store.get(saved.googleEventId).status,'cancelled');});
test('renderer displays Google multi-day and recurring events with exclusive all-day boundary',()=>{const {c}=setup(),saved=c.workGoogleSave_({...event,allDay:true,endDate:'2026-11-11'},{});vm.runInContext(fs.readFileSync('timetree-calendar.js','utf8'),c);let entries=c.TimeTreeCalendar.entries([saved],'2026-11-09','2026-11-12');assert.deepEqual(Array.from(entries.events,e=>e.displayDate),['2026-11-09','2026-11-10','2026-11-11']);assert.equal(c.TimeTreeCalendar.visible(saved,'Hi Service',{role:'Admin'}),false);});
test('Google cancellation never resurrects stale mirrored bookings on a successful central read',()=>{const {c}=setup();vm.runInContext(fs.readFileSync('apps-script/WorkCalendar.gs','utf8'),c);c.calendarList_=()=>({ok:true,events:[]});c.workCalendarList_=()=>[{id:event.id,googleEventId:'deleted',company:event.company}];c.workGoogleList_=()=>[];c.PropertiesService={getScriptProperties:()=>({getProperty:()=>null})};c.jobCompletionOverlay_=x=>x;assert.equal(c.workCalendarRead_({action:'calendar'}).events.length,0);});

test('a recurring occurrence with Google native timestamp ID can be found, edited and cancelled without editing its series',()=>{
 const {c,store}=setup(),id='abc123_20261220T060000Z';
 const original={...c.workGoogleResource_({...event,recurrences:['RRULE:FREQ=WEEKLY']}),id,recurringEventId:'abc123',etag:'v1'};
 delete original.recurrence;store.set(id,original);
 const read=c.workGoogleFind_({role:'Admin'},event.company,'gcal:'+id);
 assert.equal(read.id,'gcal:'+id);assert.equal(read.seriesAppId,event.id);
 const changed=c.workGoogleSave_({...event,id:read.id,notes:'One occurrence'},{googleEventId:id,googleEtag:read.googleEtag});
 assert.equal(changed.notes,'One occurrence');assert.equal(changed.seriesAppId,event.id);assert.equal(store.get(id).recurrence,undefined);
 c.workCalendarCompany_=()=>event.company;c.workGoogleCancel_(changed);
 assert.equal(store.get(id).status,'cancelled');
});

test('Flagship booking save waits for a server acknowledgement before publishing to the local calendar',()=>{
 const html=fs.readFileSync('index.html','utf8'),listener=html.split("getElementById('calSave').addEventListener")[1].split('/* ============ screens')[0];
 assert.ok(listener.indexOf("calendarSaveRequest_(e")<listener.indexOf("put('calendar',e)"));
 assert.match(listener,/Booking not confirmed/);assert.match(listener,/showCalendar\(true\)/);assert.match(listener,/CAL_SEARCH_AT=0/);
 assert.doesNotMatch(listener,/Job saved on this phone/);
});

test('cancellation cleans up the canonical local booking identity, not an untrusted request ID',()=>{
 const {c}=setup(),saved=c.workGoogleSave_(event,{}),cleaned=[];
 c.workCalendarCompany_=()=>event.company;c.workCalendarCancelLocal_=e=>cleaned.push(e);
 assert.equal(c.workGoogleCancel_({...saved,eventId:'forged'}).ok,true);
 assert.equal(cleaned[0].id,event.id);assert.equal(cleaned[0].company,event.company);
});

test('booking edit loads technicians once and selects existing assigned usernames when the response arrives',()=>{
 const html=fs.readFileSync('index.html','utf8');
 const edit=html.split("edit:function(e){document.getElementById('calNew').click();")[1].split('},openCard:')[0];
 assert.match(edit,/CAL_EDIT=e/);assert.doesNotMatch(edit,/loadCalendarTechnicians_\(\)/);
 const loader=html.split('window.loadCalendarTechnicians_=function(){')[1].split('function updatePermissionStatus_')[0];
 assert.match(loader,/CAL_EDIT&&CAL_EDIT.assignedUsernames/);assert.match(loader,/request!==calTechLoad_/);assert.match(loader,/input.checked=assigned.some/);
});
test('a lock timeout retries exactly the same request once but other errors never retry',async()=>{
 const html=fs.readFileSync('index.html','utf8'),source=html.slice(html.indexOf('function calendarSaveRequest_('),html.indexOf("document.getElementById('calNew').addEventListener"));
 const messages=[],calls=[],event={id:'calendar-qa-123'};
 const c={calOwner_:()=> 'qa-session',api:async payload=>{calls.push(JSON.stringify(payload));if(calls.length===1)throw Error('Lock timeout: another process was holding the lock for too long.');return {ok:true};}};
 vm.createContext(c);vm.runInContext(source,c);assert.equal((await c.calendarSaveRequest_(event,m=>messages.push(m))).ok,true);
 assert.equal(calls.length,2);assert.equal(calls[0],calls[1]);assert.equal(messages.length,1);
 calls.length=0;c.api=async payload=>{calls.push(payload);throw Error('This booking changed in Google Calendar. Refresh before editing.');};
 await assert.rejects(c.calendarSaveRequest_(event,()=>{}),/changed in Google/);assert.equal(calls.length,1);
});
