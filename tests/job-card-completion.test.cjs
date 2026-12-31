const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
test('Job Cards expose full field-service work types',()=>{for(const x of ['Full Solar Installation / Commissioning','Solar Service / Fault Finding','Generator / Changeover Integration','Electrical Work','Heat Pump Installation / Repair','Gas Work','Plumbing Work','Fault Finding / Repair'])assert.ok(html.includes(x),x);});
test('Job Cards support repeatable site evidence',()=>{for(const x of ['jcEvidence_','data-jc-ev-add','data-jc-ev-note','data-jc-ev-photo','data-jc-ev-cap','data-jc-ev-remove'])assert.ok(html.includes(x),x);});
test('solar commissioning captures core evidence',()=>{for(const x of ['inverterSerial','batterySerials','strings','pvVoc','pvCurrent','gridFrequency','gridCode','earthBonding','acProtection','dcProtection','firmwarePhoto','changeoverBackup','monitoring'])assert.ok(html.includes(x),x);});
test('disciplines capture commissioning tests',()=>{for(const x of ['Earth fault loop impedance','Insulation resistance','Earth leakage / RCD result','Pressure test / operating pressure','Leak / soundness test','Water IN temperature','Water OUT temperature','Tempering / mixing valve'])assert.ok(html.includes(x),x);});
test('PDF waits for images and protects blocks',()=>{assert.ok(html.includes('if(img.complete)return Promise.resolve()'));assert.ok(html.includes("child.classList.contains('rphoto-group')"));assert.ok(html.includes('row.appendChild(cards[k].cloneNode(true))'));assert.ok(html.includes('Only rasterise units in print order'));});

test('Job Cards upload photos before central Job Card save',()=>{const main=fs.readFileSync('index.html','utf8');assert.match(main,/function jcUploadPhotos_/);assert.match(main,/uploadJobCardPhoto\(copy\.id,blob,blob\.type\)/);assert.match(main,/jcUploadPhotos_\(card\)\.then\(function\(remoteCard\)\{return window\.FlagshipSupabase\.saveJobCard\(remoteCard\)\.then\(function\(saved\)\{jcRememberPhotoStorage_\(card,remoteCard\);return saved;\}\);\}\)/);assert.match(main,/photo\.storage=up;photo\.img='storage:'/);});

test('Job Cards hydrate secure central photos for field and PDF views',()=>{const main=fs.readFileSync('index.html','utf8'),client=fs.readFileSync('supabase-client.js','utf8');assert.match(client,/signedJobCardPhotoUrl:/);assert.match(client,/object\/sign\/job-card-photos/);assert.match(main,/function jcHydratePhotos_/);assert.match(main,/signedJobCardPhotoUrl\(v\.storage\.path,3600\)/);assert.match(main,/jcHydratePhotos_\(card\)\.then\(jcImportMissing_\)/);});

test('Job Cards reconcile newer central cards without overwriting local drafts',()=>{const main=fs.readFileSync('index.html','utf8');assert.match(main,/remoteUpdated>localUpdated&&!localDraft/);assert.match(main,/if\(!local\)\{store\.put\(card\);return;\}/);});

test('Job Card submit requires complete Supabase acknowledgement including photos',()=>{const main=fs.readFileSync('index.html','utf8');assert.match(main,/No matching submitted Job Card acknowledgement/);assert.match(main,/Job Card photo\(s\) were not uploaded/);assert.match(main,/String\(remote\.status\|\|''\)\.toUpperCase\(\)!=='SUBMITTED'/);});

test('Job Card photo fields keep multiple images and offer camera or phone gallery',()=>{const main=fs.readFileSync('index.html','utf8');assert.match(main,/capture="environment" data-jc-photo=/);assert.match(main,/multiple data-jc-photo=/);assert.match(main,/Take photo/);assert.match(main,/Choose from phone/);assert.match(main,/sec\[p\[1\]\]=\{photos:existing\.concat\(photos\)\}/);assert.match(main,/data-jc-photo-remove/);assert.match(main,/data-jc-photo-cap/);});
test('Job Card reports include all photos, retain legacy photos, and label before/after installation',()=>{const main=fs.readFileSync('index.html','utf8');assert.match(main,/function jcPhotoItems_\(val\)/);assert.match(main,/Array\.isArray\(val\.photos\)/);assert.match(main,/function jcReportPhotos_\(arr\)\{var photos=\[\];arr\.forEach/);assert.match(main,/jcPhotoItems_\(x\)\.forEach/);assert.match(main,/'BEFORE INSTALLATION'/);assert.match(main,/'AFTER INSTALLATION'/);});

test('Job Cards expose approved Details Photos PDF workflow and gallery',()=>{const main=fs.readFileSync('index.html','utf8');assert.match(main,/data-jc-tab="details"/);assert.match(main,/data-jc-tab="photos"/);assert.match(main,/data-jc-tab="pdf"/);assert.match(main,/id="jcPhotoGallery"/);assert.match(main,/id="jcAddPhotosInput" type="file" accept="image\/\*" multiple/);assert.match(main,/function jcRenderGallery_/);assert.match(main,/className='jc-viewer'/);});

test('Job Card list uses field-ready photo preview cards',()=>{const main=fs.readFileSync('index.html','utf8');assert.match(main,/function jcFirstPhoto_/);assert.match(main,/class="jc-thumb"/);assert.match(main,/jc-cardrow/);assert.match(main,/data-jc-open/);});

test('Job Card photo sync remembers storage and does not re-upload unchanged photos',()=>{const main=fs.readFileSync('index.html','utf8');assert.match(main,/function jcRememberPhotoStorage_/);assert.match(main,/v\.storage&&v\.storage\.bucket==='job-card-photos'&&v\.storage\.path/);assert.match(main,/jcRememberPhotoStorage_\(card,remoteCard\)/);});

test('SSEG draft keeps each section heading together with a field; preserves zero and blank distinction',()=>{
 const vm=require('node:vm'),ctx={};vm.createContext(ctx);
 const a=html.indexOf('function ssegPdfBytes_('),b=html.indexOf("document.addEventListener('click',function(e){var b=e.target.closest",a);
 vm.runInContext(html.slice(html.indexOf('var JC_SSEG_FIELDS='),html.indexOf('function jcSsegForm_'))+'\n'+html.slice(a,b),ctx);
 const pdf=ctx.ssegPdfBytes_({number:'QA',site:'QA TEST',sections:{fullsolar:{inverter:'QA model',inverterKw:8,panelQty:12,strings:'2 x 6'},sseg:{earthResistance:0}}},ctx.JC_SSEG_FIELDS);
 for(let i=1;i<=5;i++)assert.ok(pdf.includes('SECTION '+i+' - '));
 const streams=[...pdf.matchAll(/\nstream\n([\s\S]*?)endstream/g)].map(x=>x[1]);
 for(const stream of streams){const lines=stream.split('\n').filter(l=>l.includes(' Tj ET')&&!l.includes('SSEG DRAFT | Page'));if(lines.length)assert.ok(!lines.at(-1).includes('SECTION '),'orphan heading');}
 assert.match(pdf,/Earth conductor resistance[\s\S]{0,100}\(0\) Tj ET/);
 assert.ok(pdf.includes('Not recorded'));assert.ok(pdf.includes('NOT SIGNED'));assert.ok(pdf.includes('QA model'));
});
