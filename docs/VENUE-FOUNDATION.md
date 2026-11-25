# 집관 장소 1단계: 공통 기반 기술 설계

2026-11-23 · 1단계 구현 완료(하위 단계 1~5) · 기준 커밋 `23f38e9` · 브랜치 `feature/venue-foundation`, 작업 폴더 `sportverse-venue`

기획: [치킨집·펍 집관 맵 기획](../../reports/치킨집·펍%20집관%20맵%20기획.md). 결정 사항: 술 표현 없음(A안), 방을 만들 때 장소를 고른다.

## 1. 목표와 범위

치킨집·펍처럼 **실내에서 테이블에 앉아 벽 화면으로 경기를 보는 맵**을 추가할 수 있는 기반을 만든다. 1단계 검증에는 치킨집 배치를 회색 상자 수준으로 쓴다. 외형·NPC·골목은 2~3단계에서 채운다.

**완료 판단** (기획서 4장)
- 두 독립 브라우저가 같은 실내 방에 들어가 서로의 아바타·이동·채팅·퇴장을 본다.
- 두 사람이 같은 의자를 동시에 요청하면 한 명만 앉고, 다른 화면에도 그 결과가 보인다.
- 방장이 고른 데모 경기가 초대 링크·새로고침·재접속에서 유지되고, 벽 화면과 집중 보기가 같은 영상을 재생한다.
- 3인칭 카메라가 벽과 천장을 뚫지 않고, 전경에서는 천장과 앞쪽 벽이 걷혀 실내가 보인다.
- 기존 네 경기장의 입장·이동·좌석·경기일 시험이 그대로 통과한다.

**1단계에 넣지 않는 것**: 가게 외형과 소품, NPC 손님·사장님, 골목·야장, 주문·건배 같은 경기일 콘텐츠, 공개 모임, 펍.

## 2. 지금 엔진에서 확인한 제약

| 위치 | 현재 동작 | 실내 맵에서의 문제 |
| --- | --- | --- |
| `shared/stadiums.ts` `StadiumLayout` | 터널·키오스크·벤치·나무·응원 구역 같은 경기장 부품이 필수 필드 | 실내 맵에도 같은 필드를 채워야 한다. |
| `shared/stadiums.ts` `PLAYABLE_STADIUMS` | 로비 목록이자, `shared/movement.test.ts`가 "좌석 3,000개 이상, 터널, 게이트 기둥 2개"를 가정하고 순회하는 목록 | 실내 맵을 넣으면 기존 시험이 깨진다. |
| `client/src/world/CameraRig.tsx` `cameraObstacles` | 터널 벽·천장, 키오스크, 벤치, 나무, 관중석을 카메라 장애물로 만든다. | 실내 벽·천장·가구가 장애물에 없다. |
| `CameraRig.tsx` 전경 | 경기장은 `pitch` 크기로, North End는 고정 값으로 화면을 맞춘다. | 실내 크기에 맞는 전경 틀이 없고, 천장에 가려 안이 보이지 않는다. |
| `CameraRig.tsx` `screenCenter` | 깊이가 없는 화면은 +z 방향을 바라본다고 가정한다. | 벽 화면을 북쪽 벽(-z)에 두면 그대로 쓸 수 있다. |
| `server/src/lounge.ts` 방 생성 | `matchId: stadium.matchId`로 경기가 장소에 고정된다. | 집관 장소는 특정 구단의 홈이 아니다. |
| `client/src/App.tsx`, `useMatchPlayback.ts` | 이미 `room.matchId`로 경기와 영상을 고른다. | 서버와 로비만 바꾸면 된다. |
| `shared/voice.ts` | 2m 안 음량 1, 4m 밖 0, 그 사이는 선형 감소 | 테이블 간격으로 대화 그룹을 나눌 수 있다. |
| `client/src/WatchStage.tsx` 위치 안내 | 터널·관중석·도시·피치 순으로 이름을 정한다. | 실내 구역 이름을 낼 방법이 없다. |
| `client/src/world/World.tsx` | 안개를 North End와 경기장 두 가지로만 정한다. | 실내 크기에 맞는 값이 필요하다. |

## 3. 설계

### 3.1 장소 종류

`StadiumDefinition`에 종류와 표시 문구를 더한다. 타입 이름은 바꾸지 않는다(변경 범위를 줄이기 위해).

```ts
export interface StadiumDefinition {
  id: string; name: string;
  kind: 'stadium' | 'venue';
  /** 로비·상단에 쓰는 한 줄. 없으면 "<구단> 홈 구장" */
  tagline?: string;
  clubId?: string;          // 집관 장소는 없음. getClub(undefined)는 중립 표시를 돌려준다.
  matchId: string;          // 집관 장소에서는 기본 경기
  pitch: { length: number; width: number }; // 집관 장소는 실내 바닥 크기
  layout: StadiumLayout;
}
export const PLAYABLE_STADIUMS = STADIUMS.filter(s => s.kind === 'stadium' && s.id !== 'north-end');
export const VENUES = STADIUMS.filter(s => s.kind === 'venue');
```

- 기존 다섯 항목에는 `kind: 'stadium'`을 붙인다. `PLAYABLE_STADIUMS`의 내용은 지금과 같다.
- `getStadium`, `STADIUM_BY_ID`는 집관 장소도 찾는다. 서버의 방 생성·초대 조회가 그대로 동작한다.
- `isMatchdayStadium`은 1단계에서 집관 장소를 포함하지 않는다. 공개 모임과 경기일 이벤트는 4단계에서 연다.

### 3.2 실내 배치 형식

새 파일 `shared/venues.ts`에 실내 명세와, 명세에서 `StadiumLayout`을 만드는 `venueLayout()`을 둔다.

```ts
export interface VenueRect { minX: number; maxX: number; minZ: number; maxZ: number }
export interface VenueFurniture { id: string; x: number; z: number; width: number; depth: number; height: number }
export interface VenueTable { id: string; label: string; x: number; z: number; seats: 2 | 4 | 6 }
export interface VenueZone extends VenueRect { label: string }
export interface IndoorSpec {
  room: VenueRect;             // 벽 안쪽 면 기준
  wall: number;                // 벽 두께
  ceilingY: number;
  door: { x: number; width: number; height: number }; // 남쪽(+z) 벽의 문
  screen: { x: number; width: number; height: number; centerY: number }; // 북쪽(-z) 벽
  sideScreens: readonly { x: number; z: number; yaw: number; width: number; height: number; y: number }[];
  furniture: readonly VenueFurniture[];
  tables: readonly VenueTable[];
  zones: readonly VenueZone[];
}
```

**좌표 규칙**: 경기장과 같은 방향을 쓴다. 화면은 북쪽 벽(최소 z)에서 +z를 바라보고, 문은 남쪽 벽(z = `room.maxZ`)에 있다. 일반 입장은 문 안쪽에서 북쪽(yaw = π)을 보고 시작한다. 서버의 기존 시작 방향 계산을 그대로 쓴다.

`venueLayout(spec)`이 채우는 값:

| 필드 | 값 |
| --- | --- |
| `insideGround` | 벽 안쪽에서 아바타 반지름(0.33)만큼 줄인 사각형 ∪ 문 통로 |
| `obstacles` | 가구 사각형, 테이블 묶음(테이블과 의자를 합친 바닥 면적) |
| `seats` | 테이블마다 의자 2·4·6개. `y = 0.48`, `floorY = 0`, `tableId` |
| `board` | 북쪽 벽 화면. `depth` 없음 |
| `tunnel` | 문 통로(폭 = 문 폭, 길이 = 벽 두께, 높이 = 문 높이). `insideTunnel`은 문 안 |
| `spawnPosition` | 문 안쪽 1m 앞의 두 줄 배치 |
| `terraceSpawn` | '바로 관람'용. 첫 테이블 옆 통로의 12자리, 서로 0.78m 이상 |
| `cheerStands`, `benches`, `trees`, `treeTrunks` | 빈 배열 |
| `stand`, `kiosk`, `cheerZone` | 넓이 0 |
| `worldLimits` | 실내 사각형. 3단계에서 `outdoor`(골목)가 있으면 그 사각형까지 넓힌다 |
| 새 필드 `indoor` | 원래 명세. 카메라·장면이 읽는다 |
| 새 필드 `overview` | 전경 카메라의 중심·방향·폭 |
| 새 필드 `locationAt(x, z)` | 구역 이름. 테이블 근처면 "3번 테이블" |

`indoor`, `overview`, `locationAt`은 `StadiumLayout`의 선택 필드로 추가한다. 경기장 배치는 바뀌지 않는다.

테이블 묶음을 장애물로 두면 의자 사이로 끼어드는 일이 없고, 착석은 기존처럼 3.6m 안에서 의자를 누르면 된다. 통로 폭은 1.0m 이상으로 둔다(아바타 지름 0.66m).

### 3.3 좌석과 대화 그룹

`Seat`에 `tableId?: string`을 더한다. 경기장 좌석에는 없다. 4인 테이블(1.2×0.8m)의 의자는 테이블 중심에서 x ±0.45, z ±0.75에 둔다.

- 같은 테이블의 의자 사이 거리는 최대 1.75m로 음량이 1이다.
- 다른 테이블의 가장 가까운 의자 사이는 **3.5m 이상**으로 둔다. 음량은 0.25 이하가 된다. 열 방향 간격은 4.5m, 행 방향은 5.0m이다.
- 서버의 점유 검사·착석 자세·음성 높이(`voiceHeight`)는 기존 코드를 그대로 쓴다.

부스와 바 의자도 같은 형식이다. 부스 하나, 바 하나를 각각 하나의 테이블로 본다(5단계).

### 3.4 1단계 검증용 치킨집 배치

| 항목 | 값 |
| --- | --- |
| 실내 | x −8~8, z −10~0 (16×10m), 벽 0.2m, 천장 3.0m |
| 문 | x 1.55, 폭 1.6m, 높이 2.3m |
| 메인 화면 | x 0, 16:9 폭 4.27m·높이 2.4m, 중심 높이 1.75m (위 끝 2.95m, 천장 아래) |
| 보조 TV | 서쪽 벽 x −7.85, z −4.5, 동쪽을 바라봄 |
| 테이블 6개 | 열 x −5.2 / −0.7 / 3.8, 행 z −7.0 / −2.0. 4인석 → 24석. 테이블 묶음(의자 포함) 1.6×2.2m |
| 카운터 | x 5.8~7.8, z −8.5~−3.0 |
| 구역 | "메인 화면 앞", "1~6번 테이블", "카운터 앞", "출입문" |

문(x 0.75~2.35)은 둘째·셋째 열 테이블 묶음 사이 통로(x 0.1~3.0)로 바로 이어진다. 그 밖의 통로 폭은 첫째·둘째 열 사이 2.9m, 셋째 열과 카운터 사이 1.2m, 서쪽 벽과 첫째 열 사이 2.0m, 첫 행과 화면 벽 사이 1.9m이다. 메인 화면에서 첫 행 의자까지 2~3m로 가깝다. 2단계 외형 작업 때 실제로 앉아 보고 조정한다.

### 3.5 화면

- 벽 화면은 `client/src/world/venues/WallScreen.tsx`로 만든다. `VideoTexture` 하나를 메인 화면과 보조 TV가 함께 쓴다. 데모 영상 안에 점수판이 있으므로 별도 점수 띠는 두지 않는다.
- 화면을 북쪽 벽에 두므로 `CameraRig`의 `screenCenter`(깊이 없는 화면은 +z를 바라봄)와 카메라 장애물 처리를 바꾸지 않아도 된다.
- 집중 보기는 기존과 같은 HTML 비디오를 쓴다.

### 3.6 카메라

1. **실내 장애물**: `cameraObstacles(layout)`에서 `layout.indoor`가 있으면 경기장 부품 대신 실내 부품으로 만든다.
   - 네 벽: 문 부분을 뺀 바닥~천장 상자
   - 천장: `ceilingY` 위의 얇은 상자
   - 문 위 인방, 가구(높이 포함), 화면
   - 테이블 묶음은 테이블 높이(0.75m)까지만 막아 카메라가 테이블 위로는 지나가게 한다.
2. **3인칭**: 기존 광선 검사로 벽과 천장에서 팔이 짧아진다. 짧아질 때 카메라를 올리는 보정(`2.83 + seatOffset`)은 천장 3.0m 아래다. 그래도 답답하면 `indoor.cameraArm` 배율(예 0.8)을 추가한다. 실제 화면을 보고 정한다.
3. **전경 틀**: `layout.overview`가 있으면 그 중심·방향·폭을 쓴다. 치킨집은 중심 (0, 1.5, −5), 방향 (13, 17, 22), 폭 24×18이다. 입장 전 미리보기도 같은 틀을 쓴다.
4. **단면 보기**: 실내 장면 컴포넌트가 매 프레임 카메라 종류를 확인한다. 직교 카메라(전경·미리보기)일 때는 천장, 그리고 카메라 쪽(+x·+z) 벽을 숨긴다. 원근 카메라(3인칭·1인칭)일 때는 모두 보인다. `LoungeProps`에 값을 추가하지 않아도 된다.

### 3.7 장소와 경기 선택

- `shared/protocol.ts`: `JoinRequest.matchId?: string`
- `shared/venues.ts`: `VENUE_MATCH_IDS = ['anfield-demo', 'tottenham-demo', 'old-trafford-demo', 'emirates-demo']`
- 서버 방 생성:
  - 집관 장소이면 `matchId`가 목록에 있어야 한다. 없으면 기본 경기를 쓰고, 목록 밖 값이면 안내 후 거절한다.
  - 경기장이면 `matchId`가 없거나 그 구장의 경기여야 한다. 다르면 거절한다(기존 흐름 보존).
  - 초대·재접속은 저장된 `room.matchId`를 쓴다(변경 없음).
- 로비(`RoomPanels.tsx`):
  - "홈 구장" 대신 **"어디서 볼까요?"** 아래에 "경기장"과 "집관 장소" 두 묶음을 둔다. 입력 이름 `stadium`과 값은 유지해 기존 시험과 호환한다.
  - 집관 장소를 고르면 **"어떤 경기를 볼까요?"** 선택지 4개(홈 vs 원정, 구장 이름)가 나타난다.
- `useLounge.ts`: 고른 경기를 상태로 두고 `join`에 보낸다. 입장 전 미리보기도 고른 경기를 보여 준다.
- `App.tsx`: 상단 문구를 `tagline ?? "<구단> 홈 구장"`으로 바꾼다. 경기는 `room.matchId ?? 고른 경기 ?? stadium.matchId`로 정한다.

### 3.8 위치 안내와 그 밖의 연결

- `WatchStage.tsx`: `layout.locationAt?.(x, z)`를 가장 먼저 확인한다. 집관 장소에서는 '선수 입장 터널' 대신 '출입문'이 나온다.
- `World.tsx`: 집관 장소의 안개는 가까이 40, 멀리 140으로 둔다. 공·골대·도시 광장 표식은 배치에 해당 필드가 없어 그려지지 않는다.
- `client/src/world/Lounge.tsx`: `chicken-shop` → `venues/ChickenShop.tsx`를 지연 로딩한다.
- 의자 그리기: `ClubStadium.tsx`의 `BowlSeats`에서 인스턴스 배치·클릭 착석 부분을 `world/SeatInstances.tsx`로 떼어 내 경기장과 실내가 함께 쓴다. 경기장의 의자 색칠 규칙은 경기장 쪽에 남긴다.

## 4. 파일별 변경

| 파일 | 변경 |
| --- | --- |
| `shared/stadiums.ts` | `kind`, `tagline`, 선택적 `clubId`, `StadiumLayout`의 `indoor`·`overview`·`locationAt`, `VENUES`, 치킨집 등록 |
| `shared/venues.ts` (새 파일) | 실내 명세 타입, `venueLayout()`, `VENUE_MATCH_IDS` |
| `shared/chickenShop.ts` (새 파일) | 3.4의 배치 값 |
| `shared/seats.ts`, `shared/clubs.ts` | `Seat.tableId`, `getClub(id?)` |
| `shared/protocol.ts` | `JoinRequest.matchId` |
| `server/src/lounge.ts` | 경기 선택 검증 |
| `client/src/world/CameraRig.tsx` | 실내 장애물, 전경 틀 |
| `client/src/world/SeatInstances.tsx` (새 파일), `stadiums/ClubStadium.tsx` | 의자 인스턴스 공용화 |
| `client/src/world/venues/` (새 폴더) | `VenueShell`(바닥·벽·천장·단면 보기), `WallScreen`, `ChickenShop`(회색 상자) |
| `client/src/world/Lounge.tsx`, `World.tsx` | 지연 로딩, 안개 |
| `client/src/RoomPanels.tsx`, `App.tsx`, `useLounge.ts`, `WatchStage.tsx`, `styles.css` | 장소·경기 선택, 상단 문구, 위치 안내 |
| `client/public/stadiums/chicken-shop-preview.png` | 실제 렌더 캡처 |

## 5. 시험 계획

**단위 시험** `shared/venues.test.ts` (새 파일)
- 모든 일반 입장 위치에서 여섯 테이블 옆 통로를 거쳐 메인 화면 앞까지 걷고 돌아온다.
- 벽·가구·테이블 묶음은 막히고, 문은 통과한다. 긴 이동 한 번으로도 벽을 넘지 못한다.
- 좌석 ID·이름이 겹치지 않는다. 같은 테이블 의자 사이는 2m 이하, 다른 테이블의 가장 가까운 의자 사이는 3.5m 이상이다.
- 통로에서 `nearestAvailableSeat`가 가까운 테이블의 의자를 찾는다. '바로 관람' 12자리는 걸을 수 있고 서로 0.78m 이상 떨어져 있다.
- 기존 `PLAYABLE_STADIUMS`가 네 경기장 그대로다.

**서버 시험** `server/lounge.test.ts`
- 집관 장소에서 고른 경기가 방 정보·초대 조회·재접속에 유지된다.
- 목록 밖 경기를 거절하고, 경기장에서 다른 구장의 경기를 거절한다.
- 실내에서 같은 의자를 두 사람이 동시에 요청하면 한 명만 앉는다.
- 벽을 넘는 이동은 보정된다.

**브라우저 시험** `tests/venue.spec.ts` (새 파일), `tests/stadium-loading.spec.ts`
- 두 브라우저가 치킨집에 입장해 아바타·이동·채팅·착석·퇴장을 서로 본다.
- 고른 경기 영상이 벽 화면과 집중 보기에서 재생된다.
- 전경에서 천장이 숨겨지고 실내가 보인다. 3인칭으로 벽 쪽을 볼 때 카메라가 벽 안쪽에 머문다.
- 초대·새로고침에서 `ChickenShop` 장면만 불러온다.
- 390px 터치 스틱으로 테이블까지 이동한다.

## 6. 진행 순서

하위 단계마다 시험을 통과시키고 커밋한다.

1. **공유 모델**: `kind`·`VENUES`, `venues.ts`, 치킨집 배치, 단위 시험. 화면 변화는 없다.
2. **서버**: 경기 선택 검증, 서버 시험.
3. **장면**: `SeatInstances` 분리(경기장 화면 회귀 확인), `VenueShell`·`WallScreen`·`ChickenShop` 회색 상자.
4. **카메라**: 실내 장애물, 전경 틀, 단면 보기. 화면 캡처로 확인한다.
5. **로비**: 장소·경기 선택, 상단 문구, 위치 안내, 미리보기 이미지, 브라우저 시험, 진행표 기록.

## 7. 열린 질문과 위험

- ~~**실내 3인칭의 답답함**~~ (4번에서 결정): 팔 길이 배율 `cameraArm` 0.65(약 2.7m), 실내 시선 높이 2.05m(경기장 2.72m), 입장 위치를 문에서 2m 안쪽으로 옮겼다. 벽에 붙은 2행 남쪽 좌석에서는 여전히 팔이 짧아져 천장이 화면의 약 3분의 1을 차지한다.
- ~~**문**~~ (3단계에서 결정): 4번에서 열린 문으로 카메라가 건물 밖에 나가는 문제를 발견해 닫힌 문이 보행과 카메라를 함께 막았다. 3단계에서 `doorOpen`과 `outdoor`로 문을 열었다. 보행은 문을 지나 골목으로 이어지고, 카메라는 문 한가운데의 얇은 차단 면에 막혀 항상 아바타 쪽에 머문다. 의자에는 `reachArea`를 두어 벽 너머 의자를 고르지 못하게 했다(서버 검증과 같은 함수).
- **화면과 첫 행의 거리 2~3m**: 3인칭에서 화면이 화면 밖으로 넘칠 수 있다. 3번 장면 작업에서 확인하고, 필요하면 행을 남쪽으로 옮기거나 화면을 줄인다.
- **이름 `StadiumDefinition`**: 집관 장소도 담게 되어 이름과 뜻이 어긋난다. 이번에는 바꾸지 않고, 장소 종류가 더 늘면 별도 작업으로 이름을 정리한다.
- **로비 길이**: 경기장 4곳 + 집관 장소 + 경기 선택으로 모바일 로비가 길어진다. 5번에서 390px 화면을 확인한다.
- **공개 모임**: 1단계 집관 장소에서는 비공개 초대방만 된다. 4단계에서 경기일 기능과 함께 연다.
