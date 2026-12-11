/**
 * Independent, snapshot-driven Neon Rush renderer.
 *
 * createWorld({ THREE, container, canvas?, character?, laneWidth?, roadWidth? })
 * returns { render, resize, dispose, scene, camera, renderer }. THREE is a
 * Three.js module namespace supplied by the caller. render(snapshot, delta)
 * draws one frame; delta is seconds (default 1/60). No loop is started.
 * Coordinates are world units: X is across the road, Y is up, and increasing
 * Z is forward. Snapshot: { player: { x?, y?, z?, lane?, character?,
 * jumping?, sliding?, running? }, obstacles?: [{ id?, x?, y?, z?, lane?,
 * type?, width?, height?, depth? }], coins?: [{ id?, x?, y?, z?, lane?,
 * collected? }], level?: 1..7 }. A missing x uses lane * laneWidth; lanes are centred at 0.
 * Levels select city, gardens, harbor, desert, crystal caves, industrial, or
 * orbital scenery. Missing or invalid levels retain the original city and
 * distance-based atmosphere.
 * Obstacles support type 'barrier' (default), 'train', and 'overhead'.
 * resize(width?, height?) defaults to the container's current dimensions.
 * dispose() releases all owned GPU resources and removes an owned canvas.
 */
export function createWorld({ THREE, container, canvas, character = 'boy', laneWidth = 3, roadWidth = 10 } = {}) {
  if (!THREE || !container) throw new Error('createWorld requires THREE and container');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080c22);
  scene.fog = new THREE.Fog(0x080c22, 38, 135);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 180);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  const ownsCanvas = !canvas;
  if (ownsCanvas) container.appendChild(renderer.domElement);

  const geometries = new Set();
  const materials = new Set();
  const geometry = (value) => { geometries.add(value); return value; };
  const material = (color, emissive = 0x000000, intensity = 0) => {
    const value = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.65 });
    materials.add(value);
    return value;
  };
  const box = geometry(new THREE.BoxGeometry(1, 1, 1));
  const sphere = geometry(new THREE.SphereGeometry(1, 16, 12));
  const cone = geometry(new THREE.ConeGeometry(1, 1, 6));
  const cylinder = geometry(new THREE.CylinderGeometry(1, 1, 1, 12));
  const coinGeometry = geometry(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 20));
  const roadMat = material(0x181b36);
  const pavementMat = material(0x272d4b);
  const cyan = material(0x52eaff, 0x16b8ed, 1.5);
  const pink = material(0xff54b6, 0xf21e93, 1.3);
  const yellow = material(0xffda49, 0xff9d00, 0.9);
  const skin = material(0xe4a477);
  const hair = material(0x2a1832);
  const shirt = material(0x4bdbe8);
  const pants = material(0x343b8b);
  const shoes = material(0xf2f5ff);
  const buildingMats = [material(0x202744), material(0x29233e), material(0x192f48)];
  const darkMetal = material(0x10182c);
  const glass = material(0x22405a, 0x102c48, 0.35);
  const windowMat = material(0xffdca1, 0xff9d55, 0.8);
  const foliage = material(0x136b59, 0x073c2e, 0.25);
  const sand = material(0xa15a36);
  const crystal = material(0x805de0, 0x4822b8, 0.65);
  const steel = material(0x556173);
  const atmospheres = [
    { sky: 0x080c22, haze: 0x080c22, ground: 0x34142f, light: 0xa6dcff, road: 0x181b36, cyan: 0x16b8ed, pink: 0xf21e93 },
    { sky: 0x1b1031, haze: 0x291238, ground: 0x45133f, light: 0xff9cdb, road: 0x291a3a, cyan: 0x6d7cff, pink: 0xff338c },
    { sky: 0x071d30, haze: 0x103349, ground: 0x102e42, light: 0x8cfff3, road: 0x142d3b, cyan: 0x00eac5, pink: 0x5d80ff },
    { sky: 0x311a28, haze: 0x50302e, ground: 0x4c202d, light: 0xffc48a, road: 0x362634, cyan: 0xffa43b, pink: 0xff4268 },
    { sky: 0x100b29, haze: 0x211549, ground: 0x261348, light: 0xc3b2ff, road: 0x201a38, cyan: 0x8f6bff, pink: 0xff55d5 },
    { sky: 0x171b23, haze: 0x343b42, ground: 0x3c2923, light: 0xffd6a0, road: 0x292c30, cyan: 0xff9e35, pink: 0xe94e35 },
    { sky: 0x030a20, haze: 0x10254a, ground: 0x101d38, light: 0xb5dcff, road: 0x182439, cyan: 0x37dfff, pink: 0x9b6cff },
  ];
  const blendColor = new THREE.Color();
  const applyColor = (target, from, to, amount) => {
    target.setHex(from).lerp(blendColor.setHex(to), amount);
  };

  const mesh = (parent, shape, mat, x, y, z, sx, sy, sz) => {
    const result = new THREE.Mesh(shape, mat);
    result.position.set(x, y, z);
    result.scale.set(sx, sy, sz);
    parent.add(result);
    return result;
  };
  const ambient = new THREE.HemisphereLight(0xa6dcff, 0x34142f, 1.4);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-5, 12, -8);
  scene.add(sun);

  const sectionLength = 24;
  const sections = [];
  const scenery = [];
  for (let i = 0; i < 7; i++) {
    const group = new THREE.Group();
    const city = new THREE.Group();
    scene.add(group);
    group.add(city);
    mesh(group, box, roadMat, 0, -0.15, 0, roadWidth, 0.3, sectionLength);
    for (let z = -10; z < 12; z += 4) {
      mesh(group, box, darkMetal, 0, 0.006, z, roadWidth - 0.4, 0.015, 0.07);
    }
    for (const side of [-1, 1]) {
      mesh(group, box, pavementMat, side * (roadWidth / 2 + 1), 0, 0, 2, 0.3, sectionLength);
      mesh(group, box, side < 0 ? cyan : pink, side * roadWidth / 2, 0.05, 0, 0.08, 0.08, sectionLength);
      mesh(group, box, darkMetal, side * (roadWidth / 2 + 1.95), 0.19, 0, 0.1, 0.12, sectionLength);
      for (let z = -8; z <= 8; z += 8) {
        const lampX = side * (roadWidth / 2 + 1.5);
        mesh(city, box, darkMetal, lampX, 2.2, z, 0.14, 4.4, 0.14);
        mesh(city, box, darkMetal, lampX - side * 0.4, 4.35, z, 0.9, 0.14, 0.14);
        mesh(city, box, side < 0 ? cyan : pink, lampX - side * 0.78, 4.23, z, 0.3, 0.1, 0.42);
      }
      for (let j = 0; j < 3; j++) {
        const height = 5 + ((i * 13 + j * 7 + (side + 1) * 3) % 8);
        const z = -8 + j * 8;
        const x = side * (roadWidth / 2 + 3.8);
        mesh(city, box, buildingMats[(i + j + (side + 1)) % 3], x, height / 2, z, 3.5, height, 5.5);
        mesh(city, box, darkMetal, x, height + 0.15, z, 3.7, 0.3, 5.7);
        mesh(city, box, glass, x, height + 0.8, z, 2.4, 1.3, 3.4);
        mesh(city, box, side < 0 ? cyan : pink, x - side * 1.78, height - 0.4, z, 0.08, 0.12, 5.2);
        for (let floor = 1; floor < height - 0.5; floor += 1.5) {
          for (let bay = -1; bay <= 1; bay++) {
            if ((i * 5 + j * 3 + floor * 2 + bay + side) % 4 === 0) continue;
            mesh(city, box, (i + j + bay) % 3 === 0 ? windowMat : glass, x - side * 1.77, floor, z + bay * 1.5, 0.06, 0.7, 1.05);
          }
        }
        if ((i + j) % 2 === 0) {
          mesh(city, box, darkMetal, x - side * 1.85, height * 0.55, z, 0.2, 2.2, 2.1);
          mesh(city, box, side < 0 ? pink : cyan, x - side * 1.97, height * 0.55, z, 0.06, 1.7, 1.65);
          mesh(city, box, darkMetal, x - side * 2.01, height * 0.55, z, 0.06, 0.12, 1.25);
        }
      }
    }
    for (const x of [-laneWidth / 2, laneWidth / 2]) {
      for (let z = -9; z < 12; z += 6) mesh(group, box, cyan, x, 0.02, z, 0.06, 0.03, 2.5);
    }
    sections.push(group);
    scenery.push([city]);
  }

  function makeScenery(level, index) {
    const group = new THREE.Group();
    for (const side of [-1, 1]) {
      const x = side * (roadWidth / 2 + 4);
      for (let j = 0; j < 3; j++) {
        const z = -8 + j * 8;
        const variation = (index * 7 + j * 3 + (side + 1)) % 4;
        const accent = side < 0 ? cyan : pink;
        if (level === 2) {
          const height = 3.5 + variation * 0.5;
          mesh(group, cylinder, sand, x, height / 2, z, 0.3, height, 0.3);
          mesh(group, sphere, foliage, x, height + 0.7, z, 1.8, 1.4, 1.8);
          mesh(group, sphere, accent, x - side * 1.1, height + 0.5, z, 0.2, 0.2, 0.2);
        } else if (level === 3) {
          mesh(group, box, glass, x, -0.3, z, 5, 0.2, 8);
          mesh(group, box, steel, x, 0.45, z, 4, 0.8, 5);
          mesh(group, box, buildingMats[variation % 3], x, 1.8, z, 2.8, 2, 3.5);
          mesh(group, box, accent, x - side * 1.45, 2, z, 0.08, 0.3, 3);
          mesh(group, box, darkMetal, x + side, 3.5, z, 0.15, 2, 0.15);
        } else if (level === 4) {
          const height = 3 + variation;
          mesh(group, cone, sand, x, height / 2, z, 2.6, height, 2.6);
          mesh(group, box, sand, x - side * 1.5, 1.3, z + 2, 0.6, 2.6, 0.6);
          mesh(group, box, accent, x - side * 1.82, 2, z + 2, 0.08, 0.4, 0.5);
        } else if (level === 5) {
          const height = 3 + variation;
          mesh(group, cone, crystal, x, height / 2, z, 1.3, height, 1.3);
          mesh(group, cone, accent, x - side * 1.5, 1.1, z + 1.5, 0.55, 2.2, 0.55);
          mesh(group, box, buildingMats[0], x, 0.15, z, 4, 0.3, 6);
        } else if (level === 6) {
          const height = 4 + variation;
          mesh(group, cylinder, steel, x, height / 2, z, 1.5, height, 1.5);
          mesh(group, cylinder, darkMetal, x, height + 0.1, z, 1.6, 0.2, 1.6);
          mesh(group, box, accent, x - side * 1.53, height * 0.6, z, 0.08, 0.25, 2);
          mesh(group, box, darkMetal, x + side * 2, height / 2, z, 0.3, height, 0.3);
        } else {
          mesh(group, cylinder, steel, x, 1.5, z, 1.7, 3, 1.7);
          mesh(group, sphere, glass, x, 3, z, 1.7, 1.2, 1.7);
          mesh(group, box, accent, x - side * 1.75, 1.7, z, 0.08, 0.2, 2.4);
          mesh(group, box, darkMetal, x + side * 2, 3, z, 0.15, 5, 0.15);
          mesh(group, box, cyan, x + side * 2, 5.6, z, 1.4, 0.12, 2.5);
        }
      }
    }
    return group;
  }

  const avatar = new THREE.Group();
  scene.add(avatar);
  const body = new THREE.Group();
  avatar.add(body);
  mesh(body, box, shirt, 0, 1.35, 0, 0.75, 0.85, 0.42);
  mesh(body, sphere, skin, 0, 2.08, 0, 0.38, 0.43, 0.36);
  mesh(body, sphere, hair, 0, 2.34, -0.04, 0.39, 0.24, 0.36);
  const ponytail = mesh(body, sphere, hair, 0, 1.94, -0.34, 0.18, 0.42, 0.18);
  const limb = (x, y, mat, length, width) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    body.add(pivot);
    mesh(pivot, box, mat, 0, -length / 2, 0, width, length, width);
    return pivot;
  };
  const leftArm = limb(-0.49, 1.65, skin, 0.75, 0.22);
  const rightArm = limb(0.49, 1.65, skin, 0.75, 0.22);
  const leftLeg = limb(-0.22, 0.95, pants, 0.7, 0.27);
  const rightLeg = limb(0.22, 0.95, pants, 0.7, 0.27);
  mesh(leftLeg, box, shoes, 0, -0.69, 0.1, 0.3, 0.16, 0.48);
  mesh(rightLeg, box, shoes, 0, -0.69, 0.1, 0.3, 0.16, 0.48);

  const obstacleGroup = new THREE.Group();
  const coinGroup = new THREE.Group();
  scene.add(obstacleGroup, coinGroup);
  const obstacleMeshes = [];
  const coinMeshes = [];
  let time = 0;
  let disposed = false;
  let cameraReady = false;
  let activeLevel = 1;
  const number = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
  const positionX = (item) => number(item.x, number(item.lane) * laneWidth);

  function resize(width = container.clientWidth, height = container.clientHeight) {
    if (disposed) return;
    width = Math.max(1, number(width, 1));
    height = Math.max(1, number(height, 1));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function render(snapshot = {}, delta = 1 / 60) {
    if (disposed) return;
    const player = snapshot.player || {};
    const px = positionX(player);
    const py = number(player.y);
    const pz = number(player.z);
    time += Math.max(0, Math.min(number(delta, 1 / 60), 0.1));
    avatar.position.set(px, py, pz);
    ponytail.visible = (player.character || character) === 'girl';
    const stride = player.running === false ? 0 : Math.sin(time * 10) * 0.7;
    leftLeg.rotation.x = player.jumping ? -0.4 : stride;
    rightLeg.rotation.x = player.jumping ? 0.4 : -stride;
    leftArm.rotation.x = player.jumping ? -1 : -stride;
    rightArm.rotation.x = player.jumping ? -1 : stride;
    body.scale.y = player.sliding ? 0.55 : 1;
    body.rotation.x = player.sliding ? -0.35 : 0;
    body.position.y = player.sliding || player.jumping || player.running === false ? 0 : Math.abs(Math.sin(time * 10)) * 0.06;

    const level = Number.isInteger(snapshot.level) && snapshot.level >= 1 && snapshot.level <= 7 ? snapshot.level : 1;
    if (level !== activeLevel) {
      sections.forEach((section, index) => {
        scenery[index][activeLevel - 1].visible = false;
        if (!scenery[index][level - 1]) {
          scenery[index][level - 1] = makeScenery(level, index);
          section.add(scenery[index][level - 1]);
        }
        scenery[index][level - 1].visible = true;
      });
      activeLevel = level;
    }
    const sectionIndex = Math.floor(pz / sectionLength);
    sections.forEach((section, index) => {
      const offset = ((index - (sectionIndex - 1)) % sections.length + sections.length) % sections.length;
      section.position.z = (sectionIndex - 1 + offset) * sectionLength;
    });
    const stage = Number.isInteger(snapshot.level) && snapshot.level >= 1 && snapshot.level <= 7
      ? level - 1 : Math.max(0, Math.min(pz / 500, 4));
    const from = atmospheres[Math.floor(stage)];
    const to = atmospheres[Math.min(Math.floor(stage) + 1, atmospheres.length - 1)];
    const mix = stage - Math.floor(stage);
    applyColor(scene.background, from.sky, to.sky, mix);
    applyColor(scene.fog.color, from.haze, to.haze, mix);
    applyColor(ambient.color, from.light, to.light, mix);
    applyColor(ambient.groundColor, from.ground, to.ground, mix);
    applyColor(roadMat.color, from.road, to.road, mix);
    applyColor(cyan.emissive, from.cyan, to.cyan, mix);
    applyColor(pink.emissive, from.pink, to.pink, mix);
    cyan.emissiveIntensity = 1.35 + Math.sin(time * 2) * 0.15;
    pink.emissiveIntensity = 1.2 + Math.sin(time * 2 + 1.5) * 0.15;
    const obstacles = Array.isArray(snapshot.obstacles) ? snapshot.obstacles : [];
    obstacles.forEach((item, index) => {
      if (!obstacleMeshes[index]) {
        const group = new THREE.Group();
        const main = mesh(group, box, pink, 0, 0, 0, 1, 1, 1);
        const stripe = mesh(group, box, yellow, 0, 0, 0, 1, 1, 1);
        const creature = new THREE.Group();
        mesh(creature, sphere, darkMetal, 0, 0, 0, 0.8, 0.85, 0.55);
        mesh(creature, sphere, pink, -0.3, 0.15, -0.5, 0.13, 0.12, 0.08);
        mesh(creature, sphere, pink, 0.3, 0.15, -0.5, 0.13, 0.12, 0.08);
        mesh(creature, box, darkMetal, -0.85, -0.2, 0, 0.4, 0.9, 0.4);
        mesh(creature, box, darkMetal, 0.85, -0.2, 0, 0.4, 0.9, 0.4);
        group.add(creature);
        obstacleGroup.add(group);
        obstacleMeshes[index] = { group, main, stripe, creature };
      }
      const { group, main, stripe, creature } = obstacleMeshes[index];
      const enemy = item.type === 'drone' || item.type === 'brute';
      main.visible = !enemy;
      stripe.visible = !enemy;
      creature.visible = enemy;
      creature.scale.setScalar(item.type === 'brute' ? 1.25 : 0.8);
      creature.rotation.z = Math.sin(time * 4 + index) * 0.1;
      const width = Math.max(0.01, number(item.width, item.type === 'train' ? 2.5 : 2));
      const height = Math.max(0.01, number(item.height, item.type === 'train' ? 3.8 : 1.2));
      const depth = Math.max(0.01, number(item.depth, item.type === 'train' ? 7 : 0.6));
      const bottom = number(item.y, item.type === 'overhead' ? 2 : 0);
      group.visible = true;
      group.position.set(positionX(item), bottom + height / 2, number(item.z));
      main.scale.set(width, height, depth);
      main.material = item.type === 'train' ? pavementMat : item.type === 'weapon' ? cyan : pink;
      stripe.position.set(0, 0, -depth / 2 - 0.01);
      stripe.scale.set(width * 0.8, Math.min(height * 0.18, 0.25), 0.04);
    });
    for (let i = obstacles.length; i < obstacleMeshes.length; i++) obstacleMeshes[i].group.visible = false;
    const coins = Array.isArray(snapshot.coins) ? snapshot.coins : [];
    coins.forEach((item, index) => {
      if (!coinMeshes[index]) {
        const coin = mesh(coinGroup, coinGeometry, yellow, 0, 0, 0, 1, 1, 1);
        coinMeshes.push(coin);
      }
      const coin = coinMeshes[index];
      coin.visible = !item.collected;
      coin.position.set(positionX(item), number(item.y, 1.1) + Math.sin(time * 4 + index) * 0.12, number(item.z));
      coin.rotation.set(Math.PI / 2, 0, time * 3);
    });
    for (let i = coins.length; i < coinMeshes.length; i++) coinMeshes[i].visible = false;

    const targetX = px * 0.45;
    const targetY = py + 4.5;
    const targetZ = pz - 9;
    const smoothing = cameraReady ? 1 - Math.exp(-6 * Math.max(0, Math.min(number(delta, 1 / 60), 0.1))) : 1;
    camera.position.x += (targetX - camera.position.x) * smoothing;
    camera.position.y += (targetY - camera.position.y) * smoothing;
    camera.position.z += (targetZ - camera.position.z) * smoothing;
    camera.lookAt(px * 0.5, py + 1.1, pz + 10);
    cameraReady = true;
    renderer.render(scene, camera);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    geometries.forEach((value) => value.dispose());
    materials.forEach((value) => value.dispose());
    renderer.dispose();
    if (ownsCanvas && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  }

  resize();
  return { render, resize, dispose, scene, camera, renderer };
}

export default createWorld;