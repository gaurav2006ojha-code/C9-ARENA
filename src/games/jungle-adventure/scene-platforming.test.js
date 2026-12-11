import { describe, expect, it, vi } from 'vitest'

vi.mock('phaser', () => ({ default: { Scene: class {} } }))
import { JungleAdventureScene } from './scene.js'

function makeScene() {
  const scene = new JungleAdventureScene()
  const body = { blocked: { down: false }, touching: { down: false }, velocity: { y: 0 } }
  const player = { body, y: 400, setVelocityX: vi.fn(), setVelocityY: vi.fn(y => { body.velocity.y = y }), setFlipX: vi.fn(), setAlpha: vi.fn(), setTexture: vi.fn() }
  Object.assign(scene, { player, gender: 'boy', controls: {}, previous: {}, jumps: 0, lastGroundedAt: -Infinity, jumpBufferedUntil: -Infinity, facing: 1, attackUntil: 0, invulnerableUntil: 0, moving: { children: { iterate: vi.fn() } }, enemies: { children: { iterate: vi.fn() } } })
  return scene
}

describe('platforming jumps', () => {
  it('does not grant two airborne jumps after walking off a ledge', () => {
    const scene = makeScene()
    scene.player.body.blocked.down = true
    scene.update(0)
    scene.player.body.blocked.down = false
    scene.update(200)
    scene.controls.jump = true
    scene.update(220)
    scene.controls.jump = false
    scene.update(240)
    scene.controls.jump = true
    scene.update(260)
    expect(scene.player.setVelocityY).toHaveBeenCalledTimes(1)
  })

  it('does not reset jumps while still rising from a ground jump', () => {
    const scene = makeScene()
    scene.player.body.blocked.down = true
    scene.controls.jump = true
    scene.update(0)
    scene.controls.jump = false
    scene.update(16)
    scene.controls.jump = true
    scene.update(32)
    scene.controls.jump = false
    scene.player.body.blocked.down = false
    scene.update(48)
    scene.controls.jump = true
    scene.update(64)
    expect(scene.player.setVelocityY).toHaveBeenCalledTimes(2)
  })

  it('allows a ledge jump during the grace period and a double jump', () => {
    const scene = makeScene()
    scene.player.body.blocked.down = true
    scene.update(0)
    scene.player.body.blocked.down = false
    scene.controls.jump = true
    scene.update(80)
    scene.controls.jump = false
    scene.update(96)
    scene.controls.jump = true
    scene.update(112)
    expect(scene.player.setVelocityY).toHaveBeenCalledTimes(2)
  })

  it('buffers a jump until landing after both jumps are spent', () => {
    const scene = makeScene()
    scene.jumps = 2
    scene.controls.jump = true
    scene.update(100)
    expect(scene.player.setVelocityY).not.toHaveBeenCalled()
    scene.player.body.blocked.down = true
    scene.update(180)
    expect(scene.player.setVelocityY).toHaveBeenCalledTimes(1)
  })

  it('selects upright running and airborne poses', () => {
    const scene = makeScene()
    scene.player.body.blocked.down = true
    scene.controls.right = true
    scene.update(0)
    expect(scene.player.setTexture).toHaveBeenLastCalledWith('jungle-player-boy-run2')
    scene.player.body.blocked.down = false
    scene.update(16)
    expect(scene.player.setTexture).toHaveBeenLastCalledWith('jungle-player-boy-jump')
  })
})