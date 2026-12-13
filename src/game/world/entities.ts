import * as THREE from 'three';
import { createCombatant, type CombatantState } from '../combatRules';
import { groundHeightAt } from './worldBuilder';

export type ActorKind =
  | 'chicken'
  | 'pig'
  | 'cow'
  | 'rabbit'
  | 'dog'
  | 'bandit_sword'
  | 'bandit_bow'
  | 'xiuyi_envoy'
  | 'xiuyi_chief'
  | 'farmer'
  | 'palace_guard';

export interface ActorCatalogEntry {
  kind: ActorKind;
  name: string;
  category: 'animal' | 'enemy' | 'boss' | 'npc';
  hp: number;
  desc: string;
}

export const ACTOR_CATALOG: ActorCatalogEntry[] = [
  { kind: 'chicken', name: '野雞', category: 'animal', hp: 80, desc: '受驚會逃跑，擊殺掉落生雞肉 ×1' },
  { kind: 'rabbit', name: '山兔', category: 'animal', hp: 70, desc: '敏捷小型動物，擊殺掉落生兔肉 ×1' },
  { kind: 'pig', name: '家豬', category: 'animal', hp: 160, desc: '中立家畜，擊殺掉落生豬肉 ×2' },
  { kind: 'dog', name: '土狗', category: 'animal', hp: 140, desc: '跑速較快的動物，擊殺掉落生狗肉 ×1' },
  { kind: 'cow', name: '耕牛', category: 'animal', hp: 280, desc: '高血量大型家畜，擊殺掉落生牛肉 ×2' },
  { kind: 'bandit_sword', name: '槐里刀匪', category: 'enemy', hp: 320, desc: '近戰敵對山賊，揮刀可造成最高 150 點傷害' },
  { kind: 'bandit_bow', name: '槐里弓匪', category: 'enemy', hp: 240, desc: '遠程風箏型山賊，拉距射擊造成 50 點傷害' },
  { kind: 'xiuyi_envoy', name: '繡衣使者', category: 'enemy', hp: 420, desc: '高速追擊巡邏兵，無夜行符印時近身抓捕即處死' },
  { kind: 'xiuyi_chief', name: '繡衣直指', category: 'boss', hp: 680, desc: '強敵首領，擊殺必掉落「夜行符印」' },
  { kind: 'farmer', name: '杜陵農人', category: 'npc', hp: 300, desc: '田間農人，不可傷害（測試與農人互動用）' },
  { kind: 'palace_guard', name: '未央侍衛', category: 'enemy', hp: 460, desc: '高血量持刀宮衛，近戰追擊測試' },
];

export interface WorldActor {
  id: string;
  name: string;
  kind: ActorKind;
  hostile: boolean; // Player can ONLY damage animals or hostile enemies (never friendly NPCs/teammates!)
  isAnimal: boolean;
  isBoss?: boolean;
  combat: CombatantState;
  mesh: THREE.Group;
  contactShadow: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  speed: number;
  aggroRange: number;
  attackRange: number;
  attackCooldown: number;
  windupTimer: number;
  isWindingUp: boolean;
  ranged: boolean;
  alerted: boolean;
  dead: boolean;
  deathTimer: number; // 0.45s KO topple animation before vanishing
  hitFlashTimer: number;
  wanderTimer: number;
  wanderAngle: number;
  weaponSwingPhase: number;
}

export interface ArrowProjectile {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fromPlayer: boolean;
  damage: number;
  primedSkill: 'normal' | 'power' | 'special' | null;
  age: number;
  alive: boolean;
}

export interface PlayerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  swordMesh: THREE.Group;
  bowMesh: THREE.Group;
  auraRing: THREE.Mesh;
  contactShadow: THREE.Mesh;
}

export function buildPlayerRig(shadowTex: THREE.Texture): PlayerRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const tunicMat = new THREE.MeshStandardMaterial({ color: 0x2f435a, roughness: 0.7 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc49a5c, roughness: 0.4, metalness: 0.3 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 0.8 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe8c19e, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1b1918, roughness: 0.78 });

  // Legs
  const legGeo = new THREE.CylinderGeometry(0.11, 0.09, 0.72, 10);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.15, 0.36, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.15, 0.36, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(leftLeg, rightLeg);

  // Han belted tunic torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.74, 12), tunicMat);
  torso.position.y = 1.04;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.13, 12), trimMat);
  sash.position.y = 0.84;
  bodyGroup.add(sash);

  // Head + Han topknot (髮髻)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), skinMat);
  head.position.y = 1.62;
  head.castShadow = true;
  bodyGroup.add(head);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.215, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
  hair.position.y = 1.64;
  bodyGroup.add(hair);

  const topknot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.14, 8), hairMat);
  topknot.position.y = 1.88;
  bodyGroup.add(topknot);

  const hairpin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.025), trimMat);
  hairpin.position.y = 1.88;
  bodyGroup.add(hairpin);

  // Arms
  const armGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.56, 8);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.32, 1.32, 0);
  const laMesh = new THREE.Mesh(armGeo, tunicMat);
  laMesh.position.y = -0.24;
  laMesh.castShadow = true;
  leftArm.add(laMesh);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.32, 1.32, 0);
  const raMesh = new THREE.Mesh(armGeo, tunicMat);
  raMesh.position.y = -0.24;
  raMesh.castShadow = true;
  rightArm.add(raMesh);
  bodyGroup.add(rightArm);

  // Han Ring-Pommel Sword (環首劍) attached to right hand
  const swordMesh = new THREE.Group();
  swordMesh.position.set(0, -0.5, 0.08);
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.02, 1.05),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.88 }),
  );
  blade.position.z = 0.58;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.06), trimMat);
  guard.position.z = 0.06;
  const ringPommel = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 6, 12), trimMat);
  ringPommel.position.z = -0.16;
  swordMesh.add(blade, guard, ringPommel);
  swordMesh.visible = false;
  rightArm.add(swordMesh);

  // Chang'an Composite Bow (角弓) attached to left hand
  const bowMesh = new THREE.Group();
  bowMesh.position.set(0, -0.45, 0.16);
  const bowArc = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.032, 8, 18, Math.PI * 1.1),
    new THREE.MeshStandardMaterial({ color: 0x7c3f18, roughness: 0.55 }),
  );
  bowArc.rotation.y = Math.PI / 2;
  bowArc.rotation.z = -Math.PI * 0.55;
  bowMesh.add(bowArc);
  bowMesh.visible = false;
  leftArm.add(bowMesh);

  // Subtle elemental aura ring around feet when elemental buff or primed skill is active
  const auraRing = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 24),
    new THREE.MeshBasicMaterial({
      color: 0xeab308,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
    }),
  );
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.06;
  root.add(auraRing);

  // Soft contact shadow
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 16),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  root.add(contactShadow);

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    swordMesh,
    bowMesh,
    auraRing,
    contactShadow,
  };
}

/**
 * Builds composite 3D meshes for animals (雞、豬、牛、兔、狗) and armed human enemies (山賊、繡衣使者、繡衣直指、農人).
 */
export function buildActorMesh(kind: ActorKind): THREE.Group {
  const g = new THREE.Group();

  if (kind === 'chicken') {
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.8 }),
    );
    body.scale.set(0.9, 0.85, 1.25);
    body.position.y = 0.32;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xf4eee0, roughness: 0.8 }),
    );
    head.position.set(0, 0.55, 0.22);
    const comb = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.1, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 }),
    );
    comb.position.set(0, 0.68, 0.22);
    const beak = new THREE.Mesh(
      new THREE.ConeGeometry(0.05, 0.12, 6),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }),
    );
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.53, 0.36);
    g.add(body, head, comb, beak);
    return g;
  }

  if (kind === 'rabbit') {
    const fur = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), fur);
    body.scale.set(0.85, 0.8, 1.2);
    body.position.y = 0.24;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), fur);
    head.position.set(0, 0.38, 0.24);
    for (const sx of [-0.06, 0.06]) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.24, 6), fur);
      ear.position.set(sx, 0.56, 0.22);
      g.add(ear);
    }
    g.add(body, head);
    return g;
  }

  if (kind === 'pig' || kind === 'cow' || kind === 'dog') {
    const isCow = kind === 'cow';
    const isPig = kind === 'pig';
    const color = isCow ? 0x6b4b35 : isPig ? 0xe6a8a8 : 0x9c7448;
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.82 });
    const scale = isCow ? 1.45 : isPig ? 0.95 : 0.78;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.56 * scale, 0.44 * scale, 0.96 * scale), mat);
    torso.position.y = 0.52 * scale;
    torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.38 * scale, 0.34 * scale, 0.4 * scale), mat);
    head.position.set(0, 0.62 * scale, 0.62 * scale);
    g.add(torso, head);

    const legGeo = new THREE.CylinderGeometry(0.07 * scale, 0.06 * scale, 0.42 * scale, 6);
    for (const lx of [-0.18 * scale, 0.18 * scale]) {
      for (const lz of [-0.32 * scale, 0.32 * scale]) {
        const leg = new THREE.Mesh(legGeo, mat);
        leg.position.set(lx, 0.21 * scale, lz);
        g.add(leg);
      }
    }
    if (isCow) {
      const hornMat = new THREE.MeshStandardMaterial({ color: 0xeae2d0, roughness: 0.4 });
      for (const sx of [-0.22, 0.22]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.26, 6), hornMat);
        horn.position.set(sx, 1.05, 0.85);
        horn.rotation.z = sx > 0 ? -0.5 : 0.5;
        g.add(horn);
      }
    }
    return g;
  }

  // Armed humanoids: Bandits, Xiuyi Envoys, Xiuyi Chief, Farmers, Palace Guards
  const palette: Record<string, { robe: number; trim: number; hat: number }> = {
    bandit_sword: { robe: 0x45372b, trim: 0x8b2e24, hat: 0x2b221b },
    bandit_bow: { robe: 0x3b402c, trim: 0x8c5a2b, hat: 0x26291d },
    xiuyi_envoy: { robe: 0x5c1414, trim: 0xd4a446, hat: 0x1a1514 },
    xiuyi_chief: { robe: 0x2b0b12, trim: 0xf5c542, hat: 0x140b0e },
    farmer: { robe: 0x7c6f58, trim: 0x524532, hat: 0xc2a467 },
    palace_guard: { robe: 0x7c1d18, trim: 0xd9a74a, hat: 0x474c54 },
  };
  const pal = palette[kind] ?? palette.bandit_sword;
  const robeMat = new THREE.MeshStandardMaterial({ color: pal.robe, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: pal.trim, roughness: 0.35, metalness: 0.4 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3bb96, roughness: 0.65 });
  const hatMat = new THREE.MeshStandardMaterial({ color: pal.hat, roughness: 0.65 });

  const scale = kind === 'xiuyi_chief' ? 1.15 : 1.0;

  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.74, 10), robeMat);
  legs.position.y = 0.37;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.74, 12), robeMat);
  torso.position.y = 1.08;
  torso.castShadow = true;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 12), trimMat);
  belt.position.y = 0.85;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), skinMat);
  head.position.y = 1.64;

  // Distinct headgear per archetype
  let hat: THREE.Mesh;
  if (kind === 'farmer') {
    hat = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.2, 12), hatMat);
    hat.position.y = 1.84;
  } else if (kind === 'xiuyi_chief' || kind === 'xiuyi_envoy') {
    hat = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.34), hatMat);
    hat.position.y = 1.88;
  } else {
    hat = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.14, 10), hatMat);
    hat.position.y = 1.78;
  }

  g.add(legs, torso, belt, head, hat);

  // Weapon prop in hand
  if (kind === 'bandit_bow') {
    const bow = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.03, 6, 14, Math.PI * 1.1),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 }),
    );
    bow.position.set(-0.34, 1.1, 0.24);
    g.add(bow);
  } else if (kind === 'farmer') {
    // Wooden hoe (鋤頭)
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x784c28, roughness: 0.85 }),
    );
    shaft.position.set(0.38, 1.15, 0.22);
    shaft.rotation.x = 0.25;
    const hoeBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.16, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x52525b, metalness: 0.7, roughness: 0.4 }),
    );
    hoeBlade.position.set(0.38, 1.82, 0.42);
    g.add(shaft, hoeBlade);
  } else {
    // Han Dao / Sword
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.03, 1.0),
      new THREE.MeshStandardMaterial({ color: 0xdbe3ec, metalness: 0.82, roughness: 0.25 }),
    );
    blade.position.set(0.36, 1.05, 0.5);
    g.add(blade);
  }

  if (kind === 'xiuyi_chief') {
    // Golden badge emblem on chest + crimson cape
    const cape = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 1.15, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.7 }),
    );
    cape.position.set(0, 1.0, -0.28);
    g.add(cape);
  }

  g.scale.setScalar(scale);
  return g;
}

export function spawnWorldActor(
  id: string,
  kind: ActorKind,
  x: number,
  z: number,
  shadowTex: THREE.Texture,
): WorldActor {
  const mesh = buildActorMesh(kind);
  const y = groundHeightAt(x, z);
  mesh.position.set(x, y, z);

  const shadowRadius = kind === 'cow' ? 0.8 : kind === 'chicken' || kind === 'rabbit' ? 0.3 : 0.55;
  const contactShadow = new THREE.Mesh(
    new THREE.CircleGeometry(shadowRadius, 14),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    }),
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(x, y + 0.02, z);

  const configs: Record<
    ActorKind,
    { name: string; hp: number; speed: number; aggro: number; range: number; hostile: boolean; isAnimal: boolean; ranged: boolean; isBoss?: boolean }
  > = {
    chicken: { name: '野雞', hp: 80, speed: 3.1, aggro: 0, range: 0, hostile: false, isAnimal: true, ranged: false },
    rabbit: { name: '山兔', hp: 70, speed: 4.4, aggro: 0, range: 0, hostile: false, isAnimal: true, ranged: false },
    pig: { name: '家豬', hp: 160, speed: 2.8, aggro: 0, range: 0, hostile: false, isAnimal: true, ranged: false },
    dog: { name: '土狗', hp: 140, speed: 4.0, aggro: 0, range: 0, hostile: false, isAnimal: true, ranged: false },
    cow: { name: '耕牛', hp: 280, speed: 2.2, aggro: 0, range: 0, hostile: false, isAnimal: true, ranged: false },
    bandit_sword: { name: '槐里刀匪', hp: 320, speed: 8.6, aggro: 18, range: 2.3, hostile: true, isAnimal: false, ranged: false },
    bandit_bow: { name: '槐里弓匪', hp: 240, speed: 8.6, aggro: 22, range: 14, hostile: true, isAnimal: false, ranged: true },
    xiuyi_envoy: { name: '繡衣使者', hp: 420, speed: 10.6, aggro: 16, range: 2.2, hostile: true, isAnimal: false, ranged: false },
    xiuyi_chief: { name: '繡衣直指', hp: 680, speed: 10.2, aggro: 18, range: 2.5, hostile: true, isAnimal: false, ranged: false, isBoss: true },
    farmer: { name: '杜陵農人', hp: 300, speed: 7.4, aggro: 14, range: 2.1, hostile: false, isAnimal: false, ranged: false },
    palace_guard: { name: '未央侍衛', hp: 460, speed: 7.8, aggro: 10, range: 2.4, hostile: true, isAnimal: false, ranged: false },
  };

  const c = configs[kind];
  return {
    id,
    name: c.name,
    kind,
    hostile: c.hostile,
    isAnimal: c.isAnimal,
    isBoss: c.isBoss,
    combat: createCombatant(id, c.hp),
    mesh,
    contactShadow,
    x,
    y,
    z,
    vx: 0,
    vz: 0,
    yaw: Math.random() * Math.PI * 2,
    homeX: x,
    homeZ: z,
    speed: c.speed,
    aggroRange: c.aggro,
    attackRange: c.range,
    attackCooldown: 0,
    windupTimer: 0,
    isWindingUp: false,
    ranged: c.ranged,
    alerted: false,
    dead: false,
    deathTimer: 0,
    hitFlashTimer: 0,
    wanderTimer: 2 + Math.random() * 4,
    wanderAngle: Math.random() * Math.PI * 2,
    weaponSwingPhase: 0,
  };
}
