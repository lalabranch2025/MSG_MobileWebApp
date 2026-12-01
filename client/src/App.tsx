import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getMatch } from '../../shared/match'
import { getClub } from '../../shared/clubs'
import { Brand, Icon } from './ClubGraphics'
import { GuestEntry, MatchCard, RoomCard } from './RoomPanels'
import { WatchStage } from './WatchStage'
import { TouchSettings, useTouchPreferences } from './TouchSettings'
import { useLounge } from './useLounge'
import { useMatchPlayback } from './useMatchPlayback'
import { useYouTubeScreen } from './youtube/useYouTubeScreen'
import { resolveYouTubeId } from './youtube/youtubeSource'
import { isMatchdayStadium } from '../../shared/matchday'
import './styles.css'
import { MatchdayHub, type Activity, type Destination } from './matchday/MatchdayHub'
import type { PhotographerCapture } from './matchday/photographer'
import type { AtmosphereQuality } from '../../shared/stadiumAtmosphere'

export default function App() {
  const lounge = useLounge()
  const stadium = lounge.stadium
  const match = getMatch(lounge.matchId)
  const club = getClub(stadium.clubId)
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const playback = useMatchPlayback(video, lounge.room, lounge.serverNow, lounge.status === 'online')
  // Only the four club grounds hang the jumbotron that carries the YouTube player; the North End
  // lounge and the indoor venues keep their own MP4 screens.
  const youtubeId = useMemo(() => !isMatchdayStadium(stadium.id) ? null
    : resolveYouTubeId(match.youtubeId, window.location.search, navigator.webdriver), [stadium.id, match.youtubeId])
  const youtube = useYouTubeScreen(youtubeId, lounge.room, lounge.serverNow, lounge.status === 'online')
  // Keep the MP4 silent under a live clip; give it back its own mute state if YouTube drops out.
  useEffect(() => {
    if (video) video.muted = youtube.status === 'live' || playback.muted
  }, [video, youtube.status, playback.muted])
  const [readyStadium, setReadyStadium] = useState<string | null>(null)
  const ready = readyStadium === stadium.id && !lounge.inviteLoading
  const onReady = useCallback(() => setReadyStadium(stadium.id), [stadium.id])
  const guide = useRef<HTMLDialogElement>(null)
  const settings = useRef<HTMLDetailsElement>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [focus, setFocus] = useState(false)
  const [activity, setActivity] = useState<Activity | null>(null)
  const [destination, setDestination] = useState<Destination>()
  const [quality, setQuality] = useState<AtmosphereQuality>('auto')
  const [quiet, setQuiet] = useState(false)
  const [crowdVolume, setCrowdVolume] = useState(0)
  const capture = useRef<(() => Promise<Blob | null>) | null>(null)
  const photographerCapture = useRef<PhotographerCapture | null>(null)
  const [photographerPosing, setPhotographerPosing] = useState(false)
  useEffect(() => { setActivity(null); setDestination(undefined); setQuiet(lounge.room?.mood === 'quiet') }, [lounge.room?.id])
  const [locate, setLocate] = useState<{ playerId: string } | null>(null)
  const friend = locate && lounge.players.find(player => player.id === locate.playerId)
  const touch = useTouchPreferences()
  useEffect(() => {
    if (!locate) return
    if (!friend || focus) { setLocate(null); return }
    const timeout = window.setTimeout(() => setLocate(null), 8000)
    return () => window.clearTimeout(timeout)
  }, [locate, friend?.id, focus])
  function openGuide(showSettings: boolean) {
    if (settings.current) settings.current.open = showSettings
    guide.current?.showModal()
    if (guide.current) guide.current.scrollTop = 0
    setGuideOpen(true)
  }
  const connectionLabel = { online: '서버 연결됨', offline: '연결 끊김', connecting: '연결 중' }[lounge.status]
  const controlsStrip = <div className="controls-strip">
    <span><Icon name="keyboard" size={19}/> 이동</span><div className="desktop-move"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> · <kbd>Shift</kbd> 달리기 · 드래그로 둘러보기</div><div className="mobile-move">{touch.preferences.layout === 'stick' ? '스틱' : '방향 버튼'} 이동 · 달리기 버튼 · 화면을 밀어 둘러보기</div>
    <button type="button" onClick={() => openGuide(true)}>조작 설정 <Icon name="arrow" size={15}/></button>
  </div>
  return <>
    <header className="masthead"><div className="masthead-inner">
      <Brand/>
      <nav className="main-nav" aria-label="주 메뉴"><a href="#lounge" aria-current="page">스포츠 라운지</a><button type="button" onClick={() => openGuide(false)}><Icon name="guide" size={15}/> 이용 가이드</button></nav>
      <span className={'connection ' + lounge.status} role="status"><i/>{connectionLabel}</span>
    </div></header>
    <main id="lounge" className="page">
      <div className="page-title">
        <p className="venue"><Icon name="pin" size={15}/> {stadium.tagline ?? club.nameKo + ' 홈 구장'}</p>
        <h1>{stadium.name}</h1>
        <p className="page-description">친구와 같은 경기를 보고, 같은 순간에 응원하세요.</p>
      </div>
      <div className="layout">
        <div className="stage-column">
          <article className="match-surface">
            <WatchStage lounge={lounge} playback={playback} video={video} setVideo={setVideo} ready={ready} onReady={onReady} youtube={youtube}
              stadium={stadium} match={match}
              activityOpen={Boolean(activity)} onInteract={setActivity} destination={destination} atmosphereQuality={quality} quiet={quiet} crowdVolume={crowdVolume} capture={capture}
              photographerCapture={photographerCapture} photographerPosing={photographerPosing}
              touch={touch.preferences} guideOpen={guideOpen} focus={focus} setFocus={setFocus}
              locateRequest={locate} locatedFriend={friend ?? undefined}/>
            <div className="world-caption">
              <div className="fixture-line"><span className="football-tile"><Icon name="ball" size={24}/></span><div><p className="competition">풋볼 클럽하우스 · 데모 경기</p><h2>{match.homeKo} <span>vs</span> {match.awayKo}</h2></div></div>
              <span className="event-type"><Icon name="watch" size={15}/> 공동관람</span>
            </div>
          </article>
          {lounge.room && controlsStrip}
          <MatchdayHub lounge={lounge} match={match} activity={activity} setActivity={setActivity} destination={destination} setDestination={setDestination}
            quality={quality} setQuality={setQuality} quiet={quiet} setQuiet={setQuiet} crowdVolume={crowdVolume} setCrowdVolume={setCrowdVolume} capture={capture}
            photographerCapture={photographerCapture} onPhotoCountdown={setPhotographerPosing}/>
        </div>
        <aside className="sidebar">
          {lounge.room ? <RoomCard key={lounge.room.id} lounge={lounge} onLocate={focus ? undefined : playerId => setLocate({ playerId })}/> : <GuestEntry lounge={lounge} ready={ready}/>}
          <MatchCard match={match} seconds={playback.seconds} joined={Boolean(lounge.room)}/>
        </aside>
      </div>
      {!lounge.room && controlsStrip}
    </main>
    <dialog ref={guide} className="guide-dialog" aria-labelledby="guide-title" onClose={() => setGuideOpen(false)}>
      <div className="card-head"><h2 id="guide-title">이용 가이드</h2><button type="button" className="icon-button" aria-label="가이드 닫기" onClick={() => guide.current?.close()}><Icon name="close"/></button></div>
      <details ref={settings} className="touch-options"><summary>터치 조작 설정</summary><TouchSettings {...touch}/></details>
      <dl>
        <dt><Icon name="enter"/> 경기장 입장</dt><dd>홈 구장을 고르고 닉네임으로 입장하세요. 라운지 입장은 구장 통로에서 시작하고, 바로 관람은 입구 왼쪽 관중석 앞에 도착합니다. 피치와 관중석을 자유롭게 돌아다니며 중앙에 매달린 대형 스크린을 네 방향에서 볼 수 있습니다. 스크린 아래에도 보조 화면이 있습니다. 초대 링크를 열면 친구와 같은 구장에 합류합니다.</dd>
        <dt><Icon name="shirt"/> 내 곰 꾸미기</dt><dd>입장 화면의 내 곰 카드에서 꾸미기를 누르면 곰을 돌려 보며 응원 팀 유니폼, 털색, 모자, 팀 소품을 고를 수 있어요. 고른 모습으로 입장하고, 이 브라우저에 저장돼 다음에도 그대로 입장합니다. 관람방 안에서는 응원 팀 아래 꾸미기 버튼으로 같은 창을 엽니다.</dd>
        <dt><Icon name="keyboard"/> 이동과 시점</dt><dd>모바일에서는 스틱을 조금 밀면 천천히 걷고, 달리기 버튼을 켜면 빠르게 이동합니다. PC에서는 WASD나 방향키로 걷고 Shift를 누른 채 이동하면 달립니다. 화면을 밀거나 마우스 왼쪽 드래그로 둘러봅니다. 점프는 모바일의 점프 버튼이나 PC의 스페이스바를 사용하세요. 경기장 위쪽에서 1·3인칭과 전경을 선택할 수 있습니다. 3인칭과 전경에서는 마우스 휠로 확대·축소합니다.</dd>
        <dt><Icon name="users"/> 관중석과 착석</dt><dd>관중석의 밝은 계단으로 올라가 각 열의 통로로 이동하세요. 가까운 빈 의자를 직접 누르거나, 앉기 버튼과 E 키로 표시된 자리에 앉을 수 있습니다. 다른 사람이 앉은 좌석은 사용할 수 없습니다. 전광판 바라보기를 누르면 경기 쪽으로 시선을 돌리고, 일어서면 앉기 전 통로 위치로 돌아옵니다.</dd>
        <dt><Icon name="watch"/> 집중 보기</dt><dd>영상을 크게 보다가 응원석으로 돌아올 수 있습니다. 화면을 탭하면 조작부가 나타납니다. 전체 화면은 현재 보기를 기기 화면에 맞게 확대합니다.</dd>
        <dt><Icon name="users"/> 함께 보기</dt><dd>입구 왼쪽 클럽 문양은 함께 서서 사진을 남기는 포토존이고, 오른쪽 둥근 바닥 표식은 친구 만남 장소입니다. 기기의 화면 캡처로 사진을 남길 수 있습니다. 피치 중앙의 공은 걸어서 밀거나 달려서 더 멀리 찰 수 있습니다. 골인하면 2초, 라인 밖에서는 3초, 아무도 건드리지 않으면 5분 후 중앙으로 돌아옵니다. 골대 그물은 통과할 수 없으니 옆으로 돌아가세요. 초대 링크로 친구를 초대하고, 3D 보기의 관람방 목록에서 친구 이름을 누르면 방향이 잠시 표시됩니다. 채팅은 채팅창과 보낸 아바타의 머리 위에 표시됩니다.</dd>
        <dt><Icon name="mic"/> 근거리 음성</dt><dd>친구와 가까이 서서 각각 음성 버튼을 누르고 마이크 사용을 허용하세요. 옆자리에서 가장 잘 들리고 멀어지면 대화가 끊깁니다. 음성 버튼을 다시 누르면 대화에서 나갑니다. 음성 설정에서 내 마이크를 끄거나, 모든 참가자 또는 특정 친구의 목소리를 음소거할 수 있어요. 스피커 버튼은 경기 소리를 조절합니다.</dd>
      </dl>
    </dialog>
  </>
}
