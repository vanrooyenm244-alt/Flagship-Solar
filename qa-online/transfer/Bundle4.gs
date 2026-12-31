/* Platform controls. Shared legacy Xero properties remain untouched. New connections
 * are immutable, company-scoped and separately verified before activation. */
var PC_VERSION_='platform-controls-v2',PC_SCOPE_='legacy';
// Verified existing active administrator account; do not use the bootstrap signup name.
var PC_OWNER_USERNAME_='mj89';
function pcCompany_(v){if(v==='Flagship Solar'||v==='Hi Service')return v;throw Error('Invalid company');}
function pcCode_(c){return pcCompany_(c)==='Hi Service'?'HI':'FS';}
function pcProps_(){return PropertiesService.getScriptProperties();}
function pcActive_(c){return pcProps_().getProperty('PC_ACTIVE_'+pcCode_(c))||'legacy';}
function pcCandidate_(c){return pcProps_().getProperty('PC_CANDIDATE_'+pcCode_(c))||'';}
function pcPrefix_(c,id){if(!/^[a-f0-9-]{36}$/.test(id))throw Error('Invalid connection');return 'PC_CONN_'+pcCode_(c)+'_'+id+'_';}
function pcScopedProperties_(){
 var p=pcProps_();if(PC_SCOPE_==='legacy')return p;
 var prefix=PC_SCOPE_;
 return {getProperty:function(k){return p.getProperty(prefix+k);},setProperty:function(k,v){p.setProperty(prefix+k,String(v));return this;},deleteProperty:function(k){p.deleteProperty(prefix+k);return this;}};
}
function pcWithScope_(scope,fn){var prev=PC_SCOPE_;PC_SCOPE_=scope;try{return fn();}finally{PC_SCOPE_=prev;}}
function pcWithCompany_(c,fn){var id=pcActive_(c);return pcWithScope_(id==='legacy'?'legacy':pcPrefix_(c,id),fn);}
function pcRouteCompany_(body){var a=String(body.action||'');if(/^hi[A-Z]/.test(a))return 'Hi Service';return body.company==='Hi Service'?'Hi Service':'Flagship Solar';}
function pcOwner_(b){var u=auth_(b,'Admin');if(u.role!=='Admin'||String(u.username).toLowerCase()!==PC_OWNER_USERNAME_||!permissionAllowed_(u,pcCompany_(b.company),'users.manage'))throw Error('Platform Owner access required');return u;}
function pcLog_(u,action,detail){log_(u.username,action,detail,'','');}
function pcDescriptor_(c,id){var p=pcProps_(),prefix=id==='legacy'?'':pcPrefix_(c,id);return {id:id,mode:id==='legacy'?'shared R&D':'independent',configured:!!p.getProperty(prefix+'XERO_CLIENT_ID'),connected:!!p.getProperty(prefix+'XERO_REFRESH_TOKEN'),tenantName:p.getProperty(prefix+'XERO_TENANT_NAME')||'',tenantId:p.getProperty(prefix+'XERO_TENANT_ID')||''};}
function pcStatus_(b){var c=pcCompany_(b.company),u=pcOwner_(b),p=pcProps_(),id=pcCandidate_(c),candidate=null;if(id){var prefix=pcPrefix_(c,id);candidate={id:id,connected:!!p.getProperty(prefix+'XERO_REFRESH_TOKEN'),choices:JSON.parse(p.getProperty(prefix+'PC_ORGS')||'[]')};}var a=pcDescriptor_(c,pcActive_(c));return {ok:true,version:PC_VERSION_,company:c,platformOwner:true,user:u.username,active:{id:a.id,mode:a.mode,tenantName:a.tenantName,connected:a.connected},candidate:candidate,internalAccounting:'planned; not enabled',redirectUri:qaScript_.getService().getUrl()};}
function pcReturn_(c){return 'https://vanrooyenm244-alt.github.io/'+(c==='Hi Service'?'Hi-Service':'Flagship-Solar')+'/#platform-settings';}
function pcCreateCandidate_(b){
 var c=pcCompany_(b.company),u=pcOwner_(b),p=pcProps_(),id=String(b.clientId||'').trim(),secret=String(b.clientSecret||''),sales=String(b.salesAccount||'').trim(),tax=String(b.taxType||'OUTPUT3').trim();
 if(!/^[a-zA-Z0-9-]{10,100}$/.test(id)||secret.length<16||secret.length>300||sales.length>30||tax.length>30)throw Error('Enter a separate Xero OAuth client ID and secret; verify sales account and tax mapping.');
 return pcLocked_(function(){var entries=p.getProperties();if(id===p.getProperty('XERO_CLIENT_ID')||Object.keys(entries).some(function(k){return /^PC_CONN_.*_XERO_CLIENT_ID$/.test(k)&&entries[k]===id;}))throw Error('Use a new independent OAuth client. Existing R&D or other connection credentials cannot be reused.');
 if(Object.keys(entries).filter(function(k){return k.indexOf('PC_CONN_'+pcCode_(c)+'_')===0&&/_XERO_CLIENT_ID$/.test(k);}).length>=10)throw Error('Connection limit reached. Review retired connections before adding another.');
 var ref=Utilities.getUuid(),prefix=pcPrefix_(c,ref);p.setProperties([[ 'XERO_CLIENT_ID',id],['XERO_CLIENT_SECRET',secret],['XERO_SALES_ACCOUNT',sales],['XERO_TAX_TYPE',tax]].reduce(function(o,x){o[prefix+x[0]]=x[1];return o;},{}));p.setProperty('PC_CANDIDATE_'+pcCode_(c),ref);pcLog_(u,'platform.accounting.candidate',c+' / '+ref);return {ok:true,id:ref};});
}
function pcLocked_(fn){var l=LockService.getScriptLock();l.waitLock(25000);try{return fn();}finally{l.releaseLock();}}
function pcStart_(b){var c=pcCompany_(b.company),u=pcOwner_(b),id=pcCandidate_(c),p=pcProps_();if(!id)throw Error('Save an independent candidate first.');return pcLocked_(function(){var prefix=pcPrefix_(c,id);if(pcActive_(c)===id)throw Error('Create a new independent candidate to reconnect; active credentials will not be overwritten.');var state='pc-'+Utilities.getUuid()+'-'+Utilities.getUuid();p.setProperty('PC_OAUTH_'+state,JSON.stringify({company:c,id:id,expires:Date.now()+15*60000}));pcLog_(u,'platform.accounting.oauth.start',c+' / '+id);return {ok:true,authUrl:XERO_AUTH_+'?'+['response_type=code','client_id='+encodeURIComponent(p.getProperty(prefix+'XERO_CLIENT_ID')),'redirect_uri='+encodeURIComponent(qaScript_.getService().getUrl()),'scope='+encodeURIComponent(XERO_SCOPES_),'state='+encodeURIComponent(state)].join('&')};});}
function pcCallback_(q){
 try{
  var state=String(q.state||'');if(!/^pc-[a-f0-9-]{73}$/.test(state))throw Error('Invalid state');
  var p=pcProps_(),saved=pcLocked_(function(){var key='PC_OAUTH_'+state,v=p.getProperty(key);if(!v)throw Error('Expired state');p.deleteProperty(key);return JSON.parse(v);});
  var c=pcCompany_(saved.company),id=saved.id,prefix=pcPrefix_(c,id);if(saved.expires<Date.now()||pcCandidate_(c)!==id||pcActive_(c)===id||q.error||!q.code)throw Error('Connection cancelled or expired');
  var basic=Utilities.base64Encode(p.getProperty(prefix+'XERO_CLIENT_ID')+':'+p.getProperty(prefix+'XERO_CLIENT_SECRET'));
  var t=qaDisabled_.fetch(XERO_TOKEN_URL_,{method:'post',contentType:'application/x-www-form-urlencoded',headers:{Authorization:'Basic '+basic},payload:{grant_type:'authorization_code',code:String(q.code),redirect_uri:qaScript_.getService().getUrl()},muteHttpExceptions:true});
  if(t.getResponseCode()<200||t.getResponseCode()>=300)throw Error('Token exchange failed');
  var j=JSON.parse(t.getContentText());if(!j.access_token||!j.refresh_token)throw Error('Missing tokens');
  var conn=qaDisabled_.fetch(XERO_CONN_,{headers:{Authorization:'Bearer '+j.access_token,Accept:'application/json'},muteHttpExceptions:true});
  if(conn.getResponseCode()!==200)throw Error('Organisation lookup failed');
  var choices=JSON.parse(conn.getContentText()).filter(function(x){return x.tenantId&&x.tenantName;}).map(function(x){return {id:String(x.tenantId),name:String(x.tenantName)};});
  if(!choices.length||choices.length>30)throw Error('No eligible organisation');
  pcLocked_(function(){if(pcCandidate_(c)!==id||pcActive_(c)===id)throw Error('Candidate changed');var values={};values[prefix+'XERO_ACCESS_TOKEN']=j.access_token;values[prefix+'XERO_REFRESH_TOKEN']=j.refresh_token;values[prefix+'XERO_EXPIRES_AT']=String(Date.now()+Number(j.expires_in||1800)*1000-60000);values[prefix+'PC_ORGS']=JSON.stringify(choices);p.setProperties(values);});
  return xeroHtmlRedirect_(pcReturn_(c),'Candidate authorised. Existing accounting connection unchanged. Return to Settings to select and activate the organisation.');
 }catch(ignore){return HtmlService.createHtmlOutput('<p>Independent Xero candidate was not connected. Existing accounting connection unchanged. Return to the app and retry.</p>');}
}
function pcActivate_(b){var c=pcCompany_(b.company),u=pcOwner_(b),p=pcProps_(),id=String(b.id||''),org=String(b.organisationId||'');return pcLocked_(function(){
 if(pcCandidate_(c)!==id||!id||pcActive_(c)===id)throw Error('Candidate unavailable');var prefix=pcPrefix_(c,id),choices=JSON.parse(p.getProperty(prefix+'PC_ORGS')||'[]'),orgRow=choices.find(function(x){return x.id===org;});
 if(!orgRow||b.confirmName!==orgRow.name||b.confirm!==true||!p.getProperty(prefix+'XERO_REFRESH_TOKEN'))throw Error('Verify and explicitly confirm the exact organisation.');
 if(org===p.getProperty('XERO_TENANT_ID')||org===pcDescriptor_(c==='Hi Service'?'Flagship Solar':'Hi Service',pcActive_(c==='Hi Service'?'Flagship Solar':'Hi Service')).tenantId)throw Error('Choose a separate organisation, not the existing R&D or other company.');
 p.setProperty(prefix+'XERO_TENANT_ID',org);p.setProperty(prefix+'XERO_TENANT_NAME',orgRow.name);p.setProperty('PC_ACTIVE_'+pcCode_(c),id);pcLog_(u,'platform.accounting.activate',c+' / '+orgRow.name+' / '+id);return {ok:true,mode:'independent',tenantName:orgRow.name};
 });}
function pcOriginal_(r,fn){var c=pcCompany_(r.company),p=pcProps_(),legacy=p.getProperty('XERO_TENANT_ID');if(r.connectionId){var prefix=pcPrefix_(c,r.connectionId);if(p.getProperty(prefix+'XERO_TENANT_ID')!==r.tenant)throw Error('Original connection unavailable');return pcWithScope_(prefix,fn);}if(legacy===r.tenant)return pcWithScope_('legacy',fn);throw Error('Original accounting organisation must be reconnected explicitly.');}
function pcConnectionId_(c){var id=pcActive_(c);return id==='legacy'?'':id;}
function pcUsers_(b){var c=pcCompany_(b.company),u=pcOwner_(b),sh=sheet_('Users'),rows=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,4).getValues():[];return {ok:true,company:c,users:rows.filter(function(r){return r[0]&&String(r[3]).toLowerCase()==='active';}).map(function(r){return {username:String(r[0]),name:String(r[1]),role:String(r[2])};})};}
function pcSupportView_(b){var c=pcCompany_(b.company),u=pcOwner_(b),target=findUser_(b.target||''),reason=String(b.reason||'').trim();if(!target||target.status.toLowerCase()!=='active'||!reason||reason.length>300)throw Error('Select an active user and enter a support reason.');workCalendarPermissions_();var catalog=APP_PERMISSION_CATALOG_[c],keys=permissionKeys_(target,c);pcLog_(u,'platform.support.view',c+' / '+target.username+' / '+reason);return {ok:true,company:c,target:{username:target.username,name:target.name,role:target.role},permissions:keys,catalog:catalog,mode:'permission-preview'};}
function pcSupportSave_(b){var c=pcCompany_(b.company),u=pcOwner_(b),target=findUser_(b.target||''),reason=String(b.reason||'').trim();if(!target||target.status.toLowerCase()!=='active'||!reason||reason.length>300||b.confirm!==true||!Array.isArray(b.permissions))throw Error('Confirm the target and reason.');return pcLocked_(function(){workCalendarPermissions_();var old=permissionKeys_(target,c);if(!Array.isArray(b.previous)||JSON.stringify(old.slice().sort())!==JSON.stringify(b.previous.slice().sort()))throw Error('Permissions have changed; reload before saving.');if(old.includes('users.manage')!==b.permissions.includes('users.manage'))throw Error('User management access cannot be changed in support mode.');pcLog_(u,'platform.support.edit',c+' / '+target.username+' / '+reason);return permissionSave_(Object.assign({},b,{action:'saveUserPermissions',company:c}));});}
function pcAction_(b){switch(b.action){case 'platformStatus':return out_(pcStatus_(b));case 'platformCandidate':return out_(pcCreateCandidate_(b));case 'platformConnect':return out_(pcStart_(b));case 'platformActivate':return out_(pcActivate_(b));case 'platformUsers':return out_(pcUsers_(b));case 'platformSupportView':return out_(pcSupportView_(b));case 'platformSupportSave':return pcSupportSave_(b);default:throw Error('Unknown platform action');}}


// Only valid in the newly created private standalone script. NEVER deploy to production.
var QA_SCRIPT_ID_='1uUa9s28eQvJJ97Q-RP0CLrLZaoAtz1fzE3h5GiZhCv2N9R_atzke6QyB';
var QA_PREFIX_='QA-FHS-20261231-';
var qaDisabled_=Object.freeze({});
function qaGuard_(){
 if(ScriptApp.getScriptId()!==QA_SCRIPT_ID_)throw Error('Wrong project — refused.');
 var p=PropertiesService.getScriptProperties().getProperties();
 if(Object.keys(p).some(function(k){return /^(XERO_|SUPABASE_|TIMETREE_|WORK_GOOGLE_|GOOGLE_|TT_SESSION|PC_ACTIVE_|PC_CONN_)/.test(k);}))throw Error('External configuration not allowed in QA.');
}
function qaBook_(key,create){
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
 return qaBook_(a[id],false);
}
var qaSheets_=Object.freeze({openById:qaOpen_,getActiveSpreadsheet:function(){return qaBook_('SHARED',false);},flush:function(){qaGuard_();SpreadsheetApp.flush();}});
var qaScript_=Object.freeze({getService:function(){return {getUrl:function(){return ScriptApp.getService().getUrl()||'https://qa.invalid/exec';}};}});
function qaHeader_(book,name,headers){var s=book.getSheetByName(name)||book.insertSheet(name);if(!s.getLastRow())s.getRange(1,1,1,headers.length).setValues([headers]);else if(JSON.stringify(s.getRange(1,1,1,headers.length).getValues()[0])!==JSON.stringify(headers))throw Error('QA schema mismatch: '+name);return s;}
function qaInitialize_(){
 qaGuard_();var shared=qaBook_('SHARED',true),fs=qaBook_('FLAGSHIP',true),hs=qaBook_('HI',true);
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
 var ids=qaInitialize_(),shared=qaBook_('SHARED',false),fs=qaBook_('FLAGSHIP',false),hs=qaBook_('HI',false);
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
 check('synthetic backup to new QA restore book',function(){var dest=qaBook_('RESTORE',true);var src=shared.getSheetByName('JobCards'),copy=src.copyTo(dest).setName('QA-'+key);expect(JSON.stringify(copy.getDataRange().getValues())===JSON.stringify(src.getDataRange().getValues()),'Copy mismatch');return {rows:copy.getLastRow()};});
 var result={qaOnly:true,source:'742bad3523433f327f416436e09f1ac3d8f748d0',fixture:key,books:ids,elapsedMs:Date.now()-start,results:r,passed:r.filter(function(x){return x.pass;}).length,total:r.length};console.log(JSON.stringify(result));PropertiesService.getScriptProperties().setProperty('QA_LAST_RESULTS',JSON.stringify(result));return result;
}
function doGet(){qaGuard_();return HtmlService.createHtmlOutput('<!doctype html><title>Flagship + Hi Service PRIVATE QA</title><h1>PRIVATE QA — synthetic only</h1><p>No production data, Xero, Calendar or external network access. Test results reflect the shared backend and actual isolated Google Sheets, not the complete application UI.</p><button id="run" onclick="this.disabled=true;google.script.run.withSuccessHandler(x=>{document.getElementById(\'results\').textContent=JSON.stringify(x,null,2);document.getElementById(\'run\').disabled=false}).withFailureHandler(e=>{document.getElementById(\'results\').textContent=e.message;document.getElementById(\'run\').disabled=false}).runIsolatedQA()">Run isolated QA</button><pre id="results"></pre>');}
function doPost(){return ContentService.createTextOutput(JSON.stringify({ok:false,error:'QA does not expose arbitrary write APIs'})).setMimeType(ContentService.MimeType.JSON);}


/* Customer quote issue/acceptance. All authority is server-side.
 * Existing public/shared sheets are intentionally NOT used for bearer-token mappings.
 * Separate script-owned quote registers retain a signed audit trail; no invoices are created here. */
var QA_VERSION_='quote-acceptance-v1',QA_HEADERS_=['Revision key','Source key','Token hash','State','Record JSON','Integrity signature'];
function qaProps_(){return PropertiesService.getScriptProperties();}
function qaCompany_(v){if(v==='Flagship Solar'||v==='fs')return 'Flagship Solar';if(v==='Hi Service'||v==='hi')return 'Hi Service';throw Error('Invalid quote company.');}
function qaCode_(c){return c==='Hi Service'?'hi':'fs';}
function qaHash_(s){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(s),Utilities.Charset.UTF_8).map(function(b){return ((b+256)%256).toString(16).padStart(2,'0');}).join('');}
function qaSign_(s){var secret=qaProps_().getProperty('QA_SIGNING_SECRET_V1');if(!secret)throw Error('Quote signing is not initialised.');return Utilities.computeHmacSha256Signature(String(s),secret).map(function(b){return ((b+256)%256).toString(16).padStart(2,'0');}).join('');}
function qaToken_(key){return qaSign_('customer:'+key);}
function qaLock_(fn){var lock=LockService.getScriptLock();lock.waitLock(30000);try{return fn();}finally{lock.releaseLock();}}
function qaUser_(body,c){var u=auth_(body,['Admin','Technician']);if(!permissionAllowed_(u,c,c==='Hi Service'?'estimates.view':'quotes.create'))throw Error('Quote issuing permission required.');return u;}
function qaBook_(c,create){
 var p=qaProps_(),prop='QA_BOOK_'+qaCode_(c).toUpperCase(),id=p.getProperty(prop);
 if(!id&&!create)return null;
 if(!id){var book=qaSheets_.create(c+' - Customer Quote Register');id=book.getId();var sheet=book.getSheets()[0];sheet.setName('Issued Quotes');sheet.getRange(1,1,1,QA_HEADERS_.length).setValues([QA_HEADERS_]).setFontWeight('bold');sheet.setFrozenRows(1);p.setProperty(prop,id);}
 if(!p.getProperty('QA_SIGNING_SECRET_V1')&&create)p.setProperty('QA_SIGNING_SECRET_V1',Utilities.getUuid()+Utilities.getUuid()+Utilities.getUuid());
 var sh=qaSheets_.openById(id).getSheetByName('Issued Quotes');if(!sh)throw Error('Quote register is missing. Contact the administrator.');return sh;
}
function qaFind_(sh,col,value){if(!sh||sh.getLastRow()<2)return [];return sh.getRange(2,col,sh.getLastRow()-1,1).createTextFinder(String(value)).matchEntireCell(true).findAll().map(function(cell){var row=cell.getRow(),v=sh.getRange(row,1,1,6).getValues()[0],json=String(v[4]);if(qaSign_(json)!==String(v[5]))throw Error('Quote register integrity check failed.');var r=JSON.parse(json);if(r.key!==v[0]||r.source!==v[1]||r.tokenHash!==v[2]||r.state!==v[3])throw Error('Quote register index integrity check failed.');return {row:row,r:r};});}
function qaWrite_(sh,rec){var r=rec.r;r.updatedAt=new Date().toISOString();var json=JSON.stringify(r);if(json.length>45000)throw Error('Quote is too large for central storage.');var row=[r.key,r.source,r.tokenHash,r.state,json,qaSign_(json)];if(rec.row)sh.getRange(rec.row,1,1,6).setValues([row]);else{sh.appendRow(row);rec.row=sh.getLastRow();}qaSheets_.flush();}
function qaText_(v,n){return String(v==null?'':v).trim().slice(0,n);}
function qaExactText_(v,n,label){var t=String(v==null?'':v).trim();if(t.length>n)throw Error(label+' is too long; shorten it before issuing.');return t;}
function qaMoney_(n){return Math.round((Number(n)+1e-9)*100)/100;}
function qaDate_(){return Utilities.formatDate(new Date(),'Africa/Johannesburg','yyyy-MM-dd');}
function qaExpiry_(raw){var s=String(raw||'');if(!s){var d=new Date();d.setDate(d.getDate()+14);s=Utilities.formatDate(d,'Africa/Johannesburg','yyyy-MM-dd');}if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||isNaN(Date.parse(s))||new Date(s+'T00:00:00Z').toISOString().slice(0,10)!==s||s<qaDate_())throw Error('Enter a valid, future quote expiry date.');return s;}
function qaNormalize_(body){
 var q=body.quote||{},id=String(body.draftId||'');if(!/^[A-Za-z0-9_-]{6,100}$/.test(id))throw Error('A stable draft ID is required. Save the quote first.');
 var contact=String(q.contactID||'');if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(contact))throw Error('Select the correct Xero customer first.');
 if(!Array.isArray(q.items)||!q.items.length||q.items.length>180)throw Error('A quote must contain 1 to 180 items.');
 var lines=q.items.map(function(it){var description=qaExactText_(it.description,1500,'Item description'),quantity=Number(it.quantity),unitAmount=Number(it.unitAmount);if(!description||!isFinite(quantity)||quantity<=0||quantity>100000||!isFinite(unitAmount)||unitAmount<0||unitAmount>100000000)throw Error('Check item quantities, descriptions and selling prices.');return {description:description,quantity:Math.round(quantity*10000)/10000,unitAmount:Math.round(unitAmount*10000)/10000};});
 var expected={sub:qaMoney_(q.sub),vat:qaMoney_(q.vat),total:qaMoney_(q.total)};
 if(!isFinite(expected.sub)||!isFinite(expected.vat)||!isFinite(expected.total)||expected.total<=0||expected.vat<0||qaMoney_(expected.sub+expected.vat)!==expected.total)throw Error('Complete and verify all prices and VAT before issuing.');
 var existing=String(q.existingQuoteID||'');if(existing&&!/^[0-9a-f-]{36}$/i.test(existing))throw Error('Invalid existing Xero quote ID.');
 var out={draftId:id,contactID:contact,client:qaText_(q.clientName,250),title:qaExactText_(q.title,100,'Quotation title'),reference:qaExactText_(q.reference,180,'Reference'),expiry:qaExpiry_(q.expiryDate),lines:lines,sub:expected.sub,vat:expected.vat,total:expected.total,scope:qaExactText_(q.scope,10000,'Scope'),terms:qaExactText_(q.terms,4000,'Terms'),existingQuoteID:existing};
 if(!out.client||!out.title||JSON.stringify(out).length>18000)throw Error('Customer, title and quote details are required (within storage limits).');return out;
}
function qaXero_(r,path,method,payload,key){
 if(typeof pcOriginal_==="function")return pcOriginal_(r,function(){return qaXeroOriginal_(r,path,method,payload,key);});return qaXeroOriginal_(r,path,method,payload,key);
}
function qaXeroOriginal_(r,path,method,payload,key){
 var tenant=xeroProps_().getProperty('XERO_TENANT_ID');if(!tenant||tenant!==r.tenant)throw Error('The original Xero organisation is not connected. Contact the office.');
 return xeroRaw_(XERO_API_+path,xeroAccess_(),method,payload,tenant,key);
}
function qaXeroGet_(r){var j=qaXero_(r,'/Quotes/'+encodeURIComponent(r.quoteID),'get',null);var q=(j.Quotes||[])[0];if(!q||q.QuoteID!==r.quoteID)throw Error('The original quote was not returned by Xero.');return q;}
function qaXeroDate_(v){var s=String(v||''),m=s.match(/^\/Date\((-?\d+)(?:[+-]\d+)?\)\/$/);return m?new Date(Number(m[1])).toISOString().slice(0,10):s.slice(0,10);}
function qaCheck_(r,q){
 var d=r.details;if(!q||!q.QuoteID||!q.Contact||String(q.Contact.ContactID).toLowerCase()!==d.contactID.toLowerCase()||String(q.CurrencyCode||'')!=='ZAR'||q.QuoteNumber!==r.quoteNumber||qaText_(q.Title,100)!==d.title||qaText_(q.Terms,4000)!==d.terms||qaXeroDate_(q.ExpiryDateString||q.ExpiryDate)!==d.expiry||qaMoney_(q.Total)!==d.total||qaMoney_(q.SubTotal)!==d.sub||qaMoney_(q.TotalTax)!==d.vat)throw Error('Xero customer, currency or totals differ from the reviewed quote. No customer link issued. Check the draft in Xero.');
 if(!Array.isArray(q.LineItems)||q.LineItems.length!==d.lines.length)throw Error('Xero line items differ from the reviewed quote.');
 d.lines.forEach(function(l,i){var x=q.LineItems[i];if(qaText_(x.Description,1500)!==l.description||Math.abs(Number(x.Quantity)-l.quantity)>0.00005||Math.abs(Number(x.UnitAmount)-l.unitAmount)>0.00005)throw Error('Xero line items differ from the reviewed quote.');});
}
function qaResult_(r){return {ok:true,version:QA_VERSION_,status:r.state,quoteID:r.quoteID||'',quoteNumber:r.quoteNumber||'',url:r.state==='SENT'||r.state==='ACCEPTED'||r.state==='ACCEPTANCE_PENDING'?qaScript_.getService().getUrl()+'?action=quoteReview&company='+qaCode_(r.company)+'&token='+qaToken_(r.key):'',total:r.details.total,acceptedAt:r.acceptedAt||'',syncError:r.state==='ACCEPTANCE_PENDING'?'Awaiting Xero confirmation':undefined};}
function qaInitRetry_(){try{if(!qaScript_.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='qaRetryPending_';}))qaScript_.newTrigger('qaRetryPending_').timeBased().everyMinutes(5).create();}catch(e){/* Acceptance stays durable; the office can also retry status. */}}
function qaIssue_(body){
 var c=qaCompany_(body.company),u=qaUser_(body,c),d=qaNormalize_(body);
 return qaLock_(function(){
  var sh=qaBook_(c,true),source=qaHash_(c+'|'+String(u.username).toLowerCase()+'|'+d.draftId),key=qaHash_(source+'|'+JSON.stringify(Object.assign({},d,{existingQuoteID:''}))),all=qaFind_(sh,2,source),rec=all.find(function(x){return x.r.key===key;});
  if(rec&&rec.r.state==='SENT'){var previous=qaXeroGet_(rec.r);qaCheck_(rec.r,previous);if(previous.Status==='ACCEPTED'||previous.Status==='INVOICED'){rec.r.state='ACCEPTED';rec.r.xeroConfirmedAt=new Date().toISOString();qaWrite_(sh,rec);}else if(previous.Status!=='SENT')throw Error('This Xero quote is no longer sent. Review it in Xero.');return qaResult_(rec.r);}
  if(rec&&['ACCEPTED','ACCEPTANCE_PENDING'].indexOf(rec.r.state)>=0)return qaResult_(rec.r);
  if(rec&&['SUPERSEDED','DECLINED'].indexOf(rec.r.state)>=0)throw Error('This revision has been superseded or declined. Start a new quote.');
  if(all.some(function(x){return x.r.key!==key&&['ACCEPTED','ACCEPTANCE_PENDING'].indexOf(x.r.state)>=0;}))throw Error('An earlier version was already accepted. Do not replace it; contact the office.');
  if(all.some(function(x){return x.r.key!==key&&x.r.state==='CREATING';}))throw Error('An earlier version is awaiting Xero confirmation. Reopen and resolve that version before revising.');
  var tenant=xeroProps_().getProperty('XERO_TENANT_ID');if(!tenant)throw Error('Connect the Xero organisation first.');
  if(!rec){rec={r:{key:key,source:source,tokenHash:qaHash_(qaToken_(key)),company:c,owner:String(u.username).toLowerCase(),details:d,tenant:tenant,connectionId:typeof pcConnectionId_==="function"?pcConnectionId_(c):"",state:'CREATING',createdAt:new Date().toISOString(),quoteID:d.existingQuoteID||'',quoteNumber:(qaCode_(c).toUpperCase()+'-APP-'+key.slice(0,20))}};qaWrite_(sh,rec);}
  var r=rec.r,q;
  // Reconcile any earlier response-loss against a deterministic Xero quote number.
  if(r.quoteID){q=qaXeroGet_(r);if(q.QuoteNumber&&r.quoteNumber!==q.QuoteNumber){r.quoteNumber=q.QuoteNumber;qaWrite_(sh,rec);}}
  else {
   var found=(qaXero_(r,'/Quotes?quoteNumber='+encodeURIComponent(r.quoteNumber),'get',null).Quotes||[]).filter(function(x){return x.QuoteNumber===r.quoteNumber;});
   if(found.length>1)throw Error('Multiple Xero quotes share this reference. Review in Xero.');
   if(found.length)q=found[0];
   else{
    var cfg=typeof pcOriginal_==="function"?pcOriginal_(r,function(){return xeroCfg_();}):xeroCfg_(),doc={QuoteNumber:r.quoteNumber,Contact:{ContactID:d.contactID},Date:qaDate_(),ExpiryDate:d.expiry,Reference:d.reference,Title:d.title,Summary:d.scope.slice(0,3000),Terms:d.terms.slice(0,4000),LineAmountTypes:'EXCLUSIVE',Status:'DRAFT',LineItems:d.lines.map(function(l){var x={Description:l.description,Quantity:l.quantity,UnitAmount:l.unitAmount};if(cfg.salesAccount)x.AccountCode=cfg.salesAccount;if(cfg.taxType)x.TaxType=cfg.taxType;return x;})};
    // Keep date/payload stable across retries. Do not make a blind new quote after idempotency expires.
    if(r.createAt&&Date.now()-Date.parse(r.createAt)>5*60*1000)throw Error('The previous creation was not confirmed. Check Xero for '+r.quoteNumber+' before proceeding.');
    if(!r.createAt){r.createAt=new Date().toISOString();r.createDoc=doc;qaWrite_(sh,rec);}
    q=(qaXero_(r,'/Quotes?unitdp=4','post',{Quotes:[r.createDoc]},'qa-create-'+key).Quotes||[])[0];
   }
   if(!q||!q.QuoteID)throw Error('Xero has not confirmed a quote. Retry this exact draft, not a new one.');
   r.quoteID=q.QuoteID;r.quoteNumber=q.QuoteNumber||r.quoteNumber;delete r.createDoc;qaWrite_(sh,rec);
  }
  // Fetch authoritative lines/totals before sending or ever providing a link.
  q=qaXeroGet_(r);qaCheck_(r,q);
  if(q.Status!=='DRAFT'&&q.Status!=='SENT')throw Error('The Xero quote is no longer a draft or sent quote. Check Xero.');
  // Revoke old links only after confirming earlier Xero versions were not accepted externally.
  all.filter(function(x){return x.r.key!==key&&x.r.state==='SENT';}).forEach(function(old){var oldX=qaXeroGet_(old.r);if(['ACCEPTED','INVOICED'].indexOf(oldX.Status)>=0)throw Error('An earlier Xero quote was accepted; resolve it with the office.');});
  if(q.Status==='DRAFT'){qaXero_(r,'/Quotes/'+r.quoteID,'post',{Quotes:[{QuoteID:r.quoteID,Status:'SENT'}]},'qa-sent-'+key);q=qaXeroGet_(r);}
  if(q.Status!=='SENT')throw Error('Xero did not confirm SENT. No customer link issued.');qaCheck_(r,q);
  all.filter(function(x){return x.r.key!==key&&x.r.state==='SENT';}).forEach(function(old){old.r.state='SUPERSEDED';qaWrite_(sh,old);});
  r.state='SENT';qaWrite_(sh,rec);qaInitRetry_();return qaResult_(r);
 });
}
function qaPublicRecord_(company,token){
 if(!/^[a-f0-9]{64}$/.test(String(token||'')))throw Error('Invalid or unavailable quote link.');
 var c=qaCompany_(company),sh=qaBook_(c,false),rows=qaFind_(sh,3,qaHash_(token));if(rows.length!==1||qaToken_(rows[0].r.key)!==token)throw Error('Invalid or unavailable quote link.');return {sh:sh,rec:rows[0]};
}
function qaAcceptSync_(sh,rec){
 var r=rec.r;if(r.state!=='ACCEPTANCE_PENDING')return;
 try{var q=qaXeroGet_(r);qaCheck_(r,q);
  if(q.Status==='SENT'){qaXero_(r,'/Quotes/'+r.quoteID,'post',{Quotes:[{QuoteID:r.quoteID,Status:'ACCEPTED'}]},'qa-accept-'+r.key);q=qaXeroGet_(r);}
  if(q.Status!=='ACCEPTED'&&q.Status!=='INVOICED')throw Error('Xero quote cannot be accepted in its current status.');
  qaCheck_(r,q);r.state='ACCEPTED';r.xeroConfirmedAt=new Date().toISOString();delete r.retryError;qaWrite_(sh,rec);
 }catch(e){r.retryError=qaText_(e.message||e,250);qaWrite_(sh,rec);}
}
function quoteCustomerDecision(company,token,name,confirmed){
 // Public RPC; possession of an unguessable revision-specific token and deliberate confirmation are required.
 if(confirmed!==true||!qaText_(name,120))return {ok:false,error:'Enter your name and confirm the quotation terms.'};
 try{return qaLock_(function(){var p=qaPublicRecord_(company,token),r=p.rec.r;
  if(r.state==='ACCEPTED')return {ok:true,status:r.state};
  if(r.state==='ACCEPTANCE_PENDING'){qaAcceptSync_(p.sh,p.rec);return {ok:true,status:r.state};}
  if(r.state!=='SENT'||r.details.expiry<qaDate_())return {ok:false,error:'This quotation has expired or been replaced. Contact the office.'};
  // Check quoted values before reserving acceptance. No acceptance of silently edited Xero quotes.
  // The signed snapshot is the customer contract; keep the decision even if Xero is offline.
  // qaAcceptSync_ will revalidate the untouched Xero quote before updating it.
  r.acceptedBy=qaText_(name,120);r.acceptedAt=new Date().toISOString();r.state='ACCEPTANCE_PENDING';qaWrite_(p.sh,p.rec);qaAcceptSync_(p.sh,p.rec);return {ok:true,status:r.state};
 });}catch(e){return {ok:false,error:'Unable to verify the quotation right now. No new acceptance was recorded unless previously confirmed. Please retry or contact the office.'};}
}
function qaRetryPending_(){['Flagship Solar','Hi Service'].forEach(function(c){try{qaLock_(function(){var sh=qaBook_(c,false);qaFind_(sh,4,'ACCEPTANCE_PENDING').slice(0,10).forEach(function(rec){qaAcceptSync_(sh,rec);});});}catch(e){}});}
function qaStatus_(body){var c=qaCompany_(body.company),u=qaUser_(body,c),source=qaHash_(c+'|'+String(u.username).toLowerCase()+'|'+String(body.draftId||''));return qaLock_(function(){var sh=qaBook_(c,false),rows=qaFind_(sh,2,source);rows.forEach(function(rec){if(rec.r.state==='ACCEPTANCE_PENDING')qaAcceptSync_(sh,rec);else if(rec.r.state==='SENT'){try{var x=qaXeroGet_(rec.r);qaCheck_(rec.r,x);if(x.Status==='ACCEPTED'||x.Status==='INVOICED'){rec.r.state='ACCEPTED';rec.r.xeroConfirmedAt=new Date().toISOString();qaWrite_(sh,rec);}else if(['DECLINED','DELETED'].indexOf(x.Status)>=0){rec.r.state='DECLINED';qaWrite_(sh,rec);}}catch(e){}}});return {ok:true,quotes:rows.map(function(rec){return qaResult_(rec.r);})};});}
function qaReview_(company,token){
 var esc=escXeroHtml_,r;try{r=qaPublicRecord_(company,token).rec.r;}catch(e){return HtmlService.createHtmlOutput('<h2>Quotation unavailable</h2><p>This link is invalid or has expired. Please contact the office.</p>');}
 var installationUrl=qaScript_.getService().getUrl()+'?action=customerRequest&kind=installation&company='+encodeURIComponent(r.company)+'&token='+encodeURIComponent(token);
 var d=r.details,active=r.state==='SENT'&&d.expiry>=qaDate_(),label=r.state==='ACCEPTED'?'Accepted':r.state==='ACCEPTANCE_PENDING'?'Acceptance received – Xero confirmation pending':active?'Awaiting acceptance':'This quotation is no longer available for acceptance.';
 var money=function(n){return 'R '+Number(n).toFixed(2);},color=r.company==='Hi Service'?'#14563b':'#143352';
 var rows=d.lines.map(function(l){return '<tr><td>'+esc(l.description)+'</td><td>'+esc(String(l.quantity))+'</td><td>'+money(l.quantity*l.unitAmount)+'</td></tr>';}).join('');
 var html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+esc(r.company)+' quotation</title><style>body{font:16px system-ui;background:#eef2f4;color:#18232d;margin:0;padding:15px}main{max-width:760px;margin:auto;background:white;border-radius:14px;overflow:hidden}header{background:'+color+';color:#fff;padding:22px}section{padding:20px}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:9px;border-bottom:1px solid #ddd}td:last-child,th:last-child{text-align:right}pre{white-space:pre-wrap;font:inherit}input[type=text]{width:100%;padding:12px;box-sizing:border-box;font:inherit;border:1px solid #aab3bf;border-radius:8px}button{background:'+color+';color:white;border:0;border-radius:8px;padding:14px;width:100%;font:600 16px system-ui}button:disabled{opacity:.5}.status{background:#edf6ed;padding:14px;border-radius:8px}label{display:block;margin:12px 0}</style></head><body><main><header><h1>'+esc(r.company)+'</h1><p>Quotation '+esc(r.quoteNumber)+'</p></header><section><div id="status" class="status" role="status">'+esc(label)+'</div><h2>'+esc(d.title)+'</h2><p>Prepared for '+esc(d.client)+' · Valid until '+esc(d.expiry)+'</p><table><thead><tr><th>Item</th><th>Qty</th><th>Excl. VAT</th></tr></thead><tbody>'+rows+'</tbody></table><p>Subtotal: '+money(d.sub)+'<br>VAT: '+money(d.vat)+'</p><h2>Total incl. VAT: '+money(d.total)+'</h2>'+(d.scope?'<h3>Scope</h3><pre>'+esc(d.scope)+'</pre>':'')+(d.terms?'<h3>Terms and conditions</h3><pre>'+esc(d.terms)+'</pre>':'')+(active?'<form id="accept"><label>Your full name<input type="text" id="name" maxlength="120" required autocomplete="name"></label><label><input type="checkbox" id="agree" required> I accept the exact quotation, scope and terms above.</label><button id="submit" type="submit">Accept quotation</button></form><script>document.getElementById("accept").addEventListener("submit",function(e){e.preventDefault();var b=document.getElementById("submit"),s=document.getElementById("status");b.disabled=true;s.textContent="Recording acceptance…";google.script.run.withSuccessHandler(function(r){s.textContent=r.ok?(r.status==="ACCEPTED"?"Quotation accepted. Thank you.":"Acceptance received. Xero confirmation is pending."):(r.error||"Not accepted");if(r.ok){document.getElementById("accept").remove();if(r.status==="ACCEPTED")document.getElementById("installNext").hidden=false;}else b.disabled=false;}).withFailureHandler(function(){s.textContent="Connection interrupted. Retry to check the recorded status.";b.disabled=false;}).quoteCustomerDecision('+JSON.stringify(qaCode_(r.company))+','+JSON.stringify(token)+',document.getElementById("name").value,document.getElementById("agree").checked);});</script>':'')+'<p id="installNext" '+(r.state==='ACCEPTED'?'':'hidden')+'><a target="_top" style="display:block;background:'+color+';color:white;padding:14px;border-radius:8px;text-align:center;text-decoration:none;font-weight:700" href="'+esc(installationUrl)+'">Schedule installation date</a><small>Request your preferred start date. Office confirmation and payment arrangements are still required.</small></p></section></main></body></html>';
 return HtmlService.createHtmlOutput(html);
}

function qaInbox_(body){var c=qaCompany_(body.company);auth_(body,'Admin');return qaLock_(function(){var sh=qaBook_(c,false),rows=[];if(sh){['ACCEPTED','ACCEPTANCE_PENDING'].forEach(function(state){qaFind_(sh,4,state).slice(-25).forEach(function(rec){var r=rec.r;rows.push({quoteNumber:r.quoteNumber,client:r.details.client,total:r.details.total,status:r.state,acceptedAt:r.acceptedAt||r.xeroConfirmedAt||'',owner:r.owner});});});}rows.sort(function(a,b){return String(b.acceptedAt).localeCompare(String(a.acceptedAt));});return {ok:true,quotes:rows.slice(0,50)};});}

function qaHealth_(body){
 auth_(body,'Admin');return qaLock_(function(){var results=['Flagship Solar','Hi Service'].map(function(c){try{
 var sh=qaBook_(c,true),book=qaSheets_.openById(qaProps_().getProperty('QA_BOOK_'+qaCode_(c).toUpperCase())),h=book.getSheetByName('Health')||book.insertSheet('Health'),nonce=Utilities.getUuid(),cell=h.getRange('A1:B1');
 cell.setValues([[nonce,qaSign_(nonce)]]);qaSheets_.flush();var row=cell.getValues()[0],ok=row[0]===nonce&&row[1]===qaSign_(nonce);cell.clearContent();return {company:c,ok:ok,name:book.getName()};
 }catch(e){return {company:c,ok:false,error:String(e.message||e)};} });var x={};try{x=xeroStatus_();}catch(e){x={error:String(e.message||e)};}return {ok:true,allPassed:results.every(function(r){return r.ok;}),version:QA_VERSION_,registers:results,xeroConnected:!!x.connected,tenantName:x.tenantName||'',xeroError:x.error||''};});
}


/** Quote Job List -> company calendar. Financial document numbers stay independent. */
var QUOTE_JOB_LIST_ID_='1Kz4shFHxg5XzCGqsj68TEFEszbVooemi5AEhfklvVPs';
function quoteJobCompany_(value){
  var key=String(value||'').toLowerCase().replace(/[^a-z]/g,'');
  return key==='hiservice'?'Hi Service':key==='flagship'||key==='flagshipsolar'?'Flagship Solar':'';
}
function quoteJobNumber_(value){
  var no=String(value==null?'':value).trim();
  if(!/^[0-9]{1,12}$/.test(no))throw Error('A numeric Quote Job List job number is required');
  return no;
}
function quoteJobBookingId_(company,no){return 'qjl-'+(company==='Hi Service'?'hi':'fs')+'-'+quoteJobNumber_(no)+'-sitevisit';}
function quoteJobLookup_(no,company){
  no=quoteJobNumber_(no);
  var sh=qaSheets_.openById(QUOTE_JOB_LIST_ID_).getSheetByName('Sheet1');
  if(!sh||sh.getLastRow()<2)throw Error('Quote Job List has no jobs');
  var rows=sh.getRange(1,1,sh.getLastRow(),sh.getLastColumn()).getDisplayValues(),headers=rows.shift();
  function column(name){var index=headers.indexOf(name);if(index<0)throw Error('Quote Job List is missing '+name);return index;}
  var numberCol=column('Job No'),companyCol=column('Company Name');
  var found=rows.filter(function(r){return String(r[numberCol]).trim()===no;});
  if(!found.length)throw Error('Job '+no+' was not found on the active Quote Job List');
  if(found.length!==1)throw Error('Duplicate job number '+no+' on Quote Job List; correct the list first');
  var row=found[0];
  if(quoteJobCompany_(row[companyCol])!==company)throw Error('This job belongs to another company. Open the current company link on the job list.');
  var phone=row[column('Contact Number')]||'';if(/^[1-9][0-9]{8}$/.test(phone))phone='0'+phone;
  var job={jobNo:no,company:company,customer:row[column('Client Name')],site:row[column('Address')],description:row[column('Description')],phone:phone,email:row[column('Email Address')],rep:row[column('Rep')],jobListId:QUOTE_JOB_LIST_ID_,bookingId:quoteJobBookingId_(company,no),jobType:'Site Visit'};
  if(!job.customer)throw Error('Enter the client name on the Quote Job List first');
  job.notes=[job.description,job.phone?'Contact: '+job.phone:'',job.email?'Email: '+job.email:''].filter(Boolean).join('\n');
  return job;
}
function quoteJobRead_(body){
  var company=workCalendarCompany_(body),u=auth_(body,['Admin','Technician']);
  if(!permissionAllowed_(u,company,'calendar.edit')||!permissionAllowed_(u,company,'calendar.view'))throw Error('Calendar scheduling and view permission required');
  var job=quoteJobLookup_(body.jobNo,company),bookings=workCalendarList_(u,company,{bookingId:job.bookingId});
  return {ok:true,job:job,booking:bookings[0]||null};
}
function quoteJobBindBooking_(input,company){
  if(!input.jobListId){if(/^qjl-/.test(String(input.id||'')))throw Error('Quote Job List reference is required');return input;}
  if(input.jobListId!==QUOTE_JOB_LIST_ID_)throw Error('Unknown job list');
  var job=quoteJobLookup_(input.jobNo,company);
  if(input.id!==job.bookingId)throw Error('Job booking ID does not match the Quote Job List');
  // Resolve these fields on the server so an old browser tab cannot cross companies.
  return Object.assign({},input,{customer:job.customer,site:job.site,jobNo:job.jobNo,jobType:'Site Visit',jobListId:QUOTE_JOB_LIST_ID_});
}


/* Customer lifecycle: company-scoped, manager-only register. Never writes source job lists.
 * New workbook is created by the script owner on first explicit write; existing sharing unchanged.
 * Public access is via revocable per-customer capability, not name/address/ID lookup. */
var SC_VERSION_='service-centre-20261229-2',SC_PROP_='SERVICE_CENTRE_PRIVATE_BOOK_V1';
function scText_(v,max){v=String(v==null?'':v).trim();if(v.length>(max||300))throw Error('Text too long');return v;}
function scDay_(v){v=String(v||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||isNaN(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('Use a valid date (YYYY-MM-DD)');return v;}
function scToday_(){return Utilities.formatDate(new Date(),'Africa/Johannesburg','yyyy-MM-dd');}
function scAddMonths_(date,months){var p=scDay_(date).split('-').map(Number),last=new Date(Date.UTC(p[0],p[1]-1+months+1,0)).getUTCDate();return new Date(Date.UTC(p[0],p[1]-1+months,Math.min(last,p[2]))).toISOString().slice(0,10);}
function scDays_(from,to){return Math.round((Date.parse(scDay_(to))-Date.parse(scDay_(from)))/86400000);}
function scHash_(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(value),Utilities.Charset.UTF_8).map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function scIdentity_(company,name,site){return scHash_(JSON.stringify([company,String(name).trim(),String(site).trim()]));}
function scCompany_(body){var company=String(body.company||'Flagship Solar');if(['Flagship Solar','Hi Service'].indexOf(company)<0)throw Error('Company unavailable');return company;}
function scAdmin_(body){var u=auth_(body,'Admin'),c=scCompany_(body);if(u.role!=='Admin'||!permissionAllowed_(u,c,'users.manage'))throw Error('Administrator permission required');return {user:u,company:body.testMode===true?'QA '+c:c};}
function scLock_(f){var lock=LockService.getScriptLock();lock.waitLock(30000);try{return f();}finally{lock.releaseLock();}}
function scBook_(create){var p=PropertiesService.getScriptProperties(),id=p.getProperty(SC_PROP_);if(!id&&create){var b=qaSheets_.create('Private Service Centre - Flagship & Hi Service');id=b.getId();p.setProperty(SC_PROP_,id);}return id?qaSheets_.openById(id):null;}
function scSheet_(book,tab){return crSheet_(book,tab,['Company','ID','JSON']);}
function scRows_(book,tab,company){if(!book)return [];var sh=book.getSheetByName(tab);if(!sh||sh.getLastRow()<2)return [];return sh.getRange(2,1,sh.getLastRow()-1,3).getValues().map(function(r,i){return {row:i+2,company:String(r[0]),id:String(r[1]),data:JSON.parse(String(r[2]))};}).filter(function(r){return r.company===company;});}
function scPut_(book,tab,company,id,data){var sh=scSheet_(book,tab),old=scRows_(book,tab,company).filter(function(r){return r.id===id;})[0],v=[company,id,JSON.stringify(data)];if(old)sh.getRange(old.row,1,1,3).setValues([v]);else sh.appendRow(v);}
function scEquipment_(card){
 var s=card.data&&card.data.sections||{},out=[];
 function item(kind,model,serial,installation){model=String(model||'').trim().slice(0,300);serial=String(serial||'').trim().slice(0,300);if(!model&&!serial)return;out.push({kind:kind,model:model||kind,serial:serial,installationCandidate:installation?card.date:null,source:card.number||card.id});}
 var solar=s.fullsolar||{};item('Inverter',solar.inverter,solar.inverterSerial,false);
 var serials=String(solar.batterySerials||'').split(/[\r\n,;]+/).map(function(x){return x.trim();}).filter(Boolean);
 if(serials.length)serials.forEach(function(x){item('Battery',solar.battery,x,false);});else item('Battery',solar.battery,'',false);
 var hp=s.heatpump||{};item('Heat pump',[hp.make,hp.model].filter(Boolean).join(' '),hp.serial,false);
 var gas=s.gas||{};item('Gas appliance',gas.appliance,gas.serial,false);
 var gen=s.generator||{};item('Generator',gen.generator,gen.serial,false);
 var pl=s.plumbing||{};item('Plumbing equipment',pl.equipment,'',false);
 var svc=s.service||{};(Array.isArray(svc.equipment)?svc.equipment:[]).slice(0,30).forEach(function(e){if(e&&typeof e==='object')item(String(e.kind||'Equipment').slice(0,60),e.model,e.serial,false);});
 return out;
}
function scBuildDirectory_(company,jobRows,cards){
 var groups={},unlinked=0,review=[],counts={active:0,completed:0,cards:0};
 function ensure(name,site){name=String(name||'').trim();site=String(site||'').trim();if(!name||!site){unlinked++;return null;}var id=scIdentity_(company,name,site);if(!groups[id])groups[id]={id:id,customer:name,site:site,history:[],candidates:[]};return groups[id];}
 jobRows.forEach(function(j){if(j.company!==company)return;counts[j.state]++;var g=ensure(j.customer,j.site);if(!g){review.push({source:'Quote Job List',number:j.number,customer:j.customer||'',site:j.site||'',status:j.state});return;}g.history.push({source:'Quote Job List',number:j.number,status:j.state==='completed'?'Completed job (date not recorded)':'Active job / quotation',date:null,summary:j.description||''});(j.completedDates||[]).forEach(function(day){g.history.push({source:'Calendar completion log',number:j.number,status:'Completed appointment',date:day,summary:''});});});
 cards.forEach(function(card){counts.cards++;var g=ensure(card.customer,card.site);if(!g){review.push({source:'Job Card',number:card.number,customer:card.customer||'',site:card.site||'',status:card.status});return;}g.history.push({source:'Job Card',number:card.number,status:card.status,date:card.date||null,summary:card.types||''});if(card.status!=='SUBMITTED')return;
  scEquipment_(card).forEach(function(a){var id=scHash_(JSON.stringify([g.id,a.kind,a.serial||a.source,a.model]));if(!g.candidates.some(function(x){return x.id===id;}))g.candidates.push(Object.assign({id:id},a));});});
 var out=Object.keys(groups).map(function(k){var g=groups[k];g.history.sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''));});return g;}).sort(function(a,b){return a.customer.localeCompare(b.customer)||a.site.localeCompare(b.site);});
 return {profiles:out,unlinked:unlinked,review:review,counts:counts};
}
function scDirectory_(company){
 if(/^QA /.test(company)){var name='DEMO Service Client',site='Isolated QA site',id=scIdentity_(company,name,site);return {profiles:[{id:id,customer:name,site:site,history:[{source:'Job Card',number:'QA-001',status:'SUBMITTED',date:'2025-12-31',summary:'Synthetic installation'}],candidates:[{id:scHash_(id+'-asset'),model:'QA demonstration inverter',serial:'QA-'+company.slice(3).replace(/ /g,''),installationCandidate:'2025-12-31',source:'QA-001'}]}],unlinked:0,review:[],counts:{active:0,completed:0,cards:1}};}
 var book=qaSheets_.openById(QUOTE_JOB_LIST_ID_),rows=[];
 [['Sheet1','active'],['Jobs completed','completed']].forEach(function(pair){var sh=book.getSheetByName(pair[0]);if(!sh||sh.getLastRow()<2)return;var data=sh.getRange(1,1,sh.getLastRow(),sh.getLastColumn()).getDisplayValues(),h=data.shift(),idx={};['Job No','Company Name','Client Name','Address','Description'].forEach(function(k){idx[k]=h.indexOf(k);if(idx[k]<0)throw Error('Unrecognised job list schema');});data.forEach(function(r){var number=String(r[idx['Job No']]||'').trim(),c=quoteJobCompany_(r[idx['Company Name']]);if(!number||c!==company)return;rows.push({company:c,number:number,customer:r[idx['Client Name']],site:r[idx.Address],description:r[idx.Description],state:pair[1]});});});
 var completed=book.getSheetByName('Job Completion Log'),latest={};if(completed&&completed.getLastRow()>1){var values=completed.getRange(1,1,completed.getLastRow(),10).getValues(),h=values.shift();if(h[0]==='Appointment ID'&&h[1]==='Company'&&h[2]==='Job No'&&h[5]==='Status'&&h[9]==='Occurrence Date'){values.forEach(function(r){if(quoteJobCompany_(r[1])!==company||!r[0]||!r[2])return;var day=dateStr_(r[9]);if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;var key=JSON.stringify([r[0],day]);latest[key]={number:String(r[2]).trim(),date:day,status:r[5]};});}}
 rows.forEach(function(j){j.completedDates=Object.keys(latest).map(function(k){return latest[k];}).filter(function(x){return x.number===j.number&&x.status==='COMPLETED';}).map(function(x){return x.date;}).filter(function(d,i,a){return a.indexOf(d)===i;});});
 var sh=jobCardsSheet_(),cards=[];if(sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,12).getValues().forEach(function(r){if(!r[0])return;var d=crJobDecode_(r[11],false),c=d.company==='Hi Service'?'Hi Service':'Flagship Solar';if(c!==company)return;cards.push({id:String(r[0]),number:String(r[1]),customer:String(r[2]),site:String(r[3]),date:dateStr_(r[4]),types:String(r[6]),status:String(r[7]),data:d});});
 return scBuildDirectory_(company,rows,cards);
}
function scPlan_(asset,today){var first=asset.installedOn&&asset.intervalMonths?scAddMonths_(asset.installedOn,asset.intervalMonths):null,next=asset.intervalMonths&&(asset.lastService||asset.installedOn)?scAddMonths_(asset.lastService||asset.installedOn,asset.intervalMonths):null,days=next?scDays_(today,next):null;return Object.assign({},asset,{firstService:first,nextService:next,days:days,reminder:days===null?null:days<0?'Overdue':days<=7?'7 days':days<=30?'30 days':days<=60?'60 days':null});}
function scProfile_(directory,id){var p=directory.profiles.filter(function(x){return x.id===id;})[0];if(!p)throw Error('Customer/site no longer found; reconcile source before proceeding');return p;}
function scReminderRows_(book,company,today){
 if(!book)return [];
 var assets=scRows_(book,'Assets',company),existing=scRows_(book,'Reminders',company),out=[];
 assets.forEach(function(a){var plan=scPlan_(a.data,today);if(!plan.reminder)return;var id=scHash_(JSON.stringify([a.id,plan.nextService,plan.reminder])),prior=existing.filter(function(r){return r.id===id;})[0];
  var value=prior?prior.data:{customerId:a.data.customerId,assetId:a.id,model:a.data.model,due:plan.nextService,stage:plan.reminder,status:'pending',createdAt:new Date().toISOString()};
  if(!prior)scPut_(book,'Reminders',company,id,value);out.push(Object.assign({id:id},value));
 });return out;
}
function scDailyReminders_(){return scLock_(function(){var book=scBook_(false);if(!book)return;['Flagship Solar','Hi Service'].forEach(function(c){scReminderRows_(book,c,scToday_());});});}
function scEnableReminders_(body){var a=scAdmin_(body);if(/^QA /.test(a.company))throw Error('Daily trigger is only for live companies');return scLock_(function(){if(!qaScript_.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='scDailyReminders_';}))qaScript_.newTrigger('scDailyReminders_').timeBased().everyDays(1).atHour(7).inTimezone('Africa/Johannesburg').create();return {ok:true};});}
function scReminderHandled_(body){var a=scAdmin_(body);return scLock_(function(){var book=scBook_(false),r=scRows_(book,'Reminders',a.company).filter(function(x){return x.id===body.reminderId;})[0];if(!r)throw Error('Reminder unavailable');r.data.status='handled';r.data.handledBy=a.user.username;r.data.handledAt=new Date().toISOString();scPut_(book,'Reminders',a.company,r.id,r.data);return {ok:true};});}
function scDashboard_(body){
 var auth=scAdmin_(body),directory=scDirectory_(auth.company),book=scBook_(false),today=scToday_(),assets=scRows_(book,'Assets',auth.company),requests=scRows_(book,'Requests',auth.company);
 directory.profiles.forEach(function(p){p.assets=assets.filter(function(a){return a.data.customerId===p.id;}).map(function(a){return scPlan_(Object.assign({id:a.id},a.data),today);});p.requests=requests.filter(function(r){return r.data.customerId===p.id;}).map(function(r){return Object.assign({id:r.id},r.data);});});
 var reminders=scLock_(function(){return scReminderRows_(book,auth.company,today);});
 var unmatchedAssets=assets.filter(function(a){return !directory.profiles.some(function(p){return p.id===a.data.customerId;});}).length;
 return Object.assign({ok:true,version:SC_VERSION_,today:today,reminders:reminders,unmatchedAssets:unmatchedAssets},directory);
}
function scAssetSave_(body){
 var a=scAdmin_(body),p=scProfile_(scDirectory_(a.company),body.customerId),input=body.asset||{},id=scText_(input.id||Utilities.getUuid(),100),model=scText_(input.model,300),serial=scText_(input.serial,300),interval=input.intervalMonths==null||input.intervalMonths===''||Number(input.intervalMonths)===0?null:Number(input.intervalMonths),installed=input.installedOn?scDay_(input.installedOn):null,last=input.lastService?scDay_(input.lastService):null;
 if(!model||(interval!==null&&(!Number.isInteger(interval)||interval<1||interval>120))||installed&&installed>scToday_()||last&&((installed&&last<installed)||last>scToday_()))throw Error('Enter valid equipment, dates and optional service interval (1–120 months).');
 return scLock_(function(){var book=scBook_(true),old=scRows_(book,'Assets',a.company).filter(function(x){return x.id===id;})[0];if(old&&old.data.customerId!==p.id)throw Error('Asset belongs to another customer');if(scSerialKey_(serial)&&scRows_(book,'Assets',a.company).some(function(x){return x.id!==id&&scSerialKey_(x.data.serial)===scSerialKey_(serial);}))throw Error('Serial/model already registered; reconcile existing asset');var value={customerId:p.id,model:model,serial:serial,installedOn:installed,intervalMonths:interval,lastService:last,updatedBy:a.user.username,updatedAt:new Date().toISOString()};if(old&&old.data.sourceCards)value.sourceCards=old.data.sourceCards;scPut_(book,'Assets',a.company,id,value);return {ok:true,asset:scPlan_(Object.assign({id:id},value),scToday_())};});
}
function scLink_(body){var a=scAdmin_(body),p=scProfile_(scDirectory_(a.company),body.customerId);return scLock_(function(){var book=scBook_(true),token=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,''),id=scHash_(token),now=Date.now();scPut_(book,'Tokens',a.company,id,{customerId:p.id,expires:now+30*86400000,revoked:false});return {ok:true,url:qaScript_.getService().getUrl()+'?action=servicePortal&token='+encodeURIComponent(token),expires:new Date(now+30*86400000).toISOString()};});}
function scRevoke_(body){var a=scAdmin_(body);return scLock_(function(){var book=scBook_(false);scRows_(book,'Tokens',a.company).filter(function(x){return x.data.customerId===body.customerId&&!x.data.revoked;}).forEach(function(x){x.data.revoked=true;scPut_(book,'Tokens',a.company,x.id,x.data);});return {ok:true};});}
function scAccess_(token){if(!/^[a-f0-9]{64}$/i.test(String(token||'')))throw Error('Link unavailable');var book=scBook_(false),id=scHash_(token),found=null;['Flagship Solar','Hi Service','QA Flagship Solar','QA Hi Service'].some(function(company){var x=scRows_(book,'Tokens',company).filter(function(t){return t.id===id&&!t.data.revoked&&t.data.expires>Date.now();})[0];if(x){found={company:company,customerId:x.data.customerId,book:book};return true;}return false;});if(!found)throw Error('Link unavailable');return found;}
function scPublicDashboard_(token){var a=scAccess_(token),p=scProfile_(scDirectory_(a.company),a.customerId),assets=scRows_(a.book,'Assets',a.company).filter(function(x){return x.data.customerId===p.id;}).map(function(x){var d=scPlan_(x.data,scToday_());return {id:x.id,model:d.model,serial:d.serial,installedOn:d.installedOn,firstService:d.firstService,lastService:d.lastService,nextService:d.nextService};});return {company:a.company,customer:p.customer,assets:assets,history:p.history.filter(function(h){return h.source==='Job Card'&&h.status==='SUBMITTED';}).map(function(h){return {date:h.date,number:h.number};})};}
function scRequest_(token,assetId,day){day=scDay_(day);if(day<scToday_()||scDays_(scToday_(),day)>365)throw Error('Choose a preferred date in the next year');return scLock_(function(){var a=scAccess_(token),asset=scRows_(a.book,'Assets',a.company).filter(function(x){return x.id===assetId&&x.data.customerId===a.customerId;})[0];if(!asset)throw Error('Equipment unavailable');var old=scRows_(a.book,'Requests',a.company).filter(function(x){return x.data.assetId===assetId&&x.data.customerId===a.customerId&&x.data.status==='requested';})[0];if(old)return {ok:true,reference:old.id,duplicate:true};var id=Utilities.getUuid();scPut_(a.book,'Requests',a.company,id,{customerId:a.customerId,assetId:assetId,model:asset.data.model,preferredDate:day,status:'requested',createdAt:new Date().toISOString()});return {ok:true,reference:id};});}
function scSchedule_(body){
 var a=scAdmin_(body),book=scBook_(false),request=scRows_(book,'Requests',a.company).filter(function(r){return r.id===body.requestId;})[0];
 if(!request||request.data.status!=='requested')throw Error('Open request unavailable');
 var p=scProfile_(scDirectory_(a.company),request.data.customerId),date=scDay_(body.date);
 if(date<scToday_()||!body.startTime||!body.endTime||!Array.isArray(body.assignedUsernames)||!body.assignedUsernames.length)throw Error('Confirm a future date, start/end and technician');
 if(typeof obDay_==='function'){if(body.capacityChecked!==true)throw Error('Review calendar and capacity first.');var day=obDay_(body);if(day.knownEvents.some(function(e){return obOverlaps_(e,date,body.startTime,body.endTime,body.assignedUsernames,'service-'+request.id);}))throw Error('Selected technician has an overlapping booking or capacity reservation.');}
 var scheduled=/^QA /.test(a.company)?{ok:true,id:'QA-simulated-'+request.id}:workCalendarSave_({action:a.company==='Hi Service'?'hiScheduleJob':'scheduleJob',company:a.company,user:body.user,pass:body.pass,event:{id:'service-'+request.id,customer:p.customer,site:p.site,date:date,startTime:body.startTime,endTime:body.endTime,assignedUsernames:body.assignedUsernames,jobType:'Equipment service',notes:'Service request '+request.id+' — '+request.data.model}});
 if(!scheduled||!scheduled.ok)throw Error('Calendar failed; request stays open');
 return scLock_(function(){request.data.status='scheduled';request.data.bookingId=scheduled.id;request.data.scheduledDate=date;request.data.reviewedBy=a.user.username;scPut_(book,'Requests',a.company,request.id,request.data);return {ok:true,bookingId:scheduled.id};});
}
function scTechnicians_(body){var a=scAdmin_(body);if(/^QA /.test(a.company))return {ok:true,technicians:[{username:'qa-tech',name:'QA synthetic technician'}]};return workCalendarTechnicians_({action:a.company==='Hi Service'?'hiCalendarTechnicians':'calendarTechnicians',company:a.company,user:body.user,pass:body.pass});}
function scRequestClose_(body){var a=scAdmin_(body);return scLock_(function(){var book=scBook_(false),r=scRows_(book,'Requests',a.company).filter(function(x){return x.id===body.requestId;})[0];if(!r||r.data.status!=='requested')throw Error('Open request unavailable');var note=scText_(body.note,300);if(!note)throw Error('Enter booking reference or reason');r.data.status='reviewed';r.data.reviewNote=note;r.data.reviewedBy=a.user.username;scPut_(book,'Requests',a.company,r.id,r.data);return {ok:true};});}
function scHtml_(token,message){
 var esc=escXeroHtml_,d=scPublicDashboard_(token),url=esc(qaScript_.getService().getUrl()),today=scToday_();
 var assets=d.assets.map(function(a){return '<article><h2>'+esc(a.model)+'</h2><p>Installed: '+esc(a.installedOn||'Not recorded')+'<br>First service: '+esc(a.firstService||'Not configured')+'<br>Last service: '+esc(a.lastService||'None recorded')+'<br><strong>Next service: '+esc(a.nextService||'Not configured')+'</strong></p><form method="post" target="_top" action="'+url+'"><input type="hidden" name="action" value="serviceBook"><input type="hidden" name="token" value="'+esc(token)+'"><input type="hidden" name="assetId" value="'+esc(a.id)+'"><label>Preferred date<input type="date" name="day" min="'+today+'" required></label><button>Book my service</button><small>The office will confirm availability.</small></form></article>';}).join('');
 var history=d.history.map(function(h){return '<li>'+esc(h.date||'Date not recorded')+' · '+esc(h.number)+'</li>';}).join('');
 return HtmlService.createHtmlOutput('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Customer service</title><style>body{font:16px system-ui;background:#eef3f5;color:#182b36;margin:0}main{max-width:720px;margin:auto;padding:20px}article{border:1px solid #ccd8df;background:white;border-radius:12px;padding:16px;margin:14px 0}h1{font-size:26px}h2{font-size:18px}input,button{padding:12px;box-sizing:border-box;width:100%;margin:8px 0}button{background:#176453;color:#fff;border:0;border-radius:8px;font-weight:bold}small{display:block;color:#465d69}</style></head><body><main><p>'+esc(d.company)+'</p><h1>'+esc(d.customer)+' — service dashboard</h1>'+(message?'<p role="status">'+esc(message)+'</p>':'')+(assets||'<p>No confirmed equipment yet. Contact the office.</p>')+'<h2>Completed Job Cards</h2><ul>'+history+'</ul></main></body></html>');
}

/* Link only a structured serial+model from a submitted card to an exact customer/site.
 * No guessed installation dates, service dates, intervals or fuzzy identity matches. */
function scSerialKey_(s){s=String(s||'').trim().toUpperCase();return s.length>=3&&!/^(N\/?A|NONE|UNKNOWN|NOT KNOWN|TBD|NIL|NO SERIAL|0+|-+)$/.test(s)?s:'';}
function scAssetImportPlan_(directory,assets){
 var found={},conflicts=[],already=0,unverified=0;
 directory.profiles.forEach(function(p){(p.candidates||[]).forEach(function(c){var serial=scSerialKey_(c.serial),model=String(c.model||'').trim();if(!serial||!model||model===c.kind){unverified++;return;}var k=serial;if(!found[k])found[k]=[];found[k].push({customerId:p.id,customer:p.customer,site:p.site,model:model,serial:String(c.serial).trim(),source:c.source,kind:c.kind||'Equipment'});});});
 var rows=[];Object.keys(found).forEach(function(k){var group=found[k],g=group[0],existing=assets.filter(function(a){return scSerialKey_(a.data.serial)===k;});if(group.some(function(x){return x.customerId!==g.customerId||x.model.toLowerCase()!==g.model.toLowerCase();})||existing.some(function(a){return a.data.customerId!==g.customerId||String(a.data.model).toLowerCase()!==g.model.toLowerCase();})){conflicts.push({serial:g.serial,reason:'Multiple customer/site or model matches — reconcile manually'});return;}if(existing.length){already++;return;}g.id=scHash_(JSON.stringify([g.customerId,k]));g.sources=group.map(function(x){return x.source;}).filter(function(x,i,a){return a.indexOf(x)===i;});rows.push(g);});return {candidates:rows,conflicts:conflicts,already:already,unverified:unverified};}
function scAssetImport_(b,apply){var a=scAdmin_(b),dir=scDirectory_(a.company);if(!apply){var plan=scAssetImportPlan_(dir,scRows_(scBook_(false),'Assets',a.company));return Object.assign({ok:true,profileCount:dir.profiles.length,unlinked:dir.unlinked},plan);}if(b.confirm!==true||!Array.isArray(b.ids)||!b.ids.length||b.ids.length>100||new Set(b.ids).size!==b.ids.length)throw Error('Confirm 1–100 verified equipment candidates.');return scLock_(function(){var book=scBook_(true),plan=scAssetImportPlan_(dir,scRows_(book,'Assets',a.company)),selected=plan.candidates.filter(function(x){return b.ids.includes(x.id);});if(selected.length!==b.ids.length)throw Error('Equipment candidates changed. Reload the preview; do not duplicate existing records.');selected.forEach(function(x){scPut_(book,'Assets',a.company,x.id,{customerId:x.customerId,model:x.model,serial:x.serial,installedOn:null,lastService:null,intervalMonths:null,sourceCards:x.sources,updatedBy:a.user.username,updatedAt:new Date().toISOString()});});return {ok:true,registered:selected.length};});}
