export const WORLD_NAMES = ['Green Jungle', 'Mountain Adventure', 'Haunted Forest', 'Desert Kingdom', 'Ice World', 'Dragon Castle']
export const LEVEL_COUNT = 30

export function getLevel(number) {
  if (!Number.isInteger(number) || number < 1 || number > LEVEL_COUNT) {
    throw new RangeError('Level must be an integer from 1 to 30')
  }
  const world = Math.floor((number - 1) / 5)
  const stage = (number - 1) % 5
  return {
    number, world, stage, worldName: WORLD_NAMES[world],
    boss: stage === 4,
    enemyHealth: 2 + Math.floor(world / 2),
    enemySpeed: 45 + world * 8 + stage * 3,
    background: [0x72c9a0, 0x92b7cc, 0x555f75, 0xe7be79, 0xadd8ee, 0x71547d][world],
  }
}

export function nextLevel(number) {
  getLevel(number)
  return number < LEVEL_COUNT ? number + 1 : null
}