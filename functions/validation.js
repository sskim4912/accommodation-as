"use strict";
const digits = value => String(value ?? "").replace(/\D/g, "");
const validPhone = value => /^(?:02\d{7,8}|0[3-6]\d\d{7,8}|01[016789]\d{7,8}|070\d{8})$/.test(digits(value));
function text(value, max, required = false) {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) throw new Error("입력값을 확인해 주세요.");
  // Strip non-printable controls; keep newlines in issue/notes.
  return value.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}
function accommodation(data) {
  const name = text(data.name, 60, true), contact = text(data.contact, 40, true);
  if (typeof data.phone !== "string" || data.phone.length > 20 || !validPhone(data.phone)) throw new Error("전화번호를 확인해 주세요.");
  return { name, contact, phone: digits(data.phone), notes: text(data.notes ?? "", 300) };
}
function smsInput(data) {
  if (data.consent !== true) throw new Error("연락처와 문의 내용 전달 동의가 필요합니다.");
  if (typeof data.replyPhone !== "string" || data.replyPhone.length > 20 || !validPhone(data.replyPhone)) throw new Error("회신 연락처를 확인해 주세요.");
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(data.accommodationId ?? "")) throw new Error("숙소를 다시 선택해 주세요.");
  if (!/^[0-9a-f-]{36}$/i.test(data.requestId ?? "")) throw new Error("발송 창을 다시 열어 주세요.");
  const issue = text(data.issue, 400, true);
  if (issue.length < 2) throw new Error("고장 내용을 2자 이상 입력해 주세요.");
  return { accommodationId: data.accommodationId, requestId: data.requestId, replyPhone: digits(data.replyPhone), room: text(data.room ?? "", 30), issue };
}
function smsText(accommodation, input) {
  return [`안녕하세요, ${accommodation.name} 거주 직원입니다. 숙소 시설 A/S 문의드립니다.`,input.room ? `호실: ${input.room}` : "",`문의: ${input.issue}`,`회신 연락처: ${input.replyPhone}`].filter(Boolean).join("\n");
}
module.exports = { digits, validPhone, accommodation, smsInput, smsText };
