import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CHAT_MAX, NICKNAME_MAX } from '../../shared/protocol'
import { MATCH, scoreAt } from '../../shared/match'
import { Crest, Icon } from './ClubGraphics'
import type { useLounge } from './useLounge'

export type Lounge = ReturnType<typeof useLounge>

export function MatchCard({ seconds, joined }: { seconds: number; joined: boolean }) {
  const [home, away] = scoreAt(seconds)
  return <section className="card match-card" aria-labelledby="match-title">
    <div className="card-head"><h2 id="match-title"><Icon name="ball" size={17}/> 매치 센터</h2><span className="demo-label">가상 경기</span></div>
    <div className="scoreboard" aria-label={'포레스트 FC ' + home + ' 대 ' + away + ' 코랄 SC'} data-home={home} data-away={away}>
      <div className="team"><Crest/><strong>FOREST FC</strong></div>
      <div className="score"><b>{home}</b><span>:</span><b>{away}</b></div>
      <div className="team"><Crest coral/><strong>CORAL SC</strong></div>
    </div>
    <div className="match-foot"><span className="match-state"><i/>{joined ? '경기 진행 중' : '입장 대기'}</span><span>{MATCH.duration}초 데모 경기</span></div>
  </section>
}

export function GuestEntry({ lounge, ready }: { lounge: Lounge; ready: boolean }) {
  const [name, setName] = useState(lounge.nickname || '')
  const [validation, setValidation] = useState('')
  const disabled = lounge.joining || !ready || lounge.status !== 'online'
  const invite = new URLSearchParams(window.location.search).has('room')
  const status = lounge.joining ? '입장 중…' : lounge.status !== 'online' ? '서버 연결 중…' : !ready ? '경기장 준비 중…' : '라운지 입장'
  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled) return
    if (!name.trim()) { setValidation('사용할 닉네임을 입력하세요.'); return }
    const button = (event.nativeEvent as SubmitEvent).submitter
    lounge.join(name.trim(), button instanceof HTMLButtonElement && button.value === 'direct')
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
      <div className="field-head"><label htmlFor="nickname">닉네임</label><span>{Array.from(name).length} / {NICKNAME_MAX}</span></div>
      <div className="input-wrap"><Icon name="user" size={17}/><input id="nickname" value={name} onChange={e => { setName(Array.from(e.target.value).slice(0, NICKNAME_MAX).join('')); setValidation('') }} placeholder="닉네임 입력" autoComplete="off" aria-invalid={Boolean(validation || lounge.error)} aria-describedby={validation || lounge.error ? 'join-error' : undefined} required/></div>
      {(validation || lounge.error) && <p id="join-error" role="alert" className="form-error">{validation || lounge.error}</p>}
      <button type="submit" value="tunnel" className="primary-button" disabled={disabled}>{status} <Icon name="arrow" size={18}/></button>
      <button type="submit" value="direct" className="secondary-button" disabled={disabled}><Icon name="watch" size={16}/> 바로 관람</button>
    </form>
  </section>
}

export function RoomCard({ lounge }: { lounge: Lounge }) {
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
    <ul className="members">{lounge.players.map(p => <li key={p.id}><i style={{ background: p.color }}/><span>{p.nickname}</span>{p.id === lounge.selfId && <small>나</small>}</li>)}</ul>
    <button className="primary-button" type="button" aria-label="초대 링크 복사" onClick={copyLink}><Icon name={copy === 'done' ? 'check' : 'link'} size={17}/>{copy === 'done' ? '링크를 복사했어요' : '초대 링크 복사'}</button>
    {copy === 'manual' && <label className="copy-field">아래 링크를 복사해 주세요<input value={link} readOnly ref={linkField} onClick={e => e.currentTarget.select()}/></label>}
    <button className="leave-button" type="button" aria-label="나가기" onClick={lounge.leave}><Icon name="exit" size={15}/> 관람방 나가기</button>
  </section>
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
