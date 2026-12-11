import { describe, expect, it, vi } from 'vitest'

vi.mock('phaser', () => ({ default: { Scene: class {} } }))
import { JungleAdventureScene } from './scene.js'

describe('Jungle Adventure mechanics', () => {
  it('counts pickups and ignores collected objects', () => {
    const scene = new JungleAdventureScene()
    Object.assign(scene, { level: { number: 1, world: 0 }, coins: 0, diamonds: 0, xp: 0, score: 0, events: { emit: vi.fn() } })
    scene.emitState = vi.fn()
    const pickup = { active: true, getData: () => 'diamond', destroy() { this.active = false } }
    scene.collectPickup(pickup)
    scene.collectPickup(pickup)
    expect([scene.diamonds, scene.coins, scene.xp, scene.score]).toEqual([1, 0, 25, 100])
  })

  it('requires a boss to be defeated before completing a boss level', () => {
    const scene = new JungleAdventureScene()
    const emit = vi.fn()
    Object.assign(scene, { finished: false, level: { boss: true, number: 5 }, enemies: { getChildren: () => [{ active: true, getData: () => true }] }, physics: { pause: vi.fn() }, events: { emit } })
    scene.completeLevel()
    expect(emit).not.toHaveBeenCalled()
    scene.enemies.getChildren = () => []
    scene.completeLevel()
    expect(scene.finished).toBe(true)
    expect(emit).toHaveBeenCalledWith('complete', expect.objectContaining({ nextLevel: 6 }))
  })
})