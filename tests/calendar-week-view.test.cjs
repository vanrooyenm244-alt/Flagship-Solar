const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
function env(){
 let calls=[],c=vm.createContext({Date,CAL_DATE:new Date(2026,11,30,12),CAL_DAY:null,CAL_VIEW:'week',showCalendar:()=>{},TimeTreeCalendar:{layout:(items,d,mode,attr,key)=>{calls.push({items,mode,attr,key});return {html:'<p>Mock bookings</p>',errors:[]};}}});
 vm.runInContext(html.slice(html.indexOf('function calPad_'),html.indexOf('function calWindow_()')),c);
 vm.runInContext(html.match(/function calShiftMonth_\(delta\)\{[^\n]+/)[0],c);
 return {c,calls};
}
test('Monday to Sunday across month/year; existing day renderer and clickable dates',()=>{let {c,calls}=env(),items=[{id:'x'}];let view=c.calWeekLayout_(items,c.CAL_DATE);assert.equal(calls.length,7);assert.equal(calls[0].key,'2026-12-28');assert.equal(calls[6].key,'2027-01-03');assert.ok(calls.every(x=>x.mode==='day'&&x.attr==='data-cal-open'&&x.items===items));assert.match(view.html,/data-cal-day="2027-01-03"/);assert.match(html,/id="calWeek"/);assert.match(html,/id="calDay"/);});
test('week and day navigation preserve view and selected date',()=>{let {c}=env();c.calShiftMonth_(1);assert.equal(c.CAL_DAY,'2027-01-06');assert.equal(c.CAL_VIEW,'week');c.calShiftMonth_(-1);assert.equal(c.CAL_DAY,'2026-12-30');c.CAL_VIEW='day';c.calShiftMonth_(1);assert.equal(c.CAL_DAY,'2026-12-31');assert.equal(c.CAL_VIEW,'day');c.CAL_VIEW='month';c.calShiftMonth_(1);assert.equal(c.CAL_DAY,'2027-01-01');});
