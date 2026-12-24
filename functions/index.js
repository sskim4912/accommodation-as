"use strict";
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, Timestamp, FieldValue } = require("firebase-admin/firestore");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");
const { createHash, timingSafeEqual, randomUUID } = require("node:crypto");
const { SolapiMessageService } = require("solapi");
const validation = require("./validation");
const defaults = require("./defaults.json");
initializeApp();
const db = getFirestore();
const ADMIN_PASSWORD = defineSecret("ADMIN_PASSWORD");
const SOLAPI_API_KEY = defineSecret("SOLAPI_API_KEY");
const SOLAPI_API_SECRET = defineSecret("SOLAPI_API_SECRET");
const SOLAPI_FROM = defineSecret("SOLAPI_FROM");
// New SOLAPI send-permission keys require a registered static outbound IP.
// Configure a connector routed through Cloud NAT with that reserved IP before deployment.
const SMS_VPC_CONNECTOR = defineString("SMS_VPC_CONNECTOR", { description: "고정 공인 IP의 Cloud NAT를 사용하는 서울 리전 VPC Connector 이름" });
const options = { region: "asia-northeast3", enforceAppCheck: true, maxInstances: 5, timeoutSeconds: 30, memory: "256MiB" };
const hash = text => createHash("sha256").update(text).digest("hex");
const expiresAt = () => Timestamp.fromMillis(Date.now() + 7 * 86400000);
function user(request) { if (!request.auth) throw new HttpsError("unauthenticated", "로그인이 필요합니다."); return request.auth.uid; }
async function requireAdmin(request) {
  const uid = user(request);
  if (request.auth.token.admin !== true || !(request.auth.token.adminUntil > Date.now())) throw new HttpsError("permission-denied", "관리자 로그인이 필요합니다.");
  const current = await getAuth().getUser(uid);
  if (current.customClaims?.admin !== true || !(current.customClaims.adminUntil > Date.now())) throw new HttpsError("permission-denied", "관리자 인증이 만료되었습니다.");
  return uid;
}
function input(check, data) { try { return check(data); } catch (e) { throw new HttpsError("invalid-argument", `안내:${e.message}`); } }
function ipKey(request) { return hash(request.rawRequest.ip || "unknown"); }
async function limit(buckets) {
  const now = Date.now();
  await db.runTransaction(async tx => {
    const refs = buckets.map(b => db.collection("_limits").doc(b.id));
    const docs = await tx.getAll(...refs);
    const counts = docs.map((doc,i) => doc.exists && now - doc.data().startedAt < buckets[i].window ? doc.data().count : 0);
    if (counts.some((count,i) => count >= buckets[i].max)) throw new HttpsError("resource-exhausted", "요청 횟수를 초과했습니다.");
    buckets.forEach((b,i) => tx.set(refs[i], { count: counts[i] + 1, startedAt: counts[i] ? docs[i].data().startedAt : now, expiresAt: expiresAt() }));
  });
}
exports.loginAdmin = onCall({ ...options, secrets: [ADMIN_PASSWORD] }, async request => {
  const uid = user(request);
  await limit([{id:`login-ip-${ipKey(request)}`,window:15*60000,max:5},{id:"login-global",window:86400000,max:200}]);
  const value = request.data?.password;
  if (typeof value !== "string" || value.length > 128) throw new HttpsError("permission-denied", "비밀번호를 확인해 주세요.");
  const expected = ADMIN_PASSWORD.value();
  if (!expected || !timingSafeEqual(Buffer.from(hash(value),"hex"), Buffer.from(hash(expected),"hex"))) throw new HttpsError("permission-denied", "비밀번호를 확인해 주세요.");
  const adminUntil = Date.now() + 2 * 60 * 60 * 1000;
  // This app owns its anonymous users; do not point it at an unrelated Auth user pool.
  await getAuth().setCustomUserClaims(uid, { admin: true, adminUntil });
  return { adminUntil };
});
exports.logoutAdmin = onCall(options, async request => {
  const uid = user(request);
  await getAuth().setCustomUserClaims(uid, {});
  return { ok: true };
});
// A shared lease serializes all admin writes. It protects the empty-check + batch
// seed/restore from concurrent edits. A failed process releases itself after 90 s.
async function withWriteLock(action) {
  const ref = db.doc("_internal/accommodationLock"), owner = randomUUID();
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (snap.exists && snap.data().until > Date.now()) throw new HttpsError("aborted", "안내:다른 변경을 저장하고 있습니다. 잠시 후 다시 시도해 주세요.");
    tx.set(ref, { owner, until: Date.now() + 90000 });
  });
  try { return await action(); }
  finally { await db.runTransaction(async tx => { const snap = await tx.get(ref); if (snap.data()?.owner === owner) tx.delete(ref); }); }
}
exports.manageAccommodation = onCall(options, async request => {
  const uid = await requireAdmin(request), data = request.data || {};
  await limit([{id:`manage-${uid}`,window:60000,max:40}]);
  if (!["save","delete","seed","restore"].includes(data.operation)) throw new HttpsError("invalid-argument", "지원하지 않는 작업입니다.");
  return withWriteLock(async () => {
    const collection = db.collection("accommodations");
    if (data.operation === "save") {
      const row = input(validation.accommodation, data);
      if (data.id && (typeof data.id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(data.id))) throw new HttpsError("invalid-argument", "숙소 ID를 확인해 주세요.");
      const ref = data.id ? collection.doc(data.id) : collection.doc();
      const previous = await ref.get();
      if (data.id && !previous.exists) throw new HttpsError("not-found", "안내:이미 삭제된 숙소입니다. 목록을 확인해 주세요.");
      if (!previous.exists && (await collection.limit(400).get()).size >= 400) throw new HttpsError("failed-precondition", "안내:최대 400개까지 등록할 수 있습니다.");
      await ref.set({ ...row, order: previous.data()?.order ?? Date.now(), updatedAt: FieldValue.serverTimestamp(), updatedBy: uid });
      return { id: ref.id };
    }
    if (data.operation === "delete") {
      if (typeof data.id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(data.id)) throw new HttpsError("invalid-argument", "숙소 ID를 확인해 주세요.");
      await collection.doc(data.id).delete();
      return { ok: true };
    }
    const existing = await collection.limit(401).get();
    if (data.operation === "seed" && !existing.empty) throw new HttpsError("failed-precondition", "안내:목록이 비어 있을 때만 초기 등록할 수 있습니다.");
    if (existing.size > 400) throw new HttpsError("failed-precondition", "안내:숙소가 400개를 초과하여 복원할 수 없습니다. 관리자에게 문의해 주세요.");
    // One atomic batch: no partially initialized list is visible to subscribers.
    const batch = db.batch();
    const defaultIds = new Set(defaults.map(row => row.id));
    existing.docs.filter(doc => !defaultIds.has(doc.id)).forEach(doc => batch.delete(doc.ref));
    defaults.forEach(({id,...row}) => batch.set(collection.doc(id), {...row, phone: validation.digits(row.phone), updatedAt: FieldValue.serverTimestamp(), updatedBy: uid}));
    await batch.commit();
    return { count: defaults.length };
  });
});
exports.sendAccommodationSms = onCall({ ...options, vpcConnector: SMS_VPC_CONNECTOR, vpcConnectorEgressSettings: "ALL_TRAFFIC", secrets: [SOLAPI_API_KEY, SOLAPI_API_SECRET, SOLAPI_FROM] }, async request => {
  const uid = user(request), data = input(validation.smsInput, request.data || {});
  const key = SOLAPI_API_KEY.value(), secret = SOLAPI_API_SECRET.value(), from = validation.digits(SOLAPI_FROM.value());
  if (!key || !secret || !/^\d{8,11}$/.test(from)) throw new HttpsError("failed-precondition", "안내:발송 서비스 설정을 확인해 주세요.");
  const jobRef = db.collection("_smsJobs").doc(hash(`${uid}:${data.requestId}`));
  const accommodationRef = db.collection("accommodations").doc(data.accommodationId);
  const now = Date.now(), day = new Date(now + 9*3600000).toISOString().slice(0,10);
  const buckets = [
    {id:`sms-uid-${uid}`,window:86400000,max:5},
    {id:`sms-ip-${ipKey(request)}`,window:3600000,max:10},
    {id:`sms-day-${day}`,window:86400000,max:100}
  ];
  let destination, body;
  const alreadyAccepted = await db.runTransaction(async tx => {
    const refs = buckets.map(b=>db.collection("_limits").doc(b.id));
    const [job, accommodation, ...limits] = await tx.getAll(jobRef, accommodationRef, ...refs);
    if (job.exists) {
      if (job.data().status === "accepted") return true;
      throw new HttpsError("failed-precondition", "안내:이 발송 요청은 처리 중이거나 결과 확인이 필요합니다. 중복 전송하지 말고 담당자 또는 SOLAPI 내역에서 확인해 주세요.");
    }
    if (!accommodation.exists) throw new HttpsError("not-found", "안내:숙소가 삭제되었습니다. 목록을 다시 확인해 주세요.");
    const row = accommodation.data();
    if (!validation.validPhone(row.phone)) throw new HttpsError("failed-precondition", "안내:숙소 전화번호를 관리자에게 확인해 주세요.");
    destination = validation.digits(row.phone);
    body = validation.smsText(row, data);
    // Long Korean messages use LMS. Cap UTF-8 length conservatively.
    if (Buffer.byteLength(body, "utf8") > 1900) throw new HttpsError("invalid-argument", "안내:문의 내용을 조금 줄여 주세요.");
    const counts = limits.map((doc,i)=>doc.exists && now-doc.data().startedAt < buckets[i].window ? doc.data().count : 0);
    if (counts.some((n,i)=>n>=buckets[i].max)) throw new HttpsError("resource-exhausted", "발송 한도를 초과했습니다.");
    if (limits[0].exists && now - (limits[0].data().lastAt || 0) < 60000) throw new HttpsError("resource-exhausted", "1분 후 다시 발송할 수 있습니다.");
    refs.forEach((ref,i)=>tx.set(ref,{count:counts[i]+1,startedAt:counts[i]?limits[i].data().startedAt:now,lastAt:now,expiresAt:expiresAt()}));
    // Do not retain the employee phone, room or message text in Firestore.
    tx.create(jobRef,{status:"pending",createdAt:Timestamp.now(),expiresAt:expiresAt()});
    return false;
  });
  if (alreadyAccepted) return { accepted: true };
  let result;
  try {
    const service = new SolapiMessageService(key, secret);
    result = await service.send({to:destination,from,text:body,type:"LMS",subject:"숙소 A/S 문의"});
    if (!result?.groupInfo?.groupId || !(Number(result.groupInfo.count?.registeredSuccess) >= 1) || (result.failedMessageList?.length || 0) > 0) {
      await jobRef.update({status:"rejected"});
      throw new HttpsError("failed-precondition", "안내:SOLAPI가 발송 요청을 접수하지 못했습니다. 관리자에게 발신번호·잔액·발송 내역 확인을 요청해 주세요.");
    }
  } catch (error) {
    // Network timeouts may occur after the provider accepted the request.
    // Keep this request ID blocked rather than risk a duplicate paid message.
    if (error instanceof HttpsError) throw error;
    await jobRef.update({status:"unknown"}).catch(()=>{});
    throw new HttpsError("unavailable", "안내:발송 결과 확인이 필요합니다. 바로 재발송하지 말고 담당자 또는 SOLAPI 발송 내역에서 확인해 주세요.");
  }
  try { await jobRef.update({status:"accepted",groupId:result.groupInfo.groupId}); }
  catch { throw new HttpsError("unavailable", "안내:발송은 접수되었으나 기록 저장에 실패했습니다. 중복 발송하지 말고 SOLAPI 내역을 확인해 주세요."); }
  return { accepted: true };
});
