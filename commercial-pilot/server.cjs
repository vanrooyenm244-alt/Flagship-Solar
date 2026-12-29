'use strict';
// Development-only, loopback-only. No production URLs or credentials.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {createStore}=require('./store.cjs');
function createDemo(){
 const store=createStore(),demoLinks={};
 for(const [id,slug,name,colour,user] of [['a','alpha','Alpha Electrical','#2365ac','alpha-owner'],['b','beta','Beta Plumbing','#17815e','beta-owner']]){
  store.provision({id,slug,name,colour,ownerId:user});
  const actor={userId:user};
  store.addCatalogueItem(actor,id,{name:'Standard service visit',priceCents:id==='a'?85000:95000,vatBps:1500,isPublic:true});
  store.addCatalogueItem(actor,id,{name:'Maintenance inspection',priceCents:75000,vatBps:1500,isPublic:true});
  const customer=store.addCustomer(actor,id,id==='a'?'Demo Solar Client':'Demo Plumbing Client');
  const asset=store.addAsset(actor,id,{customerId:customer,name:id==='a'?'Solar inverter':'Heat pump',serial:'DEMO-'+id,installedOn:'2025-01-31'});
  store.setServicePlan(actor,id,asset,id==='a'?12:6);
  store.recordWork(actor,id,{customerId:customer,assetId:asset,kind:'installation',completedOn:'2025-01-31',summary:'Example installation completed.'});
  store.recordWork(actor,id,{customerId:customer,assetId:asset,kind:'inspection',completedOn:'2025-03-01',summary:'Example follow-up inspection completed.'});
  demoLinks[slug]='/customer#'+store.issueCustomerAccess(actor,id,customer,24);
 }
 const html=fs.readFileSync(path.join(__dirname,'quote.html')),customerHtml=fs.readFileSync(path.join(__dirname,'customer.html'));
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
  try{
   const url=new URL(req.url,'http://localhost');
   if(req.method==='GET'&&/^\/quote\/[a-z0-9-]+$/.test(url.pathname)){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"});return res.end(html);}
   if(req.method==='GET'&&url.pathname==='/customer'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});return res.end(customerHtml);}
   if(req.method==='GET'&&url.pathname==='/api/customer/dashboard'){
    try{return json(200,store.customerPortal(String(req.headers.authorization||'').replace(/^Bearer /,'')));}catch{return json(403,{error:'Access denied'});}
   }
   const match=url.pathname.match(/^\/api\/public\/([a-z0-9-]+)\/(catalogue|request)$/);
   if(!match)return json(404,{error:'Not found'});
   const [,slug,action]=match;
   if(req.method==='GET'&&action==='catalogue')return json(200,store.publicCatalogue(slug));
   if(req.method==='POST'&&action==='request'){
    if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(415,{error:'JSON required'});
    let length=0,chunks=[];for await(const chunk of req){length+=chunk.length;if(length>16000)return json(413,{error:'Request too large'});chunks.push(chunk);}
    let body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return json(201,store.requestQuote(slug,body));
   }
   return json(405,{error:'Method not allowed'});
  }catch(e){return json(400,{error:'The request could not be processed. Check the company, item selection and contact details.'});}
 });
 server.on('close',()=>store.close());return {server,store,demoLinks};
}
if(require.main===module){const {server,demoLinks}=createDemo();server.listen(8791,'127.0.0.1',()=>{console.log('Isolated demo: http://127.0.0.1:8791/quote/alpha and /quote/beta. All records are synthetic and reset on stop.');for(const [name,link] of Object.entries(demoLinks))console.log(name+' dashboard: http://127.0.0.1:8791'+link);});}
module.exports={createDemo};
