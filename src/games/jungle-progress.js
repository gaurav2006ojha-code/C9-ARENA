import { getProfile } from '../profile.js'

export const JUNGLE_LEVELS = 30
const prefix = 'c9-arena-jungle-progress:'
const cache = new Map()

function defaults() {
  return { unlockedLevel: 1, coins: 0, diamonds: 0, xp: 0, bestScores: {}, bestStars: {} }
}

function nonnegative(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function validStars(value) {
  return Number.isInteger(value) && value >= 1 && value <= 3
}

function validStarMap(stars, scores) {
  return stars !== null && typeof stars === 'object' && !Array.isArray(stars) &&
    Object.entries(stars).every(([level, rating]) => Object.hasOwn(scores, level) && validStars(rating))
}

function valid(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Number.isInteger(value.unlockedLevel) && value.unlockedLevel >= 1 && value.unlockedLevel <= JUNGLE_LEVELS &&
    ['coins', 'diamonds', 'xp'].every(key => nonnegative(value[key])) &&
    value.bestScores !== null && typeof value.bestScores === 'object' && !Array.isArray(value.bestScores) &&
    Object.entries(value.bestScores).every(([level, score]) => /^(?:[1-9]|[12][0-9]|30)$/.test(level) && Number(level) <= value.unlockedLevel && nonnegative(score))
}

function playerId() {
  const profile = getProfile()
  if (!profile) throw new Error('Register a profile before using Jungle progress')
  return profile.id
}

function copy(progress) {
  return { ...progress, bestScores: { ...progress.bestScores }, bestStars: { ...progress.bestStars } }
}

function load(id) {
  if (!cache.has(id)) {
    let progress = defaults()
    try {
      const saved = JSON.parse(globalThis.localStorage.getItem(prefix + id))
      if (valid(saved)) progress = { unlockedLevel: saved.unlockedLevel, coins: saved.coins, diamonds: saved.diamonds, xp: saved.xp, bestScores: { ...saved.bestScores }, bestStars: validStarMap(saved.bestStars, saved.bestScores) ? { ...saved.bestStars } : {} }
    } catch { /* Missing, corrupt, or inaccessible storage. */ }
    cache.set(id, progress)
  }
  return cache.get(id)
}

export function getJungleProgress() {
  return copy(load(playerId()))
}

export function completeJungleLevel(level, rewards) {
  if (!Number.isInteger(level) || level < 1 || level > JUNGLE_LEVELS ||
    rewards === null || typeof rewards !== 'object' || Array.isArray(rewards) ||
    Object.keys(rewards).some(key => !['score', 'coins', 'diamonds', 'xp', 'stars'].includes(key)) ||
    !['score', 'coins', 'diamonds', 'xp'].every(key => nonnegative(rewards[key])) ||
    (Object.hasOwn(rewards, 'stars') && !validStars(rewards.stars))) {
    throw new TypeError('Invalid Jungle level completion')
  }
  const id = playerId()
  const current = load(id)
  if (level > current.unlockedLevel) throw new RangeError('Level is locked')
  if (['coins', 'diamonds', 'xp'].some(key => !Number.isSafeInteger(current[key] + rewards[key]))) {
    throw new RangeError('Jungle rewards exceed safe integer range')
  }
  const progress = {
    unlockedLevel: Math.max(current.unlockedLevel, Math.min(JUNGLE_LEVELS, level + 1)),
    coins: current.coins + rewards.coins,
    diamonds: current.diamonds + rewards.diamonds,
    xp: current.xp + rewards.xp,
    bestScores: { ...current.bestScores, [level]: Math.max(current.bestScores[level] ?? 0, rewards.score) },
    bestStars: { ...current.bestStars },
  }
  if (Object.hasOwn(rewards, 'stars')) progress.bestStars[level] = Math.max(current.bestStars[level] ?? 0, rewards.stars)
  cache.set(id, progress)
  try { globalThis.localStorage.setItem(prefix + id, JSON.stringify(progress)) } catch { /* Continue in memory. */ }
  return copy(progress)
}