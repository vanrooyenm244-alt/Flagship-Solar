(function(){
'use strict';
const B=()=>window.AttendanceBridge, fs=!!document.getElementById('screenSettings'), company=fs?'Flagship Solar':'Hi Service', host=document.getElementById(fs?'screenSettings':'settings');
if(!host||document.getElementById('sharedOpsDiagnostics'))return;
const card=document.createElement('section');card.id='sharedOpsDiagnostics';card.className=fs?'sheet':'card';
card.innerHTML='<h3>Customer quotation acceptances</h3><button type="button" class="btn ghost" id="acceptedQuotesRun">Refresh accepted quotes</button><div role="status" id="acceptedQuotesResult"></div><button type="button" class="btn ghost" id="quoteAcceptanceHealth">Verify acceptance storage</button><div role="status" id="acceptanceStorageResult"></div><h3>Central storage diagnostics</h3><p>Checks dedicated Google workbooks individually. Only reserved diagnostic tabs are written. No Xero transactions.</p><button type="button" class="btn ghost" id="centralHealthRun">Verify all dedicated Google Sheets</button><div role="status" id="centralHealthResults"></div>';
host.prepend(card);
const $=id=>document.getElementById(id);
let previousSession;function visibility(){const session=B()?.sessionKey?.();if(session!==previousSession){previousSession=session;['acceptedQuotesResult','acceptanceStorageResult','centralHealthResults'].forEach(x=>$(x).replaceChildren());}card.hidden=B()?.role?.()!=='Admin';}
visibility();setInterval(visibility,800);
let busy=false;
async function run(button,result,task){
 if(busy||B()?.role?.()!=='Admin')return;
 const session=B().sessionKey(), current=()=>B().sessionKey()===session;
 const out=$(result),buttons=card.querySelectorAll('button');busy=true;buttons.forEach(b=>b.disabled=true);
 out.textContent='Checking…';
 const request=async payload=>{
  let timer; try{
   const r=await Promise.race([B().request({...payload,company}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No response after 60 seconds. Retry when the connection is available.')),60000);})]);
   if(!current())throw Error('Session changed.');if(!r||r.ok===false)throw Error(r?.error||'Invalid response.');return r;
  }finally{clearTimeout(timer);}
 };
 try{await task(out,request,current);}catch(e){if(current())out.textContent='Check failed: '+e.message;}finally{if(!current())out.textContent='';busy=false;buttons.forEach(b=>b.disabled=false);}
}
$('acceptedQuotesRun').onclick=()=>run('acceptedQuotesRun','acceptedQuotesResult',async(out,request)=>{
 const r=await request({action:'quoteCustomerInbox'});if(!Array.isArray(r.quotes))throw Error('Acceptance list was not returned.');
 if(!r.quotes.length){out.textContent='Connected · No customer acceptances recorded for '+company+' yet.';return;}
 window.QuoteAcceptance.inbox(out,r.quotes);
});
$('quoteAcceptanceHealth').onclick=()=>run('quoteAcceptanceHealth','acceptanceStorageResult',async(out,request)=>{
 const r=await request({action:'quoteAcceptanceHealth'});if(!Array.isArray(r.registers)||r.registers.length!==2)throw Error('Both registers were not returned.');
 out.textContent=r.registers.map(x=>x.company+': '+(x.ok?'PASS · write/read OK':'FAILED · '+(x.error||'readback mismatch'))).join(' | ')+' | Xero: '+(r.xeroConnected?'connected to '+r.tenantName:r.xeroError||'not connected');
});
const checks=['Flagship stock','Hi Service stock','Flagship timesheets','Hi Service timesheets','Prices','Users & Permissions','Purchase orders','Job Cards','Proposals','Audit','Calendar & TimeTree','Job completion','Flagship central drafts & photos','Hi Service quotes'];
$('centralHealthRun').onclick=()=>run('centralHealthRun','centralHealthResults',async(out,request,current)=>{
 out.replaceChildren();const summary=document.createElement('p');out.append(summary);let passed=0,failed=0;
 for(let i=0;i<checks.length;i++){
  if(!current())return;
  summary.textContent='Checking '+(i+1)+' / '+checks.length+' · '+checks[i]+'…';
  const row=document.createElement('p');out.append(row);
  try{const r=await request({action:'centralStorageHealth',checkIndex:i});
   // Compatibility with the older server: if it returns every result, show all once.
   if(i===0&&Array.isArray(r.results)&&r.results.length===checks.length){row.remove();for(const x of r.results){let p=document.createElement('p');p.textContent=(x.ok?'PASS · ':'FAILED · ')+x.name+' — '+(x.workbook||x.error||'');out.append(p);x.ok?passed++:failed++;}break;}
   if(r.results?.length!==1||r.results[0].name!==checks[i])throw Error('Unexpected workbook response.');
   const x=r.results[0];row.textContent=(x.ok?'PASS · ':'FAILED · ')+x.name+' — '+(x.workbook||x.error||'');x.ok?passed++:failed++;
  }catch(e){if(!current())return;row.textContent='FAILED · '+checks[i]+' — '+e.message;failed++;if(/timed out|No response|Session changed|Unknown action/i.test(e.message)){summary.textContent=passed+' passed · '+failed+' failed · remaining workbooks not tested. Retry when connected.';return;}}
 }
 summary.textContent=passed+' / '+checks.length+' passed · '+failed+' failed.';
});
})();
