/* Flagship customer PDF: real A4 pages, selectable text, predictable page breaks.
 * No Google call, external CDN, or full-document canvas required. */
(function(root){
'use strict';
const W=595.28,H=841.89,L=42,R=W-42,WIDTH=R-L,TOP=117,BOTTOM=780;
const navy='0.07 0.17 0.31', ink='0.13 0.19 0.25', muted='0.34 0.40 0.47', orange='0.95 0.46 0.12';
const win={'€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159};
function safe(v){return String(v??'').replace(/Ω/g,'ohm').replace(/→/g,' to ').replace(/×/g,'x').replace(/[^\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—™š›œžŸ]/g,' ').replace(/[\\()]/g,'\\$&').replace(/[^\x20-\x7e]/g,c=>'\\'+(win[c]||c.charCodeAt(0)).toString(8).padStart(3,'0'));}
function make(d,assets){
 let pages=[],p=[],y=TOP,section='',cont=false,links=new Map();
 const ctx=typeof document!=='undefined'?document.createElement('canvas').getContext('2d'):null;
 function width(s,size,bold){if(ctx){ctx.font=(bold?'bold ':'')+size+'px Arial';return ctx.measureText(s).width;}return Array.from(s).reduce((a,c)=>a+(/[ilI.,' ]/.test(c)?0.28:/[MW@]/.test(c)?0.9:0.56)*size,0);}
 function wrap(v,max,size,bold){let out=[];String(v??'').replace(/\r/g,'').split('\n').forEach(line=>{let s='';line.trim().split(/\s+/).forEach(w=>{if(!w)return;while(width(w,size,bold)>max){if(s){out.push(s);s='';}let i=1;while(i<w.length&&width(w.slice(0,i+1),size,bold)<=max)i++;out.push(w.slice(0,i));w=w.slice(i);}if(s&&width(s+' '+w,size,bold)>max){out.push(s);s='';}s+=(s?' ':'')+w;});out.push(s);});return out;}
 function txt(s,x,t,size=10,bold=false,color=ink){p.push('BT /'+(bold?'F2':'F1')+' '+size+' Tf '+color+' rg '+x.toFixed(2)+' '+(H-t).toFixed(2)+' Td ('+safe(s)+') Tj ET');}
 function rect(x,t,w,h,c){p.push(c+' rg '+x+' '+(H-t-h)+' '+w+' '+h+' re f');}
 function rule(x,t,w,c='0.84 0.87 0.90'){p.push(c+' RG 0.6 w '+x+' '+(H-t)+' m '+(x+w)+' '+(H-t)+' l S');}
 function img(name,x,t,w,h){if(assets[name])p.push('q '+w+' 0 0 '+h+' '+x+' '+(H-t-h)+' cm /'+name+' Do Q');}
 function heading(text){let ls=wrap(text,WIDTH,17,true);ls.forEach(l=>{txt(l,L,y+14,17,true,navy);y+=21;});rect(L,y+1,25,2.3,orange);y+=14;}
 function newPage(){if(p.length)pages.push(p);p=[];y=TOP;if(assets.Header){let h=W*344/1654;img('Header',0,0,W,h);y=Math.max(TOP,h+13);}else{rect(0,0,W,75,navy);txt('Flagship Solar',L,42,23,true,'1 1 1');rect(0,75,W,3,orange);}
  if(section&&cont)heading(section+' '+(d.en?'(continued)':'(vervolg)'));}
 function ensure(h){if(y+h>BOTTOM){cont=true;newPage();}}
 function begin(s,minimum=40){section='';cont=false;let h=wrap(s,WIDTH,17,true).length*21+14;ensure(h+minimum);section=s;heading(s);}
 function paragraph(v,{size=10.5,bold=false,color=ink,indent=0,gap=7}={}){if(!String(v??'').trim())return;let lines=wrap(v,WIDTH-indent,size,bold),lh=size*1.36;
  if(lines.length*lh+gap<=BOTTOM-155)ensure(lines.length*lh+gap);
  lines.forEach(l=>{ensure(lh+3);txt(l,L+indent,y+size,size,bold,color);y+=lh;});y+=gap;}
 function narratives(v){String(v??'').split(/\n/).filter(s=>s.trim()).forEach(s=>paragraph(s));}
 function cards(vals){if(!vals.length)return;let n=vals.length,w=(WIDTH-9*(n-1))/n,hs=vals.map(a=>wrap(a[1],w-14,9.5,false).length*12+wrap(a[0],w-14,13,true).length*13+30),h=Math.max(...hs);ensure(h+10);vals.forEach((a,i)=>{let x=L+i*(w+9);rect(x,y,w,h,'0.95 0.97 0.99');rect(x,y,w,2.5,orange);let ls=wrap(a[0],w-14,13,true);ls.forEach((v,j)=>txt(v,x+7,y+20+j*13,13,true,navy));wrap(a[1],w-14,9.5,false).forEach((v,j)=>txt(v,x+7,y+20+ls.length*13+j*12,9.5,false,muted));});y+=h+13;}
 function row(label,value){let a=wrap(label,160,10.5,false),b=wrap(value,WIDTH-174,10.5,true),h=Math.max(a.length,b.length)*14+10;if(h>BOTTOM-200){paragraph(label,{bold:true});paragraph(value);return;}ensure(h);a.forEach((v,i)=>txt(v,L,y+12+i*14,10.5,false,muted));b.forEach((v,i)=>txt(v,L+174,y+12+i*14,10.5,true));y+=h;rule(L,y-2,WIDTH);}
 function item(it){let dw=d.showPrices?WIDTH-138:WIDTH-50,ls=wrap(it.desc,dw,10.5,true),spec=String(it.spec||'').trim()?wrap(it.spec,dw,9.5,false):[],h=ls.length*14+spec.length*12+12;
  if(h>BOTTOM-200){paragraph(it.desc,{bold:true});paragraph(it.spec);paragraph((d.en?'Quantity: ':'Hoeveelheid: ')+it.qty+(d.showPrices?'  |  '+it.amount:''));return;}
  ensure(h);ls.forEach((v,i)=>txt(v,L,y+11+i*14,10.5,true));spec.forEach((v,i)=>txt(v,L,y+11+ls.length*14+i*12,9.5,false,muted));let q=String(it.qty);txt(q,L+dw+12,y+11,10,false);if(d.showPrices){let a=String(it.amount);txt(a,R-width(a,10,true),y+11,10,true,navy);}y+=h;rule(L,y-3,WIDTH);}
 // Keep the company's original cover artwork, with customer information on the dark panel area.
 if(assets.Cover)img('Cover',0,0,W,H);else rect(0,0,W,H,navy);
 const title=wrap(d.title||'Value Proposal',WIDTH-12,24,true),cl=wrap(d.client,WIDTH-14,14,true),sub=wrap(d.sub,WIDTH-20,10,false),ref=wrap(d.ref,WIDTH-20,10,false);
 let ch=title.length*28+cl.length*18+sub.length*13+ref.length*13+36,cy=Math.max(450,696-ch);
 // Extra-long names/addresses get their own first content-page detail block rather than cover overflow.
 let short=ch<=236;
 rect(L-7,cy,WIDTH+14,short?ch:140,navy);
 let ct=cy+28;
 (short?title:wrap(d.en?'Value Proposal':'Waardevoorstel',WIDTH-12,24,true)).forEach(v=>{txt(v,(W-width(v,24,true))/2,ct,24,true,'1 1 1');ct+=28;});
 if(short){[cl,sub,ref].forEach((arr,i)=>{let sz=i===0?14:10;arr.forEach(v=>{txt(v,(W-width(v,sz,i===0))/2,ct,sz,i===0,'1 1 1');ct+=i===0?18:13;});});}
 else txt(d.en?'Customer details on the following page':'Kliëntbesonderhede op die volgende bladsy',L+7,ct+8,11,false,'1 1 1');
 if(!d.quoteOnly)pages.push(p);p=[];newPage();if(d.quoteOnly){begin(d.title||'Quotation',45);paragraph(d.client);paragraph(d.sub);paragraph(d.ref);}
 if(!short&&!d.quoteOnly){begin(d.en?'Proposal details':'Voorstelbesonderhede');[d.title,d.client,d.sub,d.ref].forEach(v=>paragraph(v));}
 if(!d.quoteOnly){begin(d.labels.now,85);cards(d.nowCards);narratives(d.now);y+=8;
 begin(d.labels.prop,85);cards(d.propCards);d.spec.forEach(a=>row(a[0],a[1]));y+=10;narratives(d.story);narratives(d.prop);y+=8;}
 begin(d.labels.lines,28);d.items.forEach(item);
 if(d.showPrices){ensure(86);y+=8;d.totals.forEach((a,i)=>{if(i===d.totals.length-1){rect(L,y-2,WIDTH,25,navy);txt(a[0],L+10,y+14,12,true,'1 1 1');txt(a[1],R-10-width(a[1],12,true),y+14,12,true,'1 1 1');y+=29;}else{txt(a[0],L,y+11,10.5,false);txt(a[1],R-width(a[1],10.5,true),y+11,10.5,true);y+=17;}});}
 if(!d.quoteOnly){y+=12;begin(d.labels.ie,45);
 [[d.labels.incl,d.incl],[d.labels.excl,d.excl]].forEach(a=>{if(!String(a[1]||'').trim())return;ensure(48);paragraph(a[0],{bold:true,color:navy,gap:5});narratives(a[1]);});y+=8;
 begin(d.labels.scope,48);narratives(d.scope);y+=8;
 begin(d.labels.steps,48);narratives(d.steps);y+=8;}
 begin(d.labels.terms,48);narratives(d.terms);y+=8;
 begin(d.labels.accept,170);paragraph(d.acceptBody);d.sign.forEach(a=>row(a[0],a[1]));
 let accept=String(d.acceptUrl||'');if(/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec\?action=quoteReview&company=(fs|hi)&token=[a-f0-9]{64}$/.test(accept)){
   ensure(64);rect(L,y,WIDTH,36,'0.09 0.37 0.23');txt(d.en?'Review and accept quotation online':'Hersien en aanvaar kwotasie aanlyn',L+12,y+23,14,true,'1 1 1');
   links.set(p,(links.get(p)||[]).concat([{rect:[L,H-y-36,R,H-y],uri:accept}]));y+=48;paragraph(d.en?'Click the button to review this exact quote and confirm acceptance.':'Klik om hierdie presiese kwotasie te hersien en te aanvaar.',{size:9});
   ensure(64);let company=accept.includes('company=hi')?'Hi%20Service':'Flagship%20Solar',install=accept.replace(/action=quoteReview&company=(fs|hi)/,'action=customerRequest&kind=installation&company='+company);
   rect(L,y,WIDTH,34,navy);txt(d.en?'Schedule installation date':'Versoek installasiedatum',L+12,y+22,13,true,'1 1 1');
   links.set(p,(links.get(p)||[]).concat([{rect:[L,H-y-34,R,H-y],uri:install}]));y+=44;paragraph(d.en?'After acceptance: request your preferred date. Office confirmation required.':'Na aanvaarding: versoek jou voorkeurdatum. Kantoorbevestiging word vereis.',{size:9});
 }
 ensure(52);rect(L,y,WIDTH,32,navy);txt(d.en?'Explore our services | Request a quote | Book a service':'Ons dienste | Versoek kwotasie | Bespreek diens',L+12,y+21,11,true,'1 1 1');links.set(p,(links.get(p)||[]).concat([{rect:[L,H-y-32,R,H-y],uri:'https://vanrooyenm244-alt.github.io/Flagship-Solar/services.html'}]));y+=44;
 ensure(97);y+=8;d.signFields.forEach(s=>{txt(s,L,y+12,10,true);rule(L+110,y+14,WIDTH-110,muted);y+=28;});
 if(p.length)pages.push(p);
 for(let i=1;i<pages.length;i++){p=pages[i];rule(L,799,WIDTH);txt('Flagship Solar  |  071 527 3924  |  www.flagshipsolar.co.za',L,815,8.8,false,muted);let s=(d.en?'Page ':'Bladsy ')+(i+1)+' / '+pages.length;txt(s,R-width(s,8.8,false),815,8.8,false,muted);}
 let o=['<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'],images=[];
 for(const [name,a] of Object.entries(assets)){if(!a)continue;let hex=Array.from(a.bytes,b=>b.toString(16).padStart(2,'0')).join('')+'>';images.push('/'+name+' '+(o.length+1)+' 0 R');o.push('<< /Type /XObject /Subtype /Image /Width '+a.w+' /Height '+a.h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length '+hex.length+' >>\nstream\n'+hex+'\nendstream');}
 let kids=[];pages.forEach(lines=>{let i=o.length+1,stream=lines.join('\n')+'\n',link=links.get(lines)||[];kids.push(i+' 0 R');o.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << '+images.join(' ')+' >> >> /Contents '+(i+1)+' 0 R '+(link.length?'/Annots ['+link.map((l,j)=>(i+2+j)+' 0 R').join(' ')+']':'')+' >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream');link.forEach(l=>o.push('<< /Type /Annot /Subtype /Link /Rect ['+l.rect.join(' ')+'] /Border [0 0 0] /A << /S /URI /URI ('+safe(l.uri)+') >> >>'));});
 o[1]='<< /Type /Pages /Count '+pages.length+' /Kids ['+kids.join(' ')+'] >>';
 let pdf='%PDF-1.4\n',offsets=[0];o.forEach((v,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+v+'\nendobj\n';});let x=pdf.length;pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n';offsets.slice(1).forEach(n=>pdf+=String(n).padStart(10,'0')+' 00000 n \n');pdf+='trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+x+'\n%%EOF\n';return new TextEncoder().encode(pdf);
}
async function build(d){let a={};await Promise.all([['Cover','cover.jpg',1240,1752],['Header','band-top.jpg',1654,344]].map(async ([n,f,w,h])=>{try{let r=await fetch('assets/'+f);if(r.ok)a[n]={bytes:new Uint8Array(await r.arrayBuffer()),w,h};}catch(e){/* branded vector fallback */}}));let bytes=make(d,a),blob=new Blob([bytes],{type:'application/pdf'}),pages=Number(new TextDecoder().decode(bytes.slice(0,400)).match(/\/Type \/Pages \/Count (\d+)/)?.[1]||0);return {pages,output(type){if(type!=='blob')throw Error('Unsupported output');return blob;},save(name){let u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}};}
const api={make,build};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.FlagshipProposalPdf=api;
})(typeof window!=='undefined'?window:globalThis);
