import { BufferAttribute, BufferGeometry, Color, ShaderLib } from 'three'
import { describe, expect, it } from 'vitest'
import { FUR_COLOURS } from '../../../shared/avatarLook'
import { TEAM_KITS } from '../../../shared/teamKits'
import { furView, LOOK_REGION, withFurColours, writeFurs } from './avatarFur'
import { avatarGeometry } from './avatarGeometry'

describe('batched fur colours', () => {
  it('swaps marked vertex colours for the instance fur in three.js standard shader', () => {
    const shader = withFurColours(ShaderLib.physical.vertexShader)
    expect(shader).toContain('attribute float lookRegion;')
    expect(shader).toContain('attribute vec3 furColor;')
    // The swap comes after the vertex colour is set, and only for instanced meshes.
    expect(shader.indexOf('vColor.rgb = lookRegion < 1.5 ? furColor : muzzleColor')).toBeGreaterThan(shader.indexOf('vColor *= color'))
    expect(() => withFurColours('void main() {}')).toThrow()
  })

  it('shares the part buffers and writes each avatar fur into all its instances', () => {
    const source = new BufferGeometry()
    source.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
    source.setAttribute(LOOK_REGION, new BufferAttribute(new Float32Array([0, 1, 2]), 1))
    const view = furView(source, 3 * 2)
    expect(view.getAttribute('position')).toBe(source.getAttribute('position'))
    const fur = view.getAttribute('furColor'), muzzle = view.getAttribute('muzzleColor')
    expect(fur.count).toBe(6)
    const honey = new Color(FUR_COLOURS.honey.fur)
    expect(fur.getX(5)).toBeCloseTo(honey.r, 6)

    writeFurs(view, ['honey', 'cocoa', 'grey'], 2)
    const cocoa = new Color(FUR_COLOURS.cocoa.fur), grey = new Color(FUR_COLOURS.grey.muzzle)
    // Avatar 1 owns instances 2 and 3 (two arms); avatar 2 owns 4 and 5.
    for (const instance of [2, 3]) expect(fur.getY(instance)).toBeCloseTo(cocoa.g, 6)
    expect(muzzle.getZ(5)).toBeCloseTo(grey.b, 6)
    expect(fur.getX(0)).toBeCloseTo(honey.r, 6)
  })

  it('marks fur and muzzle on the built-in bear too', () => {
    const parts = avatarGeometry(TEAM_KITS.liverpool.shirt)
    const regions = (part: BufferGeometry) => new Set(Array.from(part.getAttribute(LOOK_REGION).array as Float32Array))
    expect(regions(parts.body)).toEqual(new Set([0, 1, 2]))
    expect(regions(parts.arm)).toEqual(new Set([0, 1]))
    expect(regions(parts.thigh)).toEqual(new Set([1]))
    expect(regions(parts.calf)).toEqual(new Set([0]))
  })
})
