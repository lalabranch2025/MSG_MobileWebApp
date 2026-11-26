import { EQUIPMENT, type Equipment } from '../../../shared/matchday'
import { isFur, isHat, type Fur, type Hat } from '../../../shared/avatarLook'

/**
 * The look a guest picked in the locker, kept in this browser so the next visit starts
 * dressed the same way. There are no accounts, so another device starts fresh. Only
 * explicit choices are saved (locker, team buttons, supporter store), never a default.
 */
export interface AvatarPrefs {
  /** Supported club; null = no team; undefined = never chosen (the home side is worn). */
  team?: string | null
  /** Prop per stadium, because each stadium offers its own. */
  equipment: Partial<Record<string, Equipment | null>>
  /** Fur colour; undefined = never chosen (the honey bear). */
  fur?: Fur
  /** Hat style; undefined = never chosen (no hat). */
  hat?: Hat
}

export const AVATAR_PREFS_KEY = 'sportverse.avatar.v1'

function storage(): Storage | null {
  try { return window.localStorage } catch { return null }
}

const isEquipment = (value: unknown): value is Equipment =>
  typeof value === 'string' && (EQUIPMENT as readonly string[]).includes(value)

/** Saved choices, dropping anything malformed or from an older format. */
export function readAvatarPrefs(raw: string | null): AvatarPrefs {
  const prefs: AvatarPrefs = { equipment: {} }
  let value: unknown
  try { value = JSON.parse(raw ?? 'null') } catch { return prefs }
  if (!value || typeof value !== 'object') return prefs
  const saved = value as Record<string, unknown>
  if (saved.team === null || (typeof saved.team === 'string' && /^[a-z0-9-]{1,40}$/.test(saved.team))) prefs.team = saved.team
  if (isFur(saved.fur)) prefs.fur = saved.fur
  if (isHat(saved.hat)) prefs.hat = saved.hat
  if (saved.equipment && typeof saved.equipment === 'object') {
    for (const [stadiumId, item] of Object.entries(saved.equipment as Record<string, unknown>)) {
      if (/^[a-z0-9-]{1,40}$/.test(stadiumId) && (item === null || isEquipment(item))) prefs.equipment[stadiumId] = item
    }
  }
  return prefs
}

export function loadAvatarPrefs(): AvatarPrefs {
  try { return readAvatarPrefs(storage()?.getItem(AVATAR_PREFS_KEY) ?? null) } catch { return { equipment: {} } }
}

/** Merges a change into the saved choices; a full or blocked storage is ignored. */
export function saveAvatarPrefs(change: { team?: string | null; stadiumId?: string; equipment?: Equipment | null; fur?: Fur; hat?: Hat }) {
  const prefs = loadAvatarPrefs()
  if (change.team !== undefined) prefs.team = change.team
  if (change.fur !== undefined) prefs.fur = change.fur
  if (change.hat !== undefined) prefs.hat = change.hat
  if (change.stadiumId && change.equipment !== undefined) prefs.equipment[change.stadiumId] = change.equipment
  try { storage()?.setItem(AVATAR_PREFS_KEY, JSON.stringify(prefs)) } catch { /* private mode or full */ }
  return prefs
}
