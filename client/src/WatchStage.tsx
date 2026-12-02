import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { MatchDefinition } from '../../shared/match'
import type { StadiumDefinition } from '../../shared/stadiums'
import type { Emote, Player } from '../../shared/protocol'
import { nearestAvailableSeat } from '../../shared/seats'
import { groundHeight } from '../../shared/movement'
import { terraceAt, terraceLocal } from '../../shared/terraces'
import { cityDistrictLocation, nearPubDoor } from '../../shared/cityDistrict'
import { plazaStallNear } from '../../shared/plazaStalls'
import { Icon } from './ClubGraphics'
import { ChatDrawer, VoiceSettings } from './RoomPanels'
import { TouchMovement } from './TouchMovement'
import type { TouchPreferences } from './TouchSettings'
import type { Lounge } from './useLounge'
import type { useMatchPlayback } from './useMatchPlayback'
import type { Activity, Destination } from './matchday/MatchdayHub'
import type { PhotographerCapture } from './matchday/photographer'
import { getStadiumAtmosphere, PLAZA_STAFF_REACH, type AtmosphereQuality, type StaffSpec } from '../../shared/stadiumAtmosphere'
import { useCrowdAudio } from './matchday/useCrowdAudio'
import { isMatchdayStadium } from '../../shared/matchday'
import type { YouTubeScreen } from './youtube/useYouTubeScreen'
import { YouTubeScreenContext, YouTubeScreenLayer } from './youtube/YouTubeScreenLayer'
import { TablePanel } from './venue/TablePanel'
import { StallOrderDialog, type StallOrderProps } from './matchday/StallOrderDialog'
import { CART_FRONT, COUNTER_FRONT } from '../../shared/chickenShop'
import { SHELF_FRONT } from '../../shared/pub'
import { BAR_REACH } from '../../shared/pubGames'
import { tableFootprint } from '../../shared/venues'
import type { PlazaStallId } from '../../shared/plazaStalls'
import { tableNotice } from './venue/tableOrders'
import { useGoalToast } from './venue/useGoalToast'
import { PubPanel } from './venue/PubPanel'
import { BakPanel } from './matchday/BakPanel'
import { pubNotice } from './venue/pubNotices'
import { adReportRequested } from './adReportFlag'

// Demo/check panel for in-memory ad exposure; loaded only with ?adReport=1.
const AdExposureReport = lazy(() => import('./AdExposureReport'))
const showAdReport = adReportRequested()

const World = lazy(() => import('./world/World'))
type Playback = ReturnType<typeof useMatchPlayback>
const reactionLabels: Record<Emote, string> = { wave: '손을 흔들었어요', cheer: '응원했어요', heart: '하트를 보냈어요' }
const plazaActionLabels = { guide: '길 물어보기', shop: '소품 고르기', club: '구단 이야기 듣기', photographer: '사진 부탁하기', truck: '치킨 주문하기', stall: '굿즈 구경하기' }

function clockTime(s: number) {
  const time = Math.max(0, Math.floor(s))
  return Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0')
}

export function WatchStage({ lounge, playback, video, setVideo, ready, onReady, touch, guideOpen, focus, setFocus, locateRequest, locatedFriend, stadium, match,
  activityOpen, onInteract, destination, atmosphereQuality, quiet, crowdVolume, capture, photographerCapture, photographerPosing, youtube }: {
  lounge: Lounge; playback: Playback; video: HTMLVideoElement | null; setVideo: (el: HTMLVideoElement | null) => void;
  youtube: YouTubeScreen
  ready: boolean; onReady: () => void
  touch: TouchPreferences; guideOpen: boolean; focus: boolean; setFocus: (focus: boolean) => void
  locateRequest: { playerId: string } | null; locatedFriend?: Player
  stadium: StadiumDefinition; match: MatchDefinition
  activityOpen: boolean; onInteract: (role: Activity) => void; destination?: Destination; atmosphereQuality: AtmosphereQuality;
  quiet: boolean; crowdVolume: number; capture: RefObject<(() => Promise<Blob | null>) | null>
  photographerCapture: RefObject<PhotographerCapture | null>; photographerPosing: boolean
}) {
  const input = useRef({ x: 0, z: 0 })
  const sprint = useRef(false)
  const stage = useRef<HTMLElement>(null)
  const chatTrigger = useRef<HTMLButtonElement>(null)
  const voiceDialog = useRef<HTMLDialogElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const [cameraView, setCameraView] = useState({ selfId: lounge.selfId, overview: false, firstPerson: false })
  // A new avatar starts in third person, even if its guest preview used a different camera.
  const firstPerson = cameraView.selfId === lounge.selfId && cameraView.firstPerson
  const overview = cameraView.selfId === lounge.selfId && cameraView.overview
  const nextPerspective = firstPerson ? '3인칭' : '1인칭'
  const [boardLookRequest, setBoardLookRequest] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [chat, setChat] = useState(false)
  const [more, setMore] = useState(false)
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false)
  const [controls, setControls] = useState(true)
  const [keyboardUser, setKeyboardUser] = useState(false)
  const active = Boolean(lounge.room)
  const watching = focus && active
  const joined = !!lounge.selfId
  const voice = lounge.voice
  const speaking = voice.status === 'on'
  useCrowdAudio(video, match, active && isMatchdayStadium(stadium.id), crowdVolume, quiet, speaking)
  useEffect(() => { if (activityOpen) { input.current = { x: 0, z: 0 }; sprint.current = false } }, [activityOpen])
  const mutedInRoom = lounge.players.filter(p => p.id !== lounge.selfId && voice.mutedParticipants.has(p.participantId ?? p.id)).length
  const muteSummary = [
    voice.micMuted && '내 마이크 음소거 중',
    voice.incomingMuted ? '모든 참가자 음소거 중' : mutedInRoom > 0 && `참가자 ${mutedInRoom}명 음소거 중`,
  ].filter(Boolean).join(', ')
  const micLabel = speaking ? '근거리 음성 끄기' : voice.status === 'requesting' ? '마이크 연결 취소' : '근거리 음성 켜기'
  const self = lounge.players.find(p => p.id === lounge.selfId)
  const seat = self?.seatId ? stadium.layout.seatById.get(self.seatId) : undefined
  // Venue tables: the bell panel, notices for this table's party and the goal toast.
  const venueTable = stadium.layout.indoor?.tableOrders && seat?.tableId ? stadium.layout.indoor.tables.find(item => item.id === seat.tableId) : undefined
  const [tableOpen, setTableOpen] = useState(false)
  // The indoor venues' order window (food and merchandise tabs). Chicken shop: the table bell,
  // the counter and the alley's street stall. Pub: the pub panel, the bar and the merchandise shelf.
  const [shop, setShop] = useState<Pick<StallOrderProps, 'stall' | 'startItem' | 'foodReward' | 'party'> | null>(null)
  useEffect(() => { if (!joined || !stadium.layout.indoor) setShop(null) }, [joined, stadium.id])
  useEffect(() => { if (!venueTable) setTableOpen(false) }, [venueTable])
  const [partyNotice, setPartyNotice] = useState('')
  const previousOrders = useRef(lounge.tableOrders)
  const partyTimer = useRef<number | undefined>(undefined)
  // Only order changes announce; players and the seat are read as they are at that moment.
  useEffect(() => {
    const text = tableNotice(previousOrders.current, lounge.tableOrders, venueTable?.id, lounge.players, self?.participantId)
    previousOrders.current = lounge.tableOrders
    if (!text) return
    setPartyNotice(text)
    window.clearTimeout(partyTimer.current)
    partyTimer.current = window.setTimeout(() => setPartyNotice(''), 4000)
  }, [lounge.tableOrders])
  useEffect(() => () => window.clearTimeout(partyTimer.current), [])
  // The pub: one panel for the bar, rounds, quiz, darts and scarves; its notices share the party slot.
  const pubGames = Boolean(stadium.layout.indoor?.pubGames)
  // Going to the paired pub from a stadium city's pub door, and marching back from the pub's street.
  const district = stadium.layout.cityDistrict
  const atPubDoor = Boolean(self && !seat && district && nearPubDoor(district, self.x, self.z))
  // The square's food truck and merchandise stall: within reach of a counter, E opens its order window.
  const nearStall = self && !seat && district ? plazaStallNear(self.x, self.z) : undefined
  // Staff who answer E: the club store hands out props to fans who came in empty-handed (or want another).
  const nearNpc = self && district && !seat && !overview && !watching ? getStadiumAtmosphere(stadium.id)?.staff.find((npc): npc is StaffSpec & { role: 'guide' | 'shop' | 'club' | 'photographer' } =>
    (npc.role === 'guide' || npc.role === 'shop' || npc.role === 'club' || npc.role === 'photographer') && Math.hypot(npc.x - self.x, npc.z - self.z) <= PLAZA_STAFF_REACH) : undefined
  const [focusedNpc, setFocusedNpc] = useState<StaffSpec | null>(null)
  const raisingScarf = nearNpc?.role === 'club' && self?.scarfRaisedAt !== undefined
  const npcTarget = nearNpc === focusedNpc && !raisingScarf ? nearNpc : undefined
  const plazaAction = npcTarget?.role ?? nearStall?.id
  // Standing where an indoor venue sells: the chicken shop's counter (food) and street stall
  // (merchandise), the pub's bar (food) and merchandise shelf.
  const shopPlace = self && !seat && stadium.layout.indoor ? stadium.layout.locationAt?.(self.x, self.z) : undefined
  const pubBar = self && !seat && pubGames ? stadium.layout.indoor!.tables.find(table => table.mingle) : undefined
  const barFront = pubBar && tableFootprint(pubBar)
  const atBar = Boolean(self && barFront && Math.hypot(Math.max(0, Math.abs(self.x - barFront.x) - barFront.width / 2),
    Math.max(0, Math.abs(self.z - barFront.z) - barFront.depth / 2)) <= BAR_REACH)
  const shopSpot: PlazaStallId | undefined = shopPlace === COUNTER_FRONT || atBar ? 'truck'
    : shopPlace === CART_FRONT || shopPlace === SHELF_FRONT ? 'stall' : undefined
  const openShop = (service: PlazaStallId) => setShop({ stall: service, foodReward: pubGames ? (atBar ? 'bar' : 'none') : 'box' })
  const indoor = stadium.layout.indoor
  const inPubStreet = Boolean(self && !seat && pubGames && indoor && self.z > indoor.room.maxZ + indoor.wall)
  const travelTarget = district ? 'pub' as const : 'stadium' as const
  const [pubOpen, setPubOpen] = useState(false)
  useEffect(() => { if (!joined || !pubGames) setPubOpen(false) }, [joined, pubGames])
  const previousPub = useRef(lounge.pubState)
  useEffect(() => {
    const text = pubNotice(previousPub.current, lounge.pubState, lounge.players, self?.participantId)
    previousPub.current = lounge.pubState
    if (!text) return
    setPartyNotice(text)
    window.clearTimeout(partyTimer.current)
    partyTimer.current = window.setTimeout(() => setPartyNotice(''), 4000)
  }, [lounge.pubState])
  const tableOrdered = Boolean(venueTable && lounge.tableOrders?.some(order => order.tableId === venueTable.id))
  const toasting = useGoalToast(video, match, tableOrdered)
  const [worldNotice, setWorldNotice] = useState('')
  useEffect(() => {
    setWorldNotice(lounge.error)
    if (!lounge.error) return
    const timeout = window.setTimeout(() => setWorldNotice(''), 3500)
    return () => window.clearTimeout(timeout)
  }, [lounge.error])
  const nearbySeat = self && !seat && !watching
    ? nearestAvailableSeat(self.x, self.z, new Set(lounge.players.flatMap(p => p.seatId ? [p.seatId] : [])), stadium.layout.seats, groundHeight(self.x, self.z, stadium.layout))
    : undefined
  const seatAction = useCallback(() => {
    if (seat) lounge.stand()
    else if (nearbySeat) lounge.sit(nearbySeat.id)
  }, [seat, nearbySeat, lounge.sit, lounge.stand])
  useEffect(() => {
    if (watching || chat || more || (!nearbySeat && !seat)) return
    function onKey(event: KeyboardEvent) {
      if (event.code !== 'KeyE' || event.repeat || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select, [role="textbox"]'))) return
      event.preventDefault()
      seatAction()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [watching, chat, more, nearbySeat, seat, seatAction])
  useEffect(() => {
    if (!shopSpot || shop || nearbySeat || watching || chat || more) return
    function onKey(event: KeyboardEvent) {
      if (event.code !== 'KeyE' || event.repeat || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select, [role="textbox"]'))) return
      event.preventDefault()
      openShop(shopSpot!)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shopSpot, shop, nearbySeat, watching, chat, more])
  useEffect(() => {
    if (!plazaAction || nearbySeat || watching || chat || more || guideOpen || voiceSettingsOpen || activityOpen) return
    const action = plazaAction
    function onKey(event: KeyboardEvent) {
      if (event.code !== 'KeyE' || event.repeat || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return
      if (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input, textarea, select, [role="textbox"]'))) return
      event.preventDefault()
      onInteract(action)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [plazaAction, nearbySeat, watching, chat, more, guideOpen, voiceSettingsOpen, activityOpen, onInteract])
  useEffect(() => {
    if (!joined || watching || chat || more || seat) return
    function jumpOnSpace(e: KeyboardEvent) {
      if (e.code !== 'Space' || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented ||
          document.querySelector('dialog[open]') || (e.target instanceof Element &&
          e.target.closest('input, textarea, select, button, a, [contenteditable="true"], [role="button"]'))) return
      e.preventDefault()
      if (!e.repeat) lounge.jump()
    }
    window.addEventListener('keydown', jumpOnSpace)
    return () => window.removeEventListener('keydown', jumpOnSpace)
  }, [joined, watching, chat, more, seat, lounge.jump])
  const reactions = lounge.players.filter(p => p.id !== lounge.selfId && p.emote !== null)
  const field = stadium.layout.field
  const onPitch = self && field && Math.abs(self.x - field.centerX) <= field.width / 2
    && self.z >= field.farZ && self.z <= field.nearZ
  const terrace = self ? terraceAt(stadium.layout.terraces ?? [], self.x, self.z) : undefined
  const terraceLabel = terrace && self ? `${terrace.label} · ${Math.min(terrace.rows, Math.floor(terraceLocal(terrace, self.x, self.z).d / terrace.rowDepth) + 1)}열` : ''
  const plaza = stadium.layout.plaza
  const inPlazaSpot = (spot: { x: number; z: number; radius: number } | undefined) => self && spot
    && Math.hypot(self.x - spot.x, self.z - spot.z) <= spot.radius
  const plazaLabel = inPlazaSpot(plaza?.photo) ? '클럽 문양 포토존' : inPlazaSpot(plaza?.meet) ? '친구 만남 광장' : ''
  const districtLabel = self && stadium.layout.cityDistrict ? cityDistrictLocation(stadium.layout.cityDistrict, self.x, self.z) : undefined
  // Indoor venues name their own places (door, tables, counter); a seated guest sees the seat label below.
  const venueLabel = self ? stadium.layout.locationAt?.(self.x, self.z) : undefined
  const location = !self ? stadium.name + ' 미리보기' : venueLabel || (stadium.layout.insideTunnel(self.x, self.z) ? '선수 입장 터널' :
    terraceLabel || districtLabel || plazaLabel || (stadium.layout.inCheerZone(self.x, self.z) ? '전광판 앞 응원 구역' : onPitch ? '피치 자유 관람' :
    field && self.z < field.nearZ + 7 ? '경기장 순환 통로' : '클럽하우스 광장'))
  const pinned = chat || more || voiceSettingsOpen || keyboardUser || playback.blocked || playback.failed || voice.status === 'requesting' || Boolean(voice.error)
  const shown = !watching || controls || pinned
  const reveal = useCallback(() => {
    setControls(true)
    window.clearTimeout(timer.current)
    if (watching && !pinned) timer.current = window.setTimeout(() => setControls(false), 3000)
  }, [watching, pinned])
  useEffect(() => { reveal(); return () => window.clearTimeout(timer.current) }, [reveal])
  useEffect(() => {
    if (!active) { setFocus(false); setChat(false); setMore(false); setVoiceSettingsOpen(false); setKeyboardUser(false) }
  }, [active, setFocus])
  useEffect(() => {
    if (locateRequest) stage.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [locateRequest])
  useEffect(() => {
    if (!destination) return
    setFocus(false)
    stage.current?.scrollIntoView({ block: 'center', inline: 'nearest' })
  }, [destination, setFocus])
  useEffect(() => {
    const sync = () => setExpanded(document.fullscreenElement === stage.current)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  useEffect(() => {
    if (!expanded) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = previous }
  }, [expanded])
  useEffect(() => {
    // iOS can resize only the visual viewport when the landscape keyboard opens.
    const viewport = window.visualViewport
    const el = stage.current
    if (!expanded || !chat || !viewport || !el) return
    const resize = () => el.style.setProperty('--available-height', viewport.height + 'px')
    resize()
    viewport.addEventListener('resize', resize)
    return () => { viewport.removeEventListener('resize', resize); el.style.removeProperty('--available-height') }
  }, [expanded, chat])
  function closeChat() {
    setChat(false)
    chatTrigger.current?.focus({ preventScroll: true })
  }
  function openVoiceSettings() {
    input.current = { x: 0, z: 0 }
    setChat(false)
    setMore(false)
    voiceDialog.current?.showModal()
    setVoiceSettingsOpen(true)
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      if (chat) closeChat()
      else if (more) setMore(false)
      else if (expanded && !document.fullscreenElement) setExpanded(false)
      else if (watching && !expanded) setFocus(false)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [chat, more, expanded, watching])
  async function fullscreen() {
    if (document.fullscreenElement === stage.current) {
      await document.exitFullscreen()
    } else if (expanded) setExpanded(false)
    else {
      try {
        if (!stage.current?.requestFullscreen) { setExpanded(true); return }
        await stage.current.requestFullscreen()
      } catch { setExpanded(true) }
    }
  }
  function changeView() {
    input.current = { x: 0, z: 0 }
    setFocus(!watching)
    setMore(false)
    setControls(true)
    stage.current?.focus({ preventScroll: true })
  }
  // While the YouTube clip plays, it owns the picture and the sound button; the MP4 keeps
  // running muted as the match clock for the score ribbon and crowd reactions.
  const youtubeLive = youtube.status === 'live'
  const sound = youtubeLive ? youtube : playback
  const screen = useMemo(() => ({ status: youtube.status, videoId: youtube.videoId, layer: youtube.layer }),
    [youtube.status, youtube.videoId, youtube.layer])
  return <section ref={stage} className={'world-card' + (expanded ? ' expanded' : '')}
    data-joined={joined} data-youtube={youtubeLive ? 'on' : undefined}
    data-view={watching ? 'focus' : 'world'} data-movement-side={touch.side} data-controls={shown ? 'shown' : 'hidden'} data-chat={chat && active ? 'open' : 'closed'}
    aria-label="공동관람 화면" tabIndex={-1}
    onPointerMove={e => { if (watching && e.pointerType === 'mouse') reveal() }}
    onPointerDown={() => setKeyboardUser(false)}
    onFocus={e => { if (watching && e.target.matches(':focus-visible')) reveal() }}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyboardUser(false) }}
    onKeyDown={e => {
      if (watching && (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ')) { setKeyboardUser(true); reveal() }
    }}>
    <div className="stage">
      {youtube.videoId && <YouTubeScreenLayer layer={youtube.layer} setHost={youtube.setHost} watching={watching && youtubeLive}/>}
      <div className="world-layer" aria-hidden={watching} inert={watching}>
        <Suspense fallback={<div className="world-loading" role="status">경기장을 불러오는 중…</div>}>
          {lounge.inviteLoading ? <div className="world-loading" role="status">초대받은 구장을 확인하는 중…</div>
            : <YouTubeScreenContext.Provider value={screen}>
            <World stadium={stadium} match={match} ball={lounge.ball} serverNow={lounge.serverNow} players={lounge.players} messages={lounge.messages} selfId={lounge.selfId} onMove={lounge.move} onSit={lounge.sit} input={input} sprint={sprint} overview={overview} firstPerson={firstPerson}
            touchSensitivity={touch.sensitivity} boardLookRequest={boardLookRequest} previewSeat={!chat && !more && !voiceSettingsOpen && !guideOpen ? nearbySeat : undefined}
            locatedFriend={!watching ? locatedFriend : undefined}
            onReady={onReady} correction={lounge.correction} video={video} watching={watching}
            atmosphereQuality={atmosphereQuality} quiet={quiet} phase={lounge.room?.phase ?? 'pre'} phaseChangedAt={lounge.room?.phaseChangedAt} ritualAt={lounge.room?.ritualAt}
            onInteract={onInteract} nearNpc={nearNpc} onNpcFocus={setFocusedNpc} stallShortcut={npcTarget ? undefined : nearStall?.id}
            destination={destination} capture={capture} photographerCapture={photographerCapture} photographerPosing={photographerPosing}
            tableOrders={lounge.tableOrders ?? undefined} pubState={lounge.pubState} bakState={lounge.bakState} roomStartedAt={lounge.room?.startedAt}/>
            </YouTubeScreenContext.Provider>}
        </Suspense>
      </div>
      <video ref={setVideo} className="broadcast-video" playsInline preload="metadata" disablePictureInPicture
        aria-label={`${match.homeKo} 대 ${match.awayKo} 데모 축구 경기`} aria-hidden={!watching}/>
      {watching && <button className="video-hit-area" type="button" aria-label="관람 조작 표시" onClick={reveal}/>}
      <div className="stage-tools overlay-controls" inert={!shown} aria-hidden={!shown}>
        {watching ? <div className="play-title"><button className="glass-button back-button" type="button" aria-label="응원석으로" onClick={changeView}><Icon name="back"/><span>응원석으로</span></button>
          <div className="play-title-text"><strong>{match.homeKo} · {match.awayKo}</strong><small>데모 경기</small></div>
        </div> : null}
        <div className="view-buttons">
          {joined && !watching && <button className="glass-button" type="button" disabled={!ready}
            aria-label={nextPerspective + '으로 전환'} title={nextPerspective + '으로 전환'}
            onClick={() => setCameraView({ selfId: lounge.selfId, overview: false, firstPerson: !firstPerson })}>{nextPerspective}</button>}
          {!watching && <button className="glass-button" type="button" disabled={!ready} aria-label="카메라 시점 전환"
            title={joined ? overview ? '아바타 시점으로 돌아가기' : '경기장 전경 보기' : '미리보기 시점 전환'}
            onClick={() => setCameraView({ selfId: lounge.selfId, overview: !overview, firstPerson })}><Icon name="camera" size={19}/></button>}
          {active && !watching && <button className="glass-button mode-switch" type="button" onClick={changeView}><Icon name="watch" size={18}/> 집중 보기</button>}
          <button className="glass-button" type="button" aria-label={expanded ? '전체 화면 닫기' : '전체 화면'} title={expanded ? '전체 화면 닫기' : '전체 화면'} onClick={fullscreen}><Icon name={expanded ? 'shrink' : 'expand'}/></button>
        </div>
      </div>
      {joined && !watching && !chat && !seat && !voiceSettingsOpen && !guideOpen && (!activityOpen || photographerPosing) && <TouchMovement input={input} sprint={sprint} jump={lounge.jump} layout={touch.layout} side={touch.side}/>}
      {joined && !watching && !chat && !more && !voiceSettingsOpen && !guideOpen && (nearbySeat || seat || pubGames || atPubDoor || plazaAction || shopSpot) && <div className="seat-action">
        {(nearbySeat || seat) && <button className="glass-button" type="button" aria-keyshortcuts="E" aria-label={seat ? '일어서기' : '앉기'}
          aria-description={seat?.label ?? nearbySeat?.label} title={seat?.label ?? nearbySeat?.label} onClick={seatAction}>
          <kbd aria-hidden="true">E</kbd><span>{seat ? '일어서기' : '앉기'}{nearbySeat && <small>{nearbySeat.label.replace(' 응원석', '')}</small>}</span>
        </button>}
        {plazaAction && !activityOpen && <button type="button" className={npcTarget ? 'glass-button' : 'glass-button stall-button'}
          data-npc={npcTarget?.role} data-stall={npcTarget ? undefined : nearStall?.id} aria-keyshortcuts="E" onClick={() => onInteract(plazaAction)}>
          <kbd aria-hidden="true">E</kbd><span>{plazaActionLabels[plazaAction]}<small>{npcTarget?.label ?? nearStall?.label}</small></span>
        </button>}
        {shopSpot && !shop && <button type="button" className="glass-button stall-button" data-stall={shopSpot} aria-keyshortcuts={nearbySeat ? undefined : 'E'} onClick={() => openShop(shopSpot)}>
          {/* With a chair in reach, E sits down; the order window is then opened with this button. */}
          {!nearbySeat && <kbd aria-hidden="true">E</kbd>}<span>{shopSpot === 'truck' ? (pubGames ? '집으로 음식 주문' : '포장·배달 주문') : '굿즈 구경하기'}<small>{shopSpot === 'truck' ? (pubGames ? '바 · 쿠팡이츠' : '카운터 · 쿠팡이츠') : (pubGames ? '굿즈 선반 · 쿠팡' : '굿즈 노점 · 쿠팡')}</small></span>
        </button>}
        {pubGames && <button type="button" className="glass-button" aria-expanded={pubOpen} onClick={() => setPubOpen(open => !open)}>펍</button>}
        {(atPubDoor || inPubStreet) && <button type="button" className="glass-button travel-button" onClick={() => lounge.travel(travelTarget)}>
          {atPubDoor ? '펍으로 가기' : '경기장으로 행진'}</button>}
        {seat && !overview && <button type="button" className="glass-button" onClick={() => setBoardLookRequest(n => n + 1)}>전광판 바라보기</button>}
        {venueTable && <button type="button" className="glass-button" aria-expanded={tableOpen} onClick={() => setTableOpen(open => !open)}>주문</button>}
      </div>}
      {joined && !watching && !chat && venueTable && tableOpen && <TablePanel lounge={lounge} table={venueTable} onClose={() => setTableOpen(false)}
        onShop={(service, startItem) => setShop({ stall: service, startItem, foodReward: 'table', party: { label: '같은 테이블 일행',
          count: lounge.players.filter(player => player.id !== lounge.selfId && player.seatId && stadium.layout.seatById.get(player.seatId)?.tableId === venueTable.id).length } })}/>}
      {joined && shop && <StallOrderDialog key={shop.stall + (shop.startItem ?? '')} {...shop} lounge={lounge} near tabs onClose={() => setShop(null)}/>}
      {joined && !watching && !chat && pubGames && pubOpen && <PubPanel lounge={lounge} onClose={() => setPubOpen(false)}
        onShop={(service, foodReward, party) => setShop({ stall: service, foodReward, party: foodReward === 'round' ? { label: '같은 테이블 일행', count: party } : undefined })}/>}
      {joined && !watching && !chat && isMatchdayStadium(stadium.id) && <BakPanel lounge={lounge}/>}
      {joined && !watching && partyNotice && <span className="table-notice" role="status">{partyNotice}</span>}
      {joined && !watching && lounge.travelPrompt && <div className="travel-prompt" role="status">
        <span>{lounge.travelPrompt.nickname}님이 {lounge.travelPrompt.to === 'pub' ? '펍으로 갔어요' : '경기장으로 행진했어요'}</span>
        <button type="button" onClick={() => lounge.travel(lounge.travelPrompt!.to)}>함께 가기</button>
        <button type="button" aria-label="이동 안내 닫기" onClick={lounge.dismissTravel}>×</button>
      </div>}
      {joined && toasting && <span className="goal-toast" role="status">골! 짠</span>}
      {joined && !watching && !chat && worldNotice && <span className="world-notice" role="alert">{worldNotice}</span>}
      {active && (playback.blocked || playback.failed) && <div className="playback-prompt">
        {playback.failed && <span role="alert">경기 영상을 불러오지 못했어요.</span>}
        <button className="glass-button" type="button" onClick={playback.resume}><Icon name="watch"/>{playback.failed ? '재생 다시 시도' : '경기 보기'}</button>
      </div>}
      {watching && <div className="reaction-notices" aria-live="polite">
        {reactions.slice(-2).map(p => <div key={p.id + p.emoteAt} data-reaction={p.emote} data-testid="focus-reaction">
          <Icon name={p.emote!} size={16}/><b>{p.nickname}</b> {reactionLabels[p.emote!]}
        </div>)}
      </div>}
      {chat && active && <ChatDrawer lounge={lounge} close={closeChat}/>}
      {active && <div className="stage-bottom overlay-controls" inert={!shown} aria-hidden={!shown}>
        {watching && <div className="progress-row"><span className="live-label"><i/>LIVE</span>
          <progress aria-label="데모 경기 진행" max={match.duration} value={playback.seconds}/>
          <span className="play-clock">{clockTime(playback.seconds)} / {clockTime(match.duration)}</span>
        </div>}
        <div className="control-row">
          <div className="audio-controls">
            <button className="glass-button sound-button" type="button" aria-label={sound.muted ? '소리 켜기' : '음소거'} title={sound.muted ? '경기 소리 켜기' : '경기 음소거'} onClick={sound.toggleMute}><Icon name={sound.muted ? 'muted' : 'volume'}/></button>
            <button className="glass-button mic-button" type="button" disabled={!joined}
              aria-label={micLabel} aria-pressed={speaking} title={micLabel}
              aria-description={speaking ? [`연결된 주변 참가자 ${voice.connectedCount}명`, muteSummary].filter(Boolean).join(', ') : undefined}
              onClick={() => { if (voice.status === 'requesting') voice.stop(); else voice.toggle(); reveal() }}>
              <Icon name={speaking && !voice.micMuted ? 'mic' : 'micOff'}/>
              <span>{speaking ? `대화 ${voice.connectedCount}명` : voice.status === 'requesting' ? '연결 중' : '음성'}</span>
            </button>
            <button className="glass-button voice-settings-trigger" type="button" aria-label="음성 설정"
              title={muteSummary ? '음성 설정 · ' + muteSummary : '음성 설정'} aria-description={muteSummary || undefined}
              data-muted={Boolean(muteSummary)} aria-haspopup="dialog" aria-expanded={voiceSettingsOpen} aria-controls="voice-settings"
              onClick={openVoiceSettings}><Icon name="settings"/><span>음성 설정{muteSummary && <small>음소거 중</small>}</span></button>
            {voice.error && <p className="voice-error" role="alert">{voice.error}</p>}
          </div>
          <div className="social-actions">
            <button className="glass-button" type="button" aria-label="감정 표현" title="감정 표현" aria-expanded={more} onClick={() => { setMore(!more); setChat(false) }}><Icon name="more"/></button>
            {more && <div className="reactions-menu">
              {([{ kind: 'wave', label: '손 흔들기' }, { kind: 'heart', label: '하트' }] as const).map(item => <button type="button" key={item.kind} disabled={!joined} onClick={() => { lounge.emote(item.kind); setMore(false); reveal() }}><Icon name={item.kind} size={17}/>{item.label}</button>)}
            </div>}
            <button className="glass-button cheer-action" type="button" aria-label="응원하기" disabled={!joined} onClick={() => { lounge.emote('cheer'); reveal() }}><Icon name="cheer" size={18}/><span>응원</span></button>
            <button className="glass-button" type="button" ref={chatTrigger} aria-label="채팅" title="채팅" aria-expanded={chat} aria-controls="watch-chat" onClick={() => { setChat(!chat); setMore(false) }}><Icon name="chat" size={18}/><span>채팅</span></button>
          </div>
        </div>
      </div>}
      {active && <VoiceSettings lounge={lounge} dialog={voiceDialog} onClose={() => setVoiceSettingsOpen(false)}/>}
    </div>
    {!watching && <span className="preview-tag"><i/>{seat?.label ?? location}</span>}
    {showAdReport && <Suspense fallback={null}><AdExposureReport/></Suspense>}
  </section>
}
