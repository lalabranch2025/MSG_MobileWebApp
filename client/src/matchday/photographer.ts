import type { MemoryParticipant } from './memories'

export interface WaterfrontPhoto {
  photo: Blob
  participants: MemoryParticipant[]
}

export type PhotographerCapture = (group: boolean) => Promise<WaterfrontPhoto | null>
