/* Central draft controls: original local storage remains the offline journal. */
(function(){
'use strict';
const byId=id=>document.getElementById(id), originalPut=put, originalAll=getAll, originalGet=get1, originalShow=show;
const timers=new Map(), enabled=new Map(), pending=new Map(), busy=new Map(), fresh=new Set();
const who=()=>ME&&String(ME.username||'').toLowerCase();
const key=(owner,kind,id)=>[owner,kind,id].join('|');
const newId=()=> 'quote-'+Date.now()+'-'+Math.random().toString(36).slice(2,10);
const clone=x=>JSON.parse(JSON.stringify(x));
const metaKey=(owner,kind,id)=>'central-record:'+key(owner,kind,id);
const kindFor=s=>s==='jobs'?'inspection':s==='props'?'proposal':null;
const controls={inspection:'inspectionCloudStatus',proposal:'proposalCloudStatus',quote:'quoteCloudStatus'};
function status(kind,msg){let e=byId(controls[kind]);if(e)e.textContent=msg;}
function snapshot(s,v){return {id:v.id,title:v.title||'Untitled',data:v.data};}
function saveMeta(owner,kind,id,val){enabled.set(key(owner,kind,id),val);return originalPut('cfg',{id:metaKey(owner,kind,id),...val}).catch(()=>{});}
async function meta(owner,kind,id){let k=key(owner,kind,id);if(enabled.has(k))return enabled.get(k);let m=await originalGet('cfg',metaKey(owner,kind,id));if(m){enabled.set(k,m);return m;}return null;}
function writeId(){return 'write-'+Date.now()+'-'+Math.random().toString(36).slice(2,12);}
async function centralSave(kind,record,explicit){
 const owner=who(),identity=ME;if(!owner||!record||!record.data)return false;
 let k=key(owner,kind,record.id),prior=await meta(owner,kind,record.id);
 if(ME!==identity||who()!==owner)return false;
 if(!explicit&&!prior&&!fresh.has(k))return false;
 if(busy.has(k)){pending.set(k,{record,identity});status(kind,'Local changes queued.');return false;}
 const payload=clone(record),fingerprint=JSON.stringify(payload);
 if(prior&&prior.fingerprint===fingerprint){status(kind,'Saved centrally.');return true}
 const current=pending.get(k),write=current&&current.fingerprint===fingerprint?current.writeId:writeId();
 pending.set(k,{record:payload,identity,fingerprint,writeId:write});
 busy.set(k,true);status(kind,'Saving to dedicated Google Sheet…');
 try{
  const r=await api({action:'centralDraftSave',kind,record:payload,baseRev:prior?.revision||'',writeId:write});
  if(ME!==identity||who()!==owner)return false;
  if(r.id!==payload.id||!r.revision)throw Error('Central save not acknowledged.');
  await saveMeta(owner,kind,payload.id,{revision:r.revision,fingerprint});
  let more=pending.get(k);if(more?.writeId===write)pending.delete(k);
  status(kind,'Saved centrally · '+new Date().toLocaleTimeString());
  return true;
 }catch(e){if(ME===identity)status(kind,'Local copy retained · Central save not confirmed: '+String(e.message||e));return false;}
 finally{busy.delete(k);let more=pending.get(k);if(more&&more.identity===identity&&ME===identity&&more.writeId!==write)centralSave(kind,more.record,true);}
}
function queue(kind,record,owner,identity){let k=key(owner,kind,record.id);clearTimeout(timers.get(k));timers.set(k,setTimeout(()=>{timers.delete(k);if(ME===identity&&who()===owner)centralSave(kind,record,false)},6000));}
function quoteRecord(v){return {id:v.centralId,title:v.client||v.title||'Untitled quote',data:{client:v.client,title:v.title,ref:v.ref,expiry:v.expiry,xeroContact:v.xeroContact,xeroQuote:v.xeroQuote||null,items:v.items||[]}};}
put=function(s,val){
 const owner=who(),identity=ME,kind=kindFor(s);
 if(s==='cfg'&&val.id==='quoteDraft'&&owner){
   if(!QB.centralId){QB.centralId=newId();fresh.add(key(owner,'quote',QB.centralId));}val={...val,id:'quoteDraft:'+owner,centralId:QB.centralId};
   return originalPut(s,val).then(()=>{if(ME===identity&&(val.client||(val.items||[]).length))queue('quote',quoteRecord(val),owner,identity);});
 }
 if(!kind||!owner)return originalPut(s,val);
 return originalGet(s,val.id).then(old=>{
  if(ME!==identity)throw Error('Account changed; local record not overwritten.');
  if(old?.localOwner&&old.localOwner!==owner&&ME.role!=='Admin')throw Error('This local record belongs to another user.');
  if(!old)fresh.add(key(owner,kind,val.id));const v={...val,localOwner:old?.localOwner||owner};return originalPut(s,v).then(()=>{if(v.data&&ME===identity&&v.title!=='Untitled inspection'&&v.title!=='Untitled proposal')queue(kind,snapshot(s,v),owner,identity);});
 });
};
get1=function(s,id){if(s==='cfg'&&id==='quoteDraft'&&who()){
 let owner=who();return originalGet(s,'quoteDraft:'+owner).then(d=>d||null);
 }return originalGet(s,id).then(x=>{if(kindFor(s)&&x?.localOwner&&x.localOwner!==who()&&ME?.role!=='Admin')return null;return x;});
};
getAll=function(s){return originalAll(s).then(rows=>kindFor(s)&&ME?.role!=='Admin'?rows.filter(r=>r.localOwner===who()):rows);};
function recordNow(kind){if(kind==='inspection'&&currentId)return {id:currentId,title:(byId('fAddr').textContent||'').trim()||'Untitled inspection',data:collect()};if(kind==='proposal'&&VPID)return {id:VPID,title:VP.client||VP.address||'Untitled proposal',data:clone(VP)};if(kind==='quote'&&QB){if(!QB.centralId){QB.centralId=newId();fresh.add(key(who(),'quote',QB.centralId));}let v=quoteRecord(QB);return v;}return null;}
function button(host,label,id,fn){let b=document.createElement('button');b.className='btn ghost';b.type='button';b.textContent=label;b.id=id;b.onclick=fn;host.append(b);return b;}
function installSave(kind,screen){let parent=byId(screen);if(!parent)return;let box=document.createElement('section');box.className='sheet';let h=document.createElement('div');h.className='hint';h.id=controls[kind];h.textContent='Local draft · Save centrally to make it available on other devices.';box.append(h);
 button(box,'Save to central Google Sheet',kind+'CloudSave',async()=>{let r=recordNow(kind);if(!r)return;let owner=who();if(!owner)return;let b=byId(kind+'CloudSave');b.disabled=true;try{if(kind==='inspection')await save();else if(kind==='proposal')await vpSave();else await qbSave();if(owner===who())await centralSave(kind,r,true);}catch(e){status(kind,e.message);}finally{b.disabled=false;}});
 parent.prepend(box);
}
function listUI(kind,screen){let parent=byId(screen);if(!parent)return;let box=document.createElement('section');box.className='sheet';let list=document.createElement('div');list.id=kind+'CentralList';let h=document.createElement('h3');h.textContent='Central saved '+(kind==='inspection'?'inspections':kind==='proposal'?'proposals':'quotes');box.append(h);button(box,'Refresh central records',kind+'CentralRefresh',()=>loadList(kind));box.append(list);parent.prepend(box);}
async function loadList(kind){const owner=who(),identity=ME,box=byId(kind+'CentralList');if(!owner||!box)return;box.textContent='Loading central records…';
 try{let r=await apiGet({action:'centralDraftList',kind});if(ME!==identity)return;box.replaceChildren();if(!r.ready){box.textContent='Administrator must initialise central storage in Settings.';return;}if(!r.records.length){box.textContent='No central records yet.';return;}
 const search=document.createElement('input');search.type='search';search.placeholder='Search central records';let items=document.createElement('div');box.append(search,items);
 function render(){items.replaceChildren();let q=search.value.toLowerCase();r.records.filter(x=>String(x.title).toLowerCase().includes(q)).slice(0,50).forEach(row=>{button(items,String(row.title)+' · '+String(row.updated||'').slice(0,10),'central-'+kind+'-'+row.id,()=>openCentral(kind,row));});}
 search.oninput=render;render();
 }catch(e){if(ME===identity)box.textContent='Central list unavailable: '+e.message;}}
async function openCentral(kind,row){let owner=who(),identity=ME;if(!owner)return;
 try{
 let k=key(owner,kind,row.id);if(busy.has(k))throw Error('Please wait for central save to finish.');
 let store=kind==='inspection'?'jobs':kind==='proposal'?'props':'cfg';
 let local=await originalGet(store,kind==='quote'?'quoteDraft:'+owner:row.id),m=await meta(owner,kind,row.id);
 if(local&&(!m||kind!=='quote'||local.centralId===row.id)&&!confirm('Open the central record? Local unsaved changes may differ. Export or save local work before continuing.'))return;
 let r=await apiGet({action:'centralDraftRead',kind,id:row.id});if(ME!==identity)return;
 let d=r.record;if(!d||d.id!==row.id)throw Error('Record acknowledgement mismatch.');
 await saveMeta(owner,kind,row.id,{revision:r.revision,fingerprint:JSON.stringify(d)});
 if(kind==='quote'){QB={...qbBlank(),...d.data,centralId:d.id};await originalPut('cfg',{id:'quoteDraft:'+owner,centralId:d.id,...d.data});qbRenderAll();qbLoadPrices();}
 else{await originalPut(store,{...d,updated:Date.parse(r.updated)||Date.now(),localOwner:r.owner||owner});if(kind==='inspection')openJob(d.id);else openProp(d.id);}
 status(kind,'Opened from central Google Sheet.');
 }catch(e){alert('Could not open central record: '+String(e.message||e));}}
installSave('inspection','screenReport');listUI('inspection','screenJobs');installSave('proposal','screenProp');listUI('proposal','screenProps');installSave('quote','screenQuote');listUI('quote','screenQuote');
button(byId('quoteCentralList').parentElement,'Recover previous local quote (admin)','quoteLegacyRecover',async()=>{if(ME?.role!=='Admin')return alert('Administrator access required.');let d=await originalGet('cfg','quoteDraft');if(!d)return alert('No older local quote found.');if(!confirm('Open older local quote on this device? Save your current quote centrally first.'))return;QB={...qbBlank(),...d,centralId:newId()};qbRenderAll();qbLoadPrices();qbSave();status('quote','Older local draft recovered. Save centrally to retain it.');});
let settings=byId('screenSettings'),health=document.createElement('section');health.className='sheet';health.id='centralHealth';let header=document.createElement('h3');header.textContent='Central storage diagnostics';health.append(header);let desc=document.createElement('p');desc.className='hint';desc.textContent='Initialises private quote/inspection storage and checks the dedicated workbook routes. Only the reserved diagnostic tabs are written.';health.append(desc);let result=document.createElement('div');result.id='centralHealthResults';button(health,'Verify all dedicated Google Sheets','centralHealthRun',async()=>{if(!ME||ME.role!=='Admin')return;let b=byId('centralHealthRun'),identity=ME;b.disabled=true;result.textContent='Checking workbook writes and readback…';try{let r=await api({action:'centralStorageHealth'});if(ME!==identity)return;result.replaceChildren();(r.results||[]).forEach(x=>{let p=document.createElement('p');p.textContent=(x.ok?'PASS · ':'FAILED · ')+x.name+' — '+(x.workbook||x.error||'');result.append(p);});}catch(e){result.textContent='Storage check failed: '+e.message;}finally{b.disabled=false;}});health.append(result);settings.prepend(health);
show=function(id){originalShow(id);health.hidden=ME?.role!=='Admin';if(id==='screenJobs')loadList('inspection');if(id==='screenProps')loadList('proposal');if(id==='screenQuote')loadList('quote');};
const oldJcOpen=jcOpen_;jcOpen_=async function(id,pdf,returnTo){let j=await originalGet('jobcards',id),identity=ME;if(j?.centralPhotoPayload){try{let r=await apiGet({action:'jobCards',id,company:'Flagship Solar'});if(ME!==identity)return;let full=r.jobCards?.find(x=>x.id===id)?.data;if(!full||full.centralPhotoPayload)throw Error('Full Job Card not returned');await originalPut('jobcards',full);}catch(e){alert('Could not load central Job Card photos. '+e.message);return;}}return oldJcOpen(id,pdf,returnTo);};
})();
