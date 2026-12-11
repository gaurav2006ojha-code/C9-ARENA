import { describe, expect, it, vi } from 'vitest'
import { createGameLauncher, games } from './registry.js'

describe('game registry', () => {
  it('uses unique ids and exposes all four playable games', () => {
    expect(new Set(games.map(game => game.id)).size).toBe(games.length)
    expect(games.map(game => game.id)).toEqual(['cyber-arena', 'jungle-monster-quest', 'neon-rush', 'c9-survival'])
    expect(games.every(game => typeof game.load === 'function')).toBe(true)
  })

  it('launches by id, blocks duplicates, and allows reopening after close', async () => {
    let close
    let resolveLoad
    const open = vi.fn(onClose => { close = onClose })
    const load = vi.fn(() => new Promise(resolve => { resolveLoad = resolve }))
    const launch = createGameLauncher([{ id: 'preview' }, { id: 'play', load }])
    expect(await launch('unknown')).toBe(false)
    expect(await launch('preview')).toBe(false)
    const pending = launch('play')
    expect(await launch('play')).toBe(false)
    resolveLoad(open)
    expect(await pending).toBe(true)
    expect(await launch('play')).toBe(false)
    close()
    const reopening = launch('play')
    resolveLoad(open)
    expect(await reopening).toBe(true)
    expect(open).toHaveBeenCalledTimes(2)
  })

  it('allows retry after loading or opening fails', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('load')).mockResolvedValueOnce(() => { throw new Error('open') }).mockResolvedValue(() => {})
    const launch = createGameLauncher([{ id: 'play', load }])
    await expect(launch('play')).rejects.toThrow('load')
    await expect(launch('play')).rejects.toThrow('open')
    expect(await launch('play')).toBe(true)
  })
})