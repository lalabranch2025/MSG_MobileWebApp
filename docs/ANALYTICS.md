# 이용 분석

메타버스 화면은 `<canvas>` 하나에 그려지기 때문에, GTM을 페이지에 넣기만 하면 클릭·스크롤 같은 자동 수집이 3D 안의 행동을 보지 못한다. 그래서 게임 코드가 행동이 일어난 자리에서 이벤트를 직접 남긴다. 같은 이벤트 이름을 두 곳에서 쓴다.

| 갈래 | 남는 곳 | 무엇을 뜻하나 | 켜는 조건 |
| --- | --- | --- | --- |
| 브라우저 | `window.dataLayer` → GTM → GA4 등 | 팬이 **시도한** 행동(버튼을 누름) | 빌드할 때 `VITE_GTM_ID`가 있을 때만 GTM을 불러온다 |
| 서버 | 표준 출력의 JSON 한 줄 | 서버가 **승인한** 행동(속도 제한·검증 통과) | `ANALYTICS_LOG=stdout`일 때만 기록한다 |

두 설정이 모두 비어 있는 지금 상태에서는 이벤트가 브라우저 탭 안의 `dataLayer` 배열에만 쌓이고 밖으로 나가지 않는다.

## 측정 목적

1. **공간**: 팬이 구장 안팎의 어느 구역에 얼마나 머무는가. 콘텐츠를 어디에 더 둘지 정하는 근거로 쓴다.
2. **함께 보기**: 응원·채팅·근거리 음성·간식 나눔·입장 의식을 얼마나 쓰는가.
3. **유입과 재방문**: 초대 링크로 들어온 비율, 끊긴 뒤 같은 아바타로 돌아온 비율.

## 수집 범위

| 수집한다 | 수집하지 않는다 |
| --- | --- |
| 이벤트 이름, 구장 ID, 구역 이름(아래 표), 머문 시간(ms) | 닉네임, 채팅 내용, 음성 |
| 응원 종류, 장착 소품, 응원 팀, 간식 종류, 경기일 단계 | 좌표(x·z)와 시선 방향 |
| 서버만: 무작위 방 ID와 참가자 ID, 서버 시각 | IP 주소, 브라우저 정보(서버 로그) |

참가자 ID는 입장할 때 서버가 만드는 무작위 값이며 브라우저 이벤트에는 넣지 않는다. GA4가 자체 쿠키로 붙이는 식별자는 동의 설정을 따른다(아래 "켜기 전에 할 일").

## 이벤트

| 이벤트 | 뜻 | 추가 값 | 브라우저 | 서버 |
| --- | --- | --- | --- | --- |
| `stadium_select` | 입장 전 구장 고르기 | `stadium_id` | ○ | |
| `room_join` | 관람방 입장 | `invited`, `returning`, `visibility`, `mood` (서버는 `created`, `direct`, `access`도. 경기장↔펍 짝 방으로 옮겨 온 입장이면 `travelled`: `pub`·`stadium`) | ○ | ○ |
| `room_leave` | 관람방 퇴장 | `session_ms` (서버는 `reason`: `leave`·`disconnect`. 짝 방으로 옮길 때도 `leave`) | ○ | ○ |
| `zone_enter` / `zone_exit` | 구역 들어감·나옴 | `zone`, 나올 때 `dwell_ms` | ○ | ○ |
| `chat_send` | 채팅 보내기(내용 없음) | | ○ | ○ |
| `emote` | 손 흔들기·응원·하트 | `emote` | ○ | ○ |
| `jump`, `seat_sit`, `seat_stand` | 점프, 앉기, 일어서기 | | ○ | ○ |
| `equip` | 팀 소품·응원도구 장착 | `item` (`none`은 벗기) | ○ | ○ |
| `team_select` | 응원 팀 고르기 | `club_id` | ○ | ○ |
| `locker_open` / `locker_save` | 내 곰 꾸미기 창 열기·완료 | `where`(`entry` 입장 화면·`room` 관람방), 완료 때 `club_id`·`item`·`fur`·`hat` | ○ | |
| `look_select` | 관람방 안에서 털색·모자 바꾸기 | `fur`, `hat` | ○ | ○ |
| `snack_take` / `snack_give` | 가상 간식 받기·건네기 | `snack` | ○ | ○ |
| `stall_open` / `stall_step` / `stall_handoff` | 광장 푸드트럭·굿즈 가판대와 치킨집(테이블 벨·계산대·골목 리어카)·펍(펍 창·바·굿즈 선반)의 주문 창 열기, 각 단계 도달, 쿠팡이츠·쿠팡으로 넘기기(시연) | `stall`(`truck` 음식·`stall` 굿즈), `place`(구장·집관 장소 ID), 단계 때 `step`(1~5)·`item`, 넘길 때 `item`·`quantity`·`value`(예시 금액). 마킹 이름·번호는 보내지 않음 | ○ | |
| `teleport` | 경기일 안내 카드로 광장 장소에 바로 가기(걸어서 가기를 고른 안내는 기록하지 않음) | `target`(`truck`·`stall`·`food` 카페·`shop` 클럽 스토어·`workshop` 팬 제작소·`memory` 수변 포토존). 좌표는 보내지 않음 | ○ | ○ |
| `bak_join` | 하프타임 박터트리기 참가([박터트리기](BAK-GAME.md)) | `side`(`home`·`away`) | | ○ |
| `bak_round` | 박터트리기 한 판이 끝났을 때 그 판 참가자마다 한 줄(하프타임이 끝나 버려진 판은 기록하지 않음) | `round`, `side`, `hits`, `throws`, `outcome`(`win`·`lose`·`draw`), `reason`(`target` 평균 10 도달·`time` 시간 종료), `vs_npc`(상대가 가상 참가자), `participants` | | ○ |
| `ritual` | 입장 의식 참여 | 서버: `started`(새로 시작했는지) | ○ | ○ |
| `phase_change` | 경기일 시연 단계 변경 | `phase` | ○ | ○ |
| `voice_on` / `voice_off` | 근거리 음성 켜기·끄기 | | ○ | ○ |

브라우저 이벤트에는 방 안에 있는 동안 `stadium_id`가 늘 붙는다. 이전 이벤트에만 있던 값(예: `emote`)은 다음 이벤트에서 비워서, GTM 변수에 지난 값이 남지 않게 했다.

## 구역

`shared/analytics.ts`의 `zoneAt`이 구장 배치에서 구역을 정한다. 작은 지점을 큰 구역보다 먼저 검사한다. 구역 경계를 따라 걸을 때 기록이 쏟아지지 않도록, 새 구역에 1초 이상 머물러야 바뀐 것으로 친다. 머문 시간은 다음 구역에 처음 들어선 순간까지로 잰다.

| 구역 | 위치 |
| --- | --- |
| `pitch` | 피치 |
| `stands` | 관중석 계단 |
| `tunnel` | 선수 터널 |
| `photo-spot`, `meet-spot` | 입구 앞 포토존, 친구 만남 광장 |
| `cheer-zone` | 피치 앞 응원 구역 |
| `district-approach`, `-square`, `-left`, `-right`, `-waterfront` | 도시 광장의 진입로, 중앙, 왼쪽·오른쪽 거리, 수변 |
| `memory-spot` | 수변 포토존 |
| `ground` | 그 밖의 바닥 |

## 확인하는 방법

- 주소 뒤에 `?analytics-debug`를 붙이면 이벤트가 개발자 도구 콘솔에 `[analytics]`로 찍힌다.
- 콘솔에서 `dataLayer`를 입력하면 쌓인 이벤트를 볼 수 있다.
- 서버: `ANALYTICS_LOG=stdout npm run dev`로 실행하면 서버 창에 아래와 같은 줄이 나온다.

```json
{"type":"analytics","event":"zone_exit","zone":"stands","dwell_ms":7000,"at":1764000000000,"room_id":"…","stadium_id":"anfield","participant_id":"…"}
```

## GTM 연결

1. GTM 컨테이너를 만들고 ID(`GTM-XXXXXXX`)를 빌드 환경 변수 `VITE_GTM_ID`로 넣는다. Docker 빌드는 `Dockerfile`에 `ARG VITE_GTM_ID=""`를 추가해야 값이 빌드에 들어간다. 지금은 넣지 않았다.
2. GTM에서 변수 → 데이터 영역 변수로 `stadium_id`, `zone`, `dwell_ms`, `emote` 등 필요한 값을 만든다.
3. 트리거 → 맞춤 이벤트로 `zone_exit` 같은 이벤트 이름(여러 개는 정규식 `^(zone_exit|emote|chat_send)$`)을 만든다.
4. 태그 → GA4 이벤트에서 이벤트 이름을 `{{Event}}`로 두고 2번의 변수를 매개변수로 연결한다.
5. GA4에서 `dwell_ms`, `zone` 같은 값을 맞춤 측정기준·측정항목으로 등록해야 보고서에 나온다.

## 켜기 전에 할 일

- **동의 배너**: GTM을 불러올 때 Consent Mode의 기본값을 `denied`로 먼저 보낸다. 쿠키 저장에 동의하는 화면은 아직 없다. 배너를 만들면 동의했을 때 `gtag('consent', 'update', { analytics_storage: 'granted' })`를 보낸다.
- **개인정보 안내**: 위 수집 범위를 처리방침과 입장 화면 안내에 적는다.
- **보관 장소**: 호스팅 로그는 오래 보관하지 않는다. 기간을 두고 모으려면 BigQuery 같은 저장소로 옮길 방법을 정한다.
- **광고 노출**: 광고판이 화면에 얼마나 보였는지는 [광고 노출 측정](AD-EXPOSURE.md)이 목적·범위를 따로 정하고 탭 메모리에서만 집계한다. `ad_viewable`은 이 문서의 이벤트 표와 `dataLayer`에 넣지 않았다. 외부로 보내려면 이 표와 `shared/analytics.ts`에 더하고 동의 배너를 먼저 붙인다.
