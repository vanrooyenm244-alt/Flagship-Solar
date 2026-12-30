// Context is per execution; public historical quotations explicitly select their original connection.
function doGet(e){var p=e&&e.parameter||{};if(typeof pcRouteCompany_!=='function')return platformLegacyGet_(e);if(String(p.state||'').indexOf('pc-')===0)return pcCallback_(p);if(p.code||p.action==='xeroCallback')return HtmlService.createHtmlOutput('<p>Legacy OAuth connection is protected. Start a new independent connection in Settings.</p>');return pcWithCompany_(pcRouteCompany_(p),function(){return platformLegacyGet_(e);});}
function doPost(e){var b={};try{b=JSON.parse(e&&e.postData&&e.postData.contents||'{}');}catch(ignore){}if(typeof pcRouteCompany_!=='function')return platformLegacyPost_(e);if(/^platform[A-Z]/.test(String(b.action||''))){try{return pcAction_(b);}catch(error){return out_({ok:false,error:String(error.message||error)});}}if(['xeroStart','xeroSetConfig'].includes(b.action))return out_({ok:false,error:'Shared R&D connection is protected. Use Platform Administration → Independent accounting connection.'});return pcWithCompany_(pcRouteCompany_(b),function(){return platformLegacyPost_(e);});}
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
