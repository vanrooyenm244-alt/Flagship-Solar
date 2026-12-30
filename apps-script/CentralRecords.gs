/* Private central operational data. Business rows are never modified by storage diagnostics.
 * The index points to immutable, bounded JSON chunks; a failed write cannot replace a valid revision. */
var CR_BOOK_PROP_='FLAGSHIP_CENTRAL_RECORDS_BOOK_V1';
var CR_KINDS_={inspection:'inspections.view',proposal:'proposals.view',quote:'quotes.view',jobcard:'job_cards.edit'};
function crUser_(body,kind){
 var u=auth_(body);if(!CR_KINDS_[kind]||!permissionAllowed_(u,'Flagship Solar',CR_KINDS_[kind]))throw Error('Central record permission required.');
 return u;
}
function crBook_(create){
 var p=PropertiesService.getScriptProperties(),id=p.getProperty(CR_BOOK_PROP_);
 if(!id&&create){var book=SpreadsheetApp.create('Flagship Solar - Central Inspections & Drafts');id=book.getId();p.setProperty(CR_BOOK_PROP_,id);}
 return id?SpreadsheetApp.openById(id):null;
}
function crSheet_(book,name,headers){
 var sh=book.getSheetByName(name)||book.insertSheet(name);
 if(!sh.getLastRow())sh.getRange(1,1,1,headers.length).setValues([headers]);
 var actual=sh.getRange(1,1,1,headers.length).getValues()[0];
 if(headers.some(function(x,i){return x!==actual[i];}))throw Error('Central records schema mismatch: '+name);
 return sh;
}
function crIndex_(b){return crSheet_(b,'Records',['Kind','ID','Owner','Title','Updated','Revision','Chunk start','Chunk count','Write ID']);}
function crChunks_(b){return crSheet_(b,'Payloads',['Revision','Part','JSON segment']);}
function crInit_(b){crIndex_(b);crChunks_(b);}
function crFind_(sh,kind,id){
 var n=sh.getLastRow();if(n<2)return null;
 var rows=sh.getRange(2,1,n-1,9).getValues();
 for(var i=0;i<rows.length;i++)if(rows[i][0]===kind&&String(rows[i][1])===id)return {row:i+2,values:rows[i]};return null;
}
function crKey_(id){id=String(id||'');if(!/^[A-Za-z0-9:_-]{1,180}$/.test(id))throw Error('Invalid record identity.');return id;}
function crSame_(x,y){return String(x||'').toLowerCase()===String(y||'').toLowerCase();}
function crCan_(u,r){return u.role==='Admin'||crSame_(r[2],u.username);}
function crSafe_(v){v=String(v||'');return /^[=+\-@]/.test(v)?"'"+v:v;}
function crSplit_(s){var out=[];for(var i=0;i<s.length;){var end=Math.min(i+38000,s.length);if(end<s.length&&/[\uD800-\uDBFF]/.test(s.charAt(end-1)))end--;out.push(s.slice(i,end));i=end;}return out;}
function crAppend_(b,record){
 var text=JSON.stringify(record);if(text.length>8000000)throw Error('Record exceeds 8 MB. Keep the local copy and reduce photo sizes before retrying.');
 var rev=Utilities.getUuid(),sh=crChunks_(b),segments=crSplit_(text),at=sh.getLastRow()+1,end=at+segments.length-1;
 if(sh.getMaxRows()<end)sh.insertRowsAfter(sh.getMaxRows(),end-sh.getMaxRows());
 sh.getRange(at,1,segments.length,3).setValues(segments.map(function(s,i){return [rev,i,'J'+s];}));
 return {rev:rev,start:at,count:segments.length};
}
function crRead_(b,ref){
 var start=Number(ref.start),count=Number(ref.count),rev=String(ref.rev);
 if(!Number.isInteger(start)||start<2||!Number.isInteger(count)||count<1||count>220)throw Error('Invalid central payload pointer.');
 var sh=crChunks_(b),rows=sh.getRange(start,1,count,3).getValues();
 if(rows.some(function(r,i){return String(r[0])!==rev||Number(r[1])!==i||String(r[2]).charAt(0)!=='J';}))throw Error('Central record is incomplete; local data retained.');
 return JSON.parse(rows.map(function(r){return String(r[2]).slice(1);}).join(''));
}
function crDraftSave_(body){
 var kind=String(body.kind||''),u=crUser_(body,kind);if(kind==='jobcard')throw Error('Use Job Card submit.');
 var d=body.record||{},id=crKey_(d.id),writeId=crKey_(body.writeId),base=String(body.baseRev||'');
 if(!d.data||typeof d.data!=='object'||Array.isArray(d.data)||String(d.title||'').length>300)throw Error('Record details invalid.');
 var lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
 var b=crBook_(false);if(!b)throw Error('Central records not initialised. Ask an administrator to run Storage check.');
 var sh=crIndex_(b),old=crFind_(sh,kind,id),r=old&&old.values;
 if(r&&!crCan_(u,r))throw Error('This record belongs to another user.');
 if(r&&r[8]===writeId)return {ok:true,id:id,revision:r[5],owner:r[2],updated:r[4]};
 if((r?String(r[5]):'')!==base)throw Error('Central version changed. The local work was retained; open the latest central record before saving again.');
 var ref=crAppend_(b,{id:id,title:String(d.title||'Untitled'),data:d.data}),updated=new Date(),owner=r?r[2]:u.username;
 var row=[kind,id,owner,crSafe_(d.title||'Untitled'),updated,ref.rev,ref.start,ref.count,writeId];
 if(old)sh.getRange(old.row,1,1,9).setValues([row]);else sh.appendRow(row);
 return {ok:true,id:id,revision:ref.rev,owner:owner,updated:updated};}finally{lock.releaseLock();}
}
function crDraftList_(body){
 var kind=String(body.kind||''),u=crUser_(body,kind);if(kind==='jobcard')throw Error('Use Job Cards list.');
 var b=crBook_(false);if(!b)return {ok:true,ready:false,records:[]};
 var sh=crIndex_(b),n=sh.getLastRow(),rows=n>1?sh.getRange(2,1,n-1,9).getValues():[];
 return {ok:true,ready:true,records:rows.filter(function(r){return r[0]===kind&&crCan_(u,r);}).map(function(r){return {id:r[1],owner:r[2],title:r[3],updated:r[4],revision:r[5]};}).reverse()};
}
function crDraftRead_(body){
 var kind=String(body.kind||''),u=crUser_(body,kind);if(kind==='jobcard')throw Error('Use Job Cards read.');
 var b=crBook_(false);if(!b)throw Error('Central records not initialised.');
 var entry=crFind_(crIndex_(b),kind,crKey_(body.id)),r=entry&&entry.values;
 if(!r||!crCan_(u,r))throw Error('Record unavailable.');
 var d=crRead_(b,{rev:r[5],start:r[6],count:r[7]});return {ok:true,record:d,revision:r[5],owner:r[2],updated:r[4]};
}
function crJobHasPhoto_(j){
 var found=false;function walk(v){if(found||!v||typeof v!=='object')return;Object.keys(v).forEach(function(k){var x=v[k];if((k==='img'||k==='signature')&&typeof x==='string'&&/^data:image\//.test(x))found=true;else walk(x);});}walk(j);return found;
}
function crJobSummary_(j){
 function strip(v){if(!v||typeof v!=='object')return v;if(Array.isArray(v))return v.map(strip);var o={};Object.keys(v).forEach(function(k){if(k!=='img'&&k!=='signature'&&k!=='localImg')o[k]=strip(v[k]);});return o;}
 var d=strip(j);d.centralPhotoPayload=true;return d;
}
function crJobEncode_(j){
 var json=JSON.stringify(j);
 if(json.length<=42000&&!crJobHasPhoto_(j))return json;
 var b=crBook_(false);if(!b)throw Error('Central photos not initialised. Ask an administrator to run Storage check. Photos remain saved locally.');
 var ref=crAppend_(b,j),summary=crJobSummary_(j);
 if(JSON.stringify(summary).length>37000)summary={id:j.id,number:j.number,customer:j.customer,site:j.site,date:j.date,technicians:j.technicians,types:j.types,sections:{},status:j.status,company:j.company,updated:j.updated,centralPhotoPayload:true};
 return JSON.stringify({centralPayload:ref,summary:summary});
}
function crJobDecode_(value,full){
 var d;try{d=JSON.parse(String(value||'{}'));}catch(ignore){return {};}
 if(!d.centralPayload)return d;
 if(!full)return d.summary||{};
 var b=crBook_(false);if(!b)throw Error('Central photo storage unavailable.');
 return crRead_(b,d.centralPayload);
}
/* Admin-only: provision new private books, check actual write/read permission in each
 * dedicated destination without writing into business tables. Repeat replaces one test cell. */
function crHealth_(body){
 var u=auth_(body,['Admin']);if(u.role!=='Admin')throw Error('Administrator required.');
 var lock=LockService.getScriptLock();lock.waitLock(30000);try{
 var results=[],checks=[
 ['Flagship stock',function(){return flagshipStockSpreadsheet_();},['Stock','Stock_Counts']],
 ['Hi Service stock',function(){return hiTargetSpreadsheet_(HI_STOCK_SHEET);},[HI_STOCK_SHEET,HI_COUNT_SHEET,HI_MOVE_SHEET]],
 ['Flagship timesheets',function(){return timesheetSpreadsheet_('Flagship Solar');},['Timesheets','Timesheet Approvals','Timesheet Audit']],
 ['Hi Service timesheets',function(){return timesheetSpreadsheet_('Hi Service');},['Timesheets','Timesheet Approvals','Timesheet Audit']],
 ['Prices',function(){return configuredSheetBook_('Prices');},['Prices','PriceUpdates']],
 ['Users & Permissions',function(){return configuredSheetBook_('Users');},['Users','Workers','UserPermissions']],
 ['Purchase orders',function(){return configuredSheetBook_('PurchaseOrders');},['PurchaseOrders']],
 ['Job Cards',function(){return configuredSheetBook_('JobCards');},['JobCards']],
 ['Proposals',function(){return configuredSheetBook_('Proposals');},['Proposals']],
 ['Audit',function(){return configuredSheetBook_('Log');},['Log']],
 ['Calendar & TimeTree',function(){return flagshipCalendarSpreadsheet_();},['Calendar','ScheduledJobs','TimeTreeEvents','TimeTreeGoogleSync']],
 ['Job completion',function(){return SpreadsheetApp.openById(JOB_COMPLETION_SPREADSHEET_ID_);},['Job Completion Log']],
 ['Flagship central drafts & photos',function(){var b=crBook_(true);crInit_(b);var fixture={data:'APP HEALTH ONLY '+new Array(100001).join('x')+'☀️'};var ref=crAppend_(b,fixture);if(crRead_(b,ref).data!==fixture.data)throw Error('Large payload readback mismatch');var chunks=crChunks_(b);if(chunks.getLastRow()===ref.start+ref.count-1)chunks.deleteRows(ref.start,ref.count);return b;},['Records','Payloads']],
 ['Hi Service quotes',function(){var b=hiQuoteBook_(u,true);hiQuoteInit_(b);return b;},['Price List','Quote Drafts']]
 ];
 if(body.checkIndex!==undefined){var i=Number(body.checkIndex);if(!Number.isInteger(i)||i<0||i>=checks.length)throw Error('Invalid diagnostic check');checks=[checks[i]];}
 checks.forEach(function(c){try{var b=c[1]();c[2].forEach(function(n){if(!b.getSheetByName(n))throw Error('Missing tab '+n);});
 var sh=b.getSheetByName('_App Health')||b.insertSheet('_App Health'),nonce=Utilities.getUuid();
 // The reserved diagnostic tab holds only a single non-business test row.
 var last=sh.getRange(1,1,1,3);last.setValues([['APP_STORAGE_CHECK',nonce,new Date()]]);SpreadsheetApp.flush();
 if(String(sh.getRange(1,2).getValue())!==nonce)throw Error('Write readback mismatch');
 if(typeof sh.hideSheet==='function')sh.hideSheet();
 results.push({name:c[0],ok:true,workbook:b.getName()});
 }catch(e){results.push({name:c[0],ok:false,error:String(e.message||e)});}});
 return {ok:true,results:results};}finally{lock.releaseLock();}
}
