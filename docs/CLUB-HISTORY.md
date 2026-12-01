# 구단 이야기 NPC

2026-12-01 · 네 구장의 팬 광장, 갤러리 앞 구단 이야기 NPC

갤러리 앞 NPC가 오래된 팬의 말투로 구단 역사를 네 장으로 들려준다. 문장은 `shared/clubHistory.ts`에 있고, 이 문서는 문장에 쓴 사실과 출처를 함께 적는다. 문장을 고칠 때는 이 표도 같이 고친다.

## 흐름

1. 4m 안에서 NPC를 바라보고 E를 누르거나 화면의 ‘구단 이야기 듣기’를 누른다. 첫 인사 뒤에 경기 단계(경기 전·경기 중·하프타임·경기 후)에 맞는 한마디를 붙인다.
2. ‘우리 구단 이야기 들려주세요’를 누르면 시작 → 이 구장 → 가장 빛난 날 → 기억하는 날 순서로 한 장씩 보여 준다. 장마다 2~3문장이고 버튼은 ‘다음 이야기’ 하나다.
3. ‘이 구장’ 장에는 ‘보러 가기’가 있다. 누르면 대화가 닫히고, NPC가 5초 동안 그쪽을 가리키며 말풍선으로 한 줄을 말한다. 목적지에는 초록 표식이 남는다. 다시 말을 걸면 ‘이야기 이어서 듣기’로 멈춘 장부터 이어 듣는다.
4. 마지막 장 뒤에는 “그래서 저는 오늘도 이 스카프를 들어요”로 기존 스카프 이야기와 ‘함께 스카프 들기’로 넘어간다. 다 들은 뒤에는 처음부터 다시 듣는다.

이야기 진행은 내 화면에만 있고 서버에 저장하지 않는다. 새 방에 들어가면 처음부터 시작한다. 가리키기와 표식도 안내원의 길 안내와 같은 방식이라 동행 화면에는 보이지 않는다.

## 가리키는 곳

| 구장 | 표식 | 서는 자리 (`clubHistoryPoint`) |
| --- | --- | --- |
| 안필드 | 콥 스탠드 | 맞은편 골라인 뒤 2m, 골대 그물을 피해 가운데에서 10m 옆 |
| 올드 트래퍼드 | 스트레트퍼드 엔드 | 위와 같은 자리 |
| 토트넘 | 사우스 스탠드 | 위와 같은 자리 |
| 에미레이츠 | 클락 엔드 시계 | 입구 쪽 골라인에서 피치 안쪽 18m, 가운데에서 20m 옆. 입구 쪽 지붕 아래 시계를 올려다보는 자리 |

단위 테스트가 네 자리 모두 걸어갈 수 있는지 확인한다. 2026-12-01 브라우저에서 네 자리까지 걸어가 1인칭으로 홈 관중석과 시계가 화면에 보이는 것을 확인했다.

안필드는 처음에 터널의 'THIS IS ANFIELD' 글자판을 가리키려 했다. 그런데 글자판(`ClubStadium.tsx`의 `textures.gate`, 높이 4.44m)이 터널 출구의 빨간 상인방 안에 묻혀 터널 안에서도, 피치 쪽에서도 보이지 않았다. 그래서 콥 스탠드를 가리키고, 섕클리의 표지 이야기는 문장으로만 남겼다. 글자판을 보이게 고치면 터널 쪽 자리를 다시 넣을 수 있다. 같은 날 글자판을 터널 입구 안쪽 천장 아래 머리판으로 옮겨(`tunnelSign.ts`) 터널 안에서 출구 쪽으로 올려다보면 읽힌다. 이야기의 '이 구장' 장은 아직 콥을 가리킨다.

## 지킨 것

- 응원가 가사와 음원, 구단 문장(엠블럼)은 넣지 않았다. 응원가는 이름만 말한다.
- 힐스버러와 뮌헨은 ‘기억하는 날’로 넣었다. 차분한 회색 글로 보여 주고, 보러 가기·보상·퀴즈를 붙이지 않는다. 힐스버러는 팬의 잘못이 아니었다는 2016년 사인 심리 결론을 함께 말한다.
- 시즌마다 바뀔 수 있는 누적 숫자(FA컵 최다 우승 등)나 진행 중인 시즌 성적은 넣지 않았다. 숫자는 그 일이 있었던 해에 고정된 사실만 쓴다.

## 사실과 출처

### 안필드 · 리버풀

| 문장 | 출처 |
| --- | --- |
| 1892년 창단. 안필드는 원래 에버턴 홈, 구장 주인 존 홀딩과 다툰 에버턴이 떠난 뒤 홀딩이 새 팀을 만듦 | [리버풀 공식](https://www.liverpoolfc.com/history/how-liverpool-fc-was-founded-in-1892), [위키백과](https://en.wikipedia.org/wiki/History_of_Liverpool_F.C._(1892%E2%80%931959)) |
| 선수 터널의 ‘This Is Anfield’ 표지는 섕클리 감독이 상대 팀을 위축시키려 걸었다고 전함 | [This Is Anfield](https://www.thisisanfield.com/2024/06/how-bill-shankly-intimidated-liverpool-opposition-with-this-is-anfield-sign/) |
| ‘콥’은 1906년 관중석, 보어 전쟁의 스피온 콥 언덕에서 따온 이름 | [위키백과](https://en.wikipedia.org/wiki/History_of_Liverpool_F.C._(1892%E2%80%931959)) |
| 2005년 이스탄불 결승, 전반 0-3에서 3-3, 승부차기 우승 | [위키백과](https://en.wikipedia.org/wiki/2005_UEFA_Champions_League_final), [UEFA](https://www.uefa.com/uefachampionsleague/match/80813--milan-vs-liverpool/) |
| 2024-25 시즌(2025년) 우승으로 리그 20회, 맨유와 같은 수 | [프리미어리그](https://www.premierleague.com/en/news/4298410) |
| 1989년 힐스버러 97명 사망. 2016년 사인 심리에서 불법 살해, 팬 책임 없음 | [BBC](https://www.bbc.com/news/uk-england-36138337), [위키백과](https://en.wikipedia.org/wiki/Hillsborough_disaster) |

### 올드 트래퍼드 · 맨체스터 유나이티드

| 문장 | 출처 |
| --- | --- |
| 1878년 철도 노동자 팀 뉴턴 히스, 1902년 빚으로 해산 위기 뒤 맨체스터 유나이티드로 개명 | [맨유 IR](https://ir.manutd.com/company-information/history.aspx), [위키백과](https://en.wikipedia.org/wiki/History_of_Manchester_United_F.C._(1878%E2%80%931945)) |
| 1910년 개장, 1941년 폭격, 1949년 재개장 | [맨유 IR](https://ir.manutd.com/company-information/history.aspx) |
| ‘꿈의 극장’은 보비 찰턴이 붙인 별명 | [The Athletic](https://www.nytimes.com/athletic/6194339/2025/03/15/old-trafford-manchester-united-history/) |
| 1968년 유러피언컵(웸블리, 벤피카), 1999년 캄 노우 추가시간 두 골로 트레블 | [위키백과](https://en.wikipedia.org/wiki/1999_UEFA_Champions_League_final) |
| 박지성 2005년 7월 입단, 2012년 7월 QPR 이적 | [위키백과](https://en.wikipedia.org/wiki/Park_Ji-sung) |
| 1958년 2월 6일 뮌헨 참사, 선수 8명 포함 23명 사망. 구장 남동쪽 모서리의 뮌헨 시계 | [맨유](https://www.manutd.com/en/news/remembering-the-munich-air-disaster-in-2026), [위키백과](https://en.wikipedia.org/wiki/Munich_air_disaster) |

### 토트넘 홋스퍼 스타디움 · 토트넘

| 문장 | 출처 |
| --- | --- |
| 1882년 홋스퍼 크리켓 클럽의 13~14세 학생들이 겨울에도 운동하려고 창단. 이름은 셰익스피어 『헨리 4세』의 해리 홋스퍼, 그 집안이 동네 땅을 소유 | [위키백과](https://en.wikipedia.org/wiki/History_of_Tottenham_Hotspur_F.C.) |
| 화이트 하트 레인 1899~2017년, 그 자리에 2019년 4월 새 구장 개장 | [위키백과 화이트 하트 레인](https://en.wikipedia.org/wiki/White_Hart_Lane), [위키백과 새 구장](https://en.wikipedia.org/wiki/Tottenham_Hotspur_Stadium) |
| 사우스 스탠드 1만 7,500석, 영국 최대 단층 관중석 | [토트넘 공식](https://www.tottenhamhotspur.com/the-stadium) |
| 1960-61 20세기 첫 더블, 1963년 영국 클럽 첫 유럽 대회 우승(컵위너스컵) | [위키백과](https://en.wikipedia.org/wiki/Tottenham_Hotspur_F.C.) |
| 2025년 유로파리그 우승, 2008년 이후 17년 만의 트로피, 주장 손흥민 | [위키백과](https://en.wikipedia.org/wiki/2025_UEFA_Europa_League_final), [ESPN](https://www.espn.com/soccer/story/_/id/45259338/son-heung-min-end-tottenham-trophy-drought-legend) |
| 1961년 유럽 대회에서 천사 분장 팬 세 명, ‘글로리 글로리’의 시작 | [위키백과 토트넘 서포터](https://en.wikipedia.org/wiki/Tottenham_Hotspur_F.C._supporters) (2026-11-19 팬 문화 조사와 같은 출처) |

### 에미레이츠 · 아스널

| 문장 | 출처 |
| --- | --- |
| 1886년 울위치 왕립 병기창 노동자의 다이얼 스퀘어로 창단, 1913년 북런던 하이버리로 이전 | [위키백과](https://en.wikipedia.org/wiki/History_of_Arsenal_F.C._(1886%E2%80%931966)) |
| 1932년 채프먼 감독의 요청으로 길레스피 로드역을 아스널역으로 개명 | [아스널 공식](https://www.arsenal.com/feature/9.-the-renaming-of-gillespie-road-station-a3jtz6P5T29T), [위키백과](https://en.wikipedia.org/wiki/History_of_Arsenal_F.C._(1886%E2%80%931966)) |
| 하이버리 시계는 에미레이츠 바깥으로 옮겼고, 2010년 안쪽에 더 큰 시계를 새로 담 | [위키백과](https://en.wikipedia.org/wiki/Arsenal_Stadium) |
| 2003-04 리그 38경기 무패 우승, 26승 12무 | [위키백과](https://en.wikipedia.org/wiki/2003%E2%80%9304_Arsenal_F.C._season) |
| 2006년 5월 7일 하이버리 마지막 경기, 위건에 4-2 승, 앙리 해트트릭. 1913~2006년 93년 | [ESPN](https://www.espn.com/soccer/match/_/gameId/186147/wigan-athletic-arsenal) |

아스널 공식 해설 글에는 무패 시즌이 ‘28승’으로 적혀 있지만 90점과 맞지 않아 위키백과와 리그 기록의 26승을 따랐다.
