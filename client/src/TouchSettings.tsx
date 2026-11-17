import { useState } from 'react'

export type TouchPreferences = {
  layout: 'stick' | 'buttons'
  side: 'left' | 'right'
  sensitivity: number
}

const storageKey = 'sportverse.touch-controls'
const defaults: TouchPreferences = { layout: 'stick', side: 'left', sensitivity: 1 }

function readPreferences(): TouchPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    return {
      layout: saved?.layout === 'buttons' ? 'buttons' : 'stick',
      side: saved?.side === 'right' ? 'right' : 'left',
      sensitivity: [0.65, 1, 1.5].includes(saved?.sensitivity) ? saved.sensitivity : 1,
    }
  } catch { return defaults }
}

export function useTouchPreferences() {
  const [preferences, setPreferences] = useState(readPreferences)
  function save(next: TouchPreferences) {
    setPreferences(next)
    try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* Still usable in this tab. */ }
  }
  return { preferences, save }
}

export function TouchSettings({ preferences, save }: ReturnType<typeof useTouchPreferences>) {
  return <div className="touch-settings">
    <label>이동 방식<select value={preferences.layout} onChange={e => save({ ...preferences, layout: e.target.value === 'buttons' ? 'buttons' : 'stick' })}>
      <option value="stick">이동 스틱</option><option value="buttons">방향 버튼</option>
    </select></label>
    <label>이동 패드 위치<select value={preferences.side} onChange={e => save({ ...preferences, side: e.target.value === 'right' ? 'right' : 'left' })}>
      <option value="left">왼쪽</option><option value="right">오른쪽</option>
    </select></label>
    <label>터치 시점 감도<select value={preferences.sensitivity} onChange={e => save({ ...preferences, sensitivity: Number(e.target.value) })}>
      <option value="0.65">낮음</option><option value="1">기본</option><option value="1.5">높음</option>
    </select></label>
  </div>
}
