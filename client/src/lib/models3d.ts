import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { VehicleClass3D } from '@/lib/appearance3d';

export type HumanoidRole = 'player' | 'remote' | 'civilian' | 'thug' | 'police';

export type AvatarRig = {
  group: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  crownMesh?: THREE.Group;
  mixer?: THREE.AnimationMixer;
  actions?: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
    current?: THREE.AnimationAction;
  };
  walkPhase: number;
  idlePhase: number;
};

export type VehicleRig = {
  group: THREE.Group;
  chassis: THREE.Group;
  frontWheels: THREE.Object3D[];
  rearWheels: THREE.Object3D[];
  brakeMat: THREE.MeshStandardMaterial;
  headlightGlow: THREE.PointLight;
  rotors: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z' }>;
  vehicleClass: VehicleClass3D;
};

export type CityPbrTextures = {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  buildingMap: THREE.CanvasTexture;
  buildingBump: THREE.CanvasTexture;
  dispose: () => void;
};

const ASSETS_CDN_BASE = (process.env.NEXT_PUBLIC_ASSETS_CDN_URL || '')
  .trim()
  .replace(/\/+$/, '');

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/draco/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);
const glbCache = new Map<string, Promise<THREE.Group | null>>();

function loadGlbTemplate(relativePath: string): Promise<THREE.Group | null> {
  if (!ASSETS_CDN_BASE) return Promise.resolve(null);
  const url = `${ASSETS_CDN_BASE}/${relativePath.replace(/^\/+/, '')}`;
  const cached = glbCache.get(url);
  if (cached) return cached;

  const promise = new Promise<THREE.Group | null>((resolve) => {
    gltfLoader.load(
      url,
      (gltf) => {
        const root = gltf.scene;
        root.userData.animations = gltf.animations;
        root.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        resolve(root);
      },
      undefined,
      () => resolve(null),
    );
  });
  glbCache.set(url, promise);
  return promise;
}

/**
 * Attempts to stream a real rigged MetaHuman/GLB character from CloudFront CDN
 * when NEXT_PUBLIC_ASSETS_CDN_URL is configured, seamlessly replacing procedural meshes.
 */
export function attachCdnHumanGlbIfConfigured(
  rig: AvatarRig,
  role: HumanoidRole,
): void {
  if (!ASSETS_CDN_BASE) return;
  const fileMap: Record<HumanoidRole, string> = {
    player: 'models/characters/player.glb',
    remote: 'models/characters/remote.glb',
    civilian: 'models/characters/civilian.glb',
    thug: 'models/characters/thug.glb',
    police: 'models/characters/police.glb',
  };
  void loadGlbTemplate(fileMap[role]).then((tpl) => {
    if (!tpl || !rig.group.parent) return;
    const cloned = cloneSkeleton(tpl) as THREE.Group;
    cloned.rotation.y = Math.PI;
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const height = Math.max(0.1, box.max.y - box.min.y);
    const scale = 1.82 / height;
    cloned.scale.setScalar(scale);
    cloned.position.y = -box.min.y * scale;

    for (const child of [...rig.group.children]) {
      if (
        child !== rig.crownMesh &&
        !(child instanceof THREE.Sprite) &&
        !child.userData.keepOnGlb
      ) {
        child.visible = false;
      }
    }
    rig.group.add(cloned);
    const anims = tpl.userData.animations as THREE.AnimationClip[] | undefined;
    if (anims && anims.length > 0) {
      const mixer = new THREE.AnimationMixer(cloned);
      const findClip = (needle: string) =>
        anims.find((c) => c.name.toLowerCase().includes(needle));
      const idleClip = findClip('idle') ?? anims[0];
      const walkClip = findClip('walk') ?? findClip('run') ?? idleClip;
      const runClip = findClip('run') ?? walkClip;

      const idle = mixer.clipAction(idleClip);
      const walk = mixer.clipAction(walkClip);
      const run = mixer.clipAction(runClip);
      idle.play();
      rig.mixer = mixer;
      rig.actions = { idle, walk, run, current: idle };
    }
  });
}

/**
 * Attempts to stream a realistic vehicle GLB from CloudFront CDN when configured.
 */
export function attachCdnVehicleGlbIfConfigured(
  rig: VehicleRig,
  vehicleClass: VehicleClass3D,
  bodyColor?: number,
): void {
  if (!ASSETS_CDN_BASE) return;
  const slug = vehicleClass.toLowerCase();
  void loadGlbTemplate(`models/vehicles/${slug}.glb`).then((tpl) => {
    if (!tpl || !rig.group.parent) return;
    const cloned = tpl.clone(true);
    cloned.rotation.y = Math.PI;
    cloned.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(cloned);
    const len = Math.max(0.5, box.max.z - box.min.z);
    const targetLen =
      vehicleClass === 'MOTO' ? 2.1 : vehicleClass === 'TRUCK' ? 5.4 : 4.4;
    const scale = targetLen / len;
    cloned.scale.setScalar(scale);
    cloned.position.y = -box.min.y * scale;

    if (typeof bodyColor === 'number') {
      cloned.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        const nextMats = mats.map((mat) => {
          const name = (mat.name || '').toLowerCase();
          if (/body|paint|car_main|chassis_paint/.test(name)) {
            const tinted = mat.clone() as THREE.MeshStandardMaterial;
            if (tinted.color) tinted.color.setHex(bodyColor);
            return tinted;
          }
          return mat;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      });
    }

    for (const child of [...rig.chassis.children]) {
      if (!(child instanceof THREE.PointLight)) {
        child.visible = false;
      }
    }
    for (const fw of rig.frontWheels) fw.visible = false;
    for (const rw of rig.rearWheels) rw.visible = false;
    rig.chassis.add(cloned);
  });
}

const SKIN_TONES = [0xe8bea2, 0xd9a27c, 0xc48a64, 0x8d583b, 0xf0cbb0];
const HAIR_TONES = [0x141416, 0x2c1d12, 0x4b3221, 0x1e293b, 0x5c4228];

let sharedTorsoGeo: THREE.LatheGeometry | null = null;
function getSharedTorsoGeo(): THREE.LatheGeometry {
  if (sharedTorsoGeo) return sharedTorsoGeo;
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.175, 0.02),
    new THREE.Vector2(0.19, 0.14),
    new THREE.Vector2(0.17, 0.34),
    new THREE.Vector2(0.225, 0.56),
    new THREE.Vector2(0.24, 0.67),
    new THREE.Vector2(0.12, 0.74),
    new THREE.Vector2(0.0, 0.74),
  ];
  sharedTorsoGeo = new THREE.LatheGeometry(profile, 18);
  sharedTorsoGeo.scale(1.16, 1, 0.74);
  sharedTorsoGeo.computeVertexNormals();
  return sharedTorsoGeo;
}

function buildWeaponProp(accentMat: THREE.Material): THREE.Group {
  const gun = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    metalness: 0.88,
    roughness: 0.24,
  });
  const slide = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.024, 0.26, 8),
    metalMat,
  );
  slide.rotation.x = Math.PI / 2;
  slide.position.set(0, 0.015, 0.1);
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.02, 0.13, 8),
    accentMat,
  );
  grip.rotation.x = 0.25;
  grip.position.set(0, -0.045, 0.02);
  gun.add(slide, grip);
  return gun;
}

export function createRealisticHumanRig(
  bodyColor: number,
  accentColor: number,
  options?: {
    hasCrown?: boolean;
    role?: HumanoidRole;
    variantSeed?: number;
  },
): AvatarRig {
  const role = options?.role ?? 'player';
  const seed = options?.variantSeed ?? Math.abs(bodyColor + accentColor) % 10;
  const group = new THREE.Group();

  const skinColor = SKIN_TONES[seed % SKIN_TONES.length];
  const hairColor = HAIR_TONES[(seed + 2) % HAIR_TONES.length];

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: skinColor,
    roughness: 0.54,
    metalness: 0.02,
    sheen: 0.35,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xffd7c2),
  });
  const jacketMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    roughness: role === 'thug' ? 0.38 : 0.62,
    metalness: 0.12,
    sheen: 0.45,
    sheenRoughness: 0.6,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: role === 'police' ? 0x1e3a8a : 0x09090b,
    roughness: 0.72,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: role === 'civilian' ? 0x1e293b : 0x121318,
    roughness: 0.78,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x0f0f12,
    roughness: 0.48,
    metalness: 0.2,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.75,
    metalness: 0.08,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: role === 'civilian' ? 0.18 : 0.45,
    roughness: 0.3,
    metalness: 0.4,
  });

  // Subtle tactical locator ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.5, 28),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: role === 'civilian' ? 0.22 : 0.55,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  ring.userData.keepOnGlb = true;
  group.add(ring);

  // Pelvis / Hips
  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.16, 0.16, 14),
    pantsMat,
  );
  pelvis.scale.set(1.12, 1, 0.76);
  pelvis.position.set(0, 0.86, 0);
  group.add(pelvis);

  // Articulated Legs (Hip -> Thigh -> Knee -> Calf -> Sculpted Shoe)
  const makeLeg = (side: -1 | 1) => {
    const hipGroup = new THREE.Group();
    hipGroup.position.set(side * 0.105, 0.84, 0);

    const hipJoint = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 10, 10),
      pantsMat,
    );
    const thigh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.068, 0.38, 12),
      pantsMat,
    );
    thigh.position.y = -0.19;
    hipGroup.add(hipJoint, thigh);

    const shinGroup = new THREE.Group();
    shinGroup.position.set(0, -0.39, 0);
    const knee = new THREE.Mesh(
      new THREE.SphereGeometry(0.066, 10, 10),
      pantsMat,
    );
    const calf = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.048, 0.37, 12),
      pantsMat,
    );
    calf.position.y = -0.19;

    const shoeUpper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.052, 0.11, 6, 10),
      shoeMat,
    );
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.scale.set(1, 1, 0.72);
    shoeUpper.position.set(0, -0.405, 0.045);

    const sole = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.055, 0.115, 4, 10),
      role === 'civilian' ? shoeMat : accentMat,
    );
    sole.rotation.x = Math.PI / 2;
    sole.scale.set(1.04, 1.04, 0.28);
    sole.position.set(0, -0.43, 0.045);

    shinGroup.add(knee, calf, shoeUpper, sole);
    hipGroup.add(shinGroup);
    group.add(hipGroup);
    return { hipGroup, shinGroup };
  };

  const leftL = makeLeg(-1);
  const rightL = makeLeg(1);

  // Sculpted Torso Group
  const torso = new THREE.Group();
  torso.position.set(0, 0.91, 0);
  group.add(torso);

  const torsoMesh = new THREE.Mesh(getSharedTorsoGeo(), jacketMat);
  torso.add(torsoMesh);

  // Shirt V-insert & Jacket Collar + Tactical Belt
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.115, 0.028, 8, 16),
    jacketMat,
  );
  collar.rotation.x = Math.PI / 2 - 0.15;
  collar.position.set(0, 0.72, 0.01);
  torso.add(collar);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195, 0.195, 0.055, 16),
    shoeMat,
  );
  belt.scale.set(1.14, 1, 0.77);
  belt.position.set(0, 0.02, 0);
  torso.add(belt);

  const chestAccent = new THREE.Mesh(
    new THREE.CylinderGeometry(0.226, 0.215, 0.06, 16),
    accentMat,
  );
  chestAccent.scale.set(1.16, 1, 0.75);
  chestAccent.position.set(0, 0.56, 0);
  torso.add(chestAccent);

  const chestV = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.025, 0.32, 8),
    shirtMat,
  );
  chestV.scale.set(1.3, 1, 0.45);
  chestV.position.set(0, 0.55, 0.145);
  torso.add(chestV);

  // Neck & Sculpted Realistic Head
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.072, 0.14, 12),
    skinMat,
  );
  neck.position.set(0, 0.77, 0.01);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.89, 0.015);
  torso.add(head);

  const cranium = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 18, 16),
    skinMat,
  );
  cranium.scale.set(0.88, 1.04, 0.96);
  cranium.position.set(0, 0.055, 0);
  head.add(cranium);

  const jaw = new THREE.Mesh(
    new THREE.SphereGeometry(0.098, 14, 12),
    skinMat,
  );
  jaw.scale.set(0.84, 0.95, 0.88);
  jaw.position.set(0, -0.025, 0.025);
  head.add(jaw);

  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.02, 0.052, 8),
    skinMat,
  );
  nose.rotation.x = Math.PI / 2 - 0.35;
  nose.position.set(0, 0.02, 0.13);
  head.add(nose);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 8, 8),
      skinMat,
    );
    ear.scale.set(0.45, 1.1, 0.75);
    ear.position.set(sx * 0.116, 0.03, -0.01);
    head.add(ear);
  }

  // Hair / Hat / Tactical Shades
  if (role === 'police') {
    const capCrown = new THREE.Mesh(
      new THREE.CylinderGeometry(0.132, 0.118, 0.085, 16),
      shirtMat,
    );
    capCrown.position.set(0, 0.145, -0.005);
    const visor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.135, 0.135, 0.014, 16, 1, false, -0.8, 1.6),
      shoeMat,
    );
    visor.position.set(0, 0.105, 0.06);
    head.add(capCrown, visor);
  } else {
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.138, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat,
    );
    hairCap.scale.set(0.9, 1.05, 1.0);
    hairCap.rotation.x = -0.18;
    hairCap.position.set(0, 0.065, -0.01);
    head.add(hairCap);
  }

  if (role === 'player' || role === 'remote' || role === 'thug') {
    const glassesMat = new THREE.MeshPhysicalMaterial({
      color: 0x050508,
      metalness: 0.9,
      roughness: 0.08,
      clearcoat: 1,
    });
    for (const sx of [-0.044, 0.044]) {
      const lens = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.024, 0.024, 4, 8),
        glassesMat,
      );
      lens.rotation.z = Math.PI / 2;
      lens.scale.set(0.85, 1, 0.45);
      lens.position.set(sx, 0.052, 0.118);
      head.add(lens);
    }
    const bridge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.036, 6),
      accentMat,
    );
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.055, 0.125);
    head.add(bridge);
  } else {
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
    for (const sx of [-0.04, 0.04]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), eyeMat);
      eye.position.set(sx, 0.048, 0.114);
      head.add(eye);
    }
  }

  // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Hand)
  const makeArm = (side: -1 | 1) => {
    const shoulderGroup = new THREE.Group();
    shoulderGroup.position.set(side * 0.27, 0.635, 0);

    const deltoid = new THREE.Mesh(
      new THREE.SphereGeometry(0.072, 10, 10),
      jacketMat,
    );
    const upperArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.052, 0.28, 12),
      jacketMat,
    );
    upperArm.position.y = -0.14;
    shoulderGroup.add(deltoid, upperArm);

    const forearmGroup = new THREE.Group();
    forearmGroup.position.set(0, -0.28, 0);
    const elbow = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 10, 10),
      jacketMat,
    );
    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.04, 0.25, 12),
      role === 'civilian' ? skinMat : jacketMat,
    );
    forearm.position.y = -0.125;

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.044, 10, 10),
      skinMat,
    );
    hand.scale.set(0.85, 1.15, 0.72);
    hand.position.set(0, -0.27, 0.01);

    forearmGroup.add(elbow, forearm, hand);

    if (side === 1 && (role === 'player' || role === 'thug' || role === 'police')) {
      const weapon = buildWeaponProp(accentMat);
      weapon.position.set(0, -0.27, 0.04);
      forearmGroup.add(weapon);
    }

    shoulderGroup.add(forearmGroup);
    torso.add(shoulderGroup);
    return { shoulderGroup, forearmGroup };
  };

  const leftA = makeArm(-1);
  const rightA = makeArm(1);

  let crownMesh: THREE.Group | undefined;
  if (options?.hasCrown) {
    crownMesh = new THREE.Group();
    crownMesh.position.set(0, 2.08, 0);
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.7,
      metalness: 0.9,
      roughness: 0.16,
    });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), goldMat);
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.028, 8, 24),
      goldMat,
    );
    halo.rotation.x = Math.PI / 2;
    crownMesh.add(gem, halo);
    group.add(crownMesh);
  }

  const rig: AvatarRig = {
    group,
    torso,
    head,
    leftLeg: leftL.hipGroup,
    rightLeg: rightL.hipGroup,
    leftShin: leftL.shinGroup,
    rightShin: rightL.shinGroup,
    leftArm: leftA.shoulderGroup,
    rightArm: rightA.shoulderGroup,
    leftForearm: leftA.forearmGroup,
    rightForearm: rightA.forearmGroup,
    crownMesh,
    walkPhase: seed * 0.7,
    idlePhase: seed * 1.1,
  };

  attachCdnHumanGlbIfConfigured(rig, role);
  return rig;
}

export function animateRealisticHumanRig(
  rig: AvatarRig,
  isMoving: boolean,
  isSprinting: boolean,
  dt: number,
): void {
  if (rig.crownMesh) {
    rig.crownMesh.rotation.y += dt * 2.2;
  }
  if (rig.mixer) {
    if (rig.actions) {
      const next = isMoving
        ? isSprinting
          ? rig.actions.run
          : rig.actions.walk
        : rig.actions.idle;
      if (next && rig.actions.current && next !== rig.actions.current) {
        next.reset().play();
        rig.actions.current.crossFadeTo(next, 0.2, false);
        rig.actions.current = next;
      }
    }
    rig.mixer.update(dt);
    return;
  }
  rig.idlePhase += dt * 2.1;

  if (isMoving) {
    rig.walkPhase += dt * (isSprinting ? 13.5 : 8.5);
    const amp = isSprinting ? 0.68 : 0.44;
    const swing = Math.sin(rig.walkPhase) * amp;

    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftShin.rotation.x = Math.max(0, -swing * 0.85) + 0.08;
    rig.rightShin.rotation.x = Math.max(0, swing * 0.85) + 0.08;

    rig.leftArm.rotation.x = -swing * 0.85;
    rig.rightArm.rotation.x = swing * 0.78;
    rig.leftForearm.rotation.x = -0.35 - Math.max(0, swing * 0.45);
    rig.rightForearm.rotation.x = -0.38 - Math.max(0, -swing * 0.45);

    rig.torso.rotation.y = Math.sin(rig.walkPhase) * 0.08;
    rig.torso.position.y = 0.91 + Math.abs(Math.cos(rig.walkPhase)) * 0.032;
    rig.head.rotation.y = -rig.torso.rotation.y * 0.6;
  } else {
    rig.leftLeg.rotation.x *= 0.82;
    rig.rightLeg.rotation.x *= 0.82;
    rig.leftShin.rotation.x *= 0.82;
    rig.rightShin.rotation.x *= 0.82;
    rig.leftArm.rotation.x *= 0.82;
    rig.rightArm.rotation.x *= 0.82;
    rig.leftForearm.rotation.x += (-0.18 - rig.leftForearm.rotation.x) * 0.18;
    rig.rightForearm.rotation.x += (-0.22 - rig.rightForearm.rotation.x) * 0.18;
    rig.torso.rotation.y *= 0.82;
    rig.torso.position.y = 0.91 + Math.sin(rig.idlePhase) * 0.012;
    rig.head.rotation.y = Math.sin(rig.idlePhase * 0.45) * 0.08;
  }
}

function extrudeSilhouette(
  points: Array<[number, number]>,
  width: number,
  bevelSize = 0.06,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 8,
  });
  // Rotate so shape X -> +Z (forward), shape Y -> +Y (up), extrude depth centered on X
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createSculptedWheel(
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  caliperMat: THREE.Material,
): THREE.Group {
  const wheelGroup = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 24),
    tireMat,
  );
  tire.rotation.z = Math.PI / 2;
  const sidewall = new THREE.Mesh(
    new THREE.TorusGeometry(radius * 0.72, radius * 0.24, 10, 24),
    tireMat,
  );
  sidewall.rotation.y = Math.PI / 2;

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.015, 16),
    rimMat,
  );
  rim.rotation.z = Math.PI / 2;

  const caliper = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.34, radius * 0.34, width * 0.45, 8),
    caliperMat,
  );
  caliper.rotation.z = Math.PI / 2;
  caliper.position.set(0, 0.04, 0.05);

  wheelGroup.add(tire, sidewall, rim, caliper);
  return wheelGroup;
}

export function createRealisticVehicleRig(
  accentColor: number,
  options?: {
    bodyColor?: number;
    underglowColor?: number;
    underglowOpacity?: number;
    hasBlueNeon?: boolean;
    hasGoldPlate?: boolean;
    vehicleClass?: VehicleClass3D;
  },
): VehicleRig {
  const vehicleClass: VehicleClass3D = options?.vehicleClass ?? 'SUPERCAR';
  const group = new THREE.Group();
  const chassis = new THREE.Group();
  group.add(chassis);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: options?.bodyColor ?? 0x18181b,
    metalness: 0.82,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    envMapIntensity: 1.5,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 0.4,
    metalness: 0.55,
    roughness: 0.25,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d16,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.84,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1f2229,
    metalness: 0.78,
    roughness: 0.32,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x0b0b0e,
    roughness: 0.88,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: options?.hasGoldPlate ? 0xfbbf24 : 0xe4e4e7,
    metalness: 0.9,
    roughness: 0.16,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.5,
    roughness: 0.35,
  });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe0f2fe,
    emissiveIntensity: 2.8,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.0,
  });

  const glowSize: [number, number] =
    vehicleClass === 'MOTO'
      ? [0.9, 2.3]
      : vehicleClass === 'QUAD'
        ? [1.45, 2.3]
        : vehicleClass === 'TRUCK'
          ? [2.4, 5.6]
          : vehicleClass === 'PLANE'
            ? [3.6, 5.2]
            : [2.05, 4.25];

  const underglow = new THREE.Mesh(
    new THREE.PlaneGeometry(glowSize[0], glowSize[1]),
    new THREE.MeshBasicMaterial({
      color: options?.underglowColor ?? accentColor,
      transparent: true,
      opacity: options?.underglowOpacity ?? 0.22,
      side: THREE.DoubleSide,
    }),
  );
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.035;
  group.add(underglow);

  if (options?.hasBlueNeon) {
    const neonLight = new THREE.PointLight(0x00d4ff, 6, 9, 1.8);
    neonLight.position.set(0, 0.25, 0);
    group.add(neonLight);
  }

  const headlightGlow = new THREE.PointLight(0xe0f2fe, 0, 18, 1.6);
  headlightGlow.position.set(0, 0.8, 2.6);
  chassis.add(headlightGlow);

  const frontWheels: THREE.Object3D[] = [];
  const rearWheels: THREE.Object3D[] = [];
  const rotors: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z' }> = [];

  const placeWheel = (
    x: number,
    y: number,
    z: number,
    radius = 0.34,
    width = 0.25,
  ) => {
    const w = createSculptedWheel(radius, width, tireMat, rimMat, caliperMat);
    w.position.set(x, y, z);
    group.add(w);
    return w;
  };

  if (vehicleClass === 'MOTO') {
    const fairing = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-0.92, 0.56],
          [-0.55, 0.86],
          [-0.1, 0.78],
          [0.25, 0.96],
          [0.75, 0.84],
          [0.95, 0.54],
          [0.45, 0.42],
          [-0.65, 0.42],
        ],
        0.36,
        0.05,
      ),
      bodyMat,
    );
    const windscreen = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.22, 0.34, 12, 1, false, -0.9, 1.8),
      glassMat,
    );
    windscreen.rotation.x = -0.7;
    windscreen.position.set(0, 1.0, 0.62);
    const fork = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 0.68, 8),
      rimMat,
    );
    fork.rotation.x = -0.35;
    fork.position.set(0, 0.64, 0.68);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      headlightMat,
    );
    head.scale.set(1.2, 0.85, 0.6);
    head.position.set(0, 0.8, 0.94);
    const tail = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.035, 0.14, 4, 8),
      brakeMat,
    );
    tail.rotation.z = Math.PI / 2;
    tail.position.set(0, 0.84, -0.9);
    chassis.add(fairing, windscreen, fork, head, tail);
    frontWheels.push(placeWheel(0, 0.33, 0.82, 0.33, 0.15));
    rearWheels.push(placeWheel(0, 0.33, -0.82, 0.33, 0.21));
  } else if (vehicleClass === 'QUAD') {
    const body = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-0.95, 0.5],
          [-0.85, 0.85],
          [-0.1, 0.8],
          [0.3, 0.9],
          [0.95, 0.68],
          [0.9, 0.45],
          [-0.9, 0.45],
        ],
        0.82,
        0.05,
      ),
      bodyMat,
    );
    const bars = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.86, 8),
      darkMetalMat,
    );
    bars.rotation.z = Math.PI / 2;
    bars.position.set(0, 1.04, 0.48);
    const headL = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      headlightMat,
    );
    headL.position.set(-0.28, 0.72, 0.94);
    const headR = headL.clone();
    headR.position.x = 0.28;
    chassis.add(body, bars, headL, headR);
    frontWheels.push(placeWheel(-0.62, 0.34, 0.72, 0.34, 0.28));
    frontWheels.push(placeWheel(0.62, 0.34, 0.72, 0.34, 0.28));
    rearWheels.push(placeWheel(-0.62, 0.34, -0.72, 0.34, 0.3));
    rearWheels.push(placeWheel(0.62, 0.34, -0.72, 0.34, 0.3));
  } else if (vehicleClass === 'SUV' || vehicleClass === 'VAN') {
    const isVan = vehicleClass === 'VAN';
    const body = new THREE.Mesh(
      extrudeSilhouette(
        isVan
          ? [
              [-2.18, 0.4],
              [-2.15, 1.68],
              [1.2, 1.72],
              [1.92, 1.1],
              [2.2, 0.86],
              [2.2, 0.38],
            ]
          : [
              [-2.15, 0.42],
              [-2.08, 1.15],
              [-1.68, 1.66],
              [0.65, 1.68],
              [1.35, 1.14],
              [2.16, 0.96],
              [2.18, 0.4],
            ],
        1.78,
        0.08,
      ),
      bodyMat,
    );
    const cabinGlass = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-1.58, 1.14],
          [-1.36, 1.56],
          [0.58, 1.58],
          [1.26, 1.14],
        ],
        1.82,
        0.03,
      ),
      glassMat,
    );
    const headBar = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.055, 0.34, 4, 8),
      headlightMat,
    );
    headBar.rotation.z = Math.PI / 2;
    headBar.position.set(-0.62, 0.82, 2.2);
    const headR = headBar.clone();
    headR.position.x = 0.62;
    const tailBar = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.045, 1.48, 4, 8),
      brakeMat,
    );
    tailBar.rotation.z = Math.PI / 2;
    tailBar.position.set(0, 0.92, -2.18);
    chassis.add(body, cabinGlass, headBar, headR, tailBar);
    frontWheels.push(placeWheel(-0.98, 0.42, 1.38, 0.42, 0.3));
    frontWheels.push(placeWheel(0.98, 0.42, 1.38, 0.42, 0.3));
    rearWheels.push(placeWheel(-0.98, 0.42, -1.38, 0.42, 0.3));
    rearWheels.push(placeWheel(0.98, 0.42, -1.38, 0.42, 0.3));
  } else if (vehicleClass === 'TRUCK') {
    const cab = new THREE.Mesh(
      extrudeSilhouette(
        [
          [0.85, 0.5],
          [0.85, 2.55],
          [2.05, 2.55],
          [2.45, 1.75],
          [2.52, 0.5],
        ],
        2.05,
        0.07,
      ),
      bodyMat,
    );
    const wind = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 0.6, 12, 1, false, -0.5, 1.0),
      glassMat,
    );
    wind.scale.set(1.02, 1, 0.4);
    wind.position.set(0, 1.98, 2.18);
    const cargo = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-2.8, 0.62],
          [-2.8, 2.7],
          [0.72, 2.7],
          [0.72, 0.62],
        ],
        2.12,
        0.04,
      ),
      darkMetalMat,
    );
    const stripe = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.06, 3.2, 4, 8),
      accentMat,
    );
    stripe.rotation.x = Math.PI / 2;
    stripe.position.set(0, 1.45, -1.04);
    chassis.add(cab, wind, cargo, stripe);
    frontWheels.push(placeWheel(-1.06, 0.46, 1.75, 0.46, 0.32));
    frontWheels.push(placeWheel(1.06, 0.46, 1.75, 0.46, 0.32));
    rearWheels.push(placeWheel(-1.06, 0.46, -0.75, 0.46, 0.32));
    rearWheels.push(placeWheel(1.06, 0.46, -0.75, 0.46, 0.32));
    rearWheels.push(placeWheel(-1.06, 0.46, -1.95, 0.46, 0.32));
    rearWheels.push(placeWheel(1.06, 0.46, -1.95, 0.46, 0.32));
  } else if (vehicleClass === 'BOAT') {
    const hull = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-2.25, 0.25],
          [-2.25, 0.78],
          [1.65, 0.85],
          [2.75, 0.62],
          [2.2, 0.22],
        ],
        1.7,
        0.08,
      ),
      bodyMat,
    );
    const cabin = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-0.7, 0.84],
          [-0.35, 1.24],
          [0.7, 1.2],
          [1.25, 0.84],
        ],
        1.32,
        0.04,
      ),
      glassMat,
    );
    const teak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.84, 0.84, 0.06, 16),
      accentMat,
    );
    teak.scale.set(1, 1, 2.2);
    teak.position.set(0, 0.84, -0.3);
    chassis.add(hull, cabin, teak);
  } else if (vehicleClass === 'HELI') {
    const pod = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 20, 16),
      bodyMat,
    );
    pod.scale.set(0.88, 0.76, 1.58);
    pod.position.set(0, 1.12, 0.2);
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.88, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
      glassMat,
    );
    canopy.rotation.x = Math.PI * 0.36;
    canopy.scale.set(0.86, 0.9, 1.15);
    canopy.position.set(0, 1.18, 0.65);
    const boom = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.2, 2.55, 12),
      bodyMat,
    );
    boom.rotation.x = Math.PI / 2;
    boom.position.set(0, 1.28, -2.1);
    const fin = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-0.4, 0],
          [-0.1, 0.82],
          [0.25, 0.82],
          [0.15, 0],
        ],
        0.08,
        0.02,
      ),
      accentMat,
    );
    fin.position.set(0, 1.22, -3.22);

    for (const sx of [-0.82, 0.82]) {
      const skid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 2.75, 8),
        darkMetalMat,
      );
      skid.rotation.x = Math.PI / 2;
      skid.position.set(sx, 0.14, 0.1);
      chassis.add(skid);
    }

    const rotorHub = new THREE.Group();
    rotorHub.position.set(0, 1.88, 0.15);
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.12, 0.28, 12),
      darkMetalMat,
    );
    const blade1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.06, 5.0, 8),
      accentMat,
    );
    blade1.rotation.z = Math.PI / 2;
    blade1.scale.set(0.35, 1, 1.6);
    blade1.position.y = 0.14;
    const blade2 = blade1.clone();
    blade2.rotation.y = Math.PI / 2;
    rotorHub.add(mast, blade1, blade2);
    chassis.add(pod, canopy, boom, fin, rotorHub);
    rotors.push({ obj: rotorHub, axis: 'y' });
  } else if (vehicleClass === 'PLANE') {
    const fuselage = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.54, 3.6, 10, 18),
      bodyMat,
    );
    fuselage.rotation.x = Math.PI / 2;
    fuselage.position.set(0, 0.96, 0);
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 16, 12),
      glassMat,
    );
    canopy.scale.set(0.86, 0.65, 1.9);
    canopy.position.set(0, 1.38, 0.35);
    const wings = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-0.6, 0],
          [-0.35, 0.12],
          [0.65, 0.12],
          [0.4, 0],
        ],
        5.8,
        0.03,
      ),
      bodyMat,
    );
    wings.rotation.y = Math.PI / 2;
    wings.position.set(0, 0.94, 0.15);
    const prop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8),
      accentMat,
    );
    prop.rotation.z = Math.PI / 2;
    prop.position.set(0, 0.96, 2.38);
    chassis.add(fuselage, canopy, wings, prop);
    rotors.push({ obj: prop, axis: 'z' });
    frontWheels.push(placeWheel(0, 0.26, 1.65, 0.26, 0.18));
    rearWheels.push(placeWheel(-0.92, 0.26, -0.55, 0.26, 0.2));
    rearWheels.push(placeWheel(0.92, 0.26, -0.55, 0.26, 0.2));
  } else {
    // SUPERCAR / SPORTS / POLICE SEDAN sculpted fastback silhouette
    const lowerBody = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-2.08, 0.3],
          [-2.06, 0.88],
          [-1.62, 1.02],
          [-0.95, 1.3],
          [0.25, 1.28],
          [0.98, 0.88],
          [2.05, 0.68],
          [2.12, 0.28],
        ],
        1.78,
        0.07,
      ),
      bodyMat,
    );
    const cabin = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-1.52, 0.88],
          [-0.92, 1.26],
          [0.22, 1.24],
          [0.92, 0.88],
        ],
        1.52,
        0.04,
      ),
      glassMat,
    );
    const splitter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.88, 0.92, 0.08, 16),
      darkMetalMat,
    );
    splitter.scale.set(1, 1, 2.32);
    splitter.position.set(0, 0.24, 0.04);

    const spoilerWing = new THREE.Mesh(
      extrudeSilhouette(
        [
          [-0.2, 0],
          [0.18, 0.06],
          [0.22, 0],
        ],
        1.64,
        0.02,
      ),
      darkMetalMat,
    );
    spoilerWing.position.set(0, 1.04, -1.94);

    const headL = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.04, 0.28, 4, 8),
      headlightMat,
    );
    headL.rotation.z = Math.PI / 2 - 0.15;
    headL.position.set(-0.62, 0.56, 2.1);
    const headR = headL.clone();
    headR.rotation.z = -(Math.PI / 2 - 0.15);
    headR.position.x = 0.62;

    const tailBar = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.036, 1.5, 4, 8),
      brakeMat,
    );
    tailBar.rotation.z = Math.PI / 2;
    tailBar.position.set(0, 0.72, -2.09);

    chassis.add(lowerBody, cabin, splitter, spoilerWing, headL, headR, tailBar);

    if (options?.hasBlueNeon) {
      const bar = new THREE.Group();
      bar.position.set(0, 1.36, -0.35);
      const blueLed = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.04, 0.44, 4, 8),
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: 0x0ea5e9,
          emissiveIntensity: 3.0,
        }),
      );
      blueLed.rotation.z = Math.PI / 2;
      blueLed.position.x = -0.28;
      const redLed = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.04, 0.44, 4, 8),
        new THREE.MeshStandardMaterial({
          color: 0xf87171,
          emissive: 0xef4444,
          emissiveIntensity: 3.0,
        }),
      );
      redLed.rotation.z = Math.PI / 2;
      redLed.position.x = 0.28;
      bar.add(blueLed, redLed);
      chassis.add(bar);
    }

    frontWheels.push(placeWheel(-0.92, 0.34, 1.32, 0.34, 0.25));
    frontWheels.push(placeWheel(0.92, 0.34, 1.32, 0.34, 0.25));
    rearWheels.push(placeWheel(-0.92, 0.34, -1.32, 0.34, 0.27));
    rearWheels.push(placeWheel(0.92, 0.34, -1.32, 0.34, 0.27));
  }

  const vehicleRig: VehicleRig = {
    group,
    chassis,
    frontWheels,
    rearWheels,
    brakeMat,
    headlightGlow,
    rotors,
    vehicleClass,
  };

  attachCdnVehicleGlbIfConfigured(vehicleRig, vehicleClass, options?.bodyColor);

  return vehicleRig;
}

export function createRealisticTrafficCar(
  color: number,
  headMat: THREE.Material,
  glassMat: THREE.Material,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
): { group: THREE.Group; brakeMat: THREE.MeshStandardMaterial } {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.78,
    roughness: 0.2,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
  });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.85,
  });

  const body = new THREE.Mesh(
    extrudeSilhouette(
      [
        [-1.92, 0.28],
        [-1.88, 0.82],
        [-1.32, 1.24],
        [0.35, 1.24],
        [1.02, 0.86],
        [1.9, 0.66],
        [1.94, 0.28],
      ],
      1.66,
      0.06,
    ),
    bodyMat,
  );
  const glass = new THREE.Mesh(
    extrudeSilhouette(
      [
        [-1.25, 0.86],
        [-0.85, 1.2],
        [0.3, 1.2],
        [0.92, 0.86],
      ],
      1.42,
      0.03,
    ),
    glassMat,
  );
  const head = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.04, 0.24, 4, 8),
    headMat,
  );
  head.rotation.z = Math.PI / 2;
  head.position.set(-0.56, 0.54, 1.94);
  const headR = head.clone();
  headR.position.x = 0.56;
  const tail = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.035, 1.32, 4, 8),
    brakeMat,
  );
  tail.rotation.z = Math.PI / 2;
  tail.position.set(0, 0.66, -1.94);

  g.add(body, glass, head, headR, tail);
  for (const [wx, wz] of [
    [-0.84, 1.22],
    [0.84, 1.22],
    [-0.84, -1.22],
    [0.84, -1.22],
  ] as Array<[number, number]>) {
    const w = createSculptedWheel(0.32, 0.22, tireMat, rimMat, brakeMat);
    w.position.set(wx, 0.32, wz);
    g.add(w);
  }
  return { group: g, brakeMat };
}

export function createCityTextures(
  vibe: string,
  litColor: string,
  dimColor: string,
): CityPbrTextures {
  // 1. Wet Asphalt Albedo + Roughness Puddle Map
  const aCanvas = document.createElement('canvas');
  aCanvas.width = 512;
  aCanvas.height = 512;
  const aCtx = aCanvas.getContext('2d');

  const rCanvas = document.createElement('canvas');
  rCanvas.width = 512;
  rCanvas.height = 512;
  const rCtx = rCanvas.getContext('2d');

  if (aCtx && rCtx) {
    aCtx.fillStyle = '#181b22';
    aCtx.fillRect(0, 0, 512, 512);
    rCtx.fillStyle = '#c8c8c8';
    rCtx.fillRect(0, 0, 512, 512);

    // Tarmac aggregate grain
    for (let i = 0; i < 4500; i++) {
      const gx = (i * 73) % 512;
      const gy = (i * 137) % 512;
      const v = 20 + ((i * 29) % 28);
      aCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      aCtx.fillRect(gx, gy, 2, 2);
    }

    // Specular wet puddles (dark roughness = mirror-like reflection)
    for (let p = 0; p < 14; p++) {
      const px = ((p * 113 + 41) % 440) + 36;
      const py = ((p * 179 + 67) % 440) + 36;
      const rad = 28 + (p % 4) * 14;
      const grad = rCtx.createRadialGradient(px, py, 4, px, py, rad);
      grad.addColorStop(0, '#141414');
      grad.addColorStop(0.65, '#2c2c2c');
      grad.addColorStop(1, 'rgba(200,200,200,0)');
      rCtx.fillStyle = grad;
      rCtx.beginPath();
      rCtx.arc(px, py, rad, 0, Math.PI * 2);
      rCtx.fill();

      const aGrad = aCtx.createRadialGradient(px, py, 4, px, py, rad);
      aGrad.addColorStop(0, 'rgba(8,10,16,0.55)');
      aGrad.addColorStop(1, 'rgba(8,10,16,0)');
      aCtx.fillStyle = aGrad;
      aCtx.beginPath();
      aCtx.arc(px, py, rad, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  const asphaltMap = new THREE.CanvasTexture(aCanvas);
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.repeat.set(3, 12);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;

  const asphaltRoughness = new THREE.CanvasTexture(rCanvas);
  asphaltRoughness.wrapS = THREE.RepeatWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;
  asphaltRoughness.repeat.set(3, 12);

  // 2. High-Res Architectural Facade Albedo + Bump
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 512;
  const bCtx = bCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bumpCtx = bumpCanvas.getContext('2d');

  if (bCtx && bumpCtx) {
    const facadeBase =
      vibe === 'business'
        ? '#121c2e'
        : vibe === 'luxury'
          ? '#2c241b'
          : vibe === 'industrial'
            ? '#241a18'
            : vibe === 'nightlife'
              ? '#171026'
              : '#2b201b';
    bCtx.fillStyle = facadeBase;
    bCtx.fillRect(0, 0, 512, 512);
    bumpCtx.fillStyle = '#c0c0c0';
    bumpCtx.fillRect(0, 0, 512, 512);

    const cols = 6;
    const rows = 10;
    const padX = 14;
    const padY = 12;
    const w = (512 - padX * (cols + 1)) / cols;
    const h = (512 - padY * (rows + 1)) / rows;

    // Horizontal stone/steel floor ledges
    for (let r = 0; r <= rows; r++) {
      const ly = r * (h + padY) + 3;
      bCtx.fillStyle = 'rgba(255,255,255,0.06)';
      bCtx.fillRect(0, ly, 512, 3);
      bumpCtx.fillStyle = '#ffffff';
      bumpCtx.fillRect(0, ly, 512, 4);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = padX + c * (w + padX);
        const wy = padY + r * (h + padY);
        const isLit =
          (r * 7 + c * 11) % 5 !== 0 &&
          ((r + c * 3) % 2 === 0 || (r * c) % 3 === 1);

        // Recessed window frame
        bumpCtx.fillStyle = '#383838';
        bumpCtx.fillRect(wx, wy, w, h);

        bCtx.fillStyle = isLit ? litColor : dimColor;
        bCtx.globalAlpha = isLit ? 0.88 : 0.44;
        bCtx.fillRect(wx + 2, wy + 2, w - 4, h - 4);

        // Mullion bar
        bCtx.globalAlpha = 0.55;
        bCtx.fillStyle = '#09090b';
        bCtx.fillRect(wx + w * 0.48, wy + 2, 2, h - 4);
        bCtx.globalAlpha = 1;
      }
    }
  }

  const buildingMap = new THREE.CanvasTexture(bCanvas);
  buildingMap.wrapS = THREE.RepeatWrapping;
  buildingMap.wrapT = THREE.RepeatWrapping;
  buildingMap.colorSpace = THREE.SRGBColorSpace;

  const buildingBump = new THREE.CanvasTexture(bumpCanvas);
  buildingBump.wrapS = THREE.RepeatWrapping;
  buildingBump.wrapT = THREE.RepeatWrapping;

  return {
    asphaltMap,
    asphaltRoughness,
    buildingMap,
    buildingBump,
    dispose: () => {
      asphaltMap.dispose();
      asphaltRoughness.dispose();
      buildingMap.dispose();
      buildingBump.dispose();
    },
  };
}
