import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createSurvivor } from './character.js'

describe('procedural survivor', () => {
  it('creates independent detailed models with configurable scale and color', () => {
    const first = createSurvivor(THREE, { scale: 2, color: 0xff0000 })
    const second = createSurvivor(THREE)
    const meshes = []
    first.group.traverse(node => { if (node.isMesh) meshes.push(node) })
    expect(meshes.length).toBeGreaterThan(25)
    expect(first.group.scale.x).toBe(2)
    expect(meshes.some(mesh => mesh.material.color.getHex() === 0xff0000)).toBe(true)
    first.update('walk', 0.3)
    expect(first.group.getObjectByName('leftLeg').quaternion.x).not.toBe(0)
    expect(second.group.getObjectByName('leftLeg').quaternion.x).toBe(0)
    first.dispose()
    second.dispose()
  })

  it('cross-fades states and animates every requested action', () => {
    const survivor = createSurvivor(THREE, { fadeDuration: 0.2 })
    const leg = survivor.group.getObjectByName('leftLeg')
    survivor.update('walk', 0)
    expect(leg.quaternion.x).toBeCloseTo(0)
    survivor.update('walk', 0.1)
    expect(Math.abs(leg.quaternion.x)).toBeGreaterThan(0.01)
    for (const state of ['idle', 'walk', 'run', 'sprint', 'jump', 'land', 'crouch', 'shoot', 'reload', 'aim', 'damage', 'death']) {
      expect(() => survivor.update(state, 0.25)).not.toThrow()
    }
    survivor.dispose()
  })

  it('clamps one-shots, replays after a state change, and lowers crouch and death', () => {
    const survivor = createSurvivor(THREE, { fadeDuration: 0 })
    const hips = survivor.group.getObjectByName('hips')
    survivor.update('crouch', 0.1)
    expect(hips.position.y).toBeCloseTo(0.7)
    survivor.update('death', 2)
    expect(hips.position.y).toBeCloseTo(0.25)
    const final = hips.quaternion.clone()
    survivor.update('death', 1)
    expect(hips.quaternion.angleTo(final)).toBeCloseTo(0)
    survivor.update('idle', 0.1)
    survivor.update('death', 0.2)
    expect(hips.position.y).toBeGreaterThan(0.25)
    survivor.dispose()
  })

  it('uses passing poses and vertical movement during locomotion', () => {
    for (const [state, duration] of [['walk', 1], ['run', 0.65], ['sprint', 0.48]]) {
      const survivor = createSurvivor(THREE, { fadeDuration: 0 })
      const hips = survivor.group.getObjectByName('hips')
      const leftLeg = survivor.group.getObjectByName('leftLeg')
      survivor.update(state, 0)
      const strideHeight = hips.position.y
      const stride = leftLeg.quaternion.clone()
      survivor.update(state, duration / 4)
      expect(Math.abs(leftLeg.rotation.x)).toBeLessThan(0.1)
      expect(hips.position.y).toBeGreaterThan(strideHeight)
      survivor.update(state, duration * 3 / 4 - 0.00001)
      expect(leftLeg.quaternion.angleTo(stride)).toBeLessThan(0.001)
      survivor.dispose()
    }
  })

  it('shows a brief muzzle flash only at the start of each shot', () => {
    const survivor = createSurvivor(THREE, { fadeDuration: 0 })
    const muzzle = survivor.group.getObjectByName('playerMuzzle')
    survivor.update('shoot', 0)
    expect(muzzle.visible).toBe(true)
    survivor.update('shoot', 0.1)
    expect(muzzle.visible).toBe(false)
    survivor.update('shoot', 1)
    expect(muzzle.visible).toBe(false)
    survivor.update('aim', 0)
    survivor.update('shoot', 0)
    expect(muzzle.visible).toBe(true)
    survivor.update('idle', 0)
    expect(muzzle.visible).toBe(false)
    survivor.dispose()
  })

  it('loops falling without a pose discontinuity', () => {
    const survivor = createSurvivor(THREE, { fadeDuration: 0 })
    const arm = survivor.group.getObjectByName('leftArm')
    survivor.update('fall', 0)
    const start = arm.quaternion.clone()
    survivor.update('fall', 0.5 - 0.00001)
    expect(arm.quaternion.angleTo(start)).toBeLessThan(0.001)
    survivor.dispose()
  })

  it('validates input and disposes owned resources exactly once', () => {
    expect(() => createSurvivor()).toThrow()
    expect(() => createSurvivor(THREE, { scale: 0 })).toThrow()
    expect(() => createSurvivor(THREE, { fadeDuration: -1 })).toThrow()
    const survivor = createSurvivor(THREE)
    expect(() => survivor.update('unknown', 0)).toThrow()
    expect(() => survivor.update('walk', -1)).toThrow()
    expect(() => survivor.update('walk', NaN)).toThrow()
    const resources = new Set()
    survivor.group.traverse(node => { if (node.isMesh) { resources.add(node.geometry); resources.add(node.material) } })
    const spies = [...resources].map(resource => vi.spyOn(resource, 'dispose'))
    survivor.dispose()
    survivor.dispose()
    spies.forEach(spy => expect(spy).toHaveBeenCalledTimes(1))
    expect(() => survivor.update()).toThrow()
  })
})