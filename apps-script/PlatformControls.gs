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
function pcStatus_(b){var c=pcCompany_(b.company),u=pcOwner_(b),p=pcProps_(),id=pcCandidate_(c),candidate=null;if(id){var prefix=pcPrefix_(c,id);candidate={id:id,connected:!!p.getProperty(prefix+'XERO_REFRESH_TOKEN'),choices:JSON.parse(p.getProperty(prefix+'PC_ORGS')||'[]')};}var a=pcDescriptor_(c,pcActive_(c));return {ok:true,version:PC_VERSION_,company:c,platformOwner:true,user:u.username,active:{id:a.id,mode:a.mode,tenantName:a.tenantName,connected:a.connected},candidate:candidate,internalAccounting:'planned; not enabled',redirectUri:ScriptApp.getService().getUrl()};}
function pcReturn_(c){return 'https://vanrooyenm244-alt.github.io/'+(c==='Hi Service'?'Hi-Service':'Flagship-Solar')+'/#platform-settings';}
function pcCreateCandidate_(b){
 var c=pcCompany_(b.company),u=pcOwner_(b),p=pcProps_(),id=String(b.clientId||'').trim(),secret=String(b.clientSecret||''),sales=String(b.salesAccount||'').trim(),tax=String(b.taxType||'OUTPUT3').trim();
 if(!/^[a-zA-Z0-9-]{10,100}$/.test(id)||secret.length<16||secret.length>300||sales.length>30||tax.length>30)throw Error('Enter a separate Xero OAuth client ID and secret; verify sales account and tax mapping.');
 return pcLocked_(function(){var entries=p.getProperties();if(id===p.getProperty('XERO_CLIENT_ID')||Object.keys(entries).some(function(k){return /^PC_CONN_.*_XERO_CLIENT_ID$/.test(k)&&entries[k]===id;}))throw Error('Use a new independent OAuth client. Existing R&D or other connection credentials cannot be reused.');
 if(Object.keys(entries).filter(function(k){return k.indexOf('PC_CONN_'+pcCode_(c)+'_')===0&&/_XERO_CLIENT_ID$/.test(k);}).length>=10)throw Error('Connection limit reached. Review retired connections before adding another.');
 var ref=Utilities.getUuid(),prefix=pcPrefix_(c,ref);p.setProperties([[ 'XERO_CLIENT_ID',id],['XERO_CLIENT_SECRET',secret],['XERO_SALES_ACCOUNT',sales],['XERO_TAX_TYPE',tax]].reduce(function(o,x){o[prefix+x[0]]=x[1];return o;},{}));p.setProperty('PC_CANDIDATE_'+pcCode_(c),ref);pcLog_(u,'platform.accounting.candidate',c+' / '+ref);return {ok:true,id:ref};});
}
function pcLocked_(fn){var l=LockService.getScriptLock();l.waitLock(25000);try{return fn();}finally{l.releaseLock();}}
function pcStart_(b){var c=pcCompany_(b.company),u=pcOwner_(b),id=pcCandidate_(c),p=pcProps_();if(!id)throw Error('Save an independent candidate first.');return pcLocked_(function(){var prefix=pcPrefix_(c,id);if(pcActive_(c)===id)throw Error('Create a new independent candidate to reconnect; active credentials will not be overwritten.');var state='pc-'+Utilities.getUuid()+'-'+Utilities.getUuid();p.setProperty('PC_OAUTH_'+state,JSON.stringify({company:c,id:id,expires:Date.now()+15*60000}));pcLog_(u,'platform.accounting.oauth.start',c+' / '+id);return {ok:true,authUrl:XERO_AUTH_+'?'+['response_type=code','client_id='+encodeURIComponent(p.getProperty(prefix+'XERO_CLIENT_ID')),'redirect_uri='+encodeURIComponent(ScriptApp.getService().getUrl()),'scope='+encodeURIComponent(XERO_SCOPES_),'state='+encodeURIComponent(state)].join('&')};});}
function pcCallback_(q){
 try{
  var state=String(q.state||'');if(!/^pc-[a-f0-9-]{73}$/.test(state))throw Error('Invalid state');
  var p=pcProps_(),saved=pcLocked_(function(){var key='PC_OAUTH_'+state,v=p.getProperty(key);if(!v)throw Error('Expired state');p.deleteProperty(key);return JSON.parse(v);});
  var c=pcCompany_(saved.company),id=saved.id,prefix=pcPrefix_(c,id);if(saved.expires<Date.now()||pcCandidate_(c)!==id||pcActive_(c)===id||q.error||!q.code)throw Error('Connection cancelled or expired');
  var basic=Utilities.base64Encode(p.getProperty(prefix+'XERO_CLIENT_ID')+':'+p.getProperty(prefix+'XERO_CLIENT_SECRET'));
  var t=UrlFetchApp.fetch(XERO_TOKEN_URL_,{method:'post',contentType:'application/x-www-form-urlencoded',headers:{Authorization:'Basic '+basic},payload:{grant_type:'authorization_code',code:String(q.code),redirect_uri:ScriptApp.getService().getUrl()},muteHttpExceptions:true});
  if(t.getResponseCode()<200||t.getResponseCode()>=300)throw Error('Token exchange failed');
  var j=JSON.parse(t.getContentText());if(!j.access_token||!j.refresh_token)throw Error('Missing tokens');
  var conn=UrlFetchApp.fetch(XERO_CONN_,{headers:{Authorization:'Bearer '+j.access_token,Accept:'application/json'},muteHttpExceptions:true});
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
