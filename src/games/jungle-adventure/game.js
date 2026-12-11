import Phaser from 'phaser'
import { gsap } from 'gsap'
import { CyberAudio } from '../../cyber/audio.js'
import { getProfile, updateAdventureProgress } from '../../profile.js'
import { getBestScore, saveResult } from '../../shared/scores.js'
import { getJungleProgress, completeJungleLevel } from '../jungle-progress.js'
import { JungleAdventureScene } from './scene.js'
import { WORLD_NAMES, LEVEL_COUNT } from './levels.js'
import './game.css'

const GAME_ID = 'jungle-monster-quest'

// The only boundary coupled to the independently developed scene and progress APIs.
function createQuestAdapter(parent, handlers, gender) {
  const scene = new JungleAdventureScene()
  let game
  let ready = false
  let pendingLevel = null
  let disposed = false
  let paused = false
  let events
  game = new Phaser.Game({
    type: Phaser.AUTO, parent, width: 960, height: 600,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    physics: { default: 'arcade', arcade: { gravity: { y: 900 }, debug: false } },
    scene: [],
    callbacks: { postBoot: bootedGame => {
      if (disposed) return
      bootedGame.scene.add('JungleAdventure', scene, false)
      events = scene.sys.events
      events.on('state', handlers.state)
      events.on('gameover', handlers.gameover)
      events.on('complete', handlers.complete)
      events.on('attack', handlers.attack)
      events.on('pickup', handlers.pickup)
      ready = true
      if (pendingLevel !== null) {
        bootedGame.scene.start('JungleAdventure', { level: pendingLevel, gender, touchControls: false })
        if (paused) bootedGame.scene.pause('JungleAdventure')
      }
    } },
  })
  return {
    progress: () => getJungleProgress(),
    complete: (level, rewards) => completeJungleLevel(level, rewards),
    start(level) {
      pendingLevel = level
      paused = false
      if (ready) {
        game.scene.stop('JungleAdventure')
        game.scene.start('JungleAdventure', { level, gender, touchControls: false })
      }
    },
    pause: () => { paused = true; if (ready) game.scene.pause('JungleAdventure') },
    resume: () => { paused = false; if (ready) game.scene.resume('JungleAdventure') },
    stop: () => { pendingLevel = null; if (ready) game.scene.stop('JungleAdventure') },
    controls: controls => { if (ready && scene.sys.isActive()) scene.setControls(controls) },
    destroy() {
      disposed = true
      events?.off('state', handlers.state)
      events?.off('gameover', handlers.gameover)
      events?.off('complete', handlers.complete)
      events?.off('attack', handlers.attack)
      events?.off('pickup', handlers.pickup)
      game.destroy(true)
    },
  }
}

export function openJungleQuest(onClose = () => {}) {
  const previous = document.activeElement
  const profile = getProfile()
  const root = document.createElement('section')
  root.className = 'jungle-quest'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'Jungle Monster Quest')
  root.innerHTML = `<div class="jungle-canvas" tabindex="-1" aria-label="Game field. Move with A and D or arrow keys, jump with W, up or space, attack with X."></div>
    <header class="jungle-header"><div class="jungle-brand">✦ JUNGLE <span>MONSTER QUEST</span></div><div><button data-action="settings" aria-label="Settings">⚙</button><button data-action="close" aria-label="Close Jungle Monster Quest">×</button></div></header>
    <div class="jungle-hud" hidden><span data-player></span><span>LEVEL <b data-level>1</b></span><span>HEALTH <b data-health>5</b></span><span>SCORE <b data-score>0</b></span><span>COINS <b data-coins>0</b></span><span>GEMS <b data-diamonds>0</b></span><span>XP <b data-xp>0</b></span><button data-action="pause" aria-label="Pause game">Ⅱ</button></div>
    <div class="jungle-touch" hidden aria-label="Touch controls"><div><button data-control="left" aria-label="Move left">◀</button><button data-control="right" aria-label="Move right">▶</button></div><div><button data-control="jump">JUMP</button><button data-control="attack">ATTACK</button></div></div>
    <div class="jungle-screen" data-screen></div>`
  document.body.append(root)
  const canvas = root.querySelector('.jungle-canvas')
  const screen = root.querySelector('[data-screen]')
  const hud = root.querySelector('.jungle-hud')
  const touch = root.querySelector('.jungle-touch')
  root.querySelector('[data-player]').textContent = profile?.name ?? 'PLAYER'
  const audio = new CyberAudio()
  const settings = { musicEnabled: true, effectsEnabled: true, musicVolume: 100, effectsVolume: 100, ...profile?.adventure }
  audio.setMusicMuted(!settings.musicEnabled)
  audio.setEffectsMuted(!settings.effectsEnabled)
  audio.setMusicVolume(settings.musicVolume / 100)
  audio.setEffectsVolume(settings.effectsVolume / 100)
  let mode = 'menu', settingsReturn = 'menu', level = 1, world = 0, lastState = null
  let elapsed = 0, startedAt = 0, recorded = false, closed = false
  const held = new Map()
  const safeInt = value => Number.isSafeInteger(value) && value >= 0 ? value : 0
  const adapter = createQuestAdapter(canvas, { state: updateState, gameover: state => finish(false, state), complete: state => finish(true, state), attack: () => audio.effect('shoot'), pickup: () => audio.effect('coin') }, profile?.gender)

  function updateState(state) {
    if (mode !== 'playing') return
    lastState = state
    root.querySelector('[data-level]').textContent = String(state.level)
    root.querySelector('[data-health]').textContent = String(Math.max(0, state.health))
    root.querySelector('[data-score]').textContent = safeInt(state.score).toLocaleString()
    root.querySelector('[data-coins]').textContent = safeInt(state.coins).toLocaleString()
    root.querySelector('[data-diamonds]').textContent = safeInt(state.diamonds).toLocaleString()
    root.querySelector('[data-xp]').textContent = safeInt(state.xp).toLocaleString()
  }
  function clearControls() {
    held.clear()
    adapter.controls({ left: false, right: false, jump: false, attack: false })
  }
  function panel(content) {
    screen.hidden = false
    screen.innerHTML = `<div class="jungle-panel">${content}</div>`
    const target = screen.querySelector('.jungle-panel')
    if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) gsap.from(target, { opacity: 0, y: 16, duration: .35 })
    screen.querySelector('button:not(:disabled), input')?.focus()
  }
  function menu() {
    clearControls(); adapter.stop(); audio.stopMusic()
    mode = 'menu'; hud.hidden = true; touch.hidden = true; canvas.tabIndex = -1
    const best = getBestScore(GAME_ID)
    panel(`<p class="jungle-kicker">A WILD ADVENTURE AWAITS</p><h1>JUNGLE<br><em>MONSTER QUEST</em></h1><p>Explore six worlds, collect gems and overcome the monsters in your path.</p><button class="jungle-primary" data-action="worlds">CHOOSE YOUR WORLD →</button><p class="jungle-best">PERSONAL BEST <strong>${best.toLocaleString()}</strong></p><p class="jungle-hint">A / D or ← / → move · W / ↑ / Space jump · X attack · Esc pause</p>`)
  }
  function worlds() {
    mode = 'worlds'
    let progress
    try { progress = adapter.progress() } catch { panel('<h2>PROFILE REQUIRED</h2><p>Create a profile before starting your quest.</p><button data-action="menu">BACK</button>'); return }
    panel(`<p class="jungle-kicker">YOUR ADVENTURE</p><h2>CHOOSE A <em>WORLD</em></h2><div class="jungle-worlds">${WORLD_NAMES.map((name, i) => `<button data-action="world" data-world="${i}" ${i * 5 + 1 > progress.unlockedLevel ? 'disabled' : ''}><small>WORLD ${i + 1}</small><strong>${name}</strong><span>${i * 5 + 1 > progress.unlockedLevel ? 'LOCKED' : 'EXPLORE →'}</span></button>`).join('')}</div><button data-action="menu">MAIN MENU</button>`)
  }
  function levels() {
    mode = 'levels'
    const progress = adapter.progress()
    panel(`<p class="jungle-kicker">WORLD ${world + 1}</p><h2>${WORLD_NAMES[world]}</h2><p>Choose an unlocked level.</p><div class="jungle-levels">${Array.from({ length: 5 }, (_, i) => { const n = world * 5 + i + 1; const stars = progress.bestStars[n] ?? 0; return `<button data-action="level" data-level="${n}" ${n > progress.unlockedLevel ? 'disabled' : ''} aria-label="Level ${n}${n > progress.unlockedLevel ? ', locked' : `, ${stars} stars`}">${n > progress.unlockedLevel ? '🔒' : `${n}${stars ? `<small>${'★'.repeat(stars)}</small>` : ''}`}</button>` }).join('')}</div><button data-action="worlds">ALL WORLDS</button>`)
  }
  function start(next) {
    if (!profile || next > adapter.progress().unlockedLevel || next < 1 || next > LEVEL_COUNT) return
    level = next; lastState = null; recorded = false; elapsed = 0; startedAt = performance.now()
    mode = 'playing'; hud.hidden = false; touch.hidden = false; screen.hidden = true; canvas.tabIndex = 0
    adapter.start(level)
    audio.unlock().then(() => { if (!closed && mode === 'playing') audio.startMusic(level % 5 === 0 ? 'boss' : 'environment') })
    canvas.focus()
  }
  function pause() {
    if (mode !== 'playing') return
    elapsed += (performance.now() - startedAt) / 1000
    clearControls(); adapter.pause(); audio.stopMusic(); mode = 'paused'; touch.hidden = true; canvas.tabIndex = -1
    panel('<p class="jungle-kicker">TAKE A BREATH</p><h2>QUEST <em>PAUSED</em></h2><button class="jungle-primary" data-action="resume">RESUME →</button><button data-action="settings">SETTINGS</button><button data-action="menu">MAIN MENU</button>')
  }
  function resume() {
    if (mode !== 'paused') return
    mode = 'playing'; startedAt = performance.now(); screen.hidden = true; touch.hidden = false; canvas.tabIndex = 0
    adapter.resume(); audio.unlock().then(() => { if (!closed && mode === 'playing') audio.startMusic(level % 5 === 0 ? 'boss' : 'environment') }); canvas.focus()
  }
  function finish(completed, state) {
    if (mode !== 'playing') return
    elapsed += (performance.now() - startedAt) / 1000
    clearControls(); mode = completed ? 'complete' : 'gameover'; touch.hidden = true; canvas.tabIndex = -1; audio.stopMusic(); audio.effect(completed ? 'victory' : 'defeat')
    lastState = state
    const score = safeInt(state.score)
    const stars = completed ? 1 + (state.health >= 3 ? 1 : 0) + (safeInt(state.coins) + safeInt(state.diamonds) >= 3 ? 1 : 0) : 0
    let error = ''
    if (!recorded) {
      recorded = true
      try {
        if (completed) adapter.complete(level, { score, coins: safeInt(state.coins), diamonds: safeInt(state.diamonds), xp: safeInt(state.xp), stars })
        saveResult(GAME_ID, { score, level, time: elapsed, enemiesDefeated: safeInt(state.enemiesDefeated), shots: 0, hits: 0 })
      } catch { error = '<p role="alert">Could not save your result or progress.</p>' }
    }
    const victory = completed && level === LEVEL_COUNT
    panel(`<p class="jungle-kicker">${completed ? `LEVEL ${level} COMPLETE` : 'THE QUEST CONTINUES'}</p><h2>${victory ? 'QUEST <em>COMPLETE!</em>' : completed ? 'LEVEL <em>COMPLETE!</em>' : 'GAME <em>OVER</em>'}</h2>${completed ? `<p aria-label="${stars} out of 3 stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</p>` : ''}<p>Score <strong>${score.toLocaleString()}</strong> · Coins ${safeInt(state.coins)} · Gems ${safeInt(state.diamonds)} · XP ${safeInt(state.xp)}<br>Enemies ${safeInt(state.enemiesDefeated)} · Time ${Math.floor(elapsed)}s</p>${error}${completed && !victory ? '<button class="jungle-primary" data-action="next">NEXT LEVEL →</button>' : ''}<button data-action="retry">REPLAY LEVEL</button><button data-action="worlds">WORLD MAP</button><button data-action="menu">MAIN MENU</button>`)
  }
  function showSettings() {
    if (mode === 'settings') return
    if (mode === 'playing') pause()
    settingsReturn = mode; mode = 'settings'
    panel(`<p class="jungle-kicker">MAKE IT YOURS</p><h2>SETTINGS</h2><label class="jungle-setting"><span>Music</span><input type="checkbox" data-setting="musicEnabled" ${settings.musicEnabled ? 'checked' : ''}></label><label class="jungle-setting"><span>Music volume</span><input type="range" min="0" max="100" data-setting="musicVolume" value="${settings.musicVolume}"></label><label class="jungle-setting"><span>Sound effects</span><input type="checkbox" data-setting="effectsEnabled" ${settings.effectsEnabled ? 'checked' : ''}></label><label class="jungle-setting"><span>Effects volume</span><input type="range" min="0" max="100" data-setting="effectsVolume" value="${settings.effectsVolume}"></label><button data-action="settings-back">BACK</button>`)
  }
  function backSettings() {
    if (settingsReturn === 'paused') { mode = 'paused'; panel('<p class="jungle-kicker">TAKE A BREATH</p><h2>QUEST <em>PAUSED</em></h2><button class="jungle-primary" data-action="resume">RESUME →</button><button data-action="settings">SETTINGS</button><button data-action="menu">MAIN MENU</button>') }
    else if (settingsReturn === 'worlds') worlds()
    else if (settingsReturn === 'levels') levels()
    else if (settingsReturn === 'complete' || settingsReturn === 'gameover') { mode = settingsReturn; panel(`<h2>${mode === 'complete' ? 'LEVEL COMPLETE' : 'GAME OVER'}</h2><p>Score <strong>${safeInt(lastState?.score).toLocaleString()}</strong></p><button data-action="${mode === 'complete' && level < LEVEL_COUNT ? 'next' : 'retry'}">${mode === 'complete' && level < LEVEL_COUNT ? 'NEXT LEVEL' : 'PLAY AGAIN'}</button><button data-action="worlds">SELECT LEVEL</button><button data-action="menu">MAIN MENU</button>`) }
    else menu()
  }
  function close() {
    if (closed) return
    closed = true; clearControls(); adapter.destroy(); audio.destroy(); gsap.killTweensOf(screen.querySelector('.jungle-panel'))
    window.removeEventListener('keydown', onKey); window.removeEventListener('blur', onBlur)
    root.remove(); previous?.focus?.(); onClose()
  }
  function onKey(event) {
    if (event.key === 'Escape') { event.preventDefault(); if (mode === 'playing') pause(); else if (mode === 'paused') resume(); else if (mode === 'settings') backSettings(); else close() }
  }
  function onBlur() { if (mode === 'playing') pause() }
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-action]')
    if (!button || button.disabled) return
    const action = button.dataset.action
    if (action === 'close') close()
    else if (action === 'menu') menu()
    else if (action === 'worlds') { adapter.stop(); hud.hidden = true; touch.hidden = true; worlds() }
    else if (action === 'world') { world = Number(button.dataset.world); levels() }
    else if (action === 'level') start(Number(button.dataset.level))
    else if (action === 'pause') pause()
    else if (action === 'resume') resume()
    else if (action === 'settings') showSettings()
    else if (action === 'settings-back') backSettings()
    else if (action === 'retry') start(level)
    else if (action === 'next') start(level + 1)
  })
  root.addEventListener('input', event => {
    const input = event.target, key = input.dataset.setting
    if (!key) return
    settings[key] = input.type === 'checkbox' ? input.checked : Number(input.value)
    if (key === 'musicEnabled') audio.setMusicMuted(!settings[key])
    if (key === 'effectsEnabled') audio.setEffectsMuted(!settings[key])
    if (key === 'musicVolume') audio.setMusicVolume(settings[key] / 100)
    if (key === 'effectsVolume') audio.setEffectsVolume(settings[key] / 100)
    if (profile) updateAdventureProgress({ [key]: settings[key] })
  })
  touch.addEventListener('pointerdown', event => {
    const button = event.target.closest('[data-control]')
    if (!button || mode !== 'playing') return
    event.preventDefault(); button.setPointerCapture(event.pointerId); held.set(event.pointerId, button.dataset.control)
    adapter.controls({ [button.dataset.control]: true })
  })
  function release(event) {
    const control = held.get(event.pointerId)
    if (!control) return
    held.delete(event.pointerId)
    if (![...held.values()].includes(control)) adapter.controls({ [control]: false })
  }
  touch.addEventListener('pointerup', release); touch.addEventListener('pointercancel', release); touch.addEventListener('lostpointercapture', release)
  window.addEventListener('keydown', onKey); window.addEventListener('blur', onBlur)
  menu()
  return close
}