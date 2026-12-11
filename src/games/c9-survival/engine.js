import { resolvePlayerMovement, SOLID_FOOTPRINTS } from './collision.js'

// World units and seconds. Inputs are held for every fixed tick in a call.
export const RULES = Object.freeze({
  size: 200, bots: 20, tick: 0.1, speed: 10, health: 100,
  magazine: 6, reserve: 18, damage: 25, range: 40, cooldown: 0.5,
  reloadTime: 2, lootRadius: 3, zoneStart: 100, zoneEnd: 10,
  zoneDelay: 20, zoneDuration: 180, zoneDamage: 10,
  spawnProtection: 3, hitProtection: 1.5, botDamageScale: 0.1, botCooldown: 2.5,
  initialBots: 20, spawnInterval: 15, playerGrace: 12,
})

export const WEAPONS = Object.freeze({
  pistol: Object.freeze({ magazine: 6, reserve: 18, damage: 25, range: 40, cooldown: 0.5, reloadTime: 2 }),
  rifle: Object.freeze({ magazine: 12, reserve: 24, damage: 15, range: 50, cooldown: 0.2, reloadTime: 2.5 }),
  shotgun: Object.freeze({ magazine: 4, reserve: 12, damage: 40, range: 18, cooldown: 0.8, reloadTime: 2.2 }),
  sniper: Object.freeze({ magazine: 3, reserve: 9, damage: 70, range: 80, cooldown: 1.5, reloadTime: 3 }),
  smg: Object.freeze({ magazine: 20, reserve: 40, damage: 10, range: 35, cooldown: 0.1, reloadTime: 1.8 }),
})
export const MELEE = Object.freeze({ damage: 30, range: 3, cooldown: 0.7 })
export const MOVEMENT = Object.freeze({ speed: RULES.speed, acceleration: 100, deceleration: 30, sprintMultiplier: 1.5, jumpSpeed: 8, gravity: 20, turnSpeed: 12 })

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const blocked = point => SOLID_FOOTPRINTS.some(box => Math.abs(point.x - box.x) <= box.halfX && Math.abs(point.y - box.y) <= box.halfY)

function visible(a, b) {
  return !SOLID_FOOTPRINTS.some(box => {
    let low = 0, high = 1
    for (const [origin, delta, min, max] of [[a.x, b.x - a.x, box.x - box.halfX, box.x + box.halfX], [a.y, b.y - a.y, box.y - box.halfY, box.y + box.halfY]]) {
      if (Math.abs(delta) < 1e-9) { if (origin < min || origin > max) return false; continue }
      const t1 = (min - origin) / delta, t2 = (max - origin) / delta
      low = Math.max(low, Math.min(t1, t2)); high = Math.min(high, Math.max(t1, t2))
      if (low > high) return false
    }
    return true
  })
}

function draw(game) {
  game.randomState = (Math.imul(game.randomState, 1664525) + 1013904223) >>> 0
  return game.randomState / 4294967296
}

function fighter(id, x, y) {
  return { id, x, y, health: RULES.health, ammo: RULES.magazine, reserve: RULES.reserve, cooldown: 0, reload: 0, kills: 0, shots: 0, hits: 0, weapon: 'pistol', inventory: { pistol: { ammo: RULES.magazine, reserve: RULES.reserve } } }
}

function spawnBot(game, angle) {
  const radius = Math.max(0, Math.min(game.zone.radius - 1, 80 + draw(game) * 15))
  let position = null
  let bestDistance = -1
  for (let i = 0; i < 512; i++) {
    const r = radius * Math.sqrt((i % 16 + 1) / 16)
    const candidate = { x: game.zone.x + Math.cos(angle + i * 2.399963229728653) * r, y: game.zone.y + Math.sin(angle + i * 2.399963229728653) * r }
    if (candidate.x < 0 || candidate.x > RULES.size || candidate.y < 0 || candidate.y > RULES.size || blocked(candidate)) continue
    const clearance = Math.min(distance(candidate, game.player), ...game.bots.filter(bot => bot.health > 0).map(bot => distance(candidate, bot)))
    if (clearance > bestDistance) { position = candidate; bestDistance = clearance }
  }
  if (!position || bestDistance < 2) throw new Error('Unable to place bot safely')
  const id = game.nextBotId++
  game.bots.push({ ...fighter(id, position.x, position.y), ai: { mode: 'patrol', facing: Math.atan2(game.zone.y - position.y, game.zone.x - position.x), personality: id % 3, targetId: null, lastSeen: null, searchUntil: 0, patrolUntil: 0, turn: id % 2 ? 1 : -1 } })
  const bot = game.bots[game.bots.length - 1]
  bot.ammo = game.weapons.pistol.magazine; bot.reserve = game.weapons.pistol.reserve
  bot.inventory.pistol = { ammo: bot.ammo, reserve: bot.reserve }
}

function updateZone(game) {
  let time = game.elapsed
  let start = { x: RULES.size / 2, y: RULES.size / 2, radius: RULES.zoneStart }
  const stages = game.zoneConfig.stages
  for (let i = 0; i < stages.length; i++) {
    const target = stages[i]
    const next = { x: target.x, y: target.y, radius: target.radius }
    if (time < target.wait - 1e-9) {
      Object.assign(game.zone, { x: start.x, y: start.y, radius: start.radius, phase: 'wait', stage: i, nextX: target.x, nextY: target.y, nextRadius: target.radius, next, remaining: Math.max(0, target.wait - time), shrinking: false })
      return
    }
    time -= target.wait
    if (time < target.shrink - 1e-9) {
      const progress = clamp(time / target.shrink, 0, 1)
      Object.assign(game.zone, { x: start.x + (target.x - start.x) * progress, y: start.y + (target.y - start.y) * progress, radius: start.radius + (target.radius - start.radius) * progress, phase: 'shrink', stage: i, nextX: target.x, nextY: target.y, nextRadius: target.radius, next, remaining: Math.max(0, target.shrink - time), shrinking: true })
      return
    }
    time -= target.shrink
    start = target
  }
  Object.assign(game.zone, { x: start.x, y: start.y, radius: start.radius, phase: 'complete', stage: stages.length - 1, nextX: start.x, nextY: start.y, nextRadius: start.radius, next: { x: start.x, y: start.y, radius: start.radius }, remaining: 0, shrinking: false })
}

// Seed is an unsigned 32-bit integer. The returned state contains the PRNG state.
// zone.stages are { wait, shrink, x, y, radius } in seconds and world units.
// zone.damage is damage per damageInterval of continuous exposure (at least one tick), multiplied by 1 + 0.25 per stage.
// zone.remaining counts down the current phase; complete has remaining 0 and next equal to the final circle.
export function createGame({ seed = 1, movement = {}, weapons = {}, zone = {} } = {}) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new TypeError('Invalid seed')
  if (!zone || typeof zone !== 'object' || Array.isArray(zone) || Object.keys(zone).some(key => !['stages', 'damage', 'damageInterval'].includes(key))) throw new TypeError('Invalid zone configuration')
  const zoneConfig = { stages: zone.stages === undefined ? [{ wait: RULES.zoneDelay, shrink: 45, x: 110, y: 100, radius: 75 }, { wait: 10, shrink: 45, x: 100, y: 110, radius: 50 }, { wait: 10, shrink: 45, x: 110, y: 110, radius: 25 }, { wait: 10, shrink: 45, x: 105, y: 105, radius: RULES.zoneEnd }] : zone.stages, damage: zone.damage === undefined ? RULES.zoneDamage * 2 : zone.damage, damageInterval: zone.damageInterval === undefined ? 2 : zone.damageInterval }
  if (!Number.isFinite(zoneConfig.damage) || zoneConfig.damage < 0 || !Number.isFinite(zoneConfig.damageInterval) || zoneConfig.damageInterval < RULES.tick || !Array.isArray(zoneConfig.stages) || !zoneConfig.stages.length) throw new TypeError('Invalid zone configuration')
  let previous = { x: RULES.size / 2, y: RULES.size / 2, radius: RULES.zoneStart }
  zoneConfig.stages = zoneConfig.stages.map(stage => {
    if (!stage || typeof stage !== 'object' || Array.isArray(stage) || Object.keys(stage).some(key => !['wait', 'shrink', 'x', 'y', 'radius'].includes(key)) || !['wait', 'shrink', 'x', 'y', 'radius'].every(key => Number.isFinite(stage[key])) || stage.wait < 0 || stage.shrink <= 0 || stage.radius <= 0 || stage.radius > previous.radius || distance(stage, previous) + stage.radius > previous.radius + 1e-9 || stage.x - stage.radius < 0 || stage.x + stage.radius > RULES.size || stage.y - stage.radius < 0 || stage.y + stage.radius > RULES.size) throw new TypeError('Invalid zone configuration')
    previous = { ...stage }
    return previous
  })
  if (!weapons || typeof weapons !== 'object' || Array.isArray(weapons) || Object.keys(weapons).some(key => !Object.hasOwn(WEAPONS, key))) throw new TypeError('Invalid weapons configuration')
  const weaponConfig = Object.fromEntries(Object.entries(WEAPONS).map(([name, defaults]) => {
    const overrides = Object.hasOwn(weapons, name) ? weapons[name] : {}
    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides) || Object.keys(overrides).some(key => !Object.hasOwn(defaults, key))) throw new TypeError('Invalid weapons configuration')
    const config = { ...defaults, ...overrides }
    if (Object.entries(config).some(([key, value]) => !Number.isFinite(value) || value < 0 || (key !== 'reserve' && value === 0) || (['magazine', 'reserve'].includes(key) && !Number.isInteger(value)))) throw new TypeError('Invalid weapons configuration')
    return [name, config]
  }))
  if (!movement || typeof movement !== 'object' || Array.isArray(movement) || Object.keys(movement).some(key => !Object.hasOwn(MOVEMENT, key))) throw new TypeError('Invalid movement configuration')
  const config = { ...MOVEMENT, ...movement }
  if (Object.values(config).some(value => !Number.isFinite(value) || value <= 0)) throw new TypeError('Invalid movement configuration')
  const game = { status: 'running', elapsed: 0, accumulator: 0, randomState: seed, movement: config, zoneConfig, zone: {}, player: { ...fighter('player', 100, 100), velocityX: 0, velocityY: 0, height: 0, verticalVelocity: 0, facing: 0, movementMode: 'idle', jumpHeld: false, invulnerableUntil: RULES.spawnProtection, lastHitAt: null, combatDamageTaken: 0 }, bots: [], nextBotId: 0, loot: [] }
  updateZone(game)
  game.weapons = weaponConfig
  game.player.slots = [null, null, 'pistol']
  game.player.pickupHeld = false
  game.player.dropHeld = false
  game.player.shootHeld = false
  game.player.shotResults = []
  game.player.ammo = weaponConfig.pistol.magazine
  game.player.reserve = weaponConfig.pistol.reserve
  game.player.inventory.pistol = { ammo: game.player.ammo, reserve: game.player.reserve }
  const rotation = draw(game) * Math.PI * 2
  for (let i = 0; i < RULES.bots; i++) spawnBot(game, rotation + i * Math.PI * 2 / RULES.bots)
  game.nextLootId = 0
  let healthIndex = 0, ammoIndex = 0
  for (let i = 0; i < 30; i++) {
    let position
    do { position = { x: draw(game) * RULES.size, y: draw(game) * RULES.size } } while (blocked(position))
    const item = { id: game.nextLootId++, ...position, type: i % 2 ? 'health' : 'ammo' }
    if (i % 5 === 0) { item.type = 'weapon'; item.weapon = ['rifle', 'shotgun', 'sniper', 'smg'][(i / 5) % 4] }
    else if (item.type === 'health') item.amount = [25, 50, 75][healthIndex++ % 3]
    else item.weapon = Object.keys(WEAPONS)[ammoIndex++ % Object.keys(WEAPONS).length]
    game.loot.push(item)
  }
  return game
}

function move(actor, x, y, dt) {
  const length = Math.hypot(x, y)
  if (!length) return
  const scale = RULES.speed * dt / Math.max(1, length)
  const nextX = clamp(actor.x + x * scale, 0, RULES.size), nextY = clamp(actor.y + y * scale, 0, RULES.size)
  const result = resolvePlayerMovement(actor.x, actor.y, nextX, nextY)
  if (Math.hypot(result.x - actor.x, result.y - actor.y) < 0.1 * Math.hypot(nextX - actor.x, nextY - actor.y)) {
    const turn = actor.ai.turn
    const detour = resolvePlayerMovement(actor.x, actor.y, clamp(actor.x - y * scale * turn, 0, RULES.size), clamp(actor.y + x * scale * turn, 0, RULES.size))
    if (Math.hypot(detour.x - actor.x, detour.y - actor.y) < 1e-6) actor.ai.turn *= -1
    actor.x = detour.x; actor.y = detour.y
  } else { actor.x = result.x; actor.y = result.y }
}

function movePlayer(actor, input, config, dt) {
  const wasAirborne = actor.height > 0
  const length = Math.hypot(input.moveX, input.moveY)
  const scale = 1 / Math.max(1, length)
  const speed = config.speed * (input.sprint ? config.sprintMultiplier : 1)
  const targetX = input.moveX * scale * speed, targetY = input.moveY * scale * speed
  const dx = targetX - actor.velocityX, dy = targetY - actor.velocityY
  const difference = Math.hypot(dx, dy)
  const change = Math.min(difference, (length ? config.acceleration : config.deceleration) * dt)
  if (difference) { actor.velocityX += dx / difference * change; actor.velocityY += dy / difference * change }
  const nextX = clamp(actor.x + actor.velocityX * dt, 0, RULES.size)
  const nextY = clamp(actor.y + actor.velocityY * dt, 0, RULES.size)
  const resolved = resolvePlayerMovement(actor.x, actor.y, nextX, nextY)
  actor.x = clamp(resolved.x, 0, RULES.size)
  actor.y = clamp(resolved.y, 0, RULES.size)
  if (length) {
    const desired = Math.atan2(input.moveX, input.moveY)
    const turn = Math.atan2(Math.sin(desired - actor.facing), Math.cos(desired - actor.facing))
    actor.facing += turn * (1 - Math.exp(-config.turnSpeed * dt))
  }
  if (input.jump && !actor.jumpHeld && actor.height === 0) actor.verticalVelocity = config.jumpSpeed
  actor.jumpHeld = input.jump
  if (actor.height > 0 || actor.verticalVelocity > 0) {
    actor.height = Math.max(0, actor.height + actor.verticalVelocity * dt - 0.5 * config.gravity * dt * dt)
    actor.verticalVelocity -= config.gravity * dt
    if (actor.height === 0) actor.verticalVelocity = 0
  }
  if (wasAirborne && actor.height === 0) actor.landingTime = 0.3
  else actor.landingTime = Math.max(0, (actor.landingTime || 0) - dt)
  const actualSpeed = Math.hypot(actor.velocityX, actor.velocityY)
  actor.movementMode = actor.height > 0 ? (actor.verticalVelocity > 0 ? 'jump' : 'fall') : actor.landingTime > 0 ? 'land' : actualSpeed > 1e-9 ? (input.sprint && length ? 'sprint' : actualSpeed < config.speed * 0.65 ? 'walk' : 'run') : 'idle'
}

function startReload(actor, weapons) {
  if (!actor.weapon) return
  const weapon = weapons[actor.weapon]
  if (!actor.reload && actor.ammo < weapon.magazine && actor.reserve > 0) actor.reload = weapon.reloadTime
}

function switchWeapon(actor, name) {
  if (!name || name === actor.weapon || !actor.inventory?.[name]) return
  if (actor.weapon) actor.inventory[actor.weapon] = { ammo: actor.ammo, reserve: actor.reserve }
  actor.weapon = name
  actor.ammo = actor.inventory[name].ammo
  actor.reserve = actor.inventory[name].reserve
  actor.reload = 0
}

function timers(actor, dt, weapons) {
  actor.cooldown = Math.max(0, actor.cooldown - dt)
  if (actor.reload > 0) {
    actor.reload = Math.max(0, actor.reload - dt)
    if (actor.reload < 1e-9) {
      actor.reload = 0
      const amount = Math.min(weapons[actor.weapon].magazine - actor.ammo, actor.reserve)
      actor.ammo += amount
      actor.reserve -= amount
    }
  }
}

function damage(game, actor, target, amount) {
  if (target === game.player && game.elapsed < target.invulnerableUntil) return
  const difficulty = 1 + Math.min(1, Math.floor(game.elapsed / 60) * 0.1)
  const dealt = Math.min(target.health, amount * (actor === game.player ? 1 : RULES.botDamageScale * difficulty))
  target.health -= dealt
  if (target === game.player) {
    target.lastHitAt = game.elapsed
    target.invulnerableUntil = game.elapsed + RULES.hitProtection
    target.combatDamageTaken += dealt
  }
  if (!target.health) actor.kills++
}

function shoot(game, actor, target, authoritative = false) {
  if (actor.health <= 0 || actor.cooldown > 1e-9 || actor.reload > 0 || actor.ammo <= 0) return
  if (!actor.weapon) return
  const weapon = game.weapons[actor.weapon]
  actor.ammo--
  actor.shots = (actor.shots || 0) + 1
  actor.cooldown = actor === game.player ? weapon.cooldown : Math.max(weapon.cooldown, RULES.botCooldown)
  const hit = target && target.health > 0 && (authoritative || distance(actor, target) <= weapon.range && visible(actor, target))
  const healthBefore = hit ? target.health : null
  if (hit) {
    actor.hits = (actor.hits || 0) + 1
    damage(game, actor, target, weapon.damage)
  }
  if (actor === game.player) {
    const healthAfter = hit ? target.health : null
    actor.shotResults.push({ serial: actor.shots, hitId: hit ? target.id : null, damage: hit ? healthBefore - healthAfter : 0, healthBefore, healthAfter })
  }
}

function melee(game, actor, target) {
  if (actor.health <= 0 || actor.cooldown > 1e-9) return
  actor.cooldown = actor === game.player ? MELEE.cooldown : Math.max(MELEE.cooldown, RULES.botCooldown)
  if (target && target.health > 0 && distance(actor, target) <= MELEE.range && visible(actor, target)) {
    damage(game, actor, target, MELEE.damage)
  }
}

function ammoEligible(game, actor, item) {
  if (!Object.hasOwn(game.weapons, item.weapon) || !actor.inventory?.[item.weapon]) return false
  const reserve = actor.weapon === item.weapon ? actor.reserve : actor.inventory[item.weapon].reserve
  return reserve < game.weapons[item.weapon].reserve
}

function addAmmo(game, actor, item) {
  const capacity = game.weapons[item.weapon].reserve
  if (actor.weapon === item.weapon) actor.reserve = Math.min(capacity, actor.reserve + 6)
  else actor.inventory[item.weapon].reserve = Math.min(capacity, actor.inventory[item.weapon].reserve + 6)
}

function collect(game, actor) {
  game.loot = game.loot.filter(item => {
    if (distance(actor, item) > RULES.lootRadius) return true
    if (item.type === 'health' && actor.health < RULES.health) actor.health = Math.min(RULES.health, actor.health + (item.amount ?? 30))
    else if (item.type === 'ammo' && ammoEligible(game, actor, item)) addAmmo(game, actor, item)
    else if (item.type === 'weapon' && Object.hasOwn(WEAPONS, item.weapon) && !actor.inventory?.[item.weapon]) {
      actor.inventory ||= { pistol: { ammo: actor.ammo, reserve: actor.reserve } }
      const weapon = game.weapons[item.weapon]
      actor.inventory[item.weapon] = { ammo: item.ammo ?? weapon.magazine, reserve: item.reserve ?? weapon.reserve }
    }
    else return true
    return false
  })
}

function interact(game, input) {
  const actor = game.player
  if (input.drop && !actor.dropHeld && actor.weapon) {
    const name = actor.weapon, slot = actor.slots.indexOf(name)
    game.nextLootId = Math.max(game.nextLootId ?? 0, ...game.loot.map(item => Number.isInteger(item.id) ? item.id + 1 : 0))
    game.loot.push({ id: game.nextLootId++, x: actor.x, y: actor.y, type: 'weapon', weapon: name, ammo: actor.ammo, reserve: actor.reserve })
    delete actor.inventory[name]
    if (slot !== -1) actor.slots[slot] = null
    actor.weapon = null; actor.ammo = 0; actor.reserve = 0; actor.reload = 0
    const next = actor.slots.find(Boolean)
    if (next) switchWeapon(actor, next)
  }
  if (input.pickup && !actor.pickupHeld) {
    const eligible = game.loot.filter(item => distance(actor, item) <= RULES.lootRadius && (item.type === 'ammo' && ammoEligible(game, actor, item) || item.type === 'health' && actor.health < RULES.health || item.type === 'weapon' && Object.hasOwn(game.weapons, item.weapon) && !actor.inventory[item.weapon] && (item.weapon === 'pistol' ? actor.slots[2] === null : actor.slots.slice(0, 2).includes(null))))
    const item = eligible.reduce((best, candidate) => !best || distance(actor, candidate) < distance(actor, best) ? candidate : best, null)
    if (item) {
      if (item.type === 'health') actor.health = Math.min(RULES.health, actor.health + (item.amount ?? 30))
      else if (item.type === 'ammo') addAmmo(game, actor, item)
      else {
        const weapon = game.weapons[item.weapon]
        actor.inventory[item.weapon] = { ammo: item.ammo ?? weapon.magazine, reserve: item.reserve ?? weapon.reserve }
        actor.slots[item.weapon === 'pistol' ? 2 : actor.slots.slice(0, 2).indexOf(null)] = item.weapon
        if (!actor.weapon) switchWeapon(actor, item.weapon)
      }
      game.loot.splice(game.loot.indexOf(item), 1)
    }
  }
  actor.pickupHeld = input.pickup
  actor.dropHeld = input.drop
}

function aimedTarget(game, input) {
  if (input.aimX === undefined && input.aimY === undefined) return game.bots.find(bot => bot.id === input.targetId)
  const length = Math.hypot(input.aimX, input.aimY)
  if (!length) return null
  const x = input.aimX / length, y = input.aimY / length, actor = game.player
  let best = null, nearest = Infinity
  for (const bot of game.bots) {
    if (bot.health <= 0) continue
    const dx = bot.x - actor.x, dy = bot.y - actor.y, along = dx * x + dy * y
    const perpendicular = Math.abs(dx * y - dy * x)
    if (along < 0 || perpendicular > 1) continue
    const entry = Math.max(0, along - Math.sqrt(1 - perpendicular * perpendicular))
    if (entry < nearest && visible(actor, { x: actor.x + x * entry, y: actor.y + y * entry })) { best = bot; nearest = entry }
  }
  return best
}

function tick(game, input) {
  const dt = RULES.tick
  game.elapsed = Math.round((game.elapsed + dt) * 1e9) / 1e9
  updateZone(game)
  const actors = [game.player, ...game.bots]
  for (const actor of actors) if (actor.health > 0) timers(actor, dt, game.weapons)
  if (game.player.health > 0) {
    movePlayer(game.player, input, game.movement, dt)
    interact(game, input)
    if (input.slot !== undefined) switchWeapon(game.player, game.player.slots[input.slot])
    switchWeapon(game.player, input.weapon)
    if (input.reload) startReload(game.player, game.weapons)
    const playerTarget = aimedTarget(game, input)
    if (input.melee) melee(game, game.player, playerTarget)
    else if (input.shoot && (!['pistol', 'sniper', 'shotgun'].includes(game.player.weapon) || !game.player.shootHeld)) {
      const authoritative = input.shotHitId !== undefined
      const target = authoritative ? game.bots.find(bot => bot.id === input.shotHitId) : playerTarget
      shoot(game, game.player, target, authoritative)
    }
    game.player.shootHeld = input.shoot
  }
  for (const bot of game.bots) {
    if (bot.health <= 0) continue
    if (bot.ammo === 0 && bot.reserve === 0) {
      const usable = Object.keys(bot.inventory || {}).find(name => name !== bot.weapon && (bot.inventory[name].ammo > 0 || bot.inventory[name].reserve > 0))
      if (usable) switchWeapon(bot, usable)
    }
    const ai = bot.ai
    const targets = actors.filter(other => {
      if (other === bot || other.health <= 0 || (other === game.player && game.elapsed < RULES.playerGrace) || distance(bot, other) > 60) return false
      const bearing = Math.atan2(other.y - bot.y, other.x - bot.x)
      return Math.abs(Math.atan2(Math.sin(bearing - ai.facing), Math.cos(bearing - ai.facing))) <= Math.PI / 3 && visible(bot, other)
    })
    const target = targets.reduce((best, other) => !best || distance(bot, other) < distance(bot, best) ? other : best, null)
    if (target) {
      ai.mode = 'chase'; ai.targetId = target.id; ai.lastSeen = { x: target.x, y: target.y }; ai.searchUntil = game.elapsed + 4
      ai.facing = Math.atan2(target.y - bot.y, target.x - bot.x)
    } else if (ai.lastSeen && game.elapsed < ai.searchUntil) {
      ai.mode = 'search'; ai.targetId = null
    } else {
      ai.mode = 'patrol'; ai.targetId = null; ai.lastSeen = null
      if (game.elapsed >= ai.patrolUntil) { ai.facing = draw(game) * Math.PI * 2; ai.patrolUntil = game.elapsed + 3 + draw(game) * 3 }
    }
    const range = game.weapons[bot.weapon || 'pistol'].range
    const separation = target && distance(bot, target)
    const style = ai.personality
    const unarmed = bot.ammo === 0 && bot.reserve === 0
    if (distance(bot, game.zone) > game.zone.radius - 5) ai.mode = 'zone'
    else if (target && style === 2 && !unarmed && separation < range * 0.45) ai.mode = 'retreat'
    else if (target && separation <= (unarmed ? MELEE.range : range)) ai.mode = 'attack'
    if (distance(bot, game.zone) > game.zone.radius - 5) move(bot, game.zone.x - bot.x, game.zone.y - bot.y, dt)
    else if (target && unarmed && separation > MELEE.range) move(bot, target.x - bot.x, target.y - bot.y, dt)
    else if (target && separation > range * (style === 1 ? 0.4 : 0.7)) move(bot, target.x - bot.x, target.y - bot.y, dt)
    else if (target && style === 2 && !unarmed && separation < range * 0.45) move(bot, bot.x - target.x, bot.y - target.y, dt)
    else if (target && style === 1 && separation > MELEE.range) move(bot, target.y - bot.y, bot.x - target.x, dt)
    else if (!target && ai.mode === 'search' && distance(bot, ai.lastSeen) > 1) move(bot, ai.lastSeen.x - bot.x, ai.lastSeen.y - bot.y, dt)
    else if (!target && ai.mode === 'patrol') move(bot, Math.cos(ai.facing), Math.sin(ai.facing), dt)
    if (bot.ammo === 0) startReload(bot, game.weapons)
    if (target && visible(bot, target) && distance(bot, target) <= MELEE.range && (bot.ammo === 0 || style === 1)) melee(game, bot, target)
    else if (target && visible(bot, target) && distance(bot, target) <= range) shoot(game, bot, target)
    collect(game, bot)
  }
  for (const actor of actors) {
    if (actor.health > 0 && distance(actor, game.zone) > game.zone.radius) {
      const exposure = (actor.zoneExposure || 0) + dt
      const intervals = Math.floor((exposure + 1e-10) / game.zoneConfig.damageInterval)
      actor.zoneExposure = Math.max(0, exposure - intervals * game.zoneConfig.damageInterval)
      actor.health = Math.max(0, actor.health - intervals * game.zoneConfig.damage * (1 + 0.25 * game.zone.stage))
    } else actor.zoneExposure = 0
    if (actor.ai && actor.health <= 0) { actor.ai.mode = 'dead'; actor.ai.targetId = null }
    if (actor.inventory && actor.weapon) actor.inventory[actor.weapon] = { ammo: actor.ammo, reserve: actor.reserve }
  }
  if (game.player.health <= 0) game.status = 'defeat'
  else if (game.bots.every(bot => bot.health <= 0)) game.status = 'victory'
}

// moveX/moveY are world-space [-1,1]; sprint/jump/shoot/reload/melee are booleans.
// aimX/aimY are a world-space direction; omit both to use targetId. Targets have radius 1.
// shotHitId: omit/undefined for fallback aiming; null for an authoritative miss; otherwise a nonnegative safe integer bot id.
// Authoritative hits trust renderer range/occlusion, but require a living bot; stale or unknown ids miss. Melee still uses fallback aiming.
// player.shotResults is an ordered, persistent history: { serial, hitId, damage, healthBefore, healthAfter } per fired shot.
// Serial equals player.shots; misses have null hitId/health and zero damage. Health is captured immediately around the shot.
// The same input applies to all ticks in a call; hosts should step once per tick for fresh raycasts. History grows until the host prunes it.
// slot selects primary 0/1 or pistol 2; weapon selects an owned WEAPONS key. Switching cancels reload.
// pickup/drop and pistol/sniper/shotgun shoot are rising-edge booleans per tick. Melee takes priority.
// Partial ticks are accumulated; input for a tick is the input of the call completing it.
// player.lastHitAt and combatDamageTaken report applied combat damage; invulnerableUntil is in elapsed seconds. Zone damage is separate.
export function stepGame(state, dt, input = {}) {
  if (!Number.isFinite(dt) || dt < 0) throw new TypeError('Invalid delta time')
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Invalid input')
  const controls = { moveX: 0, moveY: 0, sprint: false, jump: false, shoot: false, reload: false, melee: false, pickup: false, drop: false, ...input }
  if (![controls.moveX, controls.moveY].every(value => Number.isFinite(value) && Math.abs(value) <= 1) || ['sprint', 'jump', 'shoot', 'reload', 'melee', 'pickup', 'drop'].some(key => typeof controls[key] !== 'boolean') || ((controls.aimX !== undefined || controls.aimY !== undefined) && ![controls.aimX, controls.aimY].every(Number.isFinite)) || (controls.slot !== undefined && (!Number.isInteger(controls.slot) || controls.slot < 0 || controls.slot >= 3)) || (controls.weapon !== undefined && !Object.hasOwn(WEAPONS, controls.weapon)) || (controls.targetId !== undefined && (!Number.isInteger(controls.targetId) || controls.targetId < 0 || controls.targetId >= RULES.bots))) throw new TypeError('Invalid input')
  if (controls.shotHitId !== undefined && controls.shotHitId !== null && (!Number.isSafeInteger(controls.shotHitId) || controls.shotHitId < 0)) throw new TypeError('Invalid input')
  const copyActor = actor => ({ ...actor, ...(actor.slots && { slots: [...actor.slots] }), ...(actor.ai && { ai: { ...actor.ai, lastSeen: actor.ai.lastSeen && { ...actor.ai.lastSeen } } }), ...(actor.inventory && { inventory: Object.fromEntries(Object.entries(actor.inventory).map(([name, slot]) => [name, { ...slot }])) }) })
  const game = { ...state, zone: { ...state.zone, ...(state.zone.next && { next: { ...state.zone.next } }) }, player: copyActor(state.player), bots: state.bots.map(copyActor), loot: state.loot.map(item => ({ ...item })) }
  if (game.player.shotResults) game.player.shotResults = game.player.shotResults.map(result => ({ ...result }))
  else game.player.shotResults = []
  if (game.nextLootId === undefined && controls.drop) game.nextLootId = Math.max(-1, ...game.loot.map(item => Number.isInteger(item.id) ? item.id : -1)) + 1
  if (game.status !== 'running') return game
  game.accumulator += dt
  while (game.accumulator + 1e-10 >= RULES.tick && game.status === 'running') {
    game.accumulator = Math.max(0, game.accumulator - RULES.tick)
    tick(game, controls)
  }
  if (game.accumulator < 1e-10) game.accumulator = 0
  if (game.status !== 'running') game.accumulator = 0
  return game
}