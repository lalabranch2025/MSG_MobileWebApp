import { useEffect, useId, useRef, useState } from 'react'
import { createMemory, deleteMemory, downloadMemory, listMemories, MEMORY_NOTE_MAX, memoryDate, saveMemory,
  type MatchdayMemory, type MemoryParticipant } from './memories'
import './memory.css'

export interface MemoryPanelProps {
  stadiumName: string
  stadiumId: string
  matchId: string
  homeName: string
  awayName: string
  participants: MemoryParticipant[]
  capture?: () => Promise<Blob | null>
  preparedPhoto?: Blob
  onRetake?: () => void
  onClose: () => void
}

function useBlobUrl(blob?: Blob) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) { setUrl(undefined); return }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}

function MemoryThumbnail({ memory }: { memory: MatchdayMemory }) {
  const url = useBlobUrl(memory.image)
  return <img src={url} alt="" loading="lazy" width="60" height="76"/>
}

export default function MemoryPanel(props: MemoryPanelProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const alive = useRef(true)
  const titleId = useId()
  const noteId = useId()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [savedPhotoId, setSavedPhotoId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [records, setRecords] = useState<MatchdayMemory[]>([])
  const [selected, setSelected] = useState<MatchdayMemory | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const imageUrl = useBlobUrl(selected?.image)
  const photoUrl = useBlobUrl(props.preparedPhoto)
  const photoSaved = savedPhotoId !== null

  useEffect(() => {
    alive.current = true
    const element = dialog.current
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (element && !element.open) element.showModal()
    void listMemories().then(saved => {
      if (alive.current) setRecords(previous => Array.from(new Map([...saved, ...previous].map(record => [record.id, record])).values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
    }).catch(() => {
      if (alive.current) setStatus('이 브라우저의 보관함을 열지 못했어요. 새 관람권은 PNG로 내려받을 수 있어요.')
    }).finally(() => { if (alive.current) setLoading(false) })
    return () => {
      alive.current = false
      element?.close()
      previousFocus?.focus({ preventScroll: true })
    }
  }, [])

  async function makeMemory() {
    if (busy || photoSaved) return
    setBusy(true)
    setError('')
    setStatus('')
    // Snapshot the people and message at the user's action, before awaiting capture/storage.
    const details = {
      stadiumName: props.stadiumName, stadiumId: props.stadiumId, matchId: props.matchId,
      homeName: props.homeName, awayName: props.awayName,
      participants: props.participants.map(person => ({ ...person })), note,
    }
    try {
      let photo: Blob | null = props.preparedPhoto ?? null
      if (!photo) {
        try { photo = await props.capture?.() ?? null } catch { /* Offer a clearly labelled card without a photo. */ }
      }
      const memory = await createMemory(details, photo)
      if (props.preparedPhoto && !memory.hasPhoto) throw new Error('촬영한 사진을 관람권에 넣지 못했어요. 다시 찍어 주세요.')
      if (alive.current) setSelected(memory)
      try {
        await saveMemory(memory)
        if (alive.current) {
          if (props.preparedPhoto) setSavedPhotoId(memory.id)
          setRecords(previous => [memory, ...previous.filter(record => record.id !== memory.id)])
          setStatus(memory.hasPhoto ? '사진과 기념 관람권을 이 브라우저에 보관했어요.' : '사진 없이 만든 기념 관람권을 이 브라우저에 보관했어요.')
        }
      } catch {
        if (alive.current) setStatus('기념 관람권을 만들었지만 이 브라우저에 보관하지 못했어요. PNG로 내려받아 주세요.')
      }
    } catch (cause) {
      if (alive.current) setError(cause instanceof Error ? cause.message : '관람권을 만들지 못했어요. 다시 시도해 주세요.')
    } finally { if (alive.current) setBusy(false) }
  }

  async function removeMemory(memory: MatchdayMemory) {
    setError('')
    try {
      await deleteMemory(memory.id)
      if (!alive.current) return
      setRecords(previous => previous.filter(record => record.id !== memory.id))
      setSelected(previous => previous?.id === memory.id ? null : previous)
      setSavedPhotoId(previous => previous === memory.id ? null : previous)
      setStatus('이 브라우저의 보관함에서 삭제했어요. 이미 내려받은 이미지는 유지됩니다.')
    } catch { if (alive.current) setError('관람권을 삭제하지 못했어요. 다시 시도해 주세요.') }
  }

  return <dialog ref={dialog} className="memory-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); props.onClose() }}
    onKeyDown={event => event.stopPropagation()}>
    <div className="memory-panel">
      <header className="memory-heading">
        <div><span className="memory-eyebrow">OUR MATCHDAY</span><h2 id={titleId}>오늘의 경기일을 남겨요</h2></div>
        <button type="button" className="memory-close" onClick={props.onClose} aria-label="기념 관람권 닫기">닫기</button>
      </header>
      <p className="memory-intro">{props.preparedPhoto ? '수변 사진사가 찍은 사진이에요. 마음에 들면 기념 관람권으로 간직하세요.' :
        `${props.stadiumName}에서 함께한 순간을 사진과 기념 관람권으로 간직하세요.`}</p>
      <div className="memory-layout" data-photo-review={Boolean(props.preparedPhoto && !selected)}>
        <section className="memory-create" aria-label="기념 관람권 만들기">
          <div className="memory-fixture"><strong>{props.homeName} <span>vs</span> {props.awayName}</strong><small>가상 경기일 · 시연 기념 관람권</small></div>
          <p className="memory-people">{props.preparedPhoto ? '사진에 담긴 팬' : '함께한 팬'} {props.participants.length}명 · {props.participants.map(person => person.nickname).join(', ') || '아직 참가자가 없어요'}</p>
          <label htmlFor={noteId}>오늘의 한마디 <span>{Array.from(note).length}/{MEMORY_NOTE_MAX}</span></label>
          <textarea id={noteId} value={note} onChange={event => setNote(Array.from(event.target.value).slice(0, MEMORY_NOTE_MAX).join(''))}
            placeholder="오늘 함께한 순간을 한 줄로 남겨 보세요." rows={3} disabled={busy || photoSaved}/>
          {!props.preparedPhoto && <p className="memory-help">현재 3D 시점을 촬영합니다. 수변 포토존에서 동행과 화면을 맞춘 뒤 만들어 보세요.</p>}
          <button type="button" className="primary-button" onClick={() => void makeMemory()} disabled={busy || photoSaved}>
            {busy ? '기념 관람권 만드는 중…' : photoSaved ? '관람권 보관 완료' : props.preparedPhoto ? '이 사진으로 관람권 만들기' : props.capture ? '사진 찍고 관람권 만들기' : '사진 없이 관람권 만들기'}
          </button>
          {props.onRetake && <button type="button" className="secondary-button" onClick={props.onRetake} disabled={busy}>다시 찍기</button>}
          <p className="memory-storage-note">기록은 현재 브라우저에만 보관됩니다. 브라우저 데이터를 지우면 사라지므로 소중한 관람권은 내려받아 주세요.</p>
          <div className="memory-feedback" aria-live="polite" role="status">{status}</div>
          {error && <p className="memory-error" role="alert">{error}</p>}
        </section>
        <section className="memory-preview" aria-label="기념 관람권 미리보기">
          {selected ? <>
            <img src={imageUrl} alt={`${selected.stadiumName} ${selected.homeName} 대 ${selected.awayName} 기념 관람권${selected.hasPhoto ? ', 경기일 사진 포함' : ', 사진 없음'}`}/>
            {!selected.hasPhoto && <p className="memory-help">사진 없이 만든 기념 관람권입니다.</p>}
            <button type="button" className="secondary-button" onClick={() => downloadMemory(selected)}>PNG로 내려받기</button>
          </> : props.preparedPhoto ? <img src={photoUrl} alt="수변 사진사가 찍은 사진"/> :
            <div className="memory-placeholder"><span>OUR MATCHDAY</span><strong>함께한 순간이<br/>우리의 기록이 됩니다.</strong><p>관람권을 만들면 이곳에서 확인할 수 있어요.</p></div>}
        </section>
      </div>
      <section className="memory-library" aria-label="이 브라우저의 경기일 보관함">
        <h3>이 브라우저의 보관함 <span>{records.length}</span></h3>
        {loading ? <p className="memory-help">보관함을 불러오는 중…</p> : records.length === 0 ? <p className="memory-help">아직 보관한 관람권이 없어요.</p> :
          <ul>{records.map(memory => <li key={memory.id}>
            <button type="button" className="memory-record" onClick={() => setSelected(memory)} aria-pressed={selected?.id === memory.id}>
              <MemoryThumbnail memory={memory}/><span><strong>{memory.stadiumName}</strong><small>{memoryDate(memory.createdAt)}</small><small>{memory.homeName} vs {memory.awayName}</small></span>
            </button>
            <div className="memory-record-actions">
              <button type="button" onClick={() => downloadMemory(memory)} aria-label={`${memory.stadiumName} ${memoryDate(memory.createdAt)} 관람권 내려받기`}>내려받기</button>
              <button type="button" className="memory-delete" onClick={() => void removeMemory(memory)} aria-label={`${memory.stadiumName} ${memoryDate(memory.createdAt)} 관람권 삭제`}>삭제</button>
            </div>
          </li>)}</ul>}
      </section>
    </div>
  </dialog>
}
