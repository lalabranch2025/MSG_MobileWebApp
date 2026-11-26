import { useSyncExternalStore } from 'react'
import { adExposureLedger, shareOfVoice, surfaceTotals } from './world/stadiums/adExposure'
import { AD_SLOTS, type AdSlot } from './world/stadiums/adSchedule'

const SURFACE_LABELS: Record<AdSlot, string> = { pitch: '피치 사이드', upper: '상층 띠', plaza: '광장 빌보드', floor: '바닥 카펫' }
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}초`
const percent = (value: number, digits = 1) => `${(value * 100).toFixed(digits)}%`

/** `?adReport=1` only: this tab's in-memory ad exposure, for demos and checks. Nothing is sent anywhere. */
export default function AdExposureReport() {
  useSyncExternalStore(listener => adExposureLedger.subscribe(listener), () => adExposureLedger.version)
  const rows = adExposureLedger.rows()
  const bySurface = surfaceTotals(rows)
  const voices = shareOfVoice(rows)
  const coupang = voices.filter(voice => voice.creative.startsWith('coupang-play')).reduce((sum, voice) => sum + voice.share, 0)
  return <aside className="ad-report" aria-label="광고 노출 리포트">
    <h2>광고 노출 리포트 <small>이 탭에서만 집계</small></h2>
    {!rows.length ? <p>아직 화면에 보인 광고가 없어요.</p> : <>
      <dl>
        {AD_SLOTS.map(slot => <div key={slot}><dt>{SURFACE_LABELS[slot]}</dt><dd>{seconds(bySurface.get(slot) ?? 0)}</dd></div>)}
        <div><dt>쿠팡플레이 노출 점유율</dt><dd data-testid="ad-report-coupang-share">{percent(coupang)}</dd></div>
      </dl>
      <table>
        <thead><tr><th>지면</th><th>소재</th><th>가시 시간</th><th>가시 노출</th><th>화면 점유</th></tr></thead>
        <tbody>{rows.map(row => <tr key={`${row.slot}-${row.creative}`}>
          <td>{SURFACE_LABELS[row.slot]}</td><td>{row.creative}</td><td>{seconds(row.viewableMs)}</td>
          <td>{row.impressions}</td><td>{percent(row.meanShare, 2)}</td>
        </tr>)}</tbody>
      </table>
    </>}
    <button type="button" onClick={() => adExposureLedger.reset()}>초기화</button>
  </aside>
}
