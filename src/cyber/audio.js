import { Howl, Howler } from 'howler';

const SAMPLE_RATE = 22050;
const clamp = value => Math.max(0, Math.min(1, Number(value) || 0));

// Render small original PCM clips so Howler can handle playback and mixing.
function render(duration, sample) {
  const length = Math.floor(duration * SAMPLE_RATE);
  const bytes = new Uint8Array(44 + length * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset, value) => { for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i); };
  text(0, 'RIFF'); view.setUint32(4, bytes.length - 8, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true); view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, length * 2, true);
  for (let i = 0; i < length; i++) {
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample(i / SAMPLE_RATE))) * 32767, true);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function bell(t, frequency, duration) {
  if (t < 0 || t >= duration) return 0;
  const envelope = Math.min(1, t * 35) * Math.exp(-4 * t / duration);
  return envelope * (Math.sin(2 * Math.PI * frequency * t) + 0.3 * Math.sin(2 * Math.PI * frequency * 2.01 * t));
}

function musicSample(t) {
  const melody = [440, 523.25, 659.25, 783.99, 659.25, 523.25, 493.88, 392,
    440, 523.25, 698.46, 659.25, 587.33, 493.88, 523.25, 0];
  const index = Math.floor(t / 0.5);
  const local = t - index * 0.5;
  const roots = [220, 174.61, 196, 220];
  const root = roots[Math.floor(index / 4)];
  const melodyNote = melody[index];
  const chordTime = t % 2;
  return (melodyNote ? bell(local, melodyNote, 0.48) * 0.17 : 0)
    + bell(local, root * (index % 2 ? 1.5 : 1), 0.49) * 0.12
    + (bell(chordTime, root, 1.95) + bell(chordTime, root * 1.5, 1.95)) * 0.09;
}

function environmentSample(t) {
  const notes = [293.66, 369.99, 440, 554.37, 493.88, 440, 369.99, 329.63,
    293.66, 369.99, 440, 587.33, 554.37, 440, 329.63, 0];
  const index = Math.floor(t / 0.5);
  const local = t % 0.5;
  const root = [146.83, 123.47, 130.81, 146.83][Math.floor(index / 4)];
  return (notes[index] ? bell(local, notes[index], 0.48) * 0.17 : 0)
    + bell(local, root * (index % 2 ? 2 : 1), 0.48) * 0.13
    + bell(t % 2, root * 1.5, 1.95) * 0.1;
}

function bossSample(t) {
  const notes = [110, 110, 130.81, 110, 155.56, 146.83, 130.81, 98,
    110, 110, 164.81, 155.56, 146.83, 130.81, 123.47, 98];
  const index = Math.floor(t / 0.5);
  const local = t % 0.5;
  const pulse = Math.sin(2 * Math.PI * notes[index] * local);
  return pulse * Math.exp(-4 * local) * 0.22
    + bell(local, notes[index] * 2, 0.48) * 0.14
    + bell(t % 1, index % 4 < 2 ? 55 : 49, 0.95) * 0.15;
}

const tracks = {
  default: musicSample,
  environment: environmentSample,
  boss: bossSample,
};

const effects = {
  shoot: [0.24, t => bell(t, 880 - 900 * t, 0.24) * 0.35],
  hit: [0.3, t => (bell(t, 145, 0.3) + bell(t, 92, 0.3)) * 0.28],
  pickup: [0.55, t => (bell(t, 659.25, 0.35) + bell(t - 0.12, 987.77, 0.4)) * 0.25],
  end: [1.1, t => (bell(t, 523.25, 0.7) + bell(t - 0.18, 659.25, 0.7) + bell(t - 0.36, 783.99, 0.7)) * 0.2],
  monsterAttack: [0.45, t => (Math.sin(2 * Math.PI * (150 * t - 110 * t * t)) + 0.4 * Math.sin(2 * Math.PI * 71 * t)) * Math.exp(-7 * t) * 0.3],
  coin: [0.4, t => (bell(t, 1318.51, 0.2) + bell(t - 0.08, 1975.53, 0.3)) * 0.25],
  powerup: [0.7, t => (bell(t, 392, 0.3) + bell(t - 0.12, 587.33, 0.3) + bell(t - 0.24, 783.99, 0.45)) * 0.22],
  victory: [1.4, t => (bell(t, 523.25, 0.4) + bell(t - 0.16, 659.25, 0.4) + bell(t - 0.32, 783.99, 0.4) + bell(t - 0.48, 1046.5, 0.9)) * 0.22],
  defeat: [1.4, t => (bell(t, 392, 0.45) + bell(t - 0.22, 311.13, 0.45) + bell(t - 0.44, 261.63, 0.85)) * 0.24],
};

export class CyberAudio {
  constructor() {
    this.volume = 0.35;
    this.muted = false;
    this.musicVolume = 1;
    this.effectsVolume = 1;
    this.musicMuted = false;
    this.effectsMuted = false;
    this.music = null;
    this.musicTrack = 'default';
    this.tracks = {};
    this.sounds = {};
    this.temporary = new Set();
    this.destroyed = false;
  }

  async unlock() {
    if (this.destroyed) return;
    try {
      if (!this.music) {
        for (const [name, sample] of Object.entries(tracks)) {
          this.tracks[name] = new Howl({ src: [render(8, sample)], format: ['wav'], loop: true });
        }
        this.music = this.tracks[this.musicTrack];
        for (const [name, [duration, sample]] of Object.entries(effects)) {
          this.sounds[name] = new Howl({ src: [render(duration, sample)], format: ['wav'] });
        }
        this.updateVolumes();
      }
      if (Howler.ctx && Howler.ctx.state === 'suspended') await Howler.ctx.resume();
    } catch (error) { console.warn('Audio initialization failed:', error); }
  }

  updateVolumes() {
    const master = this.muted ? 0 : this.volume;
    for (const music of Object.values(this.tracks)) music.volume(master * (this.musicMuted ? 0 : this.musicVolume));
    const effectsVolume = master * (this.effectsMuted ? 0 : this.effectsVolume);
    for (const sound of Object.values(this.sounds)) sound.volume(effectsVolume);
    for (const sound of this.temporary) sound.volume(effectsVolume);
  }

  setVolume(value) { this.volume = clamp(value); this.updateVolumes(); }
  setMuted(muted) { this.muted = Boolean(muted); this.updateVolumes(); }
  setMusicVolume(value) { this.musicVolume = clamp(value); this.updateVolumes(); }
  setEffectsVolume(value) { this.effectsVolume = clamp(value); this.updateVolumes(); }
  setMusicMuted(muted) { this.musicMuted = Boolean(muted); this.updateVolumes(); }
  setEffectsMuted(muted) { this.effectsMuted = Boolean(muted); this.updateVolumes(); }

  tone(frequency, duration = 0.12, type = 'square', volume = 0.12, delay = 0) {
    if (!this.music || this.destroyed || frequency <= 0 || duration <= 0) return;
    const wait = Math.max(0, delay);
    const sound = new Howl({ src: [render(wait + duration, t => {
      const local = t - wait;
      if (local < 0) return 0;
      const phase = (local * frequency) % 1;
      const wave = type === 'square' ? (phase < 0.5 ? 1 : -1)
        : type === 'sawtooth' ? 2 * phase - 1
          : type === 'triangle' ? 1 - 4 * Math.abs(phase - 0.5) : Math.sin(phase * 2 * Math.PI);
      return wave * volume * Math.exp(-5 * local / duration);
    })], format: ['wav'], onend: () => { sound.unload(); this.temporary.delete(sound); } });
    this.temporary.add(sound);
    this.updateVolumes();
    sound.play();
  }

  effect(name) { if (!this.destroyed && this.sounds[name]) this.sounds[name].play(); }
  setMusicTrack(name) {
    if (this.destroyed || !Object.hasOwn(tracks, name) || name === this.musicTrack) return;
    const playing = this.music && this.music.playing();
    if (this.music) this.music.stop();
    this.musicTrack = name;
    this.music = this.tracks[name] || null;
    if (playing && this.music) this.music.play();
  }
  startMusic(name) {
    if (name !== undefined) this.setMusicTrack(name);
    if (!this.destroyed && this.music && !this.music.playing()) this.music.play();
  }
  stopMusic() { if (this.music) this.music.stop(); }

  destroy() {
    this.destroyed = true;
    for (const music of Object.values(this.tracks)) music.unload();
    for (const sound of Object.values(this.sounds)) sound.unload();
    for (const sound of this.temporary) sound.unload();
    this.music = null;
    this.tracks = {};
    this.sounds = {};
    this.temporary.clear();
  }
}