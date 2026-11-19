# Docker와 도구 도입 검토

2026-11-19 · 현재 코드, 기존 검증 기록, 공식 문서를 기준으로 검토했다. 운영 빌드를 새로 실행했으며 도구 설치, 컨테이너·서버 실행, 브라우저 부하 측정, 외부 배포는 하지 않았다. 아래 도입 순서와 성능 목표는 제안이며 구현 완료 항목이 아니다. 이용 분석은 콘텐츠 추가 이후로 보류한다.

Docker는 운영 환경을 재현하는 용도로 도입할 가치가 있다. 웹 랙 대응은 브라우저 성능 측정과 렌더링·상태 갱신 개선을 먼저 진행하는 편이 효과적이다. 개발은 기존 npm 실행을 유지하고, 운영용 단일 컨테이너를 준비하는 구성을 권한다. 도구 설치 용량과 방문자가 내려받는 웹 파일의 크기는 구분한다.

**현재 확인한 사실**

| 항목 | 확인 결과 | 해석 |
| --- | --- | --- |
| 실행 구조 | Node 프로세스 하나가 웹 파일·영상·Socket.IO를 제공 | 운영용 이미지 하나로 시작하기 적합 |
| Docker | PC에 Docker CLI 29.9.2가 있음. 저장소에는 Dockerfile·Compose·.dockerignore 없음 | 엔진 실행 가능 여부는 미확인 |
| 새 빌드 | `npm.cmd run build`의 클라이언트·서버 TypeScript 검사와 Vite 빌드 통과 | 기능·실기기 성능을 새로 검증한 것은 아님 |
| 공통 3D JavaScript | 928.22 kB, 빌드 도구의 gzip 계산 254.94 kB | 500 kB 청크 경고가 남음. 이것만으로 낮은 FPS라고 판단할 수 없음 |
| 진입 JavaScript | 330.18 kB, gzip 계산 106.71 kB | 위 3D 파일과 별개이며 전체 페이지 전송량은 아님 |
| 영상 파일 | 구장별 데모 MP4 약 6.1~6.2 MB | 생성 스크립트는 960×540, 24fps, H.264/AAC와 faststart 사용 |
| 과거 성능 기록 | 이전 구장 버전의 UI 1명+이동 봇 19명에서 평균 프레임 시간 9.5~10.4ms | PC Chrome 및 모바일 화면 에뮬레이션 값. 이후 관중석·전광판·공놀이 추가분과 실물 휴대폰 성능을 보장하지 않음 |

빌드의 gzip 숫자는 압축했을 때의 계산값이다. 현재 `server/src/http.ts`는 `sirv(..., { etag: true })`를 사용하며 응답 압축과 해시 파일의 장기 캐시를 명시하지 않는다. 실제 공개 서비스의 압축·캐시는 호스팅/프록시의 응답 헤더로 별도 확인해야 한다. HTML 재검증과 방 API의 `no-store`는 유지해야 한다.

**Docker 도입 범위**

- 운영용 다단계 Dockerfile: 빌드 단계에서 의존성 설치와 TypeScript/Vite 빌드를 하고, 실행 단계에는 `dist/`, `client/dist/`, 실행 의존성과 `package.json`을 포함한다. 빌드 결과를 같은 방식으로 배포·복구하는 것이 목적이다. [Docker 공식 패턴](https://docs.docker.com/build/building/multi-stage/)
- 현재 코드의 `HOST=0.0.0.0`, `/health`, 종료 신호 처리를 활용하고 비루트 계정으로 실행한다. `.env`, `.git`, 로컬 `node_modules`와 테스트 산출물은 빌드 컨텍스트에서 제외한다. 비밀값은 실행 시 전달한다.
- Node 인스턴스는 하나로 시작한다. Compose는 TURN이나 DB처럼 함께 관리할 서비스가 생겼을 때 검토한다.
- Windows의 E: 소스를 Linux 컨테이너에 마운트해 모든 개발을 옮기는 것은 우선하지 않는다. Docker의 WSL 권고는 Linux 파일시스템에 소스를 둘 때 파일 접근이 더 빠르다고 설명한다. 현재 npm 개발과 배포용 Docker를 함께 유지할 수 있다. [Docker WSL 권고](https://docs.docker.com/desktop/features/wsl/best-practices/)
- Docker 이미지와 엔진은 방문자 브라우저로 내려가지 않는다. 다만 같은 PC에서 Docker와 브라우저를 함께 실행하면 자원을 공유하고, 운영 컨테이너의 CPU·메모리 제한이 작으면 서버 응답과 실시간 갱신이 지연될 수 있다.
- 방·참가자·복구 세션·공 상태는 Node 메모리에 있다. 컨테이너 재시작이나 볼륨 추가로 보존되지 않으며, 복제만으로 방이 공유되지 않는다. 다중 인스턴스는 방의 담당 서버와 상태 소유권부터 설계해야 한다. [Socket.IO 다중 노드](https://socket.io/docs/v4/using-multiple-nodes/)

**웹 랙을 줄이기 위해 먼저 측정할 후보**

아래는 코드 구조에 근거한 후보다. 현재 실행의 CPU/GPU 프로파일로 병목을 확정한 결과가 아니다.

| 우선 후보 | 코드 근거 | 개선 검토 |
| --- | --- | --- |
| 참가자별 아바타 그리기 비용 | `client/src/player/Avatar.tsx`에 아바타당 약 24개 메시, `World.tsx`에서 참가자마다 생성 | 공유 재질만으로 draw call이 합쳐지지는 않음. GPU 캡처 후 먼 참가자의 상세도·이름표 제한, 반복 부품 배칭 검토 |
| 카메라의 좌석 탐색 | `CameraRig.tsx`에서 수천 등받이 목록을 매 3인칭 프레임 순회한 뒤 거리 필터와 ray 검사 | 구역·행·열 또는 공간 격자로 가까운 후보만 조회. 보행 충돌은 이미 인접 열만 검사하므로 별개의 경로임 |
| 참가자 목록과 React 갱신 | 서버가 변경된 방의 전체 목록을 최대 약 10Hz 방송하고 `useLounge.ts`가 `setPlayers` 호출 | 좌표와 UI 상태를 분리하고 정적 장면의 불필요한 재렌더를 계측. 공은 이미 ref+보간 구조여서 참고 가능 |
| 가까운 좌석 탐색 | `WatchStage.tsx`에서 호출하는 `nearestAvailableSeat`가 전체 좌석을 순회 | 근처 구역만 조회하거나 필요한 시점으로 계산 빈도 제한 |
| 밀집 음성 | 거리 4 이내 음성 참여자 전원과 쌍별 PeerConnection 생성, 상대 수 제한 없음 | 상대 수 정책과 실제 모바일 비용을 먼저 검증. 많은 사람이 함께 말하는 요구가 생기면 SFU 검토 |
| 품질 자동 조절 | `World.tsx`에서 평균 프레임 시간 42ms 초과 시 DPR 하향 | 30/60fps 목표와 실제 기기 결과에 맞춰 기준 조정. CPU 병목에는 해상도 감소 효과가 제한될 수 있음 |

모두 음성을 켠 20명이 서로 가까이 모인 경우, 현재 구조상 한 명에게 상대 연결 19개, 전체 쌍 연결 190개가 생길 수 있다. 이는 구조상 산술 예시이며 실제 20명 음성 테스트 결과가 아니다. 전체 참가자 목록 방송도 방 인원이 증가하면 총 전송량이 대략 인원수의 제곱에 비례해 늘 수 있다.

이미 적용된 최적화는 유지한다. 수천 좌석의 instancing, 정적 경기장 geometry 병합·재사용, 구장별 지연 로딩, 집중 보기에서 3D 렌더링 정지, DPR 자동 조절이 있다. 여덟 전광판 화면은 비디오와 VideoTexture 하나를 공유한다. 실시간 shadow pass는 켜져 있지 않으므로 그림자 제거를 주요 해결책으로 제안하지 않는다. [R3F 성능 지침](https://r3f.docs.pmnd.rs/advanced/pitfalls) · [R3F 성능 확장](https://r3f.docs.pmnd.rs/advanced/scaling-performance)

**도구 선택 우선순위**

| 시점 | 도구 | 목적과 브라우저 영향 |
| --- | --- | --- |
| 우선 활용 | Chrome DevTools Performance, React Profiler, Spector.js | CPU·React 갱신·WebGL 호출을 개발 중 분석. 상시 운영 코드로 넣지 않으면 방문자 번들에 포함할 필요 없음. 프로파일러를 끈 상태에서도 최종 성능 재확인 |
| 우선 검토 | rollup-plugin-visualizer | Vite 빌드의 큰 모듈·중복 의존성을 확인하는 빌드용 도구. 분석기 자체를 방문자 코드로 배포할 필요 없음 |
| 배포 준비 | Docker | 운영 빌드와 실행 환경을 재현. FPS 개선 도구는 아님 |
| 자체 서버 배포 시 | Caddy 또는 호스팅의 동등 기능 | HTTPS·WebSocket 전달·텍스트 응답 압축. 캐시/CDN 구성은 첫 로딩과 자산 전송에 도움. 이미 호스팅이 제공하면 중복 도입할 필요 없음 |
| 외부 네트워크 음성 운영 시 | coturn 또는 관리형 TURN | 직접 연결이 실패할 때 중계. 현재 발급 코드가 있어 연결 기반은 준비됨. FPS 개선이나 상대 연결 수 감소 기능은 아님 |
| 모델·텍스처 콘텐츠 확대 시 | glTF Transform | 제작·빌드 단계에서 모델 단순화·정리·텍스처 최적화. 현재 경기장 대부분은 코드 생성이므로 당장 기존 구장의 모든 비용을 해결하지는 않음. Meshopt/KTX2 등을 쓰면 로더 호환과 디코더 비용도 검증 |
| 다수 동시 음성 요구 시 | LiveKit 같은 SFU | 송신을 서버로 모아 다중 상대 업로드 부담 완화. 거리별 구독과 음소거를 연동해야 하며 수신·디코딩 비용은 별도 관리 |
| 저장/확장 요구 발생 시 | PostgreSQL, Socket.IO Redis adapter | DB는 계정·투표·보상 결과 보존, Redis adapter는 다중 Node 사이 방송 전달. 고빈도 좌표를 매번 DB에 저장하거나 Redis만으로 메모리 방이 공유된다고 가정하지 않음 |

지금 Kubernetes, 마이크로서비스 분리, 프런트엔드/게임 엔진 전환을 우선할 근거는 확인되지 않았다. 기존 Three.js·React·Socket.IO에서 위 후보를 측정하고 최적화할 여지가 있다. 이용 분석 도구는 사용자 결정대로 콘텐츠 확충 이후 검토한다.

도구 공식 근거: [Chrome Performance](https://developer.chrome.com/docs/devtools/performance/reference) · [React Profiler](https://react.dev/reference/react/Profiler) · [Spector.js](https://github.com/BabylonJS/Spector.js) · [번들 분석기](https://github.com/btd/rollup-plugin-visualizer) · [Caddy 압축](https://caddyserver.com/docs/caddyfile/directives/encode) · [Caddy WebSocket 프록시](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) · [glTF Transform](https://gltf-transform.dev/cli) · [TURN](https://webrtc.org/getting-started/turn-server) · [coturn](https://github.com/coturn/coturn) · [LiveKit SFU](https://docs.livekit.io/reference/internals/livekit-sfu/) · [Socket.IO Redis adapter](https://socket.io/docs/v4/redis-adapter/)

**검증 순서 제안**

1. 최신 운영 빌드에서 기준 기기를 정한다. PC, 실제 Android, 실제 iPhone을 구분하고 브라우저·해상도·DPR·네트워크를 기록한다. 모바일 화면 에뮬레이션을 실제 휴대폰 측정으로 간주하지 않는다.
2. 같은 구장·동선에서 1·10·20·40명 조건을 비교한다. 시험 인원이며 지원 보장 인원이 아니다. 가까이 몰림과 여러 구역 분산, 영상 재생과 카메라 회전·계단 이동을 각각 포함한다.
3. 평균 FPS뿐 아니라 느린 프레임의 분포, draw calls, 긴 JavaScript 작업, JS/GPU 메모리, 첫 조작 가능 시간, 네트워크 전송량과 서버 응답 지연을 본다. 실기기는 10분 이상 사용해 발열 이후에도 확인한다.
4. 음성은 0·2·4·8명이 가까이 모이는 조건부터 별도로 측정한다. 실제 마이크·스피커와 Wi-Fi/모바일 데이터 조합에서 영상·3D를 함께 켠다. 도달 불가능한 연결이 있으면 TURN 경로도 확인한다.
5. PC 60fps, 기준 휴대폰 30fps 이상 유지를 초기 목표로 제안한다. 이는 현재 달성한 성능이나 모든 기기에 대한 약속이 아니다. 저사양 기기의 화질 단계와 허용 가능한 일시적 프레임 저하는 결과를 보고 정한다.
6. 확인된 병목을 한 가지씩 개선하고 같은 조건에서 전후를 비교한다. 배포용 Docker는 별도 환경에서 동일한 입장·재접속·영상·음성 흐름과 서버 부하를 확인한다.

이번 검토에서 실행한 검증은 `npm.cmd run build`뿐이다. 코드 변경이 없어 단위·E2E 테스트는 재실행하지 않았고, 새 FPS 측정도 하지 않았다. 기존 미커밋 파일과 다른 작업의 문서는 변경하지 않았다.
