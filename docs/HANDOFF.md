# SportVerse 개발 인수인계

같은 PC의 `E:\쿠팡플레이 메타버스\sportverse`를 열면 이전 대화 없이 이어서 개발할 수 있다. [새 창 시작 프롬프트](NEW-CHAT.md)를 복사하고, 기능별 검증 내역은 [진행표](PROGRESS.md)에서 확인한다.

## 어디서 이어갈지

- 진행 중인 작업은 치킨집·펍 집관 장소다. 공통 기반 설계는 [VENUE-FOUNDATION](VENUE-FOUNDATION.md), 브랜치는 `feature/venue-foundation`이고 별도 작업 폴더 `E:\쿠팡플레이 메타버스\sportverse-venue`에서 진행한다. 원래 `sportverse` 폴더는 Codex가 다른 브랜치로 쓰고 있으니 같은 폴더에서 브랜치를 바꾸지 않는다. 1단계(공통 기반), 2단계(치킨집 실내 외형·NPC), 3단계(골목·야장), 4단계(테이블 주문, 쿠팡이츠 모의 같이 시키기와 오토바이 출발, 골 '짠')를 마쳤다. 4단계 설계는 [VENUE-CONTENT](VENUE-CONTENT.md)다. 5단계(펍 맵 The Corner Flag, [PUB](PUB.md))와 6단계(펍 콘텐츠: 바 주문·라운드·하프타임 퀴즈·다트·스카프, [PUB-CONTENT](PUB-CONTENT.md))도 마쳤다. 7단계(경기장 도시의 펍 문, 일행 함께 이동, 측면 TV에 다른 경기, [VENUE-LINK](VENUE-LINK.md))까지 기획의 맵 단계를 모두 마쳤다. 7단계 전에 `main`(Render 배포, 관중 NPC 단계, LED 광고판)을 이 브랜치에 병합했다(`e49da2e`). 남은 것은 기획서 8장의 플레이테스트, 치킨집 우선순위 2 콘텐츠, 그리고 이 브랜치를 `main`에 올리는 PR(사용자 승인 후 push)이다. 진행 안내·관찰표는 `E:\쿠팡플레이 메타버스\reports\치킨집 플레이테스트 진행 안내.md`, 서버는 `scripts\playtest.ps1`(`-Tunnel`은 사용자가 설치·승인한 cloudflared가 있을 때만). 골목 배치는 `shared/chickenShop.ts`의 `outdoor`·야장 테이블·골목 가구, 외형은 `client/src/world/venues/ChickenAlleyGeometry.ts`에 있다. NPC는 Codex의 경기장 직원 NPC 작업과 겹치지 않도록 `client/src/world/venues/`에 따로 두었다. 브라우저 시험은 `E2E_PORT=4327`처럼 다른 포트로 실행한다. 술 표현은 넣지 않기로 결정했다.
- 에미레이츠 작업 브랜치는 `feature/emirates-stadium`이다. `feature/matchday-experience`(경기일 활동·NPC) 위에서 아스널 에미레이츠와 런던 이슬링턴 광장을 추가했다. [에미레이츠 안내](EMIRATES.md), [경기일 경험](MATCHDAY-EXPERIENCE.md). 두 브랜치 모두 `main`에 병합·push하지 않았다.
- 새 구장을 추가할 때는 에미레이츠 커밋을 본보기로 삼는다. 구단(`shared/clubs.ts`)·스탠드 이름(`shared/terraces.ts`)·도시 배치(`shared/<city>District.ts`)·구장(`shared/stadiums.ts`)·경기(`shared/match.ts`)·연출과 경기일(`shared/stadiumAtmosphere.ts`, `shared/matchday.ts`)·장면 모듈(`client/src/world/stadiums/`, `Lounge.tsx`)·영상(`scripts/build-match.py`)·미리보기 이미지·테스트 목록 순서다.
- 이전 성능 작업은 [성능 결과](PERFORMANCE.md), [Docker 실행](DEPLOYMENT.md#docker-운영-이미지)을 따른다. 실기기에서 음성을 확인할 때는 두 기기가 신뢰하는 HTTPS 주소를 사용한다. [음성 테스트](DEPLOYMENT.md#근거리-음성-테스트)
- 새 창에서 `git status -sb`와 `git log -3 --oneline`으로 현재 작업을 확인한다. 구조 정리 전 로컬 `main`은 `94167ad`였다. `docs/SANSA-ANALYSIS.md`는 별도의 미추적 참고 문서다.
- 브라우저·서버 검증 기록은 [진행표](PROGRESS.md)를 따른다. Android·iPhone 실기기 결과와 최대 방 인원은 아직 기록되지 않았다.
- 인계하면서 PC 미리보기와 Wi-Fi 테스트 서버를 종료했다. 다음 공동 테스트 때는 새 방에서 초대 링크를 발급한다. 방은 서버 메모리에 있으므로 이전 방 QR은 재사용할 수 없다.

## 다음 창에서 맡을 작업

| 순서 | 작업 | 완료 판단 |
| --- | --- | --- |
| 1 | [실기기 테스트 #1](https://github.com/Dooogyou/sportverse/issues/1). Android Chrome과 iPhone Safari에서 같은 초대 링크로 입장한다. 두 기기가 준비되면 [README](../README.md)의 Wi-Fi 실행 방법을 사용한다. | 두 닉네임이 보이고, 번갈아 걸으며 점프하고 다른 의자에 앉아 응원할 때 상대 기기에도 반영된다. 가로 집중 보기에서 소리·채팅·자리 복귀도 확인한다. 기종, 브라우저, 통과·실패, 재현 순서를 진행표에 기록한다. |
| 2 | 1·20명 PC/모바일 화면 기준은 [성능 결과](PERFORMANCE.md)에 있다. 동시 접속 수요를 검토할 때 10·40명과 실제 다중 브라우저·음성 조건을 추가한다. | 같은 동작 조건으로 서버 CPU·전송량과 실제 관람 브라우저의 프레임률을 기록한다. 현재 모바일 수치는 PC 화면 에뮬레이션이며 운영 정원이나 실기기 성능 보장이 아니다. |
| 3 | [공개 배포 준비 #2](https://github.com/Dooogyou/sportverse/issues/2). 위 결과를 바탕으로 소규모 초대 운영에 필요한 HTTPS·WebSocket 설정, 재시작 시 방 만료 안내, 신고 접수 경로를 검토한다. | 공개 전에 확인할 항목과 미결정을 기록한다. 실제 배포와 원격 푸시는 사용자 승인 후 진행한다. |

실기기가 없는 날에는 2번을 독립적으로 진행할 수 있다. 두 창에서 동시에 코드를 바꾼다면 같은 게임 커밋에서 별도 브랜치와 Git worktree를 사용한다. 창 하나에서 순서대로 이어갈 때는 현재 체크아웃을 그대로 사용한다.

## 코드와 검증의 출발점

| 작업 대상 | 먼저 볼 파일 |
| --- | --- |
| 키보드·터치 이동, 착석, 집중 보기 | [useLocalMovement.ts](../client/src/player/useLocalMovement.ts), [WatchStage.tsx](../client/src/WatchStage.tsx) |
| 점프·착석 자세, 카메라 | [Avatar.tsx](../client/src/player/Avatar.tsx), [CameraRig.tsx](../client/src/world/CameraRig.tsx) |
| 방별 상태와 서버 검증 | [protocol.ts](../shared/protocol.ts), [lounge.ts](../server/src/lounge.ts), [useLounge.ts](../client/src/useLounge.ts) |
| 두 사용자의 점프·착석 재현 | [jump.spec.ts](../tests/jump.spec.ts), [seating.spec.ts](../tests/seating.spec.ts) |

프로젝트 루트에서 `npm.cmd test`, `npm.cmd run build`, `npm.cmd run test:e2e`로 검증한다. Playwright가 설치된 Chrome을 사용해야 하면 PowerShell에서 `$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`를 지정한다. E2E는 임시 서버를 직접 실행한다. 기능을 마칠 때 [진행표](PROGRESS.md)에 실제 실행 결과를 적고, 다음 창이 시작할 브랜치나 우선순위가 바뀌면 이 문서를 갱신한다.
