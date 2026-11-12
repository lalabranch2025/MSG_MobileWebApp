import { createRoot } from 'react-dom/client'
import { useRef, useState } from 'react'
import type { Player } from '../../shared/protocol'
import { spawnPosition } from '../../shared/movement'
import World from './world/World'

function LocalLounge() {
  const [name, setName] = useState('')
  const [player, setPlayer] = useState<Player | null>(null)
  const input = useRef({ x: 0, z: 0 })
  return <main aria-label="스포츠 라운지">
    <h1>스포츠 라운지</h1>
    {player ? <p>WASD 또는 방향키로 이동하세요.</p> :
      <form onSubmit={event => {
        event.preventDefault()
        if (name.trim()) setPlayer({ ...spawnPosition(0), id: 'local', nickname: name.trim(),
          color: '#007758', yaw: 0, emote: null, emoteAt: 0 })
      }}>
        <label>닉네임 <input value={name} onChange={event => setName(event.target.value)} maxLength={16} required /></label>
        <button>라운지 입장</button>
      </form>}
    <div style={{ height: '75dvh' }}>
      <World players={player ? [player] : []} selfId={player?.id ?? null} input={input} resetView={0} onMove={() => {}} />
    </div>
  </main>
}
createRoot(document.getElementById('root')!).render(<LocalLounge />)
