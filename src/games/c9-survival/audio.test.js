import { beforeEach, describe, expect, it, vi } from 'vitest'

const { instances, context } = vi.hoisted(() => ({ instances: [], context: { state: 'running', resume: vi.fn() } }))
vi.mock('howler', () => ({
  Howler: { ctx: context },
  Howl: class {
    constructor(options) {
      this.options = options
      this.volume = vi.fn()
      this.play = vi.fn(() => { this.active = true })
      this.playing = vi.fn(() => Boolean(this.active))
      this.stop = vi.fn(() => { this.active = false })
      this.unload = vi.fn()
      instances.push(this)
    }
  },
}))

import { SurvivalAudio } from './audio.js'

beforeEach(() => { instances.length = 0; context.state = 'running'; context.resume.mockReset() })

describe('SurvivalAudio', () => {
  it('initializes real generated WAV sources once and resumes a suspended context', async () => {
    const audio = new SurvivalAudio()
    context.state = 'suspended'
    await audio.unlock()
    expect(instances).toHaveLength(12)
    expect(instances.every(sound => sound.options.src[0].startsWith('data:audio/wav;base64,UklGR'))).toBe(true)
    expect(context.resume).toHaveBeenCalledOnce()
    await audio.unlock()
    expect(instances).toHaveLength(12)
    audio.destroy()
  })

  it('controls music and effects independently and dispatches survival events', async () => {
    const audio = new SurvivalAudio()
    audio.setVolume(0.8)
    audio.setMusicVolume(0.5)
    audio.setEffectsVolume(0.25)
    await audio.unlock()
    expect(audio.tracks.environment.volume).toHaveBeenLastCalledWith(0.4)
    expect(audio.sounds.shoot.volume).toHaveBeenLastCalledWith(0.2)
    audio.setMusicMuted(true)
    expect(audio.tracks.environment.volume).toHaveBeenLastCalledWith(0)
    expect(audio.sounds.shoot.volume).toHaveBeenLastCalledWith(0.2)
    audio.setEffectsMuted(true)
    audio.setMusicMuted(false)
    expect(audio.tracks.environment.volume).toHaveBeenLastCalledWith(0.4)
    expect(audio.sounds.shoot.volume).toHaveBeenLastCalledWith(0)
    for (const name of ['shoot', 'hit', 'pickup', 'victory', 'defeat']) {
      audio[name]()
      expect(audio.sounds[name].play).toHaveBeenCalledOnce()
    }
    audio.destroy()
  })

  it('switches and stops music and unloads only its own sounds on destruction', async () => {
    const audio = new SurvivalAudio()
    const other = new SurvivalAudio()
    await audio.unlock()
    await other.unlock()
    audio.startMusic('environment')
    const environment = audio.tracks.environment
    expect(environment.play).toHaveBeenCalledOnce()
    audio.startMusic('boss')
    expect(environment.stop).toHaveBeenCalledOnce()
    expect(audio.tracks.boss.play).toHaveBeenCalledOnce()
    audio.stopMusic()
    expect(audio.tracks.boss.stop).toHaveBeenCalledOnce()
    const owned = [...Object.values(audio.tracks), ...Object.values(audio.sounds)]
    audio.destroy()
    audio.destroy()
    owned.forEach(sound => expect(sound.unload).toHaveBeenCalledOnce())
    expect(other.tracks.default.unload).not.toHaveBeenCalled()
    await audio.unlock()
    audio.shoot()
    expect(instances).toHaveLength(24)
    other.destroy()
  })
})