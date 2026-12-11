const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const overlap = (a, b) => distance(a, b) < a.radius + b.radius

/**
 * Coordinates and speeds are in world units and world units/second; dt is seconds.
 * Input: {up, down, left, right, moveX, moveY, aimX, aimY, shoot,
 *         sword, spell: 'fire' | 'lightning', jump, dodge} (held actions repeat on cooldown).
 * Attacks use world-coordinate aim; sword and lightning require a valid direction.
 * Jump avoids contact damage; dodge also moves in the input direction (or aim direction).
 * player.xp, player.xpLevel and player.xpToNext track progression independently of waves.
 * Options: {width, height, difficulty, startLevel (1-20), obstacles, random, callbacks}.
 * Clearing a level emits levelComplete(level); levels 1-19 pause in 'levelComplete'
 * until continueLevel() returns true. Level 20 ends in 'victory'.
 */
export class Game {
  constructor(options = {}) {
    this.width = options.width ?? 800
    this.height = options.height ?? 600
    if (!(this.width > 0) || !(this.height > 0)) throw new RangeError('Arena dimensions must be positive')
    this.difficulty = options.difficulty ?? 1
    if (!(this.difficulty > 0) || !Number.isFinite(this.difficulty)) throw new RangeError('Difficulty must be positive and finite')
    const startLevel = options.startLevel ?? 1
    if (!Number.isInteger(startLevel) || startLevel < 1 || startLevel > 20) throw new RangeError('Starting level must be an integer from 1 to 20')
    this.random = options.random ?? Math.random
    this.callbacks = options.callbacks ?? {}
    this.obstacles = (options.obstacles ?? []).map(obstacle => ({ ...obstacle }))
    this.player = { x: this.width / 2, y: this.height / 2, radius: 12, speed: 220, health: 100, maxHealth: 100, fireCooldown: 0, invulnerability: 0, rapidFire: 0, speedBoost: 0, swordCooldown: 0, spellCooldown: 0, jumpCooldown: 0, dodgeCooldown: 0, jumpTime: 0, dodgeTime: 0, dodgeX: 0, dodgeY: 0, xp: 0, xpLevel: 1, xpToNext: 100 }
    this.enemies = []
    this.bullets = []
    this.pickups = []
    this.particles = []
    this.score = 0
    this.shots = 0
    this.hits = 0
    this.enemiesDefeated = 0
    this.combo = 0
    this.comboTimer = 0
    this.level = startLevel
    this.time = 0
    this.state = 'playing'
    this.spawnWave()
  }

  emit(name, data) {
    this.callbacks[name]?.(data, this)
  }

  spawnWave() {
    const boss = this.level % 5 === 0
    const count = boss ? 1 : 2 + this.level * 2
    for (let i = 0; i < count; i++) {
      const angle = 2 * Math.PI * (i / count + this.random() * 0.1)
      const type = boss ? 'boss' : ['drone', 'swift', 'tank', 'warrior'][i % 4]
      const radius = boss ? 28 : type === 'tank' ? 18 : 13
      const x = clamp(this.width / 2 + Math.cos(angle) * this.width * 0.42, radius, this.width - radius)
      const y = clamp(this.height / 2 + Math.sin(angle) * this.height * 0.42, radius, this.height - radius)
      const health = (boss ? 400 * (1 + (this.level - 5) * 0.1) : (30 + this.level * 10) * (type === 'tank' ? 1.8 : type === 'swift' ? 0.75 : type === 'warrior' ? 1.25 : 1)) * this.difficulty
      this.enemies.push({ x, y, radius, health, maxHealth: health, speed: (boss ? 65 + (this.level - 5) * 2 : (65 + this.level * 8) * (type === 'swift' ? 1.5 : type === 'tank' ? 0.7 : 1)) * Math.sqrt(this.difficulty), damage: boss ? 25 : type === 'tank' ? 15 : type === 'swift' ? 8 : type === 'warrior' ? 12 : 10, boss, type })
    }
    this.emit('wave', this.level)
  }

  continueLevel() {
    if (this.state !== 'levelComplete') return false
    this.level++
    this.state = 'playing'
    this.spawnWave()
    return true
  }

  blocked(entity, x, y) {
    return this.obstacles.some(rect => {
      const nearestX = clamp(x, rect.x, rect.x + rect.width)
      const nearestY = clamp(y, rect.y, rect.y + rect.height)
      return Math.hypot(x - nearestX, y - nearestY) < entity.radius
    })
  }

  move(entity, dx, dy) {
    const x = clamp(entity.x + dx, entity.radius, this.width - entity.radius)
    const y = clamp(entity.y + dy, entity.radius, this.height - entity.radius)
    if (!this.blocked(entity, x, entity.y)) entity.x = x
    if (!this.blocked(entity, entity.x, y)) entity.y = y
  }

  burst(x, y, color) {
    for (let i = 0; i < 6; i++) {
      const angle = this.random() * Math.PI * 2
      const speed = 30 + this.random() * 80
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0.4, color })
    }
  }

  damageEnemy(enemy, damage) {
    if (enemy.health <= 0) return
    enemy.health -= damage
    if (enemy.health > 0) return
    this.enemiesDefeated++
    this.combo++
    this.comboTimer = 3
    this.score += (enemy.boss ? 1000 : 100) * this.combo
    const p = this.player
    p.xp += enemy.boss ? 100 : 25
    while (p.xp >= p.xpToNext) {
      p.xp -= p.xpToNext
      p.xpLevel++
      p.xpToNext = p.xpLevel * 100
      this.emit('xpLevel', p.xpLevel)
    }
    this.burst(enemy.x, enemy.y, '#ff668b')
    this.pickups.push({ x: enemy.x, y: enemy.y, radius: 9, type: 'coin' })
    if (this.random() < 0.3) this.pickups.push({ x: enemy.x + 15, y: enemy.y, radius: 9, type: this.random() < 0.5 ? 'health' : 'speed' })
    this.emit('kill', enemy)
  }

  update(dt, input = {}) {
    if (!Number.isFinite(dt) || dt < 0) throw new RangeError('dt must be a non-negative finite number')
    if (this.state !== 'playing') return
    while (dt > 0 && this.state === 'playing') {
      const step = Math.min(dt, 1 / 120)
      this.tick(step, input)
      dt -= step
    }
  }

  tick(dt, input) {
    this.time += dt
    const p = this.player
    p.fireCooldown = Math.max(0, p.fireCooldown - dt)
    p.invulnerability = Math.max(0, p.invulnerability - dt)
    p.rapidFire = Math.max(0, p.rapidFire - dt)
    p.speedBoost = Math.max(0, p.speedBoost - dt)
    for (const key of ['swordCooldown', 'spellCooldown', 'jumpCooldown', 'dodgeCooldown', 'jumpTime', 'dodgeTime']) p[key] = Math.max(0, p[key] - dt)
    this.comboTimer = Math.max(0, this.comboTimer - dt)
    if (!this.comboTimer) this.combo = 0
    let mx = (input.moveX ?? 0) + (input.right ? 1 : 0) - (input.left ? 1 : 0)
    let my = (input.moveY ?? 0) + (input.down ? 1 : 0) - (input.up ? 1 : 0)
    const magnitude = Math.hypot(mx, my)
    if (magnitude > 1) { mx /= magnitude; my /= magnitude }
    const ax = input.aimX - p.x, ay = input.aimY - p.y
    const aimLength = Math.hypot(ax, ay)
    const aimed = Number.isFinite(aimLength) && aimLength > 0
    const ux = aimed ? ax / aimLength : 0, uy = aimed ? ay / aimLength : 0
    if (input.jump && p.jumpCooldown === 0) { p.jumpTime = 0.4; p.jumpCooldown = 1 }
    if (input.dodge && p.dodgeCooldown === 0 && (magnitude > 0 || aimed)) {
      p.dodgeX = magnitude > 0 ? mx / Math.hypot(mx, my) : ux
      p.dodgeY = magnitude > 0 ? my / Math.hypot(mx, my) : uy
      p.dodgeTime = 0.2
      p.dodgeCooldown = 1
    }
    this.move(p, (p.dodgeTime > 0 ? p.dodgeX * 500 : mx * p.speed * (p.speedBoost > 0 ? 1.5 : 1)) * dt, (p.dodgeTime > 0 ? p.dodgeY * 500 : my * p.speed * (p.speedBoost > 0 ? 1.5 : 1)) * dt)

    if (input.sword && p.swordCooldown === 0 && aimed) {
      p.swordCooldown = 0.5
      for (const enemy of this.enemies) {
        const dx = enemy.x - p.x, dy = enemy.y - p.y, length = Math.hypot(dx, dy)
        if (length <= 55 + enemy.radius && (length === 0 || (dx * ux + dy * uy) / length >= 0.5)) this.damageEnemy(enemy, 40)
      }
      this.emit('sword', p)
    }
    if ((input.spell === 'fire' || input.spell === 'lightning') && p.spellCooldown === 0 && aimed) {
      p.spellCooldown = 1
      if (input.spell === 'fire') {
        this.bullets.push({ x: p.x, y: p.y, vx: ux * 400, vy: uy * 400, radius: 6, damage: 50, life: 2, spell: 'fire' })
      } else {
        let target = null, nearest = Infinity
        for (const enemy of this.enemies) {
          const dx = enemy.x - p.x, dy = enemy.y - p.y, length = Math.hypot(dx, dy)
          if (enemy.health > 0 && length <= 250 + enemy.radius && length < nearest && (length === 0 || (dx * ux + dy * uy) / length >= 0.9)) { target = enemy; nearest = length }
        }
        if (target) { this.damageEnemy(target, 60); this.burst(target.x, target.y, 'yellow') }
      }
      this.emit('spell', input.spell)
    }

    if (input.shoot && p.fireCooldown === 0 && Number.isFinite(input.aimX) && Number.isFinite(input.aimY)) {
      const dx = input.aimX - p.x, dy = input.aimY - p.y
      const length = Math.hypot(dx, dy)
      if (length) {
        this.bullets.push({ x: p.x, y: p.y, vx: dx / length * 600, vy: dy / length * 600, radius: 3, damage: 25, life: 2 })
        this.shots++
        p.fireCooldown = p.rapidFire > 0 ? 0.08 : 0.2
        this.emit('shoot', this.bullets[this.bullets.length - 1])
      }
    }

    for (const enemy of this.enemies) {
      if (enemy.health <= 0) continue
      const dx = p.x - enemy.x, dy = p.y - enemy.y
      const length = Math.hypot(dx, dy)
      if (length) {
        const x = enemy.x, y = enemy.y
        const flank = enemy.type === 'swift' ? 0.5 : 0
        const speed = enemy.speed * (enemy.type === 'warrior' && this.time % 2 < 0.5 ? 1.6 : 1)
        const direction = Math.hypot(1, flank)
        this.move(enemy, (dx - dy * flank) / length / direction * speed * dt, (dy + dx * flank) / length / direction * speed * dt)
        if (Math.hypot(enemy.x - x, enemy.y - y) < enemy.speed * dt * 0.1) {
          this.move(enemy, -dy / length * enemy.speed * dt, dx / length * enemy.speed * dt)
        }
      }
      if (overlap(enemy, p) && p.invulnerability === 0 && p.jumpTime === 0 && p.dodgeTime === 0) {
        p.health = Math.max(0, p.health - enemy.damage)
        p.invulnerability = 0.75
        this.combo = 0
        this.comboTimer = 0
        this.burst(p.x, p.y, 'red')
        this.emit('damage', enemy.damage)
        if (p.health === 0) { this.state = 'gameover'; this.emit('gameover', this.score); return }
      }
    }

    for (const bullet of this.bullets) {
      bullet.x += bullet.vx * dt
      bullet.y += bullet.vy * dt
      bullet.life -= dt
      if (bullet.x < 0 || bullet.x > this.width || bullet.y < 0 || bullet.y > this.height || this.blocked(bullet, bullet.x, bullet.y)) bullet.life = 0
      if (bullet.life <= 0) continue
      for (const enemy of this.enemies) {
        if (enemy.health > 0 && overlap(bullet, enemy)) {
          bullet.life = 0
          if (!bullet.spell) this.hits++
          this.burst(bullet.x, bullet.y, bullet.spell ? 'orange' : 'cyan')
          this.damageEnemy(enemy, bullet.damage)
          break
        }
      }
    }
    this.bullets = this.bullets.filter(b => b.life > 0)
    this.enemies = this.enemies.filter(e => e.health > 0)
    for (const pickup of this.pickups) {
      if (overlap(p, pickup)) {
        if (pickup.type === 'health') p.health = Math.min(p.maxHealth, p.health + 25)
        if (pickup.type === 'rapidFire') p.rapidFire = 8
        if (pickup.type === 'speed') p.speedBoost = 8
        if (pickup.type === 'coin') this.score += 25
        pickup.collected = true
        this.emit('pickup', pickup)
      }
    }
    this.pickups = this.pickups.filter(pickup => !pickup.collected)
    for (const particle of this.particles) {
      particle.x += particle.vx * dt
      particle.y += particle.vy * dt
      particle.life -= dt
    }
    this.particles = this.particles.filter(particle => particle.life > 0)
    if (!this.enemies.length) {
      this.state = this.level === 20 ? 'victory' : 'levelComplete'
      this.emit('levelComplete', this.level)
      if (this.state === 'victory') this.emit('victory', this.score)
    }
  }
}