import { useCallback, useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import type {
  ChatMessage, ClientToServerEvents, Emote, Player, Pose, ServerToClientEvents,
} from '../../shared/protocol'

type LoungeSocket = Socket<ServerToClientEvents, ClientToServerEvents>
type Status = 'connecting' | 'online' | 'offline'

export function useLounge() {
  const socket = useRef<LoungeSocket | null>(null)
  const wantedName = useRef<string | null>(null)
  const resumeKey = useRef<string | undefined>(undefined)
  const awaitingJoin = useRef(false)
  const [status, setStatus] = useState<Status>('connecting')
  const [players, setPlayers] = useState<Player[]>([])
  const [selfId, setSelfId] = useState<string | null>(null)
  const [nickname, setNickname] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [error, setError] = useState('')
  const [correction, setCorrection] = useState<(Pose & { sequence: number }) | null>(null)

  useEffect(() => {
    const connection: LoungeSocket = io(import.meta.env.VITE_SERVER_URL || undefined, {
      autoConnect: false,
      reconnectionDelayMax: 4000,
    })
    socket.current = connection
    connection.on('connect', () => {
      setStatus('online')
      setError('')
      if (wantedName.current) {
        awaitingJoin.current = true
        setJoining(true)
        connection.emit('join', wantedName.current, resumeKey.current)
      }
    })
    const offline = () => {
      setStatus('offline')
      setSelfId(null)
      setPlayers([])
      setJoining(false)
      setCorrection(null)
      awaitingJoin.current = false
    }
    connection.on('disconnect', offline)
    connection.on('connect_error', offline)
    connection.io.on('reconnect_attempt', () => setStatus('connecting'))
    connection.on('players', setPlayers)
    connection.on('joined', (player, key) => {
      if (!wantedName.current) return
      resumeKey.current = key
      awaitingJoin.current = false
      setSelfId(player.id)
      setNickname(player.nickname)
      wantedName.current = player.nickname
      setPlayers(others => [...others.filter(other => other.id !== player.id), player])
      setJoining(false)
      setError('')
    })
    connection.on('corrected', pose => {
      setCorrection(previous => ({ ...pose, sequence: (previous?.sequence ?? 0) + 1 }))
    })
    connection.on('message', message => {
      if (wantedName.current) setMessages(items => [...items.slice(-99), message])
    })
    connection.on('notice', message => {
      setError(message)
      if (awaitingJoin.current) {
        awaitingJoin.current = false
        wantedName.current = null
        setJoining(false)
        setNickname(null)
      }
    })
    connection.connect()
    return () => {
      connection.io.off('reconnect_attempt')
      connection.removeAllListeners()
      connection.disconnect()
      socket.current = null
    }
  }, [])

  function join(name: string) {
    const connection = socket.current
    if (!connection?.connected || awaitingJoin.current) return
    wantedName.current = name.trim()
    awaitingJoin.current = true
    setError('')
    setJoining(true)
    connection.emit('join', name.trim())
  }

  function leave() {
    wantedName.current = null
    resumeKey.current = undefined
    awaitingJoin.current = false
    const id = socket.current?.id
    if (socket.current?.connected) socket.current.emit('leave')
    setSelfId(null)
    setNickname(null)
    setJoining(false)
    setPlayers(others => others.filter(player => player.id !== id))
    setMessages([])
    setError('')
    setCorrection(null)
  }

  // World limits updates to 10 Hz. Deliver the final pose even when the avatar stops.
  const move = useCallback((pose: Pose) => {
    if (socket.current?.connected && wantedName.current) socket.current.emit('move', pose)
  }, [])

  function chat(text: string) {
    if (socket.current?.connected && selfId) {
      setError('')
      socket.current.emit('chat', text)
    }
  }
  function emote(kind: Emote) {
    if (socket.current?.connected && selfId) {
      setError('')
      socket.current.emit('emote', kind)
    }
  }
  return { status, players, selfId, nickname, joining, messages, error, correction, join, leave, move, chat, emote }
}
