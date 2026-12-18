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
// The complete TimeTreeEvents table was copied and verified before deployment.
// Prefer it for new reads and writes; the original workbook remains an untouched archive.
function ttMirrorBook_(){
  if(typeof flagshipCalendarSpreadsheet_==='function'){
    var book=flagshipCalendarSpreadsheet_();
    if(book&&book.getSheetByName(TT_EVENTS_)){var p=PropertiesService.getScriptProperties();if(p.getProperty('TT_MIRROR_MIGRATED')!=='1')p.setProperty('TT_MIRROR_MIGRATED','1');return book;}
    if(PropertiesService.getScriptProperties().getProperty('TT_MIRROR_MIGRATED')==='1')throw Error('Dedicated TimeTree mirror unavailable; legacy archive protected.');
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}
function ttEventSheet_(){return ttMirrorBook_().getSheetByName(TT_EVENTS_);}
function ttEventRecord_(id){
  var sh=ttEventSheet_();if(!sh||sh.getLastRow()<2)return null;
  var f=sh.getRange(2,1,sh.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).useRegularExpression(false).findNext();
  return f?JSON.parse(String(sh.getRange(f.getRow(),4).getValue()||'{}')):null;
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
  var plan=events.map(function(e){var json=ttValidate_(e,allowed);if(seen[e.id])throw Error('Duplicate source identity in batch');seen[e.id]=true;return {e:e,json:json};});
  if(!plan.length){props.setProperty('TIMETREE_LAST_IMPORT_AT',new Date().toISOString());return {ok:true,acceptedIds:[],changed:0};}
  var book=ttMirrorBook_(),sh=ttSheet_(TT_EVENTS_,['ID','Source updated ms','Digest','Data JSON','Mirrored at'],book),history=ttSheet_(TT_HISTORY_,['Recorded at','ID','Source updated ms','Digest','Data JSON','Request ID'],book);
  var index=Object.create(null),byId=Object.create(null),last=sh.getLastRow(),large=plan.length>200;
  plan.forEach(function(p){byId[p.e.id]=p;});
  // Large full reconciliations mostly contain unchanged bookings. Compare exact
  // JSON in bounded reads, instead of performing thousands of remote digests.
  var step=large?500:Math.max(1,last-1);
  for(var at=2;at<=last;at+=step){
    sh.getRange(at,1,Math.min(step,last-at+1),large?4:3).getValues().forEach(function(r,i){
      if(index[r[0]])throw Error('Duplicate mirror row; no records overwritten');
      index[r[0]]={row:at+i,values:r.slice(0,3),same:large&&byId[r[0]]&&String(r[3])===byId[r[0]].json};
    });
  }
  var accepted=[],changed=0,now=new Date(),revisions=[],updates=[],inserts=[];
  plan.forEach(function(p){var old=index[p.e.id];if(old&&(Number(old.values[1])>Number(p.e.sourceUpdatedAt)||old.same)){accepted.push(p.e.id);return;}
    p.digest=ttDigest_(p.json);if(old&&old.values[2]===p.digest){accepted.push(p.e.id);return;}
    // Write the full new revision first. Retrying a failed write cannot lose its history.
    // The prior revision already exists in append-only history from its initial import.
    revisions.push([now,p.e.id,p.e.sourceUpdatedAt,p.digest,p.json,requestId]);
    var data=[p.e.id,p.e.sourceUpdatedAt,p.digest,p.json,now];
    if(old)updates.push({row:old.row,values:data});else inserts.push(data);
    accepted.push(p.e.id);changed++;
  });
  ttAppendRows_(history,revisions);
  // Dedicated mirror table only; keep every existing row, including unseen bookings.
  if(changed){
    // Invalidate the read index before modifying the mirror. A failed partial
    // write must never make an outdated index appear current.
    props.setProperty('TIMETREE_VIEW_SOURCE_REV',Utilities.getUuid());
    // Write only changed rows rather than rewriting thousands of historical JSON cells.
    updates.sort(function(a,b){return a.row-b.row;});
    for(var i=0;i<updates.length;){var at=updates[i].row,block=[updates[i++].values];while(i<updates.length&&updates[i].row===at+block.length)block.push(updates[i++].values);sh.getRange(at,1,block.length,5).setValues(block);}
    ttAppendRows_(sh,inserts);
  }
  props.setProperty('TIMETREE_LAST_IMPORT_AT',now.toISOString());
  return {ok:true,acceptedIds:accepted,changed:changed};
}
function timeTreeList_(u,company,query){
  var window=ttCalendarWindow_(query);
  if(window){
    var index=ttCalendarIndex_();
    if(index)return ttWindowList_(u,company,window,index);
  }
  var sh=ttEventSheet_(),events=[];
  var last=sh?sh.getLastRow():0,start=2;
  if(window&&window.bookingId&&last>1){
    start=workCalendarBookingRow_(sh,window.bookingId);
    last=start;
  }
  // The archive is readable even when Sheets cannot expand or rewrite its index.
  for(var row=start;row>=2&&row<=last;row+=200){
    sh.getRange(row,1,Math.min(200,last-row+1),5).getValues().forEach(function(r){
      if(!r[0])return;
      var e=JSON.parse(r[3]);
      if(window&&!window.bookingId&&!(e.recurrences&&e.recurrences.length)&&(e.date>window.to||e.endDate<window.from))return;
      if(e.targets.indexOf(company)<0||!ttTagVisible_(e,company,u))return;
      delete e.raw;
      e.updatedAt=r[4] instanceof Date?r[4].getTime():Number(r[4])||0;
      events.push(e);
    });
  }
  return {ok:true,events:events,lastImportAt:PropertiesService.getScriptProperties().getProperty('TIMETREE_LAST_IMPORT_AT')||null,from:window&&window.from||null,to:window&&window.to||null};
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
  var props=PropertiesService.getScriptProperties(),rev=props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial';
  if(props.getProperty('TIMETREE_VIEW_INDEX_REV')!==rev)return null;
  return ttMirrorBook_().getSheetByName('TimeTreeCalendarIndex');
}
function ttWindowList_(u,company,window,sh){
  var n=sh.getLastRow()-1,events=[],selected=[];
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

