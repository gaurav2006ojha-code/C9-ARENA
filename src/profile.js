const STORAGE_KEY = 'c9-arena-profile'
const resultFields = ['score', 'enemiesDefeated', 'level', 'time', 'shots', 'hits']
const adventureDefaults = { unlockedLevel: 1, xp: 0, coins: 0, musicEnabled: true, effectsEnabled: true, musicVolume: 100, effectsVolume: 100 }
let current
let loaded = false
let persistent = true

function validResult(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    resultFields.every(field => typeof value[field] === 'number' && Number.isFinite(value[field]) && value[field] >= 0 &&
      (field === 'time' || Number.isSafeInteger(value[field]))) && value.hits <= value.shots &&
    (value.playedAt === undefined || (typeof value.playedAt === 'string' && Number.isFinite(Date.parse(value.playedAt)))) &&
    (value.gameId === undefined || (typeof value.gameId === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.gameId) && value.gameId.length <= 40))
}

function validProfile(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    typeof value.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.id) &&
    typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 40 && value.name === value.name.trim() &&
    (value.gender === 'boy' || value.gender === 'girl') && value.character === value.gender &&
    Array.isArray(value.results) && value.results.every(validResult)
}

function copy(value) {
  return value === null ? null : JSON.parse(JSON.stringify(value))
}

function validAdventureField(key, value) {
  if (key === 'musicEnabled' || key === 'effectsEnabled') return typeof value === 'boolean'
  if (!Number.isSafeInteger(value)) return false
  if (key === 'musicVolume' || key === 'effectsVolume') return value >= 0 && value <= 100
  if (key === 'unlockedLevel') return value >= 1 && value <= 20
  return (key === 'xp' || key === 'coins') && value >= 0
}

function migrateAdventure(value) {
  const source = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
  return Object.fromEntries(Object.entries(adventureDefaults).map(([key, fallback]) =>
    [key, validAdventureField(key, source[key]) ? source[key] : fallback]))
}

function load() {
  if (!loaded) {
    loaded = true
    current = null
    try {
      const saved = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY))
      if (validProfile(saved)) current = { ...saved, adventure: migrateAdventure(saved.adventure) }
    } catch { /* Missing, corrupt, or inaccessible storage. */ }
  }
}

function notify() {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof window.CustomEvent === 'function') {
      window.dispatchEvent(new window.CustomEvent('profilechange', { detail: copy(current) }))
    }
  } catch { /* Notifications must not prevent profile changes. */ }
}

function save() {
  try {
    if (current === null) globalThis.localStorage.removeItem(STORAGE_KEY)
    else globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
    persistent = true
  } catch { persistent = false }
  notify()
}

export function isProfilePersistent() {
  return persistent
}

function createId() {
  const crypto = globalThis.crypto
  if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID()
  if (typeof crypto?.getRandomValues !== 'function') throw new Error('Secure random generation is unavailable')
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function getProfile() {
  load()
  return copy(current)
}

export function registerProfile(name, gender) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40 || (gender !== 'boy' && gender !== 'girl')) {
    throw new TypeError('A non-empty name and boy or girl gender are required')
  }
  const id = createId()
  load()
  current = { id, name: name.trim(), gender, character: gender, results: [], adventure: { ...adventureDefaults } }
  save()
  return copy(current)
}

export function updateProfile(name, gender) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40 || (gender !== 'boy' && gender !== 'girl')) {
    throw new TypeError('A non-empty name and boy or girl gender are required')
  }
  load()
  if (current === null) throw new Error('Register a profile before editing it')
  current = { ...current, name: name.trim(), gender, character: gender }
  save()
  return copy(current)
}

export function resetProfile() {
  load()
  current = null
  save()
}

export function recordResult(result) {
  if (!validResult(result)) throw new TypeError('Invalid game result')
  load()
  if (current === null) throw new Error('Register a profile before recording a result')
  current.results.push({ ...Object.fromEntries(resultFields.map(field => [field, result[field]])), ...(result.gameId === undefined ? {} : { gameId: result.gameId }), playedAt: new Date().toISOString() })
  save()
  return copy(current)
}

export function updateAdventureProgress(update) {
  if (update === null || typeof update !== 'object' || Array.isArray(update) ||
    Object.keys(update).some(key => !Object.hasOwn(adventureDefaults, key) || !validAdventureField(key, update[key]))) {
    throw new TypeError('Invalid adventure progress')
  }
  load()
  if (current === null) throw new Error('Register a profile before updating adventure progress')
  if (['unlockedLevel', 'xp', 'coins'].some(key => update[key] !== undefined && update[key] < current.adventure[key])) {
    throw new TypeError('Adventure progress cannot decrease')
  }
  current.adventure = { ...current.adventure, ...update }
  save()
  return copy(current)
}