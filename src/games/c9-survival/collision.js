// Collision footprints match the fixed landmarks in world.js at islandRadius 145.
const scale = 145 / 80
const rect = (x, y, width, depth) => ({ x: 100 + x * scale, y: 100 + y * scale, halfX: width * scale / 2 + 0.45, halfY: depth * scale / 2 + 0.45 })
const village = [-32, -24]
const forest = [28, -28]
const ruins = [30.4, 28]
const camp = [-28, 32]
export const SOLID_FOOTPRINTS = [
  ...[[-5, 0], [5, 2], [0, -9]].map(([x, y]) => rect(village[0] + x, village[1] + y, 7, 6)),
  ...[[0, 0], [7, 3], [-6, 5], [3, -8], [-8, -6], [10, -7], [-2, 10], [14, 8], [-13, 1], [5, 14], [-12, -13], [14, -14], [-8, 15]].map(([x, y]) => rect(forest[0] + x, forest[1] + y, 1.3, 1.3)),
  ...[[-8, -5], [8, -5], [-8, 5], [8, 5]].map(([x, y]) => rect(ruins[0] + x, ruins[1] + y, 1.6, 1.6)),
  rect(ruins[0], ruins[1] - 5, 12, 1),
  ...[-5, 5].map(x => rect(camp[0] + x, camp[1], 4, 4)),
]

const blocked = (x, y) => SOLID_FOOTPRINTS.some(box => Math.abs(x - box.x) < box.halfX && Math.abs(y - box.y) < box.halfY)

// Substeps prevent crossing thin walls; separate axes allow sliding along them.
export function resolvePlayerMovement(x, y, nextX, nextY) {
  const steps = Math.max(1, Math.ceil(Math.hypot(nextX - x, nextY - y) / 0.25))
  const dx = (nextX - x) / steps, dy = (nextY - y) / steps
  for (let i = 0; i < steps; i++) {
    if (!blocked(x + dx, y)) x += dx
    if (!blocked(x, y + dy)) y += dy
  }
  return { x, y }
}