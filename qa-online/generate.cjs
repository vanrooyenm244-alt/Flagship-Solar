'use strict';
const fs=require('node:fs'),path=require('node:path');
const target=process.argv[2];if(!target)throw Error('Supply isolated output directory');
const src=path.resolve(__dirname,'../apps-script');const scriptId='1uUa9s28eQvJJ97Q-RP0CLrLZaoAtz1fzE3h5GiZhCv2N9R_atzke6QyB';
const files=fs.readdirSync(src).filter(n=>n.endsWith('.gs')).sort();
if(!files.includes('Code.gs')||!files.includes('AttendanceRoutes.gs'))throw Error('Missing audited code');
fs.mkdirSync(target,{recursive:true});
for(const f of files){
 let s=fs.readFileSync(path.join(src,f),'utf8');
 s=s.replace(/\bSpreadsheetApp\./g,'qaSheets_.').replace(/\b(?:UrlFetchApp|CalendarApp|DriveApp|DocumentApp|MailApp|GmailApp)\./g,'qaDisabled_.').replace(/\bScriptApp\./g,'qaScript_.');
 if(f==='AttendanceRoutes.gs'){if(s.split('function doGet(e)').length!==2||s.split('function doPost(e)').length!==2)throw Error('Router signature changed');s=s.replace('function doGet(e)','function qaOriginalGet_(e)').replace('function doPost(e)','function qaOriginalPost_(e)');}
 fs.writeFileSync(path.join(target,f),s);
}
let runner=fs.readFileSync(path.join(__dirname,'Runner.gs'),'utf8').replace('__QA_SCRIPT_ID__',scriptId);
fs.writeFileSync(path.join(target,'QAOnly.gs'),runner);
fs.writeFileSync(path.join(target,'appsscript.json'),JSON.stringify({timeZone:'Africa/Johannesburg',exceptionLogging:'STACKDRIVER',runtimeVersion:'V8',oauthScopes:['https://www.googleapis.com/auth/spreadsheets'],webapp:{executeAs:'USER_DEPLOYING',access:'MYSELF'}},null,2));
fs.writeFileSync(path.join(target,'.clasp.json'),JSON.stringify({scriptId,rootDir:'.'}));
console.log('Generated '+files.length+' transformed source files, private QA manifest; all external service interfaces unavailable.');
