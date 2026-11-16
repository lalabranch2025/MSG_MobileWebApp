# SportVerse 개발 인수인계

같은 PC의 `E:\쿠팡플레이 메타버스\sportverse`를 열면 이전 대화 없이 이어서 개발할 수 있다. [새 창 시작 프롬프트](NEW-CHAT.md)를 복사하고, 기능별 검증 내역은 [진행표](PROGRESS.md)에서 확인한다.

## 어디서 이어갈지

- 인수인계 시점의 작업 브랜치는 `feature/flat-jump`, 마지막 **게임 코드** 커밋은 `551acda`다. 이 커밋에 야간 터널, 초대방 공동관람, 드래그 시점, 휠 줌, 좌석 52개와 평지 점프가 모두 포함돼 있다.
- 로컬에서 확인한 `main`은 `94167ad`다. 새 창에서 `git status -sb`와 `git log -3 --oneline`을 확인하고, 최신 게임을 이어갈 때는 `feature/flat-jump`를 기준으로 작업한다. `docs/SANSA-ANALYSIS.md`는 별도의 미추적 참고 문서다.
- 마지막 게임 빌드는 성공했고 Vitest 21건, Playwright 12건이 통과했다. 점프는 Chrome 두 세션에서 PC 키 입력과 모바일 터치 입력 각각에 대해 양쪽 아바타의 이륙과 착지를 확인했다. Android·iPhone 실기기 결과와 최대 방 인원은 아직 기록되지 않았다.
- 인계하면서 PC 미리보기와 Wi-Fi 테스트 서버를 종료했다. 다음 공동 테스트 때는 새 방에서 초대 링크를 발급한다. 방은 서버 메모리에 있으므로 이전 방 QR은 재사용할 수 없다.

## 다음 창에서 맡을 작업

| 순서 | 작업 | 완료 판단 |
| --- | --- | --- |
| 1 | [실기기 테스트 #1](https://github.com/Dooogyou/sportverse/issues/1). Android Chrome과 iPhone Safari에서 같은 초대 링크로 입장한다. 두 기기가 준비되면 [README](../README.md)의 Wi-Fi 실행 방법을 사용한다. | 두 닉네임이 보이고, 번갈아 걸으며 점프하고 다른 의자에 앉아 응원할 때 상대 기기에도 반영된다. 가로 집중 보기에서 소리·채팅·자리 복귀도 확인한다. 기종, 브라우저, 통과·실패, 재현 순서를 진행표에 기록한다. |
| 2 | 동시 접속 수요를 검토할 때 별도 창에서 한 방에 10·20·40명이 모이는 조건을 비교한다. 서버는 이동 시 방 전체 참가자 목록을 전달하고 점프 시에는 이륙 이벤트를 전달한다. | 같은 이동·점프 조건으로 서버 CPU·전송량과 실제 관람 브라우저의 프레임률을 기록한다. 시험 인원은 측정 조건이며 운영 정원은 결과를 보고 결정한다. |
| 3 | [공개 배포 준비 #2](https://github.com/Dooogyou/sportverse/issues/2). 위 결과를 바탕으로 소규모 초대 운영에 필요한 HTTPS·WebSocket 설정, 재시작 시 방 만료 안내, 신고 접수 경로를 검토한다. | 공개 전에 확인할 항목과 미결정을 기록한다. 실제 배포와 원격 푸시는 사용자 승인 후 진행한다. |

실기기가 없는 날에는 2번을 독립적으로 진행할 수 있다. 두 창에서 동시에 코드를 바꾼다면 같은 게임 커밋에서 별도 브랜치와 Git worktree를 사용한다. 창 하나에서 순서대로 이어갈 때는 현재 체크아웃을 그대로 사용한다.

## 코드와 검증의 출발점

| 작업 대상 | 먼저 볼 파일 |
| --- | --- |
| 키보드·터치 입력, 착석, 집중 보기 | [WatchStage.tsx](../client/src/WatchStage.tsx), [World.tsx](../client/src/world/World.tsx) |
| 점프·착석 자세, 카메라 | [Avatar.tsx](../client/src/world/Avatar.tsx), [CameraRig.tsx](../client/src/world/CameraRig.tsx) |
| 방별 상태와 서버 검증 | [protocol.ts](../shared/protocol.ts), [lounge.ts](../server/src/lounge.ts), [useLounge.ts](../client/src/useLounge.ts) |
| 두 사용자의 점프·착석 재현 | [jump.spec.ts](../tests/jump.spec.ts), [seating.spec.ts](../tests/seating.spec.ts) |

프로젝트 루트에서 `npm.cmd test`, `npm.cmd run build`, `npm.cmd run test:e2e`로 검증한다. Playwright가 설치된 Chrome을 사용해야 하면 PowerShell에서 `$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`를 지정한다. E2E는 임시 서버를 직접 실행한다. 기능을 마칠 때 [진행표](PROGRESS.md)에 실제 실행 결과를 적고, 다음 창이 시작할 브랜치나 우선순위가 바뀌면 이 문서를 갱신한다.
