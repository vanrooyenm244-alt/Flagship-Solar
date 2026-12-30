/* Public customer intake: existing private booking register and revision-specific quotes.
 * No payment collection, invoice creation, automatic appointment or Xero mutation. */
function cjLanding_(c){return 'https://vanrooyenm244-alt.github.io/'+(c==='Hi Service'?'Hi-Service':'Flagship-Solar')+'/services.html';}
function cjKind_(v){if(v!=='quote'&&v!=='installation')throw Error('Request unavailable');return v;}
function cjQuote_(company,token,scope){
 if(/^QA /.test(scope))return {key:'QA-installation-demo',company:company,quoteNumber:'QA-DEMO',details:{client:'QA synthetic customer',title:'Synthetic installation'}};
 var r=qaPublicRecord_(qaCode_(company),token).rec.r;if(r.state!=='ACCEPTED')throw Error('Accept the quotation first. If Xero confirmation is pending, reopen the quotation once confirmed.');return r;
}
function cjInstallCheck_(b,r){
 if(r.kind!=='installation')return;
 if(b.installationReady!==true)throw Error('Confirm installation readiness and payment arrangements first.');
 if(b.testMode===true)return;
 var c=obCompany_(b.company),rows=qaFind_(qaBook_(c,false),1,r.quoteKey);
 if(rows.length!==1||rows[0].r.state!=='ACCEPTED'||rows[0].r.quoteNumber!==r.quoteNumber)throw Error('The quotation is not confirmed as accepted. Review it before scheduling.');
 var quote=rows[0].r,x=qaXeroGet_(quote);qaCheck_(quote,x);
 if(['ACCEPTED','INVOICED'].indexOf(x.Status)<0)throw Error('Xero quotation is no longer accepted. Review it before scheduling.');
}
function cjPage_(kind,company,token,qa,message,received){
 kind=cjKind_(kind);company=obCompany_(company);var scope=obScope_(company,qa),e=escXeroHtml_,q=null,base=ScriptApp.getService().getUrl(),title=kind==='quote'?'Request a quote':'Schedule installation date';
 if(kind==='installation'){try{q=cjQuote_(company,token,scope);}catch(err){var review=base+'?action=quoteReview&company='+qaCode_(company)+'&token='+encodeURIComponent(String(token||''));return HtmlService.createHtmlOutput('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><h1>Installation request unavailable</h1><p>Accept the quotation and wait for confirmation before requesting the installation date.</p><a target="_top" href="'+e(review)+'">Review quotation</a>');}}
 var today=scToday_(),max=new Date(Date.parse(today)+180*86400000).toISOString().slice(0,10),brand=company==='Hi Service'?'#14563b':'#143352';
 var content='<header><a href="'+e(cjLanding_(company))+'" target="_top">'+e(company)+'</a><h1>'+title+'</h1></header>';
 if(qa)content+='<p class="qa">ISOLATED QA — no real requests, quotes or appointments.</p>';
 if(received)content+='<section><h2>Request received</h2><p role="status">'+e(message)+'</p><p>'+ (kind==='quote'?'Our office will review your requirements and contact you to prepare a quotation.':'Your preferred installation date is not confirmed. Our office will verify readiness, payment arrangements and team availability before confirming.')+'</p><a target="_top" href="'+e(cjLanding_(company))+'">Return to our services</a></section>';
 else{
  content+='<p>'+(kind==='quote'?'Tell us what you need. We will contact you to prepare a quotation or arrange a site assessment.':'Choose your preferred installation start date. No payment is collected here; the office will confirm arrangements and availability.')+'</p>';
  if(q)content+='<section><strong>Accepted quotation: '+e(q.quoteNumber)+'</strong><p>'+e(q.details.title)+'</p><p>Prepared for '+e(q.details.client)+'</p></section>';
  if(message)content+='<p role="alert">'+e(message)+'</p>';
  content+='<form method="post" target="_top" action="'+e(base)+'"><input type="hidden" name="action" value="customerRequestSubmit"><input type="hidden" name="kind" value="'+kind+'"><input type="hidden" name="company" value="'+e(company)+'"><input type="hidden" name="token" value="'+e(token||'')+'"><input type="hidden" name="qa" value="'+e(qa||'')+'"><input type="hidden" name="challenge" value="'+e(obToken_('customer-'+kind,scope,1800000))+'"><label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label>';
  content+='<label>Full name<input name="customer" required maxlength="120" autocomplete="name"'+(q?' value="'+e(q.details.client)+'" readonly':'')+'></label><label>Mobile / WhatsApp number<input name="phone" type="tel" required maxlength="30" autocomplete="tel"></label><label>Email (optional)<input name="email" type="email" maxlength="150" autocomplete="email"></label><label>Property / installation address<input name="site" required maxlength="350" autocomplete="street-address"></label>';
  if(kind==='quote')content+='<label>Service type<select name="service" required><option value="">Choose service</option>'+['Solar / inverter','Electrical','Gas','Plumbing','Heat pump / geyser','Other'].map(function(v){return '<option>'+e(v)+'</option>';}).join('')+'</select></label>';
  content+='<label>'+(kind==='quote'?'What would you like a quote for?':'Access arrangements or notes (optional)')+'<textarea rows="4" name="details" maxlength="1200" '+(kind==='quote'?'required':'')+'></textarea></label>';
  content+='<label>'+(kind==='quote'?'Preferred date for site assessment (optional)':'Preferred installation start date')+'<input type="date" name="day" min="'+today+'" max="'+max+'" '+(kind==='installation'?'required':'')+'></label><label>Alternative date (optional)<input type="date" name="alternate" min="'+today+'" max="'+max+'"></label><label>Time preference<select name="window"><option>Any time</option><option>Morning</option><option>Afternoon</option></select></label><label class="consent"><input type="checkbox" name="consent" value="yes" required> You may contact me about this request.</label><button>'+(kind==='quote'?'Send quote request':'Request installation date')+'</button><small>This is a request, not a confirmed booking. No online payment is collected.</small></form>';
 }
 return HtmlService.createHtmlOutput('<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+title+'</title><style>*{box-sizing:border-box}body{margin:0;background:#f1f5f4;color:#182d32;font:16px system-ui}main{max-width:660px;margin:auto;padding:24px}header a{font-weight:700;color:'+brand+'}h1{font-size:clamp(27px,6vw,40px);line-height:1.1}section,form{padding:24px;background:white;border:1px solid #d6e0df;border-radius:12px;margin:16px 0}label{display:block;font-weight:600;margin:14px 0}input:not([type=checkbox]),select,textarea,button{width:100%;padding:12px;font:inherit;border:1px solid #a9b9bb;border-radius:7px;margin-top:6px}button{background:'+brand+';color:white;font-weight:700;border:0}.consent{display:flex;gap:10px;font-weight:400}.trap{position:absolute;left:-10000px}small{display:block;margin-top:12px}.qa{color:#9a4200}a{color:'+brand+'}</style></head><body><main>'+content+'</main></body></html>');
}
function cjSubmit_(f){
 var kind=cjKind_(f.kind),company=obCompany_(f.company),scope=obScope_(company,f.qa),nonce=obVerify_(f.challenge,'customer-'+kind,scope),q=kind==='installation'?cjQuote_(company,f.token,scope):null;
 if(f.website||f.consent!=='yes')throw Error('Request unavailable');
 var day=f.day?scDay_(f.day):'',alt=f.alternate?scDay_(f.alternate):'',today=scToday_(),window=String(f.window||'');
 if(kind==='installation'&&!day||day&&(day<today||scDays_(today,day)>180)||alt&&(!day||alt<today||scDays_(today,alt)>180||alt===day))throw Error('Choose preferred dates within the next 180 days; the alternate must differ.');
 if(['Any time','Morning','Afternoon'].indexOf(window)<0)throw Error('Choose a time preference.');
 var service=q?'Installation':String(f.service||'');if(!q&&['Solar / inverter','Electrical','Gas','Plumbing','Heat pump / geyser','Other'].indexOf(service)<0)throw Error('Choose a service type.');
 var email=scText_(f.email,150);if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Check your email address.');
 var data={kind:kind,customer:q?q.details.client:obText_(f.customer,120,'Name'),phone:obPhone_(f.phone),email:email,site:obText_(f.site,350,'Service address'),service:service,details:q?scText_(f.details,1200):obText_(f.details,1200,'Fault / work details'),preferredDate:day,alternateDate:alt,window:window,consent:true};
 if(q){data.quoteKey=q.key;data.quoteNumber=q.quoteNumber;data.quoteTitle=q.details.title;}
 // One installation request per accepted revision. Customer may contact the office for changes.
 return scLock_(function(){var book=scBook_(true),rows=scRows_(book,OB_TAB_,scope),id='OB-'+(q?'I-'+scHash_(scope+'|'+q.key).slice(0,32):nonce),old=rows.find(function(r){return r.id===id;}),fingerprint=scHash_(JSON.stringify(data));
 if(old){if(!q&&old.data.fingerprint!==fingerprint)throw Error('This form was already submitted. Open a new form.');return {reference:id,duplicate:true};}
 var recent=rows.filter(function(x){return Date.parse(x.data.createdAt)>Date.now()-86400000;});if(recent.length>=100||recent.filter(function(x){return x.data.phone===data.phone;}).length>=3)throw Error('Too many requests. Please contact the office.');
 data.status='requested';data.createdAt=new Date().toISOString();data.fingerprint=fingerprint;scPut_(book,OB_TAB_,scope,id,data);return {reference:id};});
}
