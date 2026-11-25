import { createContext, useLayoutEffect, useRef, type RefObject } from 'react'
import type { ScreenLayerHandle } from './screenTransform'
import type { YouTubeStatus } from './useYouTubeScreen'

export interface YouTubeScreenState {
  status: YouTubeStatus
  videoId: string | null
  layer: RefObject<ScreenLayerHandle | null>
}

/** Read inside the 3D scene: React Three Fiber forwards this context through the Canvas. */
export const YouTubeScreenContext = createContext<YouTubeScreenState>({ status: 'off', videoId: null, layer: { current: null } })

/**
 * The single YouTube player. In the world view it sits below the transparent canvas and is
 * projected onto one jumbotron face; in focus view CSS flattens it to fill the stage. The
 * element is never re-parented, because moving an iframe in the DOM reloads it.
 */
export function YouTubeScreenLayer({ layer, setHost, watching }: {
  layer: RefObject<ScreenLayerHandle | null>
  setHost: (element: HTMLDivElement | null) => void
  watching: boolean
}) {
  const view = useRef<HTMLDivElement>(null)
  const camera = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    layer.current = { view: view.current!, camera: camera.current!, frame: frame.current! }
    return () => { layer.current = null }
  }, [layer])
  return <div ref={view} className="youtube-layer" aria-hidden={!watching}>
    <div ref={camera} className="youtube-camera">
      <div ref={frame} className="youtube-frame"><div ref={setHost} className="youtube-host"/></div>
    </div>
  </div>
}
