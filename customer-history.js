/* Read-only staff customer history. No customer-facing data or writes. */
(function(){
'use strict';
function groupCards(rows){
 const groups=new Map();
 for(const row of rows){const customer=String(row.customer||'').trim(),site=String(row.site||'').trim();if(!customer||!site)continue;
 const key=JSON.stringify([customer,site]);if(!groups.has(key))groups.set(key,{customer,site,rows:[]});
 groups.get(key).rows.push({number:String(row.number||''),date:String(row.date||''),types:String(row.types||''),status:String(row.status||'')});
 }
 return Array.from(groups.values()).sort((a,b)=>a.customer.localeCompare(b.customer)||a.site.localeCompare(b.site)).map(g=>({...g,rows:g.rows.sort((a,b)=>b.date.localeCompare(a.date))}));
}
if(typeof module==='object'&&module.exports){module.exports={groupCards};return;}
function mount(){
 const flagship=document.getElementById('screenHome'),home=flagship||document.getElementById('home');if(!home||document.getElementById('customerHistoryPanel'))return;
 const company=flagship?'Flagship Solar':'Hi Service',panel=document.createElement('section');panel.id='customerHistoryPanel';panel.style.cssText='border:1px solid #8498a7;border-radius:12px;padding:16px;margin:14px 0;background:var(--paper,#fff);color:#172b38';
 const el=(tag,str,parent)=>{let e=document.createElement(tag);if(str)e.textContent=str;if(parent)parent.append(e);return e};
 el('h2','Customer service history',panel).style.margin='0 0 8px';el('p','Find dated Job Cards by exact client and site. A service interval must be confirmed for each asset before its due date can be calculated.',panel);
 const button=el('button','Load customer history',panel);button.type='button';button.className='btn';
 const status=el('p','',panel);status.setAttribute('role','status');
 const search=el('input','',panel);search.type='search';search.placeholder='Search customer or site';search.setAttribute('aria-label','Search customer or site');search.style.cssText='width:100%;padding:12px;margin:8px 0';
 const list=el('div','',panel);let groups=[],generation=0,session=null;
 const bridge=()=>window.AttendanceBridge;
 const visible=()=>flagship?!home.classList.contains('hidden'):(home.classList.contains('on')&&!document.getElementById('mainApp')?.classList.contains('locked'));
 const allowed=()=>!flagship||!home.querySelector('[data-go="jobcards"]')?.classList.contains('hidden');
 function reset(){generation++;session=null;groups=[];list.replaceChildren();search.value='';search.hidden=true;status.textContent='';button.disabled=false;}
 function render(){list.replaceChildren();const q=search.value.trim().toLowerCase();let filtered=groups.filter(g=>!q||(g.customer+' '+g.site).toLowerCase().includes(q));if(!filtered.length){el('p','No matching client and site records.',list);return;}for(const g of filtered.slice(0,50)){const details=el('details','',list);details.style.cssText='padding:10px 0;border-bottom:1px solid #d1dce2';el('summary',g.customer+' · '+g.site+' ('+g.rows.length+')',details);for(const r of g.rows){const row=el('div',[r.date||'Date not recorded',r.number,r.types,r.status].filter(Boolean).join(' · '),details);row.style.padding='8px 0 0 12px';}}if(filtered.length>50)el('p','Showing first 50 results. Narrow your search.',list);}
 search.addEventListener('input',render);
 button.onclick=async()=>{reset();let b=bridge();if(!b||!b.read||!b.sessionKey||!visible()||!allowed()){status.textContent='Job Card access unavailable.';return;}session=b.sessionKey();const run=++generation;button.disabled=true;status.textContent='Loading accessible Job Cards…';try{const response=await b.read({action:'jobCards',company});if(run!==generation||session!==b.sessionKey()||!visible()||!allowed())return;if(!response||response.ok===false||!Array.isArray(response.jobCards))throw Error('Unavailable');groups=groupCards(response.jobCards);status.textContent=groups.length+' exact client/site combinations. Only accessible central Job Cards are shown; missing client or site excluded.';search.hidden=false;render();}catch(e){if(run===generation)status.textContent='Unable to load Job Cards. Check permissions or connection.';}finally{if(run===generation)button.disabled=false;}};
 function verify(){const b=bridge();if(!visible()||!allowed()||session!==null&&(!b||b.sessionKey()!==session))reset();panel.hidden=!allowed();}
 const observer=new MutationObserver(verify);observer.observe(home,{attributes:true,attributeFilter:['class']});const app=document.getElementById('mainApp');if(app)observer.observe(app,{attributes:true,attributeFilter:['class']});if(flagship){const tile=home.querySelector('[data-go="jobcards"]');if(tile)observer.observe(tile,{attributes:true,attributeFilter:['class']});}
 (flagship?home.querySelector('.ops-screen')||home:home).append(panel);reset();verify();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
