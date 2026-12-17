/** One-way, company-scoped TimeTree -> Google Calendar integration.
 * TimeTree retains authority over its source bookings; app-native Google
 * bookings and existing unlinked Google events are never overwritten.
 * The stable source ID is the Google event ID's input, NOT title or time.
 */
var TT_GOOGLE_LEDGER_='TimeTreeGoogleSync',TT_GOOGLE_HEADERS_=['Source ID','Source digest','State','Google ID','Checked at','Reason','Source snapshot','Managed'];
function ttGoogleMeta_(g){return g&&g.extendedProperties&&g.extendedProperties.private||{};}
function ttGoogleManaged_(g){return ttGoogleMeta_(g).timeTreeManaged==='1';}
function ttGoogleCompanies_(e){
  return ['Flagship Solar','Hi Service'].filter(function(company){return Array.isArray(e.targets)&&e.targets.indexOf(company)>=0&&ttTagVisible_(e,company,{role:'Admin'});});
}
function ttGoogleResource_(e,companies){
  var start=Number(e.startAt),end=Number(e.endAt),allDay=e.allDay===true;
  if(!isFinite(start)||!isFinite(end)||end<start)throw Error('Invalid source event interval');
  var rec=(e.recurrences||[]).map(function(line){
    if(typeof line!=='string'||! /^(RRULE|RDATE|EXDATE)(?:;[^:]*)?:/.test(line)||line.length>3000)throw Error('Unsupported recurrence rule');
    // TimeTree uses inclusive all-day end dates and UTC EXDATE timestamps.
    // Google requires exclusive end dates and date-valued all-day exceptions.
    if(allDay&&/^(EXDATE|RDATE)(?:;[^:]*)?:/.test(line)){
      var kind=line.split(/[;:]/)[0],values=line.slice(line.indexOf(':')+1).split(',');
      if(values.some(function(v){return !/^\d{8}(?:T000000Z)?$/.test(v);}))throw Error('All-day recurrence exception needs review');
      return kind+';VALUE=DATE:'+values.map(function(v){return v.slice(0,8);}).join(',');
    }
    return line;
  });
  if(rec.length>100)throw Error('Too many recurrence rules');
  var body={summary:'['+companies.join(' / ')+'] '+String(e.customer||'(Untitled booking)'),
    location:String(e.site||''),description:[String(e.notes||''),e.jobType?'TimeTree label: '+e.jobType:'',e.technician?'TimeTree members: '+e.technician:'','Source: '+e.sourceUrl].filter(Boolean).join('\n\n'),
    start:allDay?{date:e.date}:{dateTime:new Date(start).toISOString(),timeZone:e.timeZone||'Africa/Johannesburg'},
    end:allDay?{date:workGoogleNextDay_(e.endDate||e.date)}:{dateTime:new Date(end>start?end:start+60000).toISOString(),timeZone:e.timeZone||'Africa/Johannesburg'},
    recurrence:rec,reminders:{useDefault:false,overrides:[]},visibility:'default',
    extendedProperties:{private:{timeTreeManaged:'1',timeTreeId:e.id,timeTreeTargets:companies.join('|'),company:companies[0],sourceRevision:String(e.sourceUpdatedAt||0)}}};
  // Preserve source identity and semantic payload independently of unrelated raw changes.
  body.extendedProperties.private.timeTreeHash=ttDigest_(JSON.stringify(body));
  return body;
}
function ttGoogleTitle_(value){return String(value||'').replace(/^\[(?:Flagship(?: Solar)?|Hi Service)(?:\s*\/\s*(?:Flagship(?: Solar)?|Hi Service))*\]\s*/i,'').replace(/\s+/g,' ').trim().toLowerCase();}
function ttGoogleSameInterval_(a,b){
  if(a.start&&a.start.date&&b.start&&b.start.date)return a.start.date===b.start.date&&a.end.date===b.end.date;
  if(!a.start||!a.end||!b.start||!b.end||!a.start.dateTime||!b.start.dateTime)return false;
  return Math.abs(Date.parse(a.start.dateTime)-Date.parse(b.start.dateTime))<60000&&Math.abs(Date.parse(a.end.dateTime)-Date.parse(b.end.dateTime))<60000;
}
function ttGoogleExistingMatch_(body){
  var date=body.start.date||String(body.start.dateTime).slice(0,10),end=body.end.date||String(body.end.dateTime).slice(0,10);
  var min=new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString(),max=new Date(Date.parse(end+'T00:00:00Z')+2*86400000).toISOString(),token='',pages=0;
  do{
    var response=workGoogleRequest_('get','/events?maxResults=250&singleEvents=true&showDeleted=false&timeMin='+encodeURIComponent(min)+'&timeMax='+encodeURIComponent(max)+(token?'&pageToken='+encodeURIComponent(token):''));
    var found=(response.items||[]).find(function(g){return g.status!=='cancelled'&&ttGoogleTitle_(g.summary)===ttGoogleTitle_(body.summary)&&ttGoogleSameInterval_(g,body);});
    if(found)return found.id;
    token=response.nextPageToken||'';if(++pages>=15&&token)throw Error('Existing Google bookings require a narrower duplicate check');
  }while(token);
  return '';
}
function ttGoogleOverrideSafe_(e){
  if(!e.recurringUuid)return true;
  var parent=ttEventRecord_('tt:'+e.sourceCalendarId+':'+e.recurringUuid);
  if(!parent||parent.status==='ARCHIVED'||!ttGoogleCompanies_(parent).length)return true;
  var day=String(e.date).replace(/-/g,'');
  // Only copy the separate exception when the series explicitly excludes its date.
  return (parent.recurrences||[]).some(function(r){return /^EXDATE(?:;[^:]*)?:/.test(r)&&r.slice(r.indexOf(':')+1).split(',').some(function(v){return v.slice(0,8)===day;});});
}
function ttGooglePublish_(e,snapshot,wasManaged,previousAttempt){
  var companies=ttGoogleCompanies_(e),id=workGoogleId_('TimeTree',e.id),past=Date.parse(snapshot)||0,fresh=past>0&&Date.now()-past<=24*60*60*1000;
  if(!/^tt:\d+:[A-Za-z0-9_-]+$/.test(String(e.id))||e.source!=='timetree')throw Error('Invalid TimeTree source identity');
  // Never publish future or indefinite repeating events from an old archive.
  if(e.status!=='ARCHIVED'&&companies.length&&(!fresh&&(Number(e.endAt)>past||(e.recurrences||[]).length)))return {state:'DEFERRED',reason:'Waiting for a fresh TimeTree source read'};
  // An unapproved/archived record with no previously managed copy never needs a Google request.
  if((e.status==='ARCHIVED'||!companies.length)&&!wasManaged&&!previousAttempt)return {state:'SKIPPED',reason:'Not an active approved booking'};
  if(e.status!=='ARCHIVED'&&companies.length&&!ttGoogleOverrideSafe_(e))return {state:'REVIEW',reason:'Recurring exception has no matching source exclusion'};
  var existing=null;try{existing=workGoogleRequest_('get','/events/'+encodeURIComponent(id));}catch(err){if(err.googleCode!==404&&err.googleCode!==410)throw err;}
  if(existing&&(!ttGoogleManaged_(existing)||ttGoogleMeta_(existing).timeTreeId!==e.id))return {state:'REVIEW',reason:'Google identity conflict; untouched',id:id};
  if(e.status==='ARCHIVED'||!companies.length){
    if(existing&&existing.status!=='cancelled')workGoogleRequest_('patch','/events/'+encodeURIComponent(id)+'?sendUpdates=none',{status:'cancelled'},existing.etag);
    return {state:'CANCELLED',id:id,reason:'Explicit source cancellation or company tag removal'};
  }
  var resource=ttGoogleResource_(e,companies),hash=resource.extendedProperties.private.timeTreeHash;
  if(existing){
    if(existing.status==='cancelled')return {state:'REVIEW',id:id,reason:'Google copy was cancelled; no duplicate or resurrection created'};
    if(ttGoogleMeta_(existing).timeTreeHash===hash)return {state:'SYNCED',id:id,reason:'Unchanged'};
    resource.extendedProperties.private=Object.assign({},ttGoogleMeta_(existing),resource.extendedProperties.private);
    workGoogleRequest_('patch','/events/'+encodeURIComponent(id)+'?sendUpdates=none',resource,existing.etag);
    return {state:'SYNCED',id:id,reason:'Updated'};
  }
  if(wasManaged)return {state:'REVIEW',id:id,reason:'Previously synced Google copy is missing; not recreated'};
  var match=ttGoogleExistingMatch_(resource);
  if(match)return {state:'REVIEW',id:match,reason:'Matching Google booking already exists; untouched'};
  resource.id=id;
  try{workGoogleRequest_('post','/events?sendUpdates=none',resource);}
  catch(err){if(err.googleCode!==409)throw err;var found=workGoogleRequest_('get','/events/'+encodeURIComponent(id));if(!ttGoogleManaged_(found)||ttGoogleMeta_(found).timeTreeId!==e.id||ttGoogleMeta_(found).timeTreeHash!==hash)throw Error('Google event ID conflict; no overwrite');}
  return {state:'SYNCED',id:id,reason:'Created'};
}
function ttGoogleLease_(name,deadline,run){
  var props=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock(),key='TT_'+name+'_LEASE';
  if(!lock.tryLock(1000))return {busy:true};
  var token=Utilities.getUuid();
  try{if(Number(props.getProperty(key+'_UNTIL')||0)>Date.now())return {busy:true};props.setProperty(key,token);props.setProperty(key+'_UNTIL',String(deadline+60000));}
  finally{lock.releaseLock();}
  try{return run();}
  finally{if(lock.tryLock(1000))try{if(props.getProperty(key)===token){props.deleteProperty(key);props.deleteProperty(key+'_UNTIL');}}finally{lock.releaseLock();}}
}
function ttGoogleSyncBatch_(deadline){
  deadline=Math.min(Number(deadline)||Date.now()+35000,Date.now()+35000);
  if(PropertiesService.getScriptProperties().getProperty('TT_GOOGLE_ENABLED')!=='1')return {ok:true,disabled:true,processed:0};
  return ttGoogleLease_('GOOGLE',deadline,function(){
    var props=PropertiesService.getScriptProperties(),book=ttMirrorBook_(),source=book.getSheetByName(TT_EVENTS_);
    if(!source||source.getLastRow()<2)return {ok:true,processed:0,pending:0};
    var snapshot=props.getProperty('TIMETREE_LAST_IMPORT_AT')||'',ledger=ttSheet_(TT_GOOGLE_LEDGER_,TT_GOOGLE_HEADERS_,book),previous=new Map();
    if(ledger.getLastRow()>1)ledger.getRange(2,1,ledger.getLastRow()-1,8).getValues().forEach(function(r,i){if(r[0])previous.set(String(r[0]),{row:i+2,data:r});});
    var pending=[];
    source.getRange(2,1,source.getLastRow()-1,3).getValues().forEach(function(r,i){
      if(!r[0])return;var old=previous.get(String(r[0])),state=old&&old.data[2];
      if(old&&String(old.data[1])===String(r[2])+':v2'&&(state==='DEFERRED'?old.data[6]===snapshot:state==='ERROR'?Date.now()-Number(old.data[4])<3600000:true))return;
      pending.push({row:i+2,id:String(r[0]),updated:Number(r[1])||0,digest:String(r[2]),old:old});
    });
    pending.sort(function(a,b){return b.updated-a.updated||b.row-a.row;});
    var counts={ok:true,processed:0,synced:0,review:0,deferred:0,skipped:0,cancelled:0,errors:0,pending:pending.length};
    for(var i=0;i<pending.length&&i<60&&counts.synced+counts.cancelled<20&&Date.now()<deadline;i++){
      var x=pending[i],r=source.getRange(x.row,1,1,4).getValues()[0],result;
      if(r[0]!==x.id||String(r[2])!==x.digest)continue; // Source changed while this batch was queued.
      try{var e=JSON.parse(r[3]),old=x.old&&x.old.data,managed=!!(old&&(old[7]===true||old[7]==='true'||['SYNCED','CANCELLED'].indexOf(old[2])>=0));var perSource=props.getProperty('TT_SOURCE_LAST_READ_'+e.sourceCalendarId)||snapshot;result=ttGooglePublish_(e,perSource,managed,!!(old&&['ERROR','SYNCED','CANCELLED','REVIEW'].indexOf(old[2])>=0));}
      catch(error){result={state:'ERROR',reason:String(error.message||error).slice(0,250)};}
      // Keep evidence of previously managed copies if a later change fails.
      if(x.old&&x.old.data[3]&&['DEFERRED','ERROR','REVIEW'].indexOf(result.state)>=0&&!result.id)result.id=x.old.data[3];
      var wasManaged=!!(x.old&&(x.old.data[7]===true||x.old.data[7]==='true'||['SYNCED','CANCELLED'].indexOf(x.old.data[2])>=0));
      var values=[x.id,x.digest+':v2',result.state,result.id||'',Date.now(),result.reason||'',snapshot,wasManaged||result.state==='SYNCED'||result.state==='CANCELLED'];
      if(x.old)ledger.getRange(x.old.row,1,1,8).setValues([values]);else ledger.appendRow(values);
      counts.processed++;counts.pending--;
      var key={SYNCED:'synced',REVIEW:'review',DEFERRED:'deferred',SKIPPED:'skipped',CANCELLED:'cancelled',ERROR:'errors'}[result.state];counts[key]++;
      if(result.state==='ERROR'&&/access needs authorisation|\(429\)|\(403\)|\(503\)/i.test(result.reason))break;
    }
    props.setProperty('TT_GOOGLE_LAST_BATCH',JSON.stringify(Object.assign({at:new Date().toISOString()},counts)));
    return counts;
  });
}
/** Bounded, resumable compact read index for the copied mirror. Never required
 * for a correct read; only a fully reconciled revision is served by the app. */
function ttGoogleIndexBatch_(deadline){
  return ttGoogleLease_('INDEX',deadline,function(){
    var props=PropertiesService.getScriptProperties(),book=ttMirrorBook_(),source=book.getSheetByName(TT_EVENTS_);
    if(!source)return {complete:false,rows:0};
    var rev=props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial',index=ttSheet_('TimeTreeCalendarIndex',['ID','Start ms','End ms','Recurring','View JSON'],book),last=source.getLastRow();
    if(props.getProperty('TIMETREE_VIEW_INDEX_REV')===rev&&index.getLastRow()===last)return {complete:true,rows:last-1};
    var row=props.getProperty('TT_INDEX_BUILD_REV')===rev?Math.max(2,Number(props.getProperty('TT_INDEX_BUILD_ROW'))||2):2;
    props.setProperty('TT_INDEX_BUILD_REV',rev);
    var count=0;
    while(row<=last&&Date.now()<deadline&&count<1200){
      var size=Math.min(200,last-row+1),values=source.getRange(row,1,size,5).getValues().map(function(r){
        var e=JSON.parse(r[3]);delete e.raw;e.updatedAt=r[4] instanceof Date?r[4].getTime():Number(r[4])||0;
        return [e.id,Number(e.startAt),Number(e.endAt),!!(e.recurrences||[]).length,JSON.stringify(e)];
      });
      if(index.getMaxRows()<row+size-1)index.insertRowsAfter(index.getMaxRows(),row+size-1-index.getMaxRows());
      index.getRange(row,1,size,5).setValues(values);row+=size;count+=size;props.setProperty('TT_INDEX_BUILD_ROW',String(row));
    }
    var complete=row>last&&(props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial')===rev&&source.getLastRow()===last;
    if(complete){props.setProperty('TIMETREE_VIEW_INDEX_REV',rev);props.deleteProperty('TT_INDEX_BUILD_ROW');props.deleteProperty('TT_INDEX_BUILD_REV');}
    return {complete:complete,rows:row-2,total:last-1};
  });
}
function ttGoogleAdminStatus_(body){
  var u=auth_(body,['Admin']);if(u.role!=='Admin')throw Error('Administrator required');
  var p=PropertiesService.getScriptProperties(),book=ttMirrorBook_(),source=book.getSheetByName(TT_EVENTS_),sh=book.getSheetByName(TT_GOOGLE_LEDGER_),states={};
  if(sh&&sh.getLastRow()>1)sh.getRange(2,3,sh.getLastRow()-1,1).getValues().forEach(function(r){states[r[0]]=(states[r[0]]||0)+1;});
  var batch=null;try{batch=JSON.parse(p.getProperty('TT_GOOGLE_LAST_BATCH')||'null');}catch(ignore){}
  return {ok:true,sourceRows:source?Math.max(0,source.getLastRow()-1):0,sourceLastImport:p.getProperty('TIMETREE_LAST_IMPORT_AT')||'',sourceStatus:p.getProperty('TIMETREE_LAST_RUN_STATUS')||'Not recorded',sourceRetryAfter:Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER'))||0,states:states,lastBatch:batch,indexReady:!!ttCalendarIndex_(),calendarId:WORK_GOOGLE_CALENDAR_ID_,enabled:p.getProperty('TT_GOOGLE_ENABLED')==='1',timerActive:ScriptApp.getProjectTriggers().some(function(t){return ['timeTreeBackupTick','timeTreeGoogleTick'].indexOf(t.getHandlerFunction())>=0;})};
}
function timeTreeGoogleTick(){
  var p=PropertiesService.getScriptProperties(),source='';
  if(Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER')||0)<=Date.now())try{source=timeTreeSyncScheduled();}catch(error){source={error:String(error.message||error)};}
  else source={paused:true};
  var google=ttGoogleSyncBatch_(Date.now()+35000),index=ttGoogleIndexBatch_(Date.now()+15000);
  return {ok:true,source:source,google:google,index:index};
}
function ttGoogleAdminAction_(body){
  var u=auth_(body,['Admin']);if(u.role!=='Admin')throw Error('Administrator required');
  if(body.action==='timeTreeGoogleReadSource'){
    var p=PropertiesService.getScriptProperties(),until=Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER'))||0;
    if(until>Date.now())return {ok:true,source:{paused:true,retryAfter:until}};
    try{return {ok:true,source:timeTreeSyncScheduled()};}catch(error){return {ok:true,source:{error:String(error.message||error)}};}
  }
  if(body.action!=='timeTreeGoogleSync')throw Error('Unsupported sync action');
  // Use the existing five-minute backup timer; install a dedicated fallback only if absent.
  if(!ScriptApp.getProjectTriggers().some(function(t){return ['timeTreeBackupTick','timeTreeGoogleTick'].indexOf(t.getHandlerFunction())>=0;}))
    ScriptApp.newTrigger('timeTreeGoogleTick').timeBased().everyMinutes(5).create();
  PropertiesService.getScriptProperties().setProperty('TT_GOOGLE_ENABLED','1');
  var batch=ttGoogleSyncBatch_(Date.now()+35000),index=ttGoogleIndexBatch_(Date.now()+15000);
  return {ok:true,batch:batch,index:index};
}
