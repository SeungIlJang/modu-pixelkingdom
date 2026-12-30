# 모두의 픽셀왕국1-통일신라 — iOS App Store 준비

- 앱 이름: `모두의 픽셀왕국1-통일신라` (홈 화면 아이콘 아래: `모두의픽국1` = Info.plist `CFBundleDisplayName`)
- Bundle ID: `com.moduseries.pixelkingdom`
- 버전: `1.0 (3)` — iPhone 전용(`TARGETED_DEVICE_FAMILY = 1`), 웹뷰 배경색 `#10151d`
- 기본 언어: 한국어
- 카테고리: 게임 > 전략
- 출시 노트: `첫 출시입니다. 4개 장 24개 싸움터, 무사 17명을 만나 보세요.`
- 개인정보처리방침: `https://seungiljang.github.io/games/pixelkingdom-privacy.html`

## 빌드 구성

App Store 심사용 iOS 빌드는 Android의 OTA 주소를 사용하지 않고 저장소 커밋 `ea0c30ec38397fb55d9135f8a60c7adb1a56a48a`의 게임 파일을 앱 안에 포함합니다.

- Capacitor iOS 프로젝트: `native-ios/ios/App/App.xcodeproj`
- 재현 가능한 번들 생성: `cd native-ios && npm run bundle`
- 동기화: `cd native-ios && npm run sync`
- 서명 없는 Release 컴파일: `cd native-ios && npm run build:sim`
- provenance: `ios-web/provenance.json`

## 확인 상태

- 지도 24개 검증 통과
- 자동 플레이 보통 난이도 24/24 승리
- 로컬 JavaScript 18개 파싱 통과
- iOS Release 시뮬레이터 빌드 통과
- unsigned generic iOS archive 생성 완료
- App Store Connect 업로드: 빌드 2 업로드 완료(2026-12-29), 버전 1.0에 연결
- 스크린샷: `store/ios-6.3/` 6장(2622×1206) 등록
- 연령 등급·카테고리(전략)·무료 가격·판매 지역(한국)·심사 연락처·개인정보처리방침 URL 입력 완료
- 심사 제출: 2026-12-29 버전 1.0 (2) 제출, 상태 "심사 대기 중". 개인정보 답변은 "데이터 수집 안 함"으로 게시
- 반려: 2026-12-29 12:15 가이드라인 2.1(정보 필요) — 실제 기기 화면 녹화와 앱 설명 요청. 설명 7개 항목은 심사 메모에 기재함
- 이름 변경: 빌드 3 업로드(2026-12-29), App Store Connect 앱 이름·설명·첫 스크린샷 갱신
- 2026-12-30 (iPhone 실기 확인 후 수정, App Store 업로드 전): 앱 아이콘을 게임 무사 그림으로 교체(`npm run icons`), 화면 방향 설정(자동·가로·세로, `@capacitor/screen-orientation`), 가로 폰 배치 개편, `contentInset: never`(안전 영역 여백 중복 제거). `npx cap sync` 는 Node 22 이상이 필요
- 2026-12-30: 빌드 1.0 (4) 업로드·처리 완료, 버전 1.0에 연결(빌드 3 대체). 심사 재제출은 하지 않음
- 2026-12-30: 빌드 1.0 (5) — 최신 main(영웅·일기토 포함) 기준으로 다시 빌드해 업로드. 빌드 4는 12-29 소스 기준이라 대체
