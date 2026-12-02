# SportVerse 개발 지침

## 목표와 범위

한 명의 운영자가 관리할 수 있는 작은 스포츠 소셜 월드를 개발한다. 닉네임 입장, 보행, 동시 접속, 채팅, 짧은 응원 표현이 핵심이다. 합의된 범위와 보류 기능은 [PROJECT](docs/PROJECT.md)에 있다.

## 구조

| 위치 | 역할 |
| --- | --- |
| client/src/App.tsx, RoomPanels.tsx, WatchStage.tsx, styles.css | 화면 조립, 입장·초대·채팅, 관람 조작·터치 버튼, 반응형 레이아웃 |
| client/src/world/ | 구장별로 불러오는 Three.js 외형, 조명·카메라, 공통 관람 구역과 장면 조립 |
| client/src/player/ | 내 이동 입력과 서버 보정, 내 아바타와 다른 참가자의 자세 표현, Blender 곰 모형에 팀 유니폼 입히기(bearModel.ts), 내 곰 꾸미기 창과 브라우저 저장(AvatarLocker.tsx, avatarPrefs.ts) |
| client/public/models/, scripts/build-stands.mjs | 기존 North End 터널·응원석 GLB와 재생성용 원본 코드 |
| assets/blender/, scripts/build-assets.mjs, scripts/export-layout.mjs | Blender 스크립트로 만드는 모형(의자 등)과 빌드·배치 밑그림 도구. 규칙은 [모형 작업 흐름](docs/ASSET-PIPELINE.md) |
| client/src/useLounge.ts | Socket.IO 연결, 구장 선택·초대방 정보, 재입장, UI 상태 |
| client/src/venue/, shared/venueOrders.ts | 집관 장소 테이블 주문 창·일행 알림·골 순간 건배, 주문 규칙·오토바이 경로 |
| shared/pubGames.ts, server/src/pubGames.ts, client/src/venue/PubPanel.tsx | 펍 활동 규칙·서버 판정(퀴즈 정답은 서버에만)·펍 패널 |
| shared/bakGame.ts, server/src/bakGame.ts, client/src/matchday/BakPanel.tsx, client/src/world/BakRigs.tsx | 하프타임 박터트리기 규칙·서버 판정·박 위치와 던지는 줄·하프타임 장대 충돌, 점수판·던지기 버튼·체험용 쿠폰, 임시 3D 박([박터트리기](docs/BAK-GAME.md)) |
| client/src/useProximityVoice.ts, client/src/voice/, server/src/voice.ts, shared/voice.ts | 마이크 수명, WebRTC 음성, 방·거리 검사와 음량 규칙 |
| client/src/useMatchPlayback.ts, shared/match.ts, shared/match.json | 구장별 데모 경기 정의, 기존 경기 데이터, 방 시각에 맞춘 영상 재생 |
| server/src/ | Node HTTP, 배포 파일·초대방 메타데이터 제공, 구장이 고정된 메모리 관람방과 이벤트 검증 |
| shared/clubs.ts, stadiums.ts, teamKits.ts | 구단·시즌 정보, 구장 정의, 구장별 보행 경계·장애물·입장 위치·좌석·스크린 배치, 구단별 유니폼 색·깃 모양 |
| shared/protocol.ts, northEnd.ts, movement.ts, seats.ts | 통신 규격, 기존 North End 배치, 구장별 배치를 받는 이동·충돌·좌석 검색 |
| shared/analytics.ts, client/src/analytics.ts, server/src/analytics.ts | 행동 이벤트 이름·구역 판정·체류 시간, 브라우저 dataLayer·GTM, 서버 JSON 기록 |
| server/, tests/ | Vitest 서버 테스트, Playwright 브라우저 수용 테스트 |
| docs/, .github/ | 구조·진행표·개발 계획, GitHub 이슈 양식 및 자동 검사 |

## 실행과 검증

루트에서 Node 22.13 이상과 npm을 사용한다. 처음에는 `npm ci`, 개발할 때는 `npm run dev`, 검증할 때는 `npm test`와 `npm run build`를 실행한다. 브라우저 흐름을 변경하면 빌드 후 `npm run test:e2e`도 실행한다. 브라우저 설치와 운영 빌드 실행은 [README](README.md)를 따른다.

완료 여부는 변경한 흐름에서 판단한다. 예를 들어 좌석을 바꾸면 두 사람이 같은 자리를 요청했을 때 한 사람만 앉고 다른 화면에도 그 결과가 보여야 한다. 실행한 환경과 통과·실패를 [진행표](docs/PROGRESS.md)에 기록한다. GitHub CI는 `main` 대상 PR 및 `main` 갱신에서 단위·서버 테스트와 빌드를 실행하도록 구성했다.

## 현재 기능과 진행 중인 일

안필드·토트넘·올드 트래퍼드·에미레이츠 홈 구장과 실내 집관 장소(새벽치킨: 실내 외형·사장님·손님 NPC·골목 야장·테이블 주문·쿠팡이츠 모의 주문·골 순간 건배 / The Corner Flag 펍: 바·부스·다트·벽난로·거리 정원·바텐더 NPC·바 주문·라운드·하프타임 퀴즈·다트 경기·스카프 걸기·측면 TV 다른 경기, 경기장 도시의 펍 문과 일행 함께 이동) 선택, 집관 장소의 경기 선택, 초대 관람방, 3D 스크린과 집중 보기, 채팅·응원·이동을 구현했다. 방을 만들 때 구장과 데모 경기를 정하고 초대·재접속 시 같은 구장을 사용한다. 두 보기는 같은 HTML 비디오를 쓰며 방의 경기 시작 시각으로 재생을 맞춘다. 경기 타이밍 변경 시 공유 경기 정의와 생성된 MP4를 함께 검증한다. 기기별 측정 결과와 후속 실기기 점검은 [PROGRESS](docs/PROGRESS.md)를 따른다.

## 변경 원칙

- 기존 사용 흐름을 보존하고 한 번에 한 기능을 변경한다. 중요한 상태 전이와 좌표 규칙에 짧은 설명을 남긴다. 오류는 원인을 확인하고 해당 경로에서 고친 뒤 재검증한다.
- 클라이언트에는 React·TypeScript·Vite·Three.js·React Three Fiber·Drei를, 서버에는 Node·TypeScript·Socket.IO를 쓴다. 필요한 기능, 개발 효율, 품질과 운영 편의를 기준으로 Docker 등 규모가 큰 도구와 새 의존성·저장소도 선택할 수 있다. 설치 용량이나 도구 규모만으로 배제하지 않는다. 사용자 기기의 로딩·프레임률, 서버 자원과 운영 비용은 별도로 평가한다.
- 이용 분석은 [이용 분석](docs/ANALYTICS.md)의 측정 목적과 수집 범위를 따른다. 이벤트를 늘리거나 바꿀 때는 `shared/analytics.ts`와 그 문서의 표를 함께 고치고, 닉네임·채팅 내용·음성·좌표는 넣지 않는다. 외부 전송(GTM)과 서버 기록은 기본으로 꺼져 있으며, 공개 운영에서 켜기 전에 동의 배너와 개인정보 안내를 먼저 붙인다. 분석을 콘텐츠 개발의 선행 조건으로 삼지 않는다.
- 공간 지형을 바꾸면 `shared/stadiums.ts`에서 선택되는 구장의 배치·입장 위치·장애물과 모델을 맞춘다. 기존 North End의 원본 배치는 `shared/northEnd.ts`에 있다. 이동 계산은 `shared/movement.ts`에서 클라이언트와 서버가 같은 구장 배치를 받아 사용한다.
- 의자를 옮길 때는 해당 구장 배치의 좌표·좌판 높이·방향도 갱신한다. `shared/seats.ts`는 공통 좌석 형식과 검색, 기존 좌석 원본을 제공한다. 서버의 점유 검증과 클라이언트의 착석 자세는 방의 구장에 속한 좌석 목록을 함께 사용한다.
- 이벤트를 변경할 때는 `shared/protocol.ts`, 송신자·수신자, 입력 제한을 함께 확인한다. 사용자 텍스트는 React 텍스트 노드로 표시한다.
- 채팅창과 아바타 말풍선은 서버에서 승인한 같은 메시지를 사용한다. 음성은 양쪽의 직접 참여와 서버 좌표를 기준으로 연결하고, 기기 마이크는 퇴장·연결 단절 시 해제한다.
- 멀티플레이는 두 독립 브라우저에서 서로의 아바타, 이동, 채팅, 퇴장을 확인한다. 구현과 테스트 결과를 분리해 진행표에 남긴다. 실행하지 않은 경로는 미검증으로 표시한다.
- 검증한 중요한 변경을 로컬 Git에 커밋한다. 기능 브랜치를 사용하고 큰 변경을 PR로 검토한다. 원격 저장소를 만들거나 push하기 전에 변경 내용을 설명하고 사용자 승인을 받는다. 원격 저장소는 `lalabranch2025/MSG_MobileWebApp`, 기본 브랜치 `main`을 사용한다. 진행 상황은 Issues에서 관리한다.
- 비밀값·개인정보·빌드 산출물은 커밋하지 않는다. 기존 프로젝트 자료 참조, 기존 저장소 삭제, 강제 푸시, 외부 배포·가입·결제는 사용자 승인을 따른다.
