import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { cameraRelativeMovement } from './controls.js'
import { createGame, RULES, stepGame } from './engine.js'

function cameraForward(yaw, pitch = 0.35) {
  const camera = new THREE.PerspectiveCamera()
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld(true)
  return camera.getWorldDirection(new THREE.Vector3())
}

describe('camera-relative survival controls', () => {
  it.each([0, Math.PI / 2, Math.PI, -Math.PI / 2])('keeps left, right, forward and reverse aligned at camera yaw %s', yaw => {
    const forward = cameraForward(yaw)
    const right = cameraRelativeMovement(1, 0, forward, yaw)
    const left = cameraRelativeMovement(-1, 0, forward, yaw)
    const ahead = cameraRelativeMovement(0, -1, forward, yaw)
    const back = cameraRelativeMovement(0, 1, forward, yaw)
    expect(right.moveX).toBeCloseTo(Math.cos(yaw))
    expect(right.moveY).toBeCloseTo(-Math.sin(yaw))
    expect(left.moveX).toBeCloseTo(-right.moveX)
    expect(left.moveY).toBeCloseTo(-right.moveY)
    expect(ahead.moveX).toBeCloseTo(-Math.sin(yaw))
    expect(ahead.moveY).toBeCloseTo(-Math.cos(yaw))
    expect(back.moveX).toBeCloseTo(-ahead.moveX)
    expect(back.moveY).toBeCloseTo(-ahead.moveY)
  })

  it('uses the rendered camera direction when it lags behind the requested yaw', () => {
    const movement = cameraRelativeMovement(1, 0, cameraForward(Math.PI / 2), 0)
    expect(movement.moveX).toBeCloseTo(0)
    expect(movement.moveY).toBeCloseTo(-1)
  })

  it('preserves analog magnitude and normalizes combined diagonal inputs', () => {
    const forward = cameraForward(0)
    expect(cameraRelativeMovement(0.4, 0, forward)).toEqual({ moveX: 0.4, moveY: 0 })
    const combined = cameraRelativeMovement(1, -1, forward)
    expect(combined.moveX).toBeCloseTo(Math.SQRT1_2)
    expect(combined.moveY).toBeCloseTo(-Math.SQRT1_2)
    const simultaneous = cameraRelativeMovement(0.5 + 0.5, -0.5 - 0.5, forward)
    expect(simultaneous).toEqual(combined)
  })

  it('keeps movement direction when sprinting, jumping and aiming while shooting', () => {
    const forward = cameraForward(Math.PI / 2)
    const movement = cameraRelativeMovement(0.5, -1, forward, 0)
    const state = stepGame(createGame({ seed: 7 }), RULES.tick, {
      ...movement,
      sprint: true,
      jump: true,
      aimX: -1,
      aimY: 0,
      shoot: true,
      shotHitId: null,
    })
    expect(state.player.x).toBeLessThan(100)
    expect(state.player.y).toBeLessThan(100)
    expect(state.player.height).toBeGreaterThan(0)
    expect(state.player.shots).toBeGreaterThan(0)
  })

  it('falls back to the requested yaw when the camera direction is vertical', () => {
    const movement = cameraRelativeMovement(1, 0, { x: 0, y: 1, z: 0 }, Math.PI / 2)
    expect(movement.moveX).toBeCloseTo(0)
    expect(movement.moveY).toBeCloseTo(-1)
  })
})