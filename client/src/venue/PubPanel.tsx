import { useEffect, useState } from 'react'
import type { Lounge } from '../useLounge'
import { getClub } from '../../../shared/clubs'
import {
  BAR_REACH, dartsAim, dartsThrower, dartsTotals, PUB_ITEM_LABELS, PUB_ITEMS, QUIZ_QUESTIONS, SCARF_CLUBS, type PubItem,
} from '../../../shared/pubGames'
import { tableFootprint } from '../../../shared/venues'
import type { PlazaStallId } from '../../../shared/plazaStalls'
import './venue.css'

const LETTERS = ['A', 'B', 'C', 'D']

/**
 * The pub's activities in one panel: the bar, a round for your table, the halftime quiz,
 * darts and club scarves. What you cannot do from where you are is shown with the reason.
 * The server decides every result; this only sends requests and draws the shared state.
 */
export function PubPanel({ lounge, onClose, onShop }: {
  lounge: Lounge; onClose: () => void;
  /** Opens the order window (see StallOrderDialog) on food or merchandise. */
  onShop: (service: PlazaStallId, foodReward: 'bar' | 'round' | 'none', party: number) => void;
}) {
  const layout = lounge.stadium.layout, spec = layout.indoor!
  const self = lounge.players.find(player => player.id === lounge.selfId)
  const seat = self?.seatId ? layout.seatById.get(self.seatId) : undefined
  const table = seat ? spec.tables.find(item => item.id === seat.tableId) : undefined
  const state = lounge.pubState
  const online = lounge.status === 'online'
  const [now, setNow] = useState(() => lounge.serverNow())
  const live = Boolean(state?.quiz && state.quiz.phase !== 'done') || Boolean(state?.darts && state.darts.finishedAt === undefined)
  useEffect(() => {
    if (!live) return
    let frame = 0
    const step = () => { setNow(lounge.serverNow()); frame = requestAnimationFrame(step) }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [live, lounge.serverNow])
  const name = (participantId: string) => participantId === self?.participantId ? '나'
    : lounge.players.find(player => player.participantId === participantId)?.nickname ?? '나간 팬'
  const tableLabel = (id: string) => spec.tables.find(item => item.id === id)?.label ?? id

  const bar = spec.tables.find(item => item.mingle)
  const barFootprint = bar && tableFootprint(bar)
  const nearBar = Boolean(self && bar && barFootprint && (table?.id === bar.id || (!seat && Math.hypot(
    Math.max(0, Math.abs(self.x - bar.x) - barFootprint.width / 2), Math.max(0, Math.abs(self.z - bar.z) - barFootprint.depth / 2)) <= BAR_REACH)))
  const [roundItem, setRoundItem] = useState<PubItem>('lemonade')
  const party = table && !table.mingle ? lounge.players.filter(player => player.seatId && layout.seatById.get(player.seatId)?.tableId === table.id) : []
  const tableRounds = table ? (state?.rounds ?? []).filter(round => round.tableId === table.id) : []
  const nextBuyer = party.map(player => ({ player, bought: tableRounds.filter(round => round.buyer === player.participantId).length }))
    .sort((a, b) => a.bought - b.bought)[0]?.player

  const quiz = state?.quiz
  const host = Boolean(self && lounge.room?.hostParticipantId === self.participantId)
  const question = quiz ? QUIZ_QUESTIONS[quiz.questions[quiz.current]] : undefined
  const myAnswer = quiz && table ? quiz.answers[table.id]?.[quiz.current] ?? null : null
  const scores = quiz ? Object.entries(quiz.scores).sort((a, b) => b[1] - a[1]) : []

  const darts = state?.darts
  const atOche = Boolean(self && !seat && layout.locationAt?.(self.x, self.z) === '다트 앞')
  const thrower = darts ? dartsThrower(darts) : undefined
  const myTurn = Boolean(darts && thrower === self?.participantId && darts.turnStartedAt !== undefined && now >= darts.turnStartedAt)
  const inGame = Boolean(darts && darts.finishedAt === undefined && self && darts.players.includes(self.participantId))
  const aim = darts?.turnStartedAt !== undefined && now >= darts.turnStartedAt ? dartsAim(now - darts.turnStartedAt) : 0
  const totals = darts ? dartsTotals(darts) : []

  const myScarf = state?.scarves.find(entry => entry.participantId === self?.participantId)
  return <section className="table-panel pub-panel" aria-label="펍 활동">
    <header><h2>The Corner Flag</h2><button type="button" aria-label="펍 패널 닫기" onClick={onClose}>×</button></header>
    {lounge.error && <p className="table-panel-note" role="status">{lounge.error}</p>}

    <section className="pub-section" aria-label="주문과 구매">
      <h3>집으로 주문 · 굿즈 <span className="pub-demo">시연</span></h3>
      <p className="table-panel-note">펍 메뉴를 쿠팡이츠로 집에 시키고, 구단 굿즈를 쿠팡 로켓배송으로 사는 흐름이에요. 실제 주문·결제는 일어나지 않아요.</p>
      <div className="pub-round">
        <button type="button" className="table-panel-eats-button" disabled={!online}
          onClick={() => onShop('truck', nearBar ? 'bar' : party.length ? 'round' : 'none', Math.max(0, party.length - 1))}>음식 주문</button>
        <button type="button" disabled={!online} onClick={() => onShop('stall', 'none', 0)}>굿즈 보기</button>
      </div>
    </section>

    <section className="pub-section" aria-label="바 주문">
      <h3>바 주문</h3>
      <p className="table-panel-note">{nearBar ? '하나 받아 들고 다녀요. 무료 가상 메뉴예요.' : '바 앞이나 바 스툴에서 주문할 수 있어요.'}</p>
      <div className="table-panel-menu pub-items">
        {PUB_ITEMS.map(item => <button key={item} type="button" aria-pressed={self?.carry === item} disabled={!online || !nearBar}
          onClick={() => lounge.pub.barOrder(item)}>{PUB_ITEM_LABELS[item]}</button>)}
      </div>
      <p className="table-panel-status" data-testid="pub-carry">들고 있는 것: {self?.carry ? PUB_ITEM_LABELS[self.carry] : '없음'}</p>
    </section>

    <section className="pub-section" aria-label="라운드 사기">
      <h3>라운드 사기</h3>
      {party.length ? <>
        <p className="table-panel-note">{table!.label}에 앉은 {party.length}명 모두에게 같은 메뉴를 한 번에 건네요.</p>
        <div className="pub-round">
          <select aria-label="라운드 메뉴" value={roundItem} onChange={event => setRoundItem(event.target.value as PubItem)}>
            {PUB_ITEMS.map(item => <option key={item} value={item}>{PUB_ITEM_LABELS[item]}</option>)}
          </select>
          <button type="button" className="table-panel-eats-button" disabled={!online} onClick={() => lounge.pub.buyRound(roundItem)}>한 잔씩 사기</button>
        </div>
        <p className="table-panel-note" data-testid="pub-rounds">이 테이블 라운드 {tableRounds.length}번{tableRounds.length ? ` · 최근: ${name(tableRounds.at(-1)!.buyer)}` : ''}
          {nextBuyer && ` · 다음 차례: ${name(nextBuyer.participantId)}`}</p>
      </> : <p className="table-panel-note">테이블·부스·정원 테이블에 앉으면 일행 모두에게 한 잔씩 살 수 있어요. 바 스툴은 라운드 대상이 아니에요.</p>}
    </section>

    <section className="pub-section" aria-label="하프타임 퀴즈">
      <h3>하프타임 퀴즈</h3>
      {quiz && quiz.phase !== 'done' && question ? <>
        <p className="table-panel-status" data-testid="quiz-question">{quiz.current + 1}/{quiz.questions.length} · {question.text}</p>
        <p className="table-panel-note">{quiz.phase === 'question' ? `남은 시간 ${Math.max(0, Math.ceil((quiz.phaseEndsAt - now) / 1000))}초 · ` : '정답 공개 · '}
          {table ? `${table.label} 팀으로 답해요` : '자리에 앉으면 그 테이블 팀으로 답할 수 있어요'}</p>
        <div className="pub-quiz-options">{question.options.map((option, index) => <button key={option} type="button"
          aria-pressed={myAnswer === index} data-correct={quiz.revealed[quiz.current] === index}
          disabled={!online || !table || quiz.phase !== 'question'} onClick={() => lounge.pub.quizAnswer(quiz.current, index)}>
          {LETTERS[index]}. {option}</button>)}</div>
      </> : <p className="table-panel-note">{quiz?.phase === 'done' ? '퀴즈가 끝났어요. 최종 점수는 칠판에 남아요.'
        : '방장이 시작하면 EPL 문제 5개가 나와요. 앉은 테이블이 한 팀이에요.'}</p>}
      {host && (!quiz || quiz.phase === 'done') && <button type="button" className="table-panel-eats-button" disabled={!online}
        onClick={lounge.pub.quizStart}>{quiz ? '퀴즈 다시 하기' : '하프타임 퀴즈 시작'}</button>}
      {scores.length > 0 && <ol className="pub-scores" aria-label="퀴즈 점수">{scores.map(([id, score]) =>
        <li key={id} data-team={id} data-mine={id === table?.id}><span>{tableLabel(id)}</span><b>{score}점</b></li>)}</ol>}
    </section>

    <section className="pub-section" aria-label="다트">
      <h3>다트</h3>
      {darts && darts.players.length > 0 && <ul className="pub-darts" aria-label="다트 점수">{darts.players.map((id, index) =>
        <li key={id} data-turn={thrower === id}><span>{name(id)}</span><b>{totals[index] ?? 0}점</b>
          <small>{darts.throws.filter(entry => entry.participantId === id).map(entry => entry.score).join(' · ')}</small></li>)}</ul>}
      <p className="table-panel-note" data-testid="darts-status">{!darts ? '다트 앞에 선 두 사람이 참가하면 시작해요.'
        : darts.finishedAt !== undefined ? (darts.stopped ? '경기가 중단됐어요.' : darts.winner ? `${name(darts.winner)} 승리!` : '무승부!')
        : darts.players.length < 2 ? '상대를 기다리고 있어요.' : `${name(thrower!)} 차례`}</p>
      {myTurn && <div className="pub-aim" aria-label="조준">
        <span className="pub-aim-marker" style={{ left: `${50 + aim * 46}%` }}/>
      </div>}
      <div className="pub-round">
        {inGame ? <>
          <button type="button" className="table-panel-eats-button" disabled={!online || !myTurn} onClick={lounge.pub.dartsThrow}>던지기</button>
          <button type="button" disabled={!online} onClick={lounge.pub.dartsLeave}>그만하기</button>
        </> : <button type="button" disabled={!online || !atOche} onClick={lounge.pub.dartsJoin}>참가하기</button>}
      </div>
      {!atOche && !inGame && <p className="table-panel-note">다트 앞(동쪽 벽, 오체 선 뒤)에 서면 참가할 수 있어요.</p>}
    </section>

    <section className="pub-section" aria-label="스카프 걸기">
      <h3>스카프 걸기</h3>
      <div className="table-panel-menu">{SCARF_CLUBS.map(club => <button key={club} type="button" aria-pressed={myScarf?.clubId === club}
        disabled={!online} onClick={() => lounge.pub.scarfHang(club)}>{getClub(club).nameKo}</button>)}</div>
      <p className="table-panel-note" data-testid="pub-scarves">천장 보에 걸린 팬 스카프 {state?.scarves.length ?? 0}개
        {myScarf ? ` · 내 스카프: ${getClub(myScarf.clubId).nameKo}` : ' · 가까운 빈 자리에 걸려요'}</p>
    </section>
  </section>
}
