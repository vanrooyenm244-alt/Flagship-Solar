const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),active=html.match(/src="(timetree-calendar\.[a-f0-9]+\.js)"/)[1];
function load(){const c={Intl,Date,Set,Map,console};vm.createContext(c);vm.runInContext(fs.readFileSync(active,'utf8'),c);return c.TimeTreeCalendar;}
const valid={id:'valid',source:'google',customer:'QA valid',date:'2027-01-04',endDate:'2027-01-04',startAt:Date.parse('2027-01-04T09:00:00+02:00'),endAt:Date.parse('2027-01-04T10:00:00+02:00'),timeZone:'Africa/Johannesburg',recurrences:[]};
for(const [name,bad] of [
 ['missing timestamp',{id:'missing',source:'timetree',customer:'QA missing',date:'2027-01-04',recurrences:[]}],
 ['invalid timezone',{...valid,id:'zone',customer:'QA invalid zone',timeZone:'Not/A_Timezone'}],
 ['malformed recurring event',{...valid,id:'repeat',customer:'QA invalid recurring',startAt:'oops',recurrences:['RRULE:FREQ=DAILY']}],
 ['reversed interval',{...valid,id:'reverse',customer:'QA reverse',startAt:valid.endAt+1}]
]) test('one '+name+' cannot hide valid calendar events',()=>{const view=load(),r=view.entries([bad,valid],'2027-01-01','2027-01-31');assert.deepEqual(Array.from(r.events,e=>e.id),['valid']);assert.equal(r.errors.length,1);assert.match(r.errors[0],/QA/);});
test('calendar layout keeps valid bookings and an escaped, visible warning',()=>{const view=load(),bad={source:'timetree',id:'invalid',customer:'<img src=x onerror=alert(1)>',date:'2027-01-04'};const r=view.layout([bad,valid],new Date(2027,0,4),'day','data-qa-event','2027-01-04');assert.match(r.html,/QA valid/);assert.match(r.html,/booking.*review/i);assert.match(r.html,/&lt;img/);assert.doesNotMatch(r.html,/<img src=x/);});
