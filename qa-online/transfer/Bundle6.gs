/** Native Google timer: no separate hosting or credentials in the phone apps.
 * Script properties: TIMETREE_EMAIL, TIMETREE_PASSWORD, optional TIMETREE_ROUTES_JSON.
 * Enable only after reviewing calendar routing. Existing triggers are never removed.
 */
function ttFetch_(path,cookie,payload){
  var options={method:payload?'put':'get',contentType:'application/json',headers:{'X-Timetreea':'web/2.1.0/en'},muteHttpExceptions:true,followRedirects:false};
  if(cookie)options.headers.Cookie=cookie;if(payload)options.payload=JSON.stringify(payload);
  var r=qaDisabled_.fetch('https://timetreeapp.com/api/v1'+path,options);
  if(r.getResponseCode()!==200){var text=r.getContentText().toLowerCase(),reason=/too many|try again later|rate.limit|temporarily.block/.test(text)?'rate-limited':/captcha|challenge|cloudflare/.test(text)?'browser-verification':/password|credential|invalid.email|invalid.login/.test(text)?'credentials-rejected':/verif|confirm.*email/.test(text)?'verification-required':'request-rejected';var detail=ttSafeProviderError_(r);var error=Error('TimeTree HTTP '+r.getResponseCode()+' at '+path.split('?')[0]+' ('+reason+')'+(detail?': '+detail:'')+'; previous bookings retained');error.httpStatus=r.getResponseCode();throw error;}
  return {json:JSON.parse(r.getContentText()),headers:r.getAllHeaders()};
}
function ttCookie_(headers){var values=[];Object.keys(headers).forEach(function(k){if(k.toLowerCase()==='set-cookie')values=values.concat(headers[k]);});return values.map(function(c){return String(c).split(';')[0];}).join('; ');}
function ttSourcePages_(calendarId,cookie,deadline,fullRefresh){var pages=[],cursor=fullRefresh?'0':PropertiesService.getScriptProperties().getProperty('TT_SOURCE_CURSOR_'+calendarId)||'0',seen={};for(var n=0;n<1000;n++){
  if(Date.now()>deadline)throw Error('TimeTree read exceeded safe run time; no bookings imported');
  var j=ttSessionFetch_('/calendar/'+calendarId+'/events/sync'+(cursor===null?'':'?since='+encodeURIComponent(cursor))).json;
  if(!Array.isArray(j.events)||typeof j.chunk!=='boolean')throw Error('Unexpected TimeTree source response');pages.push(j);
  if(!j.chunk)return pages;if(j.since===undefined||seen[String(j.since)])throw Error('TimeTree cursor did not advance');seen[String(j.since)]=true;cursor=j.since;Utilities.sleep(350);
}throw Error('TimeTree pagination limit reached');}
// TimeTree contains thousands of modern SA bookings. Avoid a remote Utilities
// call for each date/time field. Other zones retain full DST-aware formatting.
var TT_DATE_FORMATTERS_={};
function ttSourceDateParts_(ms,tz){
  var d=new Date(ms),iso;
  if(tz==='UTC'||tz==='Etc/UTC'||tz==='Africa/Johannesburg'&&ms>=0){
    iso=new Date(ms+(tz==='Africa/Johannesburg'?7200000:0)).toISOString();
    return {date:iso.slice(0,10),time:iso.slice(11,16)};
  }
  if(typeof Intl!=='undefined'&&Intl.DateTimeFormat){
    try{
      var fmt=TT_DATE_FORMATTERS_[tz]||(TT_DATE_FORMATTERS_[tz]=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})),parts={};
      fmt.formatToParts(d).forEach(function(p){parts[p.type]=p.value;});
      return {date:parts.year+'-'+parts.month+'-'+parts.day,time:parts.hour+':'+parts.minute};
    }catch(ignore){}
  }
  return {date:Utilities.formatDate(d,tz,'yyyy-MM-dd'),time:Utilities.formatDate(d,tz,'HH:mm')};
}
function ttNormalizeSource_(raw,m,targets){
  if(!raw.uuid||typeof raw.start_at!=='number'||typeof raw.end_at!=='number')throw Error('TimeTree booking missing identity or dates');
  var tz=raw.all_day?'UTC':raw.start_timezone||'Africa/Johannesburg',etz=raw.all_day?'UTC':raw.end_timezone||tz,start=ttSourceDateParts_(raw.start_at,tz),end=ttSourceDateParts_(raw.end_at,etz);
  var names=(raw.attendees||[]).map(function(id){var u=(m.calendar_users||[]).filter(function(u){return String(u.id)===String(id);})[0];return u?u.name:'TimeTree member '+id;}),label=(m.calendar_labels||[]).filter(function(x){return String(x.id)===String(raw.label_id);})[0];
  return {id:'tt:'+m.id+':'+raw.uuid,source:'timetree',sourceCalendarId:String(m.id),sourceEventId:String(raw.uuid),calendarName:m.name,targets:targets,customer:raw.title||'(Untitled booking)',site:raw.location||'',date:start.date,endDate:end.date,startTime:raw.all_day?'':start.time,endTime:raw.all_day?'':end.time,startAt:raw.start_at,endAt:raw.end_at,allDay:!!raw.all_day,timeZone:raw.start_timezone||'Africa/Johannesburg',technician:names.join(', '),jobType:label?label.name||'':'',notes:raw.note||'',status:raw.deactivated_at?'ARCHIVED':'SCHEDULED',recurrences:raw.recurrences||[],recurringUuid:raw.recurring_uuid||'',sourceUrl:'https://timetreeapp.com/calendars/'+m.alias_code+'/events/'+raw.uuid,sourceUpdatedAt:Number(raw.updated_at)||0,raw:raw};
}
function timeTreeSyncScheduled(){
  var lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {ok:false,busy:true};
  var props=PropertiesService.getScriptProperties(),deadline=Date.now()+240000,run=Utilities.getUuid();
  // TimeTree can return an unchanged cursor and zero deltas while newer events exist.
  // Reconcile the full source every 30 minutes; advance the checkpoint only after import succeeds.
  var lastFull=Number(props.getProperty('TT_LAST_FULL_RECONCILE_AT')||0),fullRefresh=!lastFull||Date.now()-lastFull>=30*60000;
  try{
    var email=props.getProperty('TIMETREE_EMAIL'),password=props.getProperty('TIMETREE_PASSWORD');if(!email||!password)throw Error('Configure TimeTree credentials in Script Properties');
    var cookie=ttSessionCookie_();
    var calendars=ttSessionFetch_('/calendars?since=0').json.calendars;if(!Array.isArray(calendars))throw Error('Unexpected calendar response');
    var allowed=(props.getProperty('TIMETREE_ALLOWED_CALENDAR_IDS')||'63108444,96534365').split(',').map(function(x){return x.trim();}),routes=JSON.parse(props.getProperty('TIMETREE_ROUTES_JSON')||'{}'),events=[],archiveRows=[],digests={},cursors={};
    allowed.forEach(function(id){var m=calendars.filter(function(x){return String(x.id)===id;})[0];if(!m)throw Error('Approved calendar unavailable: '+id);var pages=ttSourcePages_(id,cookie,deadline,fullRefresh),source=JSON.stringify({metadata:m,pages:pages});
      var digest=ttDigest_(source);digests[id]=digest;
      if(props.getProperty('TIMETREE_SOURCE_DIGEST_'+id)!==digest)ttBackupJson_(ttBackupFolder_('Source pages'),'calendar-'+id,{metadata:m,pages:pages});
      var finalPage=pages[pages.length-1];if(finalPage&&finalPage.since!=null)cursors[id]=String(finalPage.since);
      if(props.getProperty('TIMETREE_SOURCE_DIGEST_'+id)!==digest)for(var offset=0,part=0;offset<source.length;offset+=40000,part++)archiveRows.push([new Date(),run,id,part,"'"+source.slice(offset,offset+40000),digest]);
      var byId={};pages.forEach(function(p){p.events.forEach(function(raw){var old=byId[raw.uuid];if(!old||Number(raw.updated_at)>=Number(old.updated_at))byId[raw.uuid]=raw;});});
      Object.keys(byId).forEach(function(k){events.push(ttNormalizeSource_(byId[k],m,routes[m.name]||['Flagship Solar','Hi Service']));});
    });
    if(Date.now()>deadline)throw Error('Read exceeded safe run time; no import performed');
    // Store every source page before changing the mirror. Never overwrite past archives.
    ttAppendRows_(ttSheet_('TimeTreeSourceArchive',['Captured at','Run ID','Calendar ID','Part','Source JSON chunk','Full source digest'],ttMirrorBook_()),archiveRows);
    Object.keys(digests).forEach(function(id){props.setProperty('TIMETREE_SOURCE_DIGEST_'+id,digests[id]);});
    var result=timeTreeApply_(events,run);Object.keys(cursors).forEach(function(id){props.setProperty('TT_SOURCE_CURSOR_'+id,cursors[id]);});Object.keys(digests).forEach(function(id){props.setProperty('TT_SOURCE_LAST_READ_'+id,new Date().toISOString());});if(fullRefresh)props.setProperty('TT_LAST_FULL_RECONCILE_AT',String(Date.now()));result.fullRefresh=fullRefresh;result.sourceRecords=events.length;props.setProperty('TIMETREE_LAST_RUN_STATUS','OK: '+events.length+' records; '+result.changed+' changed; '+(fullRefresh?'full reconciliation':'incremental'));return result;
  }catch(e){props.setProperty('TIMETREE_LAST_RUN_STATUS','ERROR: '+String(e.message||e));throw e;}
  finally{lock.releaseLock();}
}
function installTimeTreeSync(){
  var existing=qaScript_.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='timeTreeSyncScheduled';});
  if(!existing.length)qaScript_.newTrigger('timeTreeSyncScheduled').timeBased().everyMinutes(15).create();
  return 'TimeTree sync trigger ready (every 15 minutes). Run timeTreeSyncScheduled once and inspect the result.';
}


/** Safe connection diagnostics: never log credentials, cookies, or response bodies. */
function timeTreeConnectionCheck(){
  var p=PropertiesService.getScriptProperties(), session=null;
  try{session=JSON.parse(p.getProperty('TIMETREE_SESSION_JSON')||'null');}catch(ignore){}
  var until=Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER')||0);
  var report={emailConfigured:!!p.getProperty('TIMETREE_EMAIL'),passwordConfigured:!!p.getProperty('TIMETREE_PASSWORD'),cachedSession:!!(session&&session.cookie),retryAfter:until?new Date(until).toISOString():null,paused:until>Date.now()};
  console.log(JSON.stringify(report));
  if(report.paused&&!report.cachedSession){console.log('Waiting for existing sign-in cooldown. No login attempted.');return report;}
  try{var result=ttSessionFetch_('/calendars?since=0').json;report.connected=Array.isArray(result.calendars);report.calendarCount=report.connected?result.calendars.length:0;console.log(JSON.stringify({connected:report.connected,calendarCount:report.calendarCount}));}
  catch(error){console.log('Connection check: '+String(error.message||error));throw error;}
  return report;
}


/** Return only bounded provider error fields; redact configured credentials and tokens. */
function ttSafeProviderError_(response){
  var j;try{j=JSON.parse(response.getContentText());}catch(ignore){return '';}
  var values=[],p=PropertiesService.getScriptProperties();
  function add(v){if(typeof v==='string'||typeof v==='number')values.push(String(v));}
  add(j.code);add(j.error_code);add(j.message);add(j.error_description);
  if(typeof j.error==='string')add(j.error);
  else if(j.error&&typeof j.error==='object'){add(j.error.code);add(j.error.message);}
  if(Array.isArray(j.errors))j.errors.slice(0,3).forEach(function(e){if(typeof e==='object'&&e){add(e.code);add(e.message);}else add(e);});
  var result=values.join(' | ');
  ['TIMETREE_EMAIL','TIMETREE_PASSWORD'].forEach(function(k){var secret=p.getProperty(k);if(secret)result=result.split(secret).join('[redacted]');});
  result=result.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig,'[email]').replace(/[A-Za-z0-9_-]{32,}/g,'[token]').replace(/[\r\n]+/g,' ').slice(0,500);
  return result;
}
function timeTreeRetryConnectionOnce(){
  var p=PropertiesService.getScriptProperties();
  p.setProperty('TIMETREE_AUTH_RETRY_AFTER','0');
  return timeTreeConnectionCheck();
}

function timeTreeCredentialShapeCheck(){
  var p=PropertiesService.getScriptProperties(),email=String(p.getProperty('TIMETREE_EMAIL')||''),password=String(p.getProperty('TIMETREE_PASSWORD')||'');
  console.log(JSON.stringify({matchesOpenAccount:email.trim().toLowerCase()==='info@hiservice.co.za',emailHasOuterWhitespace:email!==email.trim(),passwordAtLeastEightCharacters:password.length>=8,passwordHasOuterWhitespace:password!==password.trim()}));
}


/* Attendance review: originals remain in an append-only audit sheet. */
function tsAuditSheet_(){
 var ss=timesheetSpreadsheet_(),sh=ss.getSheetByName('Timesheet Audit');
 if(!sh){sh=ss.insertSheet('Timesheet Audit');sh.appendRow(['Timestamp','User','Action','Worker','Date','Before JSON','After JSON','Reason','Company']);}
 return sh;
}
function tsAudit_(u,action,worker,date,reason,before,after){
 var company=TIMESHEET_CONTEXT_?TIMESHEET_CONTEXT_.company:'Flagship Solar';
 tsAuditSheet_().appendRow([new Date(),u.username,action,worker,date,JSON.stringify(before||null),JSON.stringify(after||null),reason,company]);
}
function tsRecords_(body){
 var u=auth_(body),admin=u.role==='Admin',who=canonicalWorkerForUser_(u),ss=timesheetSpreadsheet_(),out=[];
 if(!permissionAllowed_(u,permissionCompany_(body),'timesheets.view_own'))throw Error('Timesheet access required');
 var sh=ss.getSheetByName('Timesheets'),ap=ss.getSheetByName('Timesheet Approvals'),approvals=ap&&ap.getLastRow()>1?ap.getRange(2,1,ap.getLastRow()-1,10).getValues():[];
 function allowed(w){return admin||String(w).trim().toLowerCase()===String(who).trim().toLowerCase();}
 if(sh&&sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,14).getValues().forEach(function(r){
  if(!r[0]||!r[3]||!allowed(r[3]))return;
  var ds=dateStr_(r[0]),match=null;
  approvals.forEach(function(a){if(a[6]==='Approved'&&String(a[1])===String(r[3])&&dateStr_(a[2])===ds)match=a;});
  out.push({id:'',worker:String(r[3]),date:ds,timeIn:timeTxt_(r[5]).replace(/^'/,''),timeOut:timeTxt_(r[6]).replace(/^'/,''),lunch:Number(r[7]),job:String(r[4]||''),note:String(r[11]||''),normal:Number(r[8]),overtime:Number(r[9]),publicHoliday:String(r[2]).toLowerCase().indexOf('holiday')>=0,status:'Approved',submittedBy:match?String(match[4]):'Legacy record — not recorded',submittedAt:match?String(match[5]):'',approvedBy:match?String(match[7]):String(r[12]||''),approvedAt:match?String(match[8]):String(r[13]||'')});
 });
 approvals.forEach(function(r){if(!allowed(r[1])||['Pending','Rejected','Cancelled'].indexOf(String(r[6]))<0)return;var item=tsApprovalRecord_(r);if(item)out.push(item);});
 out.sort(function(a,b){return a.worker.localeCompare(b.worker)||a.date.localeCompare(b.date)||a.status.localeCompare(b.status);});
 out.forEach(tsRecordVersion_);
 return {ok:true,admin:admin,entries:out};
}

// Reconstruct exactly the same optimistic-concurrency record directly from one approval row.
function tsApprovalRecord_(r){var p;try{p=JSON.parse(String(r[3]));}catch(e){return null;}var c=calc_(p.date,p.timeIn,p.timeOut,p.lunch)||{};return {id:String(r[0]),worker:String(r[1]),date:dateStr_(r[2]),timeIn:p.timeIn,timeOut:p.timeOut,lunch:p.lunch,job:p.job||'',note:p.note||'',normal:c.normal||0,overtime:c.overtime||0,publicHoliday:String(c.dayType||'').toLowerCase().indexOf('holiday')>=0,status:String(r[6]),submittedBy:String(r[4]),submittedAt:String(r[5]),approvedBy:r[6]==='Approved'?String(r[7]):'',reviewedBy:String(r[7]||''),approvedAt:String(r[8]||'')};}
function tsRecordVersion_(r){r.version=JSON.stringify(r);r.cycle=cycleKey_(cycleOf_(new Date(r.date+'T12:00:00')));return r;}
function tsManage_(body){
 var u=auth_(body);if(u.role!=='Admin')throw Error('Only Admin may correct or cancel timesheets');
 var reason=String(body.reason||'').trim();if(reason.length<3)throw Error('Enter a reason for this change');
 var action=String(body.operation||'');if(['correct','cancel','approve','reject'].indexOf(action)<0)throw Error('Invalid timesheet operation');

 // Route approval/rejection through the single approval lock; never nest ScriptLock.
 if(action==='approve'||action==='reject'){
  // The version contains the immutable request ID; the exact version is verified against the live row under lock.
  var pending;try{pending=JSON.parse(String(body.version||''));}catch(e){throw Error('This row changed. Refresh before editing it.');}
  if(!pending||pending.status!=='Pending'||!pending.id)throw Error('Only pending submissions can be reviewed');
  return tsReview_(u,{id:String(pending.id),decision:action,reason:reason,user:body.user,pass:body.pass,company:body.company,expectedVersion:String(body.version)});
 }

 var lock=LockService.getScriptLock(),projectionWorker='',response=null;lock.waitLock(20000);
 try{
  var records=tsRecords_(body).entries,old=records.find(function(r){return r.version===body.version;});
  if(!old)throw Error('This row changed. Refresh before editing it.');
  if(['Approved','Pending'].indexOf(old.status)<0)throw Error('This record has already been closed');
  var data=body.entry||{},next=null;
  if(action==='correct'){
   var date=String(data.date||''),parsed=new Date(date+'T12:00:00Z');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||isNaN(parsed)||parsed.toISOString().slice(0,10)!==date||date>hiClockToday_())throw Error('Enter a valid date, not a future date');
   if(data.lunch==null||String(data.lunch).trim()==='')throw Error('Enter break minutes explicitly (0 is valid)');
   next={worker:old.worker,date:date,timeIn:String(data.timeIn||''),timeOut:String(data.timeOut||''),lunch:Number(data.lunch),job:String(data.job||''),note:String(data.note||'')};
   if(!calc_(next.date,next.timeIn,next.timeOut,next.lunch))throw Error(shiftReviewReason_(next.date,next.timeIn,next.timeOut,next.lunch));
   if(date!==old.date&&records.some(function(r){return r.worker===old.worker&&r.date===date&&['Pending','Approved'].indexOf(r.status)>=0;}))throw Error('A timesheet already exists on the new date');
  }
  var sh=tsApprovalSheet_(),values=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,10).getValues():[],at=values.findIndex(function(r){return old.id?String(r[0])===old.id:r[6]==='Approved'&&String(r[1])===old.worker&&dateStr_(r[2])===old.date;});
  var master=old.status==='Approved'?findEntry_(old.worker,old.date):null;
  if(master)preflightWorkerTabs_([old.worker],true);
  if(action==='correct'&&next&&new Date(next.date+'T00:00:00Z').getUTCDay()===6)next.lunch=0;
  tsAudit_(u,action,old.worker,old.date,reason,old,next);
  if(old.status==='Pending'){
   if(at<0)throw Error('Submission no longer exists');
   if(next){sh.getRange(at+2,3,1,2).setValues([[next.date,JSON.stringify(next)]]);sh.getRange(at+2,8,1,3).setValues([[u.username,new Date(),'Corrected: '+reason]]);}
   else sh.getRange(at+2,7,1,4).setValues([['Cancelled',u.username,new Date(),reason]]);
  }else{
   if(!master)throw Error('Approved timesheet no longer exists');
   if(next){var result=writeEntry_(u,next);if(result.skipped)throw Error(result.reason||'Invalid shift');}
   if(!next||next.date!==old.date)sheet_('Timesheets').deleteRow(master);
   if(at>=0){if(next)sh.getRange(at+2,3,1,2).setValues([[next.date,JSON.stringify(next)]]);sh.getRange(at+2,7,1,4).setValues([[next?'Approved':'Cancelled',u.username,new Date(),reason]]);}
   else if(!next)sh.appendRow([Utilities.getUuid(),old.worker,old.date,JSON.stringify(old),old.submittedBy,old.submittedAt,'Cancelled',u.username,new Date(),reason]);
   projectionWorker=old.worker;
  }
  response={ok:true,status:next?'Corrected':'Cancelled'};
 }finally{lock.releaseLock();}
 if(projectionWorker){try{rebuildWorkerTabs([projectionWorker]);}catch(error){console.error('Attendance saved; projection refresh failed: '+String(error));response.projectionWarning='Attendance saved; worker projection refresh failed.';}}
 return response;
}
function tsHistory_(body){
 var u=auth_(body),worker=String(body.worker||'');
 if(u.role!=='Admin'&&worker.toLowerCase()!==canonicalWorkerForUser_(u).toLowerCase())throw Error('Own attendance history only');
 var sh=timesheetSpreadsheet_().getSheetByName('Timesheet Audit'),out=[];
 if(sh&&sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,9).getValues().forEach(function(r){
  if(String(r[3])===worker)out.push({at:String(r[0]),by:String(r[1]),action:String(r[2]),date:dateStr_(r[4]),reason:String(r[7]),before:String(r[5]),after:String(r[6])});
 });
 return {ok:true,history:out.slice(-200).reverse()};
}

/** Shared app scheduling. Independent of TimeTree availability. */
function workCalendarPermissions_(){
  if(!APP_PERMISSION_CATALOG_['Hi Service'].some(function(x){return x.key==='calendar.edit';}))
    APP_PERMISSION_CATALOG_['Hi Service'].push({key:'calendar.edit',label:'Calendar — schedule / change jobs'});
  APP_PERMISSION_ACTIONS_.hiScheduleJob='calendar.edit';
  APP_PERMISSION_ACTIONS_.scheduleJob='calendar.edit';
  APP_PERMISSION_ACTIONS_.quoteJob='calendar.edit';
  APP_PERMISSION_ACTIONS_.hiQuoteJob='calendar.edit';
  APP_PERMISSION_ACTIONS_.hiCalendarTechnicians='calendar.edit';
  APP_PERMISSION_ACTIONS_.calendarTechnicians='calendar.edit';
  APP_PERMISSION_ACTIONS_.hiCalendarNotifications='calendar.view';
  APP_PERMISSION_ACTIONS_.calendarNotifications='calendar.view';
  APP_PERMISSION_ACTIONS_.hiCalendarNotificationsAck='calendar.view';
  APP_PERMISSION_ACTIONS_.calendarNotificationsAck='calendar.view';
}
function workCalendarCompany_(body){
  var action=String(body.action||''),company=/^hi[A-Z]/.test(action)?'Hi Service':'Flagship Solar';
  if(body.company&&body.company!==company)throw Error('Calendar company mismatch');
  return company;
}
function workCalendarEligibleUsers_(){
  var sh=sheet_('Users'),n=sh.getLastRow(),users=[];
  if(n<2)return users;
  sh.getRange(2,1,n-1,4).getValues().forEach(function(r){
    var username=String(r[0]||'').trim(),name=String(r[1]||'').trim(),role=String(r[2]||'').trim(),status=String(r[3]||'').trim().toLowerCase();
    if(username&&name&&status==='active'&&['Admin','Technician','Worker'].indexOf(role)>=0)
      users.push({username:username,name:name,role:role});
  });
  return users;
}
function workCalendarTechnicians_(body){
  workCalendarPermissions_();var company=workCalendarCompany_(body),u=auth_(body,['Admin','Technician']);
  if(!permissionAllowed_(u,company,'calendar.edit'))throw Error('Calendar scheduling permission required');
  return {ok:true,technicians:workCalendarEligibleUsers_().map(function(x){return {username:x.username,name:x.name,role:x.role};})};
}
function workCalendarEvent_(input,company){
  var e=input||{},date=String(e.date||''),start=String(e.startTime||''),end=String(e.endTime||'');
  if(!/^(?:gcal:)?[a-zA-Z0-9_-]{8,150}$/.test(String(e.id||'')))throw Error('Invalid scheduling request ID');
  if(!String(e.customer||'').trim())throw Error('Customer is required');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('Valid booking date required');
  [start,end].forEach(function(t){if(t&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(t))throw Error('Use 24-hour time HH:mm');});
  var endDate=String(e.endDate||date);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(endDate)||!isFinite(Date.parse(endDate))||new Date(endDate).toISOString().slice(0,10)!==endDate||endDate<date)throw Error('Valid end date required');
  if(end&&!start||start&&end&&endDate===date&&end<=start)throw Error('End time must be after start time');
  var recurrence=Array.isArray(e.recurrences)?e.recurrences:[];
  if(e.repeat&&e.repeat!=='none'){
    if(['DAILY','WEEKLY','MONTHLY','YEARLY'].indexOf(e.repeat)<0)throw Error('Invalid repeat interval');
    recurrence=['RRULE:FREQ='+e.repeat];
  }
  if(recurrence.length>5||recurrence.some(function(r){return typeof r!=='string'||r.length>500||!/^RRULE:|^EXDATE:|^RDATE:/.test(r);}))throw Error('Invalid repeating booking');
  var ids=Array.isArray(e.assignedUsernames)?e.assignedUsernames.map(function(x){return String(x||'').trim();}).filter(Boolean):[];
  ids=ids.filter(function(x,i){return ids.indexOf(x)===i;});
  if(!ids.length)throw Error('Select at least one technician');
  if(ids.length>15)throw Error('Select no more than 15 technicians');
  var eligible=workCalendarEligibleUsers_(),selected=ids.map(function(id){
    var found=eligible.find(function(x){return x.username.toLowerCase()===id.toLowerCase();});
    if(!found)throw Error('One selected technician is no longer active');
    return found;
  });
  var out={id:String(e.id),source:'app',company:company,date:date,endDate:endDate,startTime:start,endTime:end,allDay:e.allDay===true||e.allDay==='on'||!start,status:'SCHEDULED',timeZone:'Africa/Johannesburg',recurrences:recurrence,assignedUsernames:selected.map(function(x){return x.username;})};
  ['customer','site','jobType','notes','jobNo'].forEach(function(k){out[k]=String(e[k]||'').trim();if(out[k].length>(k==='notes'?10000:500))throw Error('Booking '+k+' is too long');});
  if(e.jobListId)out.jobListId=e.jobListId;
  out.technician=selected.map(function(x){return x.name;}).join(', ');
  return out;
}
var FLAGSHIP_CALENDAR_WORKBOOK_ID_='1x3IVqaLVq0MUM_bWs7-Cw-tcmPW-eeHvhNKIzyx3_W8';
function flagshipCalendarSpreadsheet_(){
  return qaSheets_.openById(FLAGSHIP_CALENDAR_WORKBOOK_ID_);
}
function workCalendarBookingRow_(sh,id){
  if(!sh||sh.getLastRow()<2)return 0;
  var found=sh.getRange(2,1,sh.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).useRegularExpression(false).findNext();
  return found?found.getRow():0;
}
// Both companies use the same dedicated Calendar workbook; Company remains the
// authorization and filtering boundary. The legacy workbook is read-only fallback.
function workCalendarScheduledSheet_(book){
  return ttSheet_('ScheduledJobs',['ID','Company','Date','Start','End','Technician','Data JSON','Updated','Created By'],book||flagshipCalendarSpreadsheet_());
}
function workCalendarNotificationSheet_(book){
  return ttSheet_('CalendarNotifications',['ID','Company','Username','Type','Event ID','Title','Body','Run At','Start At','Status','Created At','Delivered At'],book||flagshipCalendarSpreadsheet_());
}
function workCalendarQueueNotification_(sh,event,username,type,runAt,startAt){
  var title=type==='job_created'?'New job assigned':type==='reminder_30'?'Appointment in 30 minutes':'Appointment in 5 minutes';
  var when=event.startTime?event.startTime:'';
  var body=[event.customer,when,event.site,event.jobNo?'Job '+event.jobNo:''].filter(Boolean).join(' · ');
  sh.appendRow([Utilities.getUuid(),event.company,username,type,event.id,title,body,runAt,startAt,'PENDING',Date.now(),'']);
}
function workCalendarCancelPending_(sh,eventId,company,retainAssigned){
  var n=sh.getLastRow();if(n<2)return;
  var rows=sh.getRange(2,1,n-1,12).getValues();
  rows.forEach(function(r,i){if(String(r[4])===String(eventId)&&String(r[1])===company&&String(r[9])==='PENDING'&&!(retainAssigned&&r[3]==='job_created'&&retainAssigned.some(function(id){return String(id).toLowerCase()===String(r[2]).toLowerCase();})))sh.getRange(i+2,10).setValue('CANCELLED');});
}
// Mark the dedicated mirror as cancelled so an offline fallback cannot
// resurrect an explicitly cancelled booking; cancel only its own notifications.
function workCalendarCancelLocal_(event){
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    var book=flagshipCalendarSpreadsheet_(),sh=workCalendarScheduledSheet_(book),ns=workCalendarNotificationSheet_(book);
    var row=workCalendarBookingRow_(sh,event.id);
    if(row&&String(sh.getRange(row,2).getValue())===event.company){
      var saved=JSON.parse(String(sh.getRange(row,7).getValue()||'{}'));
      saved.status='ARCHIVED';saved.updatedAt=Date.now();
      sh.getRange(row,7,1,2).setValues([[JSON.stringify(saved),new Date()]]);
    }
    workCalendarCancelPending_(ns,event.id,event.company);
  }finally{lock.releaseLock();}
}
function workCalendarAppointmentStart_(event){
  if(!event.date||!event.startTime)return 0;
  try{return Utilities.parseDate(event.date+' '+event.startTime,'Africa/Johannesburg','yyyy-MM-dd HH:mm').getTime();}catch(e){return 0;}
}
function workCalendarSave_(body){
  workCalendarPermissions_();var company=workCalendarCompany_(body),u=auth_(body,['Admin','Technician']);
  if(!permissionAllowed_(u,company,'calendar.edit'))throw Error('Calendar scheduling permission required');
  var input=quoteJobBindBooking_(body.event||{},company);
  var event=workCalendarEvent_(input,company),lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    if(typeof capBlocks_==='function'&&typeof obOverlaps_==='function'){var capacityBook=scBook_(false),blocks=capBlocks_(capacityBook,'Flagship Solar',event.date,event.endDate).concat(capBlocks_(capacityBook,'Hi Service',event.date,event.endDate));if(blocks.some(function(b){return obOverlaps_(b,event.date,event.allDay?'00:00':event.startTime,event.allDay?'24:00':event.endTime,event.assignedUsernames,event.id,event.endDate);}))throw Error('Selected technician has an active capacity reservation; release or adjust it before scheduling.');}
    var book=flagshipCalendarSpreadsheet_(),sh=workCalendarScheduledSheet_(book);
    // Validate both destination schemas before committing an event to Google.
    var ns=workCalendarNotificationSheet_(book);
    var row=workCalendarBookingRow_(sh,event.id),previousSheet=sh,previousRow=row;
    if(!row){
      previousSheet=qaSheets_.getActiveSpreadsheet().getSheetByName('ScheduledJobs');
      previousRow=workCalendarBookingRow_(previousSheet,event.id);
    }
    if(previousRow&&String(previousSheet.getRange(previousRow,2).getValue())!==company)throw Error('Booking belongs to another company');
    var previous=previousRow?JSON.parse(String(previousSheet.getRange(previousRow,7).getValue()||'{}')):null;
    if(typeof workGoogleSave_==='function'){
      var google=workGoogleSave_(event,input);
      Object.assign(event,{source:'google',googleEventId:google.googleEventId,googleEtag:google.googleEtag,sourceUrl:google.sourceUrl,startAt:google.startAt,endAt:google.endAt});
    }
    var now=new Date();event.updatedAt=now.getTime();event.createdBy=previousRow?String(previousSheet.getRange(previousRow,9).getValue()):u.username;
    var values=[event.id,company,event.date,event.startTime,event.endTime,event.technician,JSON.stringify(event),now,event.createdBy];
    if(row)sh.getRange(row,1,1,values.length).setValues([values]);else{sh.appendRow(values);row=sh.getLastRow();}
    sh.getRange(row,8).setNumberFormat('dd/MM/yyyy HH:mm:ss');
    workCalendarCancelPending_(ns,event.id,company,event.assignedUsernames);
    var oldAssigned=previous&&Array.isArray(previous.assignedUsernames)?previous.assignedUsernames.map(String):[];
    var newlyAssigned=event.assignedUsernames.filter(function(id){return !oldAssigned.some(function(old){return old.toLowerCase()===id.toLowerCase();});});
    var startAt=workCalendarAppointmentStart_(event),current=Date.now();
    newlyAssigned.forEach(function(id){workCalendarQueueNotification_(ns,event,id,'job_created',current,startAt);});
    if(startAt>current){
      event.assignedUsernames.forEach(function(id){
        var r30=startAt-30*60*1000,r5=startAt-5*60*1000;
        if(r30>current)workCalendarQueueNotification_(ns,event,id,'reminder_30',r30,startAt);
        if(r5>current)workCalendarQueueNotification_(ns,event,id,'reminder_5',r5,startAt);
      });
    }
    log_(u.username,'scheduleJob',event.id,company,event.customer);
    return {ok:true,id:event.id,updatedAt:event.updatedAt,event:event};
  }finally{lock.releaseLock();}
}
function workCalendarNotifications_(body){
  workCalendarPermissions_();var company=workCalendarCompany_(body),u=auth_(body,['Admin','Technician','Worker']);
  if(!permissionAllowed_(u,company,'calendar.view'))throw Error('Calendar view permission required');
  var sh=flagshipCalendarSpreadsheet_().getSheetByName('CalendarNotifications'),items=[],now=Date.now();
  if(!sh||sh.getLastRow()<2)return {ok:true,notifications:[]};
  sh.getRange(2,1,sh.getLastRow()-1,12).getValues().forEach(function(r,i){
    if(String(r[1])!==company||String(r[2]).toLowerCase()!==u.username.toLowerCase()||String(r[9])!=='PENDING')return;
    var runAt=Number(r[7])||0,startAt=Number(r[8])||0;
    if(runAt>now)return;
    if(startAt&&now>=startAt&&String(r[3])!=='job_created'){sh.getRange(i+2,10).setValue('EXPIRED');return;}
    items.push({id:String(r[0]),type:String(r[3]),eventId:String(r[4]),title:String(r[5]),body:String(r[6]),runAt:runAt});
  });
  return {ok:true,notifications:items.slice(0,50)};
}
function workCalendarNotificationsAck_(body){
  workCalendarPermissions_();var company=workCalendarCompany_(body),u=auth_(body,['Admin','Technician','Worker']);
  if(!permissionAllowed_(u,company,'calendar.view'))throw Error('Calendar view permission required');
  var ids=Array.isArray(body.notificationIds)?body.notificationIds.map(String):[];
  if(!ids.length)return {ok:true,acknowledged:0};
  if(ids.length>100)throw Error('Too many notification IDs');
  var wanted={};ids.forEach(function(id){wanted[id]=true;});
  var sh=flagshipCalendarSpreadsheet_().getSheetByName('CalendarNotifications'),count=0;
  if(!sh||sh.getLastRow()<2)return {ok:true,acknowledged:0};
  sh.getRange(2,1,sh.getLastRow()-1,12).getValues().forEach(function(r,i){
    if(wanted[String(r[0])]&&String(r[1])===company&&String(r[2]).toLowerCase()===u.username.toLowerCase()&&String(r[9])==='PENDING'){
      sh.getRange(i+2,10,1,2).setValues([['DELIVERED',new Date()]]);count++;
    }
  });
  return {ok:true,acknowledged:count};
}
function workCalendarList_(u,company,body){
  var books=[qaSheets_.getActiveSpreadsheet()],records=new Map(),events=[];
  books.push(flagshipCalendarSpreadsheet_());
  var window=body.bookingId?{bookingId:String(body.bookingId)}:typeof ttCalendarWindow_==='function'?ttCalendarWindow_(body):null;
  books.forEach(function(book){
    var sh=book.getSheetByName('ScheduledJobs');
    if(!sh||sh.getLastRow()<2)return;
    sh.getRange(2,1,sh.getLastRow()-1,9).getValues().forEach(function(row){
      if(row[1]!==company)return;
      if(window&&window.bookingId&&String(row[0])!==window.bookingId)return;
      records.set(String(row[0]),row);
    });
  });
  records.forEach(function(row){
    var e=JSON.parse(row[6]);
    if(e.status==='ARCHIVED')return;
    if(window&&!window.bookingId&&!(e.recurrences||[]).length&&((e.endDate||e.date)<window.from||e.date>window.to))return;
    if(u.role==='Worker'&&!jobCardAssigned_(e.technician,u.name))return;
    events.push(e);
  });return events;
}
function workCalendarRead_(body){
  workCalendarPermissions_();var company=workCalendarCompany_(body),u=auth_(body,['Admin','Technician','Worker']);
  if(!permissionAllowed_(u,company,'calendar.view'))throw Error('Calendar view permission required');
  if(typeof ttCalendarWindow_==='function'&&(!body.bookingId||String(body.bookingId).indexOf('tt:')===0))ttCalendarWindow_(body); // Validate caller input before the archive fallback can catch provider errors.
  var result={ok:true,events:[]};
  try{result=body.bookingId&&String(body.bookingId).indexOf('tt:')!==0?result:company==='Hi Service'?hiCalendar_(body):calendarList_(body);}
  catch(error){result.archiveWarning='TimeTree archive unavailable: '+String(error.message||error);}
  var local=workCalendarList_(u,company,body),remote=[];
  if(typeof workGoogleList_==='function'){
    try{remote=workGoogleList_(u,company,body);local=local.filter(function(e){return !e.googleEventId;});result.googleCalendar={connected:true,calendarId:WORK_GOOGLE_CALENDAR_ID_};}
    catch(error){result.googleCalendar={connected:false,error:String(error.message||error)};}
  }
  var records={};result.events.concat(local,remote).forEach(function(e){records[e.id]=e;});
  result.events=jobCompletionOverlay_(Object.keys(records).map(function(id){return records[id];}).filter(function(e){return e.status!=='ARCHIVED'||e.source==='timetree';}),company);
  result.backupStatus=PropertiesService.getScriptProperties().getProperty('TIMETREE_BACKUP_STATUS')||'Not started';
  return result;
}

function workCalendarCompletion_(body){
  var u=auth_(body,['Admin','Technician','Worker']),company=body.company==='Hi Service'?'Hi Service':'Flagship Solar';
  var date=String(body.occurrenceDate||''),id=String(body.eventId||'');
  var visible=workCalendarList_(u,company,{bookingId:id});
  if(!visible.length&&typeof workGoogleFind_==='function'){var google=workGoogleFind_(u,company,id);if(google)visible=[google];}
  if(!visible.length)return calendarCompletionSet_(body);
  if(!permissionAllowed_(u,company,'calendar.view'))throw Error('Calendar view permission required');
  if(typeof body.completed!=='boolean'||date<visible[0].date||date>(visible[0].endDate||visible[0].date))throw Error('Invalid completion date or status');
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try{var now=new Date();jobCompletionSheet_().appendRow([id,company,visible[0].jobNo,String(u.name||u.username),now,body.completed?'COMPLETED':'REOPENED','',u.username,now,date]);}
  finally{lock.releaseLock();}
  return {ok:true,eventId:id,completed:body.completed,completedBy:String(u.name||u.username)};
}

