import { useEffect, useState } from 'react'
import type { JoinRequest, WatchRoom } from '../../../shared/protocol'
import { isMatchdayStadium, type MatchdayMood } from '../../../shared/matchday'
import './matchday.css'

export type EntryChoices = Pick<JoinRequest, 'visibility' | 'mood' | 'access'>
export const MOOD_LABELS: Record<MatchdayMood, string> = { quiet: '조용히 관람', chat: '가벼운 대화', cheer: '열정 응원' }
type PublicRoom = WatchRoom & { participantCount: number; capacity: number }

export function MatchdayEntry({ stadiumId, invited, disabled, choices, onChange, onJoin }: {
  stadiumId: string; invited: boolean; disabled: boolean; choices: EntryChoices;
  onChange: (choices: EntryChoices) => void; onJoin: (roomId: string) => void;
}) {
  const [rooms, setRooms] = useState<PublicRoom[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const enabled = isMatchdayStadium(stadiumId)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (!enabled || invited || choices.visibility !== 'public') return
    const controller = new AbortController()
    let running = false
    const load = async () => {
      if (running) return
      running = true
      try {
        const base = import.meta.env.VITE_SERVER_URL || window.location.origin
        const url = new URL('/api/public-rooms', base)
        url.searchParams.set('stadiumId', stadiumId)
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) throw new Error('목록 불러오기 실패')
        const value = await response.json()
        if (!controller.signal.aborted) { setRooms(Array.isArray(value) ? value : []); setState('ready') }
      } catch { if (!controller.signal.aborted) setState('error') }
      finally { running = false }
    }
    setRooms([]); setState('loading'); void load()
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 10000)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [enabled, invited, choices.visibility, stadiumId, refresh])
  if (!enabled) return null
  return <div className="matchday-entry">
    <fieldset disabled={disabled} className="matchday-options">
      <legend>이용 유형 · 시연</legend>
      <label><input type="radio" name="demo-access" checked={choices.access !== 'match-ticket'} onChange={() => onChange({ ...choices, access: 'sports-pass' })}/> 스포츠패스</label>
      <label><input type="radio" name="demo-access" checked={choices.access === 'match-ticket'} onChange={() => onChange({ ...choices, access: 'match-ticket' })}/> 경기별 온라인 관람권</label>
      <small>실제 구매·인증 없이 체험합니다. 경기별 관람권은 신규 서비스 제안입니다.</small>
    </fieldset>
    {!invited && <>
      <fieldset disabled={disabled} className="matchday-options">
        <legend>누구와 함께 볼까요</legend>
        <label><input type="radio" name="room-visibility" checked={choices.visibility !== 'public'} onChange={() => onChange({ ...choices, visibility: 'private' })}/> 친구와 초대방</label>
        <label><input type="radio" name="room-visibility" checked={choices.visibility === 'public'} onChange={() => onChange({ ...choices, visibility: 'public' })}/> 혼자 와서 팬들과</label>
      </fieldset>
      {choices.visibility === 'public' && <div className="public-meetings">
        <label className="matchday-select">관람 성향<select aria-label="관람 성향" value={choices.mood ?? 'chat'} disabled={disabled} onChange={e => onChange({ ...choices, mood: e.target.value as MatchdayMood })}>
          {Object.entries(MOOD_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <p>최대 6명이 함께하는 공개 모임 · 음성 참여는 선택</p>
        {state === 'loading' && <p role="status">팬 모임을 찾고 있어요…</p>}
        {state === 'error' && <p role="alert">모임을 불러오지 못했어요. <button type="button" onClick={() => setRefresh(n => n + 1)}>다시 찾기</button></p>}
        {state === 'ready' && rooms.filter(room => room.mood === (choices.mood ?? 'chat')).length === 0 && <p>아직 이 성향의 모임이 없어요. 아래에서 첫 모임을 열어보세요.</p>}
        {rooms.filter(room => room.mood === (choices.mood ?? 'chat')).map(room => <button className="public-room" type="button" key={room.id} disabled={disabled || room.participantCount >= room.capacity} onClick={() => onJoin(room.id)}>
          <span>{MOOD_LABELS[room.mood ?? 'chat']} <small>{room.id.slice(-4)}</small></span><strong>{room.participantCount}/{room.capacity}명 · {room.participantCount >= room.capacity ? '정원 마감' : '합류'}</strong>
        </button>)}
      </div>}
    </>}
  </div>
}
