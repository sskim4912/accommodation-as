# 연결 현황

## 완료

- 전용 Firebase 프로젝트: [`accommodation-as`](https://console.firebase.google.com/project/accommodation-as/overview), 프로젝트 번호 `731711760111`.
- 웹 앱: `숙소 A/S 직접 연락 안내`, 공개 Firebase 설정을 `index.html`에 반영.
- Firestore `(default)`: Standard, Native, 서울 `asia-northeast3`. 현재 비어 있으며 외부 읽기·쓰기 거부 규칙을 유지.
- Firebase Authentication: 익명 로그인 활성화. 예정 호스팅 도메인 두 개가 허용 도메인에 포함된 것을 API로 확인.
- App Check: reCAPTCHA Enterprise의 SCORE 방식, 허용 도메인은 `accommodation-as.web.app`, `accommodation-as.firebaseapp.com`. 웹 앱에 연결 완료, 토큰 TTL 1시간, 최소 점수 0.5. 사이트 키는 공개 설정이며 클라이언트에 반영. 실제 호스팅·토큰 교환 검증은 배포 후 필요.
- 전용 비공개 저장소: [`sskim4912/accommodation-as`](https://github.com/sskim4912/accommodation-as). 기존 저장소는 수정하지 않음.
- SOLAPI 계정 로그인 확인. 기존 발신번호 `010-9445-4912` 인증 완료·활성 상태, 번호 만료일은 2028-11-13.
- 실제 서버 SDK 설치·lockfile 생성. 알려진 패키지 취약점 0개 확인.

## 남은 연결 조건

1. **서버 운영 비용 승인:** 새 프로젝트는 무료 Spark 상태이고 결제 계정이 연결되지 않음. Cloud Functions 운영을 위해 Blaze 결제 계정 연결이 필요. SOLAPI에 남은 문자 잔액은 Google Cloud 비용으로 사용할 수 없음.
2. **고정 발신 IP:** 새 SOLAPI 키의 LMS 발송 권한에는 서버 고정 IP 등록이 필수. 새 프로젝트에 Cloud NAT·고정 IP·VPC Connector가 아직 없음. 기존 숙소 프로젝트에도 사용 가능한 Compute Engine 구성이 확인되지 않음. 이 유료 인프라는 생성하지 않음.
3. **새 숙소 A/S 전용 키:** 고정 IP가 준비된 후 `message:send-lms` 권한만 선택하고 해당 IP를 등록하여 새 키 발급. 기존 사용 중인 키를 변경하거나 Secret을 재발급하지 않음.
4. **비밀값 저장:** `ADMIN_PASSWORD`, `SOLAPI_API_KEY`, `SOLAPI_API_SECRET`, `SOLAPI_FROM`을 Secret Manager에 저장. `SMS_VPC_CONNECTOR`를 발송 함수 파라미터에 지정. 아직 비밀값은 저장하지 않음.
5. **배포 승인:** Hosting·Functions·읽기 규칙·TTL 정책은 미배포. 사용자의 기존 배포 보류 지시를 유지. 배포 후 초기 33개 등록 버튼과 두 화면 실시간 반영, 시험 수신번호로 전송 확인.

전화·문자 앱 링크는 기기 자체 앱을 열며 SOLAPI 서버와 별개입니다. 웹에서 직접 보내는 기능만 서버와 SOLAPI 설정이 필요합니다.

## 비용 관련 확인 근거

- [Firebase Cloud Functions는 Blaze 결제 요금제가 필요](https://firebase.google.com/docs/functions/quotas)
- [SOLAPI 문자 발송용 키는 직접 지정한 고정 IP 필요](https://solapi.com/developers/api/authority)
- [Serverless VPC Access 비용](https://cloud.google.com/vpc/docs/serverless-vpc-access#pricing)
- [Cloud NAT 비용](https://cloud.google.com/nat/pricing)

유료 인프라 견적과 승인 없이 결제 계정을 연결하지 않았습니다. 문자 발송도 하지 않았습니다.
