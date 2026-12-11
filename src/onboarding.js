import './onboarding.css'
import { getProfile, registerProfile, updateProfile } from './profile.js'

export const character = (gender) => `
  <svg viewBox="0 0 180 190" fill="none" aria-hidden="true" focusable="false">
    <circle cx="90" cy="92" r="72" fill="#16343c" stroke="#2c6771" stroke-width="2"/>
    <path d="M28 181c4-37 25-55 62-55s58 18 62 55" fill="${gender === 'boy' ? '#237587' : '#69568d'}"/>
    <path d="M75 118h30v20l-15 12-15-12z" fill="#cb8968"/>
    ${gender === 'girl' ? '<path d="M48 75c0-34 16-53 42-53s42 19 42 53v60H48z" fill="#27222f"/>' : ''}
    <path d="M57 69c0-25 13-39 33-39s33 14 33 39v24c0 25-14 40-33 40S57 118 57 93z" fill="#eeb493"/>
    ${gender === 'boy' ? '<path d="M56 77V65c0-28 15-43 37-43 20 0 34 14 32 42l-3 10-7-21c-15 9-33 12-52 10z" fill="#302633"/>' : '<path d="M56 74c-2-29 12-51 34-51 25 0 39 18 34 51l-9-19c-15 7-30 9-49 8z" fill="#27222f"/>'}
    <path d="M71 88h7m24 0h7" stroke="#352633" stroke-width="4" stroke-linecap="round"/>
    <path d="M82 108c5 4 11 4 16 0" stroke="#a65e55" stroke-width="3" stroke-linecap="round"/>
    <path d="m61 141 29 18 29-18M90 159v22" stroke="#a9eaf0" stroke-opacity=".6" stroke-width="2"/>
  </svg>`

let activeOnboarding

export function showOnboarding({ edit = false } = {}) {
  if (activeOnboarding) return activeOnboarding

  const existing = edit ? getProfile() : null
  if (edit && !existing) return Promise.resolve(null)

  const previousFocus = document.activeElement
  const dialog = document.createElement('dialog')
  dialog.className = 'onboarding'
  dialog.setAttribute('aria-labelledby', 'onboarding-title')
  dialog.innerHTML = `
    <div class="onboarding-shell">
      <header class="onboarding-header"><span class="onboarding-brand">C9<span> / </span>ARENA</span><span class="onboarding-header-note">PLAYER SETUP / 01</span></header>
      <main class="onboarding-content">
        <div class="onboarding-intro"><span class="onboarding-kicker"><span aria-hidden="true">●</span> YOUR JOURNEY STARTS HERE</span><h1 id="onboarding-title">MAKE YOUR <em>MARK.</em></h1><p>Every player has a story. Let's start yours.</p></div>
        <form class="onboarding-form">
          <div class="onboarding-field"><label for="onboarding-name">PLAYER NAME <span>01</span></label><input id="onboarding-name" name="name" type="text" autocomplete="nickname" maxlength="40" required placeholder="Enter your player name" aria-describedby="onboarding-name-hint"><small id="onboarding-name-hint">This is how you'll appear in the arena.</small></div>
          <fieldset class="onboarding-field"><legend>CHOOSE YOUR CHARACTER <span>02</span></legend><div class="onboarding-choices">
            <label class="onboarding-choice"><input type="radio" name="gender" value="boy" required><span class="onboarding-card"><span class="onboarding-character">${character('boy')}</span><span class="onboarding-choice-label">MALE / BOY <span aria-hidden="true">↗</span></span></span></label>
            <label class="onboarding-choice"><input type="radio" name="gender" value="girl" required><span class="onboarding-card"><span class="onboarding-character">${character('girl')}</span><span class="onboarding-choice-label">FEMALE / GIRL <span aria-hidden="true">↗</span></span></span></label>
          </div></fieldset>
          <p class="onboarding-error" role="alert" hidden></p>
          <button class="onboarding-submit" type="submit">${edit ? 'SAVE PROFILE' : 'START PLAYING'} <span aria-hidden="true">↗</span></button>
          ${edit ? '<button class="onboarding-submit onboarding-cancel" type="button">CANCEL</button>' : ''}
          <p class="onboarding-footnote">Stored locally in this browser, not secure authentication.</p>
        </form>
      </main>
      <footer class="onboarding-footer"><span>BUILT FOR THE COMPETITIVE SPIRIT</span><span>C9 ARENA / PLAYER 01</span></footer>
    </div>`

  document.body.append(dialog)
  const form = dialog.querySelector('form')
  const nameInput = form.elements.name
  const submit = form.querySelector('button')
  const error = form.querySelector('.onboarding-error')
  if (existing) {
    nameInput.value = existing.name
    form.elements.gender.value = existing.gender
    dialog.querySelector('#onboarding-title').textContent = 'EDIT YOUR PROFILE.'
  }

  activeOnboarding = new Promise((resolve) => {
    const close = (profile) => {
      dialog.close()
      dialog.remove()
      activeOnboarding = undefined
      if (previousFocus?.isConnected) previousFocus.focus()
      resolve(profile)
    }
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault()
      if (edit) close(null)
    })
    form.querySelector('.onboarding-cancel')?.addEventListener('click', () => close(null))
    form.addEventListener('submit', async (event) => {
      event.preventDefault()
      const name = nameInput.value.trim()
      if (!name) {
        nameInput.setCustomValidity('Please enter a player name.')
        nameInput.reportValidity()
        return
      }
      error.hidden = true
      submit.disabled = true
      try {
        const profile = edit ? updateProfile(name, form.elements.gender.value) : registerProfile(name, form.elements.gender.value)
        close(profile)
      } catch {
        error.textContent = 'Could not save your profile. Please check your storage settings and try again.'
        error.hidden = false
        submit.disabled = false
      }
    })
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''))
  })

  dialog.showModal()
  nameInput.focus()
  return activeOnboarding
}