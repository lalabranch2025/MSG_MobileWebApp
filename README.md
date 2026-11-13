# SportVerse

스포츠 팬이 닉네임만으로 같은 3D 광장에 들어와 걷고, 대화하고, 함께 응원하는 웹 앱입니다. 첫 월드는 선수 입장 터널과 응원석이 있는 풋볼 클럽하우스입니다. 전광판의 포레스트 FC와 코랄 SC는 가상 팀입니다.

## 내 PC에서 실행

Node.js 22.13 이상과 npm이 필요합니다. 개발·검증에는 Node.js 24를 사용했습니다. 터미널에서 이 README가 있는 폴더를 열고 실행하세요.

```sh
npm ci
npm run dev
```

[스포츠 라운지 열기](http://127.0.0.1:5173). 닉네임을 정하고 **라운지 입장**을 누르면 아바타 뒤에서 선수 터널 출구가 보입니다. W 또는 ↑를 눌러 두 응원석 사이까지 걸어가세요. 화면에 **전광판 앞 응원 구역**이 보이면 동행과 함께 **응원**을 눌러 두 아바타가 팔을 들어 올리는 모습을 볼 수 있습니다. 터치 화면에서는 광장 왼쪽 아래의 방향 버튼을 사용합니다. 카메라 버튼을 누르면 광장 전경으로 전환됩니다.

상대 화면을 확인하려면 시크릿 창을 열고 같은 주소에 다른 닉네임으로 입장하세요. 실행한 터미널에서 Ctrl+C를 누르면 서버가 종료됩니다. 브라우저의 그래픽 가속과 WebGL 2가 필요합니다.

## 구성과 실행 명령

React·TypeScript·Vite 클라이언트에서 Three.js, React Three Fiber, Drei로 월드를 그립니다. Node.js·Socket.IO 서버가 참여자와 위치를 관리합니다. 설치와 실행은 루트의 npm 하나로 관리합니다.

터널과 응원석의 원본 모델은 [north-end.glb](client/public/models/north-end.glb)입니다. Blender에서 열어 편집할 수 있습니다. 코드로 형태를 수정할 때는 [모델 생성기](scripts/build-stands.mjs)와 [공유 충돌 범위](shared/movement.ts)를 맞춘 뒤 루트에서 `node --import tsx scripts/build-stands.mjs`로 GLB를 다시 생성합니다.

| 명령 | 용도 |
| --- | --- |
| `npm run dev` | 웹(5173)과 실시간 서버(3001) 동시 실행 |
| `npm run dev:client` / `npm run dev:server` | 각각의 개발 서버 실행 |
| `npm test` | Vitest로 서버 동작과 입력 검증 테스트 |
| `npm run build` | TypeScript 검사, 웹·서버 배포 파일 생성 |
| `npm start` | 빌드된 웹·서버를 한 프로세스에서 제공. 기본 주소는 [127.0.0.1:3001](http://127.0.0.1:3001) |
| `npm run test:e2e` | 빌드된 앱을 임시 포트 4317에서 실행해 Playwright 시나리오 검증 |

브라우저 테스트를 처음 실행할 때는 프로젝트 폴더에서 다음 순서로 진행합니다.

```sh
npx playwright install chromium
npm run build
npm run test:e2e
```

이미 설치한 Chrome을 사용할 때는 환경 변수 `PLAYWRIGHT_CHROMIUM_EXECUTABLE`에 실행 파일 경로를 지정할 수 있습니다. 테스트는 독립된 브라우저 컨텍스트를 사용합니다. 모바일 테스트는 터치 입력을 에뮬레이션합니다. 기기별 검증 결과는 [진행표](docs/PROGRESS.md)에서 확인할 수 있습니다.

## 환경 변수와 배포

기본 로컬 실행은 설정 파일 없이 동작합니다. 변경이 필요하면 `.env.example`을 `.env`로 복사합니다. `HOST`는 Node가 요청을 받을 주소, `PORT`는 서버 포트입니다. 같은 Wi-Fi의 폰에서 확인할 때는 `HOST=0.0.0.0`으로 설정하고 `npm run build`, `npm start`를 실행한 뒤 휴대폰에서 `http://PC의-LAN-IP:3001`을 엽니다. PC의 방화벽에서 해당 포트의 사설 네트워크 접속을 허용해야 할 수 있습니다.

1. 장시간 연결과 WebSocket을 지원하는 Node 웹 서비스 하나를 준비합니다. 빌드 단계에 개발 의존성도 설치합니다. 빌드 명령은 `npm ci --include=dev && npm run build`, 실행 명령은 `npm start`입니다.
2. `HOST=0.0.0.0`과 호스팅 서비스에서 제공하는 `PORT`를 사용합니다. 상태 확인 경로는 `/health`입니다. 클라이언트 산출물은 `client/dist/`, 서버와 공통 모듈은 `dist/`에 생성됩니다. 프로젝트 루트에서 실행합니다.
3. HTTPS를 적용하고 역방향 프록시에서 원래 Host 헤더 및 `/socket.io/`의 WebSocket 업그레이드와 HTTP 폴링을 전달합니다. 같은 도메인이면 브라우저가 현재 주소로 연결합니다. 프록시가 Host를 바꾸거나 클라이언트·서버를 따로 배포하면 `CLIENT_ORIGIN`에 정확한 웹 출처를 설정합니다. 분리 배포할 때에는 웹 빌드 전에 `VITE_SERVER_URL`을 HTTPS 서버 주소로 설정합니다. `VITE_` 값은 공개됩니다.
4. 초대 테스트에서 두 기기로 입장·이동·채팅·퇴장을 확인하고 서버 재시작 후 재입장도 점검합니다.

**호스팅 선택** · 2026-11-12 확인. 초대 테스트는 무료 Render Web Service를 우선 검토할 수 있습니다. WebSocket을 지원하고 15분간 트래픽이 없으면 잠들어 다음 접속 시 기동 시간이 걸립니다. 상시 운영을 검토할 때 Railway Hobby는 월 기본 5달러에 같은 금액의 사용량이 포함되며 초과분은 별도입니다. 공개 시점에 예상 사용 시간과 트래픽으로 비용을 다시 확인하세요. [Render 무료 한도](https://render.com/docs/free) · [Render WebSocket](https://render.com/docs/websocket) · [Railway 요금](https://docs.railway.com/pricing/plans)

## 서버 재시작과 공개 채팅 운영

참여자와 위치는 서버 메모리에 있습니다. 재시작하거나 연결이 끊어지면 이전 세션이 사라지고 열린 탭이 같은 닉네임으로 다시 입장을 시도합니다. 재입장 시 새 아바타 ID와 시작 위치를 받습니다. 채팅은 현재 방에 전달하며 서버에 이력을 저장하지 않습니다. 탭을 새로 열거나 퇴장하면 그 탭의 대화 목록이 초기화됩니다.

공개 전에는 운영자가 관리할 신고 연락처를 안내 화면에 표시하고, 신고에 필요한 월드명·시각·닉네임·해당 메시지를 안내하세요. 초대 테스트에서 문제가 발생하면 운영자에게 해당 정보를 전달하고, 반복될 경우 초대 접속을 일시 제한합니다. 게스트는 닉네임을 바꿀 수 있어 닉네임만으로 영구 차단하기 어렵습니다. 현재 앱에는 신고함·관리자 강퇴 화면이 없습니다.

프로젝트 범위는 [PROJECT](docs/PROJECT.md), 검증 결과와 다음 작업은 [PROGRESS](docs/PROGRESS.md), 코드 변경 규칙은 [AGENTS](AGENTS.md)에 있습니다.
