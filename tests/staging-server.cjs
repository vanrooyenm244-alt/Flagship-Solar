// Separate frontend origin for REAL staging. No simulated successful API replies.
// Private production configuration and non-runtime repository files are not served.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const STAGING_ENDPOINT='https://script.google.com/macros/s/AKfycbwMhq4WHNdmAZjeik7k0BMBoEykCfiKWb2EOfCTM3YvL8CG4iNKMyAJELa7keI58Nrb/exec';
const STAGING_SHEET='1HNpkEoRIWiovuVC6sYydTmXwBHHOh8aRYs6YVG8hfFs';
function stagingCode(){
 const dir=path.join(root,'apps-script');
 let code=fs.readdirSync(dir).filter(p=>p.endsWith('.gs')).sort().map(p=>fs.readFileSync(path.join(dir,p),'utf8')).join('\n');
 // Every workbook lookup is confined to the verified isolated workbook; unknown IDs fail closed.
 code=code.replace(/SpreadsheetApp\.openById\(/g,'rcStagingOpen_(');
 for(const signature of ['function doGet(e){','function doPost(e){']){
  if(code.split(signature).length!==2)throw Error('Backend entry point changed; review staging boundary.');
 }
 code=code.replace('function doGet(e){',"function doGet(e) {\n  rcStagingBoundary_(e&&e.parameter&&e.parameter.action,e&&e.parameter);");
 code=code.replace('function doPost(e){',"function doPost(e) {\n  var stagingBody=JSON.parse(e.postData.contents),stagingAction=stagingBody.action;\n  rcStagingBoundary_(stagingAction,stagingBody);");
 return code+`\n// Generated isolated backend, not production source.
function rcStagingBoundary_(action,body){
 const ss=SpreadsheetApp.getActiveSpreadsheet();
 if(!ss||ss.getId()!==${JSON.stringify(STAGING_SHEET)})throw Error('Staging Sheet identity mismatch.');
 var keys=Object.keys(PropertiesService.getScriptProperties().getProperties());
 if(keys.some(function(k){return /^(XERO_|SUPABASE_|TIMETREE_|TT_|WORK_GOOGLE_|GOOGLE_)/.test(k);}))throw Error('External service credentials must be absent in isolated staging.');
 if(body&&(body.code||body.company&&body.company!=='Flagship Solar'))throw Error('External or company route disabled in isolated staging.');
 if(['ping','me','login','users','workers','prices','stock','stockCount','stockAdd','stockUpload','stockDisplaySave','jobCards','jobCardSave','jobCardDelete','proposalPublish','proposalView','proposalAccept','timesheets','timesheetAll','entries','timesheetPending','timesheetReview','attendanceManage','attendanceRecords','attendanceHistory','flagshipClockStatus','flagshipClockAction','xeroStatus','addWorker'].indexOf(action)<0)throw Error('Action disabled in isolated staging.');
}
function rcStagingOpen_(id){
 rcStagingBoundary_('me');
 if([TIMESHEET_BOOK_IDS_['Flagship Solar'],FLAGSHIP_STOCK_SPREADSHEET_ID_,OPERATIONAL_BOOK_IDS_.JobCards,OPERATIONAL_BOOK_IDS_.Proposals,FLAGSHIP_CALENDAR_WORKBOOK_ID_,${JSON.stringify(STAGING_SHEET)}].indexOf(id)<0)throw Error('Workbook disabled in isolated staging.');
 return SpreadsheetApp.getActiveSpreadsheet();
}
`;
}
const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const shell=vm.runInNewContext(sw.slice(sw.indexOf('const SHELL = '),sw.indexOf('const REQUIRED = '))+'\nSHELL');
const allowed=new Set(shell.filter(p=>p!=='./').map(p=>new URL(p,'http://127.0.0.1/').pathname));
allowed.add('/sw.js');
const sources=new Map([['/__source/Code.gs','apps-script/Code.gs']]);
function createServer(){return http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1:8767');
 if(req.method!=='GET'){res.writeHead(405);return res.end();}
 res.setHeader('Cache-Control','no-store');
 // The initial API destination is pinned; Apps Script responses redirect to googleusercontent.
 res.setHeader('Content-Security-Policy',"connect-src 'self' "+STAGING_ENDPOINT+" https://script.googleusercontent.com; object-src 'none'; base-uri 'self'");
 if(['/backend-source.html','/staging-checks.html','/stock-source.html'].includes(url.pathname)){
  res.setHeader('Content-Type','text/html; charset=utf-8');
  const selected=url.pathname==='/staging-checks.html'?'tests/staging-checks.gs':'apps-script/Code.gs';
  const code=(selected==='apps-script/Code.gs'?stagingCode():fs.readFileSync(path.join(root,selected),'utf8')).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  return res.end('<!doctype html><title>Staging backend source</title><pre id="source">'+code+'</pre>');
 }
 if(url.pathname==='/supabase-config.js'){res.setHeader('Content-Type','application/javascript');return res.end('window.FLAGSHIP_SUPABASE_CONFIG = {}; // Production Supabase deliberately disconnected in staging.');}
 const source=sources.get(url.pathname),name=url.pathname==='/'?'/index.html':url.pathname;
 if(!source&&!allowed.has(name)){res.writeHead(404);return res.end('Not a staging runtime asset.');}
 const file=path.join(root,source||name.slice(1));
 res.setHeader('Content-Type',source?'text/plain; charset=utf-8':name.endsWith('.js')?'application/javascript':name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.webmanifest')?'application/manifest+json':name.endsWith('.css')?'text/css':name.endsWith('.json')?'application/json':name.endsWith('.png')?'image/png':'image/jpeg');
 if(source==='apps-script/Code.gs')return res.end(stagingCode());
 if(name==='/index.html')return res.end(fs.readFileSync(file,'utf8').replace("var CFG={url:''};","var CFG={url:"+JSON.stringify(STAGING_ENDPOINT)+"};"));
 fs.createReadStream(file).pipe(res);
});}
module.exports={createServer,stagingCode,STAGING_ENDPOINT,STAGING_SHEET};
if(require.main===module)createServer().listen(8767,'127.0.0.1',()=>console.log('Real-backend staging frontend: http://127.0.0.1:8767/ — configure ONLY the verified staging deployment URL.'));
