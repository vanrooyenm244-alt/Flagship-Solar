/* Shared attendance review and printable overtime statement. No credentials are persisted here. */
/* Serial review queue: the UI stays responsive, while the server remains the authority. */
window.createAttendanceReviewQueue=function(onDrain){
 var active=new Set(),tail=Promise.resolve(),draining=false;
 function warn(e){if(active.size){e.preventDefault();e.returnValue='';}}
 function watch(){window.addEventListener('beforeunload',warn);}
 function unwatch(){window.removeEventListener('beforeunload',warn);}
 return {
  get size(){return active.size;},
  get busy(){return active.size>0||draining;},
  has:function(key){return active.has(key);},
  enqueue:function(key,work,settled){
   if(draining||active.has(key))return false;
   if(!active.size)watch();active.add(key);
   tail=tail.then(async function(){
    var error=null;
    try{await work();}catch(e){error=e;}
    active.delete(key);
    try{settled(error);}finally{
     if(!active.size){unwatch();draining=true;try{await onDrain();}finally{draining=false;}}
    }
   }).catch(function(e){console.error('Attendance review queue:',e);});
   return true;
  }
 };
};

(function(){'use strict';
var hi=!!document.getElementById('time'),company=hi?'Hi Service':'Flagship Solar',host=document.getElementById(hi?'time':'screenTime');if(!host)return;
var bridge=window.AttendanceBridge;if(!bridge)return;
var rows=[],admin=false,busy=false;
function h(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function cycleLabel(k){var a=k.split('-').map(Number),end=new Date(a[0],a[1]-1,24),start=new Date(a[0],a[1]-2,25);return start.toLocaleDateString('en-ZA')+' – '+end.toLocaleDateString('en-ZA');}
var box=document.createElement('section');box.className='attendance-review card';box.innerHTML='<h2>Attendance / Timesheet review</h2><p>Submitted by the employee · Approved or corrected by Admin. Yellow rows contain overtime.</p><button type="button" data-load>Refresh records</button> <button type="button" data-add>Add missed shift</button> <button type="button" data-history>Correction history</button> <button type="button" data-print>Print / Save overtime PDF</button><p data-msg role="status"></p><label>Employee <select data-worker><option value="">All employees</option></select></label> <label>Pay cycle <select data-cycle><option value="">All cycles</option></select></label><div data-list></div>';host.appendChild(box);
var style=document.createElement('style');style.textContent='.attendance-review{padding:16px;margin:18px 0;border:1px solid #aab5c0;border-radius:10px}.attendance-review button{padding:10px;margin:4px}.attendance-review table{width:100%;border-collapse:collapse;font-size:13px;color:#172433;background:white}.attendance-review th,.attendance-review td{padding:9px;border:1px solid #c5ccd4;text-align:left;vertical-align:top}.attendance-review .table-scroll{overflow:auto}.attendance-review .overtime-row,.attendance-review .overtime-row td{background:#fff3a0!important;color:#172433!important}.attendance-review .cycle-gap td{border:0;height:22px;background:white}.attendance-review .cycle-heading td{background:#d9e7f1;font-weight:bold}.attendance-review select{max-width:100%;padding:9px;margin:6px}.attendance-dialog{max-width:600px;width:90%;border:1px solid #6e7e8b;border-radius:12px}.attendance-dialog::backdrop{background:#0008}.attendance-dialog label{display:block;margin:10px 0}.attendance-dialog input,.attendance-dialog textarea{display:block;width:100%;box-sizing:border-box;padding:9px}.attendance-dialog button{padding:10px;margin:5px}.attendance-status{font-size:12px}.pending-inbox{margin:16px 0;padding:12px;background:#eef5fb;border:1px solid #b7c7d7;border-radius:10px}.pending-inbox h3{margin:0 0 8px}.pending-group{background:white;border:1px solid #c5ccd4;border-radius:8px;margin:8px 0;padding:8px}.pending-group summary{cursor:pointer;display:flex;justify-content:space-between;gap:8px;color:#244b70}.pending-request{padding:8px 4px;border-top:1px solid #ddd}.pending-request button{padding:7px 12px;margin:4px 4px 0 0}';document.head.appendChild(style);
var msg=box.querySelector('[data-msg]'),list=box.querySelector('[data-list]'),worker=box.querySelector('[data-worker]'),cycle=box.querySelector('[data-cycle]');
function visible(){return rows.filter(function(r){return (!worker.value||worker.value===r.worker)&&(!cycle.value||cycle.value===r.cycle);});}
function table(print){var data=visible().filter(function(r){return print?(r.status==='Approved'&&r.overtime>0):r.status!=='Pending';}),last='',html='<table><thead><tr><th>Date worked</th><th>Client / site</th><th>Reason</th><th>Starting time</th><th>Completion time</th><th>Normal / OT hours</th><th>Public holiday</th><th>Submitted by</th><th>Approved by</th><th>Outcome</th>'+(print?'':'<th>Actions</th>')+'</tr></thead><tbody>';
 data.forEach(function(r){var group=r.worker+'|'+r.cycle;if(group!==last){html+='<tr class="cycle-gap"><td colspan="11">&nbsp;</td></tr><tr class="cycle-gap"><td colspan="11">&nbsp;</td></tr><tr class="cycle-heading"><td colspan="11">'+h(r.worker)+' · Pay cycle '+h(cycleLabel(r.cycle))+'</td></tr>';last=group;}
 var active=r.status==='Approved'||r.status==='Pending';html+='<tr class="'+(active&&r.overtime>0?'overtime-row':'')+'"><td>'+h(r.date)+'</td><td>'+h(r.job)+'</td><td>'+h(r.note)+'</td><td>'+h(r.timeIn)+'</td><td>'+h(r.timeOut)+'</td><td>'+h(r.normal)+' / '+h(r.overtime)+'</td><td>'+h(r.publicHoliday?'Yes':'')+'</td><td>'+h(r.submittedBy)+'<br>'+h(r.submittedAt)+'</td><td>'+h(r.approvedBy||(r.status==='Pending'?'Pending approval':r.reviewedBy||''))+'<br>'+h(r.approvedAt)+'</td><td>'+h(r.status)+(r.status==='Approved'?' · '+h(r.overtime)+' OT hours':'')+'</td>'+(print?'':'<td>'+(admin&&active?'<button type="button" data-edit="'+rows.indexOf(r)+'">Correct</button><button type="button" data-cancel="'+rows.indexOf(r)+'">Cancel incorrect entry</button>'+(r.status==='Pending'?'<button type="button" data-approve="'+rows.indexOf(r)+'">Approve</button><button type="button" data-reject="'+rows.indexOf(r)+'">Reject</button>':''):'')+'</td>')+'</tr>';
 });return html+'</tbody></table>'+(data.length?'':'<p>No matching records.</p>');}
function submittedMs(r){var n=Number(r.submittedAtMs);if(isFinite(n)&&n>0)return n;var d=Date.parse(String(r.submittedAt||''));return isFinite(d)?d:0;}
function waiting(ms){if(!ms)return 'waiting time unavailable';var hours=Math.max(0,Math.floor((Date.now()-ms)/3600000));if(hours>=24){var days=Math.floor(hours/24);return days+' day'+(days===1?'':'s')+' waiting';}return hours<1?'Less than 1h waiting':hours+'h waiting';}
function pendingInbox(){var pending=rows.filter(function(r){return r.status==='Pending';});if(!admin||!pending.length)return '';var groups=Object.create(null);pending.forEach(function(r){(groups[r.worker]||(groups[r.worker]=[])).push(r);});var html='<section class="pending-inbox"><h3>Timesheets awaiting approval ('+pending.length+')</h3>';Object.keys(groups).sort(function(a,b){return submittedMs(groups[a][0])-submittedMs(groups[b][0]);}).forEach(function(name){var items=groups[name].sort(function(a,b){return submittedMs(a)-submittedMs(b);}),oldest=submittedMs(items[0]);html+='<details class="pending-group"><summary><strong>'+h(name)+'</strong><span>'+waiting(oldest)+' · '+items.length+' to approve</span></summary>';items.forEach(function(r){var ix=rows.indexOf(r);html+='<div class="pending-request"><b>'+h(r.date)+'</b> · '+h(r.timeIn)+'–'+h(r.timeOut)+(r.job?' · '+h(r.job):'')+'<br><span>'+waiting(submittedMs(r))+' · submitted by '+h(r.submittedBy||name)+'</span><br><button type="button" data-inbox-approve="'+ix+'">Approve</button><button type="button" data-inbox-reject="'+ix+'">Reject</button></div>';});html+='</details>';});return html+'</section>';}
function render(){list.innerHTML=pendingInbox()+'<div class="table-scroll">'+table(false)+'</div>';['edit','cancel','approve','reject'].forEach(function(action){list.querySelectorAll('[data-'+action+']').forEach(function(b){b.onclick=function(){var r=rows[Number(b.dataset[action])];if(action==='edit')edit(r);else manage(r,action);};});});['approve','reject'].forEach(function(action){list.querySelectorAll('[data-inbox-'+action+']').forEach(function(b){b.onclick=function(){var r=rows[Number(b.dataset['inbox'+action.charAt(0).toUpperCase()+action.slice(1)])];manage(r,action);};});});}
async function load(fromQueue){if(busy||(reviewQueue.busy&&fromQueue!==true))return;busy=true;msg.textContent='Loading server records…';try{var result=await bridge.read({action:'attendanceRecords',company:company});rows=result.entries||[];admin=!!result.admin;var w=worker.value,c=cycle.value;worker.innerHTML='<option value="">All employees</option>'+Array.from(new Set(rows.map(function(r){return r.worker;}))).map(function(x){return '<option>'+h(x)+'</option>';}).join('');cycle.innerHTML='<option value="">All cycles</option>'+Array.from(new Set(rows.map(function(r){return r.cycle;}))).sort().reverse().map(function(x){return '<option value="'+h(x)+'">'+h(cycleLabel(x))+'</option>';}).join('');worker.value=w;cycle.value=c;render();msg.textContent='Server records loaded. Pending hours are not approved payroll hours.';return true;}catch(e){msg.textContent='Could not load records: '+e.message;return false;}finally{busy=false;}}
var reviewErrors=[],reviewConfirmed=0,reviewOwner=null;
 var reviewQueue=window.createAttendanceReviewQueue(async function(){
  var owner=reviewOwner;reviewOwner=null;
  var errors=reviewErrors.splice(0),confirmed=reviewConfirmed;reviewConfirmed=0;
  if(owner!==bridge.sessionKey()){worker.disabled=cycle.disabled=false;box.querySelector('[data-load]').disabled=false;list.innerHTML='';rows=[];admin=false;msg.textContent='Session changed. Refresh records for the current account.';return;}
  var refreshed=await load(true);
  if(!refreshed)errors.push('Record refresh failed');
  worker.disabled=cycle.disabled=false;box.querySelector('[data-load]').disabled=false;
  msg.textContent=confirmed+' review(s) confirmed by server.'+(errors.length?' Not confirmed: '+errors.join('; ')+'. Refresh records before retrying.':'');
 });
 function queueReview(r,operation,entry,reason){
  if(!admin||r.status!=='Pending'||busy||reviewQueue.has(r.id))return;
  if(!reason)reason=prompt('Reason for '+operation+' ('+r.worker+' / '+r.date+'):','');
  if(!reason||reason.trim().length<3)return;
  if(!confirm(operation+' '+r.worker+' on '+r.date+'?'))return;
  var owner=bridge.sessionKey(),ix=rows.indexOf(r);
  if(reviewQueue.busy&&reviewOwner!==owner)return;
  var buttons=Array.from(list.querySelectorAll('[data-approve="'+ix+'"],[data-reject="'+ix+'"],[data-inbox-approve="'+ix+'"],[data-inbox-reject="'+ix+'"],[data-edit="'+ix+'"],[data-cancel="'+ix+'"]'));
  if(!reviewQueue.enqueue(r.id,async function(){
   if(owner!==bridge.sessionKey())throw Error('Session changed; review not sent');
   var result=await bridge.request({action:'attendanceManage',company:company,operation:operation,version:r.version,entry:entry,reason:reason});
   if(!result||result.ok!==true)throw Error('Review not confirmed');
  },function(error){
   if(error)reviewErrors.push(r.worker+' '+r.date+': '+error.message);else reviewConfirmed++;
   buttons.forEach(function(b){if(b.hasAttribute('data-'+operation)||b.hasAttribute('data-inbox-'+operation))b.textContent=error?'Check status':(operation==='approve'?'Approved':'Rejected');});
   msg.textContent=reviewQueue.size?reviewQueue.size+' review(s) still saving…':'Refreshing confirmed records…';
  }))return;
  reviewOwner=owner;
  buttons.forEach(function(b){b.disabled=true;if(b.hasAttribute('data-'+operation)||b.hasAttribute('data-inbox-'+operation))b.textContent='Saving…';});
  worker.disabled=cycle.disabled=true;box.querySelector('[data-load]').disabled=true;
  msg.textContent=reviewQueue.size+' review(s) saving… You can review the next entry.';
 }
 async function manage(r,operation,entry,reason){
  if(operation==='approve'||operation==='reject')return queueReview(r,operation,entry,reason);
  if(busy||reviewQueue.busy)return;
  if(!reason)reason=prompt('Reason for '+operation+' ('+r.worker+' / '+r.date+'):','');
  if(!reason||reason.trim().length<3)return;if(!confirm(operation+' '+r.worker+' on '+r.date+'?'))return;
  busy=true;msg.textContent='Saving…';try{await bridge.request({action:'attendanceManage',company:company,operation:operation,version:r.version,entry:entry,reason:reason});busy=false;await load();}catch(e){msg.textContent='Not confirmed: '+e.message+'. Refresh records before retrying.';busy=false;}
 }
function edit(r){if(busy||reviewQueue.busy)return;var dialog=document.createElement('dialog');dialog.className='attendance-dialog';dialog.innerHTML='<form><h2>'+h(r?'Correct '+r.worker:'Submit missed shift')+'</h2>'+(r?'':'<label>Employee<input name="worker" required value="'+h(bridge.worker())+'" '+(admin?'':'readonly')+'></label>')+'<label>Date<input name="date" type="date" required value="'+h(r&&r.date)+'"></label><label>Starting time<input name="timeIn" type="time" required value="'+h(r&&r.timeIn)+'"></label><label>Completion time<input name="timeOut" type="time" required value="'+h(r&&r.timeOut)+'"></label><label>Break / lunch minutes<input name="lunch" type="number" min="0" required value="'+h(r?r.lunch:0)+'"></label><label>Client / site<input name="job" value="'+h(r&&r.job)+'"></label><label>Work / overtime reason<input name="note" value="'+h(r&&r.note)+'"></label><label>Reason for correction / late submission<textarea name="reason" required minlength="3"></textarea></label><button type="submit">'+(r?'Save correction':'Submit for approval')+'</button><button type="button" data-close>Close</button><p data-error role="status"></p></form>';document.body.appendChild(dialog);dialog.querySelector('[data-close]').onclick=function(){dialog.close();dialog.remove();};dialog.querySelector('form').onsubmit=async function(e){e.preventDefault();var data=Object.fromEntries(new FormData(e.target));if(r){dialog.close();dialog.remove();await manage(r,'correct',data,data.reason);}else{try{var result=await bridge.request({action:'timesheets',company:company,rows:[Object.assign(data,{lunch:Number(data.lunch)})]});if(!result.results||result.results[0].status!=='added')throw Error(result.results&&result.results[0].reason||'Submission not accepted');dialog.close();dialog.remove();await load();}catch(err){dialog.querySelector('[data-error]').textContent=err.message;}}};dialog.showModal();}
box.querySelector('[data-load]').onclick=load;box.querySelector('[data-add]').onclick=function(){edit(null);};worker.onchange=cycle.onchange=render;
box.querySelector('[data-history]').onclick=async function(){if(!worker.value){msg.textContent='Choose an employee to see the correction history.';return;}try{var r=await bridge.read({action:'attendanceHistory',company:company,worker:worker.value});var d=document.createElement('dialog');d.className='attendance-dialog';d.innerHTML='<h2>Correction history · '+h(worker.value)+'</h2>'+((r.history||[]).map(function(x){return '<p><b>'+h(x.action)+' · '+h(x.date)+'</b><br>'+h(x.by)+' · '+h(x.at)+'<br>'+h(x.reason)+'</p><details><summary>Original and replacement</summary><pre style="white-space:pre-wrap">'+h(x.before)+'\n'+h(x.after)+'</pre></details>';}).join('')||'<p>No corrections recorded.</p>')+'<button type="button">Close</button>';document.body.appendChild(d);d.querySelector('button').onclick=function(){d.close();d.remove();};d.showModal();}catch(e){msg.textContent=e.message;}};
box.querySelector('[data-print]').onclick=function(){var popup=window.open('','_blank');if(!popup){msg.textContent='Allow pop-ups to print the statement.';return;}popup.document.write('<!doctype html><html><head><title>Monthly overtime sheet</title><style>body{font-family:Arial;color:#172433}table{border-collapse:collapse;width:100%;font-size:10px}th,td{border:1px solid #aaa;padding:5px;text-align:left}.overtime-row td{background:#fff3a0!important;print-color-adjust:exact}.cycle-gap td{height:18px;border:0}.cycle-heading td{background:#d9e7f1;font-weight:bold}@page{size:A4 landscape;margin:10mm}</style></head><body><h1>MONTHLY OVERTIME SHEET</h1><p>Department: '+h(hi?'Hi Service':'Flagship Solar')+'</p><p>Approved overtime only. Admin approval is recorded; no second sign-off is implied.</p>'+table(true)+'</body></html>');popup.document.close();popup.focus();popup.print();};
document.querySelectorAll(hi?'[data-go="time"]':'[data-go="time"],#tileTime').forEach(function(b){b.addEventListener('click',load);});
})();
