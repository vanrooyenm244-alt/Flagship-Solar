'use strict';
// Staging domain service only. actor must come from validated server authentication,
// never from a body, query parameter, localStorage, or a browser-supplied role.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const money=x=>{if(!Number.isSafeInteger(x)||x<0||x>100000000000)throw Error('Invalid cents');return x;};
const text=(value,max=160)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid text');return value.trim();};
const date=value=>{if(value==null||value==='')return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw Error('Invalid date');return value;};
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
  serviceDue(actor,company,through){requireRole(actor,company,staff);if(!date(through))throw Error('Date required');
   return query('SELECT a.id,a.name,a.serial,a.next_service,c.name AS customer FROM assets a JOIN customers c ON c.company_id=a.company_id AND c.id=a.customer_id WHERE a.company_id=? AND a.next_service<=? ORDER BY a.next_service,a.id',company,through);},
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
