import { describe, expect, it } from 'vitest'
import type { Player } from '../../../shared/protocol'
import { emptyPubState, type PubState } from '../../../shared/pubGames'
import { pubNotice } from './pubNotices'

const player = (participantId: string, nickname: string) => ({ id: participantId, participantId, nickname }) as Player
const players = [player('me', '나'), player('friend', '펍친구')]
const state = (patch: Partial<PubState> = {}): PubState => ({ ...emptyPubState(), ...patch })

describe('pub notices', () => {
  it('stays quiet for the first state', () => {
    expect(pubNotice(null, state(), players, 'me')).toBeUndefined()
  })

  it('tells the table who bought the round, and only the people it reached', () => {
    const round = { tableId: 't1', buyer: 'friend', item: 'lemonade' as const, at: 5, served: ['friend', 'me'] }
    expect(pubNotice(state(), state({ rounds: [round] }), players, 'me')).toBe('펍친구님이 우리 테이블에 레모네이드를 한 잔씩 샀어요')
    expect(pubNotice(state(), state({ rounds: [{ ...round, buyer: 'me' }] }), players, 'me')).toBe('우리 테이블에 레모네이드를 한 잔씩 샀어요')
    expect(pubNotice(state(), state({ rounds: [{ ...round, served: ['friend'] }] }), players, 'me')).toBeUndefined()
    expect(pubNotice(state({ rounds: [round] }), state({ rounds: [round] }), players, 'me')).toBeUndefined()
  })

  it('announces the quiz start once and the end of a darts game', () => {
    const quiz = { startedAt: 1, questions: [0, 1, 2, 3, 4], current: 0, phase: 'question' as const, phaseEndsAt: 2, answers: {}, revealed: [], scores: {} }
    expect(pubNotice(state(), state({ quiz }), players, 'me')).toBe('하프타임 퀴즈가 시작됐어요 · 펍 패널에서 테이블 팀으로 답해요')
    expect(pubNotice(state({ quiz }), state({ quiz: { ...quiz, answers: { t1: [1] } } }), players, 'me')).toBeUndefined()
    const playing = { players: ['me', 'friend'], throws: [], turnStartedAt: 1 }
    const throws = [['me', 50], ['friend', 20], ['me', 5], ['friend', 10], ['me', 5], ['friend', 5]].map(([participantId, score], at) => ({ participantId: String(participantId), score: Number(score), offset: 0, at }))
    expect(pubNotice(state({ darts: playing }), state({ darts: { ...playing, throws, finishedAt: 9, winner: 'me' } }), players, 'friend')).toBe('다트: 나님 승리 (60 : 35)')
    expect(pubNotice(state({ darts: playing }), state({ darts: { ...playing, finishedAt: 9, winner: null, stopped: true } }), players, 'me')).toBe('다트 경기가 중단됐어요')
  })
})
