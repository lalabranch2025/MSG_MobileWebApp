import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { Icon } from './ClubGraphics'
import './touchMovement.css'

const directions = [
  { label: '위로 이동', x: 0, z: -1, angle: 0, area: 'north' },
  { label: '왼쪽으로 이동', x: -1, z: 0, angle: -90, area: 'west' },
  { label: '아래로 이동', x: 0, z: 1, angle: 180, area: 'south' },
  { label: '오른쪽으로 이동', x: 1, z: 0, angle: 90, area: 'east' },
]

export function TouchMovement({ input, sprint, jump, layout, side }: {
  input: RefObject<{ x: number; z: number }>
  sprint: RefObject<boolean>
  jump: () => void
  layout: 'stick' | 'buttons'
  side: 'left' | 'right'
}) {
  const pad = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  const contact = useRef<{ id: number; element: HTMLElement } | null>(null)
  const [running, setRunning] = useState(false)
  const clearSprint = useCallback(() => { sprint.current = false; setRunning(false) }, [sprint])

  const stop = useCallback(() => {
    const held = contact.current
    contact.current = null
    if (held?.element.hasPointerCapture(held.id)) held.element.releasePointerCapture(held.id)
    input.current = { x: 0, z: 0 }
    thumb.current?.style.removeProperty('transform')
  }, [input])

  useEffect(() => {
    const element = pad.current
    function touchMove(event: TouchEvent) {
      // Keep a stick swipe from consuming the next tap as a browser fling.
      if (contact.current && event.cancelable) event.preventDefault()
    }
    function onFocus(event: FocusEvent) {
      if (event.target instanceof Element && event.target.closest('dialog[open], input, textarea, select')) { stop(); clearSprint() }
    }
    function reset() { stop(); clearSprint() }
    window.addEventListener('blur', reset)
    document.addEventListener('visibilitychange', reset)
    document.addEventListener('focusin', onFocus)
    element?.addEventListener('touchmove', touchMove, { passive: false })
    return () => {
      window.removeEventListener('blur', reset)
      document.removeEventListener('visibilitychange', reset)
      document.removeEventListener('focusin', onFocus)
      element?.removeEventListener('touchmove', touchMove)
      stop()
      sprint.current = false
    }
  }, [layout, side, stop, sprint, clearSprint])

  function capture(event: PointerEvent<HTMLElement>) {
    if (contact.current || event.button !== 0) return false
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    contact.current = { id: event.pointerId, element: event.currentTarget }
    return true
  }

  function end(event: PointerEvent<HTMLElement>) {
    if (event.pointerId === contact.current?.id) stop()
  }

  function moveStick(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerId !== contact.current?.id || !thumb.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const dx = event.clientX - rect.left - rect.width / 2
    const dz = event.clientY - rect.top - rect.height / 2
    const distance = Math.hypot(dx, dz)
    const travel = (rect.width - thumb.current.offsetWidth) / 2
    const offset = Math.min(distance, travel)
    const unitX = distance ? dx / distance : 0
    const unitZ = distance ? dz / distance : 0
    // Finger jitter around the centre should leave the avatar still.
    const strength = Math.max(0, offset - 3) / (travel - 3)
    input.current = { x: unitX * strength, z: unitZ * strength }
    thumb.current.style.transform = `translate(${unitX * offset}px, ${unitZ * offset}px)`
  }

  return <div ref={pad} className="touch-movement" data-layout={layout} data-side={side} role="group" aria-label="터치 이동">
    {layout === 'stick' ? <div className="movement-stick" role="group" aria-label="이동 스틱"
      onPointerDown={event => { if (capture(event)) moveStick(event) }}
      onPointerMove={moveStick} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      <span className="movement-thumb" ref={thumb} aria-hidden="true"/>
    </div> : directions.map(dir => <button key={dir.area} type="button" className="move-key" aria-label={dir.label}
      style={{ gridArea: dir.area }}
      onPointerDown={event => { if (capture(event)) input.current = { x: dir.x, z: dir.z } }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
      onKeyDown={event => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault()
          input.current = { x: dir.x, z: dir.z }
        }
      }}
      onKeyUp={event => { if (event.key === ' ' || event.key === 'Enter') stop() }} onBlur={stop}>
      <Icon name="up" size={19} style={{ transform: 'rotate(' + dir.angle + 'deg)' }}/>
    </button>)}
    <button type="button" className="movement-sprint" aria-label="달리기" aria-pressed={running}
      title="달리기 켜기/끄기" onClick={() => {
        sprint.current = !sprint.current
        setRunning(sprint.current)
      }}>{running ? '달리기 ON' : '달리기'}</button>
    <button type="button" className="movement-jump"
      onPointerDown={event => { if (event.button === 0) jump() }}
      onClick={event => { if (event.detail === 0) jump() }}>점프</button>
  </div>
}
