import { useEffect, useRef, useState } from 'react'
import { EQUIPMENT_LABELS, equipmentForStadium, fanPropsFor } from '../../../shared/matchday'
import type { MatchDefinition } from '../../../shared/match'
import { teamKit } from '../../../shared/teamKits'
import { Icon } from '../ClubGraphics'
import { track } from '../analytics'
import { LockerPreview, type LockerLook } from './LockerPreview'
import './avatarLocker.css'

export type { LockerLook }
type Tab = 'team' | 'props'

/**
 * The bear locker: one window opened from the entry card and from the room panel. The
 * draft is only applied on 완료; closing or Escape keeps what the bear wore before.
 */
export function AvatarLocker({ open, where, match, stadiumId, jersey, value, onClose, onSave }: {
  open: boolean; where: 'entry' | 'room'; match: MatchDefinition; stadiumId: string; jersey: string
  value: LockerLook; onClose: () => void; onSave: (look: LockerLook) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(value)
  const [tab, setTab] = useState<Tab>('team')
  const opening = useRef(value)
  opening.current = value
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) {
      setDraft(opening.current)
      element.showModal()
      track('locker_open', { where })
    } else if (!open && element.open) element.close()
  }, [open, where])

  const offered = equipmentForStadium(stadiumId)
  const props = fanPropsFor(draft.team, stadiumId)
  const teams: [string | null, string][] = [[match.homeClubId, match.homeKo], [match.awayClubId, match.awayKo], [null, '팀 없음']]
  // Random dresses the look only; the supported team is a choice other fans see.
  function randomize() {
    const choices = [null, ...offered].filter(item => item !== draft.equipment)
    setDraft({ ...draft, equipment: choices[Math.floor(Math.random() * choices.length)] ?? null })
  }
  function save() {
    onSave(draft)
    track('locker_save', { where, club_id: draft.team ?? 'none', item: draft.equipment ?? 'none' })
    dialog.current?.close()
  }
  const tabButton = (id: Tab, label: string) => <button type="button" role="tab" id={'locker-tab-' + id}
    aria-selected={tab === id} aria-controls={'locker-panel-' + id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}
    onKeyDown={event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); const next = tab === 'team' ? 'props' : 'team'; setTab(next); document.getElementById('locker-tab-' + next)?.focus() } }}>{label}</button>

  return <dialog ref={dialog} className="avatar-locker" aria-labelledby="locker-title" onClose={onClose}>
    <div className="card-head">
      <h2 id="locker-title"><Icon name="shirt"/> 내 곰 꾸미기</h2>
      <button type="button" className="icon-button" aria-label="꾸미기 닫기" onClick={() => dialog.current?.close()}><Icon name="close"/></button>
    </div>
    <div className="locker-body">
      {open ? <LockerPreview look={draft} jersey={jersey} stadiumId={stadiumId}/> : <div className="locker-preview"/>}
      <div className="locker-options">
        <div role="tablist" aria-label="꾸미기 항목" className="locker-tabs">
          {tabButton('team', '응원 팀')}
          {tabButton('props', '소품')}
        </div>
        {tab === 'team' ? <div role="tabpanel" id="locker-panel-team" aria-labelledby="locker-tab-team" className="locker-panel">
          <div className="locker-grid">
            {teams.map(([clubId, name]) => {
              const kit = teamKit(clubId, jersey)
              return <button key={clubId ?? 'none'} type="button" className="locker-item" aria-pressed={draft.team === clubId}
                onClick={() => setDraft({ ...draft, team: clubId })}>
                <i aria-hidden="true" className="locker-swatch" style={{ background: kit.shirt, borderColor: kit.sleeves === kit.shirt ? kit.collar : kit.sleeves }}/>
                <span>{name}</span><small>{clubId ? '홈 유니폼' : '기본 저지'}</small>
              </button>
            })}
          </div>
          <p className="locker-note">응원 팀은 같은 방 팬들에게 보이는 소속이에요. 소품 색도 이 팀 색을 따라요.</p>
        </div> : <div role="tabpanel" id="locker-panel-props" aria-labelledby="locker-tab-props" className="locker-panel">
          {offered.length ? <>
            <div className="locker-grid">
              {[null, ...offered].map(item => <button key={item ?? 'none'} type="button" className="locker-item" aria-pressed={draft.equipment === item}
                onClick={() => setDraft({ ...draft, equipment: item })}>
                <i aria-hidden="true" className={'locker-swatch' + (item ? '' : ' empty')} style={item ? { background: props.prop, borderColor: props.trim } : undefined}/>
                <span>{item ? EQUIPMENT_LABELS[item] : '빈손'}</span>
              </button>)}
            </div>
            <p className="locker-note">구장 안 서포터 스토어에서도 바꿀 수 있어요. 간식은 매점에서 받아요.</p>
          </> : <p className="locker-note">이 장소에서는 들 수 있는 팀 소품이 없어요.</p>}
        </div>}
      </div>
    </div>
    <div className="locker-actions">
      <button type="button" className="secondary-button" onClick={randomize} disabled={!offered.length}><Icon name="shuffle" size={16}/> 랜덤 소품</button>
      <button type="button" className="secondary-button" onClick={() => setDraft(value)}><Icon name="undo" size={16}/> 되돌리기</button>
      <button type="button" className="primary-button" onClick={save}><Icon name="check" size={16}/> 완료</button>
    </div>
  </dialog>
}
