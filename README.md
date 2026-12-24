# 숙소 A/S 직접 연락 안내

모바일용 단일 화면 `index.html`과 Firebase 서버 구성입니다. **전용 Firebase 프로젝트·웹 앱·Firestore·익명 인증·App Check 설정을 완료했으며, 서비스 배포와 실제 문자 발송은 보류 중입니다.** 현재 연결 상태는 [CONNECTION_STATUS.md](CONNECTION_STATUS.md)를 참고하세요.

## 화면 확인

`index.html?preview=1`로 열면 실제 Firebase를 호출하지 않고 33개 초기 연락처로 미리보기를 표시합니다. 검색 → 숙소 선택 → 전화 걸기 / 문자 앱 열기 / 문구 복사를 확인할 수 있습니다. 관리자 모달의 **관리 화면 미리보기**에서는 추가·수정·삭제·초기값 복원을 시험할 수 있습니다. 미리보기 변경은 탭 메모리에만 있고 새로고침하면 사라집니다. 미리보기 관리자 진입은 실제 로그인과 분리되어 있습니다. 기본 주소는 실제 연결용이며, 아직 서버와 읽기 규칙을 배포하지 않아 운영할 수 없습니다.

Firebase 설정을 넣은 뒤에는 미리보기로 전환하지 않고 실제 연결을 시도합니다. 연결 오류가 나면 오류를 표시하며 임의의 기본 연락처로 덮어쓰지 않습니다. 데이터에 localStorage를 사용하지 않습니다.

## 구현된 동작

- 숙소명·담당자·전화번호 숫자로 검색. 선택한 숙소 카드에서 `tel:`과 `sms:` 링크 제공.
- 기본 문자: `안녕하세요, [숙소명] 거주 직원입니다. 숙소 시설 A/S 문의드립니다.`
- iOS와 Android의 문자 링크 구분자 처리. 실제 전화 및 문자 앱 동작은 해당 기기에서 확인해야 합니다.
- 직원 목록은 Firestore `accommodations`를 `onSnapshot()`으로 실시간 구독.
- 관리자 비밀번호는 클라이언트에 포함하지 않음. 서버에서 확인 후 2시간 유효한 관리자 권한 부여. 로그아웃 후 기존 토큰으로 변경을 시도해도 현재 권한을 재확인하여 거부.
- 추가·수정·삭제는 관리자 서버 함수로만 처리. 숙소 최대 400개.
- 빈 컬렉션에서만 **초기 33개 등록** 가능. 초기화 및 복원은 단일 batch write로 반영. 동시에 초기화·수정하는 경우 서버 잠금으로 충돌 방지.
- SOLAPI는 브라우저에서 직접 호출하지 않음. 직원이 회신 연락처·호실·문의 내용을 확인하고 동의 후 서버로 발송 요청.
- 서버가 숙소 ID로 수신번호 조회. 클라이언트가 임의의 수신번호·발신번호·본문을 주입할 수 없음.
- 발송 요청 ID로 중복 전송 차단. 결과가 불확실한 요청은 자동 재발송하지 않음. UI는 **발송 요청 접수**를 표시하며 수신 완료로 표현하지 않음.
- 기본 제한: 로그인 IP당 15분 5회 / 전체 하루 200회, 변경 사용자당 분당 40회. 문자 사용자당 24시간 5회·최소 1분 간격 / IP당 시간당 10회 / 전체 한국 날짜 기준 하루 100회. 공용 와이파이에서는 IP 한도를 함께 사용하므로 운영 규모에 맞춰 조정 가능.
- 문자 내용·회신 연락처·호실은 Firestore 로그에 보관하지 않음. SOLAPI에는 발송을 위해 전달됨. 요청 상태와 공급자 그룹 ID만 `_smsJobs`에 보관. `_limits`의 IP는 SHA-256 요약으로 보관. 두 컬렉션은 7일 TTL 대상이며 실제 삭제 시각은 Firebase TTL 처리 일정에 따름.

## 연결 준비 — 배포 명령은 실행하지 않음

연결 설정과 서버 배포가 끝나기 전까지 실제 Firestore 저장 및 SOLAPI 전송은 사용할 수 없습니다. 정적 HTML만으로 비밀키를 안전하게 보관하며 SOLAPI를 호출할 수 없어 서버 파일을 함께 제공합니다.

1. 사용할 **Firebase 프로젝트 ID**를 정합니다. 기존 프로젝트를 쓴다면 기존 Firestore 규칙·함수명·Auth 설정에 영향을 주지 않는지 검토해야 합니다. `firestore.rules`를 기존 프로젝트 규칙 전체에 그대로 덮어쓰지 말고 필요한 경로를 병합하세요.
2. Firebase Console의 웹 앱 설정을 `index.html`의 `firebaseConfig`에 입력합니다. 공개 설정이므로 저장소에 넣을 수 있지만 SOLAPI 키와 비밀번호는 여기에 넣지 않습니다.
3. Firebase Authentication에서 **익명 로그인**을 활성화합니다. 배포할 도메인을 인증 허용 도메인으로 등록합니다. Firestore 데이터베이스는 `(default)`를 사용합니다.
4. Firebase App Check에서 웹 앱을 **reCAPTCHA Enterprise**로 등록하고 공개 사이트 키를 `APP_CHECK_SITE_KEY`에 입력합니다. 호스팅 도메인을 허용하고, Firestore 및 Cloud Functions의 App Check 설정을 확인합니다. 코드에서 callable 함수는 App Check 검증을 필수로 적용합니다. 로컬에서 실제 연동을 검사하려면 Firebase 공식 App Check 디버그 절차를 사용하고 디버그 토큰을 배포 파일에 넣지 않습니다.
5. Functions 지역은 `asia-northeast3`이며 프런트 설정과 서버 코드가 동일합니다. 다른 지역을 쓰려면 두 곳을 함께 바꿉니다. Cloud Functions 사용을 위해 프로젝트의 결제 플랜과 활성화된 API를 확인합니다.
6. 로컬에서 Node.js 22와 Firebase CLI를 준비하고 `functions` 폴더에서 `npm ci`, `npm test`, `npm run check`를 실행합니다. 공식 Firebase 서버 SDK를 설치하고 lockfile을 생성했습니다.
7. 아래 비밀값을 Firebase Secret Manager에 설정합니다. CLI가 입력을 요청할 때 직접 입력하며 소스코드·채팅·스크린샷에 노출하지 않습니다. **`ADMIN_PASSWORD` 값은 요청한 관리자 비밀번호로 설정**해야 합니다. 서버 코드에는 기본 비밀번호가 없습니다.

   ```text
   firebase functions:secrets:set ADMIN_PASSWORD --project <PROJECT_ID>
   firebase functions:secrets:set SOLAPI_API_KEY --project <PROJECT_ID>
   firebase functions:secrets:set SOLAPI_API_SECRET --project <PROJECT_ID>
   firebase functions:secrets:set SOLAPI_FROM --project <PROJECT_ID>
   ```

   `SOLAPI_FROM`은 해당 SOLAPI 계정에 등록·인증된 발신번호입니다. 직원 본인의 번호로 임의 발신할 수 없으므로 본문에 회신 연락처를 포함합니다. 문의 길이를 감안해 LMS로 보내며 SOLAPI 잔액과 LMS 비용을 확인합니다.

   **새 SOLAPI 권한 지정 키는 발송 서버의 고정 공인 IP 등록이 필수입니다.** 이 앱에서 필요한 권한은 `message:send-lms`입니다. Google Cloud를 사용한다면 고정 IP → Cloud NAT → Serverless VPC Access Connector를 준비하고 `SMS_VPC_CONNECTOR` 파라미터를 설정해야 합니다. 발송 함수만 해당 커넥터를 통해 모든 아웃바운드 요청을 보냅니다. 키의 허용 IP에는 예약한 IP 한 개를 등록합니다. GCP 전체 IP 대역이나 `0.0.0.0/0`은 고정 IP 요건을 충족하지 않습니다. 유료 클라우드 설정과 새 문자 발송 키의 최종 발급은 승인 전까지 진행하지 않았습니다. 기존 API 키의 Secret을 재생성하거나 기존 앱 설정을 변경하지 않았습니다.

8. `_smsJobs.expiresAt`, `_limits.expiresAt`의 TTL 정책은 `firestore.indexes.json`에 정의했습니다. 추후 인덱스 구성을 반영하고 Console에서 TTL 활성화를 확인합니다.
9. **사용자가 배포를 승인한 이후**에만 프로젝트를 명시하여 규칙·인덱스·Functions·Hosting을 배포합니다. 이 작업에서는 배포하지 않았습니다. 호스팅 공개 경로에서 서버 코드·README·설정·비밀 파일은 제외됩니다.
10. 배포 뒤 관리자 로그인 → 비어 있는 목록에서 초기 33개 등록 → 직원 화면 두 개에서 수정 실시간 반영 확인. SOLAPI는 테스트용 수신번호로 별도 검증한 뒤 실제 숙소 담당자에게 사용합니다.

## 접근 범위

현재 직원 화면은 별도 직원 계정 없이 링크로 접근하는 방식입니다. 익명 Firebase Auth와 App Check는 직원 신원 확인 수단이 아니며, 링크 방문자가 목록을 볼 수 있습니다. 또한 요청한 기본 연락처는 미리보기를 위해 HTML에 포함되어 있습니다. Firestore에 저장한다고 연락처 자체가 비공개가 되지는 않습니다. **직원에게만 공개하려면** 별도 사내 로그인/초대 인증과 읽기 권한을 추가하고 운영 HTML에서 미리보기 데이터를 제거해야 합니다. 관리자 쓰기 권한과 SOLAPI 비밀키는 별도로 서버에서 보호합니다.

## 파일

| 파일 | 용도 |
| --- | --- |
| `index.html` | 모바일 직원·관리자 UI와 Firebase 웹 SDK v10.14.1 |
| `functions/index.js` | 관리자 인증, 연락처 변경, batch 초기화, SOLAPI 발송 |
| `functions/defaults.json` | 서버 초기 33개 데이터 |
| `functions/validation.js` | 서버 입력 검증 |
| `functions/validation.test.js` | 연락처 원본·유효성·문자 입력 테스트 |
| `functions/server.test.js` | 외부 호출 없는 서버 인증·초기화·중복/제한 발송 테스트 |
| `firestore.rules` | 인증 사용자 조회, 클라이언트 쓰기 금지, 내부 컬렉션 차단 |
| `firestore.indexes.json` | 로그·제한 카운터의 TTL 설정 |
| `firebase.json` | 서버·규칙·호스팅 구성 |

## 이번 작업의 검증 결과

- Node.js 기본 테스트 실행기에서 **19개 테스트 통과**. 입력 검증, 초기 33개 데이터 일치, 인증되지 않은 변경 거부, 비밀번호 확인, 로그아웃 후 기존 토큰 거부, 빈 목록 초기화, 추가·수정·삭제·복원, 서버 수신번호 결정, 발송 중복 방지, 빈번한 요청 제한, 공급자 오류 처리, 발송 함수의 고정 IP용 VPC 경로 설정 포함.
- 프런트 모듈 및 서버 JavaScript 문법 검사, JSON 파싱 검사 통과.
- 서버 테스트는 메모리 기반 Firebase/SOLAPI 대체 객체를 사용했습니다. 실제 SDK 연결·Firestore Rules 에뮬레이터·두 기기 실시간 반영·SOLAPI 실전송을 검증한 것은 아닙니다.
- Firebase Admin 14.7.0, Firebase Functions 7.4.1, SOLAPI 5.5.1 설치 및 실제 패키지의 사용 API 존재 확인. lockfile 생성. npm audit에서 알려진 취약점 **0개** 확인. 로컬 검사는 Node.js 26에서 수행했으며 배포 대상은 Node.js 22입니다.
- 로컬 미리보기 서버 접근 및 브라우저 파일 URL 제한 때문에 브라우저 렌더링·모바일 시각 검증을 완료하지 못했습니다. 실제 휴대폰의 전화/문자 앱 연결도 미확인입니다.
- 새 전용 프로젝트와 서울 리전 Firestore를 생성했습니다. 익명 인증을 활성화했고 두 예정 호스팅 도메인에 제한한 App Check용 reCAPTCHA 사이트 키를 연결했습니다. 기존 프로젝트는 변경하지 않았습니다. 초기 데이터 등록, 문자 발송, 서비스 배포는 수행하지 않았습니다.

## 참고한 공식 문서

- [Firebase callable 함수](https://firebase.google.com/docs/functions/callable)
- [Firebase Secret Manager 연동](https://firebase.google.com/docs/functions/config-env)
- [SOLAPI Node.js 발송 예제](https://solapi.com/developers/sdk/nodejs-sendingexample)
- [SOLAPI 발송 권한 및 고정 IP 요건](https://solapi.com/developers/api/authority)
- [Firebase 요금제와 결제 계정](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
