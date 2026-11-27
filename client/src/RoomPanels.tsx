import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { CHAT_MAX, NICKNAME_MAX } from '../../shared/protocol'
import { getMatch, scoreAt, type MatchDefinition } from '../../shared/match'
import { teamKit } from '../../shared/teamKits'
import { getClub } from '../../shared/clubs'
import { getStadium, PLAYABLE_STADIUMS, VENUES, type StadiumDefinition } from '../../shared/stadiums'
import { VENUE_MATCH_IDS } from '../../shared/venues'
import { Crest, Icon } from './ClubGraphics'
import type { Lounge } from './useLounge'
import './friendLocator.css'
import { MatchdayEntry, MOOD_LABELS, type EntryChoices } from './matchday/MatchdayEntry'
import { EQUIPMENT_LABELS, equipmentForStadium, isMatchdayStadium } from '../../shared/matchday'
import { chosenEquipment, chosenTeam } from '../../shared/avatarChoice'
import { AvatarLocker, type LockerLook } from './player/AvatarLocker'
import { loadAvatarPrefs, saveAvatarPrefs } from './player/avatarPrefs'
import { DEFAULT_FUR, FUR_COLOURS, HAT_LABELS, lookOf } from '../../shared/avatarLook'

/** Kit colour for a guest the server has not dressed yet (the slot colour comes on joining). */
const ENTRY_JERSEY = '#507cac'

export function MatchCard({ match, seconds, joined }: { match: MatchDefinition; seconds: number; joined: boolean }) {
  const [home, away] = scoreAt(seconds, match)
  return <section className="card match-card" aria-labelledby="match-title">
    <div className="card-head"><h2 id="match-title"><Icon name="ball" size={17}/> 매치 센터</h2><span className="demo-label">데모 경기</span></div>
    <div className="scoreboard" aria-label={`${match.homeKo} ${home} 대 ${away} ${match.awayKo}`} data-home={home} data-away={away}>
      <div className="team"><Crest clubId={match.homeClubId}/><strong>{match.homeKo}</strong></div>
      <div className="score"><b>{home}</b><span>:</span><b>{away}</b></div>
      <div className="team"><Crest coral clubId={match.awayClubId}/><strong>{match.awayKo}</strong></div>
    </div>
    <div className="match-foot"><span className="match-state"><i/>{joined ? '경기 진행 중' : '입장 대기'}</span><span>{match.duration}초 데모 경기</span></div>
  </section>
}

function PlaceChoice({ place, lounge }: { place: StadiumDefinition; lounge: Lounge }) {
  return <label className="stadium-choice">
    <input type="radio" name="stadium" value={place.id} checked={lounge.stadium.id === place.id}
      onChange={() => lounge.selectStadium(place.id)}/>
    <span className="stadium-choice-content">
      <img className="stadium-choice-image" src={'/stadiums/' + place.id + '-preview.png'} alt="" width="240" height="135"/>
      <span><strong>{place.name}</strong><small>{place.tagline ?? getClub(place.clubId).nameKo}</small></span>
    </span>
  </label>
}

export function GuestEntry({ lounge, ready }: { lounge: Lounge; ready: boolean }) {
  const [name, setName] = useState(lounge.nickname || '')
  const [validation, setValidation] = useState('')
  const [choices, setChoices] = useState<EntryChoices>({ visibility: 'private', mood: 'chat', access: 'sports-pass' })
  const [prefs, setPrefs] = useState(loadAvatarPrefs)
  const [locker, setLocker] = useState(false)
  // What the saved choices become in this room: its match's sides and its stadium's props.
  const match = getMatch(lounge.matchId)
  const look: LockerLook = {
    team: chosenTeam(prefs.team, [match.homeClubId, match.awayClubId]),
    equipment: chosenEquipment(prefs.equipment[lounge.stadium.id], lounge.stadium.id),
    fur: prefs.fur ?? DEFAULT_FUR,
    hat: prefs.hat ?? 'none',
  }
  // What the join request carries from the locker.
  const dress = { team: look.team, equipment: look.equipment, look: { fur: look.fur, hat: look.hat } }
  const disabled = lounge.joining || lounge.inviteLoading || !ready || lounge.status !== 'online'
  const invite = new URLSearchParams(window.location.search).has('room')
  const matchday = isMatchdayStadium(lounge.stadium.id)
  const status = lounge.joining ? '입장 중…' : lounge.status !== 'online' ? '서버 연결 중…' : lounge.inviteLoading ? '초대방 확인 중…' : !ready ? '경기장 준비 중…' : '라운지 입장'
  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled) return
    if (!name.trim()) { setValidation('사용할 닉네임을 입력하세요.'); return }
    const button = (event.nativeEvent as SubmitEvent).submitter
    lounge.join(name.trim(), button instanceof HTMLButtonElement && button.value === 'direct', { ...(matchday ? choices : {}), ...dress })
  }
  if (lounge.expired) return <section className="card entry-card">
    <h2>관람방이 종료됐어요</h2><p className="card-description">새 관람방을 만들고 친구에게 링크를 보내세요.</p>
    <button type="button" className="primary-button" onClick={lounge.newRoom}>새 관람방 만들기 <Icon name="arrow"/></button>
  </section>
  return <section className="card entry-card" aria-labelledby="entry-title">
    <div className="entry-glyph"><Icon name={invite ? 'users' : 'enter'} size={21}/></div>
    <h2 id="entry-title">{invite ? '친구의 관람방' : '나의 관람방 열기'}</h2>
    <p className="card-description">{invite ? '닉네임을 정하고 같은 응원석에 합류하세요.' : '닉네임으로 입장한 뒤 친구를 초대하세요.'}</p>
    <form onSubmit={join}>
      {invite ? <p className="invite-stadium"><Icon name="pin" size={15}/>{lounge.inviteLoading ? '초대받은 구장 확인 중…' : lounge.stadium.name}</p>
        : <>
          {/* One radio group keeps stadiums and venues mutually exclusive under the same name. */}
          <fieldset className="stadium-picker" disabled={lounge.joining}>
            <legend>어디서 볼까요?</legend>
            <p className="stadium-group">경기장</p>
            {PLAYABLE_STADIUMS.map(place => <PlaceChoice key={place.id} place={place} lounge={lounge}/>)}
            <p className="stadium-group">집관 장소</p>
            {VENUES.map(place => <PlaceChoice key={place.id} place={place} lounge={lounge}/>)}
          </fieldset>
          {lounge.stadium.kind === 'venue' && <fieldset className="match-picker" disabled={lounge.joining}>
            <legend>어떤 경기를 볼까요?</legend>
            {VENUE_MATCH_IDS.map(id => {
              const option = getMatch(id)
              return <label key={id} className="match-choice">
                <input type="radio" name="match" value={id} checked={lounge.matchId === id} onChange={() => lounge.selectMatch(id)}/>
                <span><strong>{option.homeKo} vs {option.awayKo}</strong><small>{getStadium(option.stadiumId).name} 데모 경기</small></span>
              </label>
            })}
          </fieldset>}
        </>}
      <div className="field-head"><label htmlFor="nickname">닉네임</label><span>{Array.from(name).length} / {NICKNAME_MAX}</span></div>
      <div className="input-wrap"><Icon name="user" size={17}/><input id="nickname" value={name} onChange={e => { setName(Array.from(e.target.value).slice(0, NICKNAME_MAX).join('')); setValidation('') }} placeholder="닉네임 입력" autoComplete="off" aria-invalid={Boolean(validation || lounge.error)} aria-describedby={validation || lounge.error ? 'join-error' : undefined} required/></div>
      {(validation || lounge.error) && <p id="join-error" role="alert" className="form-error">{validation || lounge.error}</p>}
      <MyBear look={look} match={match} stadiumId={lounge.stadium.id} disabled={lounge.joining || lounge.inviteLoading} onEdit={() => setLocker(true)}/>
      <AvatarLocker open={locker} where="entry" match={match} stadiumId={lounge.stadium.id} jersey={ENTRY_JERSEY} value={look}
        onClose={() => setLocker(false)}
        onSave={next => setPrefs(saveAvatarPrefs({ team: next.team, stadiumId: lounge.stadium.id, equipment: next.equipment, fur: next.fur, hat: next.hat }))}/>
      <MatchdayEntry stadiumId={lounge.stadium.id} invited={invite} disabled={disabled} choices={choices} onChange={setChoices} onJoin={roomId => {
        if (!name.trim()) { setValidation('사용할 닉네임을 입력하세요.'); document.getElementById('nickname')?.focus(); return }
        lounge.join(name.trim(), false, { ...choices, roomId, ...dress })
      }}/>
      <button type="submit" value="tunnel" className="primary-button" disabled={disabled}>{matchday && !invite && choices.visibility === 'public' && !disabled ? '공개 모임 시작' : status} <Icon name="arrow" size={18}/></button>
      <button type="submit" value="direct" className="secondary-button" disabled={disabled}><Icon name="watch" size={16}/> 바로 관람</button>
    </form>
  </section>
}

/** Entry summary of the look the bear will enter with, and the way into the locker. */
function MyBear({ look, match, stadiumId, disabled, onEdit }: {
  look: LockerLook; match: MatchDefinition; stadiumId: string; disabled: boolean; onEdit: () => void
}) {
  const kit = teamKit(look.team, ENTRY_JERSEY)
  const team = look.team === match.homeClubId ? match.homeKo + ' 유니폼' : look.team === match.awayClubId ? match.awayKo + ' 유니폼' : '팀 없음'
  const prop = look.equipment ? EQUIPMENT_LABELS[look.equipment] : equipmentForStadium(stadiumId).length ? '소품 없음' : ''
  return <div className="my-bear" data-team={look.team ?? ''} data-equipment={look.equipment ?? ''} data-fur={look.fur} data-hat={look.hat}>
    <i aria-hidden="true" className="locker-swatch" style={{ background: kit.shirt, borderColor: kit.sleeves === kit.shirt ? kit.collar : kit.sleeves }}/>
    <span className="my-bear-text"><strong>내 곰</strong><small>{[team, look.hat === 'none' ? '' : HAT_LABELS[look.hat], prop, FUR_COLOURS[look.fur].label + ' 털'].filter(Boolean).join(' · ')}</small></span>
    <button type="button" className="my-bear-edit" disabled={disabled} onClick={onEdit}><Icon name="shirt" size={15}/> 꾸미기</button>
  </div>
}

export function RoomCard({ lounge, onLocate }: { lounge: Lounge; onLocate?: (playerId: string) => void }) {
  const [copy, setCopy] = useState<'idle' | 'done' | 'manual'>('idle')
  const linkField = useRef<HTMLInputElement>(null)
  const inviteURL = new URL('/', window.location.origin)
  if (lounge.room) inviteURL.searchParams.set('room', lounge.room.id)
  const link = inviteURL.href
  async function copyLink() {
    try { await navigator.clipboard.writeText(link); setCopy('done') }
    catch { setCopy('manual'); requestAnimationFrame(() => { linkField.current?.focus(); linkField.current?.select() }) }
  }
  useEffect(() => {
    if (copy !== 'done') return
    const timeout = window.setTimeout(() => setCopy('idle'), 2200)
    return () => clearTimeout(timeout)
  }, [copy])
  return <section className="card entry-card" aria-label="나의 관람방">
    <div className="card-head"><h2><Icon name="users" size={18}/> 나의 관람방</h2><span className="member-count">{lounge.players.length}명</span></div>
    {lounge.room?.visibility === 'public' && <p className="meeting-label">공개 모임 · {MOOD_LABELS[lounge.room.mood ?? 'chat']} · 최대 6명</p>}
    <ul className="members">{lounge.players.map(p => {
      if (p.id === lounge.selfId || !onLocate) return <li key={p.id}><i style={{ background: p.color }}/><span>{p.nickname}</span>{p.id === lounge.selfId && <small>나</small>}</li>
      const sameName = lounge.players.some(other => other.id !== p.id && other.id !== lounge.selfId && other.nickname === p.nickname)
      const suffix = sameName ? '#' + (p.participantId ?? p.id).slice(-4) : undefined
      return <li key={p.id} className="locatable-member">
        <button type="button" className="locate-member" aria-label={p.nickname + ' 방향 찾기'} title={p.nickname + ' 방향 찾기'}
          aria-description={suffix} onClick={() => onLocate(p.id)}>
          <i style={{ background: p.color }}/><span>{p.nickname}</span>{suffix && <small>{suffix}</small>}<Icon name="pin" size={15}/>
        </button>
      </li>
    })}</ul>
    {lounge.room && <TeamPicker lounge={lounge} match={getMatch(lounge.room.matchId)}/>}
    <button className="primary-button" type="button" aria-label="초대 링크 복사" onClick={copyLink}><Icon name={copy === 'done' ? 'check' : 'link'} size={17}/>{copy === 'done' ? '링크를 복사했어요' : '초대 링크 복사'}</button>
    {copy === 'manual' && <label className="copy-field">아래 링크를 복사해 주세요<input value={link} readOnly ref={linkField} onClick={e => e.currentTarget.select()}/></label>}
    <button className="leave-button" type="button" aria-label="나가기" onClick={lounge.leave}><Icon name="exit" size={15}/> 관람방 나가기</button>
  </section>
}

/** Supported team for this match; the bear wears its kit and everyone in the room sees it. */
function TeamPicker({ lounge, match }: { lounge: Lounge; match: MatchDefinition }) {
  const self = lounge.players.find(p => p.id === lounge.selfId)
  const current = self?.team ?? null
  const [locker, setLocker] = useState(false)
  const own = self ? lookOf(self) : { fur: DEFAULT_FUR, hat: 'none' as const }
  const worn: LockerLook = { team: current, equipment: self?.equipment ?? null, fur: own.fur, hat: own.hat }
  function save(next: LockerLook) {
    if (next.team !== worn.team) lounge.setTeam(next.team)
    if (next.fur !== worn.fur || next.hat !== worn.hat) lounge.setLook({ fur: next.fur, hat: next.hat })
    if (next.equipment !== worn.equipment && isMatchdayStadium(lounge.stadium.id)) lounge.equip(next.equipment)
  }
  const options: [string | null, string][] = [[match.homeClubId, match.homeKo], [match.awayClubId, match.awayKo], [null, '팀 없음']]
  return <fieldset className="team-picker" disabled={lounge.status !== 'online' || !self}>
    <legend>응원 팀 · 곰이 이 팀 유니폼을 입어요</legend>
    {options.map(([clubId, name]) => {
      const kit = teamKit(clubId, self?.color ?? '#507cac')
      return <button key={clubId ?? 'none'} type="button" aria-pressed={current === clubId} onClick={() => lounge.setTeam(clubId)}>
        <i aria-hidden="true" style={{ background: kit.shirt, borderColor: kit.sleeves === kit.shirt ? kit.collar : kit.sleeves }}/>{name}
      </button>
    })}
    <button type="button" className="locker-open" onClick={() => setLocker(true)}><Icon name="shirt" size={15}/> 꾸미기</button>
    <AvatarLocker open={locker} where="room" match={match} stadiumId={lounge.stadium.id} jersey={self?.color ?? ENTRY_JERSEY} value={worn}
      onClose={() => setLocker(false)} onSave={save}/>
  </fieldset>
}

function MuteButton({ label, name = label, color, muted, toggle }: {
  label: string; name?: string; color?: string; muted: boolean; toggle: () => void
}) {
  return <button type="button" className="mute-option" aria-label={name} aria-pressed={muted} onClick={toggle}>
    <span className="mute-label">{color && <i aria-hidden="true" style={{ background: color }}/>} {label}</span>
    <span className="mute-state">{muted ? '음소거 중' : '허용'}</span>
  </button>
}

export function VoiceSettings({ lounge, dialog, onClose }: {
  lounge: Lounge; dialog: RefObject<HTMLDialogElement | null>; onClose: () => void
}) {
  const { voice } = lounge
  const others = lounge.players.filter(p => p.id !== lounge.selfId)
  return <dialog id="voice-settings" ref={dialog} className="voice-settings" aria-labelledby="voice-settings-title" onClose={onClose}>
    <div className="card-head"><h2 id="voice-settings-title"><Icon name="settings"/> 음성 설정</h2>
      <button type="button" className="icon-button" aria-label="음성 설정 닫기" onClick={() => dialog.current?.close()}><Icon name="close"/></button>
    </div>
    <MuteButton label="내 마이크 음소거" muted={voice.micMuted} toggle={voice.toggleMicMute}/>
    <MuteButton label="모든 참가자 음소거" muted={voice.incomingMuted} toggle={voice.toggleIncomingMute}/>
    <h3>참가자별 음소거</h3>
    {voice.incomingMuted && <p>모든 참가자 음소거를 해제하면 아래 설정대로 들립니다.</p>}
    {others.length === 0 && <p>아직 다른 참가자가 없습니다.</p>}
    {others.map(p => {
      const participantId = p.participantId ?? p.id
      return <MuteButton key={participantId} label={p.nickname} name={p.nickname + ' 음소거'} color={p.color} muted={voice.mutedParticipants.has(participantId)}
        toggle={() => voice.toggleParticipantMute(participantId)}/>
    })}
  </dialog>
}

export function ChatDrawer({ lounge, close }: { lounge: Lounge; close: () => void }) {
  const [text, setText] = useState('')
  const history = useRef<HTMLDivElement>(null)
  const followChat = useRef(true)
  const closeButton = useRef<HTMLButtonElement>(null)
  useEffect(() => { closeButton.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    if (followChat.current && history.current) history.current.scrollTop = history.current.scrollHeight
  }, [lounge.messages])
  const connected = lounge.status === 'online' && Boolean(lounge.selfId)
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!text.trim() || !connected) return
    followChat.current = true
    lounge.chat(text.trim())
    setText('')
  }
  return <aside className="chat-drawer" id="watch-chat" aria-labelledby="chat-title">
    <div className="chat-heading"><h2 id="chat-title"><Icon name="chat" size={18}/> 관람방 채팅</h2><button type="button" className="icon-button" ref={closeButton} onClick={close} aria-label="채팅 닫기"><Icon name="close"/></button></div>
    <div className="message-list" ref={history} role="log" aria-label="채팅 기록" onScroll={e => {
      const el = e.currentTarget
      followChat.current = el.scrollHeight - el.scrollTop - el.clientHeight < 35
    }}>{lounge.messages.length ? lounge.messages.map(m => <div key={m.id} className="message"><b>{m.nickname}</b><p>{m.text}</p></div>) : <p className="empty-chat">같이 보는 친구에게 인사를 건네보세요.</p>}</div>
    {lounge.error && <p className="form-error" role="alert">{lounge.error}</p>}
    <form className="chat-form" onSubmit={send}><input aria-label="채팅 메시지" value={text} onChange={e => setText(Array.from(e.target.value).slice(0, CHAT_MAX).join(''))} placeholder="메시지 입력…" autoComplete="off"/><button type="submit" aria-label="전송" disabled={!connected || !text.trim()}><Icon name="send" size={17}/></button></form>
  </aside>
}
