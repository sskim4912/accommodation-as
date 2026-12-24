# 숙소 A/S 직접 연락 안내

직원이 숙소를 검색하고 **본인 휴대폰으로 전화·문자를 보내는** 모바일 페이지입니다. 문자 버튼은 담당자 번호와 기본 문구를 채워 휴대폰 문자 앱을 열며, 직원이 내용을 확인한 뒤 직접 전송합니다. 문자 요금은 직원의 휴대폰 요금제에 따릅니다. 문자 앱을 열었다고 발송 완료로 표시하지 않습니다.

## 남긴 기능

- 540px 이내 카드 UI, 숙소명·담당자·전화번호 검색.
- 33개 기본 연락처, 전화 연결, iOS·Android 문자 앱 연결, 문구 복사.
- Firestore `accommodations`의 실시간 목록.
- 관리자 추가·수정·삭제, 전화번호 자동 하이픈, JSON 복사, 초기 33개 batch 등록, 초기값 복원.
- Firebase Authentication에서 관리자 비밀번호 확인. HTML에 비밀번호와 힌트를 넣지 않음. 메모리 세션과 2시간 관리자 쓰기 권한 제한.
- 초기화·복원 중 다른 관리자가 저장하면 `directory/state`의 revision 검사로 오래된 batch를 거부. 초기 33개 등록은 빈 목록에서만 가능.
- 기본 alert/confirm/prompt 대신 모달·토스트 사용.

## 제거한 항목

SOLAPI 연동, 웹 문자 발송 창, 발송 대기열, GitHub 발송 작업, Cloud Functions, 고정 IP/VPC 설정, 서버 SDK·의존성·lockfile, 발송 로그·TTL 설정을 제거했습니다. 기존 permit 서비스와 그 발송 계정 권한은 변경하지 않았습니다.

새 프로젝트에서 이번 작업 중 만들었던 Secret Manager 비밀값 두 개를 삭제했고 Secret Manager API를 비활성화했습니다. 새 프로젝트의 유료 결제 계정 연결도 해제하여 `billingEnabled: false`를 확인했습니다. 고정 IP·가상 서버·Cloud Functions는 생성하거나 배포하지 않았습니다.

## 연결 상태

- Firebase 프로젝트: [accommodation-as](https://console.firebase.google.com/project/accommodation-as/overview).
- Firestore `(default)`: 서울 리전. 현재 비어 있음. 운영 규칙은 아직 배포하지 않아 기존의 전체 거부 규칙을 유지.
- 익명 직원 인증 활성화. reCAPTCHA Enterprise App Check는 예정 호스팅 도메인 두 곳에 제한하여 등록 완료.
- **관리자 계정 생성은 승인 대기 중**. 준비한 계정은 `manager@accommodation-as.invalid`, UID는 `accommodation-manager`, 권한은 `accommodationAdmin: true`. 비밀번호는 최초 요청한 값으로 Firebase 인증에만 저장합니다. 메일 수신용 주소가 아니라 로그인 식별자입니다.
- 관리자 계정·이메일/비밀번호 인증 제공자 활성화는 자동 승인 검토에서 차단되어 실행하지 못했습니다. 기존 permit 발송 계정에 새 DB 권한을 주는 작업은 최종 방식에서 필요 없어졌으므로 진행하지 않습니다.
- Hosting·Firestore 규칙은 미배포. 실제 휴대폰의 전화·문자 앱 동작은 배포 이후 각 기기에서 확인해야 합니다.

## 미리보기

`index.html?preview=1`로 열면 33개 기본 데이터와 관리자 관리 화면을 확인할 수 있습니다. 변경은 이 탭 메모리에만 있고 새로고침하면 사라집니다. 숙소 데이터를 localStorage에 저장하지 않습니다.

일반 주소는 실제 Firebase 연결용입니다. 관리자 계정 준비와 규칙·Hosting 배포 전에는 운영할 수 없습니다.

## 비용과 공개 범위

별도 문자 서버나 고정 IP 유지비가 없습니다. Firebase는 무료 Spark 할당량 안에서 사용하며, 무제한 사용을 의미하지는 않습니다. 문자 앱의 실제 전송 비용은 본인 통신사 요금제에 따릅니다.

직원 화면은 링크 방문자가 볼 수 있는 구성입니다. 익명 인증과 App Check는 직원 신원 확인 수단이 아닙니다. 기본 연락처는 미리보기를 위해 HTML에도 포함되어 있습니다.

## 파일

- `index.html`: 화면·기본 데이터·Firebase 웹 SDK 연결을 포함한 단일 페이지.
- `firestore.rules`: 읽기 권한, 관리자 변경, 필드 검증, 2시간 권한, 변경 revision 검사.
- `firebase.json`, `.firebaserc`: 추후 승인된 Hosting·Firestore 규칙 배포 설정.
- `.gitignore`: 비밀 파일·캐시 제외.

배포 명령은 사용자의 별도 배포 승인 후에만 실행합니다. 이 작업에서는 배포하지 않았습니다.
