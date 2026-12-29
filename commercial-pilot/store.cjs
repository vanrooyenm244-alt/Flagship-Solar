'use strict';
// Staging domain service only. actor must come from validated server authentication,
// never from a body, query parameter, localStorage, or a browser-supplied role.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,randomBytes,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const money=x=>{if(!Number.isSafeInteger(x)||x<0||x>100000000000)throw Error('Invalid cents');return x;};
const text=(value,max=160)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid text');return value.trim();};
const date=value=>{if(value==null||value==='')return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw Error('Invalid date');return value;};
// Calendar-month arithmetic: 31 Jan + 1 month ends on the last day of February.
const addMonths=(day,months)=>{const [y,m,d]=day.split('-').map(Number);const end=new Date(Date.UTC(y,m-1+months+1,0)).getUTCDate();return new Date(Date.UTC(y,m-1+months,Math.min(d,end))).toISOString().slice(0,10);};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Johannesburg',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const hash=token=>createHash('sha256').update(token).digest('hex');
function createStore(filename=':memory:'){
 const db=new DatabaseSync(filename);db.exec(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
 const query=(sql,...args)=>db.prepare(sql).all(...args);
 const one=(sql,...args)=>db.prepare(sql).get(...args);
 const write=(sql,...args)=>db.prepare(sql).run(...args);
 const requireRole=(actor,company,roles)=>{
  if(!actor||typeof actor.userId!=='string')throw Error('Authentication required');
  const m=one('SELECT role FROM members WHERE company_id=? AND user_id=?',company,actor.userId);
  if(!m||!roles.includes(m.role))throw Error('Access denied');
  return m.role;
 };
 const staff=['owner','manager','technician'], managers=['owner','manager'];
 const tenant=slug=>{const c=one('SELECT id, name, slug, brand_colour, currency FROM companies WHERE slug=?',slug);if(!c)throw Error('Company unavailable');return c;};
 function dashboard(company,customerId,asOf){
  if(!date(asOf))throw Error('Date required');
  const c=one('SELECT name FROM customers WHERE company_id=? AND id=?',company,customerId);if(!c)throw Error('Customer unavailable');
  const brand=one('SELECT name,brand_colour AS colour FROM companies WHERE id=?',company);
  const history=query('SELECT kind,completed_on,summary,asset_id FROM work_history WHERE company_id=? AND customer_id=? AND completed_on<=? ORDER BY completed_on DESC,id',company,customerId,asOf);
  const assets=query('SELECT a.id,a.name,a.serial,a.installed_on,a.next_service,p.interval_months FROM assets a LEFT JOIN service_plans p ON p.company_id=a.company_id AND p.asset_id=a.id WHERE a.company_id=? AND a.customer_id=? ORDER BY a.name',company,customerId).map(a=>{
   const last=history.find(h=>h.asset_id===a.id&&h.kind==='service')?.completed_on||null;
   const first=a.installed_on&&a.interval_months?addMonths(a.installed_on,a.interval_months):null;
   const next=a.interval_months?(last?addMonths(last,a.interval_months):first):a.next_service;
   return {...a,last_service:last,first_service:first,next_service:next,status:!next?'not_configured':next<asOf?'overdue':next===asOf?'due_today':'upcoming'};
  });
  const next=assets.filter(a=>a.next_service).map(a=>a.next_service).sort()[0]||null;
  return {brand,customer:c.name,as_of:asOf,next_service:next,assets,history:history.map(h=>({kind:h.kind,completed_on:h.completed_on,summary:h.summary,asset:assets.find(a=>a.id===h.asset_id)?.name||null}))};
 }
 const api={
  // Provisioning is internal only. No public signup or billing in this pilot.
  provision({id,slug,name,ownerId,colour='#176eaa',currency='ZAR'}){
   if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||!/^#[0-9a-fA-F]{6}$/.test(colour)||!['ZAR','USD','GBP','EUR'].includes(currency))throw Error('Invalid company settings');
   db.exec('BEGIN');try{write('INSERT INTO companies VALUES(?,?,?,?,?)',text(id),slug,text(name),colour,currency);
   write('INSERT INTO members VALUES(?,?,?)',id,text(ownerId),'owner');db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
  },
  addMember(actor,company,user,role){requireRole(actor,company,['owner']);if(!['manager','technician'].includes(role))throw Error('Invalid role');write('INSERT INTO members VALUES(?,?,?)',company,text(user),role);},
  addCustomer(actor,company,name){requireRole(actor,company,managers);let id=randomUUID();write('INSERT INTO customers VALUES(?,?,?)',company,id,text(name));return id;},
  addAsset(actor,company,{customerId,name,serial=null,installedOn=null,nextService=null}){
   requireRole(actor,company,managers);let id=randomUUID();
   write('INSERT INTO assets VALUES(?,?,?,?,?,?,?)',company,id,customerId,text(name),serial==null?null:text(serial),date(installedOn),date(nextService));return id;
  },
  setServicePlan(actor,company,assetId,months){
   requireRole(actor,company,managers);if(!Number.isInteger(months)||months<1||months>120)throw Error('Invalid interval');
   write('INSERT INTO service_plans VALUES(?,?,?) ON CONFLICT(company_id,asset_id) DO UPDATE SET interval_months=excluded.interval_months',company,assetId,months);
  },
  recordWork(actor,company,{customerId,assetId=null,kind,completedOn,summary}){
   requireRole(actor,company,staff);completedOn=date(completedOn);
   if(!completedOn||completedOn>today())throw Error('Completed date required, not in future');
   if(!['installation','service','repair','inspection','other'].includes(kind))throw Error('Invalid work type');
   if(kind==='service'&&!assetId)throw Error('Select serviced asset');
   if(assetId){const a=one('SELECT customer_id,installed_on FROM assets WHERE company_id=? AND id=?',company,assetId);if(!a||a.customer_id!==customerId||(a.installed_on&&completedOn<a.installed_on))throw Error('Asset unavailable or invalid date');}
   const id=randomUUID();write('INSERT INTO work_history VALUES(?,?,?,?,?,?,?)',company,id,customerId,assetId,kind,completedOn,text(summary,500));return id;
  },
  customerDashboard(actor,company,customerId,asOf=today()){
   requireRole(actor,company,staff);return dashboard(company,customerId,asOf);
  },
  issueCustomerAccess(actor,company,customerId,ttlHours=24){
   requireRole(actor,company,managers);if(!Number.isInteger(ttlHours)||ttlHours<1||ttlHours>720)throw Error('Invalid access duration');
   const token=randomBytes(32).toString('hex');
   write('INSERT INTO customer_access(token_hash,company_id,customer_id,expires_at) VALUES(?,?,?,?)',hash(token),company,customerId,Date.now()+ttlHours*3600000);return token;
  },
  revokeCustomerAccess(actor,company,token){
   requireRole(actor,company,managers);write('UPDATE customer_access SET revoked=1 WHERE company_id=? AND token_hash=?',company,hash(token));
  },
  customerPortal(token){
   if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('Access denied');
   const access=one('SELECT company_id,customer_id FROM customer_access WHERE token_hash=? AND revoked=0 AND expires_at>?',hash(token),Date.now());
   if(!access)throw Error('Access denied');
   return dashboard(access.company_id,access.customer_id,today());
  },
  serviceDue(actor,company,through){
   requireRole(actor,company,staff);if(!date(through))throw Error('Date required');
   return query('SELECT id,name FROM customers WHERE company_id=?',company).flatMap(c=>dashboard(company,c.id,today()).assets.filter(a=>a.next_service&&a.next_service<=through).map(a=>({...a,customer:c.name}))).sort((a,b)=>a.next_service.localeCompare(b.next_service));
  },
  addJob(actor,company,{customerId,title,revenueCents}){requireRole(actor,company,managers);let id=randomUUID(),c=one('SELECT currency FROM companies WHERE id=?',company);write('INSERT INTO jobs VALUES(?,?,?,?,?,?)',company,id,customerId,text(title),money(revenueCents),c.currency);return id;},
  addCost(actor,company,{jobId,category,amountCents}){requireRole(actor,company,managers);write('INSERT INTO job_costs VALUES(?,?,?,?,?)',company,jobId,randomUUID(),category,money(amountCents));},
  jobMargin(actor,company,jobId){requireRole(actor,company,managers);let j=one('SELECT revenue_cents,currency FROM jobs WHERE company_id=? AND id=?',company,jobId);if(!j)throw Error('Job unavailable');let cost=one('SELECT COALESCE(SUM(amount_cents),0) AS total FROM job_costs WHERE company_id=? AND job_id=?',company,jobId).total;return {currency:j.currency,revenueCents:j.revenue_cents,costCents:cost,profitCents:j.revenue_cents-cost,marginPercent:j.revenue_cents?100*(j.revenue_cents-cost)/j.revenue_cents:null};},
  addCatalogueItem(actor,company,{name,priceCents,vatBps,isPublic=false}){
   requireRole(actor,company,managers);if(!Number.isInteger(vatBps)||vatBps<0||vatBps>10000)throw Error('VAT must be verified');let id=randomUUID();write('INSERT INTO catalogue VALUES(?,?,?,?,?,?)',company,id,text(name),money(priceCents),vatBps,isPublic===true?1:0);return id;
  },
  publicCatalogue(slug){let c=tenant(slug);return {brand:{name:c.name,colour:c.brand_colour,currency:c.currency},items:query('SELECT id,name,price_cents,vat_bps FROM catalogue WHERE company_id=? AND public=1 ORDER BY name',c.id)};},
  requestQuote(slug,{name,email,items}){let c=tenant(slug);name=text(name);email=text(email,254);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!Array.isArray(items)||!items.length||items.length>20)throw Error('Invalid quote request');
   let lines=[],seen=new Set(),subtotal=0,tax=0;for(let x of items){if(!x||typeof x.itemId!=='string'||seen.has(x.itemId)||!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>100)throw Error('Invalid item quantity');seen.add(x.itemId);
    let p=one('SELECT * FROM catalogue WHERE company_id=? AND id=? AND public=1',c.id,x.itemId);if(!p)throw Error('Item unavailable');
    let amount=money(p.price_cents*x.quantity);subtotal=money(subtotal+amount);tax=money(tax+Math.round(amount*p.vat_bps/10000));lines.push({itemId:p.id,description:p.name,quantity:x.quantity,unitCents:p.price_cents,vatBps:p.vat_bps});
   }
   let id=randomUUID();db.exec('BEGIN');try{write('INSERT INTO quote_requests(company_id,id,customer_name,email,state,subtotal_cents,tax_cents,currency) VALUES(?,?,?,?,?,?,?,?)',c.id,id,name,email,'review_required',subtotal,tax,c.currency);
    for(let l of lines)write('INSERT INTO quote_request_lines VALUES(?,?,?,?,?,?,?)',c.id,id,l.itemId,l.description,l.quantity,l.unitCents,l.vatBps);db.exec('COMMIT');
   }catch(e){db.exec('ROLLBACK');throw e;}
   return {reference:id,state:'review_required',currency:c.currency,subtotalCents:subtotal,taxCents:tax,totalCents:subtotal+tax,lines};
  },
  quoteInbox(actor,company){requireRole(actor,company,managers);return query('SELECT id,customer_name,email,state,subtotal_cents,tax_cents,currency,created_at FROM quote_requests WHERE company_id=? ORDER BY created_at DESC,id',company);},
  close(){db.close();}
 };return api;
}
module.exports={createStore};
