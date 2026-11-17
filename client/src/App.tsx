import { useCallback, useRef, useState } from 'react'
import { MATCH } from '../../shared/match'
import { Brand, Icon } from './ClubGraphics'
import { GuestEntry, MatchCard, RoomCard } from './RoomPanels'
import { WatchStage } from './WatchStage'
import { useLounge } from './useLounge'
import { useMatchPlayback } from './useMatchPlayback'
import './styles.css'

export default function App() {
  const lounge = useLounge()
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const playback = useMatchPlayback(video, lounge.room, lounge.serverNow, lounge.status === 'online')
  const [ready, setReady] = useState(false)
  const onReady = useCallback(() => setReady(true), [])
  const guide = useRef<HTMLDialogElement>(null)
  const connectionLabel = { online: '서버 연결됨', offline: '연결 끊김', connecting: '연결 중' }[lounge.status]
  return <>
    <header className="masthead"><div className="masthead-inner">
      <Brand/>
      <nav className="main-nav" aria-label="주 메뉴"><a href="#lounge" aria-current="page">스포츠 라운지</a><button type="button" onClick={() => guide.current?.showModal()}><Icon name="guide" size={15}/> 이용 가이드</button></nav>
      <span className={'connection ' + lounge.status} role="status"><i/>{connectionLabel}</span>
    </div></header>
    <main id="lounge" className="page">
      <div className="page-title">
        <p className="venue"><Icon name="pin" size={15}/> NORTH END</p>
        <h1>야간 응원석</h1>
        <p className="page-description">친구와 같은 경기를 보고, 같은 순간에 응원하세요.</p>
      </div>
      <div className="layout">
        <article className="match-surface">
          <WatchStage lounge={lounge} playback={playback} video={video} setVideo={setVideo} ready={ready} onReady={onReady}/>
          <div className="world-caption">
            <div className="fixture-line"><span className="football-tile"><Icon name="ball" size={24}/></span><div><p className="competition">풋볼 클럽하우스</p><h2>{MATCH.homeKo} <span>vs</span> {MATCH.awayKo}</h2></div></div>
            <span className="event-type"><Icon name="watch" size={15}/> 공동관람</span>
          </div>
        </article>
        <aside className="sidebar">
          {lounge.room ? <RoomCard key={lounge.room.id} lounge={lounge}/> : <GuestEntry lounge={lounge} ready={ready}/>}
          <MatchCard seconds={playback.seconds} joined={Boolean(lounge.room)}/>
        </aside>
      </div>
      <div className="controls-strip">
        <span><Icon name="keyboard" size={19}/> 이동</span><div className="desktop-move"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 또는 방향키 · 왼쪽 드래그로 둘러보기</div><div className="mobile-move">방향 버튼으로 걷기 · 화면을 밀어 둘러보기</div>
        <button type="button" onClick={() => guide.current?.showModal()}>조작 방법 <Icon name="arrow" size={15}/></button>
      </div>
    </main>
    <dialog ref={guide} className="guide-dialog" aria-labelledby="guide-title">
      <div className="card-head"><h2 id="guide-title">이용 가이드</h2><button type="button" className="icon-button" aria-label="가이드 닫기" onClick={() => guide.current?.close()}><Icon name="close"/></button></div>
      <dl>
        <dt><Icon name="enter"/> 경기장 입장</dt><dd>라운지 입장은 터널에서 시작합니다. 바로 관람을 선택하면 전광판 앞 응원석에 도착합니다.</dd>
        <dt><Icon name="keyboard"/> 이동과 시점</dt><dd>모바일에서는 경기장 화면을 누른 채 손가락을 움직여 둘러보세요. 방향 버튼으로 걷고 점프 버튼으로 뜁니다. PC에서는 마우스 왼쪽 드래그로 둘러보고, WASD나 방향키로 걷고, 스페이스바로 뜁니다. 경기장 위쪽의 1인칭 버튼을 누르면 아바타의 눈높이에서 보고, 3인칭 버튼을 누르면 아바타 뒤로 돌아옵니다. 카메라 아이콘으로 경기장 전경을 볼 수 있고 3인칭과 전경에서는 마우스 휠로 확대·축소할 수 있습니다.</dd>
        <dt><Icon name="users"/> 착석</dt><dd>가까운 빈 의자를 누르면 그 자리에 앉습니다. 앉기 버튼이나 E 키로 가장 가까운 빈자리에 앉을 수도 있어요. 일어서기 버튼이나 E 키를 누르면 원래 서 있던 곳으로 돌아옵니다.</dd>
        <dt><Icon name="watch"/> 집중 보기</dt><dd>영상을 크게 보다가 응원석으로 돌아올 수 있습니다. 화면을 탭하면 조작부가 나타납니다. 전체 화면은 현재 보기를 기기 화면에 맞게 확대합니다.</dd>
        <dt><Icon name="users"/> 함께 보기</dt><dd>초대 링크로 친구를 초대하세요. 채팅을 보내면 방의 채팅창과 보낸 아바타의 머리 위에 표시됩니다. 긴 메시지는 채팅창에서 읽을 수 있어요.</dd>
        <dt><Icon name="mic"/> 근거리 음성</dt><dd>친구와 가까이 서서 각각 음성 버튼을 누르고 마이크 사용을 허용하세요. 옆자리에서 가장 잘 들리고 멀어지면 대화가 끊깁니다. 음성 버튼을 다시 누르면 대화에서 나갑니다. 음성 설정에서 내 마이크를 끄거나, 모든 참가자 또는 특정 친구의 목소리를 음소거할 수 있어요. 스피커 버튼은 경기 소리를 조절합니다.</dd>
      </dl>
    </dialog>
  </>
}
