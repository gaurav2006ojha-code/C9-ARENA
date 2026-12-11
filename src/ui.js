export const logo = `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M39 7H24L9 22v20l15 15h15l16-16V23H34l-8 8h20v7L35 49h-8L17 39V25l10-10h12l8 8 6-6L43 7h-4Z" fill="currentColor"/><path d="M32 24h18v7H32z" fill="currentColor"/></svg>`

const svg = (body) => `<svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
export const icons = {
  aim: svg('<circle cx="40" cy="40" r="24"/><circle cx="40" cy="40" r="15"/><circle cx="40" cy="40" r="5"/><path d="M40 5v15M40 60v15M5 40h15M60 40h15"/>'),
  reaction: svg('<path d="M45 5 19 43h17l-3 32 28-43H44z"/><path d="M15 20h8M57 60h8"/>'),
  memory: svg('<path d="M18 18h19v19H18zM43 18h19v19H43zM18 43h19v19H18zM43 43h19v19H43z"/><path d="M23 27h9M48 52h9"/>'),
  speed: svg('<path d="M15 59a29 29 0 1 1 50 0M40 40l16-16M25 57h30"/><circle cx="40" cy="40" r="4"/><path d="M40 11v6M13 40h6M61 40h6"/>'),
  trophy: svg('<path d="M25 13h30v16c0 12-6 19-15 19S25 41 25 29zM25 20H15v6c0 9 5 14 13 14M55 20h10v6c0 9-5 14-13 14M40 48v13M28 68h24M32 61h16"/><path d="m40 21 3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6-4.5-4 6-1z"/>'),
}
