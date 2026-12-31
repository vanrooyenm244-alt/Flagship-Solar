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
 kind=cjKind_(kind);company=obCompany_(company);var scope=obScope_(company,qa),e=escXeroHtml_,q=null,base=qaScript_.getService().getUrl(),title=kind==='quote'?'Request a quote':'Schedule installation date';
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


/** Shared scheduling store. Calendar credentials never leave Apps Script. */
var WORK_GOOGLE_CALENDAR_ID_='mjflagship@gmail.com';
function setupGoogleCalendar(){
  var calendar=qaDisabled_.getCalendarById(WORK_GOOGLE_CALENDAR_ID_);
  if(!calendar)throw Error('This script account cannot access mjflagship@gmail.com Calendar.');
  var result=workGoogleRequest_('get','',null,null);
  Logger.log('Google Calendar connected: '+result.id+' ('+result.summary+')');
  return {ok:true,calendarId:result.id,name:result.summary};
}
function workGoogleRequest_(method,path,data,etag){
  var options={method:method,headers:{Authorization:'Bearer '+qaScript_.getOAuthToken()},muteHttpExceptions:true};
  if(data){options.contentType='application/json';options.payload=JSON.stringify(data);}
  if(etag)options.headers['If-Match']=etag;
  var response=qaDisabled_.fetch('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(WORK_GOOGLE_CALENDAR_ID_)+path,options);
  var code=response.getResponseCode(),text=response.getContentText(),body=text?JSON.parse(text):{};
  if(code>=200&&code<300)return body;
  var error=Error(code===412?'This booking changed in Google Calendar. Refresh before editing.':code===401||code===403?'Google Calendar access needs authorisation. Run setupGoogleCalendar in the Apps Script editor as mjflagship@gmail.com.':('Google Calendar request failed ('+code+'). '+(body.error&&body.error.message||'')));
  error.googleCode=code;throw error;
}
function workGoogleId_(company,id){
  return 'fs'+Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,company+'|'+id,Utilities.Charset.UTF_8).map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');
}
// Expanded recurring instances add a date/time suffix to the base Google ID.
function workGoogleValidId_(id){return /^[a-v0-9_]+(?:_\d{8}T\d{6}Z)?$/.test(String(id||''));}
function workGoogleNextDay_(date){return new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);}
function workGoogleCompany_(event){
  var meta=event.extendedProperties&&event.extendedProperties.private||{};
  if(meta.company==='Hi Service'||meta.company==='Flagship Solar')return meta.company;
  return /^\[Hi Service\]/i.test(event.summary||'')?'Hi Service':/^\[Flagship(?: Solar)?\]/i.test(event.summary||'')?'Flagship Solar':'';
}
function workGoogleFrom_(event){
  var meta=event.extendedProperties&&event.extendedProperties.private||{},allDay=!!(event.start&&event.start.date);
  var start=event.start||{},end=event.end||{};
  function date(value){return value?Utilities.formatDate(new Date(value),'Africa/Johannesburg','yyyy-MM-dd'):'';}
  function time(value){return value?Utilities.formatDate(new Date(value),'Africa/Johannesburg','HH:mm'):'';}
  var instance=!!event.recurringEventId;
  var out={id:instance?'gcal:'+event.id:meta.appId||'gcal:'+event.id,source:'google',company:workGoogleCompany_(event),googleEventId:event.id,googleEtag:event.etag||'',seriesAppId:meta.appId||(instance?'gcal:'+event.recurringEventId:''),
    customer:String(event.summary||'').replace(/^\[(?:Hi Service|Flagship(?: Solar)?)\]\s*/i,''),site:event.location||'',notes:event.description||'',
    date:allDay?start.date:date(start.dateTime),endDate:allDay&&end.date?new Date(Date.parse(end.date+'T00:00:00Z')-86400000).toISOString().slice(0,10):date(end.dateTime),
    startTime:allDay?'':time(start.dateTime),endTime:allDay?'':time(end.dateTime),startAt:Date.parse(start.dateTime||start.date||''),endAt:Date.parse(end.dateTime||end.date||'')-(allDay?1:0),
    allDay:allDay,timeZone:'Africa/Johannesburg',recurrences:event.recurrence||[],technician:meta.technician||'',assignedUsernames:[],jobType:meta.jobType||'',jobNo:meta.jobNo||'',jobListId:meta.jobListId||'',
    status:event.status==='cancelled'?'ARCHIVED':'SCHEDULED',sourceUrl:event.htmlLink||'',updatedAt:Date.parse(event.updated)||0};
  try{out.assignedUsernames=JSON.parse(meta.assignedUsernames||'[]');}catch(ignore){}
  return out;
}
function workGoogleResource_(event){
  var endDate=event.endDate||event.date,allDay=event.allDay===true||!event.startTime;
  var body={summary:'['+event.company+'] '+event.customer,location:event.site,description:event.notes,
    start:allDay?{date:event.date}:{dateTime:event.date+'T'+event.startTime+':00+02:00',timeZone:'Africa/Johannesburg'},
    end:allDay?{date:workGoogleNextDay_(endDate)}:{dateTime:endDate+'T'+event.endTime+':00+02:00',timeZone:'Africa/Johannesburg'},
    recurrence:event.recurrences||[],reminders:{useDefault:false,overrides:[{method:'popup',minutes:30},{method:'popup',minutes:5}]},
    extendedProperties:{private:{appId:event.id,company:event.company,assignedUsernames:JSON.stringify(event.assignedUsernames),technician:event.technician,jobType:event.jobType,jobNo:event.jobNo,jobListId:event.jobListId||''}}};
  if(!allDay&&!event.endTime)throw Error('An end time is required for a timed booking.');
  var bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(body),Utilities.Charset.UTF_8);
  body.extendedProperties.private.requestHash=bytes.map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');
  return body;
}
function workGoogleSave_(event,input){
  var id=input.googleEventId||workGoogleId_(event.company,event.id),existing=null;
  if(!workGoogleValidId_(id))throw Error('Invalid Google event ID');
  try{existing=workGoogleRequest_('get','/events/'+encodeURIComponent(id));}catch(error){if(error.googleCode!==404)throw error;}
  var resource=workGoogleResource_(event);
  if(existing){
    var meta=existing.extendedProperties&&existing.extendedProperties.private||{};
    if(meta.timeTreeManaged==='1')throw Error('Edit this source booking in TimeTree.');
    if(workGoogleCompany_(existing)!==event.company||meta.appId!==event.id&&event.id!=='gcal:'+id)throw Error('Booking belongs to another company or job.');
    if(existing.status==='cancelled')throw Error('This booking was cancelled in Google Calendar. Create a new booking.');
    if(!input.googleEtag){
      if(meta.requestHash===resource.extendedProperties.private.requestHash)return workGoogleFrom_(existing);
      throw Error('This booking already exists. Refresh and edit the existing booking.');
    }
    // Preserve metadata not owned by this application, including other integrations.
    resource.extendedProperties.private=Object.assign({},meta,resource.extendedProperties.private);
    if(existing.recurringEventId){
      // This is one occurrence, not a series edit. Keep the series identity.
      delete resource.recurrence;
      resource.extendedProperties.private.appId=meta.appId||'gcal:'+existing.recurringEventId;
    }
    return workGoogleFrom_(workGoogleRequest_('patch','/events/'+encodeURIComponent(id)+'?sendUpdates=none',resource,input.googleEtag));
  }
  if(input.googleEventId||input.googleEtag)throw Error('This booking no longer exists. Refresh before editing.');
  resource.id=id;
  try{return workGoogleFrom_(workGoogleRequest_('post','/events?sendUpdates=none',resource));}
  catch(error){
    if(error.googleCode!==409)throw error;
    var retry=workGoogleRequest_('get','/events/'+encodeURIComponent(id)),m=retry.extendedProperties&&retry.extendedProperties.private||{};
    if(m.company!==event.company||m.appId!==event.id||m.requestHash!==resource.extendedProperties.private.requestHash)throw Error('Booking ID conflict. Refresh before saving.');
    return workGoogleFrom_(retry);
  }
}
function workGoogleList_(u,company,body){
  if(body.bookingId){var found=workGoogleFind_(u,company,body.bookingId);return found?[found]:[];}
  var query=['maxResults=500','showDeleted=true'],window=ttCalendarWindow_(body);
  if(window&&!body.bookingId){query.push('singleEvents=true','timeMin='+encodeURIComponent(window.from+'T00:00:00+02:00'),'timeMax='+encodeURIComponent(workGoogleNextDay_(window.to)+'T00:00:00+02:00'));}
  var events=[],token='',pages=0;
  do{
    var page=workGoogleRequest_('get','/events?'+query.join('&')+(token?'&pageToken='+encodeURIComponent(token):''));
    (page.items||[]).forEach(function(item){
      if((item.extendedProperties&&item.extendedProperties.private||{}).timeTreeManaged==='1')return; // Already shown by the TimeTree source mirror.
      if(workGoogleCompany_(item)!==company)return;
      var event=workGoogleFrom_(item);
      if(body.bookingId&&event.id!==body.bookingId)return;
      if(u.role==='Worker'&&event.assignedUsernames.indexOf(u.username)<0&&!jobCardAssigned_(event.technician,u.name))return;
      events.push(event);
    });token=page.nextPageToken||'';pages++;
    if(token&&pages>=40)throw Error('Calendar response is incomplete. Narrow the date range.');
  }while(token);
  return events;
}
function workGoogleFind_(u,company,id){
  var googleId=String(id).indexOf('gcal:')===0?String(id).slice(5):workGoogleId_(company,id);
  if(!workGoogleValidId_(googleId))return null;
  var item;try{item=workGoogleRequest_('get','/events/'+encodeURIComponent(googleId));}catch(error){if(error.googleCode===404)return null;throw error;}
  if((item.extendedProperties&&item.extendedProperties.private||{}).timeTreeManaged==='1'||workGoogleCompany_(item)!==company||item.status==='cancelled')return null;
  var event=workGoogleFrom_(item);
  if(u.role==='Worker'&&event.assignedUsernames.indexOf(u.username)<0&&!jobCardAssigned_(event.technician,u.name))return null;
  return event;
}
function workGoogleStatus_(body){
  var u=auth_(body,['Admin','Technician','Worker']),company=body.company==='Hi Service'?'Hi Service':'Flagship Solar';
  if(!permissionAllowed_(u,company,'calendar.view'))throw Error('Calendar permission required');
  var calendar=workGoogleRequest_('get','');return {ok:true,calendarId:calendar.id,name:calendar.summary};
}
function workGoogleCancel_(body){
  var company=workCalendarCompany_(body),u=auth_(body,['Admin','Technician']);
  if(!permissionAllowed_(u,company,'calendar.edit'))throw Error('Calendar scheduling permission required');
  var id=String(body.googleEventId||'');if(!workGoogleValidId_(id)||!body.googleEtag)throw Error('Refresh the booking before cancelling it.');
  var event=workGoogleRequest_('get','/events/'+encodeURIComponent(id));
  if((event.extendedProperties&&event.extendedProperties.private||{}).timeTreeManaged==='1')throw Error('Cancel this source booking in TimeTree.');
  if(workGoogleCompany_(event)!==company)throw Error('Booking belongs to another company.');
  var cancelled=workGoogleRequest_('patch','/events/'+encodeURIComponent(id)+'?sendUpdates=none',{status:'cancelled'},body.googleEtag);
  var result={ok:true,id:body.eventId,googleEventId:id};
  // Google is authoritative; report a successful cancellation even if cache
  // housekeeping fails. Never ask the user to cancel the same event twice.
  try{if(typeof workCalendarCancelLocal_==='function')workCalendarCancelLocal_(workGoogleFrom_(event));}
  catch(error){result.mirrorWarning='Booking cancelled in Google; local mirror cleanup needs attention: '+String(error.message||error);}
  log_(u.username,'calendarCancel',id,company,'Google Calendar');return result;
}


/* Hi Service quote data, separate from Flagship and stock. Script owner creates a private book. */
var HI_QUOTE_CATALOG_=[{"id": "S2-2-1", "name": "Cupboard Install (Fit - R859,66) (Lab - R1053,38) = R2200", "price": 1913.04, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B2; label R2200 conflicts with D39 VAT label"}, {"id": "S2-2-3", "name": "15mm Copper Pipe P/m", "price": 289.99, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D2"}, {"id": "S2-2-5", "name": "Plum 15mm Cobra (Standard) P/m", "price": 92.5, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F2"}, {"id": "S2-3-1", "name": "LP Single Pigtail Reg Installation (4kg/h)(PEX)(2m)", "price": 2505.54, "basis": "incl", "category": "Gas packages & services", "source": "Sheet2!B3"}, {"id": "S2-3-3", "name": "15mm Main Shutt Off Complete", "price": 438.3, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D3"}, {"id": "S2-3-5", "name": "Plum 15mm Cobra (Lagging) P/m", "price": 196.7, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F3"}, {"id": "S2-4-1", "name": "LP Changeover Pigtail Reg Installation (4kg/h)(PEX)(2m)", "price": 2705.54, "basis": "incl", "category": "Gas packages & services", "source": "Sheet2!B4"}, {"id": "S2-4-3", "name": "15mm Isolation Shutt Off Complete", "price": 413.07, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D4"}, {"id": "S2-4-5", "name": "Plum 15mm Copper Pipe (Standard) P/m", "price": 146.79, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F4"}, {"id": "S2-5-1", "name": "LP Single Pigtail Reg Installation (4kg/h)(Copper)(2m)", "price": 2961.57, "basis": "incl", "category": "Gas packages & services", "source": "Sheet2!B5"}, {"id": "S2-5-3", "name": "22mm Copper Pipe P/m", "price": 396.76, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D5"}, {"id": "S2-5-5", "name": "Plum 15mm Copper Pipe (Lagging) P/m", "price": 250.99, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F5"}, {"id": "S2-6-1", "name": "LP Changeover Pigtail Reg Installation (4kg/h)(Copper)(2m)", "price": 3161.57, "basis": "incl", "category": "Gas packages & services", "source": "Sheet2!B6"}, {"id": "S2-6-3", "name": "22mm Ball Valve Complete", "price": 294.46, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D6"}, {"id": "S2-6-5", "name": "Plum 22mm Cobra (Standard) P/m", "price": 134.7, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F6"}, {"id": "S2-7-3", "name": "22mm Main Shutt Off Valve Complete", "price": 679.76, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D7"}, {"id": "S2-7-5", "name": "Plum 22mm Cobra (Lagging) P/m", "price": 218.41, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F7"}, {"id": "S2-8-1", "name": "LP Paloma Geyser Point Connection (22mm)(1m Pipe + 10kg Reg)", "price": 1575.24, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B8"}, {"id": "S2-8-5", "name": "Plum 22mm Copper Pipe (Standard) P/m", "price": 401.04, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F8"}, {"id": "S2-9-1", "name": "LP Geyser Point Connection (15mm)(1m Pipe + Reg)", "price": 1117.99, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B9"}, {"id": "S2-9-3", "name": "1216 Pex Pipe p/m (Buried)(No Sleeve)", "price": 47.93, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D9"}, {"id": "S2-9-5", "name": "Plum 22mm Copper Pipe (Lagging) P/m", "price": 503.74, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F9"}, {"id": "S2-10-3", "name": "1216 Pex Pipe P/m (Internal)", "price": 144.16, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D10"}, {"id": "S2-10-5", "name": "Plum 15mm Cobra Geyser Connection (Standard-Hot & Cold)", "price": 797.81, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F10"}, {"id": "S2-11-1", "name": "LP Bullnose Regulator", "price": 110, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B11"}, {"id": "S2-11-3", "name": "1216 Pex Pipe P/m (External)(Conduate)", "price": 173.39, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D11"}, {"id": "S2-11-5", "name": "Plum 15mm Copper Geyser Connection (Standard-Hot & Cold)", "price": 643.7, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F11"}, {"id": "S2-12-1", "name": "LP Swiwel Regualtor", "price": 110, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B12"}, {"id": "S2-12-3", "name": "1216 Pex Main Shutt Off Valve (Complete)", "price": 245.33, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D12"}, {"id": "S2-12-5", "name": "Plum 22mm Cobra Geyser Connection (Standard-Hot & Cold)", "price": 1196.51, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F12"}, {"id": "S2-13-1", "name": "LP Astro 4kg/h Inline Reg", "price": 220, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B13"}, {"id": "S2-13-3", "name": "1216 Pex Isolation Shutt Off Valve (Complete)", "price": 440.79, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D13"}, {"id": "S2-13-5", "name": "Plum 22mm Copper Geyser Connection (Standard-Hot & Cold)", "price": 995.31, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F13"}, {"id": "S2-14-1", "name": "LP Astro Single Pigtail 4kg/h Inline Reg", "price": 450, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B14"}, {"id": "S2-14-3", "name": "1620 Pex Pipe p/m (Buried)(No Sleeve)", "price": 60.93, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D14"}, {"id": "S2-14-5", "name": "Plum Geyser Accessories 15mm Combo (Non-Return Valve & Y-Strainer)", "price": 675.8, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F14"}, {"id": "S2-15-1", "name": "LP Astro Changeover 4kg/h Inline Reg", "price": 750, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B15"}, {"id": "S2-15-3", "name": "1620 Pex Pipe P/m (Internal)", "price": 201.13, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D15"}, {"id": "S2-15-5", "name": "Plum Geyser Accessories 22mm Combo (Non-Return Valve & Y-Strainer)", "price": 809.21, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F15"}, {"id": "S2-16-1", "name": "LP 10kg/h Red Barren Regulator", "price": 465, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B16"}, {"id": "S2-16-3", "name": "1620 Pex Pipe P/m (External)(Conduate)", "price": 206.16, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D16"}, {"id": "S2-17-1", "name": "LP 10kg/h Red Barren Changeover Regulator", "price": 1060, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B17"}, {"id": "S2-17-3", "name": "1620 Pex Main Shutt Off Valve (Complete)", "price": 248.59, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D17"}, {"id": "S2-17-5", "name": "Electrical Cable p/m", "price": 30, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F17"}, {"id": "S2-18-1", "name": "LP 12kg/h Cremonini Astro Regulator", "price": 525, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B18"}, {"id": "S2-18-3", "name": "1620 Pex Isolation Shutt Off Valve (Complete)", "price": 407.21, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D18"}, {"id": "S2-18-5", "name": "Plugand Weaterbox 4x2", "price": 235.31, "basis": "unknown", "category": "Plumbing & electrical", "source": "Sheet2!F18"}, {"id": "S2-19-1", "name": "HP 20kg/h GCE 401", "price": 1350, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B19"}, {"id": "S2-19-3", "name": "2025 Pex Pipe p/m (Buried)(No Sleeve)", "price": 79, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D19"}, {"id": "S2-20-1", "name": "Changeover Valve", "price": 160, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B20"}, {"id": "S2-20-3", "name": "2025 Pex Pipe P/m (Internal)", "price": 274.17, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D20"}, {"id": "S2-21-1", "name": "Pigtail (500mm)", "price": 185, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B21"}, {"id": "S2-21-3", "name": "2025 Pex Pipe P/m (External)(Conduate)", "price": 332.94, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D21"}, {"id": "S2-22-1", "name": "Pigtail (1m)", "price": 230, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B22"}, {"id": "S2-22-3", "name": "2025 Pex Main Shutt Off Valve (Complete)", "price": 329.43, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D22"}, {"id": "S2-23-3", "name": "2025 Pex Isolation Shutt Off Valve (Complete)", "price": 486.2, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D23"}, {"id": "S2-24-1", "name": "Call out Fee", "price": 850, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B24"}, {"id": "S2-25-1", "name": "Labour 1 Hour", "price": 750, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B25"}, {"id": "S2-25-3", "name": "Safety Signage Kit (Commercial)", "price": 169.51, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D25"}, {"id": "S2-26-1", "name": "Half Day Labour Rate 4 Hours", "price": 3000, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B26"}, {"id": "S2-27-1", "name": "Full Day Labour Rate 8 Hours", "price": 6000, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B27"}, {"id": "S2-27-3", "name": "Galv Single 9kg Gas Cage", "price": 2400, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D27"}, {"id": "S2-28-3", "name": "Galv Dbl 9kg Gas Cage", "price": 2500, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D28"}, {"id": "S2-29-1", "name": "Fan Forced Gas Geyser Service/Repair", "price": 950, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B29"}, {"id": "S2-29-3", "name": "Nutec Dbl 9kg Gas Cage", "price": 3300, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D29"}, {"id": "S2-30-1", "name": "Battery Gas Geyser Service Service/Repair", "price": 950, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B30"}, {"id": "S2-30-3", "name": "Galv Single 19kg Gas Cage", "price": 2600, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D30"}, {"id": "S2-31-1", "name": "Convector space Heater Service/Repair", "price": 750, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B31"}, {"id": "S2-31-3", "name": "Galv Dbl 19kg Gas Cage", "price": 3100, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D31"}, {"id": "S2-32-1", "name": "Roll about Space Heater Service/Repair", "price": 375, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B32"}, {"id": "S2-32-3", "name": "Nutec Dbl 19kg Gas Cage", "price": 3900, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D32"}, {"id": "S2-33-1", "name": "Heatpump Service & Repair", "price": 950, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B33"}, {"id": "S2-33-3", "name": "Galv Single 48kg Gas Cage", "price": 3400, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D33"}, {"id": "S2-34-1", "name": "Aircon Service", "price": 750, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B34"}, {"id": "S2-34-3", "name": "Galv Dbl 48kg Gas Cage", "price": 4500, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D34"}, {"id": "S2-35-3", "name": "Nutec Dbl 48kg Gas Cage", "price": 5200, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D35"}, {"id": "S2-36-1", "name": "Granite Cut", "price": 1434.78, "basis": "unknown", "category": "Gas packages & services", "source": "Sheet2!B36"}, {"id": "S2-37-3", "name": "D Cell Battery Pack", "price": 150, "basis": "unknown", "category": "Gas pipe & fittings", "source": "Sheet2!D37"}];
var HI_QUOTE_PROP_='HI_SERVICE_QUOTE_BOOK_ID_V1';
function hiQuoteUser_(body){
 var u=auth_(body);
 if(!permissionAllowed_(u,'Hi Service','estimates.view'))throw Error('Hi Service estimating permission required.');
 return u;
}
function hiQuoteBook_(u,create){
 var props=PropertiesService.getScriptProperties(),id=props.getProperty(HI_QUOTE_PROP_);
 if(!id&&create){
  if(u.role!=='Admin')throw Error('An administrator must initialise the dedicated Hi Service quote workbook.');
  var book=qaSheets_.create('Hi Service - Quotes & Recipes');
  id=book.getId();props.setProperty(HI_QUOTE_PROP_,id);
 }
 return id?qaSheets_.openById(id):null;
}
function hiQuoteSheet_(book,name,headers){
 var s=book.getSheetByName(name)||book.insertSheet(name);if(!s.getLastRow())s.getRange(1,1,1,headers.length).setValues([headers]).setFontWeight('bold').setBackground('#14563b').setFontColor('#ffffff');
 return s;
}
function hiQuoteInit_(book){
 var p=hiQuoteSheet_(book,'Price List',['ID','Description','Sell price as supplied','VAT basis (incl/excl/unknown)','Category','Source']);
 if(p.getLastRow()===1){p.getRange(2,1,HI_QUOTE_CATALOG_.length,6).setValues(HI_QUOTE_CATALOG_.map(function(x){return [x.id,x.name,x.price,x.basis,x.category,x.source];}));p.getRange(2,3,HI_QUOTE_CATALOG_.length,1).setNumberFormat('0.00');}
 hiQuoteSheet_(book,'Quote Drafts',['ID','Owner','Updated','Customer','Work','Subtotal excl VAT','VAT','Total','Data JSON']);
}
function hiQuoteCatalogRead_(body){
 var u=hiQuoteUser_(body),book=hiQuoteBook_(u,false);if(!book)return {ok:true,ready:false,items:HI_QUOTE_CATALOG_};
 var p=book.getSheetByName('Price List');if(!p||p.getLastRow()<2)return {ok:true,ready:false,items:HI_QUOTE_CATALOG_};
 var rows=p.getRange(2,1,p.getLastRow()-1,6).getValues(),seen={};
 var items=rows.filter(function(r){return r[0]&&r[1];}).map(function(r){var id=String(r[0]);if(seen[id])throw Error('Duplicate catalogue ID '+id);seen[id]=true;var price=Number(r[2]);return {id:id,name:String(r[1]),price:Number.isFinite(price)&&price>0?price:0,basis:['incl','excl'].indexOf(String(r[3]))>=0?String(r[3]):'unknown',category:String(r[4]||'Other'),source:String(r[5]||'Reviewed catalogue')};});
 return {ok:true,ready:true,items:items};
}
function hiQuoteDraftSave_(body){
 var u=hiQuoteUser_(body),d=body.draft||{},id=String(d.id||'');
 if(!/^HIQ-[A-Za-z0-9-]{8,90}$/.test(id))throw Error('Invalid quote draft ID.');
 if(!Array.isArray(d.lines)||d.lines.length>180)throw Error('Invalid quote lines.');
 if(String(d.customer||'').length>250||String(d.work||'').length>150)throw Error('Draft details too long.');
 var subtotal=0,vat=0;
 d.lines.forEach(function(x){if(typeof x.name!=='string'||x.name.length>500||!Number.isFinite(Number(x.qty))||Number(x.qty)<0||Number(x.qty)>100000||!Number.isFinite(Number(x.sale))||Number(x.sale)<0||Number(x.sale)>100000000||['incl','excl','unknown'].indexOf(x.basis)<0)throw Error('Review quote line values.');var rate=x.basis==='incl'?Number(x.sale)/1.15:Number(x.sale);if(x.basis!=='unknown'){var line=Math.round(rate*Number(x.qty)*100)/100;subtotal+=line;vat+=x.basis==='incl'?Math.round((Math.round(Number(x.sale)*Number(x.qty)*100)/100-line)*100)/100:Math.round(line*.15*100)/100;}});
 var json=JSON.stringify(d);if(json.length>45000)throw Error('Quote draft too large.');
 var lock=LockService.getScriptLock();lock.waitLock(20000);
 try{var book=hiQuoteBook_(u,true);hiQuoteInit_(book);var sh=book.getSheetByName('Quote Drafts'),rows=sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,2).getValues():[],found=-1;
 for(var i=0;i<rows.length;i++)if(String(rows[i][0])===id){if(String(rows[i][1]).toLowerCase()!==String(u.username).toLowerCase())throw Error('This quote belongs to another user.');found=i+2;break;}
 var safe=function(z){z=String(z||'');return /^[=+\-@]/.test(z)?"'"+z:z;};var vals=[id,u.username,new Date(),safe(d.customer),safe(d.work),Math.round(subtotal*100)/100,Math.round(vat*100)/100,Math.round((subtotal+vat)*100)/100,json];
 if(found>0)sh.getRange(found,1,1,vals.length).setValues([vals]);else sh.appendRow(vals);
 return {ok:true,id:id,bookId:book.getId(),updated:new Date().toISOString()};}finally{lock.releaseLock();}
}
function hiQuoteDraftList_(body){
 var u=hiQuoteUser_(body),book=hiQuoteBook_(u,false);if(!book)return {ok:true,drafts:[],ready:false};var sh=book.getSheetByName('Quote Drafts');if(!sh||sh.getLastRow()<2)return {ok:true,drafts:[],ready:true};
 var rows=sh.getRange(2,1,sh.getLastRow()-1,9).getValues(),out=[];rows.forEach(function(r){if(String(r[1]).toLowerCase()!==String(u.username).toLowerCase())return;try{out.push({id:String(r[0]),customer:String(r[3]),updated:r[2],draft:JSON.parse(String(r[8]))});}catch(e){}});
 return {ok:true,ready:true,drafts:out.reverse().slice(0,50)};
}


/* Hi Service stock data writes to its own dedicated company workbook. */
var HI_MIGRATION_TARGETS_ = {
  HiService_Stock: '1NQC_6mruzvJczvR_oQyZT__ImQ3RV4NLs8Uo3eUSAh8',
  HiService_Stock_Counts: '1NQC_6mruzvJczvR_oQyZT__ImQ3RV4NLs8Uo3eUSAh8',
  HiService_Stock_Movements: '1NQC_6mruzvJczvR_oQyZT__ImQ3RV4NLs8Uo3eUSAh8',
  Timesheets: '1sbNYYAA2kXA7net9MEeduOGNOtk3hjyBIoJfeVbDovU'
};
function hiTargetSpreadsheet_(name) {
  var id=HI_MIGRATION_TARGETS_[name];
  if(!id) throw new Error('Missing explicit Hi Service Sheet route: '+name);
  return qaSheets_.openById(id);
}

/**
 * Hi Service stock + timesheets module for the SAME Apps Script project used by Flagship.
 * Add this file to that Apps Script project, then add the two router calls shown in README.
 */
var HI_STOCK_SHEET='HiService_Stock';
var HI_COUNT_SHEET='HiService_Stock_Counts';
var HI_MOVE_SHEET='HiService_Stock_Movements';
var HI_TIME_SHEET='Timesheets';
var HI_PLACES=['Stoor','CEY 59799','CEY 67212'];
var HI_STOCK_HEAD=['Code','Description','Category','Supplier','Unit','Cost','Stoor','CEY 59799','CEY 67212','Total Stock','Active','Updated','By'];

function setupHiService(){
  var ss=hiTargetSpreadsheet_(HI_STOCK_SHEET);
  hiSheet_(ss,HI_STOCK_SHEET,HI_STOCK_HEAD);
  hiSheet_(hiTargetSpreadsheet_(HI_COUNT_SHEET),HI_COUNT_SHEET,['Timestamp','User','Location','Code','Description','Count']);
  hiSheet_(hiTargetSpreadsheet_(HI_MOVE_SHEET),HI_MOVE_SHEET,['Timestamp','User','Type','From','To','Code','Description','Qty','Reason','Reference']);
  hiTotals_();
  return 'Hi Service sheets ready';
}
function hiSheet_(ss,name,head){
  var sh=ss.getSheetByName(name)||ss.insertSheet(name);
  if(sh.getMaxColumns()<head.length)sh.insertColumnsAfter(sh.getMaxColumns(),head.length-sh.getMaxColumns());
  if(sh.getLastRow()<1)sh.getRange(1,1,1,head.length).setValues([head]).setFontWeight('bold').setBackground('#159447').setFontColor('#ffffff');
  sh.setFrozenRows(1);return sh;
}
function hiStockRows_(){
  var sh=hiTargetSpreadsheet_(HI_STOCK_SHEET).getSheetByName(HI_STOCK_SHEET);if(!sh)return[];
  var n=sh.getLastRow()-1;if(n<1)return[];
  return sh.getRange(2,1,n,HI_STOCK_HEAD.length).getValues().map(function(r,i){
    return {row:i+2,code:String(r[0]||''),item:String(r[1]||''),description:String(r[1]||''),category:String(r[2]||''),supplier:String(r[3]||''),unit:String(r[4]||'each'),cost:Number(r[5])||0,'Stoor':Number(r[6])||0,'CEY 59799':Number(r[7])||0,'CEY 67212':Number(r[8])||0,total:Number(r[9])||0,active:String(r[10]||'Yes').toLowerCase()!=='no'};
  }).filter(function(x){return x.item&&x.active;});
}
function hiTotals_(){
  var sh=hiTargetSpreadsheet_(HI_STOCK_SHEET).getSheetByName(HI_STOCK_SHEET);if(!sh)return;
  var n=sh.getLastRow()-1;if(n<1)return;var f=[];for(var i=0;i<n;i++)f.push(['=SUM(G'+(i+2)+':I'+(i+2)+')']);sh.getRange(2,10,n,1).setFormulas(f);
}
function hiFind_(codeOrName,snapshot){
  var q=String(codeOrName||'').trim().toLowerCase(),matches=(snapshot||hiStockRows_()).filter(function(x){return x.code.trim().toLowerCase()===q||x.item.trim().toLowerCase()===q;});
  if(matches.length>1)throw new Error('Duplicate stock code/description: '+codeOrName+'; review the stock sheet');
  return matches[0]||null;
}
function hiSetQty_(row,place,qty,user){
  var idx=HI_PLACES.indexOf(place);if(idx<0)throw new Error('Unknown Hi Service location');
  var sh=hiTargetSpreadsheet_(HI_STOCK_SHEET).getSheetByName(HI_STOCK_SHEET);
  sh.getRange(row,7+idx).setValue(Number(qty));sh.getRange(row,12).setValue(new Date());sh.getRange(row,13).setValue(user.username||user.name||'user');
}
function hiAdd_(u,it){
  var code=String(it.code||'').trim(),name=String(it.item||it.description||'').trim();if(!name)throw new Error('Description required');
  if((code&&hiFind_(code))||hiFind_(name))throw new Error('Item already exists');
  if(!code)code='HS-'+Utilities.getUuid().slice(0,8).toUpperCase();
  hiTargetSpreadsheet_(HI_STOCK_SHEET).getSheetByName(HI_STOCK_SHEET).appendRow([code,name,it.category||'Other',it.supplier||'',it.unit||'each',Number(it.cost)||0,0,0,0,'','Yes',new Date(),u.username||'']);
  hiTotals_();return {code:code,item:name};
}
function hiAppendBatch_(sh,rows){
  if(!rows.length)return;var at=sh.getLastRow()+1;
  if(typeof sh.getMaxRows==='function'&&sh.getMaxRows()<at+rows.length-1)sh.insertRowsAfter(sh.getMaxRows(),at+rows.length-1-sh.getMaxRows());
  sh.getRange(at,1,rows.length,rows[0].length).setValues(rows);
}
function hiApplyQtyBatch_(changed,u){
  var items=Object.keys(changed).map(function(k){return changed[k];}).sort(function(a,b){return a.row-b.row;});
  if(!items.length)return;
  var sh=hiTargetSpreadsheet_(HI_STOCK_SHEET).getSheetByName(HI_STOCK_SHEET),now=new Date();
  for(var i=0;i<items.length;){var start=items[i].row,count=1;while(i+count<items.length&&items[i+count].row===start+count)count++;
    var group=items.slice(i,i+count);
    sh.getRange(start,7,count,3).setValues(group.map(function(it){return HI_PLACES.map(function(place){return Number(it[place])||0;});}));
    sh.getRange(start,12,count,2).setValues(group.map(function(){return [now,u.username||u.name||'user'];}));i+=count;
  }
}
function hiCount_(u,place,counts){
  if(HI_PLACES.indexOf(place)<0)throw new Error('Unknown location');
  var changed=0,unknown=[],rejected=[],ss=hiTargetSpreadsheet_(HI_COUNT_SHEET),snapshot=hiStockRows_(),updates={},logs=[],now=new Date();
  var sh=hiSheet_(ss,HI_COUNT_SHEET,['Timestamp','User','Location','Code','Description','Count','Old','Movement']);
  sh.getRange(1,7,1,2).setValues([['Old','Movement']]);
  Object.keys(counts||{}).forEach(function(key){
    var it;try{it=hiFind_(key,snapshot);}catch(e){rejected.push(key);return;}var raw=counts[key],q=Number(raw);if(!it){unknown.push(key);return;}
    if(raw===null||raw===undefined||typeof raw==='boolean'||String(raw).trim()===''||!isFinite(q)||q<0||Math.floor(q)!==q){rejected.push(key);return;}
    var old=it[place];if(old!==q){it[place]=q;updates[it.row]=it;changed++;}
    logs.push([now,u.username||'',place,it.code,it.item,q,old,q-old]);
  });
  hiApplyQtyBatch_(updates,u);hiAppendBatch_(sh,logs);hiTotals_();return {changed:changed,unknown:unknown,rejected:rejected};
}
function hiMove_(u,from,to,lines,type,reason,ref,requestId){
  var ss=hiTargetSpreadsheet_(HI_MOVE_SHEET),existingLog=ss.getSheetByName(HI_MOVE_SHEET);
  requestId=String(requestId||'').trim();
  if(requestId&&existingLog&&existingLog.getLastRow()>1){var logged=existingLog.getRange(2,1,existingLog.getLastRow()-1,Math.min(11,existingLog.getMaxColumns())).getValues().filter(function(r){return String(r[10])===requestId&&String(r[1])===String(u.username)&&String(r[2])===type;});if(logged.length)return {changed:logged.length,unchanged:true};}
  if(['transfer','receive','adjust','issue'].indexOf(type)<0)throw new Error('Unknown movement type');
  if((type==='transfer'||type==='issue')&&(!from||!to||from===to))throw new Error('Choose two different locations');
  if((type==='transfer'||type==='adjust'||type==='issue')&&HI_PLACES.indexOf(from)<0)throw new Error('Unknown source');
  if((type==='transfer'||type==='receive')&&HI_PLACES.indexOf(to)<0)throw new Error('Unknown destination');
  if(type==='issue'&&(to!=='Kleinmond'||!String(ref||'').trim()))throw new Error('Kleinmond destination and job/reference required');
  if(!Array.isArray(lines)||!lines.length)throw new Error('Add stock lines first');
  // Validate the entire request, including repeated lines, before changing quantities.
  var plans=Object.create(null),order=[],snapshot=hiStockRows_();
  lines.forEach(function(l){
    var it=hiFind_(l.code||l.item,snapshot),raw=l.qty,q=Number(raw);
    if(!it)throw new Error('Unknown stock item: '+(l.code||l.item));
    if(raw===null||raw===undefined||typeof raw==='boolean'||String(raw).trim()===''||!isFinite(q)||Math.floor(q)!==q||q===0||(type!=='adjust'&&q<0))throw new Error('Invalid quantity: '+it.item);
    if(!plans[it.row]){plans[it.row]={item:it,qty:0};order.push(it.row);}
    plans[it.row].qty+=q;
  });
  order.forEach(function(key){var p=plans[key],it=p.item,q=p.qty;
    if((type==='transfer'||type==='issue')&&it[from]<q)throw new Error(it.item+' only has '+it[from]+' in '+from);
    if(type==='adjust'&&it[from]+q<0)throw new Error(it.item+' would become negative');
  });
  var log=hiSheet_(hiTargetSpreadsheet_(HI_MOVE_SHEET),HI_MOVE_SHEET,['Timestamp','User','Type','From','To','Code','Description','Qty','Reason','Reference','Request ID']),done=0;
  log.getRange(1,11).setValue('Request ID');var updates={},logs=[],now=new Date();
  order.forEach(function(key){var p=plans[key],it=p.item,q=p.qty;if(!q)return;
    if(type==='transfer'){it[from]-=q;it[to]+=q;}
    else if(type==='issue')it[from]-=q;
    else if(type==='receive')it[to]+=q;
    else it[from]+=q;
    updates[it.row]=it;logs.push([now,u.username||'',type,from||'',to||'',it.code,it.item,q,reason||'',ref||'',requestId]);done++;
  });hiApplyQtyBatch_(updates,u);hiAppendBatch_(log,logs);hiTotals_();return {changed:done};
}
function hiTime_(u,row){
  var ss=hiTargetSpreadsheet_(HI_TIME_SHEET),tz=ss.getSpreadsheetTimeZone()||Session.getScriptTimeZone();
  var d=String(row.date||'').trim(),today=Utilities.formatDate(new Date(),tz,'yyyy-MM-dd');
  if(d>today)throw new Error('Future timesheets are not allowed');
  if(d!==today&&u.role!=='Admin')throw new Error('Timesheets may only be submitted for today');
  var worker=String(row.worker||u.name||u.username||'').trim();
  if(worker.toLowerCase()!==String(u.name||u.username).trim().toLowerCase()&&u.role!=='Admin')throw new Error('You may only submit your own timesheet');
  var c=calc_(d,row.timeIn,row.timeOut,row.lunch);
  if(!c)throw new Error(shiftReviewReason_(d,row.timeIn,row.timeOut,row.lunch));
  var at=findEntry_(worker,d);
  if(at){
    var old=sheet_('Timesheets').getRange(at,1,1,14).getValues()[0];
    if(timeTxt_(old[5])===row.timeIn&&timeTxt_(old[6])===row.timeOut&&Number(old[7])===Number(row.lunch)&&String(old[4]||'')===String(row.job||'')&&String(old[11]||'')===String(row.note||''))return {saved:true,unchanged:true,normalHours:c.normal,overtimeHours:c.overtime,totalHours:c.total};
    if(u.role!=='Admin')throw new Error('This day is already submitted and locked; ask an Admin to correct it');
  }
  var result=writeEntry_(u,Object.assign({},row,{worker:worker,date:d}));
  if(result.skipped)throw new Error(result.reason||'Invalid timesheet');
  if(result.added||result.updated)rebuildWorkerTabs([worker]);
  syncMonthlyOvertimeSafely_();
   return {saved:true,unchanged:!!result.unchanged,normalHours:c.normal,overtimeHours:c.overtime,totalHours:c.total};
}
function hiDailyStockReport_(dateText){
  var ss=hiTargetSpreadsheet_(HI_COUNT_SHEET),tz=ss.getSpreadsheetTimeZone()||Session.getScriptTimeZone();
  var date=String(dateText||Utilities.formatDate(new Date(),tz,'yyyy-MM-dd')).trim();
  function sameDay_(v){if(!v)return false;var d=v instanceof Date?v:new Date(v);return !isNaN(d)&&Utilities.formatDate(d,tz,'yyyy-MM-dd')===date;}
  function stamp_(v){var d=v instanceof Date?v:new Date(v);return isNaN(d)?'':Utilities.formatDate(d,tz,'yyyy-MM-dd HH:mm:ss');}
  var counts=[],moves=[],sh=ss.getSheetByName(HI_COUNT_SHEET);
  if(sh&&sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,Math.min(8,sh.getMaxColumns())).getValues().forEach(function(r){if(sameDay_(r[0]))counts.push({timestamp:stamp_(r[0]),user:String(r[1]||''),location:String(r[2]||''),code:String(r[3]||''),description:String(r[4]||''),count:Number(r[5])||0,old:r[6]==null||r[6]===''?null:Number(r[6]),delta:r[7]==null||r[7]===''?null:Number(r[7])});});
  sh=hiTargetSpreadsheet_(HI_MOVE_SHEET).getSheetByName(HI_MOVE_SHEET);
  if(sh&&sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,10).getValues().forEach(function(r){if(sameDay_(r[0]))moves.push({timestamp:stamp_(r[0]),user:String(r[1]||''),type:String(r[2]||''),from:String(r[3]||''),to:String(r[4]||''),code:String(r[5]||''),description:String(r[6]||''),qty:Number(r[7])||0,reason:String(r[8]||''),reference:String(r[9]||'')});});
  return {date:date,counts:counts,movements:moves};
}
function hiServiceGet_(p,body){
  if(p.action!=='hiStock'&&p.action!=='hiStockReport')return null;
  auth_(body);
  if(p.action==='hiStockReport')return out_({ok:true,report:hiDailyStockReport_(p.date||body.date)});
  return out_({ok:true,stock:hiStockRows_(),places:HI_PLACES,categories:['Gas','Plumbing','Geyser','Consumable','Tools','Other']});
}
function hiServicePost_(body){
  if(!/^hiStock(?:Count|Add|Transfer|Issue|Adjust|Receive)$/.test(String(body.action||'')))return hiServicePostLocked_(body);
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{return hiServicePostLocked_(body);}finally{lock.releaseLock();}
}
function hiServicePostLocked_(body){
  var a=body.action;if(['hiStockCount','hiStockAdd','hiStockTransfer','hiStockIssue','hiStockAdjust','hiStockReceive','hiTimesheet'].indexOf(a)<0)return null;
  var u=auth_(body);
  if(a==='hiStockCount'){var r=hiCount_(u,String(body.place||''),body.counts||{});return out_({ok:true,changed:r.changed,unknown:r.unknown,rejected:r.rejected});}
  if(a==='hiStockAdd')return out_({ok:true,added:hiAdd_(u,body.item||{})});
  if(a==='hiStockIssue'){if(typeof permissionCheck_==='function')permissionCheck_(u,{action:'hiStockTransfer'});return out_({ok:true,result:hiMove_(u,body.from,'Kleinmond',body.lines,'issue','Stock issued to Kleinmond',body.reference,body.requestId)});}
  if(a==='hiStockTransfer')return out_({ok:true,result:hiMove_(u,body.from,body.to,body.lines,'transfer',body.reason,'',body.requestId)});
  if(a==='hiStockAdjust')return out_({ok:true,result:hiMove_(u,body.place,'',body.lines,'adjust',body.reason,'',body.requestId)});
  if(a==='hiStockReceive')return out_({ok:true,result:hiMove_(u,'',body.place,body.lines,'receive','Invoice',body.reference,body.requestId)});
  if(a==='hiTimesheet')return withTimesheetContext_('Hi Service',function(){return out_({ok:true,result:hiTime_(u,body.row||{})});});
}



/**
 * Read-only, authenticated TimeTree photo import for an existing Hi Service
 * booking. Never exposes TimeTree credentials or downloads arbitrary URLs.
 * TimeTree's web interface is unofficial: unknown schemas fail closed.
 */
function hiTimeTreePhotoFetch_(url,cookie){
  var options={headers:/^https:\/\/attachments\.timetreeapp\.com\//.test(url)?{}:{Cookie:cookie},followRedirects:false,muteHttpExceptions:true};
  for(var attempt=0;attempt<2;attempt++){
    var response;
    try{response=qaDisabled_.fetch(url,options);}
    catch(err){
      if(attempt||!/(?:read request|timed?\s*out|connection reset|temporarily unavailable)/i.test(String(err.message||err)))throw err;
      Utilities.sleep(500);continue;
    }
    var status=response.getResponseCode();
    if((status===429||status>=500)&&attempt===0){Utilities.sleep(500);continue;}
    return response;
  }
  throw Error('TimeTree photo read failed after retry');
}
function hiTimeTreePhotos_(body) {
  var user=auth_(body,['Admin','Technician','Worker']);
  if(String(body.company||'')!=='Hi Service')throw Error('Hi Service company is required');
  var id=String(body.bookingId||'');
  var m=/^tt:(\d+):([A-Za-z0-9_-]+)$/.exec(id);
  if(!m)throw Error('Invalid TimeTree booking ID');
  var sh=typeof ttEventSheet_==='function'?ttEventSheet_():qaSheets_.getActiveSpreadsheet().getSheetByName('TimeTreeEvents');
  if(!sh||sh.getLastRow()<2)throw Error('No mirrored bookings');
  var source=null;
  var found=sh.getRange(2,1,sh.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).useRegularExpression(false).findNext();
  if(found)source=JSON.parse(String(sh.getRange(found.getRow(),4).getValue()||'{}'));
  if(!source||String(source.sourceCalendarId)!==m[1]||
     String(source.sourceEventId)!==m[2]||
     source.status==='ARCHIVED'||
     !Array.isArray(source.targets)||source.targets.indexOf('Hi Service')<0||
     !ttTagVisible_(source,'Hi Service',user))
    throw Error('TimeTree booking is unavailable for this Hi Service user');
  var folder=hiTimeTreePhotoFolder_(false),cached=hiTimeTreeCachedPhotos_(folder,id);
  if(body.refresh!==true){
    if(cached)return cached;
    if(typeof ttBackupCachedPhotos_==='function'){
      var archived=ttBackupCachedPhotos_(id);if(archived)return archived;
    }
  }
  var cookie=ttSessionCookie_();
  var endpoint='/calendar/'+encodeURIComponent(m[1])+'/event/'+encodeURIComponent(m[2])+'/activities';
  var records=[],cursor=null,seen={};
  for(var page=0;page<5;page++){
    var response;try{response=ttSessionFetch_(endpoint+(cursor===null?'':'?since='+encodeURIComponent(cursor))).json;}catch(err){throw Error('TimeTree activity request failed: '+String(err.message||err));}
    var feed=response&&(Array.isArray(response.event_activities)?response.event_activities:response.activities);
    if(!Array.isArray(feed))throw Error('TimeTree activity response schema changed');
    records=records.concat(feed);
    if(records.length>100)throw Error('Too many TimeTree activities to import safely');
    if(response.chunk!==true)break;
    if(response.since==null||seen[String(response.since)])throw Error('TimeTree activity cursor invalid');
    seen[String(response.since)]=true;cursor=response.since;
  }
  if(response&&response.chunk===true)throw Error('TimeTree activity page limit reached; no partial photo archive saved');
  var links=[],used={};
  function add(raw){
    if(!raw||typeof raw!=='object')return;
    var fields=[raw.image_url,raw.imageUrl,raw.photo_url,raw.photoUrl,raw.original_url,raw.originalUrl,raw.url,raw.download_url,raw.downloadUrl,raw.src];
    if(typeof ttBackupImageUrl_==='function'&&typeof raw.object_key==='string')fields.push(ttBackupImageUrl_(raw.object_key));
    if(raw.image&&typeof raw.image==='object')fields.push(raw.image.url,raw.image.original_url);
    if(raw.photo&&typeof raw.photo==='object')fields.push(raw.photo.url,raw.photo.original_url);
    if(raw.attachment&&typeof raw.attachment==='object')fields.push(raw.attachment.url);
    if(raw.file&&typeof raw.file==='object')fields.push(raw.file.url);
    fields.forEach(function(v){
      if(typeof v!=='string'||!/^https:\/\//i.test(v)||used[v])return;
      // Allow only TimeTree-owned media hosts. Avoid general-purpose URL fetch.
      var host=/^https:\/\/([^\/?#]+)(?:[\/?#]|$)/i.exec(v);
      if(!host||!/^(?:[a-z0-9-]+\.)*(?:timetreeapp\.com|timetree\.com)$/i.test(host[1]))return;
      used[v]=true;links.push(v);
    });
  }
  // Some TimeTree clients attach media directly to the source event rather than activities.
  if(source.raw){add(source.raw);['attachments','images','photos','files'].forEach(function(k){if(Array.isArray(source.raw[k]))source.raw[k].forEach(add);});}
  // TimeTree activities vary between message/image shapes. Inspect bounded nested
  // attachment objects without treating arbitrary strings as download URLs.
  function scan(v,depth){
    if(depth>5||!v||typeof v!=='object')return;
    if(Array.isArray(v)){v.slice(0,30).forEach(function(child){scan(child,depth+1);});return;}
    add(v);
    Object.keys(v).slice(0,35).forEach(function(k){if(v[k]&&typeof v[k]==='object')scan(v[k],depth+1);});
  }
  scan(source.raw,0);
  records.forEach(function(a){scan(a,0);});
  records.forEach(function(a){
    add(a);
    ['attachments','images','photos','files'].forEach(function(k){
      if(Array.isArray(a[k]))a[k].forEach(add);
    });
    if(a.comment&&typeof a.comment==='object'){add(a.comment);if(Array.isArray(a.comment.images))a.comment.images.forEach(add);if(Array.isArray(a.comment.attachments))a.comment.attachments.forEach(add);}
    if(a.attachment){if(typeof a.attachment==='object')add(a.attachment);else if(typeof a.attachment==='string'){try{add(JSON.parse(a.attachment));}catch(ignore){}}}
    if(a.content&&typeof a.content==='object'){
      add(a.content);
      if(Array.isArray(a.content.attachments))a.content.attachments.forEach(add);
    }
  });
  // Cache source images in a restricted Drive folder so revisiting a job card
  // works even if TimeTree changes an attachment's temporary URL.
  folder=folder||hiTimeTreePhotoFolder_(true);
  cookie=ttSessionCookie_();
  var photos=[],failures=0;
  links.slice(0,12).forEach(function(url,i){
    var hash=ttDigest_(id+'|'+url),existing=folder.getFilesByName(hash);
    var file=existing.hasNext()?existing.next():null;
    if(!file){
      try{
        var res=hiTimeTreePhotoFetch_(url,cookie);
        if(res.getResponseCode()!==200){failures++;return;}
        var headers=res.getAllHeaders(),type=String(headers['Content-Type']||headers['content-type']||'').split(';')[0].trim().toLowerCase();
        if(!/^image\/(?:jpeg|png|webp)$/.test(type)){failures++;return;}
        var bytes=res.getContent();
        if(bytes.length>2000000){failures++;return;}
        file=folder.createFile(Utilities.newBlob(bytes,type,hash)).setDescription('Hi Service booking '+id);
      }catch(ignore){failures++;return;}
    }
    var bytes=file.getBlob().getBytes(),mime=String(file.getMimeType()||'').toLowerCase();
    if(bytes.length>2000000||!/^image\/(?:jpeg|png|webp)$/.test(mime)){failures++;return;}
    photos.push({id:hash,name:'TimeTree photo '+(i+1),mimeType:mime,dataUrl:'data:'+mime+';base64,'+Utilities.base64Encode(bytes)});
  });
  if(photos.length&&failures===0)hiTimeTreeSaveManifest_(folder,id,photos.map(function(p){return p.id;}));
  return {ok:true,bookingId:id,photos:photos,activityCount:records.length,discoveredUrls:links.length,downloaded:photos.length,failedDownloads:failures,
    note:links.length===0?'No supported image attachment URLs were found in TimeTree activities. Verify source format.':''};
}
function hiTimeTreePhotoFolder_(create){
  var root=qaDisabled_.getRootFolder(),folders=root.getFoldersByName('HiServiceTimeTreeJobCardPhotos');
  return folders.hasNext()?folders.next():(create?root.createFolder('HiServiceTimeTreeJobCardPhotos'):null);
}
function hiTimeTreeManifestName_(id){return 'booking-'+ttDigest_(id)+'.json';}
function hiTimeTreeSaveManifest_(folder,id,ids){
  var name=hiTimeTreeManifestName_(id),data=JSON.stringify({version:1,bookingId:id,ids:ids}),files=folder.getFilesByName(name);
  if(files.hasNext())files.next().setContent(data);
  else folder.createFile(Utilities.newBlob(data,'application/json',name));
}
function hiTimeTreeCachedPhotos_(folder,id){
  if(!folder)return null;
  var files=folder.getFilesByName(hiTimeTreeManifestName_(id)),ids=null,photos=[];
  if(files.hasNext()){
    try{var manifest=JSON.parse(files.next().getBlob().getDataAsString());if(manifest.version===1&&manifest.bookingId===id&&Array.isArray(manifest.ids))ids=manifest.ids;}catch(ignore){return null;}
  }else if(typeof folder.searchFiles==='function'){
    // Recover photos cached before manifests existed, without a TimeTree login.
    var old=folder.searchFiles("trashed = false and fullText contains '\"Hi Service booking "+id+"\"'");ids=[];
    while(old.hasNext()&&ids.length<12){var f=old.next();if(f.getDescription()==='Hi Service booking '+id&&/^[a-f0-9]{64}$/.test(f.getName()))ids.push(f.getName());}
    if(!ids.length)return null;
    hiTimeTreeSaveManifest_(folder,id,ids);
  }
  if(!ids||!ids.length)return null;
  for(var i=0;i<Math.min(ids.length,12);i++){
    if(!/^[a-f0-9]{64}$/.test(String(ids[i])))return null;
    var matches=folder.getFilesByName(ids[i]);if(!matches.hasNext())return null;
    var file=matches.next(),mime=String(file.getMimeType()||'').toLowerCase(),bytes=file.getBlob().getBytes();
    if(!/^image\/(?:jpeg|png|webp)$/.test(mime)||bytes.length>2000000)return null;
    photos.push({id:ids[i],name:'TimeTree photo '+(i+1),mimeType:mime,dataUrl:'data:'+mime+';base64,'+Utilities.base64Encode(bytes)});
  }
  return {ok:true,bookingId:id,photos:photos,downloaded:photos.length,failedDownloads:0,cached:true};
}




/* Automatically rebuild the company Monthly Overtime sheet from submitted and approved timesheets. */
var MONTHLY_OVERTIME_HEADERS_ = [
  'Employee','Day','Date Worked','Client','Reason','Starting Time','Completion Time',
  'Hours','Public Holiday','Supervisor Sign-Off','Freddie Sign-Off','Outcome',
  'Job ID','Submitted By','Approved At','Source Status'
];

function monthlyOvertimeKey_(employee,date,client,start,end){
  return [employee,date,client,start,end].map(function(x){return String(x||'').trim().toLowerCase();}).join('|');
}

function syncMonthlyOvertime_(){
  var ss=timesheetSpreadsheet_(),company=TIMESHEET_CONTEXT_?TIMESHEET_CONTEXT_.company:'Flagship Solar';
  var sh=ss.getSheetByName('Monthly Overtime');
  if(!sh)sh=ss.insertSheet('Monthly Overtime');
  if(sh.getMaxColumns()<16)sh.insertColumnsAfter(sh.getMaxColumns(),16-sh.getMaxColumns());
  sh.getRange(5,1,1,15).setValues([MONTHLY_OVERTIME_HEADERS_.slice(0,15)])
    .setFontWeight('bold').setBackground('#1F4E79').setFontColor('#FFFFFF');
  sh.getRange('A1').setValue('MONTHLY OVERTIME SHEET');
  sh.getRange('A2:B2').setValues([['NAME:','All employees']]);
  sh.getRange('A3:B3').setValues([['DEPARTMENT:',company]]);
  sh.getRange('A4:B4').setValues([['PERIOD:','All months · auto-updated']]);
  sh.setFrozenRows(5);

  var oldFreddie=Object.create(null),oldLast=sh.getLastRow();
  if(oldLast>5){
    sh.getRange(6,1,oldLast-5,15).getValues().forEach(function(r){
      if(r[0]&&r[2])oldFreddie[monthlyOvertimeKey_(r[0],dateStr_(r[2]),r[3],r[5],r[6])]=r[10]===true;
    });
    sh.getRange(6,1,oldLast-5,16).clearContent();
  }

  var approvals=ss.getSheetByName('Timesheet Approvals'),approvalRows=[];
  if(approvals&&approvals.getLastRow()>1)approvalRows=approvals.getRange(2,1,approvals.getLastRow()-1,10).getValues();
  var master=ss.getSheetByName('Timesheets'),masterRows=[];
  if(master&&master.getLastRow()>1)masterRows=master.getRange(2,1,master.getLastRow()-1,14).getValues();
  var rows=[],seen=Object.create(null);

  approvalRows.forEach(function(a){
    var status=String(a[6]||'');
    if(['Pending','Approved','Rejected'].indexOf(status)<0)return;
    var p;try{p=JSON.parse(String(a[3]||'{}'));}catch(e){return;}
    var c=calc_(p.date,p.timeIn,p.timeOut,p.lunch);if(!c||Number(c.overtime)<=0)return;
    var worker=String(a[1]||p.worker||'').trim(),date=dateStr_(a[2]||p.date);
    var key=monthlyOvertimeKey_(worker,date,p.job,p.timeIn,p.timeOut);
    seen[key]=true;
    rows.push([
      worker,c.day,date,String(p.job||''),String(p.note||''),String(p.timeIn||''),String(p.timeOut||''),
      Number(c.overtime)||0,String(c.dayType||'').toLowerCase().indexOf('holiday')>=0,
      status==='Approved'&&!!a[7],oldFreddie[key]===true,'',String(p.jobId||p.jobID||''),
      String(a[4]||''),status==='Approved'?(a[8]||''):'',status
    ]);
  });

  masterRows.forEach(function(r){
    var worker=String(r[3]||'').trim(),date=dateStr_(r[0]),client=String(r[4]||'');
    var start=timeTxt_(r[5]).replace(/^'/,''),end=timeTxt_(r[6]).replace(/^'/,'');
    if(!worker||!date||Number(r[9])<=0)return;
    var key=monthlyOvertimeKey_(worker,date,client,start,end);if(seen[key])return;
    rows.push([
      worker,String(r[1]||''),date,client,String(r[11]||''),start,end,Number(r[9])||0,
      String(r[2]||'').toLowerCase().indexOf('holiday')>=0,true,oldFreddie[key]===true,'',
      '',String(r[12]||''),r[13]||'','Approved'
    ]);
  });

  rows.sort(function(a,b){return String(b[2]).localeCompare(String(a[2]))||String(a[0]).localeCompare(String(b[0]));});
  if(rows.length){
    sh.getRange(6,9,rows.length,3).insertCheckboxes();
    sh.getRange(6,1,rows.length,16).setValues(rows);
    sh.getRange(6,12,rows.length,1).setFormulas(rows.map(function(_,i){
      var r=i+6;
      return ['=IF(P'+r+'="Rejected","Rejected",IF(P'+r+'="Cancelled","Cancelled",IF(P'+r+'<>"Approved","Pending supervisor approval",IF(J'+r+'<>TRUE,"Pending supervisor approval",IF(K'+r+'<>TRUE,"Awaiting Freddie approval","Approved")))))'];
    }));
    sh.getRange(6,3,rows.length,1).setNumberFormat('yyyy-mm-dd');
    sh.getRange(6,15,rows.length,1).setNumberFormat('yyyy-mm-dd hh:mm');
  }
  try{var f=sh.getFilter();if(f)f.remove();sh.getRange(5,1,Math.max(rows.length+1,1),15).createFilter();}catch(ignore){}
  try{sh.hideColumns(16);}catch(ignore2){}
  return {ok:true,rows:rows.length,company:company};
}

function syncMonthlyOvertimeSafely_(){
  try{return syncMonthlyOvertime_();}
  catch(e){console.error('Monthly Overtime refresh failed: '+String(e&&e.stack||e));return {ok:false,error:String(e&&e.message||e)};}
}


/* Public intake, private office inbox. Never exposes calendars, staff or customer records publicly.
 * A submitted request does not reserve a slot or create a job/Xero record. */
var OB_VERSION_='online-booking-20261230-1',OB_TAB_='OnlineBookingRequests',OB_SECRET_='ONLINE_BOOKING_SIGNING_V1';
function obCompany_(v){if(['Flagship Solar','Hi Service'].indexOf(v)<0)throw Error('Booking unavailable');return v;}
function obKey_(c){return 'ONLINE_BOOKING_ENABLED_'+(c==='Flagship Solar'?'FS':'HI');}
function obProps_(){return PropertiesService.getScriptProperties();}
function obSign_(s){var key=obProps_().getProperty(OB_SECRET_);if(!key)throw Error('Booking unavailable');return Utilities.computeHmacSha256Signature(String(s),key).map(function(b){return ('0'+((b+256)%256).toString(16)).slice(-2);}).join('');}
function obEqual_(a,b){a=String(a||'');b=String(b||'');if(a.length!==b.length)return false;var n=0;for(var i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
function obToken_(purpose,c,life){var raw=[purpose,c,Date.now()+life,Utilities.getUuid().replace(/-/g,'')].join('|');return raw+'|'+obSign_(raw);}
function obVerify_(token,purpose,c){var s=String(token||'').split('|');if(s.length!==5||s[0]!==purpose||s[1]!==c||!/^\d{13}$/.test(s[2])||Number(s[2])<Date.now()||!(/^[a-f0-9]{32}$/i.test(s[3]))||!obEqual_(s[4],obSign_(s.slice(0,4).join('|'))))throw Error('This booking form has expired. Open the booking link again.');return s[3];}
function obAdmin_(b){var a=scAdmin_(b);workCalendarPermissions_();if(!permissionAllowed_(a.user,obCompany_(b.company),'calendar.edit'))throw Error('Calendar scheduling permission required');return a;}
function obLink_(b){var a=obAdmin_(b),company=obCompany_(b.company);return scLock_(function(){var p=obProps_();if(!p.getProperty(OB_SECRET_))p.setProperty(OB_SECRET_,Utilities.getUuid()+Utilities.getUuid());var qa=b.testMode===true;if(!qa)p.setProperty(obKey_(company),'1');var url=qaScript_.getService().getUrl()+'?action=onlineBooking&company='+encodeURIComponent(company)+(qa?'&qa='+encodeURIComponent(obToken_('qa',a.company,3600000)):'');var requestBase=url.replace('action=onlineBooking','action=customerRequest');return {ok:true,url:url,quoteUrl:requestBase+'&kind=quote',installationQaUrl:qa?requestBase+'&kind=installation':'',qa:qa};});}
function obScope_(company,qa){company=obCompany_(company);if(qa){obVerify_(qa,'qa','QA '+company);return 'QA '+company;}if(obProps_().getProperty(obKey_(company))!=='1')throw Error('Booking unavailable');return company;}
function obPhone_(s){s=String(s||'').trim();if(!/^[+\d() .-]{9,30}$/.test(s))throw Error('Enter a valid phone / WhatsApp number.');var n=s.replace(/\D/g,'');if(n.indexOf('00')===0)n=n.slice(2);else if(n[0]==='0'&&n.length===10)n='27'+n.slice(1);if(!/^[1-9]\d{8,14}$/.test(n))throw Error('Enter a valid phone / WhatsApp number.');return n;}
function obText_(v,max,label){var s=scText_(v,max);if(!s)throw Error(label+' is required.');return s;}
function obValidate_(f){var today=scToday_(),day=scDay_(f.day),alt=f.alternate?scDay_(f.alternate):'',service=String(f.service||''),window=String(f.window||'');
 if(day<today||scDays_(today,day)>180||alt&&(alt<today||scDays_(today,alt)>180||alt===day))throw Error('Choose preferred dates within the next 180 days; the alternate must differ.');
 if(['Solar / inverter','Electrical','Gas','Plumbing','Heat pump / geyser','Other'].indexOf(service)<0)throw Error('Choose a service type.');
 if(['Any time','Morning','Afternoon'].indexOf(window)<0)throw Error('Choose a time preference.');
 if(f.consent!=='yes')throw Error('Confirm permission to contact you about this request.');
 var email=scText_(f.email,150);if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Check your email address.');
 return {customer:obText_(f.customer,120,'Name'),phone:obPhone_(f.phone),email:email,site:obText_(f.site,350,'Service address'),service:service,details:obText_(f.details,1200,'Fault / work details'),preferredDate:day,alternateDate:alt,window:window,consent:true};
}
function obSubmit_(f){var company=obCompany_(String(f.company||'')),scope=obScope_(company,f.qa),nonce=obVerify_(f.challenge,'form',scope),data=obValidate_(f);if(f.website)throw Error('Request unavailable');
 return scLock_(function(){var book=scBook_(true),rows=scRows_(book,OB_TAB_,scope),id='OB-'+nonce,old=rows.find(function(x){return x.id===id;});
  if(old){if(old.data.fingerprint!==scHash_(JSON.stringify(data)))throw Error('This form was already submitted. Open a new form.');return {reference:old.id};}
  var since=Date.now()-86400000,recent=rows.filter(function(x){return Date.parse(x.data.createdAt)>since;});
  // Private inbox only: a repeated submission never creates another appointment.
  if(recent.length>=100||recent.filter(function(x){return x.data.phone===data.phone;}).length>=3)throw Error('Too many requests. Please contact the office.');
  data.status='requested';data.createdAt=new Date().toISOString();data.fingerprint=scHash_(JSON.stringify(obValidate_(f)));scPut_(book,OB_TAB_,scope,id,data);return {reference:id};
 });
}
function obInbox_(b){var a=obAdmin_(b),c=obCompany_(b.company),list=scRows_(scBook_(false),OB_TAB_,a.company).map(function(r){return Object.assign({id:r.id},r.data);}).sort(function(x,y){return x.preferredDate.localeCompare(y.preferredDate)||x.createdAt.localeCompare(y.createdAt);});return {ok:true,enabled:obProps_().getProperty(obKey_(c))==='1',requests:list.filter(function(x){return ['requested','scheduling'].indexOf(x.status)>=0;}).slice(0,200),recent:list.filter(function(x){return ['scheduled','closed'].indexOf(x.status)>=0;}).sort(function(x,y){return String(y.updatedAt).localeCompare(String(x.updatedAt));}).slice(0,30)};}
function obClose_(b){var a=obAdmin_(b),note=obText_(b.note,300,'Reason');return scLock_(function(){var book=scBook_(false),r=scRows_(book,OB_TAB_,a.company).find(function(x){return x.id===b.id;});if(!r||r.data.status!=='requested')throw Error('Only open requests can be closed.');r.data.status='closed';r.data.closeReason=note;r.data.updatedAt=new Date().toISOString();r.data.reviewedBy=a.user.username;scPut_(book,OB_TAB_,a.company,r.id,r.data);return {ok:true};});}
function obDay_(b){var a=obAdmin_(b),date=scDay_(b.date),endDate=scDay_(b.endDate||date),company=obCompany_(b.company);if(endDate<date||scDays_(date,endDate)>13)throw Error('Choose a range of 1–14 days.');if(b.testMode===true){var qaEvents=typeof capBlocks_==='function'?capBlocks_(scBook_(false),'QA Flagship Solar',date,endDate).concat(capBlocks_(scBook_(false),'QA Hi Service',date,endDate)):[];return {ok:true,knownEvents:qaEvents,warnings:['QA calendar only — simulated.']};}
 var all=[],warnings=[],checked=0,checkedCompanies=[];
 ['Flagship Solar','Hi Service'].forEach(function(c){if(!permissionAllowed_(a.user,c,'calendar.view')){warnings.push(c+' calendar not accessible — check it manually.');return;}var result=workCalendarRead_({action:c==='Hi Service'?'hiCalendar':'calendar',company:c,user:b.user,pass:b.pass,from:date,to:endDate});if(!result.googleCalendar||result.googleCalendar.connected!==true)throw Error('Google Calendar connection unavailable. Do not confirm a booking.');if(result.archiveWarning)warnings.push(result.archiveWarning);checked++;checkedCompanies.push(c);(result.events||[]).forEach(function(e){if(e.status==='ARCHIVED'||e.status==='COMPLETED'||e.date>endDate||(e.endDate||e.date)<date)return;all.push({id:e.id,company:c,date:e.date,endDate:e.endDate||e.date,startTime:e.startTime||'',endTime:e.endTime||'',allDay:e.allDay,assignedUsernames:e.assignedUsernames||[],technician:e.technician||''});});});
 if(!checked)throw Error('No calendar could be checked.');if(typeof capBlocks_==='function'){checkedCompanies.forEach(function(c){all=all.concat(capBlocks_(scBook_(false),c,date,endDate));});}return {ok:true,knownEvents:all,warnings:warnings,checkedCompanies:checkedCompanies};
}
function obOverlaps_(event,date,start,end,ids,ignore,endDate){if(event.id===ignore)return false;if(!(event.assignedUsernames||[]).some(function(u){return ids.some(function(v){return String(u).toLowerCase()===String(v).toLowerCase();});}))return false;endDate=endDate||date;var es=event.date+'T'+(event.allDay||!event.startTime?'00:00':event.startTime),ee=(event.endDate||event.date)+'T'+(event.allDay||!event.endTime?'24:00':event.endTime);return es<endDate+'T'+end&&ee>date+'T'+start;}
function obSchedule_(b){
 var a=obAdmin_(b),company=obCompany_(b.company),date=scDay_(b.date),endDate=scDay_(b.endDate||date),start=String(b.startTime||''),end=String(b.endTime||''),ids=Array.isArray(b.assignedUsernames)?b.assignedUsernames.map(String).filter(Boolean):[];
 if(endDate<date||scDays_(date,endDate)>13||date<scToday_()||!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(end)||date===endDate&&start>=end||!ids.length||ids.length>15||b.capacityChecked!==true)throw Error('Choose a valid date, time, technician and confirm actual team capacity.');
 if(date===scToday_()&&start<=Utilities.formatDate(new Date(),'Africa/Johannesburg','HH:mm'))throw Error('Choose a future start time.');
 ids=ids.filter(function(x,i){return ids.indexOf(x)===i;}).sort();var intent={date:date,startTime:start,endTime:end,assignedUsernames:ids},bookingId='online-'+String(b.id||'').replace(/^OB-/,'');if(endDate!==date)intent.endDate=endDate;
 var req=scRows_(scBook_(false),OB_TAB_,a.company).find(function(x){return x.id===b.id;});if(!req||!['requested','scheduling','scheduled'].includes(req.data.status))throw Error('Open request unavailable.');
 if(req.data.kind==='installation')cjInstallCheck_(b,req.data);if(req.data.status==='scheduled')return {ok:true,id:req.data.bookingId,unchanged:true};
 if(req.data.status==='scheduling'&&JSON.stringify(req.data.intent)!==JSON.stringify(intent))throw Error('A previous schedule attempt is unresolved. Retry the original details.');
 var allowed=scTechnicians_(b).technicians||[];if(ids.some(function(id){return !allowed.some(function(t){return String(t.username)===id;});}))throw Error('Select an available technician from the company roster.');var calendarReadStarted=Date.now(),day=obDay_(b);if(day.knownEvents.some(function(e){return obOverlaps_(e,date,start,end,ids,bookingId,endDate);}))throw Error('Selected technician already has an overlapping calendar booking.');
 // Persist one immutable intent before contacting Calendar; all retries use the same event ID.
 var r=scLock_(function(){var book=scBook_(false),x=scRows_(book,OB_TAB_,a.company).find(function(y){return y.id===b.id;});if(!x)throw Error('Request unavailable');if(x.data.status==='scheduled')return x;
  if(x.data.status==='scheduling'&&JSON.stringify(x.data.intent)!==JSON.stringify(intent))throw Error('Retry original appointment details.');
  if(!['requested','scheduling'].includes(x.data.status))throw Error('Request unavailable');
  // Prevent two online confirmations for the same technician/time from racing.
  var otherScope=(b.testMode===true?'QA ':'')+(company==='Flagship Solar'?'Hi Service':'Flagship Solar');var others=scRows_(book,OB_TAB_,a.company).concat(scRows_(book,OB_TAB_,otherScope));if(others.some(function(y){var v=y.data.intent;// A completed intent is history, not a second permanent calendar. Keep recent
   // intents for concurrent reads / provider propagation, unresolved intents,
   // QA simulations and companies whose calendar could not be checked.
   var status=y.data.status,updated=Date.parse(y.data.updatedAt),scope=String(y.company||'').replace(/^QA /,'');
   var reserved=status==='scheduling'||status==='scheduled'&&(b.testMode===true||!isFinite(updated)||updated>=calendarReadStarted-120000||!(day.checkedCompanies||[]).includes(scope));
   return y.id!==x.id&&reserved&&v&&obOverlaps_(v,date,start,end,ids,bookingId,endDate);}))throw Error('Another online request is already scheduled or being scheduled for this technician.');
  if(typeof capBlocks_==='function'){var blocks=capBlocks_(book,a.company,date,endDate).concat(capBlocks_(book,otherScope,date,endDate));if(blocks.some(function(e){return obOverlaps_(e,date,start,end,ids,bookingId,endDate);}))throw Error('Technician has an active work reservation.');}x.data.status='scheduling';x.data.intent=intent;if(x.data.kind==='installation'){x.data.installationReadinessConfirmedAt=new Date().toISOString();x.data.installationReadinessConfirmedBy=a.user.username;}x.data.updatedAt=new Date().toISOString();scPut_(book,OB_TAB_,a.company,x.id,x.data);return x;});
 if(r.data.status==='scheduled')return {ok:true,id:r.data.bookingId,unchanged:true};
 var d=r.data,result=b.testMode===true?{ok:true,id:'QA-simulated-'+bookingId}:workCalendarSave_({action:company==='Hi Service'?'hiScheduleJob':'scheduleJob',company:company,user:b.user,pass:b.pass,event:{id:bookingId,customer:d.customer,site:d.site,date:date,endDate:endDate,startTime:start,endTime:end,assignedUsernames:ids,jobType:d.kind==='quote'?'Quote site assessment':d.service,notes:'Online '+(d.kind||'service')+' request '+r.id+(d.quoteNumber?' — Accepted quote '+d.quoteNumber:'')+' — '+d.details}});
 if(!result||!result.ok||!result.id)throw Error('Calendar acknowledgement missing. Retry the same details; do not create another appointment.');
 return scLock_(function(){var book=scBook_(false),x=scRows_(book,OB_TAB_,a.company).find(function(y){return y.id===b.id;});x.data.status='scheduled';x.data.bookingId=result.id;x.data.reviewedBy=a.user.username;x.data.updatedAt=new Date().toISOString();scPut_(book,OB_TAB_,a.company,x.id,x.data);return {ok:true,id:result.id,qa:b.testMode===true};});
}
function obPage_(company,qa,message,received){
 var c=obCompany_(company),scope=obScope_(c,qa),esc=escXeroHtml_,title=qa?'ISOLATED QA — '+c:c,day=scToday_(),max=new Date(Date.parse(day)+180*86400000).toISOString().slice(0,10);
 var page='<main><header><p>'+esc(title)+'</p><h1>Request a service visit</h1></header>';
 if(received){page+='<section><h2>Request received</h2><p role="status">'+esc(message)+'</p><p>Thank you. Your preferred date is not yet confirmed. Our office will contact you to agree a time.</p></section>';}
 else{page+='<p>Tell us what needs attention and your preferred date. We will confirm availability before sending a technician.</p>'+(message?'<p role="alert">'+esc(message)+'</p>':'')+'<form method="post" target="_top" action="'+esc(qaScript_.getService().getUrl())+'"><input type="hidden" name="action" value="onlineBookingSubmit"><input type="hidden" name="company" value="'+esc(c)+'"><input type="hidden" name="qa" value="'+esc(qa||'')+'"><input type="hidden" name="challenge" value="'+esc(obToken_('form',scope,1800000))+'"><label class="trap" aria-hidden="true">Website<input name="website" tabindex="-1" autocomplete="off"></label><label>Full name<input name="customer" autocomplete="name" maxlength="120" required></label><label>Mobile / WhatsApp number<input name="phone" type="tel" autocomplete="tel" maxlength="30" required></label><label>Email (optional)<input name="email" type="email" autocomplete="email" maxlength="150"></label><label>Service address<input name="site" autocomplete="street-address" maxlength="350" required></label><label>Service type<select name="service" required><option value="">Select service</option>'+['Solar / inverter','Electrical','Gas','Plumbing','Heat pump / geyser','Other'].map(function(v){return '<option>'+esc(v)+'</option>';}).join('')+'</select></label><label>What is wrong / what work is needed?<textarea name="details" maxlength="1200" rows="4" required></textarea></label><label>Preferred date<input type="date" name="day" min="'+day+'" max="'+max+'" required></label><label>Alternative date (optional)<input type="date" name="alternate" min="'+day+'" max="'+max+'"></label><label>Time preference<select name="window"><option>Any time</option><option>Morning</option><option>Afternoon</option></select></label><label class="consent"><input type="checkbox" name="consent" value="yes" required> You may contact me about this service request.</label><button>Send booking request</button><small>Submitting does not guarantee an appointment or price. For an immediate safety emergency contact the appropriate emergency service.</small></form>';}
 return HtmlService.createHtmlOutput('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Request a service visit</title><style>body{margin:0;background:#f0f4f4;color:#163337;font:16px system-ui}main{max-width:620px;margin:auto;padding:24px}header p{color:#176453;font-weight:700}h1{font-size:30px;line-height:1.1}form,section{background:white;border:1px solid #ccd9d9;border-radius:14px;padding:22px}label{display:block;font-weight:600;margin:14px 0}input:not([type=checkbox]),select,textarea,button{box-sizing:border-box;width:100%;font:inherit;padding:12px;border:1px solid #a9b9bb;border-radius:8px;margin-top:6px}button{background:#176453;color:white;font-weight:700;border:0}.consent{display:flex;gap:10px;align-items:flex-start;font-weight:400}.trap{position:absolute;left:-10000px}small{display:block;margin-top:14px;color:#465b5f}</style></head><body>'+page+'</main></body></html>');
}

function obPublicError_(e){var m=String(e.message||e);return /^(This booking form has expired|Use a valid date|Choose preferred dates|Choose a service type|Choose a time preference|Confirm permission|Check your email address|Name is required|Enter a valid phone|Service address is required|Fault \/ work details is required|This form was already submitted|Too many requests)/.test(m)?m:'Unable to submit the request. Please try again or contact the office.';}


/* Operational follow-up and verified job economics. Not accounting postings.
 * Company/QA-scoped metadata only; no quote, invoice, job or ledger mutations. */
var OR_FOLLOWUP_='OpsFollowup',OR_COST_='OpsJobEconomics';
function orAdmin_(b){return scAdmin_(b);}
function orSource_(company,book){
 var directory=scDirectory_(company),groups={},leads=[],warnings=[];
 directory.profiles.forEach(function(p){p.history.filter(function(h){return h.source==='Quote Job List'&&h.number;}).forEach(function(h){var id=scHash_(JSON.stringify([company,h.number,p.id]));if(!groups[id]||String(h.status).indexOf('Completed')===0)groups[id]={id:id,number:String(h.number),customer:p.customer,site:p.site,status:h.status,summary:h.summary||''};});});
 var jobs=Object.keys(groups).map(function(k){return groups[k];});var counts={};jobs.forEach(function(j){counts[j.number]=(counts[j.number]||0)+1;});jobs.forEach(function(j){j.ambiguous=counts[j.number]>1;});
 if(/^QA /.test(company))jobs.push({id:scHash_(company+'-demo-job'),number:'QA-JOB-001',customer:'Synthetic client',site:'QA site',status:'Synthetic completed job',ambiguous:false,summary:'QA only'});
 scRows_(book,OB_TAB_,company).filter(function(x){return x.data.kind==='quote';}).forEach(function(r){leads.push({id:r.id,customer:r.data.customer,site:r.data.site,service:r.data.service,createdAt:r.data.createdAt,status:r.data.status});});
 if(!/^QA /.test(company)&&typeof qaBook_==='function'){try{var qsh=qaBook_(company,false);['SENT','ACCEPTANCE_PENDING','ACCEPTED','DECLINED'].forEach(function(state){qaFind_(qsh,4,state).forEach(function(rec){var q=rec.r;if(q.company!==company)throw Error('Quote company mismatch');leads.push({id:'quote-'+q.key,customer:q.details.client||'Unknown',site:'See quotation',service:q.quoteNumber+' · '+(q.details.title||'Quotation'),createdAt:q.createdAt,status:state});});});}catch(ignore){warnings.push('Issued-quote register unavailable; online requests still shown.');}}
 if(/^QA /.test(company)&&!leads.length)leads.push({id:'QA-LEAD',customer:'Synthetic prospect',site:'QA address',service:'Synthetic enquiry',status:'requested'});
 return {jobs:jobs,leads:leads,warnings:warnings};
}
function orBoard_(b){var a=orAdmin_(b),book=scBook_(false),source=orSource_(a.company,book),follow=scRows_(book,OR_FOLLOWUP_,a.company),cost=scRows_(book,OR_COST_,a.company);source.leads.forEach(function(l){var f=follow.find(function(r){return r.id===l.id;});l.followup=f?f.data:null;});source.jobs.forEach(function(j){var f=cost.find(function(r){return r.id===j.id;});j.economics=f?orEconomics_(f.data):null;});return Object.assign({ok:true,company:a.company},source);}
function orFollowup_(b){var a=orAdmin_(b),id=scText_(b.id,120),state=String(b.state||''),note=scText_(b.note,500),next=b.nextDate?scDay_(b.nextDate):null;if(!['new','contacted','quote_preparing','quote_sent','won','lost','not_proceeding'].includes(state)||!note||(['new','contacted','quote_preparing','quote_sent'].includes(state)&&(!next||next<scToday_())))throw Error('Choose status, a note, and future follow-up date for open leads.');return scLock_(function(){var book=scBook_(true);if(!orSource_(a.company,book).leads.some(function(l){return l.id===id;}))throw Error('Lead unavailable');scPut_(book,OR_FOLLOWUP_,a.company,id,{state:state,note:note,nextDate:next,updatedAt:new Date().toISOString(),updatedBy:a.user.username});return {ok:true};});}
function orCents_(v){if(v===null||v===''||typeof v==='undefined')return null;if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0||v>100000000000)throw Error('Invalid amount in cents');return v;}
function orEconomics_(d){var keys=['revenue','materials','labour','travel','subcontractor','other'],complete=keys.every(function(k){return d[k]!==null&&d[k]!==undefined;}),cost=complete?keys.slice(1).reduce(function(n,k){return n+d[k];},0):null;return Object.assign({},d,{complete:complete,costCents:cost,profitCents:complete?d.revenue-cost:null,marginPercent:complete&&d.revenue?100*(d.revenue-cost)/d.revenue:null});}
function orSaveCost_(b){var a=orAdmin_(b),input=b.economics||{},id=scText_(b.id,120),evidence=scText_(input.evidence,500);if(b.confirm!==true||!evidence)throw Error('Confirm verified source references for these actual values.');var value={evidence:evidence,updatedBy:a.user.username,updatedAt:new Date().toISOString()};['revenue','materials','labour','travel','subcontractor','other'].forEach(function(k){value[k]=orCents_(input[k]);});return scLock_(function(){var book=scBook_(true),job=orSource_(a.company,book).jobs.find(function(j){return j.id===id;});if(!job||job.ambiguous)throw Error('Job unavailable or duplicated — reconcile job number first.');scPut_(book,OR_COST_,a.company,id,value);return {ok:true,economics:orEconomics_(value)};});}
