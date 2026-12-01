import type { MatchdayPhase } from './matchday.js';
import type { StadiumLayout } from './stadiums.js';

/**
 * The storyteller's four chapters for each home ground, told in the plaza beside the gallery.
 * Facts and their sources are listed in docs/CLUB-HISTORY.md; change both together.
 * No chant lyrics, crests or results that a later season could change.
 */

/** Something drawn in the stadium that a chapter can point at. */
export type ClubHistoryPlace = 'home-end' | 'clock-end';
export type ClubHistoryKind = 'origin' | 'ground' | 'glory' | 'memory';
export interface ClubHistoryLook {
  place: ClubHistoryPlace;
  /** The 3D marker's name. */
  label: string;
  /** Said by the storyteller while pointing, and shown with the route. */
  bubble: string;
}
export interface ClubHistoryChapter {
  kind: ClubHistoryKind;
  title: string;
  /** Two or three sentences in the storyteller's own voice. */
  text: string;
  /** A remembrance: told quietly, with nothing to visit and nothing to win. */
  solemn?: boolean;
  look?: ClubHistoryLook;
}

const CHAPTERS: Readonly<Record<string, readonly ClubHistoryChapter[]>> = {
  anfield: [
    { kind: 'origin', title: '시작',
      text: '리버풀은 1892년에 생겼어요. 원래 이 구장은 에버턴의 홈이었는데, 구장 주인 존 홀딩과 다투고 떠나 버렸죠. 빈 구장에 남은 홀딩이 새로 만든 팀이 리버풀이에요.' },
    { kind: 'ground', title: '이 구장',
      text: '이 구장의 심장은 맞은편 관중석 \'콥\'이에요. 1906년에 지은 관중석인데, 보어 전쟁의 언덕 \'스피온 콥\'에서 이름을 따왔어요. 섕클리 감독은 선수 터널에 표지를 걸어 상대 팀 기를 죽였다고 하죠.',
      look: { place: 'home-end', label: '콥 스탠드', bubble: '맞은편 끝, 콥 스탠드예요.' } },
    { kind: 'glory', title: '가장 빛난 날',
      text: '2005년 이스탄불의 밤이요. 전반에 0-3으로 지던 경기를 후반에 따라잡고, 승부차기 끝에 유럽 정상에 섰어요. 2025년에는 20번째 리그 우승으로 맨유와 나란히 섰고요.' },
    { kind: 'memory', title: '기억하는 날', solemn: true,
      text: '1989년 힐스버러 경기장에서 리버풀 팬 97명이 목숨을 잃었어요. 오랫동안 팬들이 탓을 들었지만, 2016년 사인 심리에서 팬들의 잘못이 아니었다고 결론 났어요. 이 구장 사람들은 그날을 함께 기억해요.' },
  ],
  'old-trafford': [
    { kind: 'origin', title: '시작',
      text: '시작은 1878년 철도 회사 노동자들이 만든 \'뉴턴 히스\'였어요. 1902년 빚 때문에 문을 닫을 뻔했는데, 새 주인들이 팀을 살리면서 이름을 맨체스터 유나이티드로 바꿨죠.' },
    { kind: 'ground', title: '이 구장',
      text: '올드 트래퍼드는 1910년에 문을 열었어요. 1941년 폭격으로 부서져 1949년에야 다시 돌아왔죠. \'꿈의 극장\'이라는 별명은 보비 찰턴이 붙였어요. 제일 시끄러운 곳은 맞은편 스트레트퍼드 엔드예요.',
      look: { place: 'home-end', label: '스트레트퍼드 엔드', bubble: '맞은편 끝, 스트레트퍼드 엔드예요.' } },
    { kind: 'glory', title: '가장 빛난 날',
      text: '1968년 잉글랜드 클럽 가운데 처음으로 유러피언컵을 들었어요. 1999년 캄 노우에서는 추가시간에만 두 골을 넣고 트레블을 완성했고요. 박지성도 2005년부터 2012년까지 이 유니폼을 입었어요.' },
    { kind: 'memory', title: '기억하는 날', solemn: true,
      text: '1958년 2월 6일, 팀이 탄 비행기가 뮌헨에서 사고를 당해 선수 여덟 명을 포함한 23명이 목숨을 잃었어요. 구장 남동쪽 모서리에는 그날 날짜를 새긴 시계가 있어요. 10년 뒤 유럽 정상에 선 팀에는 그 사고에서 살아남은 선수들이 있었어요.' },
  ],
  tottenham: [
    { kind: 'origin', title: '시작',
      text: '1882년, 크리켓 클럽에 다니던 열서너 살 학생들이 겨울에도 공을 차려고 만든 팀이에요. 이름은 셰익스피어 작품에도 나오는 해리 홋스퍼에서 따왔어요. 그 집안이 이 동네 땅을 갖고 있었거든요.' },
    { kind: 'ground', title: '이 구장',
      text: '1899년부터 2017년까지 화이트 하트 레인에서 뛰었고, 2019년 거의 같은 자리에 이 구장이 생겼어요. 맞은편 사우스 스탠드는 1만 7,500석짜리 단층 관중석으로 영국에서 가장 커요.',
      look: { place: 'home-end', label: '사우스 스탠드', bubble: '맞은편, 1만 7,500석 사우스 스탠드예요.' } },
    { kind: 'glory', title: '가장 빛난 날',
      text: '1961년 리그와 FA컵을 함께 우승했어요. 20세기 첫 더블이었죠. 1963년엔 영국 클럽 처음으로 유럽 대회 트로피를 들었고요. 2025년 유로파리그에서 17년 만의 우승컵을 든 주장은 손흥민이었어요.' },
    { kind: 'memory', title: '응원이 생긴 날',
      text: '1961년 유럽 대회 경기에 천사 분장을 한 팬 세 명이 나타났어요. 그날 분위기에서 \'글로리 글로리\' 응원이 시작됐대요. 지금도 이긴 날이면 다 같이 불러요.' },
  ],
  emirates: [
    { kind: 'origin', title: '시작',
      text: '1886년 템스강 남쪽 울위치의 왕립 병기창 노동자들이 만든 \'다이얼 스퀘어\'가 시작이에요. 팀 이름 아스널도 \'무기고\'라는 뜻이에요.' },
    { kind: 'ground', title: '이 구장',
      text: '1913년 강 건너 북런던 하이버리로 옮겨 왔어요. 1932년에는 채프먼 감독이 나서서 근처 지하철역 이름까지 \'아스널\'로 바꿨죠. 2006년 여기로 이사 올 때 하이버리 시계도 따라왔고, 안쪽 클락 엔드에는 더 큰 시계를 달았어요.',
      look: { place: 'clock-end', label: '클락 엔드 시계', bubble: '입구 쪽 지붕 아래 시계를 보세요.' } },
    { kind: 'glory', title: '가장 빛난 날',
      text: '2003-04 시즌 리그 38경기에서 한 번도 지지 않고 우승했어요. 26승 12무였죠. 그래서 그 팀을 \'무적\'이라는 뜻의 인빈서블스라고 불러요.' },
    { kind: 'memory', title: '하이버리의 마지막 날',
      text: '2006년 5월 7일 하이버리의 마지막 경기에서 앙리가 해트트릭을 했어요. 4-2로 이기고, 93년을 지낸 집과 작별했죠.' },
  ],
};

/** The storyteller's first line, by the room's matchday phase. */
export const CLUB_HISTORY_OPENERS: Readonly<Record<MatchdayPhase, string>> = {
  pre: '킥오프 전에 옛날이야기 하나 들려 드릴까요?',
  live: '경기 중이니 짧게 들려 드릴게요.',
  halftime: '하프타임이네요. 쉬는 동안 옛날이야기 어때요?',
  post: '오늘 경기도 언젠가 누가 이렇게 이야기하겠죠.',
};

/** Said after the last chapter, before the scarf story. */
export const CLUB_HISTORY_CLOSING = '이런 날들을 다 같이 지나왔어요. 그래서 저는 오늘도 이 스카프를 들어요.';

export function clubHistory(stadiumId: string): readonly ClubHistoryChapter[] {
  return CHAPTERS[stadiumId] ?? [];
}

/**
 * Where to stand to see a place: on the apron in front of the far home end (beside the goal,
 * clear of its net), or on the pitch facing the clock above the entrance end. A ground
 * without a pitch falls back to the tunnel's pitch-side mouth.
 */
export function clubHistoryPoint(layout: StadiumLayout, place: ClubHistoryPlace): { x: number; z: number } {
  const { tunnel, field } = layout;
  if (!field) return { x: tunnel.x, z: tunnel.frontZ + 1 };
  if (place === 'home-end') return { x: field.centerX + 10, z: field.farZ - 2 };
  return { x: field.centerX + 20, z: field.nearZ - 18 };
}
