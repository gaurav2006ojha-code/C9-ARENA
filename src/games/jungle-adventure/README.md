# Jungle Monster Quest scene

Import `JungleAdventureScene` (named or default) from `./scene.js` and register it in a Phaser game configured with Arcade Physics, for example:

```js
import Phaser from 'phaser'
import JungleAdventureScene from './scene.js'

const game = new Phaser.Game({
  type: Phaser.AUTO,
  width: 800, height: 600,
  physics: { default: 'arcade' },
  scene: [JungleAdventureScene],
})
// After boot, start a chosen level (1–30):
game.scene.start('JungleAdventure', { level: 1, touchControls: true })
```

The first scene starts automatically at level 1 unless another boot scene is used. Pass `level` when starting or restarting the scene; invalid levels throw `RangeError`. `touchControls` defaults to the device's touch capability and can be explicitly enabled or disabled. The scene sets its Arcade world gravity to 900 and uses a 3200 by 600 playfield; a viewport around 800 by 600 is recommended.

Move with arrows or A/D, jump and double-jump with Up/W/Space, and attack with J. Touch buttons support simultaneous movement and actions. A separate UI can call `scene.setControls({ left, right, jump, attack })` with held boolean values; release jump or attack before pressing again. Keyboard and virtual controls combine. Call `scene.getState()` for `{ level, world, worldName, health, score, boss, finished }`.

Listen on `scene.events` for `state` (initial state and health/score changes), `checkpoint` (`{ x, y }`), `complete` (state plus `nextLevel`, or `null` after level 30), and `gameover` (state). Subscribe before the scene's `create` event to receive the initial state, or call `getState()` afterward. The host chooses when to restart or start the next level; score and health reset on each start. On boss levels the exit unlocks after defeating the boss.

The art is generated at runtime; no original jungle art was available. All 30 stages use the same platform layout, with six palettes, increasing enemy difficulty, and a boss every fifth stage. There is no persistence, audio, built-in HUD, or automatic progression. Touch controls are positioned for the initial viewport size and do not reposition on resize.