import { getProfile } from '../../profile.js'

const prefix = 'c9-arena-c9-survival-campaign:'
const cache = new Map()

export const CAMPAIGN_LEVELS = Object.freeze([
  ['Forest Survival', 'forest', 20, 45, 20],
  ['Desert Warfare', 'desert', 18, 40, 25],
  ['Frozen Mountains', 'snow', 16, 35, 30],
  ['Abandoned City', 'city', 14, 30, 35],
  ['Volcanic Island', 'volcanic', 12, 25, 40],
].map(([name, theme, wait, shrink, damage], index) => Object.freeze({
  level: index + 1,
  name,
  theme,
  zone: Object.freeze({
    damage, damageInterval: 2,
    stages: Object.freeze([Object.freeze({ wait, shrink, x: 100, y: 100, radius: 50 }), Object.freeze({ wait: 10, shrink, x: 100, y: 100, radius: 10 })]),
  }),
})))

const validLevel = level => Number.isSafeInteger(level) && level >= 1 && level <= CAMPAIGN_LEVELS.length
const validScore = score => Number.isSafeInteger(score) && score >= 0
const validTime = time => typeof time === 'number' && Number.isFinite(time) && time >= 0 && time <= Number.MAX_SAFE_INTEGER
const validRecord = record => record !== null && typeof record === 'object' && !Array.isArray(record) && validScore(record.bestScore) && validTime(record.bestSurvivalSeconds)
const copy = state => ({ unlockedLevel: state.unlockedLevel, records: Object.fromEntries(Object.entries(state.records).map(([level, record]) => [level, { ...record }])) })

function playerId() {
  const profile = getProfile()
  if (!profile) throw new Error('Register a profile before using C9 Survival campaign')
  return profile.id
}

function load(id) {
  if (!cache.has(id)) {
    let saved
    try { saved = JSON.parse(globalThis.localStorage.getItem(prefix + id)) } catch { /* Use defaults. */ }
    const source = saved !== null && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
    if ('version' in source && source.version !== 1) throw new Error('Unsupported C9 Survival campaign version')
    const records = {}
    const stored = source.records !== null && typeof source.records === 'object' && !Array.isArray(source.records) ? source.records : {}
    for (let level = 1; level <= CAMPAIGN_LEVELS.length && validRecord(stored[level]); level++) {
      records[level] = { bestScore: stored[level].bestScore, bestSurvivalSeconds: stored[level].bestSurvivalSeconds, bestEliminations: validScore(stored[level].bestEliminations) ? stored[level].bestEliminations : 0 }
    }
    cache.set(id, { unlockedLevel: Math.min(Object.keys(records).length + 1, CAMPAIGN_LEVELS.length), records })
  }
  return cache.get(id)
}

function save(id, state) {
  cache.set(id, state)
  try { globalThis.localStorage.setItem(prefix + id, JSON.stringify({ version: 1, ...state })) } catch { /* Continue in memory. */ }
  return copy(state)
}

export function getC9SurvivalCampaign() {
  return copy(load(playerId()))
}

export function recordC9SurvivalCampaignResult(level, result) {
  if (!validLevel(level)) throw new TypeError('Invalid C9 Survival campaign level')
  if (result === null || typeof result !== 'object' || Array.isArray(result) ||
    Object.keys(result).some(key => !['status', 'score', 'survivalSeconds', 'eliminations'].includes(key)) ||
    !['victory', 'defeat'].includes(result.status) || !validScore(result.score) || !validTime(result.survivalSeconds) || (result.eliminations !== undefined && !validScore(result.eliminations))) {
    throw new TypeError('Invalid C9 Survival campaign result')
  }
  const id = playerId()
  const current = load(id)
  if (level > current.unlockedLevel) throw new RangeError('Level is locked')
  if (result.status !== 'victory') return copy(current)
  const previous = current.records[level]
  const records = { ...current.records, [level]: {
    bestScore: Math.max(previous?.bestScore ?? 0, result.score),
    bestSurvivalSeconds: Math.max(previous?.bestSurvivalSeconds ?? 0, result.survivalSeconds),
    bestEliminations: Math.max(previous?.bestEliminations ?? 0, result.eliminations ?? 0),
  } }
  return save(id, { unlockedLevel: Math.min(Math.max(current.unlockedLevel, level + 1), CAMPAIGN_LEVELS.length), records })
}

export function resetC9SurvivalCampaign() {
  const id = playerId()
  load(id)
  return save(id, { unlockedLevel: 1, records: {} })
}