export const games = [
  { id: 'cyber-arena', name: 'Cyber Arena', category: 'PRECISION SHOOTER', description: 'Survive the waves in CYBER ARENA.', tag: 'PLAY CYBER ARENA', icon: 'aim', art: 'aim', load: () => import('../cyber/game.js').then(module => module.openCyberArena) },
  { id: 'jungle-monster-quest', name: 'Jungle Monster Quest', category: 'ADVENTURE', description: 'Explore six worlds in a side-scrolling quest.', tag: 'PLAY JUNGLE QUEST', icon: 'reaction', art: 'reaction', load: () => import('./jungle-adventure/game.js').then(module => module.openJungleQuest) },
  { id: 'neon-rush', name: 'Neon Rush 3D', category: 'ENDLESS RUNNER', description: 'Race through a neon city in a 3D survival run.', tag: 'PLAY NEON RUSH', icon: 'speed', art: 'speed', load: () => import('./neon-rush/game.js').then(module => module.openNeonRush) },
  { id: 'c9-survival', name: 'C9 Survival', category: 'OFFLINE SURVIVAL', description: 'Outlast AI survivors on a large battlefield.', tag: 'PLAY C9 SURVIVAL', icon: 'trophy', art: 'survival', load: () => import('./c9-survival/game.js').then(module => module.openC9Survival) },
]

export function createGameLauncher(entries) {
  let busy = false
  return async (id) => {
    const game = entries.find(entry => entry.id === id)
    if (!game?.load || busy) return false
    busy = true
    try {
      const open = await game.load()
      open(() => { busy = false })
      return true
    } catch (error) {
      busy = false
      throw error
    }
  }
}