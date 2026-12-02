import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Lounge } from '../useLounge'
import type { MatchDefinition } from '../../../shared/match'
import { isMatchdayStadium, isCheerTool, PHASE_LABELS, EQUIPMENT_LABELS, SNACK_LABELS, equipmentForStadium, type MatchdayPhase } from '../../../shared/matchday'
import { getStadiumAtmosphere, PLAZA_STAFF_REACH, type StaffRole, type AtmosphereQuality } from '../../../shared/stadiumAtmosphere'
import { MEMORY_SPOT, PHOTO_GROUP_RADIUS } from '../../../shared/matchdayPlaces'
import { getPlazaStall, isPlazaStallId, plazaStallNear, stallCounter, type PlazaStallId } from '../../../shared/plazaStalls'
import { isPlazaPlace } from '../../../shared/plazaTeleport'
import { CLUB_HISTORY_CLOSING, CLUB_HISTORY_OPENERS, clubHistory, clubHistoryPoint, type ClubHistoryLook } from '../../../shared/clubHistory'
import MemoryPanel from './MemoryPanel'
import PhotographerPanel from './PhotographerPanel'
import type { PhotographerCapture } from './photographer'
import { StallOrderDialog } from './StallOrderDialog'
import { storeGreeting } from './clubStore'
import './matchday.css'

export type Activity = StaffRole | 'workshop' | 'ritual' | 'memory' | PlazaStallId
export interface Destination {
  x: number; z: number; label: string; activity?: Activity
  /** Said by the pointing staff member and shown with the route. */
  directions?: string; guidePointedAt?: number
  /** Who points at it for a few seconds after guidePointedAt; the gate guide unless set. */
  pointedBy?: StaffRole
}
const LABELS: Record<Activity, string> = { guide: '광장 안내원', club: '구단 이야기 NPC',
  ritual: '함께 입장', workshop: '팬 제작소', shop: '클럽 스토어', food: '경기일 카페',
  memory: '수변 포토존', photographer: '수변 사진사', truck: '쿠팡이츠 푸드트럭', stall: '굿즈 가판대' }
const RITUAL_INVITES: Record<string, string> = {
  anfield: '스카프를 들고 오늘의 안필드를 함께 채워요.',
  'old-trafford': '우리의 깃발을 펼치고 올드 트래퍼드로 들어가요.',
  emirates: '빨간 스카프를 두르고 노스 뱅크를 바라보며 함께 입장해요.',
  tottenham: '남색 스카프를 두르고 사우스 스탠드를 바라보며 함께 입장해요.',
}
const ICONS = { shop: '▤', food: '☕', workshop: '✦', memory: '▣', truck: '⛟', stall: '⛱' }
// The fan's choice between going straight to a hub place and being shown the way, kept in this browser.
const WALK_KEY = 'sportverse.hubWalk'
function savedWalk() { try { return localStorage.getItem(WALK_KEY) === '1' } catch { return false } }
export function activityDestination(stadiumId: string, role: Activity): Destination | undefined {
  if (role === 'memory') return { ...MEMORY_SPOT, activity: role }
  if (isPlazaStallId(role)) return { ...stallCounter(getPlazaStall(role)), label: LABELS[role], activity: role }
  const staffRole = role === 'workshop' ? 'club' : role === 'ritual' ? 'guide' : role
  const staff = getStadiumAtmosphere(stadiumId)?.staff.find(item => item.role === staffRole)
  return staff && { x: staff.x, z: staff.z, label: LABELS[role], activity: role }
}

export function MatchdayHub({ lounge, match, activity, setActivity, destination, setDestination, quality, setQuality,
  quiet, setQuiet, crowdVolume, setCrowdVolume, capture, photographerCapture, onPhotoCountdown }: {
  lounge: Lounge; match: MatchDefinition; activity: Activity | null; setActivity: (activity: Activity | null) => void;
  destination: Destination | undefined; setDestination: (point: Destination | undefined) => void;
  quality: AtmosphereQuality; setQuality: (value: AtmosphereQuality) => void;
  quiet: boolean; setQuiet: (value: boolean) => void; crowdVolume: number; setCrowdVolume: (value: number) => void;
  capture: RefObject<(() => Promise<Blob | null>) | null>;
  photographerCapture: RefObject<PhotographerCapture | null>;
  onPhotoCountdown: (active: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [order, setOrder] = useState(false)
  const [merch, setMerch] = useState(false)
  // The storyteller's dialog opens on its menu; the chapter reached is kept while the fan
  // walks off to look at something and comes back, and starts again in a new room.
  // 'finale' is the scarf story told as the end of the club history.
  const [clubView, setClubView] = useState<'menu' | 'story' | 'scarf' | 'finale'>('menu')
  const [storyStep, setStoryStep] = useState(0)
  const [walk, setWalk] = useState(savedWalk)
  // A place asked for by card: it opens once the server has put the fan there.
  const [arriving, setArriving] = useState<Activity | null>(null)
  const self = lounge.players.find(player => player.id === lounge.selfId)
  const room = lounge.room
  const enabled = isMatchdayStadium(lounge.stadium.id)
  const chapters = clubHistory(lounge.stadium.id)
  const chapter = chapters[storyStep]
  const point = activity && activityDestination(lounge.stadium.id, activity)
  const distance = (p: Destination) => self ? Math.hypot(self.x - p.x, self.z - p.z) : Infinity
  // Close enough to use a place: the photo spot is wide, a stall is used from along its counter.
  const inReach = (role: Activity) => {
    if (isPlazaStallId(role)) return Boolean(self && plazaStallNear(self.x, self.z)?.id === role)
    const target = activityDestination(lounge.stadium.id, role)
    return Boolean(target && distance(target) <= (role === 'memory' ? PHOTO_GROUP_RADIUS : PLAZA_STAFF_REACH))
  }
  const near = Boolean(activity && point && inReach(activity))
  const canAct = near && lounge.status === 'online' && Boolean(self)
  useEffect(() => {
    if (activity && activity !== 'memory' && activity !== 'photographer' && !isPlazaStallId(activity) && room) dialog.current?.showModal()
    else dialog.current?.close()
    setOrder(false); setMerch(false)
    setClubView('menu')
  }, [activity, room?.id])
  useEffect(() => setStoryStep(0), [room?.id, lounge.stadium.id])
  useEffect(() => {
    if (arriving && inReach(arriving)) { setActivity(arriving); setArriving(null) }
  }, [arriving, self?.x, self?.z])
  // A refused jump (too many in a row) leaves the card as it was instead of opening later.
  useEffect(() => {
    if (!arriving) return
    const timer = setTimeout(() => setArriving(null), 3000)
    return () => clearTimeout(timer)
  }, [arriving])
  if (!enabled || !room) return null
  function visit(role: Activity) {
    const target = activityDestination(lounge.stadium.id, role)
    if (inReach(role)) { setDestination(target); setActivity(role); return }
    // Card places are reached in one step unless the fan chose to walk; the gate ritual is always walked to.
    if (walk || !isPlazaPlace(role) || lounge.status !== 'online') { setDestination(target); return }
    setDestination(undefined)
    setArriving(role)
    lounge.teleport(role)
  }
  function chooseWalk(value: boolean) {
    setWalk(value)
    try { localStorage.setItem(WALK_KEY, value ? '1' : '0') } catch { /* Private mode keeps the choice for this visit only. */ }
  }
  function askDirections(to: 'stadium' | 'plaza') {
    const tunnel = lounge.stadium.layout.tunnel
    const target = to === 'stadium'
      ? { x: tunnel.x, z: tunnel.frontZ, label: '경기장 입구' }
      : activityDestination(lounge.stadium.id, 'club')
    if (!canAct || !target) return
    const directions = to === 'stadium'
      ? '터널로 들어가세요. 곧장 걸으면 관중석이에요.'
      : '매대 사이로 쭉 가세요. 수변 쪽에서 파란 옷을 입은 분을 찾으세요.'
    setDestination({ ...target, directions, guidePointedAt: Date.now() })
    setActivity(null)
  }
  // The storyteller turns and points at what the chapter is about, then the marker stays.
  function lookAround(look: ClubHistoryLook) {
    if (!canAct) return
    const point = clubHistoryPoint(lounge.stadium.layout, look.place)
    setDestination({ ...point, label: look.label, directions: look.bubble, guidePointedAt: Date.now(), pointedBy: 'club' })
    setActivity(null)
  }
  function nextChapter() {
    if (storyStep + 1 < chapters.length) { setStoryStep(storyStep + 1); return }
    setStoryStep(0)
    setClubView('finale')
  }
  const destinationRole = destination?.activity
  const others = lounge.players.filter(player => player.id !== lounge.selfId)
  const giftTargets = others.filter(player => self && Math.hypot(player.x - self.x, player.z - self.z) <= 4)
  const host = self?.participantId === room.hostParticipantId
  const ticket = { stadiumName: lounge.stadium.name, stadiumId: lounge.stadium.id, matchId: match.id, homeName: match.homeKo, awayName: match.awayKo }
  return <section className="matchday-hub" aria-label="경기일 팬 광장" data-phase={room.phase ?? 'pre'}>
    <div className="matchday-hub-head"><div><p className="matchday-eyebrow">YOUR MATCHDAY</p><h2>킥오프 전부터, 마지막 이야기까지</h2></div><span className="matchday-phase">{PHASE_LABELS[room.phase ?? 'pre']}</span></div>
    <p>게이트 뒤 연결로를 따라 팬 광장으로 오세요. 광장 입구의 푸드트럭과 굿즈 가판대에서 음식과 팀 소품을 준비하고, 함께 입장해요.</p>
    <div className="matchday-travel"><span id="matchday-travel-label">이동</span>
      <div role="group" aria-labelledby="matchday-travel-label">
        <button type="button" aria-pressed={!walk} onClick={() => chooseWalk(false)}>바로 가기</button>
        <button type="button" aria-pressed={walk} onClick={() => chooseWalk(true)}>걸어서 가기</button>
      </div>
      <small>{walk ? '카드를 누르면 초록 표식으로 길을 알려 드려요.' : '카드를 누르면 그 장소 앞으로 바로 이동해요.'}</small>
    </div>
    <div className="matchday-destinations">
      {(['truck', 'stall', 'food', 'shop', 'workshop', 'memory'] as const).map(role => {
        const target = activityDestination(lounge.stadium.id, role)
        return <button className="matchday-destination" key={role} type="button" aria-pressed={destination?.label === target?.label} onClick={() => visit(role)}>
          <span aria-hidden="true">{ICONS[role]}</span><strong>{LABELS[role]}</strong><small>{inReach(role) ? '이용하기' : walk ? '위치 안내' : '바로 가기'}</small>
        </button>
      })}
    </div>
    {destination && <div className="matchday-route" role="status"><p><strong>{destination.label}</strong> · {Math.round(distance(destination))}m<br/>{destination.directions ?? '3D 화면의 초록 표식을 따라 이동하세요. 게이트 뒤쪽이 도시 광장입니다.'}</p>
      {destinationRole && inReach(destinationRole) && <button type="button" onClick={() => setActivity(destinationRole)}>이용하기</button>}
      <button type="button" onClick={() => setDestination(undefined)}>안내 닫기</button></div>}
    <div className="matchday-route"><button type="button" onClick={() => visit('ritual')}>게이트에서 함께 입장</button><button type="button" onClick={() => setActivity('memory')}>나의 기념 기록</button>
      {self?.equipment ? <p>착용 중 · {EQUIPMENT_LABELS[self.equipment]}</p> : <p>소품 없음 · 클럽 스토어 NPC에게서 고를 수 있어요</p>}</div>
    <div className="matchday-controls">
      <label><input type="checkbox" checked={quiet} onChange={e => setQuiet(e.target.checked)}/> 조용한 관람</label>
      <label>군중 표현<select aria-label="군중 표현" value={quality} onChange={e => setQuality(e.target.value as AtmosphereQuality)}><option value="auto">자동</option><option value="low">절약</option></select></label>
      <label>현장음<input aria-label="현장음 음량" type="range" min="0" max="1" step="0.05" value={crowdVolume} onChange={e => setCrowdVolume(Number(e.target.value))}/></label>
    </div>
    <details className="matchday-settings"><summary>시연 안내와 경기 단계</summary>
      <p>배경 팬과 관중은 연출 NPC이며 실제 모임 인원에 포함되지 않습니다. 현재는 자체 제작 영상과 모의 상품·주문을 이용하는 시연입니다.</p>
      <label>경기일 단계<select aria-label="시연 경기 단계" disabled={!host || lounge.status !== 'online'} value={room.phase ?? 'pre'} onChange={e => lounge.setPhase(e.target.value as MatchdayPhase)}>
        {Object.entries(PHASE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label><p>방 생성자가 변경하며 60초 영상의 실제 경기 진행과는 별도입니다. 득점 반응은 영상 시점에 맞춰집니다.</p>
    </details>
    {activity === 'memory' && <MemoryPanel {...ticket}
        participants={lounge.players.map(player => ({ participantId: player.participantId, nickname: player.nickname }))}
        capture={canAct ? async () => capture.current?.() ?? null : undefined} onClose={() => setActivity(null)}/>}
    {activity === 'photographer' && <PhotographerPanel key={room.id} ticket={ticket} capture={photographerCapture} canStart={canAct}
      atPhotoSpot={lounge.status === 'online' && distance(MEMORY_SPOT) <= PHOTO_GROUP_RADIUS}
      companionCount={others.filter(person => Math.hypot(person.x - MEMORY_SPOT.x, person.z - MEMORY_SPOT.z) <= PHOTO_GROUP_RADIUS).length}
      onCountdown={onPhotoCountdown} onClose={() => setActivity(null)}/>}
    {activity && isPlazaStallId(activity) && <StallOrderDialog key={activity} stall={activity} lounge={lounge} near={near} onClose={() => setActivity(null)}/>}
    <dialog ref={dialog} className="matchday-dialog" aria-label={activity ? LABELS[activity] : '팬 광장'} onCancel={event => { event.preventDefault(); setActivity(null) }}>
        <header><h2>{activity && LABELS[activity]}</h2><button type="button" aria-label="팬 광장 닫기" onClick={() => setActivity(null)}>×</button></header>
        {!near && <p>이 장소 근처로 이동하면 이용할 수 있어요.</p>}
        {activity === 'guide' && <>
          <p>어디로 가세요? 여기서 길을 알려 드릴게요.</p>
          <div className="matchday-item-list">
            <button type="button" disabled={!canAct} onClick={() => askDirections('stadium')}>경기장으로 가고 싶어요</button>
            <button type="button" disabled={!canAct} onClick={() => askDirections('plaza')}>광장을 둘러보고 싶어요</button>
          </div>
          <button className="matchday-secondary" type="button" disabled={!canAct} onClick={() => setActivity('ritual')}>함께 입장 응원</button>
        </>}
        {activity === 'ritual' && <><p>{RITUAL_INVITES[lounge.stadium.id] ?? '오늘의 응원을 함께 시작해요.'} 각자 참여 버튼을 누르면 동행에게도 응원이 보입니다.</p>
          <button className="primary-button" type="button" disabled={!canAct} onClick={lounge.ritual}>함께 입장 응원하기</button><p>게이트를 지나 입구 왼쪽 관중석에서 함께 앉을 수 있어요. 동행의 위치는 관람방 이름 목록에서 찾을 수 있습니다.</p></>}
        {activity === 'club' && <>
          {clubView === 'scarf' || clubView === 'finale' ? <>
            {clubView === 'finale' && <p>{CLUB_HISTORY_CLOSING}</p>}
            <p id="gallery-scarf-story">이 스카프는 제가 처음 경기장에 온 날부터 갖고 다녔어요. 옆자리 팬이 한쪽 끝을 잡아줘서 같이 들었는데, 처음 본 사람하고도 한 팀이 된 기분이었거든요.</p>
            <p>오늘은 저랑 같이 들어 보실래요?</p>
            <button className="primary-button" type="button" autoFocus aria-describedby="gallery-scarf-story" disabled={!canAct}
              onClick={() => { lounge.raiseScarf(); setActivity(null) }}>함께 스카프 들기</button>
          </> : clubView === 'story' && chapter ? <>
            <p className="club-history-step" data-chapter={chapter.kind}>구단 이야기 {storyStep + 1}/{chapters.length} · {chapter.title}</p>
            <p id="club-history-text" className={chapter.solemn ? 'club-history-solemn' : undefined}>{chapter.text}</p>
            {chapter.look && <div className="matchday-item-list">
              <button type="button" disabled={!canAct} onClick={() => lookAround(chapter.look!)}>보러 가기<small>{chapter.look.label} · 표식을 남겨 둘게요</small></button>
            </div>}
            <button className="primary-button" type="button" autoFocus aria-describedby="club-history-text" disabled={!canAct} onClick={nextChapter}>
              {storyStep + 1 < chapters.length ? '다음 이야기' : '그래서 스카프를 들어요'}</button>
          </> : <>
            <p>어서 와요. 오늘도 제 응원 스카프를 챙겨 왔어요.{chapters.length > 0 && ` ${CLUB_HISTORY_OPENERS[room.phase ?? 'pre']}`}</p>
            <div className="matchday-item-list">
              {chapters.length > 0 && <button type="button" disabled={!canAct} onClick={() => setClubView('story')}>
                {storyStep > 0 ? '이야기 이어서 듣기' : '우리 구단 이야기 들려주세요'}
                <small>{storyStep > 0 ? `${storyStep + 1}/${chapters.length} · ${chapter?.title}` : `창단부터 이 구장까지 ${chapters.length}가지 이야기`}</small>
              </button>}
              <button type="button" disabled={!canAct} onClick={() => setClubView('scarf')}>왜 스카프를 들어요?</button>
            </div>
            <button className="matchday-secondary" type="button" disabled={!canAct} onClick={() => setActivity('workshop')}>팬 제작소 이용하기</button>
          </>}
        </>}
        {(activity === 'shop' || activity === 'workshop') && <>
          <p>{activity === 'workshop' ? '정해진 패턴에서 우리 모임의 응원 소품을 골라보세요.' : storeGreeting(self?.equipment)} 착용 모습은 같은 방의 팬에게도 보입니다.</p>
          {/* Club props in the team's colours, then the cheering tools every stadium offers. */}
          {([['팀 소품', false], ['응원도구', true]] as const).map(([title, tools]) => {
            const items = equipmentForStadium(lounge.stadium.id).filter(item => isCheerTool(item) === tools)
            return items.length > 0 && <div key={title} role="group" aria-label={title} className="matchday-item-group">
              <h3>{title}</h3>
              <div className={'matchday-item-list' + (tools ? ' two-up' : '')}>{items.map(item => <button type="button" key={item} aria-pressed={self?.equipment === item} disabled={!canAct} onClick={() => lounge.equip(item)}>{EQUIPMENT_LABELS[item]}<small>무료 가상 소품 · {self?.equipment === item ? '착용 중' : '착용하기'}</small></button>)}</div>
            </div>
          })}
          <button className="matchday-secondary" type="button" disabled={!canAct || !self?.equipment} onClick={() => lounge.equip(null)}>소품 벗기</button>
          {activity === 'shop' && <details className="matchday-mock"><summary>쿠팡 × 실물 굿즈 연결 제안</summary><p>팀 머플러 · 응원 깃발 · 경기일 머그. 실제 상품·가격·재고와 연결되지 않은 예시입니다.</p><button className="matchday-secondary" type="button" onClick={() => setMerch(true)}>예시 머플러 살펴보기</button>{merch && <p role="status">상품 연결 시연입니다. 실제 구매·결제는 진행되지 않습니다. 가상 소품은 구매 없이 이용할 수 있어요.</p>}</details>}
        </>}
        {activity === 'food' && <><p>경기 전에 간식을 준비하고 가까운 동행에게 건네보세요.</p><div className="matchday-item-list">
          <button type="button" disabled={!canAct} onClick={() => lounge.snackTake('popcorn')}>가상 팝콘 받기<small>무료 가상 간식</small></button><button type="button" disabled={!canAct} onClick={() => lounge.snackTake('drink')}>가상 음료 받기<small>무료 가상 간식</small></button></div>
          <div className="matchday-mock"><strong>쿠팡이츠 × 경기 준비 제안</strong>경기 전 음식을 함께 고르고 각자의 주소로 주문하는 흐름입니다. 지역·영업시간·도착 시간은 실제 서비스 연동 후 확인합니다.<p><button type="button" className="matchday-secondary" onClick={() => setOrder(true)}>모의 음식 주문 살펴보기</button></p>{order && <p role="status">치킨과 음료 · 주문 체험 완료. 실제 주문·결제·배달은 발생하지 않았습니다.</p>}</div>
        </>}
        {activity === 'food' && <><p>내 간식: {self?.snack ? SNACK_LABELS[self.snack] : '아직 없어요'}</p><div className="matchday-item-list">{giftTargets.map(player => <button type="button" key={player.participantId} disabled={!canAct || !self?.snack || Boolean(player.snack)} onClick={() => lounge.snackGive(player.participantId)}>{player.nickname}에게 간식 건네기{player.snack && <small>이미 간식을 들고 있어요</small>}</button>)}</div>{!giftTargets.length && <p>4m 안의 동행에게 간식을 건넬 수 있어요.</p>}</>}
        {lounge.error && <p role="status">{lounge.error}</p>}
    </dialog>
  </section>
}
