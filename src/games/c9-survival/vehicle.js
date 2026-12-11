import { SOLID_FOOTPRINTS } from './collision.js'

// Gameplay coordinates: x/y in [0, 200], heading 0 points along +y.
// State is caller-owned and mutated by these functions. Seconds are limited to
// one per update; hosts should use a fixed timestep for reproducible results.
export const JEEP = Object.freeze({ radius: 2, entryRadius: 4, exitSpeed: 1, maxSpeed: 24, maxReverseSpeed: 10, acceleration: 12, brake: 24, drag: 4, handbrake: 35, turnSpeed: 1.4 })

const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const approach = (value, target, amount) => value < target ? Math.min(value + amount, target) : Math.max(value - amount, target)
const blocked = (x, y, radius) => x - radius < 0 || x + radius > 200 || y - radius < 0 || y + radius > 200 || SOLID_FOOTPRINTS.some(box => {
  const dx = Math.max(Math.abs(x - box.x) - box.halfX, 0)
  const dy = Math.max(Math.abs(y - box.y) - box.halfY, 0)
  return dx * dx + dy * dy <= radius * radius
})
const clearPath = (a, b) => !SOLID_FOOTPRINTS.some(box => {
  let low = 0, high = 1
  for (const [origin, delta, min, max] of [[a.x, b.x - a.x, box.x - box.halfX, box.x + box.halfX], [a.y, b.y - a.y, box.y - box.halfY, box.y + box.halfY]]) {
    if (delta === 0) { if (origin < min || origin > max) return false; continue }
    const first = (min - origin) / delta, second = (max - origin) / delta
    low = Math.max(low, Math.min(first, second)); high = Math.min(high, Math.max(first, second))
    if (low > high) return false
  }
  return true
})

export function createJeep({ x = 100, y = 100, heading = 0 } = {}) {
  if (![x, y, heading].every(Number.isFinite) || blocked(x, y, JEEP.radius)) throw new TypeError('Invalid jeep position or heading')
  return { x, y, heading, speed: 0, occupied: false }
}

// Entry does not move the player; the host should attach it to the jeep.
export function enterJeep(jeep, player) {
  if (jeep.occupied || !player || !Number.isFinite(player.x) || !Number.isFinite(player.y) || Math.hypot(player.x - jeep.x, player.y - jeep.y) > JEEP.entryRadius || blocked(player.x, player.y, 0) || !clearPath(jeep, player)) return false
  jeep.occupied = true
  return true
}

// Returns an unblocked player position or null; unsuccessful exits retain occupancy.
export function exitJeep(jeep) {
  if (!jeep.occupied || Math.abs(jeep.speed) > JEEP.exitSpeed) return null
  for (const angle of [Math.PI / 2, -Math.PI / 2, Math.PI, 0]) {
    const heading = jeep.heading + angle
    const x = jeep.x + Math.sin(heading) * (JEEP.radius + 1)
    const y = jeep.y + Math.cos(heading) * (JEEP.radius + 1)
    if (!blocked(x, y, 0) && clearPath(jeep, { x, y })) {
      jeep.occupied = false
      return { x, y }
    }
  }
  return null
}

// throttle and steer are -1..1; brake and handbrake are booleans. Reverse
// throttle first brakes forward motion and vice versa. Unoccupied jeeps coast.
export function updateJeep(jeep, input = {}, dt = 0) {
  if (!Number.isFinite(dt) || dt < 0 || dt > 1) throw new RangeError('Invalid vehicle timestep')
  const throttle = jeep.occupied && Number.isFinite(input.throttle) ? clamp(input.throttle, -1, 1) : 0
  const steer = jeep.occupied && Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : 0
  const brake = jeep.occupied && input.brake
  const handbrake = jeep.occupied && input.handbrake
  const steps = Math.ceil(dt / 0.02)
  const step = dt / steps
  for (let i = 0; i < steps; i++) {
    if (handbrake || brake) jeep.speed = approach(jeep.speed, 0, (handbrake ? JEEP.handbrake : JEEP.brake) * step)
    else if (!throttle) jeep.speed = approach(jeep.speed, 0, JEEP.drag * step)
    else if (jeep.speed * throttle < 0) jeep.speed = approach(jeep.speed, 0, JEEP.brake * Math.abs(throttle) * step)
    else jeep.speed = clamp(jeep.speed + throttle * JEEP.acceleration * step, -JEEP.maxReverseSpeed, JEEP.maxSpeed)
    const heading = jeep.heading + steer * JEEP.turnSpeed * clamp(jeep.speed / JEEP.maxReverseSpeed, -1, 1) * step
    const x = jeep.x + Math.sin(heading) * jeep.speed * step
    const y = jeep.y + Math.cos(heading) * jeep.speed * step
    if (blocked(x, y, JEEP.radius)) { jeep.speed = 0; break }
    jeep.x = x; jeep.y = y; jeep.heading = heading
  }
  return jeep
}