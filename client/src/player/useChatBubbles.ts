import { useEffect, useRef, useState } from 'react'
import type { ChatMessage } from '../../../shared/protocol'

const duration = 5000

export function useChatBubbles(messages: ChatMessage[], viewerId: string | null, serverNow: () => number) {
  const latest = useRef(new Map<string, ChatMessage>())
  const previousViewer = useRef(viewerId)
  const lastRead = useRef(messages.at(-1))
  const [visible, setVisible] = useState<ReadonlyMap<string, ChatMessage>>(() => new Map())

  useEffect(() => {
    const active = latest.current
    if (viewerId !== previousViewer.current) active.clear()
    previousViewer.current = viewerId

    // The chat log survives a short disconnect. Only new deliveries create bubbles.
    if (viewerId) {
      const firstNew = lastRead.current ? messages.lastIndexOf(lastRead.current) + 1 : 0
      for (const message of messages.slice(firstNew)) active.set(message.playerId, message)
    }
    lastRead.current = messages.at(-1)

    let timer: number | undefined
    function refresh() {
      window.clearTimeout(timer)
      const now = serverNow()
      let nextExpiry = Infinity
      for (const [sender, message] of active) {
        const expires = message.at + duration
        if (expires <= now) active.delete(sender)
        else nextExpiry = Math.min(nextExpiry, expires)
      }
      setVisible(new Map(active))
      if (nextExpiry < Infinity) timer = window.setTimeout(refresh, Math.ceil(nextExpiry - now))
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [messages, viewerId, serverNow])
  return visible
}
