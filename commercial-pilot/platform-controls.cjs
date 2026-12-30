'use strict';
// Isolated implementation contract, NOT a production authentication or accounting connector.
// The caller MUST construct actor from a verified server authentication session.
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,randomBytes,createHash}=require('node:crypto');
const digest=v=>createHash('sha256').update(v).digest('hex');
const validText=(v,max=200)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('Invalid text');return v.trim();};
function createPlatformControls({filename=':memory:',platformOwners=[],now=Date.now}={}){
 const db=new DatabaseSync(filename);
 db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS companies(id TEXT PRIMARY KEY, name TEXT NOT NULL, support_allowed INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS members(company TEXT REFERENCES companies(id), user TEXT, role TEXT CHECK(role IN ('owner','manager','technician')), PRIMARY KEY(company,user));
 CREATE TABLE IF NOT EXISTS connections(company TEXT REFERENCES companies(id), id TEXT, provider TEXT CHECK(provider IN ('xero','internal')), environment TEXT CHECK(environment IN ('test','production')), organisation TEXT, verified INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(company,id));
 CREATE TABLE IF NOT EXISTS accounting_active(company TEXT PRIMARY KEY REFERENCES companies(id), connection TEXT NOT NULL, FOREIGN KEY(company,connection) REFERENCES connections(company,id));
 CREATE TABLE IF NOT EXISTS draft_routes(company TEXT, document TEXT, connection TEXT, PRIMARY KEY(company,document), FOREIGN KEY(company,connection) REFERENCES connections(company,id));
 CREATE TABLE IF NOT EXISTS support_sessions(token_hash TEXT PRIMARY KEY, operator TEXT, company TEXT, target TEXT, reason TEXT, expires INTEGER, revoked INTEGER NOT NULL DEFAULT 0, FOREIGN KEY(company,target) REFERENCES members(company,user));
 CREATE TABLE IF NOT EXISTS user_preferences(company TEXT, user TEXT, key TEXT, value TEXT, PRIMARY KEY(company,user,key), FOREIGN KEY(company,user) REFERENCES members(company,user));
 CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY, timestamp INTEGER, actor TEXT, company TEXT, action TEXT, target TEXT, detail TEXT);`);
 const one=(s,...p)=>db.prepare(s).get(...p),all=(s,...p)=>db.prepare(s).all(...p),run=(s,...p)=>db.prepare(s).run(...p);
 const actorId=a=>{if(!a||typeof a.userId!=='string'||a.supportSession)throw Error('Direct authentication required');return a.userId;};
 const owner=(a,c)=>{let id=actorId(a);if(one('SELECT role FROM members WHERE company=? AND user=?',c,id)?.role!=='owner')throw Error('Access denied');return id;};
 const member=(a,c)=>{let id=actorId(a);if(!one('SELECT role FROM members WHERE company=? AND user=?',c,id))throw Error('Access denied');return id;};
 const platform=a=>{let id=actorId(a);if(!platformOwners.includes(id))throw Error('Platform access denied');return id;};
 const log=(a,c,action,target,detail='')=>run('INSERT INTO audit VALUES(?,?,?,?,?,?,?)',randomUUID(),now(),a,c,action,target,detail);
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 const connection=(c,id)=>{let r=one('SELECT * FROM connections WHERE company=? AND id=?',c,id);if(!r)throw Error('Connection unavailable');return r;};
 function support(a,token){let id=platform(a);if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('Access denied');let s=one('SELECT s.*,m.role,c.support_allowed FROM support_sessions s JOIN members m ON m.company=s.company AND m.user=s.target JOIN companies c ON c.id=s.company WHERE s.token_hash=? AND s.operator=? AND s.revoked=0 AND s.expires>?',digest(token),id,now());if(!s||!s.support_allowed)throw Error('Support session unavailable');return s;}
 return {
  // Internal-only provisioning, not exposed as an HTTP endpoint.
  provision(a,{company,name,ownerId}){let id=platform(a);return transaction(()=>{run('INSERT INTO companies(id,name) VALUES(?,?)',validText(company),validText(name));run('INSERT INTO members VALUES(?,?,?)',company,validText(ownerId),'owner');log(id,company,'company.provision',ownerId);});},
  addMember(a,c,user,role){let id=owner(a,c);if(!['manager','technician'].includes(role))throw Error('Invalid role');return transaction(()=>{run('INSERT INTO members VALUES(?,?,?)',c,validText(user),role);log(id,c,'member.add',user,role);});},
  // A candidate connector is inert until a trusted adapter has verified its organisation.
  addConnection(a,c,{provider,environment,organisation}){let id=owner(a,c);if(!['xero','internal'].includes(provider)||!['test','production'].includes(environment))throw Error('Invalid provider');if(provider==='internal'&&environment==='production')throw Error('Internal ledger not production-ready');let ref=randomUUID();return transaction(()=>{run('INSERT INTO connections VALUES(?,?,?,?,?,0)',c,ref,provider,environment,validText(organisation));log(id,c,'accounting.candidate',ref,provider+' '+environment);return ref;});},
  // Stub trusted adapter boundary; production verification must be performed by OAuth/ledger service, never by user form.
  verifyTestConnection(a,c,ref){let id=platform(a),r=connection(c,ref);if(r.environment!=='test')throw Error('Production adapter required');return transaction(()=>{run('UPDATE connections SET verified=1 WHERE company=? AND id=?',c,ref);log(id,c,'accounting.test_verified',ref);});},
  activate(a,c,ref,{confirmOrganisation}={}){let id=owner(a,c),r=connection(c,ref);if(!r.verified||r.organisation!==confirmOrganisation)throw Error('Verify and confirm exact organisation first');return transaction(()=>{run('INSERT INTO accounting_active VALUES(?,?) ON CONFLICT(company) DO UPDATE SET connection=excluded.connection',c,ref);log(id,c,'accounting.activate',ref,r.provider+' '+r.environment);});},
  accountingSettings(a,c){owner(a,c);return {active:one('SELECT connection FROM accounting_active WHERE company=?',c)?.connection||null,connections:all('SELECT id,provider,environment,organisation,verified FROM connections WHERE company=?',c)};},
  // Pin documents to original provider/organisation; switching only affects future records.
  routeNewDraft(a,c,document){let id=member(a,c);document=validText(document);return transaction(()=>{let r=one('SELECT connection FROM draft_routes WHERE company=? AND document=?',c,document);if(r)return connection(c,r.connection);let active=one('SELECT connection FROM accounting_active WHERE company=?',c);if(!active)throw Error('No accounting provider selected');run('INSERT INTO draft_routes VALUES(?,?,?)',c,document,active.connection);log(id,c,'accounting.route_draft',document,active.connection);return connection(c,active.connection);});},
  allowSupport(a,c,allow,allowPreferenceEdits=false){let id=owner(a,c);if(typeof allow!=='boolean'||typeof allowPreferenceEdits!=='boolean'||!allow&&allowPreferenceEdits)throw Error('Invalid setting');return transaction(()=>{run('UPDATE companies SET support_allowed=? WHERE id=?',allow?(allowPreferenceEdits?2:1):0,c);run('UPDATE support_sessions SET revoked=1 WHERE company=?',c);log(id,c,'support.permission',c,allow?(allowPreferenceEdits?'view and preferences':'view only'):'disabled');});},
  beginSupport(a,c,target,reason,minutes=15){let id=platform(a);reason=validText(reason,500);if(!Number.isInteger(minutes)||minutes<1||minutes>30)throw Error('Invalid duration');if(!one('SELECT support_allowed FROM companies WHERE id=?',c)?.support_allowed||!one('SELECT role FROM members WHERE company=? AND user=?',c,target))throw Error('Support not permitted');let token=randomBytes(32).toString('hex');return transaction(()=>{run('INSERT INTO support_sessions VALUES(?,?,?,?,?,?,0)',digest(token),id,c,target,reason,now()+minutes*60000);log(id,c,'support.start',target,reason);return token;});},
  viewAs(a,token){let s=support(a,token);log(s.operator,s.company,'support.view',s.target);return {company:s.company,userId:s.target,role:s.role,readOnly:s.support_allowed!==2,expires:s.expires,operator:s.operator};},
  // Non-security-critical preferences only; never credentials, roles, permissions, accounting or real transactions.
  editPreference(a,token,key,value){let s=support(a,token);if(s.support_allowed!==2)throw Error('Read-only support session');let allowed={theme:['light','dark','system'],calendarView:['week','month','day','agenda']};if(!Object.hasOwn(allowed,key)||!allowed[key].includes(value))throw Error('Preference not permitted');return transaction(()=>{let old=one('SELECT value FROM user_preferences WHERE company=? AND user=? AND key=?',s.company,s.target,key)?.value||null;run('INSERT INTO user_preferences VALUES(?,?,?,?) ON CONFLICT(company,user,key) DO UPDATE SET value=excluded.value',s.company,s.target,key,value);log(s.operator,s.company,'support.preference',s.target,JSON.stringify({key,old,value}));return {key,value};});},
  preferences(a,c){let id=member(a,c);return Object.fromEntries(all('SELECT key,value FROM user_preferences WHERE company=? AND user=?',c,id).map(r=>[r.key,r.value]));},
  endSupport(a,token){let s=support(a,token);return transaction(()=>{run('UPDATE support_sessions SET revoked=1 WHERE token_hash=?',digest(token));log(s.operator,s.company,'support.end',s.target);});},
  audit(a,c){owner(a,c);return all('SELECT timestamp,actor,action,target,detail FROM audit WHERE company=? ORDER BY timestamp,rowid',c);},
  close(){db.close();}
 };
}
module.exports={createPlatformControls};
