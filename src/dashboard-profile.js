import { getProfile, resetProfile, isProfilePersistent } from './profile.js'
import { showOnboarding, character } from './onboarding.js'
import { games } from './games/registry.js'

const duration = seconds => {
  const minutes = Math.floor(seconds / 60)
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

export function setupPlayerProfile() {
  const panel = document.querySelector('.stats-panel')
  panel.querySelector('.profile-row').remove()
  panel.querySelector('.stats-grid').remove()
  const content = document.createElement('div')
  content.className = 'player-details'
  content.innerHTML = `<div class="profile-row"><div class="avatar" aria-hidden="true">✦</div><div><strong data-name></strong><span data-character></span></div></div><div class="player-id">PLAYER ID <span data-id></span></div><div class="stats-grid player-stats"><div><span>GAMES PLAYED</span><strong data-games></strong></div><div><span>TOTAL SCORE</span><strong data-total></strong></div><div><span>BEST SCORE</span><strong data-best></strong></div><div><span>ENEMIES DEFEATED</span><strong data-kills></strong></div><div><span>HIGHEST LEVEL</span><strong data-level></strong></div><div><span>TOTAL PLAY TIME</span><strong data-time></strong></div></div><div class="player-last">LAST PLAYED <span data-last></span></div><button class="reset-profile" type="button">RESET PROFILE</button><p class="profile-privacy">Profile and results stay on this device.</p>`
  content.querySelector('.reset-profile').insertAdjacentHTML('beforebegin', '<div class="recent-activity"><h3>RECENT ACTIVITY</h3><div data-activity></div></div><h3 id="settings">PROFILE SETTINGS</h3><button class="reset-profile edit-profile" type="button">EDIT PROFILE</button> ')
  panel.append(content)
  const set = (key, value) => { content.querySelector(`[data-${key}]`).textContent = value }
  function render() {
    const profile = getProfile()
    const headerName = document.querySelector('[data-header-name]')
    const headerProfile = document.querySelector('[data-header-profile]')
    const headerAvatar = document.querySelector('[data-header-avatar]')
    headerName.textContent = profile?.name ?? 'player'
    headerProfile.textContent = profile?.name ?? 'Player profile'
    headerAvatar.innerHTML = profile ? character(profile.character) : '✦'
    if (!profile) { content.hidden = true; return }
    content.hidden = false
    content.querySelector('.profile-privacy').textContent = isProfilePersistent() ? 'Profile and results are stored locally in this browser. Local storage is not secure authentication.' : 'Browser storage is unavailable. Your profile will only last for this session; it is not secure authentication.'
    const results = profile.results
    const sum = key => results.reduce((total, result) => total + result[key], 0)
    const max = key => results.reduce((highest, result) => Math.max(highest, result[key]), 0)
    set('name', profile.name)
    content.querySelector('.avatar').innerHTML = character(profile.character)
    set('character', `${profile.character === 'boy' ? 'BOY' : 'GIRL'} CHARACTER`)
    set('id', profile.id)
    set('games', results.length.toLocaleString())
    set('total', sum('score').toLocaleString())
    set('best', max('score').toLocaleString())
    set('kills', sum('enemiesDefeated').toLocaleString())
    set('level', max('level').toLocaleString())
    set('time', duration(sum('time')))
    const last = results.at(-1)?.playedAt
    set('last', last ? new Date(last).toLocaleString() : 'NOT YET')
    const activity = content.querySelector('[data-activity]')
    activity.replaceChildren()
    const recent = results.slice(-3).reverse()
    if (!recent.length) activity.textContent = 'No games played yet.'
    recent.forEach(result => {
      const row = document.createElement('p')
      const name = games.find(game => game.id === (result.gameId ?? 'cyber-arena'))?.name ?? 'Game'
      row.textContent = `${name} · ${result.score.toLocaleString()} points · ${new Date(result.playedAt).toLocaleString()}`
      activity.append(row)
    })
  }
  content.querySelector('.edit-profile').addEventListener('click', () => showOnboarding({ edit: true }))
  content.querySelector('.reset-profile:not(.edit-profile)').addEventListener('click', () => {
    if (!window.confirm('Reset your local profile and all saved game results? This cannot be undone.')) return
    resetProfile()
    showOnboarding()
  })
  window.addEventListener('profilechange', render)
  render()
  if (!getProfile()) showOnboarding()
}