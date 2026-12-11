// Distances are world units, times are seconds, and lanes are numbered 0–2.
export const RULES = Object.freeze({
  lanes: 3, initialHealth: 3, initialSpeed: 10, maxSpeed: 25,
  acceleration: 0.02, spawnAhead: 80, spawnSpacing: 20,
  gravity: 24, jumpVelocity: 9, slideDuration: 0.8,
  retainBehind: 15, levelDistance: 500, maxLevel: 7,
  shotRange: 60, shotCooldown: 0.3,
})

const enemyHealth = { drone: 1, brute: 2 }

export function createGame({ mode = 'endless', duration = 60 } = {}) {
  if (!['endless', 'timed'].includes(mode)) throw new TypeError('Unknown mode')
  if (!Number.isFinite(duration) || duration <= 0) throw new TypeError('Invalid duration')
  return {
    mode, duration, status: 'running', elapsed: 0, distance: 0, score: 0,
    health: RULES.initialHealth, speed: RULES.initialSpeed, lane: 1, coins: 0,
    height: 0, verticalVelocity: 0, jumps: 0, slideRemaining: 0,
    objects: [], nextSpawn: RULES.spawnAhead, nextId: 1,
    level: 1, weapon: 'pistol', shootCooldown: 0, shots: 0, hits: 0, enemiesDefeated: 0,
  }
}

// Actions are discrete presses: left, right, jump, slide, or shoot. The returned state
// is independent of the input; random must return values in [0, 1).
export function stepGame(state, dt, actions = [], random = Math.random) {
  if (!Number.isFinite(dt) || dt < 0) throw new TypeError('Invalid delta time')
  if (!Array.isArray(actions) || actions.some(action => !['left', 'right', 'jump', 'slide', 'shoot'].includes(action))) throw new TypeError('Invalid actions')
  if (typeof random !== 'function') throw new TypeError('Invalid random source')
  const game = { ...state, objects: state.objects.map(object => ({ ...object })) }
  if (game.status !== 'running') return game

  for (const action of actions) {
    if (action === 'left') game.lane = Math.max(0, game.lane - 1)
    if (action === 'right') game.lane = Math.min(2, game.lane + 1)
    if (action === 'jump' && game.jumps < 2 && game.slideRemaining === 0) {
      game.verticalVelocity = RULES.jumpVelocity
      game.jumps++
    }
    if (action === 'slide' && game.height === 0 && game.jumps === 0) game.slideRemaining = RULES.slideDuration
    if (action === 'shoot' && (game.shootCooldown ?? 0) <= 0) {
      game.shots = (game.shots ?? 0) + 1
      game.shootCooldown = RULES.shotCooldown
      const target = game.objects.filter(object => enemyHealth[object.type] && object.lane === game.lane && object.distance >= game.distance && object.distance <= game.distance + RULES.shotRange)
        .sort((a, b) => a.distance - b.distance)[0]
      if (target) {
        game.hits = (game.hits ?? 0) + 1
        target.health = (target.health ?? enemyHealth[target.type]) - (game.weapon === 'blaster' ? 2 : 1)
        if (target.health <= 0) {
          game.objects = game.objects.filter(object => object !== target)
          game.enemiesDefeated = (game.enemiesDefeated ?? 0) + 1
          game.score += 100
        }
      }
    }
  }

  function draw() {
    const value = random()
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError('Random value must be in [0, 1)')
    return value
  }

  let remaining = dt
  while (remaining > 0 && game.status === 'running') {
    // Small steps bound collision and movement error even for large frame deltas.
    const slice = Math.min(remaining, 1 / 120, game.mode === 'timed' ? game.duration - game.elapsed : Infinity)
    if (slice <= 0) { game.status = 'complete'; break }
    const previousDistance = game.distance
    game.distance += game.speed * slice
    game.speed = Math.min(RULES.maxSpeed, RULES.initialSpeed + game.distance * RULES.acceleration)
    game.elapsed += slice
    game.level = Math.min(RULES.maxLevel, Math.floor(game.distance / RULES.levelDistance) + 1)
    game.shootCooldown = Math.max(0, (game.shootCooldown ?? 0) - slice)
    game.slideRemaining = Math.max(0, game.slideRemaining - slice)
    if (game.jumps > 0) {
      game.height += game.verticalVelocity * slice - RULES.gravity * slice * slice / 2
      game.verticalVelocity -= RULES.gravity * slice
      if (game.height <= 0) { game.height = 0; game.verticalVelocity = 0; game.jumps = 0 }
    }

    while (game.nextSpawn <= game.distance + RULES.spawnAhead) {
      const lane = Math.floor(draw() * RULES.lanes)
      const roll = draw()
      const type = roll < 0.3 ? 'coin' : roll < 0.5 ? 'low' : roll < 0.65 ? 'high' : roll < 0.75 ? 'wall' : roll < 0.85 ? 'weapon' : roll < 0.95 || game.level < 3 ? 'drone' : 'brute'
      game.objects.push({ id: game.nextId++, lane, distance: game.nextSpawn, type })
      game.nextSpawn += RULES.spawnSpacing
    }

    const survivors = []
    for (const object of game.objects) {
      if (!object.resolved && object.distance >= previousDistance && object.distance <= game.distance) {
        object.resolved = true
        if (object.lane === game.lane) {
          if (object.type === 'coin') { game.score += 25; game.coins++; continue }
          if (object.type === 'weapon') { game.weapon = 'blaster'; continue }
          if (object.type === 'wall' || enemyHealth[object.type] || (object.type === 'low' && game.height < 1) || (object.type === 'high' && game.slideRemaining <= 0)) {
            game.health = Math.max(0, game.health - 1)
          }
        }
      }
      if (object.distance >= game.distance - RULES.retainBehind) survivors.push(object)
    }
    game.objects = survivors
    game.score += game.distance - previousDistance
    if (game.health === 0) game.status = 'gameover'
    else if (game.mode === 'timed' && game.elapsed >= game.duration - 1e-10) { game.elapsed = game.duration; game.status = 'complete' }
    remaining -= slice
  }
  return game
}