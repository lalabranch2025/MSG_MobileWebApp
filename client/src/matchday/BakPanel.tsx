import { useEffect, useRef, useState } from 'react'
import type { Lounge } from '../useLounge'
import { getClub } from '../../../shared/clubs'
import {
  BAK_HIT_WINDOW, BAK_LATE_START_MS, BAK_SIDES, BAK_TARGET_AVERAGE, bakAim, bakAverage, bakSideOf, inBakZone, type BakSide,
} from '../../../shared/bakGame'
import { bakColors, claimDailyCoupon } from './bakLook'
import './bak.css'

const COUPON_DELAY_MS = 1_800
const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000))
function clock(ms: number) {
  const total = seconds(ms)
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')
}

/**
 * Halftime 박터트리기 on screen: the score card (top), join and throw buttons (bottom) and
 * the winner's demo coupon. The server judges every throw; this draws its state and sends
 * the moment the fan pressed (see shared/bakGame.ts).
 */
export function BakPanel({ lounge }: { lounge: Lounge }) {
  const state = lounge.bakState
  const open = Boolean(state && state.status !== 'closed')
  const self = lounge.players.find(player => player.id === lounge.selfId)
  const field = lounge.stadium.layout.field
  const online = lounge.status === 'online'
  const [now, setNow] = useState(() => lounge.serverNow())
  useEffect(() => {
    if (!open) return
    let frame = 0
    const step = () => { setNow(lounge.serverNow()); frame = requestAnimationFrame(step) }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [open, lounge.serverNow])

  // A short word on this fan's latest throw, once the server has judged it.
  const seen = useRef(0)
  const primed = useRef(false)
  const [flash, setFlash] = useState<{ hit: boolean; text: string; until: number } | null>(null)
  useEffect(() => {
    if (!state) return
    const mine = state.throws.filter(entry => entry.participantId === self?.participantId && entry.seq > seen.current).at(-1)
    if (state.throws.length) seen.current = Math.max(seen.current, ...state.throws.map(entry => entry.seq))
    // The first state only sets the mark: throws made before this screen joined are not news.
    if (!primed.current) { primed.current = true; return }
    if (!mine) return
    setFlash({ hit: mine.hit, text: mine.hit ? '명중!' : Math.abs(mine.offset) <= BAK_HIT_WINDOW * 1.6 ? '아깝다!' : '빗나감', until: performance.now() + 1200 })
  }, [state?.throws, self?.participantId])

  // The winner's coupon card: shown once per won round, one coupon a day in this browser.
  const [coupon, setCoupon] = useState<{ round: number; kind: 'new' | 'already' } | null>(null)
  // It waits a moment so the 박 opening and the confetti are seen first.
  const won = Boolean(state?.status === 'result' && self && state.result?.rewarded.includes(self.participantId)
    && now - state.result.at >= COUPON_DELAY_MS)
  useEffect(() => {
    if (won && state && coupon?.round !== state.round) setCoupon({ round: state.round, kind: claimDailyCoupon() })
  }, [won, state?.round])
  useEffect(() => { if (state?.status === 'playing' || !open) setCoupon(null) }, [state?.status, open])

  const mine = state && self ? state.joined[self.participantId] : undefined
  const score = state && self ? state.scores[self.participantId] : undefined
  const playing = state?.status === 'playing'
  const inZone = Boolean(mine && self && field && !self.seatId && inBakZone(field, mine.side, self.x, self.z))
  const ready = Boolean(playing && mine && now >= mine.readyAt)
  const late = Boolean(playing && mine && !score && now > state!.endsAt! - BAK_LATE_START_MS)
  const canThrow = online && ready && inZone && !late
  const throwNow = () => { if (canThrow) lounge.bak.throw() }
  // F throws too; the listener reads the latest state through a ref instead of re-binding every frame.
  const throwKey = useRef(throwNow)
  throwKey.current = throwNow
  const joinedSide = mine?.side
  useEffect(() => {
    if (!joinedSide || !playing) return
    function onKey(event: KeyboardEvent) {
      if (event.code !== 'KeyF' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      throwKey.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [joinedSide, playing])

  if (!state || !open || !self || !field) return null
  const colors = bakColors(state, lounge.stadium.id)
  const clubName = (side: BakSide) => getClub(state.teams[side].clubId).nameKo
  const supported = bakSideOf(state, self.team)
  const aim = playing && mine ? (ready ? bakAim(now - mine.readyAt) : 1) : 1
  const status = state.status === 'waiting'
    ? (state.opensAt !== undefined && state.opensAt > now ? `${clock(state.opensAt - now)} 뒤에 열려요` : '참가하면 10초 뒤 시작해요')
    : state.status === 'countdown' ? `${seconds(state.startsAt! - now)}초 뒤 시작`
    : playing ? `남은 시간 ${seconds(state.endsAt! - now)}초`
    : state.result?.winner ? `${clubName(state.result.winner)} 승리!` : '무승부!'
  const note = state.status === 'result'
    ? (state.result?.reason === 'target' ? `평균 ${BAK_TARGET_AVERAGE}회를 먼저 채웠어요.` : '시간이 끝났어요.') + (mine ? ' 곧 다음 판이 시작돼요.' : '')
    : !mine ? `1인당 평균 명중 ${BAK_TARGET_AVERAGE}회를 먼저 채우는 팀이 이겨요.`
    : !inZone ? '우리 팀 던지는 줄에서 던질 수 있어요.'
    : late ? '이번 판은 곧 끝나요. 다음 판에 함께해요.'
    : playing ? '바늘이 초록 칸에 올 때 던지세요.' : '줄에서 시작을 기다려요.'

  return <>
    <section className="bak-hud" aria-label="하프타임 박터트리기" data-status={state.status} data-side={mine?.side ?? ''}>
      <header><h2>하프타임 박터트리기</h2><span className="bak-status" data-testid="bak-status">{status}</span>
        {/* On phones the leave button moves up here, out of the crowded bottom of the view. */}
        {mine && <button type="button" className="bak-hud-leave" disabled={!online} onClick={lounge.bak.leave}>그만하기</button>}</header>
      <ul className="bak-teams">{BAK_SIDES.map(side => {
        const average = bakAverage(state, side)
        const joined = Object.values(state.joined).filter(entry => entry.side === side).length
        return <li key={side} data-side={side} data-mine={mine?.side === side} style={{ ['--team' as string]: colors[side] }}>
          <span>{clubName(side)}{state.teams[side].npc && <small> · 가상 응원단</small>}</span>
          <span className="bak-bar" role="meter" aria-label={`${clubName(side)} 1인당 평균 명중`} aria-valuemin={0}
            aria-valuemax={BAK_TARGET_AVERAGE} aria-valuenow={Math.min(BAK_TARGET_AVERAGE, average)}>
            <i style={{ width: `${Math.min(100, average / BAK_TARGET_AVERAGE * 100)}%` }}/></span>
          <b data-testid={`bak-average-${side}`}>{average.toFixed(1)}<small> · {joined}명</small></b>
        </li>
      })}</ul>
      {mine && <p className="bak-mine"><span data-testid="bak-mine">{clubName(mine.side)} 팀 · 내 명중 {score?.hits ?? 0}회 / {score?.throws ?? 0}번</span>
        {flash && performance.now() < flash.until && <span className="bak-flash" role="status" data-hit={flash.hit}>{flash.text}</span>}</p>}
      {mine && playing && <div className="bak-aim" aria-label="던지기 바늘" data-ready={ready} data-aim={aim.toFixed(2)}>
        <span className="bak-aim-marker" style={{ left: `${50 + aim * 46}%` }}/>
      </div>}
      <p className="bak-note">{note}</p>
    </section>
    <div className="bak-actions">
      {!mine ? (supported
        ? <button type="button" className="bak-join" disabled={!online} onClick={() => lounge.bak.join()}>박터트리기 참가<small>{clubName(supported)} 팀</small></button>
        : BAK_SIDES.map(side => <button key={side} type="button" className="bak-join" style={{ ['--team' as string]: colors[side] }}
          disabled={!online} onClick={() => lounge.bak.join(side)}>{clubName(side)} 팀으로 참가</button>))
        : <>
          {!inZone && <button type="button" className="bak-join" disabled={!online} onClick={() => lounge.bak.join()}>던지는 줄로 가기</button>}
          {playing && inZone && <button type="button" className="bak-throw" aria-keyshortcuts="F" disabled={!canThrow} onClick={throwNow}>
            <kbd aria-hidden="true">F</kbd>던지기</button>}
          <button type="button" className="bak-leave" disabled={!online} onClick={lounge.bak.leave}>그만하기</button>
        </>}
    </div>
    {coupon && <div className="bak-coupon" role="dialog" aria-label="체험용 쿠폰" data-kind={coupon.kind}>
      <p className="bak-coupon-eyebrow">박터트리기 승리 보상 · 체험용</p>
      <h3>쿠팡이츠 쿠폰</h3>
      <p>{coupon.kind === 'new' ? '오늘의 쿠폰을 받았어요. 시연이라 실제로 발급되지는 않아요.' : '오늘 쿠폰은 이미 받았어요. 쿠폰은 하루 1장이에요.'}</p>
      <button type="button" onClick={() => setCoupon(null)}>닫기</button>
    </div>}
  </>
}
