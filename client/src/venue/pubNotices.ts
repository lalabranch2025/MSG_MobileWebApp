import type { Player } from '../../../shared/protocol'
import { dartsTotals, PUB_ITEM_OBJECT, type PubState } from '../../../shared/pubGames'

const name = (players: readonly Player[], participantId: string) =>
  players.find(player => player.participantId === participantId)?.nickname ?? '일행'

/**
 * The notice a guest sees when the pub state changes: a round reaching their table, the
 * quiz starting, or a darts game ending. Nothing is announced for the first state received.
 */
export function pubNotice(previous: PubState | null, next: PubState | null, players: readonly Player[], self: string | undefined): string | undefined {
  if (!previous || !next || !self) return undefined
  const round = next.rounds.at(-1)
  if (round && round !== previous.rounds.at(-1) && round.at !== previous.rounds.at(-1)?.at && round.served.includes(self)) {
    return round.buyer === self ? `우리 테이블에 ${PUB_ITEM_OBJECT[round.item]} 한 잔씩 샀어요`
      : `${name(players, round.buyer)}님이 우리 테이블에 ${PUB_ITEM_OBJECT[round.item]} 한 잔씩 샀어요`
  }
  const quiz = next.quiz, before = previous.quiz
  if (quiz && quiz.phase === 'question' && quiz.current === 0 && (!before || before.startedAt !== quiz.startedAt)) {
    return '하프타임 퀴즈가 시작됐어요 · 펍 패널에서 테이블 팀으로 답해요'
  }
  const darts = next.darts
  if (darts?.finishedAt !== undefined && previous.darts?.finishedAt === undefined && darts.players.length === 2) {
    if (darts.stopped) return '다트 경기가 중단됐어요'
    const [first, second] = dartsTotals(darts)
    return darts.winner ? `다트: ${name(players, darts.winner)}님 승리 (${Math.max(first, second)} : ${Math.min(first, second)})` : `다트: 무승부 (${first} : ${second})`
  }
  return undefined
}
