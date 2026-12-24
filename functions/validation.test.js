"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const v = require("./validation");
const defaults = require("./defaults.json");
const input = { accommodationId:"default-01",requestId:"24a971fe-6012-4098-80c1-f78157d24ab3",replyPhone:"01012345678",room:"302호",issue:"싱크대 누수",consent:true };
test("33 supplied contacts retain shared phone numbers and emergency contact",()=>{
  assert.equal(defaults.length,33);assert.equal(new Set(defaults.map(d=>d.id)).size,33);
  assert.equal(defaults.find(d=>d.name==="GS관리팀").phone,"010-9445-4912");
  assert.equal(defaults.filter(d=>d.phone==="010-2472-0434").length,3);
  defaults.forEach(d=>assert.ok(v.validPhone(d.phone)));
});
test("frontend and backend initial datasets are identical",()=>{
  const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
  const expression=html.match(/const DEFAULT_ACCOMMODATIONS = ([\s\S]*?);\s*const \$/)[1];
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInNewContext(expression))),defaults);
  assert.doesNotMatch(html,/\b(?:alert|confirm|prompt)\s*\(/);
  assert.doesNotMatch(html,/localStorage|password\s*===?\s*["']/i);
});
test("phone validation supports mobile, Seoul, regional, and internet numbers",()=>{
  ["010-1234-5678","02-123-4567","02-1234-5678","031-123-4567","070-1234-5678"].forEach(n=>assert.ok(v.validPhone(n)));
  ["123","119","+821012345678","0101234567890","not a number"].forEach(n=>assert.equal(v.validPhone(n),false));
});
test("accommodation validation trims fields and normalizes phone",()=>{
  assert.deepEqual(v.accommodation({name:" 숙소 ",contact:" 임대인 ",phone:"010-1234-5678",notes:" 연락 전 문자 "}),{name:"숙소",contact:"임대인",phone:"01012345678",notes:"연락 전 문자"});
});
test("invalid accommodation fields are rejected",()=>{
  const row={name:"숙소",contact:"임대인",phone:"01012345678"};
  [{...row,name:" "},{...row,name:"가".repeat(61)},{...row,phone:"119"},{...row,contact:42},{...row,notes:"가".repeat(301)}].forEach(data=>assert.throws(()=>v.accommodation(data)));
});
test("SMS rejects missing consent, invalid IDs, bad phone, and oversized content",()=>{
  [{...input,consent:false},{...input,accommodationId:"../other"},{...input,requestId:"bad"},{...input,replyPhone:"119"},{...input,issue:"가"},{...input,issue:"가".repeat(401)}].forEach(data=>assert.throws(()=>v.smsInput(data)));
});
test("SMS uses server accommodation and includes employee reply number",()=>{
  const text=v.smsText({name:"에벤에셀"},v.smsInput({...input,to:"01099999999",text:"임의 본문"}));
  assert.equal(text,"안녕하세요, 에벤에셀 거주 직원입니다. 숙소 시설 A/S 문의드립니다.\n호실: 302호\n문의: 싱크대 누수\n회신 연락처: 01012345678");
  assert.doesNotMatch(text,/임의 본문|01099999999/);
});
