// Drawing coordinates are centered on the entity; time is in seconds.
const polygon = (ctx, points, fill, stroke = '#14172b') => {
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 0.8; ctx.stroke() }
}

const line = (ctx, points, color, width = 1) => {
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.stroke()
}

const bar = (ctx, entity, width, offset) => {
  if (!Number.isFinite(entity.health) || !(entity.maxHealth > 0)) return
  const ratio = Math.max(0, Math.min(1, entity.health / entity.maxHealth))
  ctx.fillStyle = '#14172b'
  ctx.fillRect(-width / 2 - 1, offset - 1, width + 2, 4)
  ctx.fillStyle = '#493449'
  ctx.fillRect(-width / 2, offset, width, 2)
  ctx.fillStyle = ratio > 0.5 ? '#5ff5bb' : ratio > 0.25 ? '#ffca69' : '#ff627c'
  ctx.fillRect(-width / 2, offset, width * ratio, 2)
}

/**
 * Draw a player at entity.x/y. Options: gender ('boy' or 'girl'), direction
 * (radians, 0 = right), moving, shooting/attacking, jumping, damage, dying,
 * dead, deathProgress (0–1), time (seconds), healthBar.
 * entity.radius controls scale; health/maxHealth are used by the optional bar.
 */
export function drawPlayer(ctx, entity, options = {}) {
  const { gender = 'boy', direction = 0, moving = false, shooting = false,
    attacking = false, jumping = false, damage = false, dying = false,
    dead = false, deathProgress = dead ? 1 : dying ? 0.6 : 0,
    time = 0, healthBar = true } = options
  const death = Math.max(0, Math.min(1, deathProgress))
  const stride = moving && !death ? Math.sin(time * 12) * 2.4 : 0
  const bob = jumping ? -3 - Math.abs(Math.sin(time * 8)) * 2 : moving ? -Math.abs(Math.sin(time * 12)) : Math.sin(time * 3) * 0.3
  const swing = (shooting || attacking) && !death ? Math.sin(time * 18) * 3 : 0
  const girl = gender === 'girl'
  ctx.save()
  ctx.translate(entity.x, entity.y)
  ctx.scale((entity.radius ?? 12) / 12, (entity.radius ?? 12) / 12)
  if (healthBar) bar(ctx, entity, 24, -19)
  ctx.rotate(direction)
  ctx.translate(0, bob)
  ctx.rotate(death * 1.3)
  ctx.globalAlpha *= 1 - death * 0.65

  polygon(ctx, [[-5, -6], [-12, -9 - stride * 0.3], [-10, 0], [-12, 9 + stride * 0.3], [-5, 6]], girl ? '#70385e' : '#284d62')
  polygon(ctx, [[-7, -6 + stride], [-12, -7 + stride], [-13, -3 + stride], [-7, -2 + stride]], '#594031')
  polygon(ctx, [[-7, 2 - stride], [-13, 3 - stride], [-12, 7 - stride], [-7, 6 - stride]], '#594031')
  polygon(ctx, [[-8, -7], [-2, -9], [4, -6], [5, 6], [-2, 9], [-8, 7]], damage ? '#fff1ed' : girl ? '#9b507c' : '#437b70')
  line(ctx, [[-7, -5], [-5, 0], [-7, 5]], '#e6c77e', 1.2)
  polygon(ctx, [[-5, -7], [-2, -8], [0, -6], [-1, -4]], '#e3c88a')
  polygon(ctx, [[-5, 7], [-2, 8], [0, 6], [-1, 4]], '#e3c88a')
  if (girl) polygon(ctx, [[-4, -5], [-9, -8], [-11, -5], [-9, 0], [-11, 5], [-8, 8], [-3, 5]], '#5b3142')
  polygon(ctx, [[-3, -6], [3, -7], [7, -4], [8, 0], [7, 4], [3, 7], [-3, 6], [-5, 3], [-5, -3]], damage ? '#ffffff' : '#e7aa85')
  polygon(ctx, girl
    ? [[-5, -5], [-2, -8], [4, -8], [7, -5], [4, -3], [1, -4], [-2, -2], [-4, 3], [-6, 2]]
    : [[-6, -4], [-5, -8], [-2, -7], [0, -9], [3, -7], [6, -7], [7, -4], [3, -3], [0, -4], [-2, -2], [-5, -1]], girl ? '#794456' : '#604337')
  line(ctx, [[5, -3], [6, -2]], '#302536', 1)
  line(ctx, [[5, 2], [6, 3]], '#302536', 1)
  polygon(ctx, [[1, 7], [5, 5], [9, 5 + swing], [9, 8 + swing], [4, 9]], '#dba17d')
  line(ctx, [[8, 7 + swing], [13, 7 + swing]], '#69452d', 2)
  polygon(ctx, [[11, 5 + swing], [17, 5 + swing], [20, 7 + swing], [17, 9 + swing], [11, 9 + swing]], '#dce4da', '#594b42')
  line(ctx, [[11, 4 + swing], [11, 10 + swing]], '#eac46d', 1.5)
  if (shooting || attacking) line(ctx, [[17, 2 + swing], [21, 5 + swing], [22, 9 + swing]], '#fff1a8', 1)
  ctx.restore()
}

const monsterShapes = {
  drone(ctx, pulse) {
    polygon(ctx, [[-3, -5], [-11, -10 - pulse], [-8, -2], [-11, 0], [-8, 2], [-11, 10 + pulse], [-3, 5]], '#563c59')
    polygon(ctx, [[-7, -5], [-2, -7], [4, -5], [7, 0], [4, 5], [-2, 7], [-7, 5]], '#885463')
    polygon(ctx, [[-2, -6], [1, -10], [3, -5], [6, -4], [8, 0], [6, 4], [3, 5], [1, 10], [-2, 6]], '#b96b70')
    line(ctx, [[3, -3], [6, -2]], '#ffe584', 1.4)
    line(ctx, [[3, 3], [6, 2]], '#ffe584', 1.4)
    line(ctx, [[7, -1], [8, 0], [7, 1]], '#f5d6b1', 1)
  },
  swift(ctx, pulse) {
    polygon(ctx, [[-4, -4], [-12, -11 - pulse], [-9, -3], [-12, 0], [-9, 3], [-12, 11 + pulse], [-4, 4]], '#703f63')
    polygon(ctx, [[-7, -4], [-2, -6], [5, -4], [9, 0], [5, 4], [-2, 6], [-7, 4]], '#c06982')
    polygon(ctx, [[0, -5], [2, -9], [4, -4], [8, -2], [10, 0], [8, 2], [4, 4], [2, 9], [0, 5]], '#df9b9b')
    line(ctx, [[5, -2], [7, -1]], '#fff19b', 1.2)
    line(ctx, [[5, 2], [7, 1]], '#fff19b', 1.2)
  },
  tank(ctx, pulse) {
    polygon(ctx, [[-9, -7], [-6, -10], [3, -10], [7, -7], [7, 7], [3, 10], [-6, 10], [-9, 7]], '#525b43')
    polygon(ctx, [[-7, -8], [-3, -10], [0, -7], [-2, -4], [-7, -4]], '#a08d67')
    polygon(ctx, [[-7, 8], [-3, 10], [0, 7], [-2, 4], [-7, 4]], '#a08d67')
    polygon(ctx, [[-3, -6], [2, -7], [7, -5], [9, 0], [7, 5], [2, 7], [-3, 6], [-5, 0]], '#879b60')
    polygon(ctx, [[1, -5], [6, -6], [12, -9], [8, -3]], '#879b60')
    polygon(ctx, [[1, 5], [6, 6], [12, 9], [8, 3]], '#879b60')
    line(ctx, [[5, -3], [7, -2]], '#f8db71', 1.5)
    line(ctx, [[5, 3], [7, 2]], '#f8db71', 1.5)
    line(ctx, [[8, -2], [10 + pulse, 0], [8, 2]], '#e9d2a3', 1)
  },
  warrior(ctx, pulse) {
    polygon(ctx, [[-8, -6], [-12, -8], [-10, -2], [-12, 3], [-10, 8], [-6, 6]], '#493439')
    polygon(ctx, [[-8, -7], [-2, -9], [4, -6], [5, 6], [-2, 9], [-8, 7]], '#796351')
    polygon(ctx, [[-3, -5], [0, -8], [3, -6], [6, -5], [8, 0], [6, 5], [3, 6], [0, 8], [-3, 5]], '#a85b52')
    polygon(ctx, [[-1, -7], [0, -12], [4, -6]], '#e2c89d')
    polygon(ctx, [[-1, 7], [0, 12], [4, 6]], '#e2c89d')
    line(ctx, [[4, -3], [6, -2]], '#ffd46f', 1.4)
    line(ctx, [[4, 3], [6, 2]], '#ffd46f', 1.4)
    line(ctx, [[2, 8], [11 + pulse, 8]], '#654b37', 2)
    polygon(ctx, [[9 + pulse, 5], [14 + pulse, 6], [16 + pulse, 8], [14 + pulse, 10], [9 + pulse, 11]], '#b7b2a1')
  },
  boss(ctx, pulse) {
    polygon(ctx, [[-5, -7], [-13, -14 - pulse], [-11, -4], [-14, 0], [-11, 4], [-13, 14 + pulse], [-5, 7]], '#4e304a')
    polygon(ctx, [[-9, -7], [-4, -11], [4, -10], [9, -6], [9, 6], [4, 10], [-4, 11], [-9, 7]], '#713c46')
    polygon(ctx, [[-4, -7], [2, -9], [8, -6], [11, 0], [8, 6], [2, 9], [-4, 7], [-7, 0]], '#b45b58')
    polygon(ctx, [[-2, -8], [-3, -14], [1, -12], [4, -8]], '#ead0a0')
    polygon(ctx, [[-2, 8], [-3, 14], [1, 12], [4, 8]], '#ead0a0')
    line(ctx, [[4, -4], [8, -2]], '#ffdf74', 2)
    line(ctx, [[4, 4], [8, 2]], '#ffdf74', 2)
    line(ctx, [[9, -2], [11, 0], [9, 2]], '#f4d2a3', 1.2)
    polygon(ctx, [[-7, -4], [-5, 0], [-7, 4], [-9, 0]], '#e3b866')
  },
}

/**
 * Draw an enemy entity with type drone/swift/tank/warrior/boss. Options:
 * direction (radians, 0 = right), time (seconds), moving, attacking, jumping,
 * damage, dying, dead, deathProgress (0–1), healthBar.
 * Unknown types use the drone artwork; entity.boss selects boss if type is absent.
 */
export function drawMonster(ctx, entity, options = {}) {
  const { direction = 0, time = 0, moving = true, attacking = false,
    jumping = false, damage = false, dying = false, dead = false,
    deathProgress = dead ? 1 : dying ? 0.6 : 0, healthBar = true } = options
  const type = entity.type ?? (entity.boss ? 'boss' : 'drone')
  const shape = Object.hasOwn(monsterShapes, type) ? monsterShapes[type] : monsterShapes.drone
  const death = Math.max(0, Math.min(1, deathProgress))
  const pulse = moving && !death ? Math.sin(time * (type === 'swift' ? 12 : 5)) : 0
  ctx.save()
  ctx.translate(entity.x, entity.y)
  ctx.scale((entity.radius ?? 13) / 12, (entity.radius ?? 13) / 12)
  if (healthBar) bar(ctx, entity, type === 'boss' ? 30 : 22, -18)
  ctx.rotate(direction)
  ctx.translate(attacking && !death ? Math.sin(time * 16) * 2 : 0, jumping ? -3 - Math.abs(Math.sin(time * 8)) * 2 : pulse * 0.6)
  ctx.rotate(death * 1.3)
  ctx.globalAlpha *= 1 - death * 0.65
  shape(ctx, pulse)
  if (damage) {
    ctx.globalAlpha *= 0.55
    polygon(ctx, [[-8, -6], [4, -8], [10, 0], [4, 8], [-8, 6], [-10, 0]], '#ffffff', null)
  }
  ctx.restore()
}