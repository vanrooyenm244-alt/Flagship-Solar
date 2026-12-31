// Only valid in the newly created private standalone script. NEVER deploy to production.
var QA_SCRIPT_ID_='__QA_SCRIPT_ID__';
var QA_PREFIX_='QA-FHS-20261231-';
var qaDisabled_=Object.freeze({});
function qaGuard_(){
 if(ScriptApp.getScriptId()!==QA_SCRIPT_ID_)throw Error('Wrong project — refused.');
 var p=PropertiesService.getScriptProperties().getProperties();
 if(Object.keys(p).some(function(k){return /^(XERO_|SUPABASE_|TIMETREE_|WORK_GOOGLE_|GOOGLE_|TT_SESSION|PC_ACTIVE_|PC_CONN_)/.test(k);}))throw Error('External configuration not allowed in QA.');
}
function qaIsolatedBook_(key,create){
 qaGuard_();if(['SHARED','FLAGSHIP','HI','RESTORE'].indexOf(key)<0)throw Error('Unknown QA book.');
 var p=PropertiesService.getScriptProperties(),k='QA_BOOK_'+key,id=p.getProperty(k),name=QA_PREFIX_+key;
 if(!id&&create){var b=SpreadsheetApp.create(name);id=b.getId();p.setProperty(k,id);}
 if(!id)throw Error('QA book not initialized: '+key);
 var book=SpreadsheetApp.openById(id);if(book.getId()!==id||book.getName()!==name)throw Error('QA book identity mismatch.');
 return book;
}
function qaOpen_(id){
 qaGuard_();var a={};
 a[TIMESHEET_BOOK_IDS_['Flagship Solar']]='FLAGSHIP';a[TIMESHEET_BOOK_IDS_['Hi Service']]='HI';
 [PRICE_BOOK_ID_,ADMIN_BOOK_ID_,PO_BOOK_ID_,AUDIT_BOOK_ID_,OPERATIONAL_BOOK_IDS_.JobCards,OPERATIONAL_BOOK_IDS_.Proposals,FLAGSHIP_CALENDAR_WORKBOOK_ID_,JOB_COMPLETION_SPREADSHEET_ID_].forEach(function(k){a[k]='SHARED';});
 a[FLAGSHIP_STOCK_SPREADSHEET_ID_]='FLAGSHIP';
 Object.keys(HI_MIGRATION_TARGETS_).forEach(function(k){a[HI_MIGRATION_TARGETS_[k]]='HI';});
 var p=PropertiesService.getScriptProperties();
 ['SHARED','FLAGSHIP','HI','RESTORE'].forEach(function(k){var v=p.getProperty('QA_BOOK_'+k);if(v)a[v]=k;});
 if(!Object.prototype.hasOwnProperty.call(a,id))throw Error('QA refused unknown spreadsheet');
 return qaIsolatedBook_(a[id],false);
}
var qaSheets_=Object.freeze({openById:qaOpen_,getActiveSpreadsheet:function(){return qaIsolatedBook_('SHARED',false);},flush:function(){qaGuard_();SpreadsheetApp.flush();}});
var qaScript_=Object.freeze({getService:function(){return {getUrl:function(){return ScriptApp.getService().getUrl()||'https://qa.invalid/exec';}};}});
function qaHeader_(book,name,headers){var s=book.getSheetByName(name)||book.insertSheet(name);if(!s.getLastRow())s.getRange(1,1,1,headers.length).setValues([headers]);else if(JSON.stringify(s.getRange(1,1,1,headers.length).getValues()[0])!==JSON.stringify(headers))throw Error('QA schema mismatch: '+name);return s;}
function qaInitialize_(){
 qaGuard_();var shared=qaIsolatedBook_('SHARED',true),fs=qaIsolatedBook_('FLAGSHIP',true),hs=qaIsolatedBook_('HI',true);
 Object.keys(SHEETS).forEach(function(n){qaHeader_(n==='Timesheets'?fs:shared,n,SHEETS[n]);});
 qaHeader_(hs,'Timesheets',SHEETS.Timesheets);
 qaHeader_(shared,'UserPermissions',['Username','Company','Permissions JSON','Updated','By']);
 qaHeader_(shared,'PurchaseOrders',['Client Key','PO ID','PO Number','Supplier','Job','Created By','Created At','Status','Company']);
 qaHeader_(shared,'TimeTreeEvents',['ID','Date','Status','Payload','Updated']);
 qaHeader_(fs,'Stock',STOCK_HEAD);
 qaHeader_(hs,HI_STOCK_SHEET,HI_STOCK_HEAD);
 qaHeader_(hs,HI_COUNT_SHEET,['Timestamp','User','Location','Code','Description','Count']);
 qaHeader_(hs,HI_MOVE_SHEET,['Timestamp','User','Type','From','To','Code','Description','Qty','Reason','Reference']);
 PropertiesService.getScriptProperties().setProperty(CR_BOOK_PROP_,shared.getId());crInit_(shared);
 return {shared:shared.getId(),flagship:fs.getId(),hi:hs.getId()};
}
function qaCall_(method,body){
 qaGuard_();var allowed=['me','login','jobCardSave','jobCards','jobCardDelete','timesheets','timesheetReview','stockTransfer','hiStockTransfer','stock','hiStock','userAccess','users','centralDraftSave','centralDraftList','centralDraftGet','proposalPublish','proposalView','proposalAccept'];
 if(allowed.indexOf(body.action)<0||body.code||body.state||body.connectorToken)throw Error('QA route blocked.');
 var v=method==='GET'?qaOriginalGet_({parameter:body}):qaOriginalPost_({postData:{contents:JSON.stringify(body)}});
 return JSON.parse(v.getContent());
}
function runIsolatedQA(){
 var ids=qaInitialize_(),shared=qaIsolatedBook_('SHARED',false),fs=qaIsolatedBook_('FLAGSHIP',false),hs=qaIsolatedBook_('HI',false);
 var key='qa'+Utilities.getUuid().replace(/-/g,'').slice(0,12),worker=key+' worker',pw=Utilities.getUuid(),admin=key;
 var users=shared.getSheetByName('Users');users.appendRow([admin,'QA Admin '+key,'Admin','Active',hash_(admin,pw),new Date(),'']);users.appendRow([key+'w',worker,'Worker','Active',hash_(key+'w',pw),new Date(),'']);
 shared.getSheetByName('Workers').appendRow([worker,'Yes',new Date()]);
 var r=[],start=Date.now();
 function check(label,fn){var t=Date.now();try{var d=fn();r.push({test:label,pass:true,ms:Date.now()-t,evidence:d||null});}catch(e){r.push({test:label,pass:false,ms:Date.now()-t,error:String(e.message||e)});}}
 function expect(ok,msg){if(!ok)throw Error(msg||'Assertion failed');}
 function call(method,company,body,username){return qaCall_(method,Object.assign({company:company,user:username||admin,pass:pw},body));}
 var today='2026-09-24',fsCard={id:key+'-fs',number:key+'-fs',company:'Flagship Solar',customer:'QA Synthetic',site:'QA Site',date:today,technicians:worker,status:'SUBMITTED',types:['custom'],sections:{}};
 var bid='tt:90001:'+key,hiCard=Object.assign({},fsCard,{id:'hi:'+bid,number:'hi:'+bid,company:'Hi Service',sourceBookingId:bid});
 shared.getSheetByName('TimeTreeEvents').appendRow([bid,today,'ACTIVE',JSON.stringify({id:bid,source:'timetree',targets:['Hi Service'],tags:['andre'],customer:'QA Gas',notes:'QA gas job',status:'ACTIVE'}),'']);
 ['Flagship Solar','Hi Service'].forEach(function(c){
  check(c+' login and wrong password',function(){expect(call('GET',c,{action:'me'}).user.username===admin);expect(!call('POST',c,{action:'login',pass:'bad'}).ok);});
  check(c+' real Job Card photo persistence',function(){
   var card=c==='Flagship Solar'?fsCard:hiCard;card.sections={picture:{img:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aAAAAABJRU5ErkJggg=='}};
   var s=call('POST',c,{action:'jobCardSave',jobCard:card});expect(s.ok,JSON.stringify(s));
   var rr=call('GET',c,{action:'jobCards',id:card.id});expect(rr.jobCards.length===1);expect(rr.jobCards[0].data.sections.picture.img===card.sections.picture.img,'Photo mismatch');
   expect(!call('POST',c,{action:'jobCardDelete',id:card.id},key+'w').ok,'Worker delete succeeded');return {id:card.id,photoBytes:card.sections.picture.img.length};
  });
  check(c+' synthetic timesheet approval',function(){
   var book=c==='Flagship Solar'?fs:hs;var row={worker:worker,date:today,timeIn:'07:00',timeOut:'17:00',lunch:30,job:'QA synthetic'};
   var s=call('POST',c,{action:'timesheets',rows:[row]});expect(s.ok,JSON.stringify(s));var ap=book.getSheetByName('Timesheet Approvals');expect(ap&&ap.getLastRow()>1,'Missing approval');var apId=ap.getRange(ap.getLastRow(),1).getValue();
   var t=Date.now(),approved=call('POST',c,{action:'timesheetReview',id:apId,decision:'approve'}),ms=Date.now()-t;expect(approved.ok,JSON.stringify(approved));expect(book.getSheetByName('Timesheets').getLastRow()>1);return {approvalMs:ms,googleSheets:true};
  });
 });
 check('cross-company deletion denied in both directions',function(){
  expect(!call('POST','Hi Service',{action:'jobCardDelete',id:fsCard.id}).ok,'Hi could delete Flagship');expect(!call('POST','Flagship Solar',{action:'jobCardDelete',id:hiCard.id}).ok,'Flagship could delete Hi');expect(call('GET','Flagship Solar',{action:'jobCards',id:fsCard.id}).jobCards.length===1);expect(call('GET','Hi Service',{action:'jobCards',id:hiCard.id}).jobCards.length===1);
 });
 check('Flagship actual stock transfer + repeat idempotency',function(){
  var sh=fs.getSheetByName('Stock'),item='QA '+key;sh.appendRow([item,'Other','each',10,10,0,0,10,'','']);
  var p={action:'stockTransfer',requestId:key+'-fs-stock',from:'Store',to:'GWM',lines:[{item:item,qty:3}],reason:'QA only'},m=call('POST','Flagship Solar',p);expect(m.ok,JSON.stringify(m));expect(call('POST','Flagship Solar',p).ok);var v=sh.getRange(sh.getLastRow(),5,1,3).getValues()[0];expect(v[0]===7&&v[1]===3,JSON.stringify(v));return v;
 });
 check('Hi Service actual stock transfer + repeat idempotency',function(){
  var sh=hs.getSheetByName(HI_STOCK_SHEET);sh.appendRow([key,'QA Cable','Other','QA','each',10,10,0,0,10,'Yes','','']);
  var p={action:'hiStockTransfer',requestId:key+'-hi-stock',from:'Stoor',to:'CEY 59799',lines:[{code:key,qty:3}],reason:'QA only'},m=call('POST','Hi Service',p);expect(m.ok,JSON.stringify(m));expect(call('POST','Hi Service',p).ok);var v=sh.getRange(sh.getLastRow(),7,1,3).getValues()[0];expect(v[0]===7&&v[1]===3,JSON.stringify(v));return v;
 });
 check('external routes deny by default',function(){['xeroCreateQuote','xeroSetConfig','calendarSave','xeroCallback'].forEach(function(a){var denied=false;try{qaCall_('POST',{action:a});}catch(e){denied=true;}expect(denied,a+' not blocked');});});
 check('synthetic backup to new QA restore book',function(){var dest=qaIsolatedBook_('RESTORE',true);var src=shared.getSheetByName('JobCards'),copy=src.copyTo(dest).setName('QA-'+key);expect(JSON.stringify(copy.getDataRange().getValues())===JSON.stringify(src.getDataRange().getValues()),'Copy mismatch');return {rows:copy.getLastRow()};});
 var result={qaOnly:true,source:'742bad3523433f327f416436e09f1ac3d8f748d0',fixture:key,books:ids,elapsedMs:Date.now()-start,results:r,passed:r.filter(function(x){return x.pass;}).length,total:r.length};console.log(JSON.stringify(result));PropertiesService.getScriptProperties().setProperty('QA_LAST_RESULTS',JSON.stringify(result));return result;
}
function doGet(){qaGuard_();return HtmlService.createHtmlOutput('<!doctype html><title>Flagship + Hi Service PRIVATE QA</title><h1>PRIVATE QA — synthetic only</h1><p>No production data, Xero, Calendar or external network access. Test results reflect the shared backend and actual isolated Google Sheets, not the complete application UI.</p><button id="run" onclick="this.disabled=true;google.script.run.withSuccessHandler(x=>{document.getElementById(\'results\').textContent=JSON.stringify(x,null,2);document.getElementById(\'run\').disabled=false}).withFailureHandler(e=>{document.getElementById(\'results\').textContent=e.message;document.getElementById(\'run\').disabled=false}).runIsolatedQA()">Run isolated QA</button><pre id="results"></pre>');}
function doPost(){return ContentService.createTextOutput(JSON.stringify({ok:false,error:'QA does not expose arbitrary write APIs'})).setMimeType(ContentService.MimeType.JSON);}
