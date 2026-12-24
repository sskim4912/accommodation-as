"use strict";
// Isolated handler tests: in-memory SDK substitutes, no cloud/API requests.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const crypto = require("node:crypto");
const defaults = require("./defaults.json");
function fixture() {
  const store=new Map(),claims=new Map(),sent=[],options={};let sendError=false, rejected=false;
  class HttpsError extends Error { constructor(code,message){super(message);this.code=code;} }
  const snapshot=ref=>({ref,id:ref.id,exists:store.has(ref.path),data:()=>store.get(ref.path)});
  function ref(path){return {path,id:path.split('/').at(-1),get:async()=>snapshot(ref(path)),set:async value=>store.set(path,value),delete:async()=>store.delete(path),update:async value=>store.set(path,{...store.get(path),...value})};}
  function col(name,cap=Infinity){return {doc:id=>ref(`${name}/${id||crypto.randomUUID()}`),limit:n=>col(name,n),get:async()=>{const docs=[...store.keys()].filter(key=>key.startsWith(name+'/')&&!key.slice(name.length+1).includes('/')).slice(0,cap).map(key=>snapshot(ref(key)));return {docs,size:docs.length,empty:!docs.length};}};}
  function writer(){const pending=[];return {get:async r=>snapshot(r),getAll:async(...refs)=>refs.map(snapshot),set:(r,d)=>pending.push(()=>store.set(r.path,d)),delete:r=>pending.push(()=>store.delete(r.path)),create:(r,d)=>pending.push(()=>{if(store.has(r.path))throw new Error('exists');store.set(r.path,d);}),commit:async()=>pending.forEach(f=>f())};}
  const db={doc:ref,collection:col,batch:writer,runTransaction:async fn=>{const tx=writer();const result=await fn(tx);await tx.commit();return result;}};
  const adminAuth={setCustomUserClaims:async(uid,value)=>claims.set(uid,value),getUser:async uid=>({customClaims:claims.get(uid)})};
  const secrets={ADMIN_PASSWORD:'test-only-password',SOLAPI_API_KEY:'test-key',SOLAPI_API_SECRET:'test-secret',SOLAPI_FROM:'01000000000'};
  const requireMock=name=>{
    if(name==='firebase-admin/app')return {initializeApp:()=>{}};
    if(name==='firebase-admin/auth')return {getAuth:()=>adminAuth};
    if(name==='firebase-admin/firestore')return {getFirestore:()=>db,Timestamp:{fromMillis:n=>({millis:n}),now:()=>({millis:Date.now()})},FieldValue:{serverTimestamp:()=>({serverTime:true})}};
    if(name==='firebase-functions/v2/https')return {onCall:(opts,handler)=>{options[handler.name||Object.keys(options).length]=opts;handler.opts=opts;return handler;},HttpsError};
    if(name==='firebase-functions/params')return {defineSecret:name=>({value:()=>secrets[name]}),defineString:name=>({name})};
    if(name==='solapi')return {SolapiMessageService:class {async send(message){sent.push(message);if(sendError)throw new Error('network');return {groupInfo:{groupId:'test-group',count:{registeredSuccess:rejected?0:1}},failedMessageList:rejected?[{}]:[]};}}};
    return require(name);
  };
  const context={exports:{},require:requireMock,Buffer,Date,console};
  vm.runInNewContext(fs.readFileSync(__dirname+'/index.js','utf8'),context,{filename:'index.js'});
  const handlers=context.exports;
  const request=(data={},admin=false,uid='employee')=>({data,auth:{uid,token:admin?{admin:true,adminUntil:Date.now()+3600000}:{}},rawRequest:{ip:'127.0.0.1'}});
  const admin=()=>{claims.set('manager',{admin:true,adminUntil:Date.now()+3600000});return request({},true,'manager');};
  const smsData={accommodationId:'default-01',requestId:crypto.randomUUID(),replyPhone:'01012345678',room:'302호',issue:'싱크대 누수',consent:true};
  store.set('accommodations/default-01',{...defaults[0]});
  return {store,claims,sent,handlers,request,admin,smsData,setSendError:v=>sendError=v,setRejected:v=>rejected=v};
}
test('all cloud entry points enforce App Check',()=>{const f=fixture();Object.values(f.handlers).forEach(handler=>assert.equal(handler.opts.enforceAppCheck,true));});
test('SMS function routes all outbound traffic through its configured VPC connector',()=>{const f=fixture();assert.equal(f.handlers.sendAccommodationSms.opts.vpcConnector.name,'SMS_VPC_CONNECTOR');assert.equal(f.handlers.sendAccommodationSms.opts.vpcConnectorEgressSettings,'ALL_TRAFFIC');assert.equal(f.handlers.manageAccommodation.opts.vpcConnector,undefined);});
test('anonymous employee cannot mutate directory or call without auth',async()=>{const f=fixture();await assert.rejects(f.handlers.manageAccommodation(f.request({operation:'delete',id:'default-01'})),{code:'permission-denied'});await assert.rejects(f.handlers.sendAccommodationSms({data:f.smsData}),{code:'unauthenticated'});assert.equal(f.store.has('accommodations/default-01'),true);});
test('admin password checked on server, wrong password rejected',async()=>{const f=fixture();await assert.rejects(f.handlers.loginAdmin(f.request({password:'bad'})),{code:'permission-denied'});await f.handlers.loginAdmin(f.request({password:'test-only-password'}));assert.equal(f.claims.get('employee').admin,true);});
test('logout denies mutations even with previously issued admin token',async()=>{const f=fixture(),req=f.admin();await f.handlers.logoutAdmin(req);await assert.rejects(f.handlers.manageAccommodation({...req,data:{operation:'delete',id:'default-01'}}),{code:'permission-denied'});});
test('seed rejects nonempty collection, empty collection initializes exactly 33',async()=>{const f=fixture(),req=f.admin();await assert.rejects(f.handlers.manageAccommodation({...req,data:{operation:'seed'}}),{code:'failed-precondition'});f.store.delete('accommodations/default-01');await f.handlers.manageAccommodation({...req,data:{operation:'seed'}});assert.equal([...f.store.keys()].filter(k=>k.startsWith('accommodations/')).length,33);assert.equal(f.store.has('_internal/accommodationLock'),false);});
test('admin save, edit, delete, restore operate on accommodation records',async()=>{const f=fixture(),req=f.admin();const saved=await f.handlers.manageAccommodation({...req,data:{operation:'save',name:'테스트 숙소',contact:'임대인',phone:'010-2222-3333',notes:'오전 연락'}});assert.equal(f.store.get('accommodations/'+saved.id).phone,'01022223333');await f.handlers.manageAccommodation({...req,data:{operation:'save',id:saved.id,name:'수정 숙소',contact:'관리인',phone:'01033334444',notes:''}});assert.equal(f.store.get('accommodations/'+saved.id).name,'수정 숙소');await f.handlers.manageAccommodation({...req,data:{operation:'delete',id:saved.id}});assert.equal(f.store.has('accommodations/'+saved.id),false);f.store.set('accommodations/custom',{name:'추가 데이터'});await f.handlers.manageAccommodation({...req,data:{operation:'restore'}});assert.equal(f.store.has('accommodations/custom'),false);assert.equal([...f.store.keys()].filter(k=>k.startsWith('accommodations/')).length,33);});
test('SMS recipient is loaded from Firestore and retries do not send twice',async()=>{const f=fixture(),data={...f.smsData,to:'01099999999',from:'01088888888',text:'injected'};await f.handlers.sendAccommodationSms(f.request(data));await f.handlers.sendAccommodationSms(f.request(data));assert.equal(f.sent.length,1);assert.equal(f.sent[0].to,'01053992125');assert.equal(f.sent[0].from,'01000000000');assert.match(f.sent[0].text,/회신 연락처: 01012345678/);assert.doesNotMatch(f.sent[0].text,/injected/);const job=[...f.store.entries()].find(([key])=>key.startsWith('_smsJobs/'))[1];assert.equal(job.status,'accepted');assert.equal(job.text,undefined);assert.equal(job.replyPhone,undefined);});
test('SMS rejects nonexistent destination and missing consent without sending',async()=>{const f=fixture();await assert.rejects(f.handlers.sendAccommodationSms(f.request({...f.smsData,accommodationId:'missing'})),{code:'not-found'});await assert.rejects(f.handlers.sendAccommodationSms(f.request({...f.smsData,consent:false})),{code:'invalid-argument'});assert.equal(f.sent.length,0);});
test('second distinct SMS within a minute is rate limited',async()=>{const f=fixture();await f.handlers.sendAccommodationSms(f.request(f.smsData));await assert.rejects(f.handlers.sendAccommodationSms(f.request({...f.smsData,requestId:crypto.randomUUID()})),{code:'resource-exhausted'});assert.equal(f.sent.length,1);});
test('uncertain provider outcome blocks retry of the same request ID',async()=>{const f=fixture();f.setSendError(true);await assert.rejects(f.handlers.sendAccommodationSms(f.request(f.smsData)),{code:'unavailable'});f.setSendError(false);await assert.rejects(f.handlers.sendAccommodationSms(f.request(f.smsData)),{code:'failed-precondition'});assert.equal(f.sent.length,1);});
test('provider registration rejection is never reported as accepted',async()=>{const f=fixture();f.setRejected(true);await assert.rejects(f.handlers.sendAccommodationSms(f.request(f.smsData)),{code:'failed-precondition'});assert.equal([...f.store.entries()].find(([key])=>key.startsWith('_smsJobs/'))[1].status,'rejected');});
