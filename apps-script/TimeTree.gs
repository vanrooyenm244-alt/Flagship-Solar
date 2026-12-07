/** Shared read-only TimeTree mirror. Deploy with Code.gs, Stock.gs and HiService.gs.
 * Never changes TimeTree, legacy Calendar, job cards, stock, or timesheets.
 * Source rows disappear only from views on an explicit archived source record.
 */
var TT_EVENTS_='TimeTreeEvents',TT_HISTORY_='TimeTreeHistory';
function ttSheet_(name,headers,spreadsheet){
  var ss=spreadsheet||SpreadsheetApp.getActiveSpreadsheet(),sh=ss.getSheetByName(name)||ss.insertSheet(name);
  if(sh.getMaxColumns()<headers.length)sh.insertColumnsAfter(sh.getMaxColumns(),headers.length-sh.getMaxColumns());
  if(!sh.getLastRow())sh.appendRow(headers);
  var actual=sh.getRange(1,1,1,headers.length).getValues()[0];
  if(headers.some(function(h,i){return String(actual[i])!==h;}))throw Error('Unexpected '+name+' schema; no data overwritten');
  return sh;
}
function ttDigest_(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(value),Utilities.Charset.UTF_8).map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');}
function ttAuthorizeConnector_(body){
  var expected=PropertiesService.getScriptProperties().getProperty('TIMETREE_CONNECTOR_TOKEN_SHA256');
  if(!expected||!body.connectorToken||ttDigest_(body.connectorToken)!==expected)throw Error('Invalid or unconfigured connector token');
}
function ttValidate_(e,allowed){
  if(!e||e.source!=='timetree'||!/^\d+$/.test(String(e.sourceCalendarId))||!e.sourceEventId||e.id!=='tt:'+e.sourceCalendarId+':'+e.sourceEventId)throw Error('Invalid source identity');
  if(allowed.indexOf(String(e.sourceCalendarId))<0)throw Error('Calendar is not approved for import');
  if(!Array.isArray(e.targets)||!e.targets.length||e.targets.some(function(t){return ['Flagship Solar','Hi Service'].indexOf(t)<0;}))throw Error('Invalid calendar targets');
  if(!/^https:\/\/timetreeapp\.com\/calendars\/[A-Za-z0-9_-]+\/events\/[A-Za-z0-9_-]+$/.test(String(e.sourceUrl||'')))throw Error('Invalid TimeTree booking link');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||!/^\d{4}-\d{2}-\d{2}$/.test(e.endDate)||!isFinite(e.startAt)||!isFinite(e.endAt)||Number(e.endAt)<Number(e.startAt)||!isFinite(e.sourceUpdatedAt))throw Error('Invalid booking dates');
  if(['SCHEDULED','ARCHIVED'].indexOf(e.status)<0||!Array.isArray(e.recurrences)||!e.raw||String(e.raw.uuid)!==String(e.sourceEventId)||String(e.raw.calendar_id)!==String(e.sourceCalendarId))throw Error('Invalid source record');
  var json=JSON.stringify(e);if(json.length>44000)throw Error('Source record exceeds cell limit; retained archive requires review');return json;
}
function timeTreeImport_(body){
  ttAuthorizeConnector_(body);
  if(!Array.isArray(body.events)||!body.events.length||body.events.length>20)throw Error('Import must contain 1–20 bookings');
  return timeTreeApply_(body.events,String(body.requestId||''));
}
function ttAppendRows_(sh,rows){if(!rows.length)return;var at=sh.getLastRow()+1;if(typeof sh.getMaxRows==='function'&&sh.getMaxRows()<at+rows.length-1)sh.insertRowsAfter(sh.getMaxRows(),at+rows.length-1-sh.getMaxRows());sh.getRange(at,1,rows.length,rows[0].length).setValues(rows);}
function timeTreeApply_(events,requestId){
  var props=PropertiesService.getScriptProperties(),allowed=(props.getProperty('TIMETREE_ALLOWED_CALENDAR_IDS')||'63108444,96534365').split(',').map(function(x){return x.trim();}),seen={};
  // Preflight the complete batch before opening or writing any sheets.
  var plan=events.map(function(e){var json=ttValidate_(e,allowed);if(seen[e.id])throw Error('Duplicate source identity in batch');seen[e.id]=true;return {e:e,json:json,digest:ttDigest_(json)};});
  if(!plan.length){props.setProperty('TIMETREE_LAST_IMPORT_AT',new Date().toISOString());return {ok:true,acceptedIds:[],changed:0};}
  var sh=ttSheet_(TT_EVENTS_,['ID','Source updated ms','Digest','Data JSON','Mirrored at']),history=ttSheet_(TT_HISTORY_,['Recorded at','ID','Source updated ms','Digest','Data JSON','Request ID']);
  var rows=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,5).getValues():[],index={};
  rows.forEach(function(r,i){if(index[r[0]])throw Error('Duplicate mirror row; no records overwritten');index[r[0]]={row:i+2,values:r};});
  var accepted=[],changed=0,now=new Date(),revisions=[];
  plan.forEach(function(p){var old=index[p.e.id];if(old&&(Number(old.values[1])>Number(p.e.sourceUpdatedAt)||old.values[2]===p.digest)){accepted.push(p.e.id);return;}
    // Write the full new revision first. Retrying a failed write cannot lose its history.
    // The prior revision already exists in append-only history from its initial import.
    revisions.push([now,p.e.id,p.e.sourceUpdatedAt,p.digest,p.json,requestId]);
    var data=[p.e.id,p.e.sourceUpdatedAt,p.digest,p.json,now];
    if(old)rows[old.row-2]=data;else rows.push(data);
    accepted.push(p.e.id);changed++;
  });
  ttAppendRows_(history,revisions);
  // Dedicated mirror table only; keep every existing row, including unseen bookings.
  if(changed){if(typeof sh.getMaxRows==='function'&&sh.getMaxRows()<rows.length+1)sh.insertRowsAfter(sh.getMaxRows(),rows.length+1-sh.getMaxRows());sh.getRange(2,1,rows.length,5).setValues(rows);}
  if(changed)props.setProperty('TIMETREE_VIEW_SOURCE_REV',Utilities.getUuid());
  props.setProperty('TIMETREE_LAST_IMPORT_AT',now.toISOString());
  return {ok:true,acceptedIds:accepted,changed:changed};
}
function timeTreeList_(u,company,query){
  var window=ttCalendarWindow_(query);
  if(window)return ttWindowList_(u,company,window);
  var sh=SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TT_EVENTS_),events=[];
  if(sh&&sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,5).getValues().forEach(function(r){
    var e=JSON.parse(r[3]);if(e.targets.indexOf(company)<0)return;
    if(!ttTagVisible_(e,company,u))return;
    // Raw source remains protected in the archive/history; return only view fields.
    delete e.raw;e.updatedAt=r[4] instanceof Date?r[4].getTime():Number(r[4])||0;events.push(e);
  });
  return {ok:true,events:events,lastImportAt:PropertiesService.getScriptProperties().getProperty('TIMETREE_LAST_IMPORT_AT')||null};
}
function hiCalendar_(body){var u=auth_(body,['Admin','Technician','Worker']);var result=timeTreeList_(u,'Hi Service',body);result.events=jobCompletionOverlay_(result.events,'Hi Service');return result;}

function ttCalendarWindow_(query){
  if(!query||(!query.from&&!query.to&&!query.bookingId))return null;
  if(query.bookingId){if(!/^tt:\d+:[A-Za-z0-9_-]+$/.test(String(query.bookingId)))throw Error('Invalid booking ID');return {bookingId:String(query.bookingId)};}
  var from=String(query.from||''),to=String(query.to||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to||!isFinite(Date.parse(from))||!isFinite(Date.parse(to))||Date.parse(to)-Date.parse(from)>370*86400000)throw Error('Calendar date range must be valid and at most 371 days');
  if(new Date(Date.parse(from)).toISOString().slice(0,10)!==from||new Date(Date.parse(to)).toISOString().slice(0,10)!==to)throw Error('Invalid calendar date');
  return {from:from,to:to,min:Date.parse(from)-86400000,max:Date.parse(to)+2*86400000};
}
function ttCalendarIndex_(){
  var props=PropertiesService.getScriptProperties(),ss=SpreadsheetApp.getActiveSpreadsheet(),rev=props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial';
  var name='TimeTreeCalendarIndex',index=ss.getSheetByName(name);
  if(index&&props.getProperty('TIMETREE_VIEW_INDEX_REV')===rev)return index;
  var lock=LockService.getUserLock();lock.waitLock(15000);
  try{
    rev=props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial';index=ss.getSheetByName(name);
    if(index&&props.getProperty('TIMETREE_VIEW_INDEX_REV')===rev)return index;
    var source=ss.getSheetByName(TT_EVENTS_),rows=source&&source.getLastRow()>1?source.getRange(2,1,source.getLastRow()-1,5).getValues():[];
    var views=rows.filter(function(r){return !!r[0];}).map(function(r){
      var e=JSON.parse(r[3]);delete e.raw;e.updatedAt=r[4] instanceof Date?r[4].getTime():Number(r[4])||0;
      return [String(r[0]),Number(e.startAt)||0,Number(e.endAt)||0,!!(e.recurrences&&e.recurrences.length),JSON.stringify(e)];
    });
    index=ttSheet_(name,['ID','Start ms','End ms','Recurring','View JSON']);
    var previous=index.getLastRow()-1;
    if(views.length){if(index.getMaxRows()<views.length+1)index.insertRowsAfter(index.getMaxRows(),views.length+1-index.getMaxRows());index.getRange(2,1,views.length,5).setValues(views);}
    if(previous>views.length)index.getRange(views.length+2,1,previous-views.length,5).clearContent();
    if((props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial')!==rev)throw Error('Calendar changed during indexing; retry once');
    props.setProperty('TIMETREE_VIEW_INDEX_REV',rev);return index;
  }finally{lock.releaseLock();}
}
function ttWindowList_(u,company,window){
  var sh=ttCalendarIndex_(),n=sh.getLastRow()-1,events=[],selected=[];
  if(n>0){
    if(window.bookingId){var found=sh.getRange(2,1,n,1).createTextFinder(window.bookingId).matchEntireCell(true).useRegularExpression(false).findNext();if(found)selected.push(found.getRow());}
    else sh.getRange(2,1,n,4).getValues().forEach(function(r,i){if(r[0]&&(r[3]===true||String(r[3])==='true'||Number(r[1])<=window.max&&Number(r[2])>=window.min))selected.push(i+2);});
    // Adjacent matching rows are read together. Unrelated booking JSON stays on the server.
    for(var i=0;i<selected.length;){var start=selected[i],count=1;while(i+count<selected.length&&selected[i+count]===start+count&&count<200)count++;
      sh.getRange(start,5,count,1).getValues().forEach(function(r){
        var e=JSON.parse(r[0]);
        if(!window.bookingId&&!(e.recurrences&&e.recurrences.length)&&(e.date>window.to||e.endDate<window.from))return;
        if(e.targets.indexOf(company)>=0&&ttTagVisible_(e,company,u))events.push(e);
      });i+=count;
    }
  }
  return {ok:true,events:events,lastImportAt:PropertiesService.getScriptProperties().getProperty('TIMETREE_LAST_IMPORT_AT')||null,from:window.from||null,to:window.to||null};
}

function ttTagKey_(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s*([/\-])\s*/g,'$1').replace(/\s+/g,' ');}
function ttEventTags_(e){return (Array.isArray(e.tags)&&e.tags.length?e.tags:[e.jobType||'']).map(function(t){return ttTagKey_(typeof t==='object'?t.name:t);});}
function ttTagVisible_(e,company,user){
  if(e.source!=='timetree')return true;
  var tags=ttEventTags_(e),flag=['flagship electric','jacobus'],hi=['allaistair-kai','allistair-kai','andre','freddie/andre'];
  var cross=company==='Hi Service'&&tags.indexOf('jacobus')>=0&&/(gas|regulator|lpg)/i.test([e.customer,e.notes].join(' '));
  var allowed=company==='Flagship Solar'?flag:company==='Hi Service'?hi:[];
  var matches=tags.filter(function(t){return allowed.indexOf(t)>=0;});
  if(!matches.length&&!cross)return false;
  if(cross)return !user||user.role==='Admin'||[user.name,user.username].some(function(n){return /^jacobus(?:\s|$)/i.test(String(n||'').trim());});
  if(!user||user.role==='Admin'||(company==='Hi Service'&&user.role!=='Worker'))return true;
  var names=[user.name,user.username].map(ttTagKey_).map(function(n){return n.split(/\s+/)[0];});
  if(company==='Flagship Solar')return matches.some(function(t){return t==='flagship electric'?names.some(function(n){return ['jacobus','frank','ian','sangwani','sangwannyasulu','michael'].indexOf(n)>=0;}):names.indexOf(t)>=0;});
  return matches.some(function(t){return t.split(/[\/\-]/).some(function(n){return names.indexOf(n)>=0||(n==='kai'&&names.indexOf('kia')>=0)||(n==='allaistair'&&names.indexOf('allistair')>=0);});});
}

