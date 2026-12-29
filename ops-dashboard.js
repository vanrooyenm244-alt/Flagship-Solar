(function(){'use strict';
var root=document.getElementById('screenHome');if(!root||root.dataset.opsV2)return;
var old=root.querySelector('.home');if(!old)return;root.dataset.opsV2='1';
var st=document.createElement('style');st.textContent="\n#screenHome{max-width:1100px;background:#061827;color:#eaf4ff;border-radius:12px}\n#screenHome .ops-screen{padding:0 0 26px}\n#screenHome .ops-hero{margin:0 -12px 14px;min-height:265px;background:linear-gradient(180deg,rgba(3,18,34,.75),rgba(5,25,45,.15) 43%,rgba(4,21,37,.85)),url('./assets/cover.jpg') center /cover;position:relative;padding:26px 20px 20px;display:flex;flex-direction:column;justify-content:space-between}\n#screenHome .ops-welcome-label{font-size:12px;letter-spacing:.08em}\n#screenHome .ops-welcome{font-size:clamp(27px,6vw,44px);font-weight:800;margin-top:3px;line-height:1.15}\n#screenHome .ops-tagline{font-size:14px;color:#e4f1fe}\n#screenHome .ops-menu{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:23px}\n#screenHome .ops-menu button{display:flex;align-items:center;text-align:left;gap:13px;background:linear-gradient(120deg,#0873cd,#064480);border:1px solid #2994f8;border-radius:15px;padding:18px 15px;color:#fff;font:inherit;min-height:116px;cursor:pointer}\n#screenHome .ops-menu button.internal{background:linear-gradient(120deg,#1a9254,#075334);border-color:#45bd7b}\n#screenHome .ops-menu .symbol{font-size:31px;flex-shrink:0}\n#screenHome .ops-menu b{font-size:15px;display:block}\n#screenHome .ops-menu small{font-size:11px;opacity:.9;display:block;line-height:1.4;margin-top:5px}\n#screenHome .ops-menu button[aria-pressed=true]{outline:2px solid #ccefff;outline-offset:2px}\n#screenHome .ops-label{font-size:13px;font-weight:700;letter-spacing:.06em;margin:0 0 11px;display:flex;justify-content:space-between;align-items:center}\n#screenHome .ops-shortcuts{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin-bottom:26px}\n#screenHome .ops-shortcuts button{border:1px solid #29425a;border-radius:13px;background:#12283e;color:#f4f9ff;min-height:100px;padding:12px 5px;font:inherit;font-size:11px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;cursor:pointer}\n#screenHome .ops-shortcuts button:disabled{opacity:.38}\n#screenHome .ops-shortcuts .glyph{font-size:26px}\n#screenHome .ops-overview{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-bottom:26px}\n#screenHome .ops-stat{background:#11283d;border:1px solid #263d53;border-radius:13px;padding:14px 10px;min-height:104px}\n#screenHome .ops-stat .name{font-size:12px;color:#d4e4f4}\n#screenHome .ops-stat .val{font-size:28px;font-weight:800;display:block;margin:4px 0}\n#screenHome .ops-stat .note{font-size:10px;color:#9db6ce}\n#screenHome .ops-recent{border:1px solid #2a4158;border-radius:13px;background:#10283f;padding:19px;margin-bottom:25px;font-size:13px;color:#b9d0e4}\n#screenHome .ops-modules{display:none;grid-template-columns:1fr;gap:9px;margin-bottom:20px}\n#screenHome .ops-modules.open{display:grid}\n#screenHome .ops-modules .tile{margin:0;background:#142e46}\n#screenHome .ops-bottom{display:flex;justify-content:space-around;gap:6px;background:#13283c;margin:20px -12px -26px;padding:14px 6px;position:sticky;bottom:0;z-index:5}\n#screenHome .ops-bottom button{flex:1;border:0;background:transparent;color:#a7c2da;font:inherit;font-size:11px;padding:8px 2px;cursor:pointer}\n#screenHome .ops-bottom button span{display:block;font-size:21px;margin-bottom:3px}\n#screenHome .ops-bottom button:first-child{color:#4ab1ff}\n@media(max-width:570px){#screenHome .ops-menu button{padding:13px 10px;gap:8px}#screenHome .ops-menu .symbol{font-size:24px}#screenHome .ops-menu b{font-size:12px}#screenHome .ops-menu small{font-size:10px}#screenHome .ops-overview{grid-template-columns:repeat(2,1fr)}#screenHome .ops-shortcuts{gap:5px}#screenHome .ops-shortcuts button{font-size:10px;min-height:80px}#screenHome .ops-shortcuts .glyph{font-size:19px}}\n@media(min-width:750px){#screenHome .ops-modules.open{grid-template-columns:1fr 1fr}}\n";document.head.appendChild(st);
var view=document.createElement('section');view.className='ops-screen';
view.innerHTML='<div class="ops-hero"><div><div class="ops-welcome-label">WELCOME BACK</div><div class="ops-welcome">Flagship Ops</div><div class="ops-tagline">Manage jobs. Keep things moving.</div></div></div>'+
'<div class="ops-menu"><button type="button" data-ops="sales" aria-pressed="false"><span class="symbol">▣</span><span><b>SALES &amp; JOBS</b><small>From enquiry to installation and completion ›</small></span></button><button type="button" class="internal" data-ops="internal" aria-pressed="false"><span class="symbol">⚒</span><span><b>INTERNAL</b><small>Staff, stock, vehicles, pricing and operations ›</small></span></button></div>'+
'<div class="ops-label">QUICK ACTIONS</div><div class="ops-shortcuts"></div>'+
'<div class="ops-label">CENTRAL RECORDS <button type="button" class="btn ghost" data-overview-refresh>Refresh</button></div>'+
'<div class="ops-overview" aria-label="Central records overview"><div class="ops-stat" data-overview="inspection"><span class="name">Inspections</span><span class="val">—</span><span class="note">Not loaded</span></div><div class="ops-stat" data-overview="quote"><span class="name">Saved quotes</span><span class="val">—</span><span class="note">Not loaded</span></div><div class="ops-stat" data-overview="proposal"><span class="name">Proposals</span><span class="val">—</span><span class="note">Not loaded</span></div><div class="ops-stat" data-overview="cards"><span class="name">Job Cards</span><span class="val">—</span><span class="note">Not loaded</span></div></div>'+
'<p class="ops-overview-status" role="status">Tap Refresh to load the records available to your account. Counts are not sales, active jobs or invoices.</p>'+
'<div class="ops-label">RECENT JOB CARDS</div><div class="ops-recent">Refresh to load your accessible Job Cards.</div>'+
'<div class="ops-label ops-current">SELECT A SECTION</div><div class="ops-modules" id="opsSalesModules"></div><div class="ops-modules" id="opsInternalModules"></div>'+
'<div class="ops-bottom"><button data-bottom="home"><span>⌂</span>Home</button><button data-bottom="jobs"><span>▣</span>Jobs</button><button data-bottom="calendar"><span>▦</span>Calendar</button><button data-bottom="internal"><span>⚙</span>More</button></div>';
old.parentNode.insertBefore(view,old);

var sales=view.querySelector('#opsSalesModules'),internal=view.querySelector('#opsInternalModules');
var tiles=Array.from(old.querySelectorAll('.tile')),salesKeys={jobs:1,jobcards:1,calendar:1,props:1,quote:1};
tiles.forEach(function(t){(salesKeys[t.dataset.go]?sales:internal).appendChild(t);});old.remove();
var quick=view.querySelector('.ops-shortcuts');
[['newJob','New Job','📋'],['props','Proposal','📄'],['quote','Create Quote','📝'],['jobcards','Job Card','👷'],['time','Timesheets','⏱']].forEach(function(item){var b=document.createElement('button');b.type='button';b.dataset.quick=item[0];b.innerHTML='<span class="glyph"></span><span></span>';b.children[0].textContent=item[2];b.children[1].textContent=item[1];quick.appendChild(b);b.addEventListener('click',function(){run(item[0]);});});
function tile(name){return tiles.find(function(t){return t.dataset.go===name;});}
function run(name){var isNew=name==='newJob';var t=tile(isNew?'calendar':name);if(!t||t.classList.contains('hidden'))return;if(isNew&&typeof hasPermission_==='function'&&!hasPermission_('calendar.edit'))return;t.click();if(isNew){var add=document.getElementById('calNew');if(add){add.click();var form=document.getElementById('calForm');if(form)form.scrollIntoView({behavior:'smooth',block:'start'});var input=document.getElementById('calCustomer');if(input)input.focus({preventScroll:true});}}}
function sync(){quick.querySelectorAll('[data-quick]').forEach(function(b){var isNew=b.dataset.quick==='newJob';var t=tile(isNew?'calendar':b.dataset.quick);b.disabled=!t||t.classList.contains('hidden')||(isNew&&typeof hasPermission_==='function'&&!hasPermission_('calendar.edit'));});view.querySelectorAll('[data-ops]').forEach(function(b){var pane=b.dataset.ops==='sales'?sales:internal;b.style.display=Array.from(pane.children).some(function(t){return !t.classList.contains('hidden');})?'':'none';});var who=(window.ME&&window.ME.name)||'';view.querySelector('.ops-welcome').textContent=who||'Flagship Ops';}
var active='';function open(which){sync();active=which;sales.classList.toggle('open',active==='sales');internal.classList.toggle('open',active==='internal');view.querySelectorAll('[data-ops]').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.ops===active));});view.querySelector('.ops-current').textContent=active==='sales'?'SALES & JOBS MODULES':active==='internal'?'INTERNAL MODULES':'SELECT A SECTION';if(active)view.querySelector('.ops-current').scrollIntoView({behavior:'smooth',block:'nearest'});}
view.querySelectorAll('[data-ops]').forEach(function(b){b.addEventListener('click',function(){open(active===b.dataset.ops?'':b.dataset.ops);});});
view.querySelectorAll('[data-bottom]').forEach(function(b){b.addEventListener('click',function(){var n=b.dataset.bottom;if(n==='jobs')run('jobcards');else if(n==='calendar')run('calendar');else if(n==='internal')open('internal');else{open('');window.scrollTo(0,0);}});});

// Separate page navigation for dashboard categories.
var detail=document.createElement('section');detail.className='ops-detail-page';
detail.innerHTML='<div class="ops-detail-head"><button type="button" id="opsDetailBack">‹ Back</button><strong id="opsDetailTitle"></strong></div><div id="opsDetailHost"></div>';
view.parentNode.insertBefore(detail,view.nextSibling);
var detailHost=detail.querySelector('#opsDetailHost'),detailTitle=detail.querySelector('#opsDetailTitle');
detail.querySelector('#opsDetailBack').addEventListener('click',function(){if(history.state&&history.state.opsPage)history.back();else changePage('home',false);});
var mobileStyle=document.createElement('style');
mobileStyle.textContent='.ops-detail-page{display:none;color:#eef7ff;min-height:70vh;padding:15px 0 36px}.ops-detail-page.active{display:block}.ops-detail-head{display:flex;align-items:center;gap:16px;margin:3px 0 22px}.ops-detail-head button{border:1px solid #355b7c;border-radius:10px;background:#122f49;color:#fff;padding:12px 17px;font:inherit}.ops-detail-head strong{font-size:19px}.ops-detail-page .ops-modules{display:grid!important;grid-template-columns:1fr;gap:11px}.ops-detail-page .ops-modules .tile{display:flex}.ops-screen.ops-inactive{display:none!important}#screenHome .ops-screen .ops-bottom{position:relative;margin-bottom:-18px}@media(min-width:700px){.ops-detail-page .ops-modules{grid-template-columns:1fr 1fr}}';
document.head.appendChild(mobileStyle);
var panels={sales:sales,internal:internal};
function changePage(page,push){
 if(page!=='sales'&&page!=='internal')page='home';
 if(push)history.pushState({opsPage:page},'',location.pathname+location.search+'#ops-'+page);
 if(page==='home'){detail.classList.remove('active');view.classList.remove('ops-inactive');Object.keys(panels).forEach(function(k){view.appendChild(panels[k]);panels[k].classList.remove('open');});}
 else{sync();view.classList.add('ops-inactive');detail.classList.add('active');detailTitle.textContent=page==='sales'?'Sales & Jobs':'Internal Operations';detailHost.appendChild(panels[page]);panels[page].classList.add('open');}
 window.scrollTo(0,0);
}
view.querySelectorAll('[data-ops]').forEach(function(btn){btn.addEventListener('click',function(e){e.preventDefault();e.stopImmediatePropagation();changePage(btn.dataset.ops,true);},true);});
view.querySelectorAll('[data-bottom]').forEach(function(btn){btn.addEventListener('click',function(e){if(btn.dataset.bottom==='internal'||btn.dataset.bottom==='home'){e.preventDefault();e.stopImmediatePropagation();changePage(btn.dataset.bottom==='internal'?'internal':'home',true);}},true);});
tiles.forEach(function(t){if(!t.dataset.go)return;t.addEventListener('click',function(){var p=t.closest('#opsInternalModules')?'internal':'sales';history.pushState({opsPage:'module',opsParent:p},'',location.pathname+location.search+'#ops-'+t.dataset.go);},true);});

window.addEventListener('popstate',function(event){
 var state=event.state||{},page=state.opsPage||'home';
 if(page==='module')return;
 if(root.classList.contains('hidden')){
   var nativeBack=document.getElementById('btnBack');
   if(nativeBack&&!nativeBack.classList.contains('hidden'))nativeBack.click();
   else if(typeof showHome==='function')showHome();
 }
 changePage(page,false);
});
history.replaceState({opsPage:'home'},'',location.pathname+location.search+'#ops-home');

// Read-only overview: uses existing permission-gated reads, never creates/changes a record.
var overviewButton=view.querySelector('[data-overview-refresh]'),overviewStatus=view.querySelector('.ops-overview-status'),overviewRecent=view.querySelector('.ops-recent'),overviewSession=null,overviewGeneration=0;
function overviewReset(){overviewGeneration++;overviewSession=null;overviewButton.disabled=false;view.querySelectorAll('[data-overview]').forEach(function(box){box.querySelector('.val').textContent='—';box.querySelector('.note').textContent='Not loaded';});overviewRecent.textContent='Refresh to load your accessible Job Cards.';overviewStatus.textContent='Tap Refresh to load records available to your account.';}
function overviewAllowed(name){var t=tile(name);return !!(t&&!t.classList.contains('hidden'));}
function overviewSet(key,value,note){var b=view.querySelector('[data-overview="'+key+'"]');b.querySelector('.val').textContent=value;b.querySelector('.note').textContent=note;}
function overviewRead(bridge,kind){return bridge.read(kind==='cards'?{action:'jobCards',company:'Flagship Solar'}:{action:'centralDraftList',kind:kind});}
function overviewRows(kind,data){if(!data||data.ok===false)throw Error('Unavailable');if(kind==='cards'){if(!Array.isArray(data.jobCards))throw Error('Invalid records');return data.jobCards;}if(data.ready===false)throw Error('Storage not initialised');if(!Array.isArray(data.records))throw Error('Invalid records');return data.records;}
overviewButton.addEventListener('click',async function(){
 var bridge=window.AttendanceBridge;if(!bridge||!bridge.read||!bridge.sessionKey){overviewStatus.textContent='Connection unavailable';return;}
 overviewReset();var owner=bridge.sessionKey(),mine=++overviewGeneration;overviewSession=owner;overviewButton.disabled=true;overviewStatus.textContent='Loading accessible central records…';
 var items=[['inspection','jobs'],['quote','quote'],['proposal','props'],['cards','jobcards']];
 function current(){return mine===overviewGeneration&&bridge.sessionKey()===owner&&!root.classList.contains('hidden');}
 await Promise.all(items.map(async function(pair){var kind=pair[0];if(!overviewAllowed(pair[1])){overviewSet(kind,'—','Not permitted');return;}
 try{var rows=overviewRows(kind,await overviewRead(bridge,kind));if(!current())return;overviewSet(kind,String(rows.length),'Central records');
  if(kind==='cards'){overviewRecent.replaceChildren();if(!rows.length){overviewRecent.textContent='No accessible central Job Cards.';return;}
   rows.slice().sort(function(a,b){return String(b.updated||b.date||'').localeCompare(String(a.updated||a.date||''));}).slice(0,5).forEach(function(r){var d=document.createElement('div');d.style.padding='7px 0';d.textContent=[r.number,r.customer,r.status].filter(Boolean).join(' · ')||'Job Card';overviewRecent.appendChild(d);});}
 }catch(e){if(current()){overviewSet(kind,'—','Unavailable');if(kind==='cards')overviewRecent.textContent='Job Cards could not be loaded.';}}
 }));
 if(current()){overviewStatus.textContent='Central record counts refreshed · '+new Date().toLocaleTimeString();overviewButton.disabled=false;}
});
new MutationObserver(function(){var b=window.AttendanceBridge;if(root.classList.contains('hidden')||overviewSession!==null&&b&&b.sessionKey()!==overviewSession)overviewReset();}).observe(root,{attributes:true,attributeFilter:['class']});
root.addEventListener('click',function(){setTimeout(sync,0);});new MutationObserver(function(){if(!root.classList.contains('hidden'))sync();}).observe(root,{attributes:true,attributeFilter:['class']});sync();
})();