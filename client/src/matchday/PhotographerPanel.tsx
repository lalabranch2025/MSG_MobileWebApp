import { useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { PHOTO_GROUP_RADIUS } from '../../../shared/matchdayPlaces'
import MemoryPanel, { type MemoryPanelProps } from './MemoryPanel'
import type { PhotographerCapture, WaterfrontPhoto } from './photographer'

interface Props {
  ticket: Pick<MemoryPanelProps, 'stadiumId' | 'stadiumName' | 'matchId' | 'homeName' | 'awayName'>
  capture: RefObject<PhotographerCapture | null>
  companionCount: number
  canStart: boolean
  atPhotoSpot: boolean
  onCountdown: (active: boolean) => void
  onClose: () => void
}

export default function PhotographerPanel({ ticket, capture, companionCount, canStart, atPhotoSpot, onCountdown, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [group, setGroup] = useState<boolean | null>(null)
  const [seconds, setSeconds] = useState(3)
  const [photo, setPhoto] = useState<WaterfrontPhoto | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const prompt = dialog.current
    if (prompt && !prompt.open) prompt.showModal()
    return () => prompt?.close()
  }, [group, photo])

  useEffect(() => {
    if (group === null) return
    if (!atPhotoSpot) {
      setGroup(null)
      setError('포토존 가까이에서 다시 부탁해 주세요.')
      return
    }
    let cancelled = false
    let remaining = 3
    onCountdown(true)
    async function shoot(withCompanions: boolean) {
      let shot: WaterfrontPhoto | null = null
      try { shot = await capture.current?.(withCompanions) ?? null } catch { /* Let the fan retry the photo. */ }
      if (cancelled) return
      if (!shot) setError('사진을 찍지 못했어요. 다시 찍어 볼까요?')
      else if (withCompanions && shot.participants.length < 2) setError('동행이 포토존을 벗어났어요. 다시 모이면 찍어 드릴게요.')
      else setPhoto(shot)
      setGroup(null)
    }
    const timer = window.setInterval(() => {
      setSeconds(--remaining)
      if (remaining === 0) {
        window.clearInterval(timer)
        void shoot(group)
      }
    }, 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      onCountdown(false)
    }
  }, [group, atPhotoSpot, capture, onCountdown])

  useEffect(() => {
    if (group === null) return
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [group, onClose])

  function start(withCompanions: boolean) {
    setError('')
    setSeconds(3)
    setGroup(withCompanions)
  }

  if (photo) return <MemoryPanel {...ticket} participants={photo.participants} preparedPhoto={photo.photo}
    onRetake={() => setPhoto(null)} onClose={onClose}/>

  if (group !== null) return createPortal(
    <div className="photo-countdown" aria-label="촬영 카운트다운" role="group">
      <strong aria-live="polite" aria-atomic="true">{seconds || '촬영 중'}</strong>
      <button type="button" className="glass-button" autoFocus onClick={onClose}>촬영 취소</button>
    </div>, document.querySelector('.world-card') ?? document.body)

  return <dialog ref={dialog} className="matchday-dialog" aria-label="수변 사진사"
    onCancel={event => { event.preventDefault(); onClose() }}>
    <header><h2>수변 사진사</h2><button type="button" aria-label="사진사 대화 닫기" onClick={onClose}>×</button></header>
    <p>물가를 배경으로 한 장 찍어 드릴까요? 셋을 세면 카메라를 보세요.</p>
    <div className="matchday-item-list">
      <button type="button" disabled={!canStart} onClick={() => start(false)}>혼자 찍기</button>
      <button type="button" aria-label="동행과 찍기" disabled={!canStart || !companionCount} onClick={() => start(true)}>
        동행과 찍기<small>함께 찍을 수 있는 동행 {companionCount}명 · 포토존 {PHOTO_GROUP_RADIUS}m 안</small>
      </button>
    </div>
    {!canStart && <p>사진사 가까이에서 부탁해 주세요.</p>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}
