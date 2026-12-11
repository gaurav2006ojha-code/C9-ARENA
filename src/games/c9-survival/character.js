/**
 * Standalone procedural survivor, facing +Z with its feet at the origin.
 * createSurvivor(THREE, { color?, skinColor?, scale?, fadeDuration? }) returns
 * { group, update(state, dt), dispose }. Colors are Three.js color values;
 * scale defaults to 1 and fadeDuration to 0.18 seconds.
 *
 * update takes a state name: idle, walk, run, sprint, jump, fall, land, crouch,
 * shoot, reload, aim, damage or death, and a non-negative delta in seconds.
 * Omitted state means idle. One-shot states hold their final pose until changed;
 * to replay one, switch to another state first. States are exclusive, not layers.
 * Position, rotation, physics, state selection and scene ownership belong to the
 * caller. dispose releases this instance's resources and is idempotent.
 */
export function createSurvivor(THREE, options = {}) {
  if (!THREE) throw new TypeError('createSurvivor requires THREE')
  const { color = 0x586e54, skinColor = 0xc89270, scale = 1, fadeDuration = 0.18 } = options
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(fadeDuration) || fadeDuration < 0) {
    throw new TypeError('Invalid survivor options')
  }

  const group = new THREE.Group()
  group.name = 'survivor'
  group.scale.setScalar(scale)
  const geometries = new Set()
  const materials = new Set()
  const geometry = value => { geometries.add(value); return value }
  const material = value => {
    const result = new THREE.MeshStandardMaterial({ color: value, roughness: 0.85 })
    materials.add(result)
    return result
  }
  const box = geometry(new THREE.BoxGeometry(1, 1, 1))
  const sphere = geometry(new THREE.SphereGeometry(1, 12, 8))
  const cloth = material(color)
  const skin = material(skinColor)
  const dark = material(0x29302c)
  const pants = material(0x454b42)
  const leather = material(0x70543a)
  const metal = material(0x858b7e)
  const flash = material(0xffc64a)
  flash.emissive.set(0xff8010)
  const mesh = (parent, shape, mat, position, size) => {
    const part = new THREE.Mesh(shape, mat)
    part.position.set(...position)
    part.scale.set(...size)
    part.castShadow = true
    part.receiveShadow = true
    parent.add(part)
    return part
  }
  const joint = (parent, name, x, y, z) => {
    const part = new THREE.Group()
    part.name = name
    part.position.set(x, y, z)
    parent.add(part)
    return part
  }

  const hips = joint(group, 'hips', 0, 0.95, 0)
  mesh(hips, box, pants, [0, 0, 0], [0.48, 0.24, 0.28])
  mesh(hips, box, leather, [0, 0.1, 0], [0.5, 0.08, 0.3])
  mesh(hips, box, metal, [0, 0.1, 0.158], [0.1, 0.065, 0.025])
  const torso = joint(hips, 'torso', 0, 0.12, 0)
  mesh(torso, box, cloth, [0, 0.3, 0], [0.55, 0.6, 0.3])
  mesh(torso, box, leather, [0, 0.3, -0.22], [0.43, 0.48, 0.2])
  mesh(torso, box, dark, [0, 0.31, 0.16], [0.4, 0.43, 0.045])
  for (const x of [-0.12, 0.12]) {
    mesh(torso, box, leather, [x, 0.25, 0.2], [0.17, 0.16, 0.07])
    mesh(torso, box, metal, [x, 0.26, 0.24], [0.04, 0.04, 0.015])
  }
  mesh(torso, box, leather, [-0.19, 0.42, 0.17], [0.06, 0.4, 0.04]).rotation.z = -0.4
  mesh(torso, box, skin, [0, 0.65, 0], [0.15, 0.12, 0.15])
  const head = joint(torso, 'head', 0, 0.71, 0)
  mesh(head, sphere, skin, [0, 0.14, 0], [0.19, 0.23, 0.17])
  mesh(head, sphere, dark, [0, 0.26, -0.025], [0.195, 0.13, 0.175])
  mesh(head, box, leather, [0, 0.19, 0.16], [0.34, 0.055, 0.035])
  for (const x of [-0.08, 0.08]) mesh(head, box, dark, [x, 0.14, 0.158], [0.045, 0.025, 0.025])

  let muzzle
  for (const [side, x] of [['left', -1], ['right', 1]]) {
    const arm = joint(torso, `${side}Arm`, x * 0.35, 0.53, 0)
    mesh(arm, sphere, cloth, [0, 0, 0], [0.14, 0.14, 0.14])
    mesh(arm, box, cloth, [0, -0.17, 0], [0.18, 0.31, 0.2])
    const forearm = joint(arm, `${side}Forearm`, 0, -0.32, 0)
    mesh(forearm, box, cloth, [0, -0.13, 0], [0.16, 0.26, 0.17])
    mesh(forearm, box, skin, [0, -0.3, 0], [0.15, 0.12, 0.16])
    mesh(forearm, box, leather, [0, -0.2, 0], [0.17, 0.08, 0.18])
    if (side === 'right') {
      const weapon = joint(forearm, 'playerWeapon', 0, -0.32, 0.08)
      mesh(weapon, box, dark, [0, -0.12, 0], [0.13, 0.3, 0.15])
      const barrel = mesh(weapon, box, metal, [0, -0.32, 0], [0.1, 0.4, 0.1])
      barrel.name = 'weaponBarrel'
      muzzle = mesh(weapon, sphere, flash, [0, -0.52, 0], [0.12, 0.14, 0.12])
      muzzle.name = 'playerMuzzle'
      muzzle.visible = false
    }
    const leg = joint(hips, `${side}Leg`, x * 0.14, -0.08, 0)
    mesh(leg, box, pants, [0, -0.2, 0], [0.22, 0.39, 0.24])
    mesh(leg, box, leather, [x * 0.04, -0.17, 0.13], [0.13, 0.16, 0.04])
    const shin = joint(leg, `${side}Shin`, 0, -0.39, 0)
    mesh(shin, box, pants, [0, -0.19, 0], [0.19, 0.38, 0.2])
    mesh(shin, box, dark, [0, -0.38, 0.055], [0.22, 0.14, 0.34])
    mesh(shin, box, leather, [0, -0.08, 0.11], [0.18, 0.12, 0.04])
  }

  const names = ['hips', 'torso', 'head', 'leftArm', 'rightArm', 'leftForearm', 'rightForearm', 'leftLeg', 'rightLeg', 'leftShin', 'rightShin']
  // Every clip keys every joint, so cross-fades also return unused limbs to rest.
  const pose = (values = {}) => names.map(name => values[name] || [0, 0, 0])
  const clips = {}
  const makeClip = (name, times, frames, once = false, hipHeights = times.map(() => 0.95)) => {
    const tracks = names.map((jointName, index) => {
      const values = []
      for (const frame of frames) {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...frame[index]))
        values.push(q.x, q.y, q.z, q.w)
      }
      return new THREE.QuaternionKeyframeTrack(`${jointName}.quaternion`, times, values)
    })
    tracks.push(new THREE.VectorKeyframeTrack('hips.position', times, hipHeights.flatMap(y => [0, y, 0])))
    clips[name] = { clip: new THREE.AnimationClip(name, -1, tracks), once }
  }
  const rest = pose()
  makeClip('idle', [0, 1, 2], [rest, pose({ torso: [0.025, 0, 0], head: [-0.025, 0, 0] }), rest])
  for (const [name, amplitude, duration] of [['walk', 0.45, 1], ['run', 0.85, 0.65], ['sprint', 1.05, 0.48]]) {
    const stride = sign => pose({ torso: [name === 'sprint' ? 0.22 : 0.08, 0, 0], leftArm: [-sign * amplitude, 0, -0.08], rightArm: [sign * amplitude, 0, 0.08], leftForearm: [-0.3, 0, 0], rightForearm: [-0.3, 0, 0], leftLeg: [sign * amplitude, 0, 0], rightLeg: [-sign * amplitude, 0, 0], leftShin: [Math.max(0, -sign) * 0.65, 0, 0], rightShin: [Math.max(0, sign) * 0.65, 0, 0] })
    const passing = sign => pose({ torso: [name === 'sprint' ? 0.22 : 0.08, sign * 0.05, 0], leftArm: [0, 0, -0.08], rightArm: [0, 0, 0.08], leftForearm: [-0.3, 0, 0], rightForearm: [-0.3, 0, 0], leftShin: [sign > 0 ? 0.5 : 0.1, 0, 0], rightShin: [sign < 0 ? 0.5 : 0.1, 0, 0] })
    const bob = amplitude * 0.045
    makeClip(name, [0, duration / 4, duration / 2, duration * 3 / 4, duration], [stride(1), passing(1), stride(-1), passing(-1), stride(1)], false, [0.95, 0.95 + bob, 0.95, 0.95 + bob, 0.95])
  }
  const aiming = { leftArm: [-1.25, 0, -0.3], rightArm: [-1.3, 0, 0.25], leftForearm: [-0.5, 0, 0], rightForearm: [-0.45, 0, 0] }
  makeClip('aim', [0, 1], [pose(aiming), pose(aiming)])
  makeClip('crouch', [0, 1], [pose({ torso: [0.25, 0, 0], leftLeg: [-0.8, 0, 0], rightLeg: [-0.8, 0, 0], leftShin: [1.35, 0, 0], rightShin: [1.35, 0, 0] }), pose({ torso: [0.25, 0, 0], leftLeg: [-0.8, 0, 0], rightLeg: [-0.8, 0, 0], leftShin: [1.35, 0, 0], rightShin: [1.35, 0, 0] })], false, [0.7, 0.7])
  makeClip('jump', [0, 0.3, 0.7], [rest, pose({ leftArm: [-0.7, 0, -0.3], rightArm: [-0.7, 0, 0.3], leftLeg: [-0.4, 0, 0], rightLeg: [0.35, 0, 0], rightShin: [0.7, 0, 0] }), pose({ leftLeg: [-0.2, 0, 0], rightLeg: [0.2, 0, 0] })], true)
  const falling = pose({ leftArm: [-0.4, 0, -0.5], rightArm: [-0.4, 0, 0.5], leftLeg: [0.2, 0, 0], rightLeg: [-0.2, 0, 0] })
  makeClip('fall', [0, 0.25, 0.5], [falling, pose({ leftArm: [-0.3, 0, -0.5], rightArm: [-0.3, 0, 0.5], leftLeg: [0.2, 0, 0], rightLeg: [-0.2, 0, 0] }), falling])
  makeClip('land', [0, 0.15, 0.4], [rest, pose({ torso: [0.35, 0, 0], leftLeg: [-0.5, 0, 0], rightLeg: [-0.5, 0, 0], leftShin: [0.9, 0, 0], rightShin: [0.9, 0, 0] }), rest], true, [0.95, 0.82, 0.95])
  makeClip('shoot', [0, 0.08, 0.3], [pose(aiming), pose({ ...aiming, torso: [-0.15, 0, 0], rightArm: [-1.5, 0, 0.25] }), pose(aiming)], true)
  makeClip('reload', [0, 0.45, 0.9], [pose(aiming), pose({ rightArm: [-0.8, 0, 0.3], leftArm: [-0.7, 0, -0.5], leftForearm: [-1.5, 0, 0], head: [0.2, 0, 0] }), pose(aiming)], true)
  makeClip('damage', [0, 0.12, 0.4], [rest, pose({ torso: [-0.35, 0, 0.2], head: [-0.2, 0, 0], leftArm: [-0.5, 0, -0.3] }), rest], true)
  makeClip('death', [0, 0.4, 1], [rest, pose({ torso: [-0.4, 0, 0.3], leftLeg: [-0.4, 0, 0] }), pose({ hips: [0, 0, 1.45], torso: [0, 0, 0.12], leftArm: [0, 0, -0.7], rightArm: [0, 0, 0.7], leftLeg: [0.2, 0, 0], rightLeg: [-0.2, 0, 0] })], true, [0.95, 0.75, 0.25])

  const mixer = new THREE.AnimationMixer(group)
  const actions = Object.fromEntries(Object.entries(clips).map(([name, { clip, once }]) => {
    const action = mixer.clipAction(clip)
    if (once) { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true }
    return [name, action]
  }))
  let current = 'idle'
  let disposed = false
  actions.idle.play()
  return {
    group,
    update(state = 'idle', dt = 0) {
      if (disposed) throw new Error('Survivor is disposed')
      if (!Object.hasOwn(actions, state)) throw new TypeError('Invalid survivor state')
      if (!Number.isFinite(dt) || dt < 0) throw new TypeError('Invalid survivor delta')
      if (state !== current) {
        const previous = actions[current]
        const next = actions[state]
        next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play()
        if (fadeDuration > 0) next.crossFadeFrom(previous, fadeDuration, false)
        else previous.stop()
        current = state
      }
      mixer.update(dt)
      muzzle.visible = state === 'shoot' && actions.shoot.time < 0.08
    },
    dispose() {
      if (disposed) return
      disposed = true
      mixer.stopAllAction()
      mixer.uncacheRoot(group)
      geometries.forEach(value => value.dispose())
      materials.forEach(value => value.dispose())
    },
  }
}