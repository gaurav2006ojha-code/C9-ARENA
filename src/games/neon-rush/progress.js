import { getProfile } from '../../profile.js'

export const NEON_RUSH_LEVELS = 7
const prefix = 'c9-arena-neon-rush-progress:'
const cache = new Map()
const defaults = { highScore: 0, totalDistance: 0, coins: 0, xp: 0, musicVolume: 100, effectsVolume: 100, unlockedLevel: 1 }

function nonnegative(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function distance(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
}

function volume(value) {
  return Number.isInteger(value) && value >= 0 && value <= 100
}

function level(value) {
  return Number.isInteger(value) && value >= 1 && value <= NEON_RUSH_LEVELS
}

function playerId() {
  const profile = getProfile()
  if (!profile) throw new Error('Register a profile before using Neon Rush progress')
  return profile.id
}

function load(id) {
  if (!cache.has(id)) {
    let saved
    try { saved = JSON.parse(globalThis.localStorage.getItem(prefix + id)) } catch { /* Use defaults. */ }
    const source = saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
    cache.set(id, Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => {
      const valid = key === 'totalDistance' ? distance : key.endsWith('Volume') ? volume : key === 'unlockedLevel' ? level : nonnegative
      return [key, valid(source[key]) ? source[key] : fallback]
    })))
  }
  return cache.get(id)
}

function save(id, progress) {
  cache.set(id, progress)
  try { globalThis.localStorage.setItem(prefix + id, JSON.stringify(progress)) } catch { /* Continue in memory. */ }
  return { ...progress }
}

export function getNeonRushProgress() {
  return { ...load(playerId()) }
}

export function recordNeonRushRun(run) {
  if (run === null || typeof run !== 'object' || Array.isArray(run) ||
    Object.keys(run).some(key => !['score', 'distance', 'coins', 'xp'].includes(key)) ||
    !nonnegative(run.score) || !distance(run.distance) || !nonnegative(run.coins) || !nonnegative(run.xp)) {
    throw new TypeError('Invalid Neon Rush run')
  }
  const id = playerId()
  const current = load(id)
  if (!distance(current.totalDistance + run.distance) ||
    !nonnegative(current.coins + run.coins) || !nonnegative(current.xp + run.xp)) {
    throw new RangeError('Neon Rush totals exceed safe range')
  }
  return save(id, { ...current, highScore: Math.max(current.highScore, run.score), totalDistance: current.totalDistance + run.distance, coins: current.coins + run.coins, xp: current.xp + run.xp })
}

export function updateNeonRushSettings(settings) {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings) ||
    Object.keys(settings).some(key => !['musicVolume', 'effectsVolume'].includes(key) || !volume(settings[key]))) {
    throw new TypeError('Invalid Neon Rush settings')
  }
  const id = playerId()
  return save(id, { ...load(id), ...settings })
}

export function completeNeonRushLevel(completedLevel) {
  if (!level(completedLevel)) throw new TypeError('Invalid Neon Rush level')
  const id = playerId()
  const current = load(id)
  if (completedLevel > current.unlockedLevel) throw new RangeError('Level is locked')
  return save(id, { ...current, unlockedLevel: Math.max(current.unlockedLevel, Math.min(NEON_RUSH_LEVELS, completedLevel + 1)) })
}