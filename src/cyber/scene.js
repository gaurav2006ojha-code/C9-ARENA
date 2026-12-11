export function createCyberScene({ buffer, onReady, onUpdate }) {
  return {
    create() {
      const texture = this.textures.addCanvas('arena-field', buffer)
      const image = this.add.image(0, 0, 'arena-field').setOrigin(0)
      onReady(texture, image)
    },
    update(time) { onUpdate(time) },
  }
}