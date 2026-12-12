import * as THREE from 'three'
import { gsap } from 'gsap'
import { SurvivalAudio } from './audio.js'
import { getProfile } from '../../profile.js'
import { saveResult } from '../../shared/scores.js'
import { createGame, stepGame, RULES } from './engine.js'
import { createRenderMotion } from './render-motion.js'
import { cameraRelativeMovement } from './controls.js'
import { createWorld } from './world.js'
import { createJeep, enterJeep, exitJeep, updateJeep, JEEP } from './vehicle.js'
import { getC9SurvivalProgress, getC9SurvivalMissions, recordC9SurvivalMissionRun, recordC9SurvivalRun, completeC9SurvivalLevel, updateC9SurvivalSettings } from './progress.js'
import { CAMPAIGN_LEVELS, getC9SurvivalCampaign, recordC9SurvivalCampaignResult, resetC9SurvivalCampaign } from './campaign.js'
import './game.css'

export function openC9Survival(onClose = () => {}) {
  const profile = getProfile()
  if (!profile) throw new Error('Register a player before starting C9 Survival')
  const previous = document.activeElement
  let settings = getC9SurvivalProgress()
  const root = document.createElement('section')
  root.className = 'c9-survival'
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.setAttribute('aria-label', 'C9 Survival')
  root.innerHTML = `<div class="c9-world"></div><header class="c9-header"><strong>C9 <span>SURVIVAL</span></strong><button data-action="close" aria-label="Close C9 Survival">×</button></header>
    <div class="c9-hud" hidden><div class="c9-stats"><span>PLAYER <b data-stat="player"></b></span><span>HEALTH <b data-stat="health"></b><progress data-health max="100" value="100" aria-label="Player health"></progress></span><span data-stat="damage" role="status"></span><span>MOVE <b data-stat="movement"></b></span><span>WEAPON <b data-stat="weapon"></b></span><span>AMMO <b data-stat="ammo"></b></span><span>PLAYERS LEFT <b data-stat="bots"></b></span><span>ELIMINATIONS <b data-stat="kills"></b></span><span>LEVEL <b data-stat="level"></b></span><span>XP <b data-stat="xp"></b></span><span>SCORE <b data-stat="score"></b></span><span>TIME <b data-stat="time"></b></span><span>ZONE <b data-stat="zone"></b></span><span data-stat="target"></span></div><div class="c9-map-wrap"><svg class="c9-map" viewBox="0 0 200 200" role="img" aria-label="Minimap: cyan player, red bots, yellow loot, white safe zone"></svg><small>YOU · BOTS · LOOT · ZONE</small></div><div class="c9-hud-actions"><button data-action="inventory">INVENTORY</button><button data-action="pause">PAUSE</button></div></div>
    <div class="c9-full-map" hidden aria-label="Full map"><div class="c9-full-map-card"><div class="c9-full-map-heading"><strong>ISLAND MAP</strong><button data-action="map" aria-label="Close map">CLOSE · M</button></div><svg class="c9-full-map-svg" viewBox="0 0 200 200" role="img" aria-label="Map showing player, living bots, loot, and safe zones"></svg><div class="c9-map-legend"><span class="c9-legend-player">● YOU</span><span class="c9-legend-bot">● BOTS</span><span class="c9-legend-loot">● LOOT</span><span>◯ CURRENT ZONE</span><span class="c9-legend-next">◯ NEXT ZONE</span></div><p class="c9-map-status" role="status"></p></div></div>
    <div class="c9-crosshair" hidden aria-hidden="true">+</div><div class="c9-pickup" hidden role="status"></div>
    <div class="c9-touch" hidden aria-label="Touch controls"><div class="c9-orientation">Rotate your device for landscape play</div><div class="c9-joystick" data-joystick aria-label="Move joystick"><span></span></div><div class="c9-actions"><button data-control="jump" aria-label="Jump">JUMP</button><button data-control="sprint" aria-label="Sprint">SPRINT</button><button data-control="aim" aria-label="Aim">AIM</button><button data-control="reload" aria-label="Reload">RELOAD</button><button data-control="pickup" aria-label="Pick up or enter vehicle">PICK UP</button><button data-control="drop" aria-label="Drop item">DROP</button><button data-control="melee" aria-label="Melee attack">MELEE</button><button data-control="shoot" aria-label="Fire weapon">FIRE</button><button data-control="left" data-vehicle-control="steer-left" aria-label="Steer left" hidden>LEFT</button><button data-control="right" data-vehicle-control="steer-right" aria-label="Steer right" hidden>RIGHT</button><button data-control="up" data-vehicle-control="accelerate" aria-label="Accelerate" hidden>GO</button><button data-control="down" data-vehicle-control="reverse" aria-label="Brake and reverse" hidden>REV</button><button data-control="jump" data-vehicle-control="handbrake" aria-label="Handbrake" hidden>BRAKE</button><button data-control="pickup" data-vehicle-control="exit" aria-label="Exit vehicle" hidden>EXIT</button></div></div><div class="c9-panel" data-panel></div>`
  document.body.append(root)
  const container = root.querySelector('.c9-world'), panel = root.querySelector('[data-panel]')
  const hud = root.querySelector('.c9-hud'), touch = root.querySelector('.c9-touch')
  const crosshair = root.querySelector('.c9-crosshair'), pickupPrompt = root.querySelector('.c9-pickup')
  const stats = Object.fromEntries([...root.querySelectorAll('[data-stat]')].map(el => [el.dataset.stat, el]))
  for (const [name, element] of Object.entries(stats)) element.closest('span')?.setAttribute('data-stat-item', name)
  const minimap = root.querySelector('.c9-map')
  const fullMap = root.querySelector('.c9-full-map'), fullMapSvg = root.querySelector('.c9-full-map-svg'), mapStatus = root.querySelector('.c9-map-status')
  const mapButton = document.createElement('button')
  mapButton.type = 'button'; mapButton.dataset.action = 'map'; mapButton.textContent = 'MAP · M'; mapButton.setAttribute('aria-expanded', 'false')
  hud.querySelector('.c9-hud-actions').append(mapButton)
  for (const [action, label, icon] of [['inventory', 'Inventory', '▣'], ['pause', 'Pause', 'Ⅱ'], ['map', 'Map', '◇']]) {
    const button = hud.querySelector(`[data-action="${action}"]`)
    button.setAttribute('aria-label', label); button.dataset.icon = icon
  }
  const healthBar = root.querySelector('[data-health]')
  const debugButton = document.createElement('button'), debug = document.createElement('pre')
  debugButton.type = 'button'; debugButton.textContent = 'DEBUG'; debugButton.setAttribute('aria-pressed', 'false')
  debug.className = 'c9-debug'; debug.hidden = true
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('survivalDebug')) hud.querySelector('.c9-hud-actions').append(debugButton)
  hud.append(debug)
  const matchStatus = document.createElement('span')
  hud.querySelector('.c9-stats').append(matchStatus)
  const waveStatus = document.createElement('span')
  waveStatus.setAttribute('role', 'status'); hud.querySelector('.c9-stats').append(waveStatus)
  const waveIntro = document.createElement('div')
  waveIntro.className = 'c9-wave-intro'; waveIntro.setAttribute('role', 'status'); waveIntro.hidden = true
  hud.append(waveIntro)
  const bossHealth = document.createElement('div')
  bossHealth.className = 'c9-boss-health'; bossHealth.setAttribute('role', 'group'); bossHealth.setAttribute('aria-label', 'Boss health'); bossHealth.hidden = true
  const bossName = document.createElement('strong')
  const bossProgress = document.createElement('progress'); bossProgress.max = 100; bossProgress.value = 100; bossProgress.setAttribute('aria-label', 'Boss health')
  const bossValue = document.createElement('span')
  bossHealth.append(bossName, bossProgress, bossValue); hud.append(bossHealth)
  debugButton.addEventListener('click', () => { debug.hidden = !debug.hidden; debugButton.setAttribute('aria-pressed', String(!debug.hidden)) })
  const joystick = root.querySelector('[data-joystick]'), stick = joystick.firstElementChild
  stats.player.textContent = profile.name
  let world, audio
  try {
    world = createWorld({ THREE, container, islandRadius: 145, quality: settings.graphicsQuality })
    audio = new SurvivalAudio()
  } catch (error) { world?.dispose(); root.remove(); throw error }
  world.renderer.domElement.tabIndex = -1
  const applyAudio = () => {
    audio.setMusicMuted(!settings.musicEnabled); audio.setEffectsMuted(!settings.effectsEnabled)
    audio.setMusicVolume(settings.musicVolume / 100); audio.setEffectsVolume(settings.effectsVolume / 100)
  }
  applyAudio()
  let state = createGame(), screen = 'menu', frame = 0, last = 0, closed = false, lastMapUpdate = 0
  const renderMotion = createRenderMotion()
  renderMotion.reset(state)
  let selectedLevel = 1, selectedWaveLevel = settings.unlockedLevel, worldTheme = 'forest', waveMode = false, waveScore = 0, savedWave = 0, noticeKey = '', noticeTimer = 0
  let jeep = createJeep({ x: 106, y: 100 }), vehicleSteering = 0
  let shots = 0, hits = 0, mouse = null, mouseHeld = false
  let matchSeed = '', pendingSlot, settingsReturn = 'menu', musicRequest = 0
  let cameraYaw = 0, cameraPitch = 0.35, cameraDistance = 11, rotating = false, rotationX = 0, rotationY = 0
  let aimDirectionX = 0, aimDirectionY = -1
  const cameraForward = new THREE.Vector3()
  let joystickPointer = null, lookPointer = null, stickX = 0, stickY = 0, lockPending = false, touchDriving = false
  let playerRotation = 0, playerAnimation = 'idle', damageTime = 0, muzzleTime = 0
  let aimResult = null, lastShot = null, hitTime = 0
  const keys = new Set(), pointers = new Map(), queued = new Set()
  const clearInput = () => { keys.clear(); pointers.clear(); queued.clear(); touch.querySelectorAll('.is-pressed').forEach(button => button.classList.remove('is-pressed')); mouseHeld = false; rotating = false; pendingSlot = undefined; joystickPointer = null; lookPointer = null; stickX = 0; stickY = 0; stick.style.transform = ''; if (document.pointerLockElement === world.renderer.domElement) document.exitPointerLock() }
  function syncVehicleControls() {
    const driving = jeep.occupied
    if (driving === touchDriving) return
    touchDriving = driving
    touch.classList.toggle('is-driving', driving)
    for (const button of touch.querySelectorAll('[data-vehicle-control]')) button.hidden = !driving
    for (const button of touch.querySelectorAll('[data-control="pickup"]')) button.hidden = driving ? !button.hasAttribute('data-vehicle-control') : button.hasAttribute('data-vehicle-control')
    pointers.clear(); keys.clear(); queued.clear(); mouseHeld = false; rotating = false
    touch.querySelectorAll('.is-pressed').forEach(button => button.classList.remove('is-pressed'))
    joystickPointer = null; stickX = 0; stickY = 0; stick.style.transform = ''
  }
  function interactVehicle() {
    if (screen !== 'playing' || !fullMap.hidden || state.player.health <= 0) return false
    if (jeep.occupied) {
      const position = exitJeep(jeep)
      if (position) {
        Object.assign(state.player, position, { velocityX: 0, velocityY: 0 })
        renderMotion.reset(state)
        jeep.speed = 0; cameraYaw = jeep.heading + Math.PI; keys.delete('KeyC'); mouseHeld = false; queued.delete('shoot')
        syncVehicleControls()
      }
      return true
    }
    if (!enterJeep(jeep, state.player)) return false
    Object.assign(state.player, { x: jeep.x, y: jeep.y, velocityX: 0, velocityY: 0, height: 0, verticalVelocity: 0 })
    renderMotion.reset(state)
    keys.delete('KeyC'); mouseHeld = false; queued.delete('shoot'); queued.delete('pickup')
    syncVehicleControls()
    return true
  }
  function setMap(open) { fullMap.hidden = !open; mapButton.setAttribute('aria-expanded', String(open)); if (open) { clearInput(); touch.hidden = true; crosshair.hidden = true; pickupPrompt.hidden = true; renderMap(); fullMap.querySelector('button').focus() } else if (screen === 'playing') { touch.hidden = false; crosshair.hidden = false; world.renderer.domElement.focus() } }
  const stopMusic = () => { musicRequest++; audio.stopMusic() }
  const startMusic = (track = 'environment') => { const request = ++musicRequest; audio.unlock().then(() => { if (!closed && screen === 'playing' && request === musicRequest) audio.startMusic(track) }) }
  const show = html => { gsap.killTweensOf(panel); panel.innerHTML = html; panel.hidden = false; gsap.fromTo(panel, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.25 }); panel.querySelector('button, input')?.focus() }
  function menu() {
    screen = 'menu'; setMap(false); clearInput(); hud.hidden = true; touch.hidden = true; crosshair.hidden = true; pickupPrompt.hidden = true; stopMusic()
    const missions = getC9SurvivalMissions()
    show(`<p class="c9-kicker">OFFLINE · ${RULES.bots} BOTS</p><h1>C9 SURVIVAL</h1><p>Be the last survivor. Press E near loot or a vehicle to interact; stay inside the shrinking zone.</p><p>Best score: ${settings.highScore.toLocaleString()} · XP: ${settings.xp.toLocaleString()}</p><p>Survival record: ${Math.floor(missions.bestSurvivalSeconds)}s · Total eliminations: ${missions.totalKills.toLocaleString()} · Weapon types collected: ${missions.collectedWeapons.length}</p><label class="c9-seed">HOST SEED <input data-seed type="number" min="0" max="4294967295" step="1" placeholder="Random" value="${matchSeed}"></label><p class="c9-seed-error" data-seed-error role="alert" hidden>Enter a whole number from 0 to 4294967295, or leave blank for random.</p><div class="c9-buttons"><button data-action="start">START ${CAMPAIGN_LEVELS[selectedLevel - 1].name.toUpperCase()}</button><button data-action="levels">SELECT LEVEL</button><button data-action="settings">SETTINGS</button></div><small>WASD / arrows move or drive · Shift sprint · Space jump / handbrake · C or click fire · Right mouse aims · E interact / enter / exit · G drop · R reload · F melee · 1/2/3 switch slots · Tab inventory · Esc releases mouse, then pauses. Touch: joystick moves; drag the world to look.</small>`)
    const wavesButton = document.createElement('button')
    wavesButton.dataset.action = 'start-waves'; wavesButton.textContent = settings.unlockedLevel > 1 ? `CONTINUE WAVES · LEVEL ${settings.unlockedLevel}` : 'ENEMY WAVES'
    panel.querySelector('.c9-buttons').append(wavesButton)
  }
  function levels() {
    const campaign = getC9SurvivalCampaign()
    screen = 'levels'
    show(`<p class="c9-kicker">CAMPAIGN · WIN TO UNLOCK THE NEXT LEVEL</p><h1>SELECT LEVEL</h1><div class="c9-levels">${CAMPAIGN_LEVELS.map(level => { const locked = level.level > campaign.unlockedLevel, record = campaign.records[level.level]; return `<button data-action="select-level" data-level="${level.level}" ${locked ? 'disabled' : ''}><strong>${level.level}. ${level.name}</strong><small>${level.theme.toUpperCase()} · DIFFICULTY ${level.level}/5 · ${locked ? 'LOCKED — WIN THE PREVIOUS LEVEL' : record ? `BEST ${record.bestScore} · ${record.bestEliminations ?? 0} ELIMINATIONS` : 'AVAILABLE'}</small></button>` }).join('')}</div><div class="c9-buttons"><button data-action="menu">BACK</button><button data-action="reset-campaign">RESET CAMPAIGN</button></div>`)
  }
  function start() {
    const seedInput = panel.querySelector('[data-seed]')
    if (seedInput) {
      const value = seedInput.value.trim(), seed = Number(value)
      if (seedInput.validity.badInput || (value && (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff))) { panel.querySelector('[data-seed-error]').hidden = false; seedInput.focus(); return }
      matchSeed = value
    }
    const level = CAMPAIGN_LEVELS[selectedLevel - 1]
    if (!level || (!waveMode && selectedLevel > getC9SurvivalCampaign().unlockedLevel)) { levels(); return }
    setMap(false); clearInput(); stopMusic()
    if (worldTheme !== level.theme) {
      const nextWorld = createWorld({ THREE, container, islandRadius: 145, theme: level.theme, quality: settings.graphicsQuality })
      world.dispose(); world = nextWorld; worldTheme = level.theme; world.renderer.domElement.tabIndex = -1
    }
    state = createGame({ seed: matchSeed === '' ? Math.floor(Math.random() * 0x100000000) : Number(matchSeed), zone: level.zone, waves: waveMode, waveLevel: selectedWaveLevel }); renderMotion.reset(state); jeep = createJeep({ x: 106, y: 100 }); syncVehicleControls(); vehicleSteering = 0; shots = 0; hits = 0; pendingSlot = undefined; waveScore = 0; savedWave = state.wave?.completed ?? 0; noticeKey = ''; clearTimeout(noticeTimer); waveIntro.hidden = true; bossHealth.hidden = true
    clearInput(); mouse = null; cameraYaw = 0; cameraPitch = 0.35; cameraDistance = 11; playerRotation = 0; playerAnimation = 'idle'; damageTime = 0; muzzleTime = 0; hitTime = 0; aimResult = null; lastShot = null; root.querySelectorAll('.c9-damage-number').forEach(node => node.remove()); world.setTargetHighlight(null); screen = 'playing'; last = 0; panel.hidden = true; hud.hidden = false; touch.hidden = false; crosshair.hidden = false
    world.resetCamera(); world.renderer.domElement.focus(); startMusic()
  }
  function pause() {
    if (screen !== 'playing') return
    screen = 'paused'; setMap(false); clearInput(); touch.hidden = true; crosshair.hidden = true; pickupPrompt.hidden = true; stopMusic()
    show('<p class="c9-kicker">MATCH PAUSED</p><h1>PAUSED</h1><div class="c9-buttons"><button data-action="resume">RESUME</button><button data-action="start">RESTART MATCH</button><button data-action="settings">SETTINGS</button><button data-action="menu">MAIN MENU</button></div><small>Restarting or leaving discards this run.</small>')
  }
  function inventory() {
    if (screen !== 'playing') return
    screen = 'inventory'; setMap(false); clearInput(); touch.hidden = true; crosshair.hidden = true; pickupPrompt.hidden = true; stopMusic()
    show(`<p class="c9-kicker">MATCH PAUSED</p><h1>INVENTORY</h1><div class="c9-inventory"><span>HEALTH <b>${Math.ceil(state.player.health)} / ${RULES.health}</b></span>${state.player.slots.map((name, index) => { const item = name ? (name === state.player.weapon ? state.player : state.player.inventory[name]) : null; return `<button data-action="weapon" data-slot="${index}" ${name ? '' : 'disabled'}>${index + 1} · ${name ? name.toUpperCase() : 'EMPTY'} ${item ? `· ${item.ammo} / ${item.reserve}${name === state.player.weapon ? ' · EQUIPPED' : ''}` : ''}</button>` }).join('')}</div><p>Select a weapon to equip and resume.</p><button data-action="resume">RESUME</button>`)
  }
  function finish() {
    screen = 'result'; setMap(false); clearInput(); hud.hidden = true; touch.hidden = true; crosshair.hidden = true; pickupPrompt.hidden = true; stopMusic()
    if (state.status === 'victory') audio.victory(); else audio.defeat()
    const score = state.player.kills * 100 + Math.floor(state.elapsed) + waveScore, xp = state.player.kills * 10 + Math.floor(state.elapsed / 10)
    const warnings = []
    try { settings = recordC9SurvivalRun({ score, xp }) } catch (error) { console.error(error); warnings.push('Progress could not be saved.') }
    try { recordC9SurvivalMissionRun({ survivalSeconds: state.elapsed, kills: state.player.kills, collectedWeapons: Object.keys(state.player.inventory).filter(name => name !== 'pistol') }) } catch (error) { console.error(error); warnings.push('Survival records could not be saved.') }
    try { saveResult('c9-survival', { score, enemiesDefeated: state.player.kills, level: state.wave?.level ?? selectedLevel, time: state.elapsed, shots: state.player.shots ?? shots, hits: state.player.hits ?? hits }) } catch (error) { console.error(error); warnings.push('Shared result could not be saved.') }
    let nextUnlocked = false
    if (!waveMode) try { const campaign = recordC9SurvivalCampaignResult(selectedLevel, { status: state.status, score, survivalSeconds: state.elapsed, eliminations: state.player.kills }); nextUnlocked = state.status === 'victory' && selectedLevel < CAMPAIGN_LEVELS.length && campaign.unlockedLevel > selectedLevel } catch (error) { console.error(error); warnings.push('Campaign progress could not be saved.') }
    const accuracy = state.player.shots ? Math.round(state.player.hits / state.player.shots * 100) : 0
    show(`<p class="c9-kicker">${state.status === 'victory' ? 'VICTORY' : 'DEFEAT'} · ${waveMode ? 'ENEMY WAVES' : CAMPAIGN_LEVELS[selectedLevel - 1].name.toUpperCase()}</p><h1>${score.toLocaleString()} POINTS</h1><p>${state.player.kills} eliminations · ${Math.floor(state.elapsed)} seconds · ${accuracy}% accuracy · ${xp} XP${waveMode ? ' (plus saved wave rewards)' : ''}</p><p>Score = 100 per elimination + 1 per second survived${waveMode ? ' + wave rewards' : ''}.</p>${warnings.map(w => `<p>${w}</p>`).join('')}<div class="c9-buttons">${nextUnlocked ? '<button data-action="next-level">NEXT LEVEL</button>' : ''}<button data-action="start">REPLAY LEVEL</button><button data-action="menu">MAIN MENU</button></div>`)
  }
  const active = name => [...keys].some(code => keyNames[code] === name) || [...pointers.values()].includes(name)
  const validPosition = item => Number.isFinite(item?.x) && Number.isFinite(item?.y)
  const validZone = item => validPosition(item) && Number.isFinite(item.radius) && item.radius >= 0
  const nextZone = zone => zone?.phase === 'complete' ? null : validZone(zone?.next) ? zone.next : validZone({ x: zone?.nextX, y: zone?.nextY, radius: zone?.nextRadius }) ? { x: zone.nextX, y: zone.nextY, radius: zone.nextRadius } : null
  const visualZone = zone => validZone(zone) ? { x: zone.x - RULES.size / 2, z: zone.y - RULES.size / 2, radius: zone.radius } : { visible: false }
  const visual = actor => {
    const deathAge = Number.isFinite(actor.deadAt) ? Math.max(0, state.elapsed - actor.deadAt) : Infinity
    return { id: actor.id, x: actor.x - RULES.size / 2, z: actor.y - RULES.size / 2, alive: actor.health > 0 || deathAge < 0.8, deathAge }
  }
  function zoneStatus() {
    const zone = state.zone ?? {}, elapsed = state.elapsed
    const stages = state.zoneConfig?.stages, stage = Number.isInteger(zone.stage) ? zone.stage : -1
    let phase = zone.phase ?? (zone.shrinking === true ? 'shrink' : zone.shrinking === false ? 'wait' : null)
    let remaining = Number.isFinite(zone.remaining) ? Math.max(0, zone.remaining) : null
    if (remaining === null && Number.isFinite(elapsed) && Array.isArray(stages) && stage >= 0 && stage < stages.length && (phase === 'wait' || phase === 'shrink')) {
      const start = stages.slice(0, stage).reduce((sum, item) => sum + item.wait + item.shrink, 0)
      const end = start + stages[stage].wait + (phase === 'shrink' ? stages[stage].shrink : 0)
      if (Number.isFinite(end)) remaining = Math.max(0, end - elapsed)
    }
    if (phase == null && !Array.isArray(stages) && Number.isFinite(elapsed) && Number.isFinite(RULES.zoneDelay) && Number.isFinite(RULES.zoneDuration)) {
      phase = elapsed < RULES.zoneDelay ? 'wait' : elapsed < RULES.zoneDelay + RULES.zoneDuration ? 'shrink' : 'complete'
      if (remaining === null && phase !== 'complete') remaining = (phase === 'wait' ? RULES.zoneDelay : RULES.zoneDelay + RULES.zoneDuration) - elapsed
    }
    const label = phase === 'wait' ? 'SHRINKS IN' : phase === 'shrink' ? 'SHRINKING' : phase === 'complete' ? 'FINAL ZONE' : phase != null ? String(phase).toUpperCase() : 'ZONE STATUS UNAVAILABLE'
    const outside = validPosition(state.player) && validZone(zone) && Math.hypot(state.player.x - zone.x, state.player.y - zone.y) > zone.radius
    return { text: `${label}${remaining != null && phase !== 'complete' ? ` · ${Math.ceil(remaining)}s` : ''}`, outside }
  }
  function updateWaveHud(wave) {
    stats.level.textContent = wave ? wave.level : selectedLevel
    stats.score.textContent = wave ? (waveScore + (wave.phase === 'active' ? wave.earnedScore || 0 : 0)).toLocaleString() : (state.player.kills * 100 + Math.floor(state.elapsed)).toLocaleString()
    stats.xp.textContent = wave ? (settings.xp + (wave.phase === 'active' ? wave.earnedXp || 0 : 0)).toLocaleString() : settings.xp.toLocaleString()
    const boss = wave && state.bots.find(bot => bot.enemyClass === 'boss' && bot.health > 0)
    bossHealth.hidden = !boss
    if (boss) {
      const maximum = Math.max(1, boss.maxHealth || boss.health)
      bossName.textContent = boss.bossName || 'MAHAKAL BOSS'
      bossProgress.value = Math.max(0, Math.min(100, boss.health / maximum * 100))
      bossValue.textContent = `${Math.ceil(boss.health)} / ${Math.ceil(maximum)} · PHASE ${boss.ai?.phase || 1}`
      bossHealth.classList.toggle('final-boss', boss.bossTier === 'final')
    }
    if (!wave) { waveStatus.textContent = ''; waveIntro.hidden = true; noticeKey = ''; return }
    waveStatus.textContent = wave.phase === 'complete'
      ? `LEVEL ${wave.level} ${wave.name} CLEARED · +${wave.reward.score} SCORE · +${wave.reward.xp} XP · NEXT IN ${Math.ceil(wave.delay)}s`
      : `LEVEL ${wave.level} ${wave.name} · ROUND ${wave.round} · ${wave.remaining} ENEMIES REMAINING${wave.stage === 'boss' ? ' · BOSS FIGHT' : ''}`
    const key = wave.phase === 'complete' ? `${wave.level}:complete` : `${wave.level}:${wave.stage}`
    if (key !== noticeKey) {
      noticeKey = key
      clearTimeout(noticeTimer)
      waveIntro.textContent = wave.phase === 'complete'
        ? wave.finalBossDefeated ? 'MAHAKAL DEFEATED · FINAL VICTORY — ENDLESS WAR CONTINUES' : `LEVEL ${wave.level} CLEARED · +${wave.reward.xp} XP`
        : wave.stage === 'boss' ? `${wave.level} · ${boss?.bossName || 'MAHAKAL BOSS'} APPROACHES` : `LEVEL ${wave.level} · ${wave.name}`
      waveIntro.hidden = false
      waveIntro.classList.remove('is-visible')
      void waveIntro.offsetWidth
      waveIntro.classList.add('is-visible')
      noticeTimer = setTimeout(() => { waveIntro.classList.remove('is-visible'); waveIntro.hidden = true }, wave.stage === 'boss' ? 3400 : 2800)
      startMusic(wave.stage === 'boss' ? 'boss' : 'environment')
    }
  }
  function render(dt) {
    const rendered = renderMotion.interpolate(state, state.accumulator / RULES.tick)
    const player = rendered.player
    const p = visual(player)
    world.render({ player: { ...p, visible: !jeep.occupied, y: Number.isFinite(player.height) ? player.height : 0, rotation: rotating || active('aim') || muzzleTime > 0 ? Math.atan2(aimDirectionX, aimDirectionY) : Number.isFinite(player.facing) ? player.facing : playerRotation, animation: playerAnimation, weapon: player.weapon, firing: muzzleTime > 0 }, vehicle: { x: jeep.x - RULES.size / 2, z: jeep.y - RULES.size / 2, rotation: jeep.heading + Math.PI, speed: jeep.speed, steering: vehicleSteering, lights: jeep.occupied }, bots: rendered.bots.map(bot => ({ ...visual(bot), rotation: Number.isFinite(bot.ai?.facing) ? Math.atan2(Math.cos(bot.ai.facing), Math.sin(bot.ai.facing)) : Number.isFinite(bot.facing) ? bot.facing : Number.isFinite(bot.rotation) ? bot.rotation : undefined, type: bot.enemyClass, variant: bot.variant, health: bot.health, maxHealth: bot.maxHealth, bossName: bot.bossName, bossTier: bot.bossTier, bossPhase: bot.ai?.phase, mode: bot.ai?.mode, dashing: (bot.ai?.dashTime || 0) > 0, firing: bot.ai?.mode === 'cast' })), projectiles: state.projectiles.map(projectile => ({ ...projectile })), loot: state.loot.map(item => ({ id: item.id, x: item.x - RULES.size / 2, z: item.y - RULES.size / 2, type: item.type })), zone: { ...visualZone(state.zone), next: visualZone(nextZone(state.zone)) }, camera: jeep.occupied ? { follow: 'vehicle', pitch: 0.35, distance: 12 + Math.abs(jeep.speed) / JEEP.maxSpeed * 4 } : { yaw: cameraYaw, pitch: cameraPitch, distance: (rotating || active('aim')) ? Math.min(cameraDistance, 6) : cameraDistance, aiming: rotating || active('aim') } }, dt)
  }
  function renderDebug() {
    if (debug.hidden) return
    const position = value => Number.isFinite(value?.x) && Number.isFinite(value?.y) ? `${value.x.toFixed(1)}, ${value.y.toFixed(1)}` : 'n/a'
    const vector = value => value ? `${value.x.toFixed(2)}, ${value.y.toFixed(2)}, ${value.z.toFixed(2)}` : 'n/a'
    const activeBots = state.bots.filter(bot => bot.health > 0).length
    debug.textContent = [`WEAPON ${state.player.weapon ?? 'none'} · AMMO ${state.player.ammo}/${state.player.reserve}`, `CAMERA TARGET ${aimResult?.cameraEnemyId ?? 'none'} · POINT ${vector(aimResult?.aimPoint)}`, `MUZZLE ${vector(aimResult?.muzzle)} · DIRECTION ${vector(aimResult?.direction)}`, `LAST SHOT ${lastShot ? `${lastShot.hitId === null ? 'miss' : `bot ${lastShot.hitId}`} · damage ${lastShot.damage} · health ${lastShot.healthBefore ?? '-'} → ${lastShot.healthAfter ?? '-'}` : 'none'}`, `PLAYER ${position(state.player)}`, `BOTS active ${activeBots} · dead ${state.bots.length - activeBots}`, ...state.bots.map(bot => `BOT ${bot.id} · ${bot.ai?.mode ?? bot.aiState ?? 'n/a'} · target ${bot.ai?.targetId ?? bot.targetId ?? 'n/a'} · pos ${position(bot)} · nav ${position(bot.navTarget ?? bot.ai?.navTarget ?? (bot.ai?.mode === 'search' ? bot.ai.lastSeen : undefined))} · hp ${bot.health ?? 'n/a'}`)].join('\n')
  }
  function showDamage(point, amount) {
    if (!point || amount <= 0) return
    const projected = point.clone().project(world.camera)
    if (projected.z < -1 || projected.z > 1) return
    const canvas = world.renderer.domElement.getBoundingClientRect(), bounds = root.getBoundingClientRect()
    const label = document.createElement('span')
    label.className = 'c9-damage-number'; label.textContent = `−${Math.round(amount)}`
    label.style.left = `${canvas.left - bounds.left + (projected.x + 1) * canvas.width / 2}px`
    label.style.top = `${canvas.top - bounds.top + (1 - projected.y) * canvas.height / 2}px`
    root.append(label); label.addEventListener('animationend', () => label.remove(), { once: true })
  }
  function renderMap() {
    const circle = (item, radius, className) => validPosition(item) && Number.isFinite(radius) && radius >= 0 ? `<circle class="${className}" cx="${item.x}" cy="${item.y}" r="${radius}"/>` : ''
    const zone = state.zone ?? {}, current = circle(zone, zone.radius, 'c9-map-zone')
    const next = nextZone(zone)
    const markers = `${(state.loot ?? []).map(item => circle(item, 1.6, 'c9-map-loot')).join('')}${(state.bots ?? []).filter(bot => bot.health > 0).map(bot => circle(bot, 2.2, 'c9-map-bot')).join('')}${circle(state.player, 3, 'c9-map-player')}`
    minimap.setAttribute('viewBox', `0 0 ${RULES.size} ${RULES.size}`); fullMapSvg.setAttribute('viewBox', `0 0 ${RULES.size} ${RULES.size}`)
    minimap.innerHTML = current + markers
    if (fullMap.hidden) return
    fullMapSvg.innerHTML = current + circle(next, next?.radius, 'c9-map-next') + markers
    const { text, outside } = zoneStatus()
    mapStatus.textContent = `${text}${outside ? ' · OUTSIDE SAFE ZONE!' : ''}`
    mapStatus.classList.toggle('outside', outside)
  }
  function loop(now) {
    if (closed) return
    try {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0; last = now
      if (screen === 'playing') {
        const old = state, shooting = !jeep.occupied && (mouseHeld || active('shoot') || queued.has('shoot')), melee = !jeep.occupied && active('melee')
        const horizontal = Number(active('right')) - Number(active('left')) + stickX, vertical = Number(active('down')) - Number(active('up')) + stickY
        world.camera.getWorldDirection(cameraForward)
        const { moveX, moveY } = cameraRelativeMovement(horizontal, vertical, cameraForward, cameraYaw)
        const aimDirection = cameraRelativeMovement(0, -1, cameraForward, cameraYaw)
        aimDirectionX = aimDirection.moveX; aimDirectionY = aimDirection.moveY
        vehicleSteering = jeep.occupied ? Number(active('right')) - Number(active('left')) + stickX : 0
        if (jeep.occupied) {
          updateJeep(jeep, { throttle: Number(active('up')) - Number(active('down')) - stickY, steer: vehicleSteering, handbrake: active('jump') }, dt)
          Object.assign(state.player, { x: jeep.x, y: jeep.y, velocityX: 0, velocityY: 0 })
        }
        const selectedWeapon = state.player.slots?.[pendingSlot] ?? state.player.weapon
        aimResult = jeep.occupied ? null : world.raycastShot(state.weapons[selectedWeapon]?.range ?? 200)
        state = stepGame(state, dt, { moveX: jeep.occupied ? 0 : moveX, moveY: jeep.occupied ? 0 : moveY, sprint: !jeep.occupied && active('sprint'), jump: !jeep.occupied && active('jump'), shoot: shooting, reload: !jeep.occupied && (active('reload') || queued.has('reload')), melee, slot: jeep.occupied ? undefined : pendingSlot, pickup: !jeep.occupied && (active('pickup') || queued.has('pickup')), drop: !jeep.occupied && (active('drop') || queued.has('drop')), aimX: aimDirectionX, aimY: aimDirectionY, shotHitId: aimResult?.enemyId ?? null })
        if (state.elapsed !== old.elapsed) {
          if (state.status === 'running') renderMotion.advance(old)
          else renderMotion.reset(state)
        }
        if (state.elapsed !== old.elapsed) queued.clear()
        if (state.player.slots?.[pendingSlot] === state.player.weapon) pendingSlot = undefined
        if (state.player.shots > old.player.shots) {
          shots += state.player.shots - old.player.shots; muzzleTime = 0.1; audio.shoot()
          for (const result of state.player.shotResults) {
            lastShot = result
            world.showShot(aimResult && { ...aimResult, enemyId: result.hitId })
            if (result.damage > 0) { showDamage(aimResult?.point, result.damage); hitTime = 0.35; audio.hit() }
          }
        }
        state.player.shotResults = []
        if (state.player.hits > old.player.hits) hits += state.player.hits - old.player.hits
        muzzleTime = Math.max(0, muzzleTime - dt)
        hitTime = Math.max(0, hitTime - dt)
        if (state.player.combatDamageTaken > old.player.combatDamageTaken) { audio.hit(); damageTime = 0.8 }
        damageTime = Math.max(0, damageTime - dt)
        if (moveX || moveY) {
          const desired = Math.atan2(moveX, moveY)
          const turn = Math.atan2(Math.sin(desired - playerRotation), Math.cos(desired - playerRotation))
          playerRotation += turn * (1 - Math.exp(-12 * dt))
        }
        playerAnimation = state.player.health <= 0 ? 'death' : damageTime > 0 ? 'damage' : state.player.reload > 0 ? 'reload' : muzzleTime > 0 ? 'shoot' : (rotating || active('aim')) ? 'aim' : state.player.animation ?? state.player.movementMode ?? (moveX || moveY ? 'run' : 'idle')
        if (state.loot.length < old.loot.length && (active('pickup') || state.player.pickupHeld)) audio.pickup()
        stats.health.textContent = `${Math.ceil(state.player.health)} / ${RULES.health}`; healthBar.value = state.player.health
        stats.damage.textContent = damageTime > 0 ? 'DAMAGE TAKEN' : ''
        stats.movement.textContent = jeep.occupied ? `JEEP · ${Math.round(Math.abs(jeep.speed))} u/s` : String(state.player.movementMode ?? (moveX || moveY ? 'moving' : 'idle')).toUpperCase()
        stats.weapon.textContent = state.player.weapon?.toUpperCase() ?? 'UNARMED'; stats.ammo.textContent = `${state.player.ammo} / ${state.player.reserve}${state.player.reload ? ' · RELOADING' : ''}`
        const aliveBots = state.bots.filter(b => b.health > 0).length
        stats.bots.textContent = `${aliveBots + (state.player.health > 0 ? 1 : 0)} (${aliveBots} BOTS)`; stats.kills.textContent = state.player.kills
        matchStatus.textContent = `MATCH ${String(state.status ?? 'unknown').toUpperCase()}`
        const wave = state.wave
        if (wave && wave.completed > savedWave) {
          savedWave = wave.completed; waveScore += wave.reward.score
          try { settings = recordC9SurvivalRun({ score: waveScore, xp: wave.reward.xp }); completeC9SurvivalLevel(wave.completed) } catch (error) { console.error('Wave progress could not be saved', error) }
        }
        updateWaveHud(wave)
        stats.time.textContent = `${Math.floor(state.elapsed / 60)}:${String(Math.floor(state.elapsed % 60)).padStart(2, '0')}`
        const zone = state.zone ?? {}, status = zoneStatus()
        stats.zone.textContent = validZone(zone) ? `${status.text} · ${Math.ceil(zone.radius)}${status.outside ? ' · OUTSIDE!' : ''}` : 'UNAVAILABLE'
        const nearby = state.loot.filter(item => Math.hypot(item.x - state.player.x, item.y - state.player.y) <= (item.pickupRadius ?? RULES.lootRadius)).sort((a, b) => Math.hypot(a.x - state.player.x, a.y - state.player.y) - Math.hypot(b.x - state.player.x, b.y - state.player.y))[0]
        const nearJeep = Math.hypot(jeep.x - state.player.x, jeep.y - state.player.y) <= JEEP.entryRadius
        pickupPrompt.hidden = (!nearby && !nearJeep && !jeep.occupied) || !fullMap.hidden; pickupPrompt.textContent = jeep.occupied ? (Math.abs(jeep.speed) > JEEP.exitSpeed ? 'SLOW DOWN TO EXIT' : '[E] EXIT JEEP') : nearJeep ? '[E] ENTER JEEP' : nearby ? `[E] PICK UP ${nearby.type === 'ammo' ? `${nearby.weapon ?? ''} AMMO`.toUpperCase() : (nearby.name ?? nearby.weapon ?? nearby.type).toUpperCase()}` : ''
        crosshair.hidden = jeep.occupied || !fullMap.hidden
        crosshair.classList.toggle('aiming', rotating || active('aim'))
        const targetId = fullMap.hidden ? aimResult?.cameraEnemyId : null
        const target = state.bots.find(bot => bot.id === targetId && bot.health > 0)
        crosshair.classList.toggle('targeted', !!target); crosshair.classList.toggle('hit', hitTime > 0)
        world.setTargetHighlight(target?.id ?? null)
        stats.target.textContent = hitTime > 0 ? 'HIT' : ''
        if (now - lastMapUpdate >= 200) { renderMap(); lastMapUpdate = now }
        renderDebug()
        if (state.status !== 'running') finish()
      }
      render(dt); frame = requestAnimationFrame(loop)
    } catch (error) {
      screen = 'error'; setMap(false); clearInput(); stopMusic(); hud.hidden = true; touch.hidden = true; crosshair.hidden = true; pickupPrompt.hidden = true
      show('<h1>GAME ERROR</h1><p>The match could not continue.</p><button data-action="close">CLOSE</button>')
      console.error(error)
    }
  }
  const keyNames = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyC: 'shoot', KeyR: 'reload', KeyF: 'melee', KeyE: 'pickup', KeyG: 'drop', Space: 'jump', ShiftLeft: 'sprint', ShiftRight: 'sprint' }
  function keydown(event) {
    if (screen === 'playing' && !event.repeat && (event.code === 'KeyM' || (event.code === 'Escape' && !fullMap.hidden))) { event.preventDefault(); setMap(fullMap.hidden); return }
    if (!fullMap.hidden) return
    if (event.code === 'Escape' && !event.repeat) { if (document.pointerLockElement === world.renderer.domElement) return; if (screen === 'playing') pause(); else if (screen === 'paused' || screen === 'inventory') resume(); else if (screen === 'settings') settingsReturn === 'paused' ? showPause() : menu(); return }
    if (screen === 'playing' && event.target instanceof Element && event.target.closest('input, select, textarea, button') && (event.code === 'Space' || event.code === 'Enter')) return
    if ((event.code === 'KeyI' || event.code === 'Tab') && !event.repeat && (screen === 'playing' || screen === 'inventory')) { event.preventDefault(); if (screen === 'playing') inventory(); else resume(); return }
    if (screen === 'playing' && ['Digit1', 'Digit2', 'Digit3'].includes(event.code)) { event.preventDefault(); const slot = Number(event.code.slice(-1)) - 1; if (state.player.slots[slot]) pendingSlot = slot; return }
    if (screen === 'playing' && event.code === 'KeyE' && (jeep.occupied || Math.hypot(jeep.x - state.player.x, jeep.y - state.player.y) <= JEEP.entryRadius)) { event.preventDefault(); if (!event.repeat) interactVehicle(); return }
    if (screen !== 'playing' || !keyNames[event.code]) return
    event.preventDefault(); keys.add(event.code); if (!event.repeat && ['shoot', 'pickup', 'drop', 'reload'].includes(keyNames[event.code])) queued.add(keyNames[event.code])
  }
  function keyup(event) { keys.delete(event.code) }
  function updateStick(event) {
    const rect = joystick.getBoundingClientRect(), radius = Math.min(rect.width, rect.height) / 2
    const x = event.clientX - rect.left - rect.width / 2, y = event.clientY - rect.top - rect.height / 2
    const scale = Math.max(radius, Math.hypot(x, y)) || 1
    stickX = x / scale; stickY = y / scale
    stick.style.transform = `translate(${stickX * radius}px, ${stickY * radius}px)`
  }
  function pointerdown(event) {
    if (screen !== 'playing' || !fullMap.hidden) return
    const button = event.target.closest('[data-control]')
    if (button) { event.preventDefault(); if (button.dataset.control === 'pickup' && interactVehicle()) return; pointers.set(event.pointerId, button.dataset.control); button.classList.add('is-pressed'); if (['shoot', 'pickup', 'drop', 'reload'].includes(button.dataset.control)) queued.add(button.dataset.control); button.setPointerCapture(event.pointerId) }
    else if (event.target.closest('[data-joystick]') && joystickPointer === null) { event.preventDefault(); joystickPointer = event.pointerId; joystick.setPointerCapture(event.pointerId); updateStick(event) }
    else if (event.target === world.renderer.domElement && event.pointerType === 'touch' && lookPointer === null) { event.preventDefault(); lookPointer = event.pointerId; rotationX = event.clientX; rotationY = event.clientY; event.target.setPointerCapture(event.pointerId) }
    else if (event.target === world.renderer.domElement && event.pointerType === 'mouse' && event.button === 0) {
      if (document.pointerLockElement === event.target) { mouseHeld = true; queued.add('shoot'); const rect = event.target.getBoundingClientRect(); mouse = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } }
      else if (!lockPending && event.target.requestPointerLock) { lockPending = true; try { const request = event.target.requestPointerLock(); request?.catch?.(() => { lockPending = false }) } catch { lockPending = false } }
      else if (!event.target.requestPointerLock) { mouse = { x: event.clientX, y: event.clientY }; mouseHeld = true; queued.add('shoot'); event.target.setPointerCapture(event.pointerId) }
    }
    else if (event.target === world.renderer.domElement && event.pointerType === 'mouse' && event.button === 2) { rotating = true; rotationX = event.clientX; rotationY = event.clientY; event.target.setPointerCapture(event.pointerId) }
  }
  function pointermove(event) {
    if (event.pointerId === joystickPointer) { updateStick(event); return }
    if (event.pointerId === lookPointer || (event.pointerType === 'mouse' && (rotating || document.pointerLockElement === world.renderer.domElement))) {
      const locked = document.pointerLockElement === world.renderer.domElement
      cameraYaw -= (locked ? event.movementX : event.clientX - rotationX) * 0.006; cameraPitch = Math.max(0.1, Math.min(1.05, cameraPitch + (locked ? event.movementY : event.clientY - rotationY) * 0.006)); rotationX = event.clientX; rotationY = event.clientY
    }
    if (event.pointerType === 'mouse' && document.pointerLockElement !== world.renderer.domElement) mouse = { x: event.clientX, y: event.clientY }
  }
  function pointerup(event) { const control = pointers.get(event.pointerId); pointers.delete(event.pointerId); if (control && ![...pointers.values()].includes(control)) touch.querySelectorAll(`[data-control="${control}"]`).forEach(button => button.classList.remove('is-pressed')); if (event.pointerId === joystickPointer) { joystickPointer = null; stickX = 0; stickY = 0; stick.style.transform = '' } if (event.pointerId === lookPointer) lookPointer = null; if (event.pointerType === 'mouse') { if (event.button === 2 || event.type !== 'pointerup') rotating = false; if (event.button === 0 || event.type !== 'pointerup') mouseHeld = false } }
  function lockchange() { lockPending = false; mouseHeld = false; if (screen !== 'playing' && document.pointerLockElement === world.renderer.domElement) document.exitPointerLock() }
  function wheel(event) { if (screen === 'playing' && event.target === world.renderer.domElement) { event.preventDefault(); cameraDistance = Math.max(5, Math.min(20, cameraDistance + event.deltaY * 0.01)) } }
  function contextmenu(event) { if (event.target === world.renderer.domElement) event.preventDefault() }
  function resume() { if (screen !== 'paused' && screen !== 'inventory') return; screen = 'playing'; panel.hidden = true; touch.hidden = false; crosshair.hidden = false; last = 0; world.renderer.domElement.focus(); startMusic() }
  function showPause() { screen = 'playing'; pause() }
  function click(event) {
    switch (event.target.closest('[data-action]')?.dataset.action) {
      case 'close': close(); break
      case 'start': if (screen === 'menu') waveMode = false; else if (waveMode) selectedWaveLevel = state.wave ? state.wave.level + Number(state.wave.phase === 'complete') : settings.unlockedLevel; start(); break
      case 'start-waves': waveMode = true; selectedWaveLevel = settings.unlockedLevel; start(); break
      case 'levels': levels(); break
      case 'select-level': { const level = Number(event.target.closest('[data-level]')?.dataset.level); if (Number.isInteger(level) && level >= 1 && level <= getC9SurvivalCampaign().unlockedLevel && level <= CAMPAIGN_LEVELS.length) { selectedLevel = level; waveMode = false; start() } break }
      case 'next-level': if (screen === 'result' && state.status === 'victory' && selectedLevel < getC9SurvivalCampaign().unlockedLevel) { selectedLevel++; start() } break
      case 'reset-campaign': screen = 'reset-campaign'; show('<h1>RESET CAMPAIGN?</h1><p>This removes campaign unlocks and records only. Your profile and other game progress remain intact.</p><div class="c9-buttons"><button data-action="confirm-reset-campaign">RESET CAMPAIGN</button><button data-action="levels">CANCEL</button></div>'); break
      case 'confirm-reset-campaign': if (screen === 'reset-campaign') { resetC9SurvivalCampaign(); selectedLevel = 1; levels() } break
      case 'menu': menu(); break
      case 'pause': pause(); break
      case 'inventory': inventory(); break
      case 'map': if (screen === 'playing') setMap(fullMap.hidden); break
      case 'weapon': { const slot = Number(event.target.closest('[data-slot]')?.dataset.slot); if (screen === 'inventory' && state.player.slots[slot]) { pendingSlot = slot; resume() } break }
      case 'resume': resume(); break
      case 'settings': settingsReturn = screen === 'paused' ? 'paused' : 'menu'; screen = 'settings'; show(`<p class="c9-kicker">AUDIO · DISPLAY</p><h1>SETTINGS</h1><label><input type="checkbox" data-setting="musicEnabled" ${settings.musicEnabled ? 'checked' : ''}> Music</label><label>Music volume <input type="range" min="0" max="100" data-setting="musicVolume" value="${settings.musicVolume}"></label><label><input type="checkbox" data-setting="effectsEnabled" ${settings.effectsEnabled ? 'checked' : ''}> Effects</label><label>Effects volume <input type="range" min="0" max="100" data-setting="effectsVolume" value="${settings.effectsVolume}"></label><label>Graphics quality <select data-setting="graphicsQuality"><option value="auto" ${settings.graphicsQuality === 'auto' ? 'selected' : ''}>Auto · recommended</option><option value="low" ${settings.graphicsQuality === 'low' ? 'selected' : ''}>Low</option><option value="medium" ${settings.graphicsQuality === 'medium' ? 'selected' : ''}>Medium</option><option value="high" ${settings.graphicsQuality === 'high' ? 'selected' : ''}>High</option></select></label><button data-action="settings-back">BACK</button>`); break
      case 'settings-back': if (settingsReturn === 'paused') showPause(); else menu(); break
    }
  }
  function change(event) {
    if (event.type === 'input' && event.target.tagName === 'SELECT') return
    const key = event.target.dataset.setting; if (!key) return
    try {
      settings = updateC9SurvivalSettings({ [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.tagName === 'SELECT' ? event.target.value : Number(event.target.value) })
      if (key === 'graphicsQuality') world.setQuality(settings.graphicsQuality)
      else applyAudio()
    } catch (error) { console.error(error) }
  }
  const resize = () => world.resize()
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  resizeObserver?.observe(container)
  window.visualViewport?.addEventListener('resize', resize)
  const blur = () => { if (screen === 'playing') pause(); else clearInput() }
  const visibility = () => { if (document.hidden) blur() }
  function close() {
    if (closed) return
    closed = true; clearTimeout(noticeTimer); cancelAnimationFrame(frame); resizeObserver?.disconnect(); clearInput()
    window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('resize', resize); window.visualViewport?.removeEventListener('resize', resize); window.removeEventListener('blur', blur); document.removeEventListener('visibilitychange', visibility); document.removeEventListener('pointerlockchange', lockchange); document.removeEventListener('pointerlockerror', lockchange)
    root.removeEventListener('click', click); root.removeEventListener('input', change); root.removeEventListener('change', change); root.removeEventListener('pointerdown', pointerdown); root.removeEventListener('pointermove', pointermove); root.removeEventListener('pointerup', pointerup); root.removeEventListener('pointercancel', pointerup); root.removeEventListener('lostpointercapture', pointerup); root.removeEventListener('wheel', wheel); root.removeEventListener('contextmenu', contextmenu)
    gsap.killTweensOf(panel); audio.destroy(); world.dispose(); root.remove(); previous?.focus?.(); onClose()
  }
  window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup); window.addEventListener('resize', resize); window.addEventListener('blur', blur); document.addEventListener('visibilitychange', visibility); document.addEventListener('pointerlockchange', lockchange); document.addEventListener('pointerlockerror', lockchange)
  root.addEventListener('click', click); root.addEventListener('input', change); root.addEventListener('change', change); root.addEventListener('pointerdown', pointerdown); root.addEventListener('pointermove', pointermove); root.addEventListener('pointerup', pointerup); root.addEventListener('pointercancel', pointerup); root.addEventListener('lostpointercapture', pointerup); root.addEventListener('wheel', wheel, { passive: false }); root.addEventListener('contextmenu', contextmenu)
  menu(); frame = requestAnimationFrame(loop)
  return close
}