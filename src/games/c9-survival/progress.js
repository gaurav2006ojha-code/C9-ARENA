import { getProfile } from '../../profile.js'

const prefix = 'c9-arena-c9-survival-progress:'
const cache = new Map()
const metadata = new Map()
const defaults = { highScore: 0, xp: 0, unlockedLevel: 1, musicEnabled: true, effectsEnabled: true, musicVolume: 100, effectsVolume: 100, graphicsQuality: 'auto' }

function nonnegative(value) {
  return Number.isSafeInteger(value) && value >= 0
}

function validSeconds(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
}

function validWeapons(value) {
  return Array.isArray(value) && value.every(weapon => typeof weapon === 'string' && weapon.trim().length > 0)
}

function copyMissions(missions) {
  return { ...missions, collectedWeapons: [...missions.collectedWeapons] }
}

function validField(key, value) {
  if (key === 'musicEnabled' || key === 'effectsEnabled') return typeof value === 'boolean'
  if (key === 'graphicsQuality') return ['auto', 'low', 'medium', 'high'].includes(value)
  if (!nonnegative(value)) return false
  if (key === 'unlockedLevel') return value >= 1
  if (key.endsWith('Volume')) return value <= 100
  return true
}

function playerId() {
  const profile = getProfile()
  if (!profile) throw new Error('Register a profile before using C9 Survival progress')
  return profile.id
}

function load(id) {
  if (!cache.has(id)) {
    let saved
    try { saved = JSON.parse(globalThis.localStorage.getItem(prefix + id)) } catch { /* Use defaults. */ }
    const source = saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
    if ('version' in source && source.version !== 1) throw new Error('Unsupported C9 Survival progress version')
    const missions = source.missions !== null && typeof source.missions === 'object' && !Array.isArray(source.missions) ? source.missions : {}
    metadata.set(id, { source, missions: {
      bestSurvivalSeconds: validSeconds(missions.bestSurvivalSeconds) ? missions.bestSurvivalSeconds : 0,
      totalKills: nonnegative(missions.totalKills) ? missions.totalKills : 0,
      collectedWeapons: validWeapons(missions.collectedWeapons) ? [...new Set(missions.collectedWeapons)] : [],
    } })
    cache.set(id, Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
      [key, validField(key, source[key]) ? source[key] : fallback])))
  }
  return cache.get(id)
}

function save(id, progress) {
  cache.set(id, progress)
  const { source, missions } = metadata.get(id)
  try { globalThis.localStorage.setItem(prefix + id, JSON.stringify({ ...source, ...progress, version: 1, missions })) } catch { /* Continue in memory. */ }
  return { ...progress }
}

export function getC9SurvivalProgress() {
  return { ...load(playerId()) }
}

export function getC9SurvivalMissions() {
  const id = playerId()
  load(id)
  return copyMissions(metadata.get(id).missions)
}

export function recordC9SurvivalMissionRun(run) {
  if (run === null || typeof run !== 'object' || Array.isArray(run) ||
    Object.keys(run).some(key => !['survivalSeconds', 'kills', 'collectedWeapons'].includes(key)) ||
    !validSeconds(run.survivalSeconds) || !nonnegative(run.kills) || !validWeapons(run.collectedWeapons)) {
    throw new TypeError('Invalid C9 Survival mission run')
  }
  const id = playerId()
  const current = load(id)
  const previous = metadata.get(id).missions
  if (!nonnegative(previous.totalKills + run.kills)) throw new RangeError('C9 Survival kills exceed safe range')
  const missions = {
    bestSurvivalSeconds: Math.max(previous.bestSurvivalSeconds, run.survivalSeconds),
    totalKills: previous.totalKills + run.kills,
    collectedWeapons: [...new Set([...previous.collectedWeapons, ...run.collectedWeapons])],
  }
  metadata.get(id).missions = missions
  save(id, current)
  return copyMissions(missions)
}

export function recordC9SurvivalRun(run) {
  if (run === null || typeof run !== 'object' || Array.isArray(run) ||
    Object.keys(run).some(key => !['score', 'xp'].includes(key)) ||
    !nonnegative(run.score) || !nonnegative(run.xp)) throw new TypeError('Invalid C9 Survival run')
  const id = playerId()
  const current = load(id)
  if (!nonnegative(current.xp + run.xp)) throw new RangeError('C9 Survival XP exceeds safe range')
  return save(id, { ...current, highScore: Math.max(current.highScore, run.score), xp: current.xp + run.xp })
}

export function completeC9SurvivalLevel(level) {
  if (!Number.isSafeInteger(level) || level < 1) throw new TypeError('Invalid C9 Survival level')
  const id = playerId()
  const current = load(id)
  if (level > current.unlockedLevel) throw new RangeError('Level is locked')
  if (level === Number.MAX_SAFE_INTEGER) throw new RangeError('C9 Survival level exceeds safe range')
  return save(id, { ...current, unlockedLevel: Math.max(current.unlockedLevel, level + 1) })
}

export function updateC9SurvivalSettings(settings) {
  const keys = ['musicEnabled', 'effectsEnabled', 'musicVolume', 'effectsVolume', 'graphicsQuality']
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings) ||
    Object.keys(settings).some(key => !keys.includes(key) || !validField(key, settings[key]))) {
    throw new TypeError('Invalid C9 Survival settings')
  }
  const id = playerId()
  return save(id, { ...load(id), ...settings })
}