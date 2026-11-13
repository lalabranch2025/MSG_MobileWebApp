import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import { CHAT_MAX, NICKNAME_MAX, type Emote } from '../../shared/protocol'
import { inCheerZone, insideTunnel } from '../../shared/movement'
import { Brand, Crest, Icon } from './ClubGraphics'
import { useLounge } from './useLounge'
import './styles.css'

const World = lazy(() => import('./world/World'))

type Lounge = ReturnType<typeof useLounge>
const reactions: { kind: Emote; label: string }[] = [
  { kind: 'wave', label: '손 흔들기' }, { kind: 'cheer', label: '응원하기' }, { kind: 'heart', label: '하트' },
]

function MatchCard() {
  return <section className="match-card" aria-labelledby="match-title">
    <svg className="match-pitch" aria-hidden="true" viewBox="0 0 300 200" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor">
      <g transform="rotate(-22 240 100)" strokeWidth="1.15"><rect x="165" y="-28" width="175" height="218" rx="2"/><path d="M165 81h175"/><circle cx="252" cy="81" r="28"/><path d="M212-28v33h81v-33M212 190v-33h81v33"/></g>
    </svg>
    <div className="match-heading"><h2 id="match-title"><Icon name="ball" size={17}/> 매치 센터</h2><span className="fiction-label">가상 경기</span></div>
    <div className="scoreboard" aria-label="포레스트 FC 2 대 1 코랄 SC">
      <div className="team"><Crest/><strong>FOREST FC</strong></div>
      <div className="score"><b>2</b><span>:</span><b>1</b></div>
      <div className="team"><Crest coral/><strong>CORAL SC</strong></div>
    </div>
  </section>
}

function KeyGuide() {
  return <div className="keys" aria-label="이동 키"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></div>
}

function Guide({ guideRef }: { guideRef: RefObject<HTMLDialogElement | null> }) {
  return <dialog className="guide-dialog" ref={guideRef} aria-labelledby="guide-title">
    <div className="panel-heading"><h2 id="guide-title">이용 가이드</h2><button type="button" className="plain-icon" aria-label="가이드 닫기" onClick={() => guideRef.current?.close()}><Icon name="close"/></button></div>
    <dl className="guide-list">
      <div><dt><Icon name="enter"/> 입장</dt><dd>선수 입장 터널에서 출발합니다. 앞쪽 출구를 지나 양쪽 응원석 사이로 걸어가세요.</dd></div>
      <div><dt><Icon name="keyboard"/> 이동</dt><dd>WASD나 방향키로 움직이세요. 터치 화면에서는 광장의 방향 버튼을 누르세요.</dd></div>
      <div><dt><Icon name="camera"/> 시점</dt><dd>입장하면 카메라가 아바타 뒤를 따라갑니다. 카메라 버튼으로 광장 전경을 볼 수 있어요.</dd></div>
      <div><dt><Icon name="chat"/> 대화와 응원</dt><dd>라운지 채팅에 메시지를 쓰거나, 광장 아래의 감정 표현을 선택하세요.</dd></div>
    </dl>
  </dialog>
}

function TouchPad({ input }: { input: RefObject<{ x: number; z: number }> }) {
  const directions = [
    { label: '위로 이동', x: 0, z: -1, angle: 0, area: 'north' },
    { label: '왼쪽으로 이동', x: -1, z: 0, angle: -90, area: 'west' },
    { label: '아래로 이동', x: 0, z: 1, angle: 180, area: 'south' },
    { label: '오른쪽으로 이동', x: 1, z: 0, angle: 90, area: 'east' },
  ]
  const stop = useCallback(() => { input.current = { x: 0, z: 0 } }, [input])
  useEffect(() => {
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', stop)
    return () => { stop(); window.removeEventListener('blur', stop); document.removeEventListener('visibilitychange', stop) }
  }, [stop])
  return <div className="touch-pad" aria-label="터치 이동">
    {directions.map(({ label, x, z, angle, area }) => <button
      key={label} type="button" aria-label={label} style={{ gridArea: area }}
      onPointerDown={event => {
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        input.current = { x, z }
      }}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    ><Icon name="up" size={18} style={{ transform: 'rotate(' + angle + 'deg)' }}/></button>)}
  </div>
}

function GuestEntry({ lounge, ready }: { lounge: Lounge; ready: boolean }) {
  const [name, setName] = useState(lounge.nickname || '')
  const [validation, setValidation] = useState('')
  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) { setValidation('사용할 닉네임을 입력하세요.'); return }
    setValidation('')
    lounge.join(name.trim())
  }
  const error = validation || lounge.error
  let buttonText = '라운지 입장'
  if (lounge.status === 'offline') buttonText = '서버 재연결 중…'
  else if (lounge.status === 'connecting') buttonText = '서버 연결 중…'
  else if (!ready) buttonText = '광장 준비 중…'
  else if (lounge.joining) buttonText = '입장 중…'
  return <section className="card guest-card" aria-labelledby="entry-title">
    <div className="entry-icon"><Icon name="enter" size={21}/></div>
    <h2 id="entry-title">라운지 입장</h2>
    <p className="panel-description">광장에서 사용할 닉네임을 정해주세요.</p>
    <form onSubmit={join}>
      <div className="field-head"><label htmlFor="nickname">닉네임</label><span>{Array.from(name).length} / {NICKNAME_MAX}</span></div>
      <div className="input-wrap"><Icon name="user" size={17}/><input id="nickname" value={name} onChange={e => { setName(Array.from(e.target.value).slice(0, NICKNAME_MAX).join('')); setValidation('') }} placeholder="닉네임 입력" autoComplete="off" aria-invalid={Boolean(error)} aria-describedby={error ? 'entry-error' : undefined} required/></div>
      {error && <p id="entry-error" role="alert" className="form-error">{error}</p>}
      <button className="primary-button" disabled={lounge.joining || lounge.status !== 'online' || !ready}>{buttonText}<Icon name="arrow" size={19}/></button>
    </form>
  </section>
}

function SocialPanel({ lounge }: { lounge: Lounge }) {
  const [panel, setPanel] = useState<'chat' | 'roster'>('chat')
  const [text, setText] = useState('')
  const history = useRef<HTMLDivElement>(null)
  const followChat = useRef(true)
  useEffect(() => {
    if (followChat.current && history.current) history.current.scrollTop = history.current.scrollHeight
  }, [lounge.messages, panel])
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!text.trim()) return
    lounge.chat(text.trim())
    setText('')
    followChat.current = true
  }
  return <section className="card social-card" aria-label="라운지 소셜">
    <div className="social-heading">
      <span className="member-avatar"><Icon name="user" size={18}/></span>
      <strong>{lounge.nickname}</strong>
      <button type="button" className="leave-button" onClick={lounge.leave}><Icon name="exit" size={14}/> 나가기</button>
    </div>
    <div className="social-tabs">
      <button type="button" aria-pressed={panel === 'chat'} onClick={() => setPanel('chat')}><Icon name="chat" size={16}/> 라운지 채팅</button>
      <button type="button" aria-pressed={panel === 'roster'} onClick={() => setPanel('roster')}><Icon name="users" size={16}/> 참가자 {lounge.players.length}</button>
    </div>
    {panel === 'chat' ? <>
      <div className="message-list" ref={history} role="log" aria-label="채팅 기록" onScroll={e => {
        const el = e.currentTarget
        followChat.current = el.scrollHeight - el.scrollTop - el.clientHeight < 35
      }}>
        {lounge.messages.length ? lounge.messages.map(message => <div key={message.id} className="message"><b>{message.nickname}</b><p>{message.text}</p></div>) : <p className="empty-chat"><Icon name="chat" size={23}/>첫 메시지로 인사를 건네보세요.</p>}
      </div>
      <form className="chat-form" onSubmit={send}>
        <input aria-label="채팅 메시지" value={text} onChange={e => setText(Array.from(e.target.value).slice(0, CHAT_MAX).join(''))} placeholder="메시지 입력…" autoComplete="off"/>
        <button type="submit" aria-label="전송" title="전송" disabled={!text.trim() || lounge.status !== 'online'}><Icon name="send" size={17}/></button>
      </form>
    </> : <ul className="roster">{lounge.players.map(player => <li key={player.id}><i style={{ backgroundColor: player.color }}/><span>{player.nickname}</span>{player.id === lounge.selfId && <small>나</small>}</li>)}</ul>}
    {lounge.error && <p role="alert" className="form-error">{lounge.error}</p>}
  </section>
}

export default function App() {
  const lounge = useLounge()
  const input = useRef({ x: 0, z: 0 })
  const [resetView, setResetView] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  const guide = useRef<HTMLDialogElement>(null)
  const scene = useRef<HTMLElement>(null)
  const inRoom = Boolean(lounge.selfId)
  const self = lounge.players.find(player => player.id === lounge.selfId)
  let location = '클럽하우스 광장'
  if (self && insideTunnel(self.x, self.z)) location = '선수 입장 터널'
  if (self && inCheerZone(self.x, self.z)) location = '전광판 앞 응원 구역'
  useEffect(() => {
    const syncFullscreen = () => setExpanded(document.fullscreenElement === scene.current)
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => document.removeEventListener('fullscreenchange', syncFullscreen)
  }, [])
  useEffect(() => {
    if (!expanded) return
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setExpanded(false) }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [expanded])
  async function expand() {
    if (document.fullscreenElement) { await document.exitFullscreen(); return }
    if (!expanded && scene.current?.requestFullscreen) {
      try { await scene.current.requestFullscreen(); return } catch { /* Embedded browsers can use the viewport fallback. */ }
    }
    setExpanded(!expanded)
  }
  const connectionLabel = { online: '서버 연결됨', offline: '연결 끊김', connecting: '연결 중' }[lounge.status]
  return <>
    <header className="masthead">
      <div className="masthead-inner">
        <Brand/>
        <nav className="main-nav" aria-label="주 메뉴"><a href="#lounge" aria-current="page"><Icon name="world" size={16}/> 월드 라운지</a><button type="button" onClick={() => guide.current?.showModal()}><Icon name="guide" size={16}/> 이용 가이드</button></nav>
        <span className={'connection ' + lounge.status} role="status"><i/>{connectionLabel}</span>
      </div>
    </header>
    <main className="page" id="lounge">
      <div className="page-title"><h1>스포츠 라운지<span className="title-period" aria-hidden="true">.</span></h1><p>가상의 스포츠 광장에서 팬들과 만나고 함께 응원하세요.</p></div>
      <div className="layout">
        <div className="world-column">
          <section className={'world-card' + (expanded ? ' expanded' : '')} ref={scene} aria-label="클럽하우스 광장">
            <div className="stage">
              <Suspense fallback={<div className="world-loading" role="status">3D 광장을 불러오는 중…</div>}>
                <World players={lounge.players} selfId={lounge.selfId} onMove={lounge.move} input={input} resetView={resetView} onReady={onReady} correction={lounge.correction}/>
              </Suspense>
              <div className="stage-tools">
                <span className="preview-tag"><i/>{inRoom ? location : '월드 미리보기'}</span>
                <div className="view-buttons"><button type="button" disabled={!ready} aria-label="카메라 시점 전환" title="카메라 시점 전환" onClick={() => setResetView(v => v + 1)}><Icon name="camera" size={17}/></button><button type="button" aria-label={expanded ? '전체 화면 닫기' : '전체 화면'} title={expanded ? '전체 화면 닫기' : '전체 화면'} onClick={expand}><Icon name={expanded ? 'shrink' : 'expand'} size={16}/></button></div>
              </div>
              {inRoom && <TouchPad input={input}/>}
            </div>
            <div className="world-caption">
              <div className="world-name"><div className="pin-tile"><Icon name="pin" size={22}/></div><div><div className="world-subtitle">FOOTBALL CLUBHOUSE</div><h2>클럽하우스 광장</h2></div></div>
              {inRoom ? <div className="reaction-bar" aria-label="감정 표현">{reactions.map(({ kind, label }) => <button type="button" key={kind} className={kind === 'cheer' ? 'cheer-action' : undefined} title={label} aria-label={label} onClick={() => lounge.emote(kind)}><Icon name={kind} size={18}/>{kind === 'cheer' && <span>응원</span>}</button>)}</div> : <span className="world-type"><Icon name="ball" size={14}/> 풋볼 라운지</span>}
            </div>
          </section>
          <div className="controls-strip"><span className="controls-title"><Icon name="keyboard" size={18}/> 조작 방법</span><div className="desktop-move"><KeyGuide/><span>또는 방향키로 이동</span></div><span className="mobile-move">방향 버튼으로 이동</span><button className="details-button" type="button" onClick={() => guide.current?.showModal()}>자세히 <Icon name="arrow" size={14}/></button></div>
        </div>
        <aside className="sidebar">
          {inRoom ? <SocialPanel lounge={lounge}/> : <GuestEntry lounge={lounge} ready={ready}/>}
          <MatchCard/>
        </aside>
      </div>
    </main>
    <Guide guideRef={guide}/>
  </>
}
