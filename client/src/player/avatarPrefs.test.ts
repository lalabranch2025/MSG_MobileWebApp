import { describe, expect, it } from 'vitest'
import { readAvatarPrefs } from './avatarPrefs'

describe('saved bear look', () => {
  it('reads a saved team and per-stadium props', () => {
    expect(readAvatarPrefs(JSON.stringify({ team: 'tottenham', equipment: { anfield: 'scarf', 'old-trafford': null } })))
      .toEqual({ team: 'tottenham', equipment: { anfield: 'scarf', 'old-trafford': null } })
    expect(readAvatarPrefs(JSON.stringify({ team: null, equipment: {} }))).toEqual({ team: null, equipment: {} })
    expect(readAvatarPrefs(JSON.stringify({ fur: 'cocoa', hat: 'bucket', equipment: {} }))).toEqual({ fur: 'cocoa', hat: 'bucket', equipment: {} })
  })

  it('starts empty without a save, and drops malformed or unknown values', () => {
    expect(readAvatarPrefs(null)).toEqual({ equipment: {} })
    expect(readAvatarPrefs('not json')).toEqual({ equipment: {} })
    expect(readAvatarPrefs('[1,2]')).toEqual({ equipment: {} })
    expect(readAvatarPrefs(JSON.stringify({ team: '<b>', fur: 'pink', hat: 'crown', equipment: { anfield: 'trophy', '../x': 'scarf', tottenham: 'scarf' } })))
      .toEqual({ equipment: { tottenham: 'scarf' } })
  })
})
