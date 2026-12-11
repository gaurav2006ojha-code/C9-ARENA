import { describe, expect, it, vi } from 'vitest'
import { drawEnvironment, getEnvironmentTheme } from './environment.js'

function context() {
  const calls = []
  const gradient = { addColorStop: (...args) => calls.push(['color', ...args]) }
  const ctx = { calls, createLinearGradient: () => gradient }
  for (const method of ['save', 'restore', 'beginPath', 'moveTo', 'lineTo', 'closePath', 'fill', 'fillRect', 'arc', 'quadraticCurveTo']) {
    ctx[method] = (...args) => calls.push([method, ...args])
  }
  return ctx
}

describe('environments', () => {
  it.each([[1, 'village'], [5, 'village'], [6, 'haunted'], [10, 'haunted'], [11, 'forest'], [15, 'forest'], [16, 'kingdom'], [20, 'kingdom'], [21, 'kingdom'], [0, 'village'], [NaN, 'village']])('selects level %s', (level, theme) => {
    expect(getEnvironmentTheme(level)).toBe(theme)
  })

  it('draws all themes deterministically and restores canvas state', () => {
    for (const level of [1, 6, 11, 16]) {
      const a = context(), b = context()
      const options = { width: 800, height: 600, level, camera: { x: -100, y: 200 }, time: 3 }
      drawEnvironment(a, options)
      drawEnvironment(b, options)
      expect(a.calls).toEqual(b.calls)
      expect(a.calls[0]).toEqual(['save'])
      expect(a.calls.at(-1)).toEqual(['restore'])
      expect(a.calls.filter(call => call[0] === 'arc').length).toBeGreaterThan(10)
    }
  })

  it('animates and responds to camera movement', () => {
    const render = (time, x) => {
      const ctx = context()
      drawEnvironment(ctx, { width: 800, height: 600, level: 11, camera: { x, y: 0 }, time })
      return ctx.calls
    }
    expect(render(0, 0)).not.toEqual(render(1, 0))
    expect(render(0, 0)).not.toEqual(render(0, 100))
  })

  it('does nothing for an empty viewport', () => {
    const ctx = context()
    ctx.save = vi.fn()
    drawEnvironment(ctx, { width: 0, height: 100 })
    expect(ctx.save).not.toHaveBeenCalled()
  })
})