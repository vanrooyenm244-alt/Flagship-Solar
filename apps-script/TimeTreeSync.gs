/** Native Google timer: no separate hosting or credentials in the phone apps.
 * Script properties: TIMETREE_EMAIL, TIMETREE_PASSWORD, optional TIMETREE_ROUTES_JSON.
 * Enable only after reviewing calendar routing. Existing triggers are never removed.
 */
function ttFetch_(path,cookie,payload){
  var options={method:payload?'put':'get',contentType:'application/json',headers:{'X-Timetreea':'web/2.1.0/en'},muteHttpExceptions:true,followRedirects:false};
  if(cookie)options.headers.Cookie=cookie;if(payload)options.payload=JSON.stringify(payload);
  var r=UrlFetchApp.fetch('https://timetreeapp.com/api/v1'+path,options);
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
  var existing=ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='timeTreeSyncScheduled';});
  if(!existing.length)ScriptApp.newTrigger('timeTreeSyncScheduled').timeBased().everyMinutes(15).create();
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
