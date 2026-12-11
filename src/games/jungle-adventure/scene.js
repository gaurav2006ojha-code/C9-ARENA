import Phaser from 'phaser'
import { getLevel, nextLevel } from './levels.js'
import { drawMonster } from '../../cyber/art.js'
import { createEnvironment } from './environment.js'

const WIDTH = 3200
const FLOOR = 530
const PLAYER_SPEED = 220
const JUMP_SPEED = -410

/** Standalone Arcade Physics scene. See README.md for integration and events. */
export class JungleAdventureScene extends Phaser.Scene {
  constructor() {
    super({ key: 'JungleAdventure' })
  }

  init(data = {}) {
    this.level = getLevel(data.level ?? 1)
    this.showTouchControls = data.touchControls ?? this.sys.game.device.input.touch
    this.gender = data.gender === 'girl' ? 'girl' : 'boy'
    this.health = 5
    this.score = 0
    this.coins = 0
    this.diamonds = 0
    this.xp = 0
    this.enemiesDefeated = 0
    this.checkpoint = { x: 90, y: FLOOR - 60 }
    this.controls = { left: false, right: false, jump: false, attack: false }
    this.previous = { jump: false, attack: false }
    this.jumps = 0
    this.lastGroundedAt = -Infinity
    this.jumpBufferedUntil = -Infinity
    this.facing = 1
    this.invulnerableUntil = 0
    this.attackUntil = 0
    this.finished = false
  }

  create() {
    this.makeTextures()
    this.cameras.main.setBackgroundColor(this.level.background)
    this.physics.world.gravity.y = 900
    this.physics.world.resume()
    this.physics.world.setBounds(0, 0, WIDTH, 700)
    this.cameras.main.setBounds(0, 0, WIDTH, 600)

    createEnvironment(this, this.level.world)

    this.platforms = this.physics.add.staticGroup()
    for (const [x, width] of [[350, 700], [1000, 480], [1590, 480], [2180, 480], [2820, 760]]) {
      this.platforms.create(x, FLOOR + 30, 'jungle-ground').setDisplaySize(width, 60).refreshBody()
    }
    for (const [x, y, width] of [[400, 420, 150], [850, 390, 130], [1250, 420, 120], [1840, 390, 150], [2430, 410, 140]]) {
      this.platforms.create(x, y, 'jungle-ground').setDisplaySize(width, 20).refreshBody()
    }
    this.moving = this.physics.add.group({ allowGravity: false, immovable: true })
    for (const x of [710, 1300, 1890, 2480]) {
      const platform = this.moving.create(x, 475, 'jungle-platform')
      platform.setImmovable(true).setVelocityX(65)
      platform.setData('origin', x)
    }
    this.player = this.physics.add.sprite(this.checkpoint.x, this.checkpoint.y, `jungle-player-${this.gender}`)
    this.player.setCollideWorldBounds(true).setBounce(0).setSize(28, 40)
    this.physics.add.collider(this.player, this.platforms)
    this.physics.add.collider(this.player, this.moving)
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1)

    this.enemies = this.physics.add.group()
    for (const x of [500, 1050, 1640, 2230, 2760]) this.spawnEnemy(x, false)
    if (this.level.boss) this.spawnEnemy(3000, true)
    this.physics.add.collider(this.enemies, this.platforms)
    this.physics.add.overlap(this.player, this.enemies, this.touchEnemy, null, this)

    this.pickups = this.physics.add.staticGroup()
    for (const [index, [x, y]] of [[400, 385], [850, 355], [1250, 385], [1840, 355], [2430, 375], [2700, 490]].entries()) {
      const type = index % 2 ? 'diamond' : 'coin'
      this.pickups.create(x, y, `jungle-${type}`).setData('type', type)
    }
    this.physics.add.overlap(this.player, this.pickups, (player, pickup) => this.collectPickup(pickup))

    this.traps = this.physics.add.staticGroup()
    for (const x of [600, 1120, 1700, 2300]) this.traps.create(x, FLOOR - 10, 'jungle-spikes')
    this.physics.add.overlap(this.player, this.traps, () => this.damagePlayer(), null, this)
    this.flag = this.physics.add.staticImage(1550, FLOOR - 35, 'jungle-flag')
    this.physics.add.overlap(this.player, this.flag, () => {
      if (this.checkpoint.x !== 1550) {
        this.checkpoint = { x: 1550, y: FLOOR - 60 }
        this.flag.setTint(0xffff88)
        this.events.emit('checkpoint', { ...this.checkpoint })
      }
    })
    this.exit = this.physics.add.staticImage(3150, FLOOR - 38, 'jungle-exit')
    this.physics.add.overlap(this.player, this.exit, () => this.completeLevel())
    this.keys = this.input.keyboard?.addKeys('LEFT,RIGHT,UP,SPACE,A,D,W,J,X')
    if (this.showTouchControls) this.createTouchControls()
    this.emitState()
  }

  createTouchControls() {
    this.input.addPointer(3)
    const width = this.scale.width
    const height = this.scale.height
    for (const [label, control, x] of [['◀', 'left', 45], ['▶', 'right', 115], ['JUMP', 'jump', width - 125], ['HIT', 'attack', width - 50]]) {
      const button = this.add.text(x, height - 50, label, { fontSize: '18px', color: '#ffffff', backgroundColor: '#243c35', padding: { x: 12, y: 12 } })
        .setOrigin(0.5).setScrollFactor(0).setDepth(100).setAlpha(0.8).setInteractive()
      button.on('pointerdown', () => { this.controls[control] = true })
      button.on('pointerup', () => { this.controls[control] = false })
      button.on('pointerout', () => { this.controls[control] = false })
      button.on('pointerupoutside', () => { this.controls[control] = false })
    }
  }

  makeTextures() {
    const illustrated = (key, draw) => {
      if (this.textures.exists(key)) return
      const texture = this.textures.createCanvas(key, 48, 48)
      draw(texture.context)
      texture.refresh()
    }
    for (const gender of ['boy', 'girl']) {
      for (const pose of ['idle', 'run1', 'run2', 'jump', 'attack']) {
        illustrated(`jungle-player-${gender}${pose === 'idle' ? '' : `-${pose}`}`, ctx => {
          const girl = gender === 'girl'
          const stride = pose === 'run1' ? 4 : pose === 'run2' ? -4 : 0
          ctx.fillStyle = '#594031'
          ctx.fillRect(15 + stride, pose === 'jump' ? 32 : 35, 7, 7)
          ctx.fillRect(26 - stride, 35, 7, 7)
          ctx.fillStyle = girl ? '#9b507c' : '#437b70'
          ctx.fillRect(16, 23, 16, 14)
          ctx.fillStyle = '#e7aa85'
          ctx.fillRect(17, 9, 14, 14)
          ctx.fillRect(pose === 'attack' ? 31 : 12, 24, pose === 'attack' ? 10 : 5, 5)
          ctx.fillStyle = girl ? '#794456' : '#604337'
          ctx.fillRect(16, 7, 16, 6)
          if (girl) ctx.fillRect(15, 11, 4, 14)
          ctx.fillStyle = '#302536'
          ctx.fillRect(27, 15, 2, 2)
          ctx.fillStyle = '#dce4da'
          if (pose === 'attack') ctx.fillRect(39, 21, 7, 3)
          else ctx.fillRect(32, 27, 9, 3)
        })
      }
    }
    for (const type of ['drone', 'swift', 'tank', 'warrior', 'boss']) {
      illustrated(`jungle-enemy-${type}`, ctx => drawMonster(ctx, { x: 24, y: 24, radius: 16, type }, { moving: false, healthBar: false }))
    }
    if (this.textures.exists('jungle-ground')) return
    const g = this.make.graphics({ x: 0, y: 0, add: false })
    const texture = (key, width, height, draw) => {
      g.clear()
      draw(g)
      g.generateTexture(key, width, height)
    }
    texture('jungle-ground', 64, 32, g => { g.fillStyle(0x765034); g.fillRect(0, 0, 64, 32); g.fillStyle(0x55a84f); g.fillRect(0, 0, 64, 7) })
    texture('jungle-platform', 90, 16, g => { g.fillStyle(0xb1884c); g.fillRoundedRect(0, 0, 90, 16, 5) })
    texture('jungle-coin', 20, 24, g => { g.fillStyle(0xffd45c); g.fillEllipse(10, 12, 18, 22); g.lineStyle(2, 0xfff0a3); g.strokeEllipse(10, 12, 12, 17) })
    texture('jungle-diamond', 20, 24, g => { g.fillStyle(0x6ee5ff); g.fillTriangle(10, 0, 20, 10, 10, 24); g.fillTriangle(10, 0, 0, 10, 10, 24) })
    texture('jungle-spikes', 44, 20, g => { g.fillStyle(0xd8d8ca); for (let x = 0; x < 44; x += 11) g.fillTriangle(x, 20, x + 5, 0, x + 11, 20) })
    texture('jungle-flag', 24, 70, g => { g.fillStyle(0xeee4cc); g.fillRect(2, 0, 4, 70); g.fillStyle(0xef6554); g.fillTriangle(6, 0, 24, 10, 6, 22) })
    texture('jungle-exit', 42, 76, g => { g.fillStyle(0x493468); g.fillRoundedRect(0, 0, 42, 76, 15); g.fillStyle(0xdec7ff); g.fillRoundedRect(8, 8, 26, 68, 10) })
    g.destroy()
  }

  spawnEnemy(x, boss) {
    const types = ['drone', 'swift', 'tank', 'warrior']
    const type = boss ? 'boss' : types[(Math.floor(x / 500) + this.level.world) % types.length]
    const enemy = this.enemies.create(x, FLOOR - 45, `jungle-enemy-${type}`)
    enemy.setSize(32, 32)
    if (boss) enemy.setScale(2)
    enemy.setCollideWorldBounds(true)
    enemy.setData({ origin: x, hp: boss ? 10 + this.level.world * 2 : this.level.enemyHealth, boss })
    enemy.setVelocityX(-this.level.enemySpeed)
  }

  /** Set held virtual controls; keyboard and virtual input are combined. */
  setControls(controls) {
    Object.assign(this.controls, controls)
  }

  getState() {
    return { level: this.level.number, world: this.level.world + 1, worldName: this.level.worldName, health: this.health, score: this.score, coins: this.coins, diamonds: this.diamonds, xp: this.xp, enemiesDefeated: this.enemiesDefeated, boss: this.level.boss, finished: this.finished }
  }

  emitState() { this.events.emit('state', this.getState()) }

  collectPickup(pickup) {
    if (!pickup.active) return
    const type = pickup.getData('type')
    pickup.destroy()
    if (type === 'coin') this.coins++
    else if (type === 'diamond') this.diamonds++
    else return
    this.score += 100
    this.xp += type === 'coin' ? 10 : 25
    this.events.emit('pickup', { type, ...this.getState() })
    this.emitState()
  }

  update(time) {
    if (this.finished) return
    const k = this.keys || {}
    const left = this.controls.left || k.LEFT?.isDown || k.A?.isDown
    const right = this.controls.right || k.RIGHT?.isDown || k.D?.isDown
    const jump = this.controls.jump || k.UP?.isDown || k.W?.isDown || k.SPACE?.isDown
    const attack = this.controls.attack || k.J?.isDown || k.X?.isDown
    const direction = Number(!!right) - Number(!!left)
    this.player.setVelocityX(direction * PLAYER_SPEED)
    if (direction) { this.facing = direction; this.player.setFlipX(direction < 0) }
    const grounded = (this.player.body.blocked.down || this.player.body.touching.down) && this.player.body.velocity.y >= 0
    if (grounded) {
      this.jumps = 0
      this.lastGroundedAt = time
    } else if (this.jumps === 0 && time - this.lastGroundedAt > 100) {
      this.jumps = 1
    }
    if (jump && !this.previous.jump) this.jumpBufferedUntil = time + 120
    if (time <= this.jumpBufferedUntil && this.jumps < 2) {
      this.player.setVelocityY(JUMP_SPEED)
      this.jumps++
      this.jumpBufferedUntil = -Infinity
      this.lastGroundedAt = -Infinity
    }
    if (attack && !this.previous.attack && time >= this.attackUntil) this.attack(time)
    this.previous = { jump: !!jump, attack: !!attack }
    this.player.setAlpha(time < this.invulnerableUntil ? 0.5 : 1)
    const pose = time < this.attackUntil - 230 ? 'attack' : !grounded ? 'jump' : direction ? (Math.floor(time / 120) % 2 ? 'run1' : 'run2') : 'idle'
    const texture = `jungle-player-${this.gender}${pose === 'idle' ? '' : `-${pose}`}`
    if (this.player.texture?.key !== texture) this.player.setTexture(texture)
    if (this.player.y > 650) this.respawn()
    this.moving.children.iterate(platform => {
      if (Math.abs(platform.x - platform.getData('origin')) > 70) platform.setVelocityX(platform.x > platform.getData('origin') ? -65 : 65)
    })
    this.enemies.children.iterate(enemy => {
      if (!enemy?.active) return
      if (Math.abs(enemy.x - enemy.getData('origin')) > 90 || enemy.body.blocked.left || enemy.body.blocked.right) {
        enemy.setVelocityX(enemy.x > enemy.getData('origin') ? -this.level.enemySpeed : this.level.enemySpeed)
      }
    })
  }

  attack(time) {
    this.attackUntil = time + 350
    this.events.emit('attack', { x: this.player.x, y: this.player.y, facing: this.facing })
    const slash = this.add.rectangle(this.player.x + this.facing * 35, this.player.y, 45, 35, 0xffef9c, 0.7)
    this.time.delayedCall(120, () => slash.destroy())
    this.enemies.children.iterate(enemy => {
      if (!enemy?.active || Math.abs(enemy.y - this.player.y) > 50) return
      const dx = (enemy.x - this.player.x) * this.facing
      if (dx < 0 || dx > (enemy.getData('boss') ? 85 : 65)) return
      const hp = enemy.getData('hp') - 1
      enemy.setData('hp', hp)
      if (hp <= 0) {
        const boss = enemy.getData('boss')
        this.score += boss ? 1000 : 200
        this.xp += boss ? 250 : 50
        this.enemiesDefeated++
        enemy.destroy()
        this.emitState()
      }
    })
  }

  touchEnemy() { this.damagePlayer() }

  damagePlayer() {
    if (this.finished || this.time.now < this.invulnerableUntil) return
    this.health--
    this.invulnerableUntil = this.time.now + 1200
    this.emitState()
    if (this.health <= 0) {
      this.finished = true
      this.physics.pause()
      this.events.emit('gameover', this.getState())
      return
    }
    this.player.setVelocityY(-260)
  }

  respawn() {
    this.damagePlayer()
    if (this.finished) return
    this.player.setPosition(this.checkpoint.x, this.checkpoint.y).setVelocity(0, 0)
    this.jumps = 0
    this.lastGroundedAt = -Infinity
    this.jumpBufferedUntil = -Infinity
  }

  completeLevel() {
    if (this.finished || (this.level.boss && this.enemies.getChildren().some(enemy => enemy.active && enemy.getData('boss')))) return
    this.finished = true
    this.physics.pause()
    this.events.emit('complete', { ...this.getState(), nextLevel: nextLevel(this.level.number) })
  }
}

export default JungleAdventureScene