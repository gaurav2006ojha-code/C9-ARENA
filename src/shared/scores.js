import { getProfile, recordResult } from '../profile.js'

// Results created before game IDs were introduced all belong to Cyber Arena.
export function getResults(gameId) {
  const results = getProfile()?.results ?? []
  return gameId ? results.filter(result => (result.gameId ?? 'cyber-arena') === gameId) : results
}

export function saveResult(gameId, result) {
  if (typeof gameId !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(gameId) || gameId.length > 40) {
    throw new TypeError('Invalid game ID')
  }
  return recordResult({ ...result, gameId })
}

export function getLeaderboard(gameId, limit = 10) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw new TypeError('Invalid leaderboard limit')
  return getResults(gameId).sort((a, b) => b.score - a.score).slice(0, limit)
}

export function getBestScore(gameId) {
  return getLeaderboard(gameId, 1)[0]?.score ?? 0
}