# Blender 모형 작업 흐름

2026-11-23 · 첫 적용: 경기장 의자

Blender로 만든 모형을 웹으로 옮기는 규칙이다. 모형은 Blender 화면에서 손으로 만들지 않고 저장소 안의 Python 스크립트로 만든다. 그래서 누가 다시 빌드해도 같은 파일이 나오고, 바뀐 내용을 코드 리뷰로 확인할 수 있다. 걷기·충돌·좌석 같은 배치의 기준은 지금처럼 `shared/`의 코드이고, 모형은 그 위에 얹는 외형이다.

## 구성

| 위치 | 역할 |
| --- | --- |
| `assets/blender/assets.json` | 모형 목록. 스크립트, 출력 파일, 메시 이름, 삼각형·용량 예산 |
| `assets/blender/sv_assets.py` | 공용 도구. 좌표 변환, 볼록 부품으로 메시 만들기, 정점 색, GLB 내보내기, 보고서, 배치 밑그림 |
| `assets/blender/props/*.py` | 소품별 생성 스크립트. 첫 소품은 `seat.py` |
| `assets/blender/people/matchday_people.py` | 경기장 직원·가까운 관중 관절 부품·원경 관중 |
| `assets/blender/tools/layout_preview.py` | 배치 밑그림을 위에서 렌더링하고 `.blend`로 저장 |
| `scripts/build-assets.mjs` | Blender를 화면 없이 실행하고, 압축·예산 검사 후 `client/public/models/`에 쓴다 |
| `scripts/export-layout.mjs` | 구장 배치를 JSON으로 내보내 Blender가 같은 좌표에서 작업하게 한다 |
| `client/src/world/modelGeometry.ts` | GLB를 받아 메시를 일반 지오메트리로 바꾼다. 받기 전이나 실패하면 기존 코드 모형을 쓴다 |

## 실행

Blender 5.2 LTS를 설치하고 `.env`에 경로를 적는다(`.env.example` 참고). 모형을 바꿀 때만 필요하다. 커밋한 GLB가 실행 기준이라 CI와 다른 개발 환경에는 Blender가 없어도 된다.

```powershell
npm run build:assets
npm run build:assets -- seat
npm run build:assets -- --check
npm run export:layout -- anfield
```

- `build:assets`: 모든(또는 지정한) 모형을 만들고 예산을 넘으면 파일을 쓰지 않고 실패한다.
- `--check`: 새로 만든 결과가 커밋된 GLB와 바이트 단위로 같은지 확인한다. 스크립트만 고치고 다시 빌드하지 않은 경우를 잡는다.
- `export:layout`: `.cache/layout/<구장>.json`을 만든다. 밑그림 렌더링과 `.blend` 저장은 다음과 같다.

```powershell
& $env:BLENDER_PATH --background --factory-startup --python assets/blender/tools/layout_preview.py -- --layout .cache/layout/anfield.json --out .cache/layout/anfield.png --blend .cache/layout/anfield.blend
```

`.blend`를 열면 `REF_layout` 모음에 피치, 관중석 경사, 좌석 4,351개, 터널, 전광판, 광장과 건물이 실제 좌표로 들어 있다. 밑그림은 내보내지 않는다.

## 좌표와 모형 규칙

- 단위는 미터다. 스크립트는 게임과 같은 three.js 좌표(x 오른쪽, y 위, z 화면 앞쪽)로 형태를 적고, `to_blender`가 Blender 좌표(Z 위)로 바꾼다. glTF 내보내기가 다시 Y 위로 바꾸므로 게임 좌표가 그대로 유지된다.
- 소품의 앞은 three.js +Z(Blender -Y)다. 원점은 소품의 기준점이다. 의자의 기준점은 `shared/terraces.ts`의 좌석 점(좌판 중앙, 단 위 0.48m)이다.
- 정점 색은 곱하기 값(선형)이다. 흰색은 실행 중 색을 그대로 두고(의자는 구장별 인스턴스 색), 어두운 값은 그림자처럼 보인다. 그리기 호출을 늘리지 않는 음영 방법이다.
- 보이지 않는 면(의자 밑면 등)은 지워 삼각형을 아낀다.
- 재질은 내보내지 않는다. 웹 쪽 재질(의자는 `meshStandardMaterial` + 정점 색 + 인스턴스 색)을 쓴다. 텍스처를 쓰는 모형이 생기면 색상표 텍스처 한 장을 공유하는 규칙을 추가한다.
- 압축은 무손실 meshopt(`EXT_meshopt_compression`)다. 아주 작은 모형은 압축으로 오히려 조금 커질 수 있지만, 큰 모형에 쓸 같은 통로를 유지한다. Blender 5.2 내보내기에도 meshopt 옵션이 있지만, 결과 검사와 이름 고정을 위해 glTF Transform에서 한 번에 처리한다.

## 의자

| 항목 | 기존 코드 의자 | Blender 의자 |
| --- | --- | --- |
| 삼각형 | 36 (상자 3개) | 38 (예산 48) |
| 형태 | 상자 좌판·등받이·받침 | 앞이 깎인 좌판, 뒤로 기운 등받이와 잘린 윗모서리, 어두운 받침 |
| 크기 | 폭 0.62m | 폭 0.58m, 깊이 0.44m, 높이 0.98m(단부터) |
| 파일 | 없음(코드) | `client/public/models/props/seat.glb` 3.6kB |

`client/src/world/stadiums/seatModel.test.ts`가 커밋된 GLB를 읽어 의자가 걷기 충돌 범위(`CHAIR`: 좌우 ±0.31m, 앞뒤 ±0.23m) 안에 있는지, 단까지 닿는지, 좌판이 기준점 높이에 있는지, 삼각형 예산과 정점 색이 있는지 검사한다. 브라우저 검사 `tests/stadium-models.spec.ts`는 모형을 받은 경우와 막힌 경우 모두 같은 의자에 앉을 수 있는지 확인한다. 캔버스의 `data-seat-model`은 `blender` 또는 `code`다.

## 곰 아바타와 팀 유니폼

사용자가 시안 A(지금 곰을 다듬은 안)를 골랐다. 실제 모형 원본은 `assets/blender/avatars/bear.py`이고, 공용 부품(타원체, 고리, 띠, 관절 배치, 무대·카메라)은 `assets/blender/sv_avatar.py`에 있다. `bear_concepts.py`는 시안 비교 기록으로 남겨 두며 고치지 않는다. 모든 곰은 게임의 관절 위치(어깨 ±0.302·0.99m, 엉덩이 ±0.145·0.47m, 무릎은 엉덩이 0.205m 아래)를 지켜 걷기·앉기·응원 동작과 소품 코드를 바꾸지 않고 교체할 수 있다.

유니폼은 `shared/teamKits.ts`의 색 부위와 깃 모양으로 정한다.

| 필드 | 곰에서 그려지는 곳 |
| --- | --- |
| `shirt`, `sleeves`, `sidePanel` | 몸판, 소매, 겨드랑이 아래 옆구리 패널 |
| `collarStyle` | `crew`(둥근 깃) 또는 `polo`(접힌 깃 두 장과 단추 여밈) |
| `collar`, `collarTrim` | 머리와 셔츠가 만나는 선을 따라 만든 깃, 그 아래 가는 테두리 선 |
| `cuff`, `cuffTrim` | 소매 끝 띠와 그 위 가는 선 |
| `shorts`, `shortsTrim` | 반바지와 밑단 띠 |
| `socks`, `sockBand` | 양말과 윗단 띠 |
| `number` | 등번호와 가슴 엠블럼 자리 표시 |
| `cap` | 모자 등 머리 소품(지금 곰에는 없음) |

테두리·띠 색이 바탕색과 같으면 그 부품은 그리지 않는다. 엠블럼·스폰서·제조사 표시·구단 전용 글꼴은 쓰지 않는다. 가슴의 작은 타원은 엠블럼 자리를 나타낼 뿐이다. 단위 검사가 모든 구단에 유니폼이 있는지, 색 형식과 깃 모양 값, 등번호·셔츠 명암 대비(3:1 이상)를 확인한다.

프리미어리그 4개 구단은 2026-27 홈 유니폼을 따랐다(2026-11-23 확인). 근거의 확실성은 다음과 같다.

| 구단 | 공식 사진으로 확인 | 기사로만 확인 또는 가정 |
| --- | --- | --- |
| 리버풀 | 진한 빨강 몸판, 흰 테두리 선이 있는 빨강 둥근 깃 | 소매 끝 모양(기사마다 다름), 반바지·양말은 전통 홈 색으로 가정 |
| 토트넘 | 흰 몸판, 둥근 깃, 남색 소매 끝과 옆구리 패널 | 남색 반바지·흰 양말은 전통 홈 색으로 가정 |
| 맨유 | 빨강 몸판, 접힌 폴로 깃, 검정·흰 소매 끝 | 흰 반바지·검정 양말은 전통 홈 색으로 가정 |
| 아스널 | 빨강 몸판과 흰 소매 | 버건디 깃·소매 끝(기사), 반바지 빨강 장식(기사), 양말은 가정 |

몸판의 무늬(리버풀의 흩어진 흰 선, 아스널 깃의 지붕선 무늬)는 정점 색으로 표현하기 어려워 넣지 않았다. 필요하면 셔츠에 작은 텍스처 한 장을 쓰는 방법을 검토한다.

### 게임 파일

`npm run build:assets -- bear`가 `client/public/models/avatars/bear.glb`(약 81kB)를 만든다. Blender의 구 생성은 실행마다 면 순서가 달라서, 부품을 담을 때 면과 꼭짓점을 좌표순으로 정렬해 같은 스크립트가 늘 같은 파일을 만든다(`--check`로 확인). 몸통·폴로 깃·팔·허벅지·정강이 다섯 메시를 각 관절 기준(몸통은 바닥, 팔은 어깨, 허벅지는 엉덩이, 정강이는 무릎)으로 담고 포즈는 넣지 않는다. 팀마다 다른 부품(옆구리 패널, 깃·소매 테두리, 반바지 밑단, 양말 띠)은 모두 넣는다. 유니폼 부위는 정점 색을 흰색으로 두고 `_REGION` 속성에 `KIT_REGIONS` 순번 + 1을 적는다. 털과 주둥이(귀 안쪽·발바닥 포함)는 그다음 번호인 `LOOK_REGIONS`(`fur` 14, `muzzle` 15)로 적어, 게임이 꾸미기 창에서 고른 털색(`shared/avatarLook.ts`)으로 칠한다. 0은 눈·코·신발처럼 고정 색이다. 모자 세 가지(`bear_hat_cap`·`bear_hat_beanie`·`bear_hat_bucket`)는 몸통 기준 좌표로 머리에 맞춰 만들고 귀가 밖으로 나오게 했다. 모자의 본색은 `cap`, 포인트(단추·접단·방울·띠)는 `number` 영역으로 적고, 게임은 응원 팀 소품 색(목도리와 같은 색)으로 칠한다. 모자는 몸통 행렬을 그대로 써서 모양·색마다 그리기 호출 1개로 그린다.

웹에서는 `client/src/player/bearModel.ts`가 파일을 한 번 받아 팀별로 부위 색을 칠한 복사본을 만들어 재사용한다. 폴로 깃 팀은 몸통에 폴로 깃 메시를 합친다. `Avatar.tsx`는 지금처럼 관절 그룹에 부품을 붙이므로 걷기·앉기·응원 동작은 그대로다. 파일을 받기 전이나 받지 못하면 기존 코드 곰을 셔츠 색으로 쓰고, 캔버스의 `data-avatar-model`이 `blender`/`code`를 알려 준다. 곰 한 마리는 4,636삼각형(폴로 깃 4,876)이고 단위 검사가 5,000개 이하를 확인한다.

### 묶어 그리기

아바타는 `client/src/player/avatarBatches.tsx`가 그린다. 방에 있는 유니폼(구단, 팀 없음은 셔츠 색)마다 몸통·팔·허벅지·정강이 인스턴스 메시 네 개를 두고, 모든 아바타의 바닥 그림자는 인스턴스 메시 하나로 그린다. `Avatar.tsx`는 지금처럼 관절 그룹을 움직인 뒤 그 월드 행렬을 자기 자리에 써 넣고, 1인칭으로 숨긴 내 곰과 앉은 곰의 그림자는 크기 0 행렬을 쓴다. 그래서 같은 유니폼 팬이 늘어도 그리기 호출은 그대로이고, 유니폼 종류가 하나 늘 때 4회 늘어난다. 자리는 입장 순서대로 정하며(`planAvatarBatches`), 메시는 4·8·16…명 단위로 크기를 잡아 입장 때마다 새로 만들지 않는다. 목도리·깃발·간식 소품과 이름표는 아바타마다 따로 그린다.

### 응원 팀

`Player.team`은 방 경기의 홈·원정 구단 id 또는 `null`(팀 없음)이다. 새로 들어온 팬은 홈 팀으로 시작하고, "나의 관람방"의 응원 팀 버튼으로 바꾼다(`team` 이벤트). 서버는 그 방 경기의 두 팀만 받고 재접속 시 선택을 유지한다. 팀이 없으면 입장 순서 색이 셔츠가 된다. 이름표의 `data-team`이 현재 팀을 알려 준다. 모든 팬의 등번호는 아직 7로 같다.

```powershell
npm run export:kits
& $env:BLENDER_PATH --background --factory-startup --python assets/blender/avatars/bear.py -- --kits .cache/kits.json --teams liverpool,tottenham,manchester-united,arsenal --outdir .cache/bear
```

## 경기일 사람들(직원·관중)

관중 4단계다. 코드로 만든 상자 사람을 Blender 부품으로 바꿨다. 원본은 `assets/blender/people/matchday_people.py`이고, `npm run build:assets -- people`이 `client/public/models/people/matchday.glb`(38개 메시, 3,028삼각형, 약 127kB)를 만든다.

- **관절 계약은 그대로다.** 모든 부품은 코드 모형과 같은 관절 원점에 놓인다. 몸통은 엉덩이(서 있을 때 바닥 위 0.745m), 머리는 목(엉덩이 위 0.49m), 팔은 어깨(좌우 0.29m, 엉덩이 위 0.425m), 허벅지는 엉덩이(좌우 0.12m), 정강이는 무릎(엉덩이 아래 0.34m)이다. 소품은 따라가는 틀(몸통, 삼각대 회전축)에 둔다. 그래서 `crewPose.ts`, `crowdPoses.ts`, 배치·흐려짐 코드는 바뀌지 않았다.
- **모양**: 고리(링)를 위아래로 이어 만든 둥근 덩어리다. 스크립트가 꼭짓점을 직접 만들어서 다시 빌드해도 바이트가 같다(`--check`). 몸통은 허리가 좁고 어깨가 비스듬하며, 엉덩이 덩어리가 허벅지 사이를 메운다. 허벅지 끝은 무릎 아래까지 둥글게 내려가 무릎을 굽혀도 틈이 생기지 않는다. 신발은 앞코가 길다. 측면은 부드러운 음영이고, 65° 넘게 꺾이는 모서리만 각지게 둔다.
- **비율과 얼굴**: 곰 아바타와 간단한 메타버스 NPC처럼 머리가 크다. 머리 틀의 부품(머리·머리카락·눈·모자·헤드셋)은 코드 머리의 1.45배(`HEAD`, 웹의 `PEOPLE_HEAD_SCALE`)로 목 관절을 기준으로 함께 커져 약 4등신이다. 얼굴은 어두운 눈 두 개뿐이고 코·입은 없다. 원경 관중은 원경 모자 아래에서 머리 폭만 넓혔다.
- **색**: 직원 부품은 실제 정점 색을 쓴다(역할별 조끼·띠·앞치마·운동복 줄·헤드셋·모자). 관중 부품(`crowd_*`, `fan_far_*`)은 `_SLOT` 속성에 `crowdOutfits.ts`의 색 슬롯 번호(-1은 고정 색)를 적고, 정점 색의 회색 값에 그 슬롯의 명암(`crowdShade`)을 넣는다. 웹에서 `peopleModel.ts`가 이것을 `crowdSlot`·`crowdShade`로 바꾸므로 팬마다 다른 12가지 색은 지금처럼 인스턴스 속성에서 온다. 재질은 웹 쪽의 Lambert 흐려짐 재질 하나다.
- **예산**: 가까운 관중은 숨김 소품(휴대폰·컵·들어 올린 목도리)까지 포함해 가장 많이 껴입은 팬도 600삼각형 이하(지금 4개 구장 최대 590), 원경 관중은 쉬는 자세 40 이하(38), 응원 자세 96 이하, 직원 한 명은 1,500 이하다.
- **불러오기**: `usePeopleFile()`이 구장에 들어갈 때 파일을 한 번 받는다. 받기 전이나 실패하면 지금의 코드 모형을 그대로 쓰고, 받으면 직원·근거리 관중·원경 관중 메시를 Blender 부품으로 바꾼다. 캔버스의 `data-people-model`이 `blender`/`code`를 알려 준다.

| 메시 | 대체하는 코드 |
| --- | --- |
| `crew_torso_<역할>`, `crew_arm_<역할>`, `crew_thigh`, `crew_shin`, `crew_prop_<소품>` | `crewGeometry.ts`의 `createCrew*` |
| `crowd_<부위>` (몸통·머리·팔·허벅지·정강이와 패딩·후드·코트·정장·목도리·모자 4종·휴대폰·컵·목도리·깃발) | `crowdRigParts.ts`의 `RIG_PARTS` |
| `fan_far_rest`, `fan_far_cheer_scarf`, `fan_far_cheer_flag` | `createFanGeometry(true, …, distant)` |

`client/src/world/atmosphere/peopleModel.test.ts`가 커밋된 GLB를 읽어 모든 메시가 있는지, 각 부품이 코드 모형과 같은 관절 틀 안(각 면 6cm 이내, 엉덩이·목·무릎 덮개는 아래로 조금 더)에 있는지, 색 슬롯 값, 위 예산을 검사한다. 원경 모자(`farHat`)와 장식 상층의 정지 관중은 바꾸지 않았다.

## 새 모형을 추가할 때

1. `assets/blender/<종류>/<이름>.py`를 만들고 `sv.options()` → 형태 → `sv.export_glb` → `sv.write_report` 순서를 따른다.
2. `assets.json`에 출력 경로, 메시 이름, 예산을 적는다. 예산은 장면 전체 측정([PERFORMANCE](PERFORMANCE.md), [MATCHDAY-PERFORMANCE](MATCHDAY-PERFORMANCE.md))의 그리기 호출·삼각형 수를 보고 정한다. 인스턴스로 많이 반복되는 모형(의자 4,351개)은 한 개의 삼각형이 전체에 곱해진다는 점을 고려한다.
3. 웹에서는 `useModelGeometry(url, meshName, fallback)`로 불러오고 기존 코드 모형을 대체 모형으로 남긴다.
4. 배치와 맞아야 하는 모형은 `shared/`의 상수로 범위를 검사하는 단위 테스트를 추가한다.
5. `npm run build:assets -- --check`, `npm test`, 화면 비교를 실행하고 진행표에 기록한다.
