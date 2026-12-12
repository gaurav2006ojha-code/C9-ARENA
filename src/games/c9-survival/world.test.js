import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createWorld } from './world.js'
import { SOLID_FOOTPRINTS, resolvePlayerMovement } from './collision.js'

function makeWorld(options = {}) {
  class Renderer {
    constructor() { this.domElement = {}; this.dispose = vi.fn(); this.setPixelRatio = vi.fn(); this.setSize = vi.fn() }
    render() {}
  }
  const container = { clientWidth: 800, clientHeight: 600, appendChild(element) { element.parentNode = this }, removeChild(element) { element.parentNode = null } }
  return createWorld({ THREE: { ...THREE, WebGLRenderer: Renderer }, container, ...options })
}

describe('survival map themes', () => {
  it('caps renderer resolution by quality and chooses a mobile-safe automatic default', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })))
    const world = makeWorld({ quality: 'low' })
    expect(world.renderer.setPixelRatio).toHaveBeenLastCalledWith(1)
    world.resize(320, 640)
    expect(world.setQuality('medium')).toBe('medium')
    expect(world.renderer.setPixelRatio).toHaveBeenLastCalledWith(1.5)
    expect(world.renderer.setSize).toHaveBeenLastCalledWith(320, 640)
    world.setQuality('high')
    expect(world.renderer.setPixelRatio).toHaveBeenLastCalledWith(2)
    world.setQuality('invalid')
    expect(world.renderer.setPixelRatio).toHaveBeenLastCalledWith(2)
    world.dispose()

    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })))
    const mobileWorld = makeWorld()
    expect(mobileWorld.renderer.setPixelRatio).toHaveBeenLastCalledWith(1.5)
    mobileWorld.dispose()
    vi.unstubAllGlobals()
  })

  it('keeps island terrain layers separated and stable across camera movement', () => {
    const world = makeWorld()
    const surfaces = world.scene.children.filter(node => node.isMesh && node.geometry.type === 'CylinderGeometry')
    const sand = surfaces.find(node => node.material.color.getHex() === 0xdac98a)
    const ground = surfaces.find(node => node.material.color.getHex() === 0x6aab59)
    const top = node => node.position.y + node.scale.y / 2
    expect(top(sand)).toBeLessThan(top(ground) - 0.05)
    expect(top(ground)).toBeCloseTo(0)
    const patches = world.scene.getObjectByName('regions').children
    const roads = world.scene.getObjectByName('roads').children
    expect(Math.min(...patches.map(top))).toBeGreaterThan(top(ground) + 0.02)
    expect(Math.min(...roads.map(top))).toBeGreaterThan(Math.max(...patches.map(top)) + 0.02)
    expect(new Set(roads.map(top)).size).toBe(roads.length)
    const positions = patches.map(node => node.position.toArray())
    world.render({ player: { x: 4, z: 8 }, camera: { yaw: 1, pitch: 0.5 } }, 0.1)
    expect(patches.map(node => node.position.toArray())).toEqual(positions)
    world.dispose()
  })

  it('clamps the camera at landmarks, then follows smoothly as the obstruction clears', () => {
    const world = makeWorld()
    const renderAt = (x, delta = 1 / 60) => world.render({ player: { x, z: -30 }, camera: { yaw: 0, pitch: 0.35, distance: 11 } }, delta)
    renderAt(-37, 0)
    const target = new THREE.Vector3(-37, 1.5, -30)
    expect(world.camera.position.distanceTo(target)).toBeLessThan(4)

    let previousCamera = world.camera.position.clone()
    let maxFrameMovement = 0
    for (let frame = 1; frame <= 52; frame++) {
      renderAt(-37 - frame * 0.25)
      maxFrameMovement = Math.max(maxFrameMovement, world.camera.position.distanceTo(previousCamera))
      previousCamera.copy(world.camera.position)
    }
    expect(maxFrameMovement).toBeLessThan(1)
    world.dispose()
  })

  it('creates deterministic, distinct scenery and disposes its resources', () => {
    const signatures = new Set()
    const colors = new Set()
    for (const theme of ['forest', 'desert', 'snow', 'city', 'volcanic']) {
      const world = makeWorld({ theme })
      const scenery = world.scene.getObjectByName(`scenery-${theme}`)
      expect(scenery.children).toHaveLength(16)
      const signature = scenery.children[0].children.map(node => node.geometry.type).join(',')
      signatures.add(signature)
      colors.add(world.scene.background.getHex())
      const resources = new Set()
      scenery.traverse(node => { if (node.isMesh) { resources.add(node.geometry); resources.add(node.material) } })
      const spies = [...resources].map(resource => vi.spyOn(resource, 'dispose'))
      const copy = makeWorld({ theme })
      expect(copy.scene.getObjectByName(`scenery-${theme}`).children.map(node => node.position.toArray()))
        .toEqual(scenery.children.map(node => node.position.toArray()))
      const wall = SOLID_FOOTPRINTS[0]
      const x = wall.x - 100, z = wall.y - 100
      world.render({ player: { x, z: z + 15 }, camera: { x, y: 1.15, z: z + 15, target: { x, y: 1.15, z: z - 10 } } }, 0)
      const shot = world.raycastShot(100)
      expect(shot.blocked).toBe(true)
      expect(shot.point.z).toBeCloseTo(z + wall.halfY)
      world.dispose()
      world.dispose()
      spies.forEach(spy => expect(spy).toHaveBeenCalledTimes(1))
      copy.dispose()
    }
    expect(signatures.size).toBe(5)
    expect(colors.size).toBe(5)
  })

  it('defaults unknown themes to forest', () => {
    for (const theme of [undefined, 'unknown', '__proto__']) {
      const world = makeWorld({ theme })
      expect(world.scene.getObjectByName('scenery-forest')).toBeTruthy()
      expect(world.scene.background.getHex()).toBe(0x9bd5e8)
      world.dispose()
    }
  })
})

describe('enemy types', () => {
  it('distinguishes all types, updates an existing bot and falls back safely', () => {
    const world = makeWorld()
    const types = ['runner', 'brute', 'ranger', 'assassin', 'soldier', 'mutant', 'boss']
    world.render({ bots: types.map((type, id) => ({ id, type, x: id * 3 })) }, 0)
    const bots = world.scene.children.filter(node => node.name === 'bot')
    const signature = bot => {
      const state = bot.userData.bot
      return JSON.stringify([state.body.material.color.getHex(), bot.scale.toArray(), state.gear.scale.toArray()])
    }
    expect(new Set(bots.map(signature)).size).toBe(types.length)
    const bot = bots[0], before = signature(bot)
    world.render({ bots: [{ id: 0, type: 'boss', health: 100, firing: true }] }, 0)
    expect(signature(bot)).not.toBe(before)
    expect(bot.userData.bot.muzzle.visible).toBe(true)
    world.render({ bots: [{ id: 0, type: '__proto__', health: 50 }] }, 0)
    expect(bot.userData.bot.muzzle.visible).toBe(false)
    expect(bot.userData.bot.hitTime).toBeGreaterThan(0)
    world.render({ bots: [{ id: 0, type: 'unknown' }] }, 1)
    const fallback = signature(bot)
    world.render({ bots: [{ id: 0 }] }, 1)
    expect(signature(bot)).toBe(fallback)
    world.dispose()
  })

  it('renders five distinct demon silhouettes, attack poses and bounded projectile visuals', () => {
    const world = makeWorld()
    const types = ['runner', 'brute', 'ranger', 'assassin', 'boss']
    world.render({ bots: types.map((type, id) => ({ id, type, x: id * 4, health: 100, maxHealth: 100 })) }, 0)
    const bots = world.scene.children.filter(node => node.name === 'bot')
    const forms = bots.map((bot, index) => bot.userData.bot.forms.get(types[index]))
    const signatures = forms.map(form => form.parts.map(part => `${part.geometry.type}:${part.geometry.uuid}`).join('|'))
    expect(new Set(signatures).size).toBe(types.length)
    expect(forms.every(form => form.root.visible)).toBe(true)
    expect(bots.every(bot => !bot.userData.bot.generic.visible)).toBe(true)

    world.render({ bots: [{ id: 0, type: 'runner', x: 1, health: 90, maxHealth: 100, mode: 'attack' }, { id: 3, type: 'assassin', x: 13, health: 100, maxHealth: 100, mode: 'dash', dashing: true }] }, 0.1)
    expect(bots[0].userData.bot.forms.get('runner').arms[0].rotation.x).not.toBe(0)
    expect(bots[3].userData.bot.forms.get('assassin').aura.visible).toBe(true)
    world.render({ bots: [{ id: 0, type: 'runner', x: 1, health: 0, maxHealth: 100, deathAge: 0.3, alive: true }] }, 0.1)
    expect(bots[0].visible).toBe(true)
    expect(bots[0].rotation.z).toBeLessThan(0)
    world.render({ bots: [{ id: 0, type: 'runner', x: 1, health: 0, maxHealth: 100, deathAge: 1, alive: false }] }, 0.1)
    expect(bots[0].visible).toBe(false)

    world.render({ projectiles: [{ id: 1, x: 12, y: 14, velocityX: 1, velocityY: 0, kind: 'poison' }, { id: 2, x: 18, y: 20, velocityX: 0, velocityY: -1, kind: 'dark' }] }, 0.1)
    expect(world.scene.children.filter(node => node.name === 'demonProjectile')).toHaveLength(2)
    world.render({})
    expect(world.scene.children.filter(node => node.name === 'demonProjectile')).toHaveLength(0)
    world.dispose()
  })
})

describe('survival vehicle', () => {
  it('animates four wheels, steering and lights, and disposes resources', () => {
    const world = makeWorld()
    const jeep = world.scene.getObjectByName('vehicle')
    const axles = jeep.children.filter(node => node.name === 'frontSteering' || node.name === 'rearAxle')
    const lenses = jeep.children.filter(node => node.material?.emissive && [0xece7c0, 0x9b2622].includes(node.material.color.getHex()))
    expect(jeep.visible).toBe(false)
    expect(axles).toHaveLength(4)
    expect(lenses).toHaveLength(4)
    world.render({ vehicle: { position: { x: 4, y: 1, z: 8 }, rotation: 0.3, speed: 5.5, steering: 2, lights: true } }, 0.1)
    expect(jeep.position.toArray()).toEqual([4, 1, 8])
    expect(jeep.rotation.y).toBe(0.3)
    for (const axle of axles) {
      expect(axle.rotation.y).toBe(axle.name === 'frontSteering' ? -0.6 : 0)
      expect(axle.children[0].rotation.x).toBeCloseTo(-1)
    }
    expect(lenses.every(node => node.material.emissive.getHex() !== 0)).toBe(true)
    world.render({ vehicle: { speed: -5.5 } }, 0.1)
    expect(axles.every(axle => Math.abs(axle.children[0].rotation.x) < 1e-10 && axle.rotation.y === 0)).toBe(true)
    expect(lenses.every(node => node.material.emissive.getHex() === 0)).toBe(true)
    world.render({ vehicle: { visible: false, speed: 10, lights: true } }, 1)
    expect(jeep.visible).toBe(false)
    expect(axles[0].children[0].rotation.x).toBeCloseTo(0)
    world.render({})
    expect(jeep.visible).toBe(false)
    const resources = new Set()
    jeep.traverse(node => { if (node.isMesh) { resources.add(node.geometry); resources.add(node.material) } })
    const spies = [...resources].map(resource => vi.spyOn(resource, 'dispose'))
    world.dispose()
    world.dispose()
    spies.forEach(spy => expect(spy).toHaveBeenCalledTimes(1))
  })

  it('follows visible vehicles, avoids obstacles, and honors camera overrides', () => {
    const world = makeWorld()
    const vehicle = { x: 3, z: 2, rotation: Math.PI / 2 }
    world.render({ player: { x: -5 }, vehicle, camera: { follow: 'vehicle', pitch: 0 } }, 0)
    expect(world.camera.position.x).toBeCloseTo(17)
    expect(world.camera.position.y).toBeCloseTo(1.5)
    expect(world.camera.position.z).toBeCloseTo(2)
    world.render({ vehicle, camera: { follow: 'vehicle', x: 9, y: 8, z: 7, target: { x: 0, y: 0, z: 0 } } }, 0)
    expect(world.camera.position.toArray()).toEqual([9, 8, 7])
    world.render({ player: { x: -5 }, vehicle: { ...vehicle, visible: false }, camera: { follow: 'vehicle', pitch: 0 } }, 0)
    expect(world.camera.position.x).toBeCloseTo(-5)
    expect(world.camera.position.z).toBeCloseTo(10)
    world.render({ vehicle: { x: -37, z: -32 }, camera: { follow: 'vehicle', pitch: 0 } }, 0)
    expect(world.camera.position.z).toBeLessThan(-27)
    world.dispose()
  })
})

describe('survival player weapon', () => {
  it('attaches to the hand, switches weapons and follows frame-local firing', () => {
    const world = makeWorld()
    const player = world.scene.getObjectByName('survivor')
    const weapon = player.getObjectByName('playerWeapon')
    const barrel = player.getObjectByName('weaponBarrel')
    const muzzle = player.getObjectByName('playerMuzzle')
    expect(weapon.parent.name).toBe('rightForearm')
    world.render({ player: {} }, 0)
    expect(player.visible).toBe(true)
    expect(barrel.scale.y).toBe(0.4)
    expect(muzzle.visible).toBe(false)
    for (const [type, length] of [['rifle', 0.8], ['shotgun', 0.7], ['sniper', 1], ['smg', 0.6], ['pistol', 0.4], ['__proto__', 0.4]]) {
      world.render({ player: { weapon: type, firing: true, animation: 'aim' } }, 0.1)
      expect(barrel.scale.y).toBe(length)
      expect(muzzle.position.y).toBeCloseTo(-0.12 - length)
      expect(muzzle.visible).toBe(true)
    }
    world.render({ player: { weapon: null, firing: true } }, 0)
    expect(weapon.visible).toBe(false)
    expect(muzzle.visible).toBe(false)
    world.render({ player: {} }, 0)
    expect(weapon.visible).toBe(true)
    expect(barrel.scale.y).toBe(0.4)
    expect(muzzle.visible).toBe(false)
    world.render({ player: { firing: false, visible: false } }, 0)
    expect(player.visible).toBe(false)
    expect(muzzle.visible).toBe(false)
    world.render({})
    expect(player.visible).toBe(false)
    world.render({ player: {} })
    expect(muzzle.visible).toBe(false)
    world.dispose()
  })
})

describe('survival world bots', () => {
  it('uses stable variants and optional feedback without changing the snapshot contract', () => {
    const world = makeWorld()
    world.render({ bots: [{ id: 0 }, { id: 1 }, { id: 2 }] }, 0)
    const bots = world.scene.children.filter(node => node.name === 'bot')
    expect(new Set(bots.map(bot => bot.userData.bot.body.material)).size).toBe(3)
    expect(bots[0].userData.bot.bar.visible).toBe(false)
    world.render({ bots: [{ id: 0, health: 100, maxHealth: 200, variant: 'heavy', firing: true }] }, 0.1)
    const state = bots[0].userData.bot
    expect(state.body.scale.x).toBe(1.3)
    expect(state.bar.visible).toBe(true)
    expect(state.fill.scale.x).toBeCloseTo(0.55)
    expect(state.muzzle.visible).toBe(true)
    const normal = state.body.material
    world.render({ bots: [{ id: 0, x: 1, health: 50 }] }, 0.1)
    expect(state.body.material).not.toBe(normal)
    expect(state.muzzle.visible).toBe(false)
    expect(state.legs[0].rotation.x).not.toBe(0)
    world.render({ bots: [{ id: 0, x: 1, health: 50 }] }, 0.3)
    expect(state.body.material).not.toBe(normal) // ID fallback differs from heavy
    expect(state.legs[0].rotation.x).toBe(0)
    world.render({ bots: [{ id: 0, alive: false }] })
    expect(bots[0].visible).toBe(false)
    expect(state.bar.visible).toBe(false)
    world.render({})
    expect(world.scene.children).not.toContain(bots[0])
    world.dispose()
  })

  it('shares and disposes resources once, including removed bots', () => {
    const world = makeWorld()
    world.render({ bots: [{ id: 0 }, { id: 1 }] })
    const bots = world.scene.children.filter(node => node.name === 'bot')
    expect(bots[0].userData.bot.body.geometry).toBe(bots[1].userData.bot.body.geometry)
    const resources = new Set()
    world.scene.traverse(node => { if (node.isMesh) { resources.add(node.geometry); resources.add(node.material) } })
    const spies = [...resources].map(resource => vi.spyOn(resource, 'dispose'))
    world.render({})
    world.dispose()
    world.dispose()
    spies.forEach(spy => expect(spy).toHaveBeenCalledTimes(1))
    expect(world.renderer.dispose).toHaveBeenCalledTimes(1)
  })
})

describe('survival environment', () => {
  it('uses flat regions and roads and instances only the existing solid trees', () => {
    const world = makeWorld()
    const regions = world.scene.getObjectByName('regions')
    const roads = world.scene.getObjectByName('roads')
    const forest = world.scene.children.find(node => node.name === 'forest')
    expect(regions.children.map(node => node.name)).toEqual(['village', 'forest', 'ruins', 'camp'])
    expect(roads.children).toHaveLength(4)
    expect([...regions.children, ...roads.children].every(node => node.rotation.x === 0 && node.rotation.z === 0 && node.scale.y === 0.01)).toBe(true)
    expect(forest.children).toHaveLength(3)
    expect(forest.children.every(node => node.isInstancedMesh && node.count === 13)).toBe(true)
    const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3()
    forest.updateMatrixWorld(true)
    for (let i = 0; i < 13; i++) {
      forest.children[0].getMatrixAt(i, matrix)
      matrix.premultiply(forest.matrixWorld).decompose(position, rotation, scale)
      const footprint = SOLID_FOOTPRINTS[3 + i]
      expect(position.x * 145 / 80 + 100).toBeCloseTo(footprint.x)
      expect(position.z * 145 / 80 + 100).toBeCloseTo(footprint.y)
    }
    expect(resolvePlayerMovement(100, 100, 105, 100)).toEqual({ x: 105, y: 100 })
    const instanceSpies = forest.children.map(node => vi.spyOn(node, 'dispose'))
    world.render({ player: {} })
    world.dispose()
    world.dispose()
    instanceSpies.forEach(spy => expect(spy).toHaveBeenCalledTimes(1))
  })

  it('renders current and optional next zone from each frame without stale boundaries', () => {
    const world = makeWorld()
    const current = world.scene.getObjectByName('currentZone')
    const next = world.scene.getObjectByName('nextZone')
    world.render({ zone: { x: 4, z: -5, radius: 30, next: { x: -2, z: 3, radius: 10 } } })
    expect(current.visible).toBe(true)
    expect(current.position.toArray()).toEqual([4, 5, -5])
    expect(current.scale.toArray()).toEqual([30, 10, 30])
    expect(next.visible).toBe(true)
    expect(next.position.toArray()).toEqual([-2, 5, 3])
    expect(next.scale.toArray()).toEqual([10, 10, 10])
    world.render({ zone: { radius: 20, next: { radius: 0 } } })
    expect(current.scale.x).toBe(20)
    expect(next.visible).toBe(false)
    world.render({ zone: { radius: NaN, next: { radius: 4, visible: false } } })
    expect(current.visible).toBe(false)
    expect(next.visible).toBe(false)
    world.render({ zone: { visible: false, radius: 20, next: { radius: 10 } } })
    expect(current.visible).toBe(false)
    expect(next.visible).toBe(false)
    world.render({})
    expect(current.visible).toBe(false)
    expect(next.visible).toBe(false)
    world.dispose()
  })
})

describe('shot raycasting', () => {
  it('uses the animated muzzle and visible living bot meshes, ignoring player and zones', () => {
    const world = makeWorld()
    expect(world.raycastShot()).toBeNull()
    const snapshot = { player: { animation: 'aim' }, bots: [{ id: 'target', z: -10 }], zone: { radius: 3 }, camera: { x: 0, y: 1.15, z: 5, target: { x: 0, y: 1.15, z: -10 } } }
    world.render(snapshot, 1)
    const shot = world.raycastShot(40)
    expect(shot.enemyId).toBe('target')
    expect(shot.cameraEnemyId).toBe('target')
    expect(shot.blocked).toBe(false)
    expect(shot.direction.length()).toBeCloseTo(1)
    expect(shot.muzzle.distanceTo(world.scene.getObjectByName('playerMuzzle').getWorldPosition(new THREE.Vector3()))).toBeCloseTo(0)
    expect(shot.point.z).toBeGreaterThan(-10.5)
    world.render({ ...snapshot, bots: [{ id: 'target', z: -10, health: 0 }] }, 0)
    expect(world.raycastShot(40).enemyId).toBeNull()
    world.render({ ...snapshot, bots: [{ id: 'target', z: -10, alive: false }] }, 0)
    expect(world.raycastShot(40).enemyId).toBeNull()
    world.dispose()
  })

  it('blocks both camera and muzzle at fixed padded gameplay footprints', () => {
    const world = makeWorld()
    const wall = SOLID_FOOTPRINTS[0]
    const x = wall.x - 100, z = wall.y - 100
    world.render({ player: { x, z: z + 15 }, bots: [{ id: 7, x, z: z - 10 }], camera: { x, y: 1.15, z: z + 15, target: { x, y: 1.15, z: z - 10 } } }, 0)
    const shot = world.raycastShot(100)
    expect(shot.blocked).toBe(true)
    expect(shot.enemyId).toBeNull()
    expect(shot.aimPoint.z).toBeCloseTo(z + wall.halfY)
    expect(shot.point.z).toBeCloseTo(z + wall.halfY)
    world.render({ player: { x, z: z + 15 }, bots: [{ id: 7, x, z: z - 10 }], camera: { x, y: 1.15, z: z - 15, target: { x, y: 1.15, z: z - 10 } } }, 0)
    const muzzleBlocked = world.raycastShot(100)
    expect(muzzleBlocked.aimPoint.z).toBeLessThan(z - wall.halfY)
    expect(muzzleBlocked.blocked).toBe(true)
    expect(muzzleBlocked.enemyId).toBeNull()
    expect(muzzleBlocked.cameraEnemyId).toBe(7)
    world.dispose()
  })

  it('stops downward shots at the ground and displays an impact', () => {
    const world = makeWorld()
    const camera = { x: 0, y: 5, z: 5, target: { x: 0, y: 0, z: -5 } }
    world.render({ player: { animation: 'aim' }, camera }, 1)
    const shot = world.raycastShot(40)
    expect(shot.cameraEnemyId).toBeNull()
    expect(shot.enemyId).toBeNull()
    expect(shot.blocked).toBe(false)
    expect(shot.groundHit).toBe(true)
    expect(shot.aimPoint.y).toBeCloseTo(0)
    expect(shot.point.y).toBeCloseTo(0)
    expect(world.showShot(shot)).toBe(true)
    expect(world.scene.getObjectByName('shotEffects').children[0].children).toHaveLength(2)
    world.render({ player: { animation: 'aim' }, camera: { ...camera, target: { x: 0, y: 5, z: -5 } } }, 0)
    expect(world.raycastShot(40).groundHit).toBe(false)
    world.dispose()
  })

  it('bounds effects, expires them and supports highlighting', () => {
    const world = makeWorld()
    const snapshot = { player: {}, bots: [{ id: 'a', z: -10 }], camera: { x: 0, y: 1.15, z: 5, target: { x: 0, y: 1.15, z: -10 } } }
    world.render(snapshot, 0)
    const bot = world.scene.getObjectByName('bot')
    const normal = bot.userData.bot.body.material
    world.setTargetHighlight('a')
    world.render(snapshot, 0)
    expect(bot.userData.bot.body.material).not.toBe(normal)
    world.setTargetHighlight(null)
    world.render(snapshot, 0)
    expect(bot.userData.bot.body.material).toBe(normal)
    const shot = world.raycastShot()
    for (let i = 0; i < 20; i++) expect(world.showShot(shot)).toBe(true)
    expect(world.scene.getObjectByName('shotEffects').children).toHaveLength(16)
    world.render(snapshot, 0.13)
    expect(world.scene.getObjectByName('shotEffects').children).toHaveLength(0)
    world.dispose()
    expect(world.showShot(shot)).toBe(false)
  })
})