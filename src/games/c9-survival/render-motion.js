const pose = actor => ({ x: actor?.x, y: actor?.y, height: actor?.height })

const capture = state => ({
  player: pose(state?.player),
  bots: new Map((Array.isArray(state?.bots) ? state.bots : []).map((bot, index) => [bot.id ?? index, pose(bot)])),
})

function interpolateActor(actor, previous, alpha) {
  if (!actor) return actor
  const result = { ...actor }
  for (const key of ['x', 'y', 'height']) {
    if (Number.isFinite(actor[key]) && Number.isFinite(previous?.[key])) result[key] = previous[key] + (actor[key] - previous[key]) * alpha
  }
  return result
}

export function createRenderMotion() {
  let previous = null

  return {
    reset(state) {
      previous = capture(state)
    },
    advance(state) {
      previous = capture(state)
    },
    interpolate(state, fraction = 0) {
      const alpha = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0
      const current = capture(state)
      const prior = previous || current
      return {
        player: interpolateActor(state?.player, prior.player, alpha),
        bots: (Array.isArray(state?.bots) ? state.bots : []).map((bot, index) => interpolateActor(bot, prior.bots.get(bot.id ?? index), alpha)),
      }
    },
  }
}