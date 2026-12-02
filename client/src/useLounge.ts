import { useCallback, useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import { useProximityVoice } from './useProximityVoice'
import { setAnalyticsContext, track } from './analytics'
import { saveAvatarPrefs } from './player/avatarPrefs'
import type { AvatarLook } from '../../shared/avatarLook'
import { ZoneTracker, zoneAt, type ZoneChange } from '../../shared/analytics'
import { getStadium, type StadiumLayout } from '../../shared/stadiums'
import { VENUE_MATCH_IDS } from '../../shared/venues'
import type { Equipment, Snack, MatchdayPhase } from '../../shared/matchday'
import type { ChickenMenu, TableOrder } from '../../shared/venueOrders'
import type { PubItem, PubState } from '../../shared/pubGames'
import type { PlazaPlace } from '../../shared/plazaTeleport'
import type { BakSide, BakState } from '../../shared/bakGame'
import type {
  BallSnapshot, ChatMessage, ClientToServerEvents, Emote, JoinRequest, MoveRequest, Player, Pose, ServerToClientEvents, TravelTarget, WatchRoom,
} from '../../shared/protocol'

type LoungeSocket = Socket<ServerToClientEvents, ClientToServerEvents>
export type Lounge = ReturnType<typeof useLounge>
type Status = 'connecting' | 'online' | 'offline'

const sessionKey = 'sportverse.watch.session'
const invitedRoom = () => new URL(window.location.href).searchParams.get('room') ?? undefined

function setRoomUrl(id?: string) {
  const url = new URL(window.location.href)
  if (id === undefined) url.searchParams.delete('room')
  else url.searchParams.set('room', id)
  window.history.replaceState(window.history.state, '', url)
}

function restoreTab(): JoinRequest | null {
  try {
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    // New tabs opened by a friend can inherit the opener's sessionStorage. Only
    // restore a previous identity when this tab is actually revisiting its page.
    if (navigation?.type === 'navigate') return null
    const value = JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null')
    return value && typeof value.nickname === 'string' && typeof value.resumeKey === 'string'
      && typeof value.roomId === 'string' && invitedRoom() === value.roomId ? value : null
  } catch { return null }
}

function trackZones(changes: ZoneChange[]) {
  for (const change of changes) {
    if (change.type === 'enter') track('zone_enter', { zone: change.zone })
    else track('zone_exit', { zone: change.zone, dwell_ms: change.dwellMs })
  }
}

function persistIntent(intent: JoinRequest | null) {
  try {
    if (intent) sessionStorage.setItem(sessionKey, JSON.stringify(intent))
    else sessionStorage.removeItem(sessionKey)
  } catch { /* Socket reconnect still works when tab storage is unavailable. */ }
}

export function useLounge() {
  const socket = useRef<LoungeSocket | null>(null)
  const wanted = useRef<JoinRequest | null>(null)
  const [room, setRoom] = useState<WatchRoom | null>(null)
  const [previewRoom, setPreviewRoom] = useState<WatchRoom | null>(null)
  const [selectedStadiumId, setSelectedStadiumId] = useState('anfield')
  const [inviteLoading, setInviteLoading] = useState(Boolean(invitedRoom()))
  const stadium = getStadium(room?.stadiumId ?? previewRoom?.stadiumId ?? selectedStadiumId)
  const [selectedMatchId, setSelectedMatchId] = useState<string>(VENUE_MATCH_IDS[0])
  // A joined or invited room owns its match; a new venue room uses the guest's choice.
  const matchId = room?.matchId ?? previewRoom?.matchId ?? (stadium.kind === 'venue' ? selectedMatchId : stadium.matchId)
  const [expired, setExpired] = useState(false)
  const clockOffset = useRef(Date.now() - performance.now())
  const serverNow = useCallback(() => performance.now() + clockOffset.current, [])
  const awaitingJoin = useRef(false)
  const [status, setStatus] = useState<Status>('connecting')
  const [players, setPlayers] = useState<Player[]>([])
  const ball = useRef<BallSnapshot | null>(null)
  const [selfId, setSelfId] = useState<string | null>(null)
  const [nickname, setNickname] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [error, setError] = useState('')
  const [correction, setCorrection] = useState<(Pose & { sequence: number }) | null>(null)
  // Venue table orders; null until the room's first list arrives, so screens never announce old orders.
  const [tableOrders, setTableOrders] = useState<TableOrder[] | null>(null)
  // The pub's rounds, quiz, darts and scarves; null until the room's first state arrives.
  const [pubState, setPubState] = useState<PubState | null>(null)
  // Stadium rooms' halftime 박터트리기; null until the room's first state arrives.
  const [bakState, setBakState] = useState<BakState | null>(null)
  // Someone from the party went to the paired room (pub or stadium); the guest may follow.
  const [travelPrompt, setTravelPrompt] = useState<{ nickname: string; to: TravelTarget } | null>(null)
  const voice = useProximityVoice(socket, selfId, players, room?.id ?? null, getStadium(room?.stadiumId).layout)
  // One analytics visit lasts from the first joined to leaving, so a socket
  // reconnect that resumes the same avatar is not counted as a second visit.
  const zones = useRef(new ZoneTracker())
  const visitLayout = useRef<StadiumLayout | null>(null)
  const visitStart = useRef<number | null>(null)
  const placeAt = (x: number, z: number) => {
    if (visitLayout.current) trackZones(zones.current.update(zoneAt(visitLayout.current, x, z), performance.now()))
  }
  const endVisit = () => {
    if (visitStart.current === null) return
    trackZones(zones.current.flush(performance.now()))
    track('room_leave', { session_ms: Math.round(performance.now() - visitStart.current) })
    visitStart.current = null
    visitLayout.current = null
    setAnalyticsContext({})
  }

  useEffect(() => {
    wanted.current = restoreTab()
    const connection: LoungeSocket = io(import.meta.env.VITE_SERVER_URL || undefined, {
      autoConnect: false,
      reconnectionDelayMax: 4000,
    })
    socket.current = connection
    let inviteRequest: AbortController | undefined
    async function loadInvite() {
      const roomId = invitedRoom()
      if (!roomId) { setInviteLoading(false); return }
      // A restored identity receives the authoritative stadium in joined.
      if (wanted.current) return
      inviteRequest?.abort()
      const request = new AbortController()
      inviteRequest = request
      setInviteLoading(true)
      let timedOut = false
      const timeout = window.setTimeout(() => { timedOut = true; request.abort() }, 8000)
      try {
        const server = import.meta.env.VITE_SERVER_URL || window.location.origin
        const response = await fetch(new URL('/api/rooms/' + encodeURIComponent(roomId), server), { signal: request.signal })
        if (request.signal.aborted || invitedRoom() !== roomId) return
        if (response.status === 404) {
          setExpired(true)
          setPreviewRoom(null)
          return
        }
        if (!response.ok) throw new Error('Room lookup failed')
        const metadata: WatchRoom = await response.json()
        if (!request.signal.aborted && invitedRoom() === roomId) setPreviewRoom(metadata)
      } catch {
        if ((!request.signal.aborted || timedOut) && invitedRoom() === roomId) setError('초대방 정보를 불러오지 못했어요. 입장하면 다시 확인합니다.')
      } finally {
        window.clearTimeout(timeout)
        if (!request.signal.aborted || timedOut) setInviteLoading(false)
      }
    }
    let lastClockSample = -Infinity
    const syncClock = () => {
      if (!connection.connected) return
      const sent = performance.now()
      const id = connection.id
      connection.timeout(3500).emit('clock', (error, serverTime) => {
        if (error || !Number.isFinite(serverTime) || id !== connection.id || sent < lastClockSample) return
        const received = performance.now()
        if (received - sent > 1200) return
        clockOffset.current = serverTime - (sent + received) / 2
        lastClockSample = sent
      })
    }
    const visible = () => { if (document.visibilityState === 'visible') syncClock() }
    connection.on('connect', () => {
      setStatus('online')
      setError('')
      lastClockSample = -Infinity
      syncClock()
      void loadInvite()
      if (wanted.current) {
        awaitingJoin.current = true
        setJoining(true)
        connection.emit('join', wanted.current)
      }
    })
    const offline = () => {
      ball.current = null
      setStatus('offline')
      setSelfId(null)
      setPlayers([])
      setTableOrders(null)
      setPubState(null)
      setBakState(null)
      setJoining(false)
      setCorrection(null)
      awaitingJoin.current = false
    }
    connection.on('disconnect', offline)
    connection.on('connect_error', offline)
    connection.io.on('reconnect_attempt', () => setStatus('connecting'))
    connection.on('players', roster => { if (wanted.current) setPlayers(roster) })
    connection.on('tables', orders => { if (wanted.current) setTableOrders(orders) })
    connection.on('pub', state => { if (wanted.current) setPubState(state) })
    connection.on('bak', state => { if (wanted.current) setBakState(state) })
    connection.on('travelled', (traveller, to) => { if (wanted.current) setTravelPrompt({ nickname: traveller.nickname, to }) })
    connection.on('roomUpdated', updated => {
      if (wanted.current?.roomId === updated.id) setRoom(updated)
    })
    connection.on('ball', snapshot => {
      if (wanted.current?.roomId !== snapshot.roomId) return
      const previous = ball.current
      if (!previous || previous.roomId !== snapshot.roomId || snapshot.sequence > previous.sequence) ball.current = snapshot
    })
    connection.on('joined', (player, key, joinedRoom, serverTime) => {
      if (!wanted.current) return
      if (lastClockSample === -Infinity) clockOffset.current = serverTime - performance.now()
      // A join into a different room is a move between paired rooms: drop the old room's state.
      const moved = wanted.current.roomId !== undefined && wanted.current.roomId !== joinedRoom.id
      visitLayout.current = getStadium(joinedRoom.stadiumId).layout
      if (visitStart.current === null) {
        visitStart.current = performance.now()
        setAnalyticsContext({ stadium_id: joinedRoom.stadiumId })
        track('room_join', { invited: wanted.current.roomId !== undefined, returning: wanted.current.resumeKey !== undefined,
          visibility: joinedRoom.visibility, mood: joinedRoom.mood })
      }
      placeAt(player.x, player.z)
      wanted.current = { nickname: player.nickname, resumeKey: key, roomId: joinedRoom.id }
      persistIntent(wanted.current)
      setRoomUrl(joinedRoom.id)
      setRoom(joinedRoom)
      setPreviewRoom(joinedRoom)
      setInviteLoading(false)
      setExpired(false)
      awaitingJoin.current = false
      setSelfId(player.id)
      setNickname(player.nickname)
      if (moved) {
        ball.current = null
        setPlayers([player])
        setTableOrders(null)
        setPubState(null)
        setBakState(null)
        setMessages([])
        setTravelPrompt(null)
        // The local pose jumps to the arrival point, as for any server correction.
        setCorrection(previous => ({ x: player.x, z: player.z, yaw: player.yaw, sequence: (previous?.sequence ?? 0) + 1 }))
      } else setPlayers(others => [...others.filter(other => other.id !== player.id), player])
      setJoining(false)
      setError('')
    })
    connection.on('jumped', (id, at) => {
      if (wanted.current) setPlayers(items => items.map(p => p.id === id ? { ...p, jumpAt: at } : p))
    })
    connection.on('corrected', pose => {
      setCorrection(previous => ({ ...pose, sequence: (previous?.sequence ?? 0) + 1 }))
      placeAt(pose.x, pose.z)
    })
    connection.on('message', message => {
      if (wanted.current) setMessages(items => [...items.slice(-99), message])
    })
    connection.on('roomExpired', () => {
      endVisit()
      ball.current = null
      wanted.current = null
      persistIntent(null)
      awaitingJoin.current = false
      setExpired(true)
      setRoom(null)
      setPreviewRoom(null)
      setInviteLoading(false)
      setSelfId(null)
      setNickname(null)
      setPlayers([])
      setTableOrders(null)
      setPubState(null)
      setBakState(null)
      setMessages([])
      setJoining(false)
      setError('초대방이 만료되었거나 링크가 올바르지 않습니다. 새 방을 열어 주세요.')
    })
    connection.on('notice', message => {
      setError(message)
      if (awaitingJoin.current) {
        awaitingJoin.current = false
        wanted.current = null
        persistIntent(null)
        setJoining(false)
        setInviteLoading(false)
        setNickname(null)
      }
    })
    document.addEventListener('visibilitychange', visible)
    // Closing the tab ends the visit; a tag can still send the final dwell during unload.
    window.addEventListener('pagehide', endVisit)
    const interval = window.setInterval(syncClock, 15_000)
    connection.connect()
    return () => {
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('pagehide', endVisit)
      window.clearInterval(interval)
      connection.io.off('reconnect_attempt')
      connection.removeAllListeners()
      connection.disconnect()
      inviteRequest?.abort()
      socket.current = null
    }
  }, [])

  function join(name: string, direct = false, options: Partial<Pick<JoinRequest, 'roomId' | 'visibility' | 'mood' | 'access' | 'team' | 'equipment' | 'look'>> = {}) {
    const connection = socket.current
    if (!connection?.connected || awaitingJoin.current) return
    const invited = invitedRoom()
    wanted.current = { nickname: name.trim(), roomId: invited, direct, stadiumId: stadium.id,
      ...(!invited && stadium.kind === 'venue' ? { matchId: selectedMatchId } : {}), ...options }
    awaitingJoin.current = true
    setError('')
    setJoining(true)
    connection.emit('join', wanted.current)
  }

  function leave() {
    ball.current = null
    voice.stop()
    endVisit()
    wanted.current = null
    persistIntent(null)
    setRoomUrl()
    awaitingJoin.current = false
    if (socket.current?.connected) socket.current.emit('leave')
    setRoom(null)
    setPreviewRoom(null)
    setInviteLoading(false)
    setExpired(false)
    setSelfId(null)
    setNickname(null)
    setJoining(false)
    setPlayers([])
    setTableOrders(null)
    setPubState(null)
    setBakState(null)
    setMessages([])
    setError('')
    setCorrection(null)
  }

  // World limits updates to 10 Hz. Deliver the final pose even when the avatar stops.
  const move = useCallback((pose: MoveRequest) => {
    if (socket.current?.connected && wanted.current) {
      socket.current.emit('move', pose)
      placeAt(pose.x, pose.z)
    }
  }, [])

  // Browser events record what the fan tried; the server log records what it accepted.
  const jump = useCallback(() => {
    if (socket.current?.connected && selfId) { socket.current.emit('jump'); track('jump') }
  }, [selfId])

  const sit = useCallback((seatId: string) => {
    if (socket.current?.connected && selfId) {
      setError('')
      socket.current.emit('sit', seatId)
      track('seat_sit')
    }
  }, [selfId])
  const stand = useCallback(() => {
    if (socket.current?.connected && selfId) {
      setError('')
      socket.current.emit('stand')
      track('seat_stand')
    }
  }, [selfId])

  function chat(text: string) {
    if (socket.current?.connected && selfId) {
      setError('')
      socket.current.emit('chat', text)
      track('chat_send')
    }
  }
  function emote(kind: Emote) {
    if (socket.current?.connected && selfId) {
      setError('')
      socket.current.emit('emote', kind)
      track('emote', { emote: kind })
    }
  }
  function selectStadium(id: string) {
    if (!room && !joining && !invitedRoom() && id !== selectedStadiumId) {
      setSelectedStadiumId(id)
      track('stadium_select', { stadium_id: id })
    }
  }
  // Explicit choices are remembered in this browser for the next visit (avatarPrefs.ts).
  function equip(equipment: Equipment | null) {
    if (socket.current?.connected && selfId) {
      setError(''); socket.current.emit('equip', equipment); track('equip', { item: equipment ?? 'none' })
      saveAvatarPrefs({ stadiumId: stadium.id, equipment })
    }
  }
  function setTeam(clubId: string | null) {
    if (socket.current?.connected && selfId) {
      setError(''); socket.current.emit('team', clubId); track('team_select', { club_id: clubId ?? 'none' })
      saveAvatarPrefs({ team: clubId })
    }
  }
  function setLook(look: AvatarLook) {
    if (socket.current?.connected && selfId) {
      setError(''); socket.current.emit('look', look); track('look_select', { fur: look.fur, hat: look.hat })
      saveAvatarPrefs({ fur: look.fur, hat: look.hat })
    }
  }
  function snackTake(snack: Snack) {
    if (socket.current?.connected && selfId) { setError(''); socket.current.emit('snackTake', snack); track('snack_take', { snack }) }
  }
  function snackGive(target: string) {
    if (socket.current?.connected && selfId) { setError(''); socket.current.emit('snackGive', target); track('snack_give') }
  }
  function ritual() { if (socket.current?.connected && selfId) { setError(''); socket.current.emit('ritual'); track('ritual') } }
  function raiseScarf() {
    if (socket.current?.connected && selfId) {
      setError('')
      socket.current.emit('raiseScarf')
    }
  }
  function setPhase(phase: MatchdayPhase) {
    if (socket.current?.connected && selfId) { setError(''); socket.current.emit('matchdayPhase', phase); track('phase_change', { phase }) }
  }
  function selectMatch(id: string) {
    if (!room && !joining && !invitedRoom() && (VENUE_MATCH_IDS as readonly string[]).includes(id)) setSelectedMatchId(id)
  }
  function tableOrder(menu: ChickenMenu) { if (socket.current?.connected && selfId) { setError(''); socket.current.emit('tableOrder', menu) } }
  function eatsOrder() { if (socket.current?.connected && selfId) { setError(''); socket.current.emit('eatsOrder') } }
  // Pub activities; the server checks the guest's place and replies with the shared state or a notice.
  const pubEmit = (send: (s: LoungeSocket) => void) => { if (socket.current?.connected && selfId) { setError(''); send(socket.current) } }
  const pub = {
    barOrder: (item: PubItem) => pubEmit(s => s.emit('barOrder', item)),
    buyRound: (item: PubItem) => pubEmit(s => s.emit('buyRound', item)),
    quizStart: () => pubEmit(s => s.emit('quizStart')),
    quizAnswer: (question: number, choice: number) => pubEmit(s => s.emit('quizAnswer', question, choice)),
    dartsJoin: () => pubEmit(s => s.emit('dartsJoin')),
    dartsThrow: () => pubEmit(s => s.emit('dartsThrow')),
    dartsLeave: () => pubEmit(s => s.emit('dartsLeave')),
    scarfHang: (clubId: string) => pubEmit(s => s.emit('scarfHang', clubId)),
  }
  // 박터트리기: the server judges each throw at the moment pressed, in its own clock.
  const bak = {
    join: (side?: BakSide) => pubEmit(s => s.emit('bakJoin', side)),
    throw: () => pubEmit(s => s.emit('bakThrow', serverNow())),
    leave: () => pubEmit(s => s.emit('bakLeave')),
  }
  // The hub card names the place; the server answers with `corrected` at the spot it chose.
  function teleport(place: PlazaPlace) {
    if (socket.current?.connected && selfId) { setError(''); socket.current.emit('teleport', place); track('teleport', { target: place }) }
  }
  function travel(to: TravelTarget) { if (socket.current?.connected && selfId) { setError(''); setTravelPrompt(null); socket.current.emit('travel', to) } }
  return { status, room, stadium, selectStadium, matchId, selectMatch, inviteLoading, expired, serverNow, players, ball, selfId, nickname, joining, messages, error, voice,
    correction, join, leave, newRoom: leave, move, jump, sit, stand, chat, emote, equip, setTeam, setLook, snackTake, snackGive, ritual, raiseScarf, setPhase, tableOrders, tableOrder, eatsOrder, pubState, pub, bakState, bak, teleport, travel, travelPrompt, dismissTravel: () => setTravelPrompt(null) }
}
