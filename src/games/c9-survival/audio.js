import { CyberAudio } from '../../cyber/audio.js'

export class SurvivalAudio extends CyberAudio {
  shoot() { this.effect('shoot') }
  hit() { this.effect('hit') }
  pickup() { this.effect('pickup') }
  victory() { this.effect('victory') }
  defeat() { this.effect('defeat') }
}