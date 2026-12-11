import * as THREE from 'three'
import { gsap } from 'gsap'
import { CyberAudio } from '../../cyber/audio.js'
import { getProfile } from '../../profile.js'
import { getLeaderboard, saveResult } from '../../shared/scores.js'
import { createGame, stepGame } from './engine.js'
import { createWorld } from './world.js'
import { getNeonRushProgress, recordNeonRushRun, updateNeonRushSettings, completeNeonRushLevel } from './progress.js'
import './game.css'

export function openNeonRush(onClose = () => {}) {
  const profile = getProfile()
  if (!profile) throw new Error('Register a player before starting Neon Rush')
  const previous = document.activeElement
  const root = document.createElement('section')
  root.className = 'neon-rush'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', 'Neon Rush 3D')
  root.innerHTML = `<div class="neon-world"></div><header class="neon-top"><strong>NEON <em>RUSH 3D</em></strong><button data-action="close" aria-label="Close">×</button></header><div class="neon-hud" hidden><div class="neon-stats" aria-label="Run statistics"><span>LEVEL <b data-stat="level">1</b></span><span>SCORE <b data-stat="score">0</b></span><span>DISTANCE <b data-stat="distance">0 M</b></span><span>COINS <b data-stat="coins">0</b></span><span>WEAPON <b data-stat="weapon">PISTOL</b></span><span>DEFEATED <b data-stat="defeated">0</b></span><span>SPEED <b data-stat="speed">10.0</b></span><span data-health>HEALTH <b data-stat="health">3</b></span><span data-timer hidden>TIME <b data-stat="time">60s</b></span></div><button data-action="pause">PAUSE</button></div><div class="neon-controls" hidden><button data-input="left" aria-label="Move left">◀</button><button data-input="right" aria-label="Move right">▶</button><button data-input="jump">JUMP</button><button data-input="slide">SLIDE</button><button data-input="shoot">SHOOT</button></div><div class="neon-panel" data-panel></div>`
  document.body.append(root)
  const container = root.querySelector('.neon-world')
  const panel = root.querySelector('[data-panel]')
  const hud = root.querySelector('.neon-hud')
  const controls = root.querySelector('.neon-controls')
  const stats = Object.fromEntries([...root.querySelectorAll('[data-stat]')].map(element => [element.dataset.stat, element]))
  const health = root.querySelector('[data-health]')
  const timer = root.querySelector('[data-timer]')
  let world
  try { world = createWorld({ THREE, container, character: profile.gender }) } catch (error) { root.remove(); throw error }
  const audio = new CyberAudio()
  let settings = getNeonRushProgress()
  audio.setMusicVolume(settings.musicVolume / 100)
  audio.setEffectsVolume(settings.effectsVolume / 100)
  let state = createGame(), screen = 'menu', mode = 'endless', frame = 0, last = 0, closed = false, actions = [], x = 0
  let touchStart = null
  const show = html => { panel.innerHTML = html; panel.hidden = false; gsap.fromTo(panel, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.3 }) }
  const menu = () => {
    screen = 'menu'; hud.hidden = true; controls.hidden = true; audio.stopMusic()
    show(`<p class="neon-kicker">C9 ARENA / GAME 03</p><h1>NEON RUSH <em>3D</em></h1><p>Dodge obstacles, collect weapons and shoot enemies in your lane. Highest stage unlocked: ${settings.unlockedLevel} / 7.</p><div class="neon-buttons"><button data-action="endless">ENDLESS RUN</button><button data-action="timed">60 SECOND CHALLENGE</button><button data-action="leaderboard">LEADERBOARD</button><button data-action="settings">SETTINGS</button></div><small>A / D or arrows to switch lanes · Space to double jump · S / ↓ to slide · X to shoot · Swipe on touchscreens</small>`)
  }
  function start(nextMode) {
    mode = nextMode; state = createGame({ mode }); x = 0; actions = []; screen = 'playing'; last = 0
    timer.hidden = mode !== 'timed'; updateHud()
    panel.hidden = true; hud.hidden = false; controls.hidden = false
    audio.unlock().then(() => { if (!closed && screen === 'playing') audio.startMusic('environment') })
  }
  function finish() {
    screen = 'result'; hud.hidden = true; controls.hidden = true; audio.stopMusic()
    audio.effect(state.status === 'complete' ? 'victory' : 'defeat')
    const score = Math.floor(state.score), xp = Math.floor(state.distance / 10)
    let warning = ''
    try {
      settings = recordNeonRushRun({ score, distance: state.distance, coins: state.coins, xp })
      saveResult('neon-rush', { score, enemiesDefeated: state.enemiesDefeated, level: state.level, time: state.elapsed, shots: state.shots, hits: state.hits })
    } catch { warning = '<p>Unable to save this run.</p>' }
    show(`<p class="neon-kicker">${state.status === 'complete' ? 'CHALLENGE COMPLETE' : 'RUN ENDED'}</p><h1>${score.toLocaleString()} <em>PTS</em></h1><p>BEST ${settings.highScore.toLocaleString()} · ${Math.floor(state.distance)} M · ${state.coins} COINS · ${xp} XP</p>${warning}<div class="neon-buttons"><button data-action="again">PLAY AGAIN</button><button data-action="menu">MAIN MENU</button></div>`)
  }
  function pause() { if (screen !== 'playing') return; screen = 'paused'; actions = []; audio.stopMusic(); show('<p class="neon-kicker">RUN PAUSED</p><h1>TAKE A BREATH</h1><div class="neon-buttons"><button data-action="resume">RESUME</button><button data-action="menu">MAIN MENU</button></div>') }
  function updateHud() {
    stats.level.textContent = state.level
    stats.weapon.textContent = state.weapon.toUpperCase()
    stats.defeated.textContent = state.enemiesDefeated
    stats.score.textContent = Math.floor(state.score).toLocaleString()
    stats.distance.textContent = `${Math.floor(state.distance).toLocaleString()} M`
    stats.coins.textContent = state.coins
    stats.speed.textContent = state.speed.toFixed(1)
    stats.health.textContent = state.health
    health.classList.toggle('neon-low-health', state.health <= 1)
    if (mode === 'timed') stats.time.textContent = `${Math.max(0, Math.ceil(state.duration - state.elapsed))}s`
  }
  function loop(now) {
    if (closed) return
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0
    last = now
    if (screen === 'playing') {
      const old = state
      state = stepGame(state, dt, actions); actions = []
      if (state.coins > old.coins) audio.effect('coin')
      if (state.health < old.health) audio.effect('hit')
      if (state.jumps > old.jumps) audio.effect('pickup')
      if (state.shots > old.shots) audio.effect('shoot')
      if (state.weapon !== old.weapon) audio.effect('powerup')
      if (state.level > old.level) {
        try { settings = completeNeonRushLevel(old.level) } catch { /* Continue the run if local saving is unavailable. */ }
      }
      if (state.status !== 'running') finish()
    }
    x += ((state.lane - 1) * 3 - x) * (1 - Math.exp(-12 * dt))
    const objects = state.objects.map(o => ({ lane: o.lane - 1, z: o.distance, type: o.type === 'high' ? 'overhead' : o.type === 'wall' ? 'train' : ['drone', 'brute', 'weapon'].includes(o.type) ? o.type : 'barrier', ...(o.type === 'wall' ? { depth: 0.6 } : {}) }))
    world.render({ level: state.level, player: { x, y: state.height, z: state.distance, character: profile.gender, jumping: state.height > 0, sliding: state.slideRemaining > 0, running: screen === 'playing' }, obstacles: objects.filter((_, i) => state.objects[i].type !== 'coin'), coins: objects.filter((_, i) => state.objects[i].type === 'coin') }, dt)
    updateHud()
    frame = requestAnimationFrame(loop)
  }
  function key(event) {
    if (event.repeat || screen !== 'playing') return
    const action = ({ ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ' ': 'jump', ArrowDown: 'slide', s: 'slide', x: 'shoot' })[event.key]
    if (action) { event.preventDefault(); actions.push(action) }
    if (event.key === 'Escape') pause()
  }
  function pointerDown(event) { if (screen === 'playing' && event.target === world.renderer.domElement) touchStart = { x: event.clientX, y: event.clientY } }
  function pointerUp(event) {
    if (!touchStart || screen !== 'playing') return
    const dx = event.clientX - touchStart.x, dy = event.clientY - touchStart.y; touchStart = null
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 30) return
    actions.push(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'jump' : 'slide'))
  }
  function click(event) {
    const button = event.target.closest('button'); if (!button) return
    if (button.dataset.input && screen === 'playing') { actions.push(button.dataset.input); return }
    switch (button.dataset.action) {
      case 'close': close(); break
      case 'endless': start('endless'); break
      case 'timed': start('timed'); break
      case 'again': start(mode); break
      case 'menu': menu(); break
      case 'pause': pause(); break
      case 'resume': screen = 'playing'; panel.hidden = true; last = 0; audio.startMusic(); break
      case 'leaderboard': {
        const scores = getLeaderboard('neon-rush', 5)
        show(`<p class="neon-kicker">LOCAL RECORDS</p><h1>LEADERBOARD</h1><p>${scores.length ? scores.map((s, i) => `${i + 1}. ${s.score.toLocaleString()} PTS`).join('<br>') : 'No runs yet.'}</p><button data-action="menu">BACK</button>`); break
      }
      case 'settings': show(`<p class="neon-kicker">AUDIO</p><h1>SETTINGS</h1><label>Music <input type="range" min="0" max="100" value="${settings.musicVolume}" data-volume="musicVolume"></label><label>Effects <input type="range" min="0" max="100" value="${settings.effectsVolume}" data-volume="effectsVolume"></label><button data-action="menu">BACK</button>`); break
    }
  }
  function volume(event) {
    const key = event.target.dataset.volume
    if (!key) return
    settings = updateNeonRushSettings({ [key]: Number(event.target.value) })
    audio.setMusicVolume(settings.musicVolume / 100); audio.setEffectsVolume(settings.effectsVolume / 100)
  }
  function close() {
    if (closed) return
    closed = true; cancelAnimationFrame(frame); window.removeEventListener('keydown', key); window.removeEventListener('resize', resize); root.removeEventListener('click', click); root.removeEventListener('input', volume); root.removeEventListener('pointerdown', pointerDown); root.removeEventListener('pointerup', pointerUp)
    gsap.killTweensOf(panel); audio.destroy(); world.dispose(); root.remove(); previous?.focus?.(); onClose()
  }
  const resize = () => world.resize()
  window.addEventListener('keydown', key); window.addEventListener('resize', resize); root.addEventListener('click', click); root.addEventListener('input', volume); root.addEventListener('pointerdown', pointerDown); root.addEventListener('pointerup', pointerUp)
  menu(); frame = requestAnimationFrame(loop)
  return close
}