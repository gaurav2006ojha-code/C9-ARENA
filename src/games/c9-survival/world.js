import { createSurvivor } from './character.js';
import { SOLID_FOOTPRINTS } from './collision.js';

/**
 * Standalone procedural survival renderer; no simulation, input or render loop.
 * createWorld({ THREE, container, canvas?, islandRadius?, theme? }) returns
 * { scene, camera, renderer, render, resize, dispose }. Supply a Three.js
 * namespace and a container. A supplied canvas stays owned by the caller.
 *
 * render(snapshot?, delta?) draws a frame (delta in seconds, default 1/60).
 * X/Z are horizontal world coordinates, Y is up; positions denote feet.
 * Snapshot: { player?: actor, bots?: actor[], loot?: item[], zone?:
 * { x?, z?, radius?, visible?, next?: { x?, z?, radius?, visible? } }, camera?: { yaw?, pitch?, distance?, aiming?,
 * x?, y?, z?, target?: position } }. Angles are radians; yaw 0 looks toward
 * -Z and positive pitch raises the camera. Explicit coordinates override the
 * third-person camera. The camera avoids decorative landmark geometry only;
 * gameplay collision is handled separately by the simulation.
 * Actors: { id?, x?, y?, z?, position?: { x, y, z }, rotation? (radians),
 * alive?, visible? }. Loot: actor position fields plus { id?, type?,
 * collected?, visible? }; types 'health', 'ammo', 'weapon' and others.
 * IDs should be unique within each array; absent IDs use array indices.
 * Arrays are complete per-frame lists; omitted arrays clear their visuals.
 * Missing player hides it. Zone is hidden unless a positive radius is supplied.
 * Camera follows the player by default; camera coordinates override its offset
 * and camera.target overrides the look-at point. resize(width?, height?) uses
 * container dimensions by default. dispose is idempotent; no calls after it.
 * The fixed island has no terrain height or gameplay in this renderer;
 * all visuals are primitives and no assets are loaded.
 * theme is 'forest' (default), 'desert', 'snow', 'city', or 'volcanic';
 * unknown values fall back to forest. Scenery is decorative, with no
 * functional interiors or additional gameplay collision. Existing fixed
 * collision footprints and landmark camera avoidance remain unchanged.
 * Bots additionally accept variant ('scout', 'heavy', 'sniper'), health,
 * maxHealth (default 100), and firing (boolean). Unknown variants use a
 * stable ID-based appearance. Health decreases flash briefly; health bars
 * appear only when health is supplied. Movement animation uses position changes.
 * Player accepts weapon ('pistol', 'smg', 'rifle', 'shotgun', 'sniper', or
 * null) and firing (boolean). Null hides the weapon; missing or unknown
 * weapons use a pistol. Firing is frame-local.
 * Optional vehicle: { x?, y?, z?, position?, rotation?, visible?, alive?,
 * speed?, steering?, lights? }. Position is ground level, rotation and
 * steering are radians, forward is -Z, speed is signed world units/second;
 * steering is clamped to +/-0.6. lights is true to illuminate the lenses.
 * Omitted/hidden vehicles are not followed or animated. camera.follow can be
 * 'vehicle' to follow a visible vehicle; otherwise it follows the player.
 * Vehicle camera yaw defaults to vehicle rotation, distance to 14 and target
 * height to 1.5; explicit camera settings retain their usual precedence.
 * raycastShot(range = 200) uses the last rendered camera and animated muzzle.
 * It returns null without a visible armed player, otherwise { enemyId,
 * cameraEnemyId, point, muzzle, direction, aimPoint, blocked, groundHit }.
 * cameraEnemyId is the living bot hit by the camera ray, independently of
 * the muzzle result. Coordinates are Three.js world
 * Vector3s (X/Z centered, Y up), not gameplay coordinates (X/Y offset 100).
 * direction is normalized; point is the muzzle's first hit or its range-limited
 * endpoint; aimPoint is the camera's first hit or endpoint. enemyId is null
 * unless a visible living bot was hit; blocked means a footprint was hit.
 * groundHit means the muzzle ray hit the infinite horizontal plane Y = 0;
 * only downward rays starting at or above the plane intersect it.
 * Footprints are infinite vertical prisms in fixed gameplay coordinates,
 * including collision padding; their dimensions do not scale with islandRadius.
 * showShot(result) adds a short-lived tracer and, for hits, impact marker;
 * at most 16 shots are displayed, expiring through render delta. It returns
 * false for null/invalid results or after disposal. setTargetHighlight(id)
 * highlights a bot body until changed or cleared with null; applied on render.
 */
export function createWorld({ THREE, container, canvas, islandRadius = 80, theme = 'forest' } = {}) {
  if (!THREE || !container) throw new Error('createWorld requires THREE and container');
  const radius = Number.isFinite(islandRadius) && islandRadius > 0 ? islandRadius : 80;
  const palettes = {
    forest: [0x9bd5e8, 0x6aab59, 0xdac98a, 0x448fa7],
    desert: [0xe8c99a, 0xd6ac6a, 0xe9cc91, 0x6ba3a0],
    snow: [0xc6deeb, 0xe4f0ef, 0xc2d5da, 0x6b9db6],
    city: [0xaebbc0, 0x7d8880, 0x9e9d8e, 0x638795],
    volcanic: [0x776b70, 0x494442, 0x766359, 0x443c44],
  };
  const selectedTheme = Object.hasOwn(palettes, theme) ? theme : 'forest';
  const [skyColor, groundColor, shoreColor, waterColor] = palettes[selectedTheme];
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.Fog(skyColor, radius * 2, radius * 5);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, radius * 8 + 100);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  const mobileGPU = globalThis.matchMedia?.('(pointer: coarse)')?.matches;
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, mobileGPU ? 1.5 : 2));
  if (!canvas) container.appendChild(renderer.domElement);

  const geometries = new Set();
  const materials = new Set();
  const geometry = (value) => { geometries.add(value); return value; };
  const material = (color, options = {}) => {
    const value = new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...options });
    materials.add(value);
    return value;
  };
  const box = geometry(new THREE.BoxGeometry(1, 1, 1));
  const sphere = geometry(new THREE.SphereGeometry(1, 12, 8));
  const cylinder = geometry(new THREE.CylinderGeometry(1, 1, 1, 16));
  const cone = geometry(new THREE.ConeGeometry(1, 1, 8));
  const ground = material(groundColor);
  const sand = material(shoreColor);
  const water = material(waterColor);
  const wood = material(0x755039);
  const leaves = material(0x31794d);
  const stone = material(0x939b95);
  const roof = material(0x9a5142);
  const wall = material(0xd3c2a0);
  const dark = material(0x344c50);
  const botColors = [material(0xd85e50), material(0x9b6a48), material(0x617c75)];
  const hitColor = material(0xffe6cc, { emissive: 0x9f3420 });
  const healthColor = material(0x70e383, { emissive: 0x174d20 });
  const muzzleColor = material(0xffd77a, { emissive: 0xff8a19 });
  const highlightColor = material(0xffdf62, { emissive: 0x806000 });
  const skin = material(0xe4b28b);
  const lootColors = { health: material(0xe85c68), ammo: material(0xe8c75e), weapon: material(0x858caa), other: material(0x70d7cf) };
  const zoneMat = material(0x55caff, { transparent: true, opacity: 0.27, side: THREE.DoubleSide, depthWrite: false });
  const nextZoneMat = material(0xffe083, { transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
  const mesh = (parent, shape, mat, x, y, z, sx, sy, sz) => {
    const result = new THREE.Mesh(shape, mat);
    result.position.set(x, y, z);
    result.scale.set(sx, sy, sz);
    parent.add(result);
    return result;
  };
  scene.add(new THREE.HemisphereLight(0xe0f6ff, 0x557043, 2));
  const sun = new THREE.DirectionalLight(0xfff1d0, 2);
  sun.position.set(-30, 60, 25);
  scene.add(sun);
  mesh(scene, cylinder, water, 0, -1.5, 0, radius * 4, 0.3, radius * 4);
  mesh(scene, cylinder, sand, 0, -0.75, 0, radius, 1.5, radius);
  mesh(scene, cylinder, ground, 0, -0.12, 0, radius * 0.88, 0.24, radius * 0.88);

  const regions = new THREE.Group();
  regions.name = 'regions';
  scene.add(regions);
  for (const [name, x, z, color] of [
    ['village', -0.4, -0.3, 0x9ca86b], ['forest', 0.35, -0.35, 0x568b50],
    ['ruins', 0.38, 0.35, 0x999e7b], ['camp', -0.35, 0.4, 0xaaa271],
  ]) {
    const patch = mesh(regions, cylinder, material(color), x * radius, 0.005, z * radius, radius * 0.22, 0.01, radius * 0.22);
    patch.name = name;
  }
  const roads = new THREE.Group();
  roads.name = 'roads';
  scene.add(roads);
  const roadMat = material(0xb9a77d);
  for (const [x, z] of [[-0.4, -0.3], [0.35, -0.35], [0.38, 0.35], [-0.35, 0.4]]) {
    const length = Math.hypot(x, z) * radius;
    const road = mesh(roads, box, roadMat, x * radius / 2, 0.015, z * radius / 2, radius * 0.045, 0.01, length);
    road.rotation.y = Math.atan2(x, z);
  }

  // Four recognizable landmarks, scaled with the island.
  const landmark = (x, z) => {
    const group = new THREE.Group();
    group.position.set(x * radius, 0, z * radius);
    group.scale.setScalar(radius / 80);
    scene.add(group);
    return group;
  };
  const village = landmark(-0.4, -0.3);
  for (const [x, z] of [[-5, 0], [5, 2], [0, -9]]) {
    mesh(village, box, wall, x, 2, z, 7, 4, 6);
    const top = mesh(village, cone, roof, x, 5, z, 5.5, 3, 5.5);
    top.rotation.y = Math.PI / 4;
    mesh(village, box, dark, x, 1.2, z + 3.02, 1.5, 2.4, 0.1);
  }
  const forest = landmark(0.35, -0.35);
  forest.name = 'forest';
  const trees = [[0, 0, 8], [7, 3, 7], [-6, 5, 9], [3, -8, 8], [-8, -6, 7], [10, -7, 9], [-2, 10, 7], [14, 8, 10], [-13, 1, 8], [5, 14, 9], [-12, -13, 10], [14, -14, 8], [-8, 15, 8]];
  const instances = [];
  const treePart = (shape, mat, transform) => {
    const part = new THREE.InstancedMesh(shape, mat, trees.length);
    const dummy = new THREE.Object3D();
    trees.forEach(([x, z, h], index) => {
      const [y, sx, sy, sz] = transform(h);
      dummy.position.set(x, y, z);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      part.setMatrixAt(index, dummy.matrix);
    });
    part.instanceMatrix.needsUpdate = true;
    forest.add(part);
    instances.push(part);
  };
  treePart(cylinder, wood, h => [h * 0.25, 0.65, h * 0.5, 0.65]);
  treePart(cone, leaves, h => [h * 0.72, 3.2, h * 0.75, 3.2]);
  treePart(cone, leaves, h => [h * 0.87, 2.3, h * 0.55, 2.3]);
  const ruins = landmark(0.38, 0.35);
  mesh(ruins, box, stone, 0, 0.35, 0, 20, 0.7, 15);
  for (const [x, z, h] of [[-8, -5, 6], [8, -5, 4], [-8, 5, 4], [8, 5, 6]]) {
    mesh(ruins, cylinder, stone, x, h / 2, z, 0.8, h, 0.8);
  }
  mesh(ruins, box, stone, 0, 1.5, -5, 12, 3, 1);
  const camp = landmark(-0.35, 0.4);
  for (const x of [-5, 5]) {
    const tent = mesh(camp, cone, roof, x, 2, 0, 4, 4, 4);
    tent.rotation.y = Math.PI / 4;
  }
  mesh(camp, cylinder, stone, 0, 0.2, 5, 2, 0.4, 2);
  mesh(camp, cone, lootColors.ammo, 0, 1, 5, 0.8, 1.6, 0.8);

  const scenery = new THREE.Group();
  scenery.name = `scenery-${selectedTheme}`;
  scene.add(scenery);
  const sceneryPrimary = material({ forest: 0x27683c, desert: 0x598451, snow: 0x638a83, city: 0x626e76, volcanic: 0x373230 }[selectedTheme]);
  const sceneryAccent = material({ forest: 0x624731, desert: 0xb98052, snow: 0xf3f8f6, city: 0xa6c0c6, volcanic: 0xf06a26 }[selectedTheme], selectedTheme === 'volcanic' ? { emissive: 0x7a2108 } : {});
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI * 2 / 16;
    const distance = radius * (0.7 + (i % 3) * 0.035);
    const group = new THREE.Group();
    group.position.set(Math.cos(angle) * distance, 0, Math.sin(angle) * distance);
    group.scale.setScalar(radius / 80);
    scenery.add(group);
    const height = 4 + (i % 4);
    if (selectedTheme === 'forest' || selectedTheme === 'snow') {
      mesh(group, cylinder, sceneryAccent, 0, height * 0.25, 0, 0.45, height * 0.5, 0.45);
      mesh(group, cone, sceneryPrimary, 0, height * 0.7, 0, 2.2, height * 0.8, 2.2);
      if (selectedTheme === 'snow') mesh(group, cone, sceneryAccent, 0, height * 0.95, 0, 1.2, height * 0.35, 1.2);
    } else if (selectedTheme === 'desert') {
      mesh(group, cylinder, sceneryPrimary, 0, height / 2, 0, 0.65, height, 0.65);
      mesh(group, box, sceneryPrimary, 0.9, height * 0.55, 0, 1.8, 0.45, 0.45);
      mesh(group, cylinder, sceneryPrimary, 1.6, height * 0.7, 0, 0.3, height * 0.35, 0.3);
      mesh(group, sphere, sceneryAccent, -1.5, 0.4, 0, 0.9, 0.4, 0.7);
    } else if (selectedTheme === 'city') {
      mesh(group, box, sceneryPrimary, 0, height / 2, 0, 3, height, 3);
      for (let floor = 1; floor < height; floor++) mesh(group, box, sceneryAccent, 0, floor, 1.51, 2, 0.35, 0.05);
    } else {
      mesh(group, cone, sceneryPrimary, 0, height / 2, 0, 2.5, height, 2.5);
      mesh(group, sphere, sceneryAccent, 0, 0.06, 0, 3, 0.06, 2);
    }
  }

  const cameraObstacles = [village, forest, ruins, camp];
  const cameraRay = new THREE.Raycaster();
  const cameraTarget = new THREE.Vector3();
  const desiredCamera = new THREE.Vector3();
  const cameraDirection = new THREE.Vector3();
  let cameraReady = false;
  let cameraFollowingVehicle = false;

  const jeep = new THREE.Group();
  jeep.name = 'vehicle';
  jeep.visible = false;
  scene.add(jeep);
  const paint = material(0x596c45);
  const tire = material(0x202522);
  const metal = material(0x879087, { metalness: 0.5 });
  const glass = material(0x719ca1, { transparent: true, opacity: 0.65 });
  const headlight = material(0xece7c0, { emissive: 0x000000 });
  const tailLight = material(0x9b2622, { emissive: 0x000000 });
  mesh(jeep, box, paint, 0, 0.85, 0, 2.2, 0.65, 4.2);
  mesh(jeep, box, paint, 0, 1.25, -1.35, 2.05, 0.35, 1.35);
  mesh(jeep, box, paint, 0, 1.25, 1.75, 2.05, 0.5, 0.65);
  mesh(jeep, box, glass, 0, 1.8, -0.55, 1.9, 0.85, 0.08);
  mesh(jeep, box, paint, 0, 2.3, 0.35, 2.15, 0.12, 2.15);
  for (const x of [-1, 1]) {
    for (const z of [-0.55, 1.35]) mesh(jeep, box, metal, x, 1.8, z, 0.08, 1, 0.08);
    mesh(jeep, box, paint, x, 1.25, 0.55, 0.12, 0.55, 1.8);
    mesh(jeep, box, metal, x * 1.05, 1.48, 0.55, 0.08, 0.06, 0.3);
    mesh(jeep, box, headlight, x * 0.72, 1.05, -2.11, 0.4, 0.24, 0.05);
    mesh(jeep, box, tailLight, x * 0.8, 1.05, 2.11, 0.28, 0.25, 0.05);
  }
  mesh(jeep, box, metal, 0, 0.55, -2.2, 2.4, 0.18, 0.18);
  mesh(jeep, box, metal, 0, 0.55, 2.2, 2.4, 0.18, 0.18);
  for (const x of [-0.4, -0.2, 0, 0.2, 0.4]) mesh(jeep, box, dark, x, 0.95, -2.12, 0.08, 0.4, 0.05);
  const wheels = [];
  for (const z of [-1.35, 1.35]) {
    for (const x of [-1.15, 1.15]) {
      const steering = new THREE.Group();
      steering.name = z < 0 ? 'frontSteering' : 'rearAxle';
      steering.position.set(x, 0.55, z);
      jeep.add(steering);
      const wheel = new THREE.Group();
      wheel.name = 'wheel';
      steering.add(wheel);
      const rubber = mesh(wheel, cylinder, tire, 0, 0, 0, 0.55, 0.38, 0.55);
      rubber.rotation.z = Math.PI / 2;
      const hub = mesh(wheel, cylinder, metal, x < 0 ? -0.2 : 0.2, 0, 0, 0.28, 0.04, 0.28);
      hub.rotation.z = Math.PI / 2;
      for (let i = 0; i < 8; i++) {
        const tread = mesh(wheel, box, dark, 0, Math.cos(i * Math.PI / 4) * 0.54, Math.sin(i * Math.PI / 4) * 0.54, 0.4, 0.1, 0.14);
        tread.rotation.x = i * Math.PI / 4;
      }
      wheels.push({ steering, wheel, front: z < 0 });
    }
  }

  const actor = (data, id) => {
    const group = new THREE.Group();
    group.name = 'bot';
    const body = mesh(group, box, botColors[0], 0, 1.15, 0, 1, 1.2, 0.55);
    mesh(group, sphere, skin, 0, 2.1, 0, 0.42, 0.42, 0.42);
    mesh(group, sphere, dark, 0, 2.36, -0.02, 0.44, 0.19, 0.43);
    for (const side of [-1, 1]) mesh(group, sphere, dark, side * 0.15, 2.12, 0.38, 0.045, 0.045, 0.035);
    const arms = [], legs = [];
    for (const side of [-1, 1]) {
      arms.push(mesh(group, box, botColors[0], side * 0.7, 1.15, 0, 0.3, 1, 0.35));
      legs.push(mesh(group, box, dark, side * 0.27, 0.3, 0, 0.38, 0.6, 0.45));
    }
    mesh(group, box, dark, 0, 1.25, 0.4, 0.25, 0.25, 0.7);
    const gear = mesh(group, box, dark, 0, 1.45, -0.37, 0.7, 0.8, 0.25);
    const muzzle = mesh(group, sphere, muzzleColor, 0, 1.25, 0.85, 0.18, 0.18, 0.18);
    muzzle.visible = false;
    const bar = new THREE.Group();
    bar.name = 'healthBar';
    bar.position.y = 2.8;
    mesh(bar, box, dark, 0, 0, 0, 1.2, 0.16, 0.08);
    const fill = mesh(bar, box, healthColor, 0, 0, 0.05, 1.1, 0.1, 0.04);
    group.add(bar);
    bar.visible = false;
    let hash = 0;
    for (const c of String(id)) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
    group.userData.bot = { body, arms, legs, gear, muzzle, bar, fill, fallback: hash % 3, previousHealth: null, hitTime: 0, previousPosition: null };
    scene.add(group);
    return group;
  };
  const survivor = createSurvivor(THREE);
  const player = survivor.group;
  const playerWeapon = player.getObjectByName('playerWeapon');
  const playerBarrel = player.getObjectByName('weaponBarrel');
  const playerMuzzle = player.getObjectByName('playerMuzzle');
  scene.add(player);
  player.visible = false;
  const bots = new Map();
  const loot = new Map();
  const zoneGeometry = geometry(new THREE.CylinderGeometry(1, 1, 1, 64, 1, true));
  const zone = mesh(scene, zoneGeometry, zoneMat, 0, 5, 0, 1, 10, 1);
  zone.name = 'currentZone';
  zone.visible = false;
  const nextZone = mesh(scene, zoneGeometry, nextZoneMat, 0, 5, 0, 1, 10, 1);
  nextZone.name = 'nextZone';
  nextZone.visible = false;
  let disposed = false;
  let time = 0;
  let highlightedId = null;
  const shotRay = new THREE.Raycaster();
  const effects = [];
  const effectGroup = new THREE.Group();
  effectGroup.name = 'shotEffects';
  scene.add(effectGroup);
  const hitFootprint = (origin, direction, maxDistance) => {
    let nearest = null;
    for (const footprint of SOLID_FOOTPRINTS) {
      let near = 0, far = maxDistance;
      for (const [axis, center, half] of [['x', footprint.x - 100, footprint.halfX], ['z', footprint.y - 100, footprint.halfY]]) {
        const d = direction[axis], o = origin[axis];
        if (Math.abs(d) < 1e-12) {
          if (o < center - half || o > center + half) { far = -1; break; }
        } else {
          const a = (center - half - o) / d, b = (center + half - o) / d;
          near = Math.max(near, Math.min(a, b));
          far = Math.min(far, Math.max(a, b));
        }
      }
      if (near <= far && (nearest === null || near < nearest)) nearest = near;
    }
    return nearest;
  };
  const cast = (origin, direction, distance) => {
    const wallDistance = hitFootprint(origin, direction, distance);
    const groundDistance = origin.y >= 0 && direction.y < -1e-12 ? -origin.y / direction.y : Infinity;
    shotRay.set(origin, direction);
    shotRay.near = 0;
    shotRay.far = distance;
    let closest = null;
    for (const [id, group] of bots) {
      if (!group.visible || group.userData.bot.dead) continue;
      const parts = group.children.filter(child => child.isMesh && child !== group.userData.bot.muzzle);
      const hit = shotRay.intersectObjects(parts, false)[0];
      if (hit && (!closest || hit.distance < closest.distance)) closest = { id, distance: hit.distance };
    }
    if (wallDistance !== null && wallDistance <= groundDistance && (!closest || wallDistance <= closest.distance)) {
      return { distance: wallDistance, enemyId: null, blocked: true, groundHit: false };
    }
    if (groundDistance <= distance && (!closest || groundDistance <= closest.distance)) {
      return { distance: groundDistance, enemyId: null, blocked: false, groundHit: true };
    }
    return closest ? { distance: closest.distance, enemyId: closest.id, blocked: false, groundHit: false } : { distance, enemyId: null, blocked: false, groundHit: false };
  };
  const raycastShot = (range = 200) => {
    if (disposed || !player.visible || !playerWeapon.visible || !Number.isFinite(range) || range <= 0) return null;
    scene.updateMatrixWorld(true);
    camera.updateWorldMatrix(true, false);
    const origin = camera.getWorldPosition(new THREE.Vector3());
    const cameraDirection = camera.getWorldDirection(new THREE.Vector3());
    const cameraHit = cast(origin, cameraDirection, range);
    const aimPoint = origin.clone().addScaledVector(cameraDirection, cameraHit.distance);
    const muzzle = playerMuzzle.getWorldPosition(new THREE.Vector3());
    const direction = aimPoint.clone().sub(muzzle);
    const distance = Math.min(range, direction.length() + 1e-5);
    if (direction.lengthSq() < 1e-12) direction.copy(cameraDirection);
    else direction.normalize();
    const hit = cast(muzzle, direction, distance);
    return { enemyId: hit.enemyId, cameraEnemyId: cameraHit.enemyId, point: muzzle.clone().addScaledVector(direction, hit.distance), muzzle, direction, aimPoint, blocked: hit.blocked, groundHit: hit.groundHit };
  };
  const showShot = (result) => {
    if (disposed || !result?.muzzle?.isVector3 || !result?.point?.isVector3) return false;
    if (![...result.muzzle.toArray(), ...result.point.toArray()].every(Number.isFinite)) return false;
    if (effects.length === 16) effectGroup.remove(effects.shift().group);
    const group = new THREE.Group();
    const delta = result.point.clone().sub(result.muzzle);
    const length = delta.length();
    if (length > 0) {
      const tracer = mesh(group, cylinder, muzzleColor, 0, 0, 0, 0.025, length, 0.025);
      tracer.position.copy(result.muzzle).addScaledVector(delta, 0.5);
      tracer.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    }
    if (result.blocked || result.groundHit || result.enemyId !== null && result.enemyId !== undefined) {
      const impact = mesh(group, sphere, muzzleColor, 0, 0, 0, 0.12, 0.12, 0.12);
      impact.position.copy(result.point);
    }
    effectGroup.add(group);
    effects.push({ group, remaining: 0.12 });
    return true;
  };
  const weaponLengths = new Map([['pistol', 0.4], ['smg', 0.6], ['rifle', 0.8], ['shotgun', 0.7], ['sniper', 1]]);
  const number = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
  const position = (object) => object?.position || object || {};
  const place = (group, data) => {
    const p = position(data);
    group.position.set(number(p.x), number(p.y), number(p.z));
    group.rotation.y = number(data.rotation);
    group.visible = data.visible !== false && data.alive !== false && data.collected !== true;
  };
  const sync = (map, list, make, update) => {
    const seen = new Set();
    for (const [index, data] of (Array.isArray(list) ? list : []).entries()) {
      if (!data || typeof data !== 'object') continue;
      const id = data.id ?? index;
      if (seen.has(id)) continue;
      seen.add(id);
      if (!map.has(id)) map.set(id, make(data, id));
      update(map.get(id), data);
    }
    for (const [id, group] of map) {
      if (!seen.has(id)) { scene.remove(group); map.delete(id); }
    }
  };
  const resize = (width, height) => {
    if (disposed) return;
    const w = Math.max(1, number(width, container.clientWidth || 1));
    const h = Math.max(1, number(height, container.clientHeight || 1));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  const render = (snapshot = {}, delta = 1 / 60) => {
    if (disposed) return;
    snapshot = snapshot || {};
    const dt = Math.max(0, number(delta, 1 / 60));
    time += dt;
    for (let i = effects.length - 1; i >= 0; i--) {
      effects[i].remaining -= dt;
      if (effects[i].remaining <= 0) { effectGroup.remove(effects[i].group); effects.splice(i, 1); }
    }
    player.visible = !!snapshot.player && snapshot.player.visible !== false;
    if (snapshot.player) {
      place(player, { ...snapshot.player, alive: true });
      survivor.update(snapshot.player.animation || 'idle', dt);
      playerWeapon.visible = snapshot.player.weapon !== null;
      const length = weaponLengths.get(snapshot.player.weapon) ?? 0.4;
      playerBarrel.scale.y = length;
      playerBarrel.position.y = -0.12 - length / 2;
      playerMuzzle.position.y = -0.12 - length;
      playerMuzzle.visible = playerWeapon.visible && snapshot.player.firing === true;
    }
    jeep.visible = !!snapshot.vehicle && typeof snapshot.vehicle === 'object';
    if (jeep.visible) {
      place(jeep, snapshot.vehicle);
      if (jeep.visible) {
        const steering = Math.max(-0.6, Math.min(0.6, number(snapshot.vehicle.steering)));
        for (const part of wheels) {
          part.steering.rotation.y = part.front ? steering : 0;
          part.wheel.rotation.x -= number(snapshot.vehicle.speed) * dt / 0.55;
        }
      }
    }
    headlight.emissive.setHex(jeep.visible && snapshot.vehicle.lights === true ? 0xffdd88 : 0x000000);
    tailLight.emissive.setHex(jeep.visible && snapshot.vehicle.lights === true ? 0xaa1208 : 0x000000);
    sync(bots, snapshot.bots, actor, (group, data) => {
      const state = group.userData.bot;
      place(group, data);
      const variant = ['scout', 'heavy', 'sniper'].indexOf(data.variant);
      const style = variant < 0 ? state.fallback : variant;
      const health = Number.isFinite(data.health) ? data.health : null;
      state.dead = health !== null && health <= 0;
      if (health !== null && state.previousHealth !== null && health < state.previousHealth) state.hitTime = 0.25;
      else state.hitTime = Math.max(0, state.hitTime - dt);
      state.previousHealth = health;
      const color = state.hitTime > 0 ? hitColor : bots.get(highlightedId) === group ? highlightColor : botColors[style];
      state.body.material = color;
      state.arms.forEach(arm => { arm.material = color; });
      state.body.scale.x = style === 1 ? 1.3 : style === 2 ? 0.85 : 1;
      state.gear.scale.set(style === 1 ? 1 : 0.7, style === 2 ? 1.1 : 0.8, 0.25);
      state.muzzle.visible = data.firing === true;
      state.bar.visible = health !== null;
      if (health !== null) {
        const max = Number.isFinite(data.maxHealth) && data.maxHealth > 0 ? data.maxHealth : 100;
        const fraction = Math.max(0, Math.min(1, health / max));
        state.fill.scale.x = 1.1 * fraction;
        state.fill.position.x = -0.55 * (1 - fraction);
      }
      const p = group.position;
      const moving = state.previousPosition && Math.hypot(p.x - state.previousPosition.x, p.z - state.previousPosition.z) > 0.001;
      const swing = moving ? Math.sin(time * 10) * 0.4 : 0;
      state.legs[0].rotation.x = swing;
      state.legs[1].rotation.x = -swing;
      state.arms[0].rotation.x = -swing;
      state.arms[1].rotation.x = swing;
      state.previousPosition = { x: p.x, z: p.z };
    });
    sync(loot, snapshot.loot, () => {
      const group = new THREE.Group();
      mesh(group, box, lootColors.other, 0, 0.65, 0, 0.8, 0.8, 0.8);
      scene.add(group);
      return group;
    }, (group, data) => {
      place(group, data);
      group.children[0].material = lootColors[data.type] || lootColors.other;
      group.children[0].rotation.y = time;
      group.children[0].position.y = 0.75 + Math.sin(time * 2) * 0.15;
    });
    const safe = snapshot.zone || {};
    const zoneRadius = number(safe.radius);
    zone.visible = safe.visible !== false && zoneRadius > 0;
    if (zone.visible) {
      zone.position.set(number(safe.x), 5, number(safe.z));
      zone.scale.set(zoneRadius, 10, zoneRadius);
    }
    const next = safe.next || {};
    const nextRadius = number(next.radius);
    nextZone.visible = safe.visible !== false && next.visible !== false && nextRadius > 0;
    if (nextZone.visible) {
      nextZone.position.set(number(next.x), 5, number(next.z));
      nextZone.scale.set(nextRadius, 10, nextRadius);
    }
    const view = snapshot.camera || {};
    const followingVehicle = view.follow === 'vehicle' && jeep.visible;
    if (followingVehicle !== cameraFollowingVehicle) cameraReady = false;
    cameraFollowingVehicle = followingVehicle;
    const p = position(followingVehicle ? snapshot.vehicle : snapshot.player);
    const target = view.target || p;
    cameraTarget.set(number(target.x), number(target.y) + (view.target ? 0 : 1.5), number(target.z));
    if ([view.x, view.y, view.z].some(Number.isFinite)) {
      camera.position.set(number(view.x, number(p.x) + 18), number(view.y, number(p.y) + 22), number(view.z, number(p.z) + 24));
      cameraReady = false;
    } else {
      const yaw = number(view.yaw, followingVehicle ? number(snapshot.vehicle.rotation) : 0);
      const pitch = Math.max(-0.15, Math.min(1.3, number(view.pitch, 0.35)));
      const distance = Math.max(2, Math.min(radius * 2, number(view.distance, view.aiming ? 6 : followingVehicle ? 14 : 10)));
      const shoulder = view.aiming ? 0.8 : 0;
      cameraTarget.x += Math.cos(yaw) * shoulder;
      cameraTarget.z -= Math.sin(yaw) * shoulder;
      desiredCamera.set(
        cameraTarget.x + Math.sin(yaw) * Math.cos(pitch) * distance,
        cameraTarget.y + Math.sin(pitch) * distance,
        cameraTarget.z + Math.cos(yaw) * Math.cos(pitch) * distance,
      );
      cameraDirection.subVectors(desiredCamera, cameraTarget);
      cameraRay.set(cameraTarget, cameraDirection.normalize());
      cameraRay.far = distance;
      scene.updateMatrixWorld(true);
      const hit = cameraRay.intersectObjects(cameraObstacles, true)[0];
      if (hit) desiredCamera.copy(cameraTarget).addScaledVector(cameraDirection, Math.max(0.2, hit.distance - 0.3));
      desiredCamera.y = Math.max(0.35, desiredCamera.y);
      if (!cameraReady || hit) camera.position.copy(desiredCamera);
      else camera.position.lerp(desiredCamera, 1 - Math.exp(-8 * dt));
      cameraReady = true;
    }
    camera.lookAt(cameraTarget);
    for (const group of bots.values()) {
      const bar = group.userData.bot.bar;
      bar.quaternion.copy(group.quaternion).invert().multiply(camera.quaternion);
    }
    renderer.render(scene, camera);
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    survivor.dispose();
    for (const value of instances) value.dispose();
    for (const value of geometries) value.dispose();
    for (const value of materials) value.dispose();
    renderer.dispose();
    if (!canvas && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    bots.clear();
    loot.clear();
  };
  resize();
  return { scene, camera, renderer, render, resize, dispose, raycastShot, showShot, setTargetHighlight: id => { highlightedId = id ?? null; }, resetCamera: () => { cameraReady = false; } };
}