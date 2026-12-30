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
 if(!id){var book=SpreadsheetApp.create(c+' - Customer Quote Register');id=book.getId();var sheet=book.getSheets()[0];sheet.setName('Issued Quotes');sheet.getRange(1,1,1,QA_HEADERS_.length).setValues([QA_HEADERS_]).setFontWeight('bold');sheet.setFrozenRows(1);p.setProperty(prop,id);}
 if(!p.getProperty('QA_SIGNING_SECRET_V1')&&create)p.setProperty('QA_SIGNING_SECRET_V1',Utilities.getUuid()+Utilities.getUuid()+Utilities.getUuid());
 var sh=SpreadsheetApp.openById(id).getSheetByName('Issued Quotes');if(!sh)throw Error('Quote register is missing. Contact the administrator.');return sh;
}
function qaFind_(sh,col,value){if(!sh||sh.getLastRow()<2)return [];return sh.getRange(2,col,sh.getLastRow()-1,1).createTextFinder(String(value)).matchEntireCell(true).findAll().map(function(cell){var row=cell.getRow(),v=sh.getRange(row,1,1,6).getValues()[0],json=String(v[4]);if(qaSign_(json)!==String(v[5]))throw Error('Quote register integrity check failed.');var r=JSON.parse(json);if(r.key!==v[0]||r.source!==v[1]||r.tokenHash!==v[2]||r.state!==v[3])throw Error('Quote register index integrity check failed.');return {row:row,r:r};});}
function qaWrite_(sh,rec){var r=rec.r;r.updatedAt=new Date().toISOString();var json=JSON.stringify(r);if(json.length>45000)throw Error('Quote is too large for central storage.');var row=[r.key,r.source,r.tokenHash,r.state,json,qaSign_(json)];if(rec.row)sh.getRange(rec.row,1,1,6).setValues([row]);else{sh.appendRow(row);rec.row=sh.getLastRow();}SpreadsheetApp.flush();}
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
function qaResult_(r){return {ok:true,version:QA_VERSION_,status:r.state,quoteID:r.quoteID||'',quoteNumber:r.quoteNumber||'',url:r.state==='SENT'||r.state==='ACCEPTED'||r.state==='ACCEPTANCE_PENDING'?ScriptApp.getService().getUrl()+'?action=quoteReview&company='+qaCode_(r.company)+'&token='+qaToken_(r.key):'',total:r.details.total,acceptedAt:r.acceptedAt||'',syncError:r.state==='ACCEPTANCE_PENDING'?'Awaiting Xero confirmation':undefined};}
function qaInitRetry_(){try{if(!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='qaRetryPending_';}))ScriptApp.newTrigger('qaRetryPending_').timeBased().everyMinutes(5).create();}catch(e){/* Acceptance stays durable; the office can also retry status. */}}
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
 var installationUrl=ScriptApp.getService().getUrl()+'?action=customerRequest&kind=installation&company='+encodeURIComponent(r.company)+'&token='+encodeURIComponent(token);
 var d=r.details,active=r.state==='SENT'&&d.expiry>=qaDate_(),label=r.state==='ACCEPTED'?'Accepted':r.state==='ACCEPTANCE_PENDING'?'Acceptance received – Xero confirmation pending':active?'Awaiting acceptance':'This quotation is no longer available for acceptance.';
 var money=function(n){return 'R '+Number(n).toFixed(2);},color=r.company==='Hi Service'?'#14563b':'#143352';
 var rows=d.lines.map(function(l){return '<tr><td>'+esc(l.description)+'</td><td>'+esc(String(l.quantity))+'</td><td>'+money(l.quantity*l.unitAmount)+'</td></tr>';}).join('');
 var html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+esc(r.company)+' quotation</title><style>body{font:16px system-ui;background:#eef2f4;color:#18232d;margin:0;padding:15px}main{max-width:760px;margin:auto;background:white;border-radius:14px;overflow:hidden}header{background:'+color+';color:#fff;padding:22px}section{padding:20px}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:9px;border-bottom:1px solid #ddd}td:last-child,th:last-child{text-align:right}pre{white-space:pre-wrap;font:inherit}input[type=text]{width:100%;padding:12px;box-sizing:border-box;font:inherit;border:1px solid #aab3bf;border-radius:8px}button{background:'+color+';color:white;border:0;border-radius:8px;padding:14px;width:100%;font:600 16px system-ui}button:disabled{opacity:.5}.status{background:#edf6ed;padding:14px;border-radius:8px}label{display:block;margin:12px 0}</style></head><body><main><header><h1>'+esc(r.company)+'</h1><p>Quotation '+esc(r.quoteNumber)+'</p></header><section><div id="status" class="status" role="status">'+esc(label)+'</div><h2>'+esc(d.title)+'</h2><p>Prepared for '+esc(d.client)+' · Valid until '+esc(d.expiry)+'</p><table><thead><tr><th>Item</th><th>Qty</th><th>Excl. VAT</th></tr></thead><tbody>'+rows+'</tbody></table><p>Subtotal: '+money(d.sub)+'<br>VAT: '+money(d.vat)+'</p><h2>Total incl. VAT: '+money(d.total)+'</h2>'+(d.scope?'<h3>Scope</h3><pre>'+esc(d.scope)+'</pre>':'')+(d.terms?'<h3>Terms and conditions</h3><pre>'+esc(d.terms)+'</pre>':'')+(active?'<form id="accept"><label>Your full name<input type="text" id="name" maxlength="120" required autocomplete="name"></label><label><input type="checkbox" id="agree" required> I accept the exact quotation, scope and terms above.</label><button id="submit" type="submit">Accept quotation</button></form><script>document.getElementById("accept").addEventListener("submit",function(e){e.preventDefault();var b=document.getElementById("submit"),s=document.getElementById("status");b.disabled=true;s.textContent="Recording acceptance…";google.script.run.withSuccessHandler(function(r){s.textContent=r.ok?(r.status==="ACCEPTED"?"Quotation accepted. Thank you.":"Acceptance received. Xero confirmation is pending."):(r.error||"Not accepted");if(r.ok){document.getElementById("accept").remove();if(r.status==="ACCEPTED")document.getElementById("installNext").hidden=false;}else b.disabled=false;}).withFailureHandler(function(){s.textContent="Connection interrupted. Retry to check the recorded status.";b.disabled=false;}).quoteCustomerDecision('+JSON.stringify(qaCode_(r.company))+','+JSON.stringify(token)+',document.getElementById("name").value,document.getElementById("agree").checked);});</script>':'')+'<p id="installNext" '+(r.state==='ACCEPTED'?'':'hidden')+'><a target="_top" style="display:block;background:'+color+';color:white;padding:14px;border-radius:8px;text-align:center;text-decoration:none;font-weight:700" href="'+esc(installationUrl)+'">Schedule installation date</a><small>Request your preferred start date. Office confirmation and payment arrangements are still required.</small></p></section></main></body></html>';
 return HtmlService.createHtmlOutput(html);
}

function qaInbox_(body){var c=qaCompany_(body.company);auth_(body,'Admin');return qaLock_(function(){var sh=qaBook_(c,false),rows=[];if(sh){['ACCEPTED','ACCEPTANCE_PENDING'].forEach(function(state){qaFind_(sh,4,state).slice(-25).forEach(function(rec){var r=rec.r;rows.push({quoteNumber:r.quoteNumber,client:r.details.client,total:r.details.total,status:r.state,acceptedAt:r.acceptedAt||r.xeroConfirmedAt||'',owner:r.owner});});});}rows.sort(function(a,b){return String(b.acceptedAt).localeCompare(String(a.acceptedAt));});return {ok:true,quotes:rows.slice(0,50)};});}

function qaHealth_(body){
 auth_(body,'Admin');return qaLock_(function(){var results=['Flagship Solar','Hi Service'].map(function(c){try{
 var sh=qaBook_(c,true),book=SpreadsheetApp.openById(qaProps_().getProperty('QA_BOOK_'+qaCode_(c).toUpperCase())),h=book.getSheetByName('Health')||book.insertSheet('Health'),nonce=Utilities.getUuid(),cell=h.getRange('A1:B1');
 cell.setValues([[nonce,qaSign_(nonce)]]);SpreadsheetApp.flush();var row=cell.getValues()[0],ok=row[0]===nonce&&row[1]===qaSign_(nonce);cell.clearContent();return {company:c,ok:ok,name:book.getName()};
 }catch(e){return {company:c,ok:false,error:String(e.message||e)};} });var x={};try{x=xeroStatus_();}catch(e){x={error:String(e.message||e)};}return {ok:true,allPassed:results.every(function(r){return r.ok;}),version:QA_VERSION_,registers:results,xeroConnected:!!x.connected,tenantName:x.tenantName||'',xeroError:x.error||''};});
}
