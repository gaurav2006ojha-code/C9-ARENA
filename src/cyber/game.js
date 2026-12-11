import { Game } from './engine.js';
import { CyberAudio } from './audio.js';
import { drawPlayer, drawMonster } from './art.js';
import { drawEnvironment } from './environment.js';
import { getProfile, updateAdventureProgress } from '../profile.js';
import { getBestScore, saveResult } from '../shared/scores.js';
import { createCyberScene } from './scene.js';
import Phaser from 'phaser';
import { gsap } from 'gsap';
import './game.css';

const number = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const position = entity => ({ x: number(entity?.x, number(entity?.position?.x)), y: number(entity?.y, number(entity?.position?.y)) });
const list = value => Array.isArray(value) ? value : [];

export function openCyberArena(onClose = () => {}) {
  const previous = document.activeElement;
  const root = document.createElement('section');
  root.className = 'cyber-arena';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Cyber Arena');
  root.innerHTML = `
    <div class="cyber-canvas" tabindex="-1" aria-label="Arena game field. Use WASD or arrow keys to move, mouse to aim, space to cast, J to attack and K to jump."></div>
    <div class="cyber-vignette" aria-hidden="true"></div>
    <header class="cyber-topbar">
      <div class="cyber-brand"><span class="cyber-brand-icon">✦</span> CYBER <b>ARENA</b></div>
      <div class="cyber-top-actions"><button class="cyber-icon-button" data-action="music-mute" aria-label="Mute music" aria-pressed="false">♫</button><label class="cyber-volume">Music <input data-volume="music" type="range" min="0" max="100" value="100" aria-label="Music volume"></label><button class="cyber-icon-button" data-action="effects-mute" aria-label="Mute sound effects" aria-pressed="false">♪</button><label class="cyber-volume">Effects <input data-volume="effects" type="range" min="0" max="100" value="100" aria-label="Effects volume"></label><button class="cyber-icon-button" data-action="close" aria-label="Close Cyber Arena">×</button></div>
    </header>
    <div class="cyber-hud" hidden aria-label="Game status"><div><small>SCORE</small><strong data-score>0</strong></div><div><small>XP</small><strong data-xp>0</strong></div><div><small>LEVEL</small><strong data-level>01</strong></div><div><small>TIME</small><strong data-time>00:00</strong></div><div class="cyber-health"><small>HEALTH</small><div class="cyber-health-track"><span></span></div><strong data-health>100</strong></div><button class="cyber-pause" data-action="pause" aria-label="Pause game">Ⅱ</button></div>
    <div class="cyber-boss" hidden>BOSS <div class="cyber-boss-track"><span></span></div></div>
    <div class="cyber-touch" hidden aria-label="Touch controls"><div class="cyber-dpad"><button data-touch="up" aria-label="Move up">▲</button><button data-touch="left" aria-label="Move left">◀</button><button data-touch="down" aria-label="Move down">▼</button><button data-touch="right" aria-label="Move right">▶</button></div><div class="cyber-touch-actions"><button data-touch="fire">FIRE</button><button data-touch="lightning">BOLT</button><button data-touch="jump">JUMP</button><button data-touch="attack">SWORD</button><button data-touch="shoot">MAGIC</button></div></div>
    <div class="cyber-screen" data-screen></div>
    <div class="cyber-bottom" aria-hidden="true"><span>SYS.ONLINE <i></i></span><span>THE ARENA AWAITS</span><span>V 1.0</span></div>`;
  document.body.append(root);
  const canvas = root.querySelector('.cyber-canvas');
  const buffer = document.createElement('canvas');
  const ctx = buffer.getContext('2d');
  let phaser, texture, image;
  const screen = root.querySelector('[data-screen]');
  const hud = root.querySelector('.cyber-hud');
  const volumes = root.querySelectorAll('[data-volume]');
  const audio = new CyberAudio();
  const keys = new Set();
  const touch = new Set();
  const touchControls = root.querySelector('.cyber-touch');
  const pointer = { x: 0, y: 0, down: false, active: false };
  let game = null;
  let mode = 'menu';
  const profile = getProfile();
  let highScore = getBestScore('cyber-arena');
  let lastTime = 0;
  let camera = { x: 0, y: 0 };
  let viewWidth = 0;
  let viewHeight = 0;
  let destroyed = false;
  let shake = 0;
  let earnedXp = 0, earnedCoins = 0, savedXp = 0, savedCoins = 0, recorded = false;
  const bossBar = root.querySelector('.cyber-boss');
  const settings = profile?.adventure;
  if (settings) {
    audio.setMusicMuted(!settings.musicEnabled); audio.setEffectsMuted(!settings.effectsEnabled);
    audio.setMusicVolume(settings.musicVolume / 100); audio.setEffectsVolume(settings.effectsVolume / 100);
    root.querySelector('[data-volume="music"]').value = settings.musicVolume;
    root.querySelector('[data-volume="effects"]').value = settings.effectsVolume;
    for (const [action, enabled] of [['music-mute', settings.musicEnabled], ['effects-mute', settings.effectsEnabled]]) {
      const button = root.querySelector(`[data-action="${action}"]`);
      button.setAttribute('aria-pressed', String(!enabled)); button.setAttribute('aria-label', `${enabled ? 'Mute' : 'Unmute'} ${action === 'music-mute' ? 'music' : 'sound effects'}`);
    }
  }

  function saveProgress(completed = false) {
    const adventure = getProfile()?.adventure;
    if (!adventure || !game) return;
    updateAdventureProgress({ unlockedLevel: Math.max(adventure.unlockedLevel, completed ? Math.min(20, game.level + 1) : 1), xp: adventure.xp + earnedXp - savedXp, coins: adventure.coins + earnedCoins - savedCoins });
    savedXp = earnedXp; savedCoins = earnedCoins;
  }

  function saveRun() {
    if (!game || recorded) return;
    saveProgress();
    saveResult('cyber-arena', { score: Math.floor(game.score), enemiesDefeated: game.enemiesDefeated, level: game.level, time: game.time, shots: game.shots, hits: game.hits });
    highScore = Math.max(highScore, game.score); recorded = true;
  }

  function musicTrack() { return game.level % 5 === 0 ? 'boss' : game.level <= 5 || (game.level >= 11 && game.level <= 15) ? 'default' : 'environment'; }

  function showMenu() {
    saveRun();
    mode = 'menu';
    canvas.tabIndex = -1;
    game = null;
    keys.clear(); pointer.down = false;
    audio.stopMusic();
    touch.clear(); touchControls.hidden = true;
    hud.hidden = true;
    bossBar.hidden = true;
    screen.hidden = false;
    screen.innerHTML = `<div class="cyber-panel cyber-menu"><div class="cyber-eyebrow"><span></span> ENTER THE ARENA <span></span></div><h1>CYBER<br><em>ARENA</em></h1><p class="cyber-intro">THE FANTASY AWAKENS.</p><p class="cyber-description">Face the demon hordes across 20 levels.</p><button class="cyber-primary" data-action="start">PLAY GAME <span>↗</span></button><button class="cyber-secondary" data-action="levels">SELECT LEVEL</button><div class="cyber-record">PERSONAL BEST <strong>${Math.floor(highScore).toLocaleString()}</strong></div><div class="cyber-controls"><span><b>W A S D</b> MOVE</span><span><b>MOUSE / SPACE</b> MAGIC</span><span><b>J</b> SWORD</span><span><b>K</b> JUMP</span><span><b>Q / E</b> FIRE / LIGHTNING</span><span><b>ESC</b> PAUSE</span></div></div>`;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) gsap.from(screen.querySelector('.cyber-panel'), { opacity: 0, y: 20, duration: .45 });
    screen.querySelector('button').focus();
  }

  function selectLevel() {
    const unlocked = getProfile()?.adventure?.unlockedLevel ?? 1;
    screen.innerHTML = `<div class="cyber-panel cyber-dialog"><div class="cyber-eyebrow">YOUR ADVENTURE</div><h2>SELECT <em>LEVEL.</em></h2><div class="cyber-levels">${Array.from({ length: 20 }, (_, i) => `<button data-action="level" data-level="${i + 1}" ${i + 1 > unlocked ? 'disabled' : ''} aria-label="Level ${i + 1}${i + 1 > unlocked ? ', locked' : ''}">${i + 1 > unlocked ? '🔒' : String(i + 1).padStart(2, '0')}</button>`).join('')}</div><button class="cyber-secondary" data-action="menu">MAIN MENU</button></div>`;
    screen.querySelector('button:not(:disabled)').focus();
  }

  function start(level = 1) {
    earnedXp = 0; earnedCoins = 0; savedXp = 0; savedCoins = 0; recorded = false;
    game = new Game({ startLevel: level, width: 1800, height: 1400, obstacles: [
      { x: 480, y: 380, width: 120, height: 90 }, { x: 1200, y: 380, width: 120, height: 90 },
      { x: 480, y: 930, width: 120, height: 90 }, { x: 1200, y: 930, width: 120, height: 90 },
    ], callbacks: {
      shoot: () => audio.effect('shoot'),
      damage: () => { shake = 12; audio.effect('monsterAttack'); },
      kill: enemy => { earnedXp += enemy.boss ? 100 : 25; shake = 6; audio.effect('hit'); },
      pickup: pickup => { if (pickup.type === 'coin') earnedCoins++; audio.effect(pickup.type === 'coin' ? 'coin' : 'powerup'); },
      sword: () => audio.effect('shoot'),
      spell: () => audio.effect('shoot'),
    } });
    mode = 'playing';
    canvas.tabIndex = 0;
    keys.clear(); pointer.down = false;
    lastTime = 0;
    hud.hidden = false; screen.hidden = true;
    touchControls.hidden = false;
    audio.unlock().then(() => { if (!destroyed && mode === 'playing') audio.startMusic(musicTrack()); });
    canvas.focus();
  }

  function pause() {
    if (mode !== 'playing') return;
    mode = 'paused'; keys.clear(); touch.clear(); touchControls.hidden = true; pointer.down = false; audio.stopMusic();
    canvas.tabIndex = -1;
    screen.hidden = false;
    screen.innerHTML = `<div class="cyber-panel cyber-dialog"><div class="cyber-eyebrow">SYSTEM PAUSED</div><h2>TAKE A <em>BREATH.</em></h2><p>The arena can wait. For now.</p><button class="cyber-primary" data-action="resume">RESUME GAME <span>↗</span></button><button class="cyber-secondary" data-action="menu">RETURN TO MENU</button></div>`;
    screen.querySelector('button').focus();
  }

  function resume() {
    if (mode !== 'paused') return;
    mode = 'playing'; lastTime = 0; screen.hidden = true; touchControls.hidden = false; canvas.tabIndex = 0;
    audio.unlock().then(() => { if (!destroyed && mode === 'playing') audio.startMusic(musicTrack()); });
    canvas.focus();
  }

  function finish(kind) {
    const completed = kind !== 'gameover';
    mode = kind === 'level' ? 'levelComplete' : 'finished'; canvas.tabIndex = -1; keys.clear(); touch.clear(); touchControls.hidden = true; pointer.down = false; audio.stopMusic(); audio.effect(completed ? 'victory' : 'defeat');
    bossBar.hidden = true;
    const score = Math.max(0, number(game.score));
    saveProgress(completed);
    if (kind !== 'level') saveRun();
    const best = Math.max(highScore, score);
    const accuracy = game.shots ? Math.round(game.hits / game.shots * 100) : 0;
    const survival = `${String(Math.floor(game.time / 60)).padStart(2, '0')}:${String(Math.floor(game.time % 60)).padStart(2, '0')}`;
    screen.hidden = false;
    const title = kind === 'gameover' ? 'GAME <em>OVER.</em>' : kind === 'victory' ? 'ALL LEVELS <em>COMPLETED!</em>' : game.level % 5 === 0 ? 'BOSS <em>DEFEATED!</em>' : 'LEVEL <em>COMPLETED!</em>';
    screen.innerHTML = `<div class="cyber-panel cyber-dialog"><div class="cyber-eyebrow">${completed ? `LEVEL ${game.level} COMPLETE` : 'SIGNAL LOST'}</div><h2>${title}</h2><div class="cyber-results"><div><small>SCORE</small><strong>${Math.floor(score).toLocaleString()}</strong></div><div><small>BEST SCORE</small><strong>${Math.floor(best).toLocaleString()}</strong></div><div><small>XP EARNED</small><strong>${earnedXp}</strong></div><div><small>COINS</small><strong>${earnedCoins}</strong></div><div><small>DEFEATED</small><strong>${game.enemiesDefeated}</strong></div><div><small>ACCURACY</small><strong>${accuracy}%</strong></div><div><small>SURVIVAL</small><strong>${survival}</strong></div></div><button class="cyber-primary" data-action="${kind === 'level' ? 'continue' : 'start'}">${kind === 'level' ? 'CONTINUE TO NEXT LEVEL' : 'PLAY AGAIN'} <span>↗</span></button><button class="cyber-secondary" data-action="menu">MAIN MENU</button></div>`;
    screen.querySelector('button').focus();
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    viewWidth = rect.width; viewHeight = rect.height;
    const width = Math.max(1, Math.round(rect.width)), height = Math.max(1, Math.round(rect.height));
    if (texture) { texture.setSize(width, height); image.setDisplaySize(width, height); }
    else { buffer.width = width; buffer.height = height; }
    phaser?.scale.resize(width, height);
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, viewWidth, viewHeight);
    const player = position(game?.player);
    camera = game ? { x: player.x - viewWidth / 2, y: player.y - viewHeight / 2 } : { x: 0, y: 0 };
    drawEnvironment(ctx, { width: viewWidth, height: viewHeight, camera, level: game?.level, time: game?.time });
    ctx.save(); ctx.translate(-camera.x + (Math.random() - .5) * shake, -camera.y + (Math.random() - .5) * shake); shake *= .85;
    if (game) {
      if (number(game.width) > 0 && number(game.height) > 0) { ctx.strokeStyle = '#285a75'; ctx.strokeRect(0, 0, game.width, game.height); }
      for (const obstacle of list(game.obstacles)) {
        const p = position(obstacle); const w = number(obstacle.width, number(obstacle.w, 40)); const h = number(obstacle.height, number(obstacle.h, 40));
        ctx.fillStyle = '#172536'; ctx.strokeStyle = '#35556c'; ctx.fillRect(p.x, p.y, w, h); ctx.strokeRect(p.x, p.y, w, h);
      }
      const circle = (entity, color, fallback) => {
        const p = position(entity); const radius = Math.max(1, number(entity.radius, number(entity.r, fallback)));
        ctx.beginPath(); ctx.arc(p.x, p.y, radius, 0, Math.PI * 2); ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fill(); ctx.shadowBlur = 0;
      };
      for (const pickup of list(game.pickups)) circle(pickup, pickup.type === 'coin' ? '#ffd76b' : pickup.type === 'speed' ? '#c989ff' : '#8bffbc', 7);
      for (const bullet of list(game.bullets)) {
        ctx.strokeStyle = bullet.spell === 'fire' ? '#ff8b38' : '#63eaff'; ctx.lineWidth = bullet.spell ? 4 : 2; ctx.beginPath(); ctx.moveTo(bullet.x, bullet.y); ctx.lineTo(bullet.x - bullet.vx * .035, bullet.y - bullet.vy * .035); ctx.stroke();
        circle(bullet, bullet.spell === 'fire' ? '#ffca69' : '#d9ffff', 3);
      }
      for (const enemy of list(game.enemies)) {
        drawMonster(ctx, enemy, { time: game.time, direction: Math.atan2(game.player.y - enemy.y, game.player.x - enemy.x) });
      }
      for (const particle of list(game.particles)) circle(particle, particle.color || '#83e7ff', 2);
      if (game.player) {
        const p = game.player; const angle = Math.atan2(pointer.y + camera.y - p.y, pointer.x + camera.x - p.x);
        const nearest = game.enemies.reduce((best, enemy) => !best || Math.hypot(enemy.x - p.x, enemy.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y) ? enemy : best, null);
        drawPlayer(ctx, p, { gender: profile?.character, direction: touch.size && nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : pointer.active ? angle : 0, moving: ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].some(key => keys.has(key)) || ['up', 'down', 'left', 'right'].some(key => touch.has(key)), shooting: pointer.down || keys.has(' ') || touch.has('shoot'), attacking: p.swordCooldown > .25, jumping: p.jumpTime > 0, damage: p.invulnerability > 0, time: game.time });
      }
    }
    ctx.restore();
  }

  function updateHud() {
    const player = game.player || {};
    const health = number(player.health, number(player.hp, 100));
    const maxHealth = Math.max(1, number(player.maxHealth, number(player.maxHp, 100)));
    root.querySelector('[data-score]').textContent = Math.floor(number(game.score)).toLocaleString();
    root.querySelector('[data-xp]').textContent = `${player.xpLevel} · ${player.xp}/${player.xpToNext}`;
    root.querySelector('[data-level]').textContent = String(Math.floor(number(game.level, 1))).padStart(2, '0');
    root.querySelector('[data-time]').textContent = `${String(Math.floor(game.time / 60)).padStart(2, '0')}:${String(Math.floor(game.time % 60)).padStart(2, '0')}`;
    root.querySelector('[data-health]').textContent = Math.max(0, Math.ceil(health));
    root.querySelector('.cyber-health-track span').style.width = `${Math.max(0, Math.min(100, health / maxHealth * 100))}%`;
    const boss = game.enemies.find(enemy => enemy.boss && enemy.health > 0);
    bossBar.hidden = !boss;
    if (boss) bossBar.querySelector('span').style.width = `${Math.max(0, Math.min(100, boss.health / boss.maxHealth * 100))}%`;
  }

  function tick(time) {
    if (destroyed) return;
    const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.05) : 0;
    lastTime = time;
    if (mode === 'playing' && game) {
      const p = position(game.player);
      camera = { x: p.x - viewWidth / 2, y: p.y - viewHeight / 2 };
      const nearest = game.enemies.reduce((best, enemy) => !best || Math.hypot(enemy.x - p.x, enemy.y - p.y) < Math.hypot(best.x - p.x, best.y - p.y) ? enemy : best, null);
      const autoAim = touch.size && nearest;
      const aimX = autoAim ? nearest.x : pointer.active ? pointer.x + camera.x : p.x + 1;
      const aimY = autoAim ? nearest.y : pointer.active ? pointer.y + camera.y : p.y;
      const input = { up: keys.has('w') || keys.has('arrowup') || touch.has('up'), down: keys.has('s') || keys.has('arrowdown') || touch.has('down'), left: keys.has('a') || keys.has('arrowleft') || touch.has('left'), right: keys.has('d') || keys.has('arrowright') || touch.has('right'), shoot: pointer.down || keys.has(' ') || touch.has('shoot'), sword: keys.has('j') || touch.has('attack'), jump: keys.has('k') || touch.has('jump'), spell: keys.has('q') || touch.has('fire') ? 'fire' : keys.has('e') || touch.has('lightning') ? 'lightning' : undefined, dodge: keys.has('shift'), aimX, aimY };
      game.update(dt, input);
      updateHud();
      const state = String(game.state || '').toLowerCase().replace(/[\s_-]/g, '');
      if (state === 'gameover') finish('gameover');
      else if (state === 'levelcomplete') finish('level');
      else if (state === 'victory') finish('victory');
    }
    draw();
    texture?.refresh();
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') { event.preventDefault(); if (mode === 'playing') pause(); else if (mode === 'paused') resume(); else close(); return; }
    if (event.key === 'Tab') {
      const focusable = [...root.querySelectorAll('button, input, .cyber-canvas[tabindex]')].filter(el => !el.closest('[hidden]') && !el.disabled && (el !== canvas || mode === 'playing'));
      if (focusable.length) { const first = focusable[0]; const last = focusable[focusable.length - 1]; if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); } }
    }
    if (mode !== 'playing') return;
    const key = event.key.toLowerCase();
    if ((key === ' ' && event.target instanceof HTMLButtonElement) || event.target instanceof HTMLInputElement) return;
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'j', 'k', 'q', 'e', 'shift'].includes(key)) { event.preventDefault(); keys.add(key); }
  }
  function onKeyUp(event) { keys.delete(event.key.toLowerCase()); }
  function onPointerMove(event) { if (!canvas.contains(event.target)) return; const rect = canvas.getBoundingClientRect(); pointer.x = event.clientX - rect.left; pointer.y = event.clientY - rect.top; pointer.active = true; }
  function onPointerDown(event) { if (mode === 'playing' && event.button === 0 && canvas.contains(event.target)) { pointer.down = true; onPointerMove(event); audio.unlock(); } }
  function onPointerUp() { pointer.down = false; }
  function onBlur() { keys.clear(); pointer.down = false; if (mode === 'playing') pause(); }
  function onClick(event) {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'close') close();
    else if (action === 'start') { saveRun(); start(); }
    else if (action === 'levels') selectLevel();
    else if (action === 'level') { const level = Number(event.target.closest('[data-level]').dataset.level); if (level <= (getProfile()?.adventure?.unlockedLevel ?? 1)) start(level); }
    else if (action === 'continue' && mode === 'levelComplete' && game.continueLevel()) { mode = 'playing'; lastTime = 0; screen.hidden = true; touchControls.hidden = false; canvas.tabIndex = 0; audio.startMusic(musicTrack()); canvas.focus(); }
    else if (action === 'pause') pause();
    else if (action === 'resume') resume();
    else if (action === 'menu') showMenu();
    else if (action === 'music-mute' || action === 'effects-mute') { const music = action === 'music-mute'; const muted = music ? !audio.musicMuted : !audio.effectsMuted; if (music) audio.setMusicMuted(muted); else audio.setEffectsMuted(muted); if (getProfile()) updateAdventureProgress({ [music ? 'musicEnabled' : 'effectsEnabled']: !muted }); const button = event.target.closest('button'); button.setAttribute('aria-pressed', String(muted)); button.setAttribute('aria-label', `${muted ? 'Unmute' : 'Mute'} ${music ? 'music' : 'sound effects'}`); }
  }
  function onVolume(event) { const music = event.target.dataset.volume === 'music'; const value = Number(event.target.value); if (music) audio.setMusicVolume(value / 100); else audio.setEffectsVolume(value / 100); if (getProfile()) updateAdventureProgress({ [music ? 'musicVolume' : 'effectsVolume']: value }); }
  function close() {
    if (destroyed) return;
    saveRun();
    destroyed = true; phaser?.destroy(true); gsap.killTweensOf(screen.querySelectorAll('*')); audio.destroy();
    window.removeEventListener('resize', resize); window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('pointerup', onPointerUp); window.removeEventListener('blur', onBlur);
    root.removeEventListener('pointermove', onPointerMove); root.removeEventListener('pointerdown', onPointerDown); root.removeEventListener('click', onClick); volumes.forEach(volume => volume.removeEventListener('input', onVolume));
    root.remove(); previous?.focus?.(); onClose();
  }
  window.addEventListener('resize', resize); window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp); window.addEventListener('pointerup', onPointerUp); window.addEventListener('blur', onBlur);
  root.addEventListener('pointermove', onPointerMove); root.addEventListener('pointerdown', onPointerDown); root.addEventListener('click', onClick); volumes.forEach(volume => volume.addEventListener('input', onVolume));
  for (const button of touchControls.querySelectorAll('[data-touch]')) {
    const release = event => { touch.delete(button.dataset.touch); event.preventDefault(); };
    button.addEventListener('pointerdown', event => { event.preventDefault(); button.setPointerCapture(event.pointerId); touch.add(button.dataset.touch); });
    button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release); button.addEventListener('lostpointercapture', release);
  }
  resize(); showMenu();
  phaser = new Phaser.Game({ type: Phaser.CANVAS, parent: canvas, width: Math.max(1, viewWidth), height: Math.max(1, viewHeight), audio: { noAudio: true }, scene: createCyberScene({
    buffer, onReady: (sceneTexture, sceneImage) => { texture = sceneTexture; image = sceneImage; }, onUpdate: tick,
  }) });
  return close;
}