# SportVerse 개발 지침

## 목표와 범위

한 명의 운영자가 관리할 수 있는 작은 스포츠 소셜 월드를 개발한다. 닉네임 입장, 보행, 동시 접속, 채팅, 짧은 응원 표현이 핵심이다. 합의된 범위와 보류 기능은 [PROJECT](docs/PROJECT.md)에 있다.

## 구조

| 위치 | 역할 |
| --- | --- |
| client/src/App.tsx, RoomPanels.tsx, WatchStage.tsx, styles.css | 화면 조립, 입장·초대·채팅, 관람 조작·터치 버튼, 반응형 레이아웃 |
| client/src/world/ | Three.js 경기장, 조명·카메라, 장면 조립 |
| client/src/player/ | 내 이동 입력과 서버 보정, 내 아바타와 다른 참가자의 자세 표현 |
| client/public/models/, scripts/build-stands.mjs | 터널·응원석 GLB와 재생성용 원본 코드 |
| client/src/useLounge.ts | Socket.IO 연결, 재입장, UI 상태 |
| client/src/useProximityVoice.ts, client/src/voice/, server/src/voice.ts, shared/voice.ts | 마이크 수명, WebRTC 음성, 방·거리 검사와 음량 규칙 |
| client/src/useMatchPlayback.ts, shared/match.json | 공통 경기 정의와 방 시각에 맞춘 영상 재생 |
| server/src/ | Node HTTP, 배포 파일 제공, 메모리 월드와 이벤트 검증 |
| shared/protocol.ts, northEnd.ts, movement.ts, seats.ts | 통신 규격, 경기장 배치, 이동·충돌 계산, 좌석 정의 |
| server/, tests/ | Vitest 서버 테스트, Playwright 브라우저 수용 테스트 |
| docs/, .github/ | 구조·진행표·개발 계획, GitHub 이슈 양식 및 자동 검사 |

## 실행과 검증

루트에서 Node 22.13 이상과 npm을 사용한다. 처음에는 `npm ci`, 개발할 때는 `npm run dev`, 검증할 때는 `npm test`와 `npm run build`를 실행한다. 브라우저 흐름을 변경하면 빌드 후 `npm run test:e2e`도 실행한다. 브라우저 설치와 운영 빌드 실행은 [README](README.md)를 따른다.

완료 여부는 변경한 흐름에서 판단한다. 예를 들어 좌석을 바꾸면 두 사람이 같은 자리를 요청했을 때 한 사람만 앉고 다른 화면에도 그 결과가 보여야 한다. 실행한 환경과 통과·실패를 [진행표](docs/PROGRESS.md)에 기록한다. GitHub CI는 `main` 대상 PR 및 `main` 갱신에서 단위·서버 테스트와 빌드를 실행하도록 구성했다.

## 현재 기능과 진행 중인 일

야간 경기장, 초대 관람방, 3D 스크린과 집중 보기, 채팅·응원·이동을 구현했다. 두 보기는 같은 HTML 비디오를 쓰며 방의 경기 시작 시각으로 재생을 맞춘다. 경기 타이밍 변경 시 공유 경기 정의와 생성된 MP4를 함께 검증한다. 기기별 측정 결과와 후속 실기기 점검은 [PROGRESS](docs/PROGRESS.md)를 따른다.

## 변경 원칙

- 기존 사용 흐름을 보존하고 한 번에 한 기능을 변경한다. 중요한 상태 전이와 좌표 규칙에 짧은 설명을 남긴다. 오류는 원인을 확인하고 해당 경로에서 고친 뒤 재검증한다.
- 클라이언트에는 React·TypeScript·Vite·Three.js·React Three Fiber·Drei를, 서버에는 Node·TypeScript·Socket.IO를 쓴다. 새 의존성이나 저장소는 현재 문제에 필요할 때만 추가한다.
- 공간 지형을 바꾸면 `shared/northEnd.ts`의 배치·생성 위치·장애물과 모델을 맞춘다. 이동 계산은 `shared/movement.ts`에서 클라이언트와 서버가 함께 사용한다.
- 의자를 옮길 때는 `shared/seats.ts`의 좌표·좌판 높이·방향도 갱신한다. 서버의 점유 검증과 클라이언트의 착석 자세는 이 목록을 함께 사용한다.
- 이벤트를 변경할 때는 `shared/protocol.ts`, 송신자·수신자, 입력 제한을 함께 확인한다. 사용자 텍스트는 React 텍스트 노드로 표시한다.
- 채팅창과 아바타 말풍선은 서버에서 승인한 같은 메시지를 사용한다. 음성은 양쪽의 직접 참여와 서버 좌표를 기준으로 연결하고, 기기 마이크는 퇴장·연결 단절 시 해제한다.
- 멀티플레이는 두 독립 브라우저에서 서로의 아바타, 이동, 채팅, 퇴장을 확인한다. 구현과 테스트 결과를 분리해 진행표에 남긴다. 실행하지 않은 경로는 미검증으로 표시한다.
- 검증한 중요한 변경을 로컬 Git에 커밋한다. 기능 브랜치를 사용하고 큰 변경을 PR로 검토한다. 원격 저장소를 만들거나 push하기 전에 변경 내용을 설명하고 사용자 승인을 받는다. 원격 저장소는 `sportverse`, Private, 기본 브랜치 `main`이 원칙이다. 진행 상황은 Issues에서 관리한다.
- 비밀값·개인정보·빌드 산출물은 커밋하지 않는다. 기존 프로젝트 자료 참조, 기존 저장소 삭제, 강제 푸시, 외부 배포·가입·결제는 사용자 승인을 따른다.
