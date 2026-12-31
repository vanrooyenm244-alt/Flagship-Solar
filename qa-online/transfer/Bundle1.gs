// Context is per execution; public historical quotations explicitly select their original connection.
function qaOriginalGet_(e){var p=e&&e.parameter||{};if(typeof pcRouteCompany_!=='function')return platformLegacyGet_(e);if(String(p.state||'').indexOf('pc-')===0)return pcCallback_(p);if(p.code||p.action==='xeroCallback')return HtmlService.createHtmlOutput('<p>Legacy OAuth connection is protected. Start a new independent connection in Settings.</p>');return pcWithCompany_(pcRouteCompany_(p),function(){return platformLegacyGet_(e);});}
function qaOriginalPost_(e){var b={};try{b=JSON.parse(e&&e.postData&&e.postData.contents||'{}');}catch(ignore){}if(typeof pcRouteCompany_!=='function')return platformLegacyPost_(e);if(/^platform[A-Z]/.test(String(b.action||''))){try{return pcAction_(b);}catch(error){return out_({ok:false,error:String(error.message||error)});}}if(['xeroStart','xeroSetConfig'].includes(b.action))return out_({ok:false,error:'Shared R&D connection is protected. Use Platform Administration → Independent accounting connection.'});return pcWithCompany_(pcRouteCompany_(b),function(){return platformLegacyPost_(e);});}
/* New attendance routes delegate every unrelated action to the preserved live router. */
function platformLegacyGet_(e){
 var p=e&&e.parameter||{},body={user:p.user,pass:p.pass,action:p.action,company:p.company,id:p.id,from:p.from,to:p.to,bookingId:p.bookingId,jobNo:p.jobNo,kind:p.kind};
 try{
  if(p.action==='customerRequest'){try{return cjPage_(p.kind,p.company,p.token,p.qa,'',false);}catch(ignore){return HtmlService.createHtmlOutput('<p>Request unavailable. Please contact the office.</p>');}}
  if(p.action==='onlineBooking'){try{return obPage_(p.company,p.qa,'',false);}catch(ignore){return HtmlService.createHtmlOutput('<p>Online booking is unavailable. Please contact the office.</p>');}}
  if(p.action==='servicePortal'){try{return scHtml_(p.token,'');}catch(ignore){return HtmlService.createHtmlOutput('<p>This service link is unavailable. Contact the office.</p>');}}
  if(p.action==='quoteReview')return qaReview_(p.company,p.token);
  if(p.action==='quoteAcceptanceVersion')return out_({ok:true,version:QA_VERSION_});
  workCalendarPermissions_();
  if(p.action==='centralDraftList')return out_(crDraftList_(body));
  if(p.action==='centralDraftRead')return out_(crDraftRead_(body));
  if(p.action==='hiQuoteCatalog')return out_(hiQuoteCatalogRead_(body));
  if(p.action==='hiQuoteDraftList')return out_(hiQuoteDraftList_(body));
  if(p.action==='timeTreeGoogleStatus')return out_(ttGoogleAdminStatus_(body));
  if(p.action==='googleCalendarStatus')return out_(workGoogleStatus_(body));
  if(p.action==='quoteJob'||p.action==='hiQuoteJob')return out_(quoteJobRead_(body));
  if(p.action==='calendar'||p.action==='hiCalendar')return out_(workCalendarRead_(body));
  if(p.action==='timesheetAll'||p.action==='entries')return withTimesheetContext_(body.company||'Flagship Solar',function(){return attendanceLegacyGet_(e);});
  if(p.action==='attendanceRecords')return withTimesheetContext_(body.company||'Flagship Solar',function(){var result=tsRecords_(Object.assign({},body,p));if(result.admin)syncMonthlyOvertimeSafely_();return out_(result);});
  if(p.action==='attendanceHistory')return withTimesheetContext_(body.company||'Flagship Solar',function(){return out_(tsHistory_(Object.assign({},body,p)));});
  if(p.action==='timesheetPending')return withTimesheetContext_(body.company||'Flagship Solar',function(){return out_({ok:true,entries:tsPendingList_(auth_(body))});});
  if(p.action==='flagshipClockStatus')return out_(flagshipClockStatus_(body));
  if(p.action==='hiClockStatus')return withTimesheetContext_('Hi Service',function(){return out_(hiClockStatus_(body));});
  if(p.action==='poRecent')return out_(poRecent_(body));
  if(p.action==='hiXeroContacts'){auth_(body);return out_(xeroContacts_(p.q||''));}
  if(p.action==='hiXeroStatus'){auth_(body);var status=xeroStatus_();status.company='Hi Service';status.mode=typeof pcActive_==='function'&&pcActive_('Hi Service')!=='legacy'?'independent':'shared';return out_(status);}
 }catch(error){return out_({ok:false,error:String(error.message||error)});}
 return attendanceLegacyGet_(e);
}
function platformLegacyPost_(e){
 var form=e&&e.parameter||{};
 if(form.action==='customerRequestSubmit'){try{var request=cjSubmit_(form);return cjPage_(form.kind,form.company,form.token,form.qa,(request.duplicate?'Request already received. ':'')+'Reference: '+request.reference,true);}catch(error){try{return cjPage_(form.kind,form.company,form.token,form.qa,obPublicError_(error),false);}catch(ignore){return HtmlService.createHtmlOutput('<p>Request not submitted. Open the original link or contact the office.</p>');}}}
 if(form.action==='onlineBookingSubmit'){try{var req=obSubmit_(form);return obPage_(form.company,form.qa,'Reference: '+req.reference,true);}catch(error){try{return obPage_(form.company,form.qa,obPublicError_(error),false);}catch(ignore){return HtmlService.createHtmlOutput('<p>Request not submitted. Open the booking link again or contact the office.</p>');}}}
 if(form.action==='serviceBook'){try{var booking=scRequest_(form.token,form.assetId,form.day);return scHtml_(form.token,'Service request received. Reference: '+booking.reference+'. The office will confirm availability.');}catch(ignore){return HtmlService.createHtmlOutput('<p>Unable to receive the request. Check your access link and preferred date, or contact the office.</p>');}}
 if(form.action==='proposalLegacyConfirm'){
  if(form.confirmed!=='yes'||!String(form.name||'').trim())return HtmlService.createHtmlOutput('<p>Confirmation and your name are required.</p>');
  var legacy=qaLock_(function(){return proposalAccept_(form.token||'',form.name);});
  return HtmlService.createHtmlOutput('<h2>'+ (legacy.ok?'Proposal accepted':'Acceptance failed')+'</h2><p>'+escXeroHtml_(legacy.ok?'Your acceptance has been recorded. The office will process this previous proposal.':legacy.error)+'</p>');
 }
 var body={};try{body=JSON.parse(e&&e.postData&&e.postData.contents||'{}');}catch(ignore){return attendanceLegacyPost_(e);}
 try{
  if(body.action==='operationsReview')return out_(orBoard_(body));
  if(body.action==='operationsFollowup')return out_(orFollowup_(body));
  if(body.action==='operationsJobEconomics')return out_(orSaveCost_(body));
  if(body.action==='capacityBoard')return out_(capBoard_(body));
  if(body.action==='capacitySaveBlock')return out_(capSaveBlock_(body));
  if(body.action==='capacityRelease')return out_(capRelease_(body));
  if(body.action==='capacitySaveShift')return out_(capSaveShift_(body));
  if(body.action==='onlineBookingLink')return out_(obLink_(body));
  if(body.action==='onlineBookingInbox')return out_(obInbox_(body));
  if(body.action==='onlineBookingDay')return out_(obDay_(body));
  if(body.action==='onlineBookingClose')return out_(obClose_(body));
  if(body.action==='onlineBookingSchedule')return out_(obSchedule_(body));
  if(body.action==='serviceCentreVersion')return out_({ok:true,version:SC_VERSION_});
  if(body.action==='serviceCentreDashboard')return out_(scDashboard_(body));
  if(body.action==='serviceCentreAssetImportPreview')return out_(scAssetImport_(body,false));
  if(body.action==='serviceCentreAssetImport')return out_(scAssetImport_(body,true));
  if(body.action==='serviceCentreAssetSave')return out_(scAssetSave_(body));
  if(body.action==='serviceCentreRevoke')return out_(scRevoke_(body));
  if(body.action==='serviceCentreEnableReminders')return out_(scEnableReminders_(body));
  if(body.action==='serviceCentreReminderHandled')return out_(scReminderHandled_(body));
  if(body.action==='serviceCentreLink')return out_(scLink_(body));
  if(body.action==='serviceCentreSchedule')return out_(scSchedule_(body));
  if(body.action==='serviceCentreTechnicians')return out_(scTechnicians_(body));
  if(body.action==='serviceCentreRequestClose')return out_(scRequestClose_(body));
  // POST userAccess must see the same catalogue as GET and scheduling.
  if(body.action==='userAccess'){workCalendarPermissions_();return permissionGet_(body,body);}
  if(body.action==='hiRead')return hiReadPost_(body);
  if(body.action==='quoteAcceptanceVersion')return out_({ok:true,version:QA_VERSION_});
  if(body.action==='quoteAcceptanceHealth')return out_(qaHealth_(body));
  if(body.action==='quoteCustomerIssue')return out_(qaIssue_(body));
  if(body.action==='quoteCustomerStatus')return out_(qaStatus_(body));
  if(body.action==='quoteCustomerInbox')return out_(qaInbox_(body));
  workCalendarPermissions_();
  if(body.action==='centralDraftSave')return out_(crDraftSave_(body));
  if(body.action==='centralStorageHealth')return out_(crHealth_(body));
  if(body.action==='hiQuoteDraftSave')return out_(hiQuoteDraftSave_(body));
  if(body.action==='timeTreeGoogleStatus')return out_(ttGoogleAdminStatus_(body));
  if(body.action==='timeTreeGoogleReadSource'||body.action==='timeTreeGoogleSync')return out_(ttGoogleAdminAction_(body));
  if(body.action==='googleCalendarStatus')return out_(workGoogleStatus_(body));
  if(body.action==='calendarCancel'||body.action==='hiCalendarCancel')return out_(workGoogleCancel_(body));
  if(body.action==='quoteJob'||body.action==='hiQuoteJob')return out_(quoteJobRead_(body));
  if(body.action==='calendarCompletionSet')return out_(workCalendarCompletion_(body));
  if(body.action==='calendarTechnicians'||body.action==='hiCalendarTechnicians')return out_(workCalendarTechnicians_(body));
  if(body.action==='calendarNotifications'||body.action==='hiCalendarNotifications')return out_(workCalendarNotifications_(body));
  if(body.action==='calendarNotificationsAck'||body.action==='hiCalendarNotificationsAck')return out_(workCalendarNotificationsAck_(body));
  if(body.action==='scheduleJob'||body.action==='hiScheduleJob')return out_(workCalendarSave_(body));
  if(body.action==='calendar'||body.action==='hiCalendar')return out_(workCalendarRead_(body));
  if(body.action==='attendanceManage')return withTimesheetContext_(body.company||'Flagship Solar',function(){return out_(tsManage_(body));});
  if(body.action==='timesheetReview')return withTimesheetContext_(body.company||'Flagship Solar',function(){return out_(tsReview_(auth_(body),body));});
  if(body.action==='timesheets')return withTimesheetContext_(body.company||'Flagship Solar',function(){return out_(tsStage_(auth_(body),body.rows||[]));});
  if(body.action==='flagshipClockAction')return withTimesheetContext_('Flagship Solar',function(){return out_(flagshipClockAction_(body));});
  if(body.action==='hiClockAction')return withTimesheetContext_('Hi Service',function(){return out_(hiClockAction_(body));});
  if(body.action==='timesheetDelete'){auth_(body);return out_({ok:false,error:'Use Attendance review to cancel an incorrect entry with a reason.'});}
 }catch(error){return out_({ok:false,error:String(error.message||error)});}
 return attendanceLegacyPost_(e);
}





/* Credential-free URL for Hi Service reads. Never forward OAuth or mutation actions. */
function hiReadPost_(body){
 var allowed=['userAccess','userPermissions','me','workers','entries','timesheetAll','attendanceHistory','attendanceRecords','timesheetPending','hiClockStatus','hiStock','hiStockReport','hiXeroContacts','hiXeroStatus','hiQuoteCatalog','hiQuoteDraftList','hiCalendar','calendar','googleCalendarStatus','timeTreeGoogleStatus','hiCalendarAddressSearch','calendarAddressSearch','jobCards','hiTimeTreePhotos','quoteJob','hiQuoteJob','poRecent','xeroContacts','xeroItems','xeroStatus','prices','centralDraftList','centralDraftRead','users'];
 var a=String(body.readAction||'');if(allowed.indexOf(a)<0)throw Error('Read route not allowed: '+a);
 var p=Object.assign(Object.create(null),body.params||{});['action','user','pass','company','code','state','token','error'].forEach(function(k){delete p[k];});
 p.action=a;p.user=body.user;p.pass=body.pass;p.company='Hi Service';if(p.refresh!=null)p.refresh=String(p.refresh);
 return doGet({parameter:p});
}


/* Shared capacity register. No changes to Google Calendar or existing bookings.
 * Known calendar load plus explicit temporary work reservations. QA uses a separate scope. */
var CAP_VERSION_='capacity-v1',CAP_BLOCKS_='CapacityWork',CAP_SHIFTS_='CapacityShift';
function capRange_(from,to){from=scDay_(from);to=scDay_(to||from);var n=scDays_(from,to);if(n<0||n>13)throw Error('Select a range of 1–14 days.');return {from:from,to:to,days:Array.from({length:n+1},function(_,i){return new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10);})};}
function capClock_(v){if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v||'')))throw Error('Use valid 24-hour times.');return String(v);}
function capMinute_(v){var p=v.split(':');return Number(p[0])*60+Number(p[1]);}
function capAdmin_(b){var a=scAdmin_(b);workCalendarPermissions_();if(!permissionAllowed_(a.user,scCompany_(b),'calendar.edit'))throw Error('Calendar scheduling permission required');return a;}
function capRoster_(b){return scTechnicians_(b).technicians||[];}
function capIds_(b,ids){if(!Array.isArray(ids)||!ids.length||ids.length>15)throw Error('Select at least one technician.');var roster=capRoster_(b),out=[];ids.forEach(function(i){var t=roster.find(function(x){return String(x.username).toLowerCase()===String(i).toLowerCase();});if(!t)throw Error('Technician unavailable');if(!out.includes(t.username))out.push(t.username);});return out.sort();}
function capBlocks_(book,company,from,to){return scRows_(book,CAP_BLOCKS_,company).filter(function(x){return x.data.status==='active'&&x.data.date<=to&&x.data.endDate>=from;}).map(function(x){var d=x.data;return {id:x.id,company:company.replace(/^QA /,''),date:d.date,endDate:d.endDate,startTime:d.startTime,endTime:d.endTime,assignedUsernames:d.assignedUsernames,allDay:false,source:'capacity',kind:d.kind,title:d.title};});}
function capSaveBlock_(b){
 var a=capAdmin_(b),w=b.work||{},id=scText_(w.id,100),range=capRange_(w.date,w.endDate),start=capClock_(w.startTime),end=capClock_(w.endTime),title=scText_(w.title,250),kind=String(w.kind||''),ids=capIds_(b,w.assignedUsernames);
 if(!/^cap-[a-zA-Z0-9-]{12,80}$/.test(id)||!title||!['unplanned','overrun','travel','leave'].includes(kind)||range.from===range.to&&start>=end||range.to<scToday_())throw Error('Enter a valid active work reservation.');
 return scLock_(function(){var book=scBook_(true),old=scRows_(book,CAP_BLOCKS_,a.company).find(function(r){return r.id===id;});var payload={date:range.from,endDate:range.to,startTime:start,endTime:end,title:title,kind:kind,assignedUsernames:ids};if(old){var prior={};Object.keys(payload).forEach(function(k){prior[k]=old.data[k];});if(old.data.status==='active'&&JSON.stringify(prior)===JSON.stringify(payload))return {ok:true,id:id,unchanged:true};throw Error('Reservation already exists. Release it before creating a replacement.');}
 scPut_(book,CAP_BLOCKS_,a.company,id,Object.assign(payload,{status:'active',createdBy:a.user.username,createdAt:new Date().toISOString()}));return {ok:true,id:id};});
}
function capRelease_(b){var a=capAdmin_(b),reason=scText_(b.reason,250);if(!reason)throw Error('Enter a release reason.');return scLock_(function(){var book=scBook_(false),row=scRows_(book,CAP_BLOCKS_,a.company).find(function(x){return x.id===b.id&&x.data.status==='active';});if(!row)throw Error('Active reservation unavailable');row.data.status='released';row.data.releasedBy=a.user.username;row.data.releasedAt=new Date().toISOString();row.data.releaseReason=reason;scPut_(book,CAP_BLOCKS_,a.company,row.id,row.data);return {ok:true};});}
function capSaveShift_(b){var a=capAdmin_(b),id=capIds_(b,[b.username])[0],s=b.shift||{},start=capClock_(s.start),end=capClock_(s.end),days=Array.isArray(s.days)?s.days.map(Number):[],br=Number(s.breakMinutes);if(start>=end||!days.length||days.some(function(x){return !Number.isInteger(x)||x<0||x>6;})||!Number.isInteger(br)||br<0||br>=capMinute_(end)-capMinute_(start))throw Error('Choose valid working days, hours and break minutes.');return scLock_(function(){scPut_(scBook_(true),CAP_SHIFTS_,a.company,id,{start:start,end:end,days:Array.from(new Set(days)).sort(),breakMinutes:br,updatedBy:a.user.username,updatedAt:new Date().toISOString()});return {ok:true};});}
function capEventPart_(e,day){if(e.date>day||(e.endDate||e.date)<day)return null;var start,end;try{start=e.allDay||!e.startTime||e.date<day?0:capMinute_(capClock_(e.startTime));end=e.allDay||!e.endTime||(e.endDate||e.date)>day?1440:capMinute_(capClock_(e.endTime));}catch(ignore){return [0,1440];}if(end<=start)return null;return [start,end];}
function capUnion_(parts){var sorted=parts.slice().sort(function(a,b){return a[0]-b[0]||a[1]-b[1];}),covered=0,max=-1,total=0;sorted.forEach(function(x){total+=x[1]-x[0];covered+=Math.max(0,x[1]-Math.max(max,x[0]));max=Math.max(max,x[1]);});return {covered:covered,overlap:total-covered};}
function capCalculate_(range,roster,shifts,events,warnings){
 var rows=[],unknown=[],seen={};events=events.filter(function(e){var key=JSON.stringify([e.company,e.id,e.date,e.endDate,e.startTime,e.endTime]);if(seen[key])return false;seen[key]=true;return true;});
 range.days.forEach(function(day){var active=events.filter(function(e){return capEventPart_(e,day);}),unassigned=active.filter(function(e){return !(e.assignedUsernames||[]).some(function(u){return roster.some(function(t){return String(u).toLowerCase()===String(t.username).toLowerCase();});});}).length;unknown.push({date:day,unassigned:unassigned});
 roster.forEach(function(t){var key=String(t.username).toLowerCase(),shift=shifts[t.username],mine=active.filter(function(e){return (e.assignedUsernames||[]).some(function(u){return String(u).toLowerCase()===key;});}),parts=mine.map(function(e){return capEventPart_(e,day);}),union=capUnion_(parts),working=shift&&shift.days.includes(new Date(day+'T00:00:00Z').getUTCDay()),capacity=shift?(working?capMinute_(shift.end)-capMinute_(shift.start)-shift.breakMinutes:0):null,inside=working?parts.map(function(p){return [Math.max(p[0],capMinute_(shift.start)),Math.min(p[1],capMinute_(shift.end))];}).filter(function(p){return p[1]>p[0];}):[],used=capUnion_(inside).covered,available=capacity===null||warnings.length||unassigned?null:Math.max(0,capacity-used);
 rows.push({date:day,username:t.username,name:t.name,capacityMinutes:capacity,bookedMinutes:union.covered,overlapMinutes:union.overlap,availableMinutes:available,workBlocks:mine.filter(function(e){return e.source==='capacity';}).length,configured:!!shift,outsideShiftMinutes:shift?Math.max(0,union.covered-used):null});});});return {rows:rows,unknown:unknown};
}
function capBoard_(b){var a=capAdmin_(b),range=capRange_(b.from,b.to),roster=capRoster_(b),book=scBook_(false),shifts={},warnings=[];scRows_(book,CAP_SHIFTS_,a.company).forEach(function(x){shifts[x.id]=x.data;});var day=obDay_(Object.assign({},b,{date:range.from,endDate:range.to}));warnings=day.warnings||[];if(b.testMode===true)warnings=[];var results=capCalculate_(range,roster,shifts,day.knownEvents||[],warnings);return Object.assign({ok:true,version:CAP_VERSION_,company:a.company,range:range,roster:roster,shifts:shifts,warnings:warnings,blocks:capBlocks_(book,a.company,range.from,range.to)},results);}


/* Private central operational data. Business rows are never modified by storage diagnostics.
 * The index points to immutable, bounded JSON chunks; a failed write cannot replace a valid revision. */
var CR_BOOK_PROP_='FLAGSHIP_CENTRAL_RECORDS_BOOK_V1';
var CR_KINDS_={inspection:'inspections.view',proposal:'proposals.view',quote:'quotes.view',jobcard:'job_cards.edit'};
function crUser_(body,kind){
 var u=auth_(body);if(!CR_KINDS_[kind]||!permissionAllowed_(u,'Flagship Solar',CR_KINDS_[kind]))throw Error('Central record permission required.');
 return u;
}
function crBook_(create){
 var p=PropertiesService.getScriptProperties(),id=p.getProperty(CR_BOOK_PROP_);
 if(!id&&create){var book=qaSheets_.create('Flagship Solar - Central Inspections & Drafts');id=book.getId();p.setProperty(CR_BOOK_PROP_,id);}
 return id?qaSheets_.openById(id):null;
}
function crSheet_(book,name,headers){
 var sh=book.getSheetByName(name)||book.insertSheet(name);
 if(!sh.getLastRow())sh.getRange(1,1,1,headers.length).setValues([headers]);
 var actual=sh.getRange(1,1,1,headers.length).getValues()[0];
 if(headers.some(function(x,i){return x!==actual[i];}))throw Error('Central records schema mismatch: '+name);
 return sh;
}
function crIndex_(b){return crSheet_(b,'Records',['Kind','ID','Owner','Title','Updated','Revision','Chunk start','Chunk count','Write ID']);}
function crChunks_(b){return crSheet_(b,'Payloads',['Revision','Part','JSON segment']);}
function crInit_(b){crIndex_(b);crChunks_(b);}
function crFind_(sh,kind,id){
 var n=sh.getLastRow();if(n<2)return null;
 var rows=sh.getRange(2,1,n-1,9).getValues();
 for(var i=0;i<rows.length;i++)if(rows[i][0]===kind&&String(rows[i][1])===id)return {row:i+2,values:rows[i]};return null;
}
function crKey_(id){id=String(id||'');if(!/^[A-Za-z0-9:_-]{1,180}$/.test(id))throw Error('Invalid record identity.');return id;}
function crSame_(x,y){return String(x||'').toLowerCase()===String(y||'').toLowerCase();}
function crCan_(u,r){return u.role==='Admin'||crSame_(r[2],u.username);}
function crSafe_(v){v=String(v||'');return /^[=+\-@]/.test(v)?"'"+v:v;}
function crSplit_(s){var out=[];for(var i=0;i<s.length;){var end=Math.min(i+38000,s.length);if(end<s.length&&/[\uD800-\uDBFF]/.test(s.charAt(end-1)))end--;out.push(s.slice(i,end));i=end;}return out;}
function crAppend_(b,record){
 var text=JSON.stringify(record);if(text.length>8000000)throw Error('Record exceeds 8 MB. Keep the local copy and reduce photo sizes before retrying.');
 var rev=Utilities.getUuid(),sh=crChunks_(b),segments=crSplit_(text),at=sh.getLastRow()+1,end=at+segments.length-1;
 if(sh.getMaxRows()<end)sh.insertRowsAfter(sh.getMaxRows(),end-sh.getMaxRows());
 sh.getRange(at,1,segments.length,3).setValues(segments.map(function(s,i){return [rev,i,'J'+s];}));
 return {rev:rev,start:at,count:segments.length};
}
function crRead_(b,ref){
 var start=Number(ref.start),count=Number(ref.count),rev=String(ref.rev);
 if(!Number.isInteger(start)||start<2||!Number.isInteger(count)||count<1||count>220)throw Error('Invalid central payload pointer.');
 var sh=crChunks_(b),rows=sh.getRange(start,1,count,3).getValues();
 if(rows.some(function(r,i){return String(r[0])!==rev||Number(r[1])!==i||String(r[2]).charAt(0)!=='J';}))throw Error('Central record is incomplete; local data retained.');
 return JSON.parse(rows.map(function(r){return String(r[2]).slice(1);}).join(''));
}
function crDraftSave_(body){
 var kind=String(body.kind||''),u=crUser_(body,kind);if(kind==='jobcard')throw Error('Use Job Card submit.');
 var d=body.record||{},id=crKey_(d.id),writeId=crKey_(body.writeId),base=String(body.baseRev||'');
 if(!d.data||typeof d.data!=='object'||Array.isArray(d.data)||String(d.title||'').length>300)throw Error('Record details invalid.');
 var lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
 var b=crBook_(false);if(!b)throw Error('Central records not initialised. Ask an administrator to run Storage check.');
 var sh=crIndex_(b),old=crFind_(sh,kind,id),r=old&&old.values;
 if(r&&!crCan_(u,r))throw Error('This record belongs to another user.');
 if(r&&r[8]===writeId)return {ok:true,id:id,revision:r[5],owner:r[2],updated:r[4]};
 if((r?String(r[5]):'')!==base)throw Error('Central version changed. The local work was retained; open the latest central record before saving again.');
 var ref=crAppend_(b,{id:id,title:String(d.title||'Untitled'),data:d.data}),updated=new Date(),owner=r?r[2]:u.username;
 var row=[kind,id,owner,crSafe_(d.title||'Untitled'),updated,ref.rev,ref.start,ref.count,writeId];
 if(old)sh.getRange(old.row,1,1,9).setValues([row]);else sh.appendRow(row);
 return {ok:true,id:id,revision:ref.rev,owner:owner,updated:updated};}finally{lock.releaseLock();}
}
function crDraftList_(body){
 var kind=String(body.kind||''),u=crUser_(body,kind);if(kind==='jobcard')throw Error('Use Job Cards list.');
 var b=crBook_(false);if(!b)return {ok:true,ready:false,records:[]};
 var sh=crIndex_(b),n=sh.getLastRow(),rows=n>1?sh.getRange(2,1,n-1,9).getValues():[];
 return {ok:true,ready:true,records:rows.filter(function(r){return r[0]===kind&&crCan_(u,r);}).map(function(r){return {id:r[1],owner:r[2],title:r[3],updated:r[4],revision:r[5]};}).reverse()};
}
function crDraftRead_(body){
 var kind=String(body.kind||''),u=crUser_(body,kind);if(kind==='jobcard')throw Error('Use Job Cards read.');
 var b=crBook_(false);if(!b)throw Error('Central records not initialised.');
 var entry=crFind_(crIndex_(b),kind,crKey_(body.id)),r=entry&&entry.values;
 if(!r||!crCan_(u,r))throw Error('Record unavailable.');
 var d=crRead_(b,{rev:r[5],start:r[6],count:r[7]});return {ok:true,record:d,revision:r[5],owner:r[2],updated:r[4]};
}
function crJobHasPhoto_(j){
 var found=false;function walk(v){if(found||!v||typeof v!=='object')return;Object.keys(v).forEach(function(k){var x=v[k];if((k==='img'||k==='signature')&&typeof x==='string'&&/^data:image\//.test(x))found=true;else walk(x);});}walk(j);return found;
}
function crJobSummary_(j){
 function strip(v){if(!v||typeof v!=='object')return v;if(Array.isArray(v))return v.map(strip);var o={};Object.keys(v).forEach(function(k){if(k!=='img'&&k!=='signature'&&k!=='localImg')o[k]=strip(v[k]);});return o;}
 var d=strip(j);d.centralPhotoPayload=true;return d;
}
function crJobEncode_(j){
 var json=JSON.stringify(j);
 if(json.length<=42000&&!crJobHasPhoto_(j))return json;
 var b=crBook_(false);if(!b)throw Error('Central photos not initialised. Ask an administrator to run Storage check. Photos remain saved locally.');
 var ref=crAppend_(b,j),summary=crJobSummary_(j);
 if(JSON.stringify(summary).length>37000)summary={id:j.id,number:j.number,customer:j.customer,site:j.site,date:j.date,technicians:j.technicians,types:j.types,sections:{},status:j.status,company:j.company,updated:j.updated,centralPhotoPayload:true};
 return JSON.stringify({centralPayload:ref,summary:summary});
}
function crJobDecode_(value,full){
 var d;try{d=JSON.parse(String(value||'{}'));}catch(ignore){return {};}
 if(!d.centralPayload)return d;
 if(!full)return d.summary||{};
 var b=crBook_(false);if(!b)throw Error('Central photo storage unavailable.');
 return crRead_(b,d.centralPayload);
}
/* Admin-only: provision new private books, check actual write/read permission in each
 * dedicated destination without writing into business tables. Repeat replaces one test cell. */
function crHealth_(body){
 var u=auth_(body,['Admin']);if(u.role!=='Admin')throw Error('Administrator required.');
 var lock=LockService.getScriptLock();lock.waitLock(30000);try{
 var results=[],checks=[
 ['Flagship stock',function(){return flagshipStockSpreadsheet_();},['Stock','Stock_Counts']],
 ['Hi Service stock',function(){return hiTargetSpreadsheet_(HI_STOCK_SHEET);},[HI_STOCK_SHEET,HI_COUNT_SHEET,HI_MOVE_SHEET]],
 ['Flagship timesheets',function(){return timesheetSpreadsheet_('Flagship Solar');},['Timesheets','Timesheet Approvals','Timesheet Audit']],
 ['Hi Service timesheets',function(){return timesheetSpreadsheet_('Hi Service');},['Timesheets','Timesheet Approvals','Timesheet Audit']],
 ['Prices',function(){return configuredSheetBook_('Prices');},['Prices','PriceUpdates']],
 ['Users & Permissions',function(){return configuredSheetBook_('Users');},['Users','Workers','UserPermissions']],
 ['Purchase orders',function(){return configuredSheetBook_('PurchaseOrders');},['PurchaseOrders']],
 ['Job Cards',function(){return configuredSheetBook_('JobCards');},['JobCards']],
 ['Proposals',function(){return configuredSheetBook_('Proposals');},['Proposals']],
 ['Audit',function(){return configuredSheetBook_('Log');},['Log']],
 ['Calendar & TimeTree',function(){return flagshipCalendarSpreadsheet_();},['Calendar','ScheduledJobs','TimeTreeEvents','TimeTreeGoogleSync']],
 ['Job completion',function(){return qaSheets_.openById(JOB_COMPLETION_SPREADSHEET_ID_);},['Job Completion Log']],
 ['Flagship central drafts & photos',function(){var b=crBook_(true);crInit_(b);var fixture={data:'APP HEALTH ONLY '+new Array(100001).join('x')+'☀️'};var ref=crAppend_(b,fixture);if(crRead_(b,ref).data!==fixture.data)throw Error('Large payload readback mismatch');var chunks=crChunks_(b);if(chunks.getLastRow()===ref.start+ref.count-1)chunks.deleteRows(ref.start,ref.count);return b;},['Records','Payloads']],
 ['Hi Service quotes',function(){var b=hiQuoteBook_(u,true);hiQuoteInit_(b);return b;},['Price List','Quote Drafts']]
 ];
 if(body.checkIndex!==undefined){var i=Number(body.checkIndex);if(!Number.isInteger(i)||i<0||i>=checks.length)throw Error('Invalid diagnostic check');checks=[checks[i]];}
 checks.forEach(function(c){try{var b=c[1]();c[2].forEach(function(n){if(!b.getSheetByName(n))throw Error('Missing tab '+n);});
 var sh=b.getSheetByName('_App Health')||b.insertSheet('_App Health'),nonce=Utilities.getUuid();
 // The reserved diagnostic tab holds only a single non-business test row.
 var last=sh.getRange(1,1,1,3);last.setValues([['APP_STORAGE_CHECK',nonce,new Date()]]);qaSheets_.flush();
 if(String(sh.getRange(1,2).getValue())!==nonce)throw Error('Write readback mismatch');
 if(typeof sh.hideSheet==='function')sh.hideSheet();
 results.push({name:c[0],ok:true,workbook:b.getName()});
 }catch(e){results.push({name:c[0],ok:false,error:String(e.message||e)});}});
 return {ok:true,results:results};}finally{lock.releaseLock();}
}
