const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
test('Timesheet screen entry refreshes clock status instead of relying on a mismatched click selector',()=>{const body=html.slice(html.indexOf('function showTime(){'),html.indexOf('var isWorker',html.indexOf('function showTime(){')));assert.match(body,/show\('screenTime'\);[\s\S]*fsClockRefresh_\(\)/);});
test('clock status ignores stale responses and only enables valid attendance action',async()=>{
 const start=html.indexOf('var fsClockBusy_='),code=html.slice(start,html.indexOf('function fsClockSubmit_',start)),elements={},pending=[];
 const c={ME:{username:'first'},CFG:{url:'fixture'},Promise,setTimeout,clearTimeout,document:{getElementById:id=>elements[id]||(elements[id]={})},apiGet:body=>new Promise(resolve=>pending.push(resolve))};
 vm.createContext(c);vm.runInContext(code,c);const a=c.fsClockRefresh_();c.ME={username:'second'};const b=c.fsClockRefresh_();
 pending[1]({worker:'Second',date:'2026-12-17',status:'NOT_STARTED'});await b;assert.match(elements.fsClockStatus.textContent,/Second · Not clocked in/);assert.equal(elements.fsClockIn.disabled,false);assert.equal(elements.fsClockOut.disabled,true);
 pending[0]({worker:'First',status:'CLOCKED_IN'});await a;assert.match(elements.fsClockStatus.textContent,/Second · Not clocked in/);assert.equal(elements.fsClockIn.disabled,false);assert.equal(elements.fsClockOut.disabled,true);
});
