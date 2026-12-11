import { createGameLauncher } from './games/registry.js'

export function setupInteractions(games, icons) {
  const menu = document.querySelector('.menu-toggle')
  const nav = document.querySelector('.navigation')
  menu.addEventListener('click', () => {
    const open = nav.classList.toggle('open')
    menu.setAttribute('aria-expanded', String(open))
    menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation')
  })
  nav.addEventListener('click', (event) => {
    if (!event.target.closest('a')) return
    nav.classList.remove('open')
    menu.setAttribute('aria-expanded', 'false')
    menu.setAttribute('aria-label', 'Open navigation')
    nav.querySelectorAll('a').forEach((link) => link.classList.toggle('active', link === event.target.closest('a')))
  })

  const dialog = document.querySelector('.game-dialog')
  const launch = createGameLauncher(games)
  document.querySelectorAll('[data-game]').forEach((card) => card.addEventListener('click', async () => {
    const game = games.find(entry => entry.id === card.dataset.game)
    if (!game) return
    if (game.load) {
      try {
        await launch(game.id)
      } catch (error) {
        console.error('Unable to launch game', error)
        dialog.querySelector('.dialog-icon').innerHTML = icons[game.icon]
        dialog.querySelector('#dialog-title').textContent = game.name
        dialog.querySelector('.dialog-description').textContent = 'Unable to launch this game. Please try again.'
        dialog.querySelector('.dialog-note').textContent = 'PLEASE TRY AGAIN'
        dialog.showModal()
      }
      return
    }
    dialog.querySelector('.dialog-icon').innerHTML = icons[game.icon]
    dialog.querySelector('#dialog-title').textContent = game.name
    dialog.querySelector('.dialog-description').textContent = game.detail
    dialog.querySelector('.dialog-note').textContent = 'COMING IN A FUTURE UPDATE'
    dialog.showModal()
  }))
  dialog.querySelectorAll('.dialog-close, .dialog-done').forEach((button) => button.addEventListener('click', () => dialog.close()))
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close() })
}