/* Replaces only explicit customer issue actions; a preview is not an issued quote. */
(function(){
'use strict';
const Q=window.QuoteAcceptance,$=id=>document.getElementById(id);
if(!Q)return;
function confirmIssue(){return confirm('Issue this reviewed quote in the currently connected Xero organisation, mark it SENT, and prepare the customer PDF? No invoice will be created.');}
function vpPayload(){
 if(!VP.xeroContact?.contactID)throw Error('Search and select the correct Xero contact before issuing.');
 if(!VP.showPrices)throw Error('Enable Show Prices and review the customer total before issuing.');
 const items=VP.items.map(x=>({description:[vpItemDesc_(x),x.spec].filter(Boolean).join(' — ').trim(),quantity:Number(x.qty??1),unitAmount:Number(x.sell)}));
 const scope=['Site: '+(VP.address||''),'System: '+(VP.panels||'0')+' × '+(VP.watt||'620')+' W panels; '+(VP.invkw||'0')+' kW inverter; '+(VP.battery||'0')+' kWh battery; '+(VP.strings||'auto')+' strings.',VP.prop||'',VP.incl?'Included:\n'+VP.incl:'',VP.excl?'Excluded:\n'+VP.excl:'',VP.scope||'',VP.steps||''].filter(Boolean).join('\n\n');
 return {contactID:VP.xeroContact.contactID,clientName:VP.client,title:VP.title||'Flagship Solar Value Proposal',reference:VP.no||VPID,expiryDate:Q.expiry(VP.date),items,...Q.totals(items),scope,terms:VP.terms||'',existingQuoteID:VP.xeroDirect&&!VP.xeroDirect.issued?VP.xeroDirect.quoteID||'':''};
}
function qbPayload(){
 if(!QB.xeroContact?.contactID)throw Error('Search and select the correct Xero contact before issuing.');
 const items=QB.items.map(x=>({description:String(x.desc||'').trim(),quantity:Number(x.qty),unitAmount:Number(x.sell)}));
 return {contactID:QB.xeroContact.contactID,clientName:QB.client,title:QB.title||'Flagship Quote',reference:QB.ref||QB.centralId,expiryDate:QB.expiry||Q.expiry(),items,...Q.totals(items),scope:'Work and equipment specifically listed in this quotation.',terms:'Price valid until the expiry date shown. Any additional work or variations require a separate quotation and customer approval.',existingQuoteID:QB.xeroQuote&&!QB.xeroQuote.issued?QB.xeroQuote.quoteID||'':''};
}
function fp(p){return JSON.stringify({...p,existingQuoteID:''});}
async function issue(kind){
 const vp=kind==='vp',host=$(vp?'vpPublishStatus':'qbStatus'),buttons=vp?[$('vpPublish'),$('vpPublish2')]:[$('qbXeroCreate')],owner=ME,record=vp?VP:QB;
 if(buttons.some(b=>b.disabled))return;
 let draft,payload;try{if(!vp&&!QB.centralId)qbSave();draft=vp?VPID:QB.centralId;payload=vp?vpPayload():qbPayload();if(!draft||!payload.items.length||payload.total<=0||payload.items.some(x=>!x.description||!Number.isFinite(x.quantity)||x.quantity<=0||!Number.isFinite(x.unitAmount)||x.unitAmount<0))throw Error('Save the draft and review all quote prices and quantities first.');}catch(e){host.textContent=e.message;return;}
 if(!confirmIssue())return;
 const shape=fp(payload);buttons.forEach(b=>b.disabled=true);host.textContent='Creating / verifying the exact Xero quote…';
 try{
  const r=await api({action:'quoteCustomerIssue',company:'Flagship Solar',draftId:draft,quote:payload});
  if(!r.quoteID||!Q.url(r.url)||!['SENT','ACCEPTED','ACCEPTANCE_PENDING'].includes(r.status))throw Error('Xero or customer link not confirmed.');
  if(ME!==owner||(vp?VP:QB)!==record||(vp?VPID:QB.centralId)!==draft||fp(vp?vpPayload():qbPayload())!==shape)throw Error('The earlier revision has been issued; this draft changed during the request. Review its status before sending. No PDF was shared.');
  let blob,filename;
  if(vp){VP.xeroDirect={quoteID:r.quoteID,quoteNumber:r.quoteNumber,issued:true,fingerprint:shape};await vpSave();const doc=await vpBuildSharePdf_(r);blob=doc.output('blob');filename=vpFileName_();}
  else{
   QB.xeroQuote={quoteID:r.quoteID,quoteNumber:r.quoteNumber,issued:true};qbSave();
   let data={quoteOnly:true,en:true,title:payload.title,client:payload.clientName,sub:'Valid until '+payload.expiryDate,ref:r.quoteNumber,showPrices:true,labels:{lines:'Quoted items',terms:'Terms and conditions',accept:'Client acceptance'},items:payload.items.map(x=>({desc:x.description,spec:'',qty:x.quantity,amount:money(x.unitAmount*x.quantity)})),totals:[['Subtotal',money(payload.sub)],['VAT @ 15%',money(payload.vat)],['Total',money(payload.total)]],terms:payload.terms,acceptBody:'Review this quotation and confirm your acceptance online.',sign:[],signFields:[],acceptUrl:r.url};blob=(await FlagshipProposalPdf.build(data)).output('blob');filename='Flagship Quote '+r.quoteNumber+'.pdf';
  }
  if(ME!==owner||(vp?VP:QB)!==record||(vp?VPID:QB.centralId)!==draft||fp(vp?vpPayload():qbPayload())!==shape)throw Error('Draft changed while preparing the PDF. Issue the reviewed version again.');
  Q.render(host,r,blob,filename);
 }catch(e){host.textContent='Not ready to send: '+String(e.message||e)+'. Keep this draft; retry or refresh status to reconcile with Xero.';}finally{buttons.forEach(b=>b.disabled=false);}
}
function addStatus(anchor,id,host,kind){let b=document.createElement('button');b.type='button';b.id=id;b.className='btn ghost';b.textContent='Refresh Xero acceptance status';anchor.after(b);b.onclick=async()=>{let draft=kind==='vp'?VPID:QB.centralId;if(!draft){host.textContent='Save draft first.';return;}const owner=ME;try{let r=await api({action:'quoteCustomerStatus',company:'Flagship Solar',draftId:draft});if(ME===owner&&draft===(kind==='vp'?VPID:QB.centralId))Q.status(host,r.quotes);}catch(e){host.textContent='Status unavailable: '+e.message;}};}
for(const id of ['vpPublish','vpPublish2']){const b=$(id);b.removeEventListener('click',vpPublish_);b.addEventListener('click',()=>issue('vp'));}
$('vpPublish').textContent='Issue Xero quote & customer PDF';$('vpPublish2').textContent='Send to Customer';
$('qbXeroCreate').removeEventListener('click',xeroCreateQuote_);$('qbXeroCreate').textContent='Issue Xero quote & PDF';$('qbXeroCreate').addEventListener('click',()=>issue('qb'));
addStatus($('vpPublish'),'vpAcceptanceRefresh',$('vpPublishStatus'),'vp');addStatus($('qbXeroCreate'),'qbAcceptanceRefresh',$('qbStatus'),'qb');
// A second manual draft after online issue would be a duplicate.
$('vpXeroDirect').removeEventListener('click',vpXeroDirect_);$('vpXeroDirect').addEventListener('click',()=>{if(VP.xeroDirect?.issued){$('vpXeroDirectStatus').textContent='Already issued through the customer quote flow.';return;}vpXeroDirect_();});
let b=document.createElement('button'),h=document.createElement('div');b.className='btn ghost';b.type='button';b.textContent='Create / find customer in Xero';$('vpXeroPicked').after(b);b.onclick=async()=>{if(!VP.client?.trim()){alert('Enter the customer name first.');return;}if(!confirm('Find an existing matching contact or create a Xero contact for '+VP.client+'?'))return;try{let r=await api({action:'xeroCreateContact',contact:{name:VP.client,email:VP.customerEmail,number:VP.customerPhone,address:VP.address}});if(!r.contactID)throw Error('No contact confirmation');VP.xeroContact={contactID:r.contactID,name:r.name,email:r.email};$('vpXeroPicked').textContent='Xero customer: '+r.name;vpSave();}catch(e){$('vpXeroPicked').textContent=e.message;}};
const settings=$('screenSettings');if(settings){let panel=document.createElement('section');panel.className='sheet';panel.innerHTML='<h3>Customer quotation acceptances</h3><button type="button" class="btn ghost">Refresh accepted quotes</button> <button type="button" class="btn ghost" id="quoteAcceptanceHealth">Verify acceptance storage</button><div role="status"></div>';settings.prepend(panel);panel.querySelector('button').onclick=async()=>{let h=panel.querySelector('[role=status]');try{Q.inbox(h,(await api({action:'quoteCustomerInbox',company:'Flagship Solar'})).quotes);}catch(e){h.textContent=e.message;}};panel.querySelector('#quoteAcceptanceHealth').onclick=async()=>{let h=panel.querySelector('[role=status]');h.textContent='Checking both quote registers without Xero transactions…';try{let r=await api({action:'quoteAcceptanceHealth'});h.textContent=r.version+' · '+r.registers.map(x=>x.company+': '+(x.ok?'write/read OK':'failed')).join(' · ')+' · Xero: '+(r.xeroConnected?'connected to '+r.tenantName:'not connected');}catch(e){h.textContent=e.message;}};}
})();
