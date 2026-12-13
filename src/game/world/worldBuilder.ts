import * as THREE from 'three';
import type { ProceduralTexturePack } from './textures';
import type { RegionId, SceneZone } from '../types';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  climbable?: boolean;
  eaveBlockY?: number; // If set, outward-extending eave blocks climbing above this height!
  tag?: string;
}

export interface CylinderCollider {
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
}

export interface WaterZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  surfaceY: number;
}

export interface InteractablePoint {
  id: string;
  zone: SceneZone;
  type:
    | 'yamen'
    | 'stove'
    | 'shop'
    | 'npc'
    | 'palace_door'
    | 'palace_exit'
    | 'tree'
    | 'fruit_tree'
    | 'loot'
    | 'crop';
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  regionId?: RegionId;
  targetZone?: SceneZone;
  npcId?: string;
  cropId?: string;
  itemId?: string;
  count?: number;
  mesh?: THREE.Object3D;
  harvestCooldown?: number;
}

export interface BuiltWorldData {
  overworldGroup: THREE.Group;
  weiyangGroup: THREE.Group;
  changleGroup: THREE.Group;
  testWorldGroup: THREE.Group;
  testWorldBuiltGroup: THREE.Group;
  colliders: Record<SceneZone, BoxCollider[]>;
  pillars: Record<SceneZone, CylinderCollider[]>;
  waterZones: WaterZone[];
  waterMeshes: THREE.Mesh[];
  testWorldWaterZones: WaterZone[];
  testWorldWaterMeshes: THREE.Mesh[];
  interactables: InteractablePoint[];
  lanternLights: THREE.PointLight[];
  lanternBulbs: THREE.Mesh[];
  testWorldLanternLights: THREE.PointLight[];
  testWorldLanternBulbs: THREE.Mesh[];
  testWorldBaseColliderCount: number;
  testWorldBasePillarCount: number;
  testWorldBaseMinimapCount: number;
  cloudGroup: THREE.Group;
  foliageMeshes: THREE.Object3D[];
  minimapStructures: { x: number; z: number; w: number; d: number; color: string; label?: string }[];
  testWorldMinimapStructures: { x: number; z: number; w: number; d: number; color: string; label?: string }[];
}

/**
 * Deterministic terrain height function so every prop, tree, house, and actor sits flush on ground.
 * Flat across Chang'an, roads, Duling farms, and rivers; gentle hills in Huaili mountain region and outer horizon.
 */
export function groundHeightAt(x: number, z: number): number {
  // Rivers are recessed slightly
  if (z < -42 && z > -54) {
    const t = 1 - Math.abs(z - -48) / 6;
    return -1.1 * Math.max(0, t);
  }
  if (z > 64 && z < 73 && x > -34 && x < 34) {
    const t = 1 - Math.abs(z - 68.5) / 4.5;
    return -0.95 * Math.max(0, t);
  }
  // Keep Chang'an city, southern road, Duling farms, and Weicheng plains flat
  if (x > -46 && x < 92 && z > -92 && z < 85) {
    return 0;
  }
  // Huaili western mountain slopes
  if (x <= -46 && x > -105) {
    const slope = Math.min(1, (-46 - x) / 45);
    return Math.sin(z * 0.08) * 1.4 * slope + slope * 3.2;
  }
  // Outer natural mountain ring framing the horizon
  const dist = Math.hypot(x, z);
  if (dist > 95) {
    const ring = (dist - 95) * 0.35;
    return ring + Math.sin(x * 0.06) * Math.cos(z * 0.06) * 4.5;
  }
  return 0;
}

/**
 * Builds a complete, multi-part 3D Han building with:
 * - Stone plinth foundation
 * - Solid walls (registered as strict AABB collider so player cannot pass through)
 * - Walkable-around cylindrical porch pillars (registered as cylinder colliders!)
 * - Outward-extending upturned eaves (blocks climbing above eave height!)
 * - Wooden doorway & window lattices (no floating planks!)
 */
function buildHanBuilding(params: {
  x: number;
  z: number;
  w: number;
  d: number;
  wallH: number;
  roofH: number;
  rotY?: number;
  style: 'house' | 'yamen' | 'palace' | 'shop' | 'gate';
  textures: ProceduralTexturePack;
  colliders: BoxCollider[];
  pillars: CylinderCollider[];
  minimapStructures: BuiltWorldData['minimapStructures'];
  label?: string;
  hasPorchPillars?: boolean;
  baseYOverride?: number;
}): THREE.Group {
  const {
    x,
    z,
    w,
    d,
    wallH,
    roofH,
    rotY = 0,
    style,
    textures,
    colliders,
    pillars,
    minimapStructures,
    label,
    hasPorchPillars = false,
    baseYOverride,
  } = params;

  const group = new THREE.Group();
  const baseY = baseYOverride ?? groundHeightAt(x, z);
  group.position.set(x, baseY, z);
  group.rotation.y = rotY;

  const plinthH = style === 'palace' ? 1.4 : style === 'yamen' ? 0.65 : 0.35;

  const plinthMat = new THREE.MeshStandardMaterial({
    map: textures.stoneRoad,
    bumpMap: textures.stoneBump,
    bumpScale: 0.06,
    roughness: 0.85,
    metalness: 0.05,
  });

  const wallColor =
    style === 'palace' ? 0x8f2920 : style === 'yamen' ? 0xd8cdb8 : 0xe4dac6;
  const wallMat = new THREE.MeshStandardMaterial({
    ...(style === 'palace' ? {} : { map: textures.plasterWall }),
    color: style === 'palace' ? wallColor : 0xffffff,
    roughness: style === 'palace' ? 0.55 : 0.82,
    metalness: 0.04,
  });

  const pillarMat = new THREE.MeshStandardMaterial({
    map: textures.woodGrain,
    color: style === 'palace' ? 0x99241a : 0x6f3c22,
    roughness: 0.42,
    metalness: 0.08,
  });

  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofTiles,
    color: style === 'palace' ? 0x454c58 : 0xffffff,
    roughness: 0.62,
    metalness: 0.12,
  });

  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: style === 'palace' ? 0xd4a446 : 0x5c3620,
    roughness: style === 'palace' ? 0.3 : 0.72,
    metalness: style === 'palace' ? 0.72 : 0.05,
  });

  // 1. Stone foundation plinth
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + (hasPorchPillars ? 2.4 : 0.5), plinthH, d + (hasPorchPillars ? 2.4 : 0.5)),
    plinthMat,
  );
  plinth.position.y = plinthH * 0.5;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  group.add(plinth);

  // 2. Solid building wall volume
  const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, d), wallMat);
  wallMesh.position.y = plinthH + wallH * 0.5;
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  group.add(wallMesh);

  // 3. Recessed timber doorframe flush against front wall (+Z)
  const doorW = Math.min(2.4, w * 0.32);
  const doorH = Math.min(wallH - 0.5, style === 'palace' ? 4.2 : 2.35);
  const doorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(doorW + 0.3, doorH + 0.2, 0.16),
    pillarMat,
  );
  doorFrame.position.set(0, plinthH + doorH * 0.5, d * 0.5 + 0.04);
  group.add(doorFrame);

  const doorPanel = new THREE.Mesh(
    new THREE.BoxGeometry(doorW, doorH, 0.18),
    new THREE.MeshStandardMaterial({
      color: style === 'palace' ? 0x7a1b14 : 0x4b2a17,
      roughness: 0.45,
      metalness: 0.1,
    }),
  );
  doorPanel.position.set(0, plinthH + doorH * 0.5, d * 0.5 + 0.06);
  group.add(doorPanel);

  // Decorative brass door knockers on palaces & yamen
  if (style === 'palace' || style === 'yamen') {
    for (const sx of [-0.38, 0.38]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 16), goldTrimMat);
      ring.position.set(sx, plinthH + doorH * 0.48, d * 0.5 + 0.18);
      group.add(ring);
    }
  }

  // 4. Outward-extending Han hip-and-gable roof with prominent eaves (屋簷向外延伸出簷角)
  const eaveOverhang = style === 'palace' ? 2.2 : 1.05;
  const eaveW = w + eaveOverhang * 2;
  const eaveD = d + eaveOverhang * 2;
  const eaveY = plinthH + wallH;

  // Under-eave wooden dougong bracket fascia
  const bracketBeam = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.4, 0.36, d + 0.4),
    goldTrimMat,
  );
  bracketBeam.position.y = eaveY - 0.12;
  group.add(bracketBeam);

  // Lower flared eave skirt (trapezoidal frustum via 4-sided CylinderGeometry rotated 45 deg)
  const roofLower = new THREE.Mesh(
    new THREE.BoxGeometry(eaveW, 0.28, eaveD),
    roofMat,
  );
  roofLower.position.y = eaveY + 0.14;
  roofLower.castShadow = true;
  roofLower.receiveShadow = true;
  group.add(roofLower);

  // Sloped main pitched roof (prism built with ExtrudeGeometry for crisp authentic Han roofline)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-eaveD * 0.5, 0);
  roofShape.lineTo(0, roofH);
  roofShape.lineTo(eaveD * 0.5, 0);
  roofShape.closePath();

  const extrudeRoof = new THREE.ExtrudeGeometry(roofShape, {
    depth: eaveW - 0.3,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  extrudeRoof.center();
  const pitchedRoof = new THREE.Mesh(extrudeRoof, roofMat);
  pitchedRoof.rotation.y = Math.PI * 0.5;
  pitchedRoof.position.y = eaveY + roofH * 0.5 + 0.18;
  pitchedRoof.castShadow = true;
  pitchedRoof.receiveShadow = true;
  group.add(pitchedRoof);

  // Roof ridge beam & upturned corner chiwen finials (正脊與翹角)
  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(eaveW + 0.3, 0.28, 0.32),
    goldTrimMat,
  );
  ridge.position.y = eaveY + roofH + 0.26;
  group.add(ridge);

  // Corner upturned eaves accents (4 corners)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 4), goldTrimMat);
      tip.position.set(sx * (eaveW * 0.5 - 0.1), eaveY + 0.42, sz * (eaveD * 0.5 - 0.1));
      tip.rotation.z = -sx * 0.45;
      tip.rotation.x = sz * 0.45;
      group.add(tip);
    }
  }

  // Second upper tier roof for majestic palaces
  if (style === 'palace') {
    const upperWall = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 2.4, d * 0.68), wallMat);
    upperWall.position.y = eaveY + roofH + 0.9;
    upperWall.castShadow = true;
    group.add(upperWall);

    const upperEave = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.88, 0.26, d * 0.84),
      roofMat,
    );
    upperEave.position.y = eaveY + roofH + 2.15;
    group.add(upperEave);

    const upperShape = new THREE.Shape();
    upperShape.moveTo(-d * 0.42, 0);
    upperShape.lineTo(0, 2.5);
    upperShape.lineTo(d * 0.42, 0);
    upperShape.closePath();
    const upperGeo = new THREE.ExtrudeGeometry(upperShape, {
      depth: w * 0.86,
      bevelEnabled: false,
    });
    upperGeo.center();
    const upperRoof = new THREE.Mesh(upperGeo, roofMat);
    upperRoof.rotation.y = Math.PI * 0.5;
    upperRoof.position.y = eaveY + roofH + 3.4;
    upperRoof.castShadow = true;
    group.add(upperRoof);
  }

  // 5. Walkable-around round colonnade pillars (圓柱可繞行!)
  if (hasPorchPillars) {
    const pillarPositions: [number, number][] = [];
    const px = w * 0.5 + 0.85;
    const pz = d * 0.5 + 0.85;
    const steps = style === 'palace' ? 4 : 2;
    for (let i = 0; i <= steps; i++) {
      const fx = -px + (2 * px * i) / steps;
      pillarPositions.push([fx, pz]);
      if (style === 'palace') pillarPositions.push([fx, -pz]);
    }
    const pRadius = style === 'palace' ? 0.34 : 0.24;
    const pHeight = wallH;
    const pGeo = new THREE.CylinderGeometry(pRadius, pRadius * 1.08, pHeight, 14);
    const pBaseGeo = new THREE.CylinderGeometry(pRadius * 1.35, pRadius * 1.45, 0.28, 14);

    for (const [lx, lz] of pillarPositions) {
      const colMesh = new THREE.Mesh(pGeo, pillarMat);
      colMesh.position.set(lx, plinthH + pHeight * 0.5, lz);
      colMesh.castShadow = true;
      colMesh.receiveShadow = true;
      group.add(colMesh);

      const baseMesh = new THREE.Mesh(pBaseGeo, plinthMat);
      baseMesh.position.set(lx, plinthH + 0.14, lz);
      group.add(baseMesh);

      // Transform local pillar coord to world space for true walkable-around collision
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const wx = x + lx * cosR + lz * sinR;
      const wz = z - lx * sinR + lz * cosR;
      pillars.push({
        x: wx,
        z: wz,
        radius: pRadius + 0.18,
        minY: baseY,
        maxY: baseY + plinthH + pHeight,
      });
    }
  }

  // Register strict solid wall AABB collider (rotated 0 or 90 deg support)
  const isRotated90 = Math.abs(Math.sin(rotY)) > 0.7;
  const halfW = (isRotated90 ? d : w) * 0.5;
  const halfD = (isRotated90 ? w : d) * 0.5;
  colliders.push({
    minX: x - halfW,
    maxX: x + halfW,
    minY: baseY,
    maxY: baseY + plinthH + wallH + roofH,
    minZ: z - halfD,
    maxZ: z + halfD,
    climbable: true,
    // Outward-extending eave blocks climbing past wall top!
    eaveBlockY: baseY + plinthH + wallH - 0.3,
    tag: style,
  });

  minimapStructures.push({
    x,
    z,
    w: halfW * 2,
    d: halfD * 2,
    color:
      style === 'palace'
        ? '#9c3a2b'
        : style === 'yamen'
          ? '#c49a5c'
          : style === 'shop'
            ? '#b67d3d'
            : '#6f6556',
    label,
  });

  return group;
}

/**
 * Builds an architectural city wall or palace perimeter wall segment.
 * Palace walls have climbable sections (without overhanging eaves) so players can scale them at night!
 */
function addWallSegment(params: {
  parent: THREE.Group;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  material: THREE.Material;
  capMaterial: THREE.Material;
  colliders: BoxCollider[];
  minimapStructures: BuiltWorldData['minimapStructures'];
  climbable?: boolean;
  eaveBlock?: boolean;
  tag?: string;
  baseYOverride?: number;
}): void {
  const {
    parent,
    x,
    z,
    w,
    d,
    h,
    material,
    capMaterial,
    colliders,
    minimapStructures,
    climbable = true,
    eaveBlock = false,
    tag = 'wall',
    baseYOverride,
  } = params;
  const baseY = baseYOverride ?? groundHeightAt(x, z);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, baseY + h * 0.5, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);

  const capW = eaveBlock ? w + 0.9 : w + 0.16;
  const capD = eaveBlock ? d + 0.9 : d + 0.16;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(capW, 0.3, capD), capMaterial);
  cap.position.set(x, baseY + h + 0.15, z);
  parent.add(cap);

  colliders.push({
    minX: x - w * 0.5,
    maxX: x + w * 0.5,
    minY: baseY,
    maxY: baseY + h + 0.3,
    minZ: z - d * 0.5,
    maxZ: z + d * 0.5,
    climbable,
    eaveBlockY: eaveBlock ? baseY + h - 0.25 : undefined,
    tag,
  });

  minimapStructures.push({
    x,
    z,
    w,
    d,
    color: tag === 'palace_wall' ? '#8c3123' : '#6c5d49',
  });
}

/**
 * Builds a realistic multi-part 3D cooking stove (灶台) with chimney, iron wok, and glowing embers.
 */
function buildCookingStove(
  x: number,
  z: number,
  textures: ProceduralTexturePack,
  baseYOverride?: number,
): THREE.Group {
  const g = new THREE.Group();
  const baseY = baseYOverride ?? groundHeightAt(x, z);
  g.position.set(x, baseY, z);

  const clayMat = new THREE.MeshStandardMaterial({
    map: textures.rammedEarth,
    roughness: 0.88,
    metalness: 0.02,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.42,
    metalness: 0.78,
  });
  const emberMat = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: 0xff4500,
    emissiveIntensity: 1.4,
    roughness: 0.6,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.95, 1.2), clayMat);
  body.position.y = 0.475;
  body.castShadow = true;
  g.add(body);

  const firebox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.25), emberMat);
  firebox.position.set(0, 0.3, 0.52);
  g.add(firebox);

  const wok = new THREE.Mesh(
    new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55),
    ironMat,
  );
  wok.position.set(0, 1.05, 0);
  g.add(wok);

  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.6, 10), clayMat);
  chimney.position.set(-0.55, 1.35, -0.35);
  chimney.castShadow = true;
  g.add(chimney);

  return g;
}

/**
 * Builds an iconic Han Dynasty palace interior hall (Weiyang Palace or Changle Palace)
 * with red lacquered walkable-around columns, imperial dais, throne, bronze braziers, and exit gate.
 */
function buildPalaceInterior(params: {
  zone: 'weiyang_interior' | 'changle_interior';
  title: string;
  textures: ProceduralTexturePack;
  colliders: BoxCollider[];
  pillars: CylinderCollider[];
  interactables: InteractablePoint[];
  npcId: string;
  npcName: string;
}): THREE.Group {
  const { zone, textures, colliders, pillars, interactables, npcId, npcName } = params;
  const g = new THREE.Group();
  const W = 28;
  const D = 36;
  const H = 9.5;

  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.palaceFloor,
    roughness: 0.45,
    metalness: 0.12,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: zone === 'weiyang_interior' ? 0x6b1d17 : 0x5c231c,
    roughness: 0.65,
    metalness: 0.08,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x9c2017,
    roughness: 0.32,
    metalness: 0.15,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd9a74a,
    roughness: 0.28,
    metalness: 0.82,
  });

  // Floor & Ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  g.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: 0x2a1812, roughness: 0.8 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = H;
  g.add(ceiling);

  // Red silk imperial carpet runner
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, D - 6),
    new THREE.MeshStandardMaterial({ color: 0x8f1d18, roughness: 0.78 }),
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.03, 0);
  g.add(carpet);

  // 4 solid interior walls
  const walls: [number, number, number, number][] = [
    [0, -D / 2, W, 1],
    [0, D / 2, W, 1],
    [-W / 2, 0, 1, D],
    [W / 2, 0, 1, D],
  ];
  for (const [wx, wz, ww, wd] of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(ww, H, wd), wallMat);
    m.position.set(wx, H / 2, wz);
    g.add(m);
    colliders.push({
      minX: wx - ww / 2,
      maxX: wx + ww / 2,
      minY: 0,
      maxY: H,
      minZ: wz - wd / 2,
      maxZ: wz + wd / 2,
      climbable: false,
    });
  }

  // 10 monumental red columns you can physically walk around
  const colGeo = new THREE.CylinderGeometry(0.55, 0.62, H, 16);
  const colBaseGeo = new THREE.CylinderGeometry(0.85, 0.95, 0.45, 16);
  for (const sx of [-6.8, 6.8]) {
    for (let iz = -11; iz <= 11; iz += 5.5) {
      const col = new THREE.Mesh(colGeo, pillarMat);
      col.position.set(sx, H / 2, iz);
      col.castShadow = true;
      g.add(col);

      const base = new THREE.Mesh(colBaseGeo, goldMat);
      base.position.set(sx, 0.225, iz);
      g.add(base);

      pillars.push({ x: sx, z: iz, radius: 0.78, minY: 0, maxY: H });
    }
  }

  // Imperial raised dais + carved screen + throne at North end (-Z)
  const dais = new THREE.Mesh(new THREE.BoxGeometry(11, 1.1, 6.5), floorMat);
  dais.position.set(0, 0.55, -12.5);
  g.add(dais);
  colliders.push({
    minX: -5.5,
    maxX: 5.5,
    minY: 0,
    maxY: 1.1,
    minZ: -15.75,
    maxZ: -9.25,
  });

  const screen = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.2, 0.35), goldMat);
  screen.position.set(0, 3.2, -14.8);
  g.add(screen);

  const throne = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.6), goldMat);
  throne.position.set(0, 1.8, -13.2);
  g.add(throne);

  // Warm bronze palace braziers (2 unshadowed point lights)
  for (const bx of [-4.5, 4.5]) {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.38, 1.1, 12), goldMat);
    bowl.position.set(bx, 0.55, -7);
    g.add(bowl);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 0.85, 8),
      new THREE.MeshBasicMaterial({ color: 0xff8a2b }),
    );
    flame.position.set(bx, 1.38, -7);
    g.add(flame);
    const pt = new THREE.PointLight(0xff9b42, 32, 26, 1.6);
    pt.position.set(bx, 3.4, -7);
    g.add(pt);
  }

  const hallLight = new THREE.PointLight(0xffe1b5, 24, 34, 1.4);
  hallLight.position.set(0, 7.5, 5);
  g.add(hallLight);

  // Emperor / Empress Dowager NPC figure on dais
  const npcMesh = buildNpcFigure(zone === 'weiyang_interior' ? 0x1a1410 : 0x7a2121, 0xd9a74a);
  npcMesh.position.set(0, 1.1, -11.4);
  g.add(npcMesh);

  interactables.push({
    id: `${zone}_npc`,
    zone,
    type: 'npc',
    npcId,
    label: `拜見 ${npcName}（按 G）`,
    x: 0,
    y: 0,
    z: -8.2,
    radius: 3.4,
    mesh: npcMesh,
  });

  // Exit doors at South wall (+Z)
  const exitDoor = new THREE.Mesh(new THREE.BoxGeometry(4.2, 4.6, 0.3), goldMat);
  exitDoor.position.set(0, 2.3, D / 2 - 0.52);
  g.add(exitDoor);

  interactables.push({
    id: `${zone}_exit`,
    zone,
    type: 'palace_exit',
    targetZone: 'overworld',
    label: '離開宮殿返回長安（按 G）',
    x: 0,
    y: 0,
    z: D / 2 - 2.4,
    radius: 3.0,
  });

  return g;
}

/**
 * Builds a stylized composite Han NPC figure (robe, shoulders, head, official cap/crown).
 */
export function buildNpcFigure(robeHex: number, trimHex: number): THREE.Group {
  const g = new THREE.Group();
  const robeMat = new THREE.MeshStandardMaterial({ color: robeHex, roughness: 0.72 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimHex, roughness: 0.35, metalness: 0.35 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6be9a, roughness: 0.65 });

  // Robe skirt (Lathe / Cone)
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.44, 0.92, 12), robeMat);
  skirt.position.y = 0.46;
  skirt.castShadow = true;
  g.add(skirt);

  // Torso + sash
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.56, 12), robeMat);
  torso.position.y = 1.18;
  torso.castShadow = true;
  g.add(torso);

  const sash = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 12), trimMat);
  sash.position.y = 0.96;
  g.add(sash);

  // Wide Han sleeves
  for (const sx of [-0.34, 0.34]) {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.5, 8), robeMat);
    sleeve.position.set(sx, 1.14, 0);
    sleeve.rotation.z = sx > 0 ? 0.22 : -0.22;
    g.add(sleeve);
  }

  // Head + Han official hat (進賢冠 / 冠冕)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), skinMat);
  head.position.y = 1.64;
  head.castShadow = true;
  g.add(head);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.2, 10), trimMat);
  crown.position.y = 1.84;
  g.add(crown);

  return g;
}

/**
 * Builds the entire Western Han open world (5 counties around Chang'an + enterable Weiyang & Changle Palace interiors).
 */
export function buildWesternHanWorld(textures: ProceduralTexturePack): BuiltWorldData {
  const overworldGroup = new THREE.Group();
  const colliders: Record<SceneZone, BoxCollider[]> = {
    overworld: [],
    weiyang_interior: [],
    changle_interior: [],
    test_world: [],
  };
  const pillars: Record<SceneZone, CylinderCollider[]> = {
    overworld: [],
    weiyang_interior: [],
    changle_interior: [],
    test_world: [],
  };
  const waterZones: WaterZone[] = [];
  const waterMeshes: THREE.Mesh[] = [];
  const interactables: InteractablePoint[] = [];
  const lanternLights: THREE.PointLight[] = [];
  const lanternBulbs: THREE.Mesh[] = [];
  const foliageMeshes: THREE.Object3D[] = [];
  const minimapStructures: BuiltWorldData['minimapStructures'] = [];
  const testWorldMinimapStructures: BuiltWorldData['minimapStructures'] = [];

  // 1. Extended natural terrain mesh (320m x 320m so no void edges!)
  const terrainGeo = new THREE.PlaneGeometry(320, 320, 96, 96);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();
  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.grassGround,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  overworldGroup.add(terrainMesh);

  // 2. Paved stone road network (offset +0.04 on Y to prevent Z-fighting)
  const addRoad = (x: number, z: number, w: number, d: number) => {
    const roadTex = textures.stoneRoad.clone();
    roadTex.needsUpdate = true;
    roadTex.repeat.set(Math.max(1, w / 4), Math.max(1, d / 4));
    const mat = new THREE.MeshStandardMaterial({
      map: roadTex,
      bumpMap: textures.stoneBump,
      bumpScale: 0.04,
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.04, z);
    m.receiveShadow = true;
    overworldGroup.add(m);
  };

  // Main South-North Chang'an Imperial Avenue (from Baling starting road all the way through Chang'an to Wei River)
  addRoad(0, 26, 8, 128); // z: -38 to +90
  // East-West Chang'an Main Thoroughfare (Huaili -> Chang'an -> Duling)
  addRoad(0, 6, 152, 7); // x: -76 to +76
  // Secondary residential avenue in Chang'an
  addRoad(0, 20, 74, 5.5);
  // Palace front plaza
  addRoad(0, -10, 52, 9);

  // 3. Water zones: Wei River (north) & Baling Creek (south) — swimmable!
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2c6f82,
    roughness: 0.16,
    metalness: 0.22,
    transparent: true,
    opacity: 0.84,
  });

  const addRiver = (x: number, z: number, w: number, d: number, surfaceY: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), waterMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, surfaceY, z);
    overworldGroup.add(mesh);
    waterMeshes.push(mesh);
    waterZones.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      surfaceY,
    });
  };
  addRiver(0, -48, 220, 12, -0.35); // Wei River (渭水)
  addRiver(0, 68.5, 68, 8.5, -0.32); // Baling Stream (霸水支流)

  // Stone Arch Bridges over Wei River & Baling Stream (so roads stay traversable without swimming)
  const bridgeMat = new THREE.MeshStandardMaterial({
    map: textures.stoneRoad,
    roughness: 0.82,
  });
  const addBridge = (x: number, z: number, w: number, d: number) => {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), bridgeMat);
    deck.position.set(x, 0.18, z);
    deck.receiveShadow = true;
    deck.castShadow = true;
    overworldGroup.add(deck);
    for (const sx of [-w / 2 + 0.22, w / 2 - 0.22]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, d), bridgeMat);
      rail.position.set(x + sx, 0.78, z);
      overworldGroup.add(rail);
    }
  };
  addBridge(0, -48, 8.5, 13);
  addBridge(0, 68.5, 8.5, 9.5);

  // 4. Chang'an Outer City Walls (長安城牆) with South, East, West, North Gateways
  const wallMat = new THREE.MeshStandardMaterial({
    map: textures.rammedEarth,
    roughness: 0.88,
  });
  const capMat = new THREE.MeshStandardMaterial({
    map: textures.roofTiles,
    roughness: 0.65,
  });

  // South wall (z = 33) with 9m wide South Gate opening at x = 0
  addWallSegment({ parent: overworldGroup, x: -23.5, z: 33, w: 38, d: 2.6, h: 6.2, material: wallMat, capMaterial: capMat, colliders: colliders.overworld, minimapStructures, eaveBlock: false });
  addWallSegment({ parent: overworldGroup, x: 23.5, z: 33, w: 38, d: 2.6, h: 6.2, material: wallMat, capMaterial: capMat, colliders: colliders.overworld, minimapStructures, eaveBlock: false });
  // South Gate Tower (安門城樓) spanning above the opening — signature landmark visible from spawn!
  const gateTower = buildHanBuilding({
    x: 0,
    z: 33,
    w: 13.5,
    d: 5.2,
    wallH: 4.2,
    roofH: 3.1,
    style: 'palace',
    textures,
    colliders: [], // Elevated on top of the gate arch so player walks freely underneath!
    pillars: [],
    minimapStructures,
    label: '長安南門',
  });
  gateTower.position.y = 5.4;
  overworldGroup.add(gateTower);
  // Gate side bastions
  for (const gx of [-5.6, 5.6]) {
    const bastion = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.8, 4.4), wallMat);
    bastion.position.set(gx, 2.9, 33);
    bastion.castShadow = true;
    overworldGroup.add(bastion);
    colliders.overworld.push({
      minX: gx - 1.3,
      maxX: gx + 1.3,
      minY: 0,
      maxY: 5.8,
      minZ: 30.8,
      maxZ: 35.2,
      climbable: true,
    });
  }

  // North wall (z = -37) with North Gate opening at x = 0
  addWallSegment({ parent: overworldGroup, x: -23.5, z: -37, w: 38, d: 2.6, h: 6.2, material: wallMat, capMaterial: capMat, colliders: colliders.overworld, minimapStructures });
  addWallSegment({ parent: overworldGroup, x: 23.5, z: -37, w: 38, d: 2.6, h: 6.2, material: wallMat, capMaterial: capMat, colliders: colliders.overworld, minimapStructures });
  // West wall (x = -42) with opening at z = 6
  addWallSegment({ parent: overworldGroup, x: -42, z: -17, w: 2.6, d: 39, h: 6.2, material: wallMat, capMaterial: capMat, colliders: colliders.overworld, minimapStructures });
  addWallSegment({ parent: overworldGroup, x: -42, z: 22, w: 2.6, d: 23, h: 6.2, material: wallMat, capMaterial: capMat, colliders: colliders.overworld, minimapStructures });
  // East wall (x = 42) with opening at z = 6
  addWallSegment({ parent: overworldGroup, x: 42, z: -17, w: 2.6, d: 39, h: 6.2, material: wallMat, capMaterial: capMat, colliders: colliders.overworld, minimapStructures });
  addWallSegment({ parent: overworldGroup, x: 42, z: 22, w: 2.6, d: 23, h: 6.2, material: wallMat, capMaterial: capMat, colliders: colliders.overworld, minimapStructures });

  // 5. Imperial Palace Inner Wall (宮牆 at z = -14.5) — climbable at night!
  const palaceWallMat = new THREE.MeshStandardMaterial({ color: 0x8b271e, roughness: 0.7 });
  addWallSegment({
    parent: overworldGroup,
    x: -22,
    z: -14.5,
    w: 36,
    d: 1.6,
    h: 4.4,
    material: palaceWallMat,
    capMaterial: capMat,
    colliders: colliders.overworld,
    minimapStructures,
    climbable: true,
    eaveBlock: false, // Allows night climbing into the palace compound!
    tag: 'palace_wall',
  });
  addWallSegment({
    parent: overworldGroup,
    x: 22,
    z: -14.5,
    w: 36,
    d: 1.6,
    h: 4.4,
    material: palaceWallMat,
    capMaterial: capMat,
    colliders: colliders.overworld,
    minimapStructures,
    climbable: true,
    eaveBlock: false,
    tag: 'palace_wall',
  });

  // 6. Monumental Enterable Palaces inside Palace Compound: 未央宮 (West) & 長樂宮 (East)
  const weiyang = buildHanBuilding({
    x: -14,
    z: -26,
    w: 18,
    d: 11,
    wallH: 5.4,
    roofH: 3.4,
    style: 'palace',
    textures,
    colliders: colliders.overworld,
    pillars: pillars.overworld,
    minimapStructures,
    label: '未央宮',
    hasPorchPillars: true,
  });
  overworldGroup.add(weiyang);

  interactables.push({
    id: 'door_weiyang',
    zone: 'overworld',
    type: 'palace_door',
    targetZone: 'weiyang_interior',
    label: '進入未央宮大殿（按 G）',
    x: -14,
    y: 0,
    z: -19.2,
    radius: 3.4,
  });

  const changle = buildHanBuilding({
    x: 16,
    z: -26,
    w: 16,
    d: 10.5,
    wallH: 5.0,
    roofH: 3.1,
    style: 'palace',
    textures,
    colliders: colliders.overworld,
    pillars: pillars.overworld,
    minimapStructures,
    label: '長樂宮',
    hasPorchPillars: true,
  });
  overworldGroup.add(changle);

  interactables.push({
    id: 'door_changle',
    zone: 'overworld',
    type: 'palace_door',
    targetZone: 'changle_interior',
    label: '進入長樂宮大殿（按 G）',
    x: 16,
    y: 0,
    z: -19.5,
    radius: 3.4,
  });

  // 7. Dense Chang'an Urban Blocks (houses snugly packed right next to roads, no awkward empty voids!)
  // East Residential Row along South-North & East-West roads (includes Player's Home + Stove!)
  const denseHouses: {
    x: number;
    z: number;
    w: number;
    d: number;
    rotY?: number;
    style: 'house' | 'shop' | 'yamen';
    label?: string;
    porch?: boolean;
  }[] = [
    // East of main avenue (road edge x = +4, houses right at x = 8..34, tight spacing!)
    { x: 9.2, z: 26.8, w: 8.6, d: 6.4, style: 'house' },
    { x: 18.2, z: 26.8, w: 8.4, d: 6.4, style: 'house' },
    { x: 27.0, z: 26.8, w: 8.4, d: 6.4, style: 'house' },
    { x: 35.4, z: 26.8, w: 7.4, d: 6.4, style: 'house' },
    // Second east row facing z=20 road (includes player's own 住屋 at x=16, z=13.4!)
    { x: 8.8, z: 13.4, w: 7.4, d: 5.8, style: 'house' },
    { x: 16.8, z: 13.4, w: 8.0, d: 5.8, style: 'house', label: '住屋', porch: true },
    { x: 25.2, z: 13.4, w: 8.0, d: 5.8, style: 'house' },
    { x: 33.4, z: 13.4, w: 7.6, d: 5.8, style: 'house' },
    // North of East-West road (z=6 road edge at z=2.5 -> houses at z=-1.2)
    { x: 9.2, z: -1.6, w: 8.4, d: 6.2, style: 'house' },
    { x: 18.0, z: -1.6, w: 8.4, d: 6.2, style: 'house' },
    { x: 26.8, z: -1.6, w: 8.4, d: 6.2, style: 'house' },
    { x: 35.2, z: -1.6, w: 7.6, d: 6.2, style: 'house' },

    // West side of Chang'an: West Market Shop (西市商店) + Chang'an Yamen (長安縣衙) + tightly packed houses
    { x: -9.2, z: 26.8, w: 8.6, d: 6.4, style: 'house' },
    { x: -18.2, z: 26.8, w: 8.4, d: 6.4, style: 'house' },
    { x: -27.0, z: 26.8, w: 8.4, d: 6.4, style: 'house' },
    { x: -35.4, z: 26.8, w: 7.4, d: 6.4, style: 'house' },
    // Chang'an County Yamen at x = -20, z = 13.4
    { x: -9.2, z: 13.4, w: 8.2, d: 5.8, style: 'house' },
    { x: -20.5, z: 13.0, w: 11.4, d: 6.8, style: 'yamen', label: '長安縣衙', porch: true },
    { x: -32.8, z: 13.4, w: 9.2, d: 5.8, style: 'house' },
    // West Market Shop Row (z = -1.6)
    { x: -9.2, z: -1.6, w: 8.6, d: 6.0, style: 'shop', label: '西市商店', porch: true },
    { x: -18.2, z: -1.6, w: 8.4, d: 6.0, style: 'house' },
    { x: -27.0, z: -1.6, w: 8.4, d: 6.0, style: 'house' },
    { x: -35.2, z: -1.6, w: 7.6, d: 6.0, style: 'house' },
  ];

  for (const h of denseHouses) {
    const b = buildHanBuilding({
      x: h.x,
      z: h.z,
      w: h.w,
      d: h.d,
      wallH: h.style === 'yamen' ? 3.8 : 3.2,
      roofH: h.style === 'yamen' ? 2.4 : 1.9,
      rotY: h.rotY ?? 0,
      style: h.style,
      textures,
      colliders: colliders.overworld,
      pillars: pillars.overworld,
      minimapStructures,
      label: h.label,
      hasPorchPillars: Boolean(h.porch),
    });
    overworldGroup.add(b);
  }

  // Player's Home Cooking Stove right in front of Home courtyard (x=19.8, z=17.4)
  const homeStove = buildCookingStove(19.8, 17.4, textures);
  overworldGroup.add(homeStove);
  interactables.push({
    id: 'stove_home',
    zone: 'overworld',
    type: 'stove',
    label: '使用住屋灶台烹煮（按 G）',
    x: 19.8,
    y: 0,
    z: 17.4,
    radius: 2.8,
    mesh: homeStove,
  });

  // Roadside camp stove in Baling so player can also test cooking outside city
  const balingStove = buildCookingStove(-6.5, 48, textures);
  overworldGroup.add(balingStove);
  interactables.push({
    id: 'stove_baling',
    zone: 'overworld',
    type: 'stove',
    label: '使用野炊灶台烹煮（按 G）',
    x: -6.5,
    y: 0,
    z: 48,
    radius: 2.8,
    mesh: balingStove,
  });

  // West Market Shop interactable
  interactables.push({
    id: 'shop_west_market',
    zone: 'overworld',
    type: 'shop',
    label: '長安西市商店（購鹽、乾糧、水果、薪柴，按 G）',
    x: -9.2,
    y: 0,
    z: 2.6,
    radius: 3.4,
  });

  // 8. Other 4 County Government Offices (官府) for Map Unlock & Teleportation!
  const outerYamens: { regionId: RegionId; name: string; x: number; z: number }[] = [
    { regionId: 'baling', name: '霸陵縣衙', x: 20, z: 52 },
    { regionId: 'duling', name: '杜陵縣衙', x: 62, z: 18 },
    { regionId: 'huaili', name: '槐里縣衙', x: -62, z: 16 },
    { regionId: 'weicheng', name: '渭城縣衙', x: 16, z: -60 },
  ];

  // Chang'an Yamen interactable
  interactables.push({
    id: 'yamen_changan',
    zone: 'overworld',
    type: 'yamen',
    regionId: 'changan',
    label: '拜訪 長安縣衙（解鎖地圖 / 官府傳送 / 領詔令，按 G）',
    x: -20.5,
    y: 0,
    z: 17.4,
    radius: 4.0,
  });

  for (const ym of outerYamens) {
    const b = buildHanBuilding({
      x: ym.x,
      z: ym.z,
      w: 10.5,
      d: 6.5,
      wallH: 3.6,
      roofH: 2.3,
      style: 'yamen',
      textures,
      colliders: colliders.overworld,
      pillars: pillars.overworld,
      minimapStructures,
      label: ym.name,
      hasPorchPillars: true,
    });
    overworldGroup.add(b);

    interactables.push({
      id: `yamen_${ym.regionId}`,
      zone: 'overworld',
      type: 'yamen',
      regionId: ym.regionId,
      label: `拜訪 ${ym.name}（解鎖地圖 / 官府傳送，按 G）`,
      x: ym.x,
      y: groundHeightAt(ym.x, ym.z),
      z: ym.z + 4.4,
      radius: 4.2,
    });
  }

  // 9. Duling Farmland Visual Field Bed
  const farmBed = new THREE.Mesh(
    new THREE.PlaneGeometry(32, 24),
    new THREE.MeshStandardMaterial({
      map: textures.farmSoil,
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  farmBed.rotation.x = -Math.PI / 2;
  farmBed.position.set(63.5, 0.03, -6.5);
  farmBed.receiveShadow = true;
  overworldGroup.add(farmBed);

  // 10. Story & Ambient NPCs in Overworld (cannot be damaged by player attacks!)
  const overworldNpcs: {
    id: string;
    name: string;
    x: number;
    z: number;
    robe: number;
    trim: number;
  }[] = [
    { id: 'npc_elder', name: '里正老伯', x: 14.5, z: 17.4, robe: 0x5c4f41, trim: 0x9b8055 },
    { id: 'npc_magistrate', name: '長安縣丞', x: -17.5, z: 17.6, robe: 0x2c3e50, trim: 0xc49a5c },
    { id: 'npc_zhangqian', name: '張騫', x: -13.2, z: 2.8, robe: 0x3b4d3b, trim: 0xd4a446 },
    { id: 'npc_dongfangshuo', name: '東方朔', x: -4.2, z: -10.5, robe: 0x4c3a5c, trim: 0xe2c786 },
    { id: 'npc_simaxiangru', name: '司馬相如', x: 56, z: 12, robe: 0x435366, trim: 0xd9c298 },
    { id: 'npc_palace_guard', name: '皇宮侍衛', x: 0, z: -13.4, robe: 0x7a1c18, trim: 0xd4a446 },
  ];

  for (const n of overworldNpcs) {
    const fig = buildNpcFigure(n.robe, n.trim);
    const ny = groundHeightAt(n.x, n.z);
    fig.position.set(n.x, ny, n.z);
    overworldGroup.add(fig);
    interactables.push({
      id: n.id,
      zone: 'overworld',
      type: 'npc',
      npcId: n.id,
      label: `與 ${n.name} 對話（按 G）`,
      x: n.x,
      y: ny,
      z: n.z,
      radius: 3.0,
      mesh: fig,
    });
  }

  // 11. Roadside Starting Pickups along Baling Road (player starts with EMPTY bag and gathers from zero!)
  const addGroundPickup = (
    id: string,
    itemId: string,
    label: string,
    x: number,
    z: number,
    count: number,
    color: number,
  ) => {
    const g = new THREE.Group();
    const y = groundHeightAt(x, z);
    g.position.set(x, y, z);

    if (itemId === 'han_sword') {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.04, 1.15),
        new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.25, metalness: 0.85 }),
      );
      blade.position.y = 0.22;
      blade.rotation.y = 0.4;
      g.add(blade);
      const hilt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8),
        new THREE.MeshStandardMaterial({ color: 0xb8860b, roughness: 0.35, metalness: 0.7 }),
      );
      hilt.rotation.x = Math.PI / 2;
      hilt.position.set(-0.24, 0.22, -0.55);
      g.add(hilt);
    } else if (itemId === 'han_bow') {
      const bow = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.04, 8, 16, Math.PI * 1.1),
        new THREE.MeshStandardMaterial({ color: 0x8b4513, roughness: 0.6 }),
      );
      bow.rotation.x = Math.PI / 2;
      bow.position.y = 0.22;
      g.add(bow);
    } else {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.32, 0.45),
        new THREE.MeshStandardMaterial({ color, roughness: 0.7 }),
      );
      crate.position.y = 0.16;
      g.add(crate);
    }

    // Subtle golden glow ring on ground so player spots starting gear easily
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.56, 20),
      new THREE.MeshBasicMaterial({
        color: 0xf4c553,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(ring);

    overworldGroup.add(g);
    interactables.push({
      id,
      zone: 'overworld',
      type: 'loot',
      itemId,
      count,
      label: `拾取 ${label}（按 G）`,
      x,
      y,
      z,
      radius: 2.5,
      mesh: g,
    });
  };

  // Placed right along the southern road outside Chang'an gate where player spawns (z = 60 facing North)
  addGroundPickup('pickup_start_sword', 'han_sword', '漢環首劍', 2.4, 55.5, 1, 0xcbd5e1);
  addGroundPickup('pickup_start_bow', 'han_bow', '長安角弓', -2.4, 52.0, 1, 0xb45309);
  addGroundPickup('pickup_start_wood', 'firewood', '薪柴 ×4', 3.4, 46.5, 4, 0x92400e);
  addGroundPickup('pickup_start_ration', 'ration', '行軍乾糧 ×3', -3.2, 43.0, 3, 0xd6b588);

  // 12. Harvestable Wood Trees & Fruit Trees outside Chang'an (multi-part composite trees!)
  const trunkMat = new THREE.MeshStandardMaterial({ map: textures.woodGrain, roughness: 0.88 });
  const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x365b33, roughness: 0.8 });
  const fruitLeafMat = new THREE.MeshStandardMaterial({ color: 0x4b7738, roughness: 0.76 });
  const fruitMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.35 });

  const treeCoords: { x: number; z: number; isFruit: boolean }[] = [
    // Baling roadside & groves
    { x: -8.5, z: 58, isFruit: false },
    { x: 9.5, z: 56, isFruit: true },
    { x: -13, z: 46, isFruit: true },
    { x: 12, z: 44, isFruit: false },
    { x: -18, z: 54, isFruit: false },
    { x: 24, z: 42, isFruit: true },
    { x: -24, z: 42, isFruit: false },
    { x: 14, z: 76, isFruit: true },
    { x: -15, z: 77, isFruit: false },
    // Huaili mountain forest
    { x: -54, z: 26, isFruit: false },
    { x: -64, z: 32, isFruit: false },
    { x: -72, z: 12, isFruit: true },
    { x: -58, z: -8, isFruit: false },
    { x: -76, z: -14, isFruit: false },
    { x: -68, z: -26, isFruit: true },
    // Duling & Weicheng trees
    { x: 52, z: 28, isFruit: true },
    { x: 74, z: 24, isFruit: false },
    { x: 80, z: -18, isFruit: true },
    { x: -16, z: -62, isFruit: false },
    { x: 28, z: -66, isFruit: true },
    { x: -32, z: -72, isFruit: false },
  ];

  treeCoords.forEach((tc, idx) => {
    const g = new THREE.Group();
    const ty = groundHeightAt(tc.x, tc.z);
    g.position.set(tc.x, ty, tc.z);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 2.8, 8), trunkMat);
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    g.add(trunk);

    if (tc.isFruit) {
      const clusters: [number, number, number, number][] = [
        [0, 3.25, 0, 1.3],
        [-0.85, 2.95, 0.45, 0.95],
        [0.85, 3.0, -0.35, 1.0],
        [0.15, 3.85, 0.2, 0.88],
      ];
      for (const [cx, cy, cz, cr] of clusters) {
        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 0), fruitLeafMat);
        crown.position.set(cx, cy, cz);
        crown.castShadow = true;
        g.add(crown);
      }
      for (let f = 0; f < 6; f++) {
        const ang = (f / 6) * Math.PI * 2;
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), fruitMat);
        fruit.position.set(Math.cos(ang) * 1.38, 2.7 + (f % 2) * 0.55, Math.sin(ang) * 1.38);
        g.add(fruit);
      }
    } else {
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.4, 8), pineLeafMat);
      c1.position.y = 3.0;
      c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.0, 8), pineLeafMat);
      c2.position.y = 4.3;
      c2.castShadow = true;
      g.add(c1, c2);
    }

    overworldGroup.add(g);
    foliageMeshes.push(g);
    pillars.overworld.push({ x: tc.x, z: tc.z, radius: 0.45, minY: ty, maxY: ty + 3 });

    interactables.push({
      id: `tree_${idx}`,
      zone: 'overworld',
      type: tc.isFruit ? 'fruit_tree' : 'tree',
      label: tc.isFruit ? '採摘關中鮮果（按 G）' : '砍伐樹木取得薪柴（按 G）',
      x: tc.x,
      y: ty,
      z: tc.z,
      radius: 2.8,
      mesh: g,
      harvestCooldown: 0,
    });
  });

  // 13. Instanced distant perimeter pines & rocks for rich landscape horizon without draw-call bloat
  const instCount = 72;
  const instTrunkGeo = new THREE.CylinderGeometry(0.3, 0.48, 3.6, 6);
  const instCrownGeo = new THREE.ConeGeometry(2.1, 4.4, 7);
  const instTrunks = new THREE.InstancedMesh(instTrunkGeo, trunkMat, instCount);
  const instCrowns = new THREE.InstancedMesh(instCrownGeo, pineLeafMat, instCount);
  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  for (let i = 0; i < instCount; i++) {
    const ang = (i / instCount) * Math.PI * 2;
    const rad = 88 + (i % 5) * 8;
    const rx = Math.cos(ang) * rad;
    const rz = Math.sin(ang) * rad;
    const ry = groundHeightAt(rx, rz);
    const sc = 0.85 + ((i * 19) % 30) / 100;

    dummy.position.set(rx, ry + 1.8 * sc, rz);
    dummy.scale.set(sc, sc, sc);
    dummy.rotation.y = ang;
    dummy.updateMatrix();
    instTrunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(rx, ry + 4.8 * sc, rz);
    dummy.updateMatrix();
    instCrowns.setMatrixAt(i, dummy.matrix);
    tintColor.setHSL(0.3 + ((i % 5) - 2) * 0.015, 0.32, 0.25 + (i % 4) * 0.03);
    instCrowns.setColorAt(i, tintColor);
  }
  instTrunks.computeBoundingSphere();
  instCrowns.computeBoundingSphere();
  overworldGroup.add(instTrunks, instCrowns);
  foliageMeshes.push(instCrowns);

  // 14. Street Lanterns in Chang'an (glow warmly at night!)
  const lanternPositions: [number, number][] = [
    [-4.8, 28],
    [4.8, 28],
    [-4.8, 12],
    [4.8, 12],
    [-4.8, -6],
    [4.8, -6],
    [-16, 10],
    [16, 10],
  ];
  const postMat = new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.7 });
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffd28a,
    emissive: 0xff8c24,
    emissiveIntensity: 0.2,
    roughness: 0.4,
  });
  lanternPositions.forEach(([lx, lz], i) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 3.2, 8), postMat);
    post.position.set(lx, 1.6, lz);
    overworldGroup.add(post);

    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.55, 8), bulbMat.clone());
    bulb.position.set(lx, 3.2, lz);
    overworldGroup.add(bulb);
    lanternBulbs.push(bulb);

    // Budget <= 4 active unshadowed point lights for night illumination
    if (i < 4) {
      const pt = new THREE.PointLight(0xff9c3b, 0, 22, 1.8);
      pt.position.set(lx, 3.4, lz);
      overworldGroup.add(pt);
      lanternLights.push(pt);
    }
  });

  // 15. Sky Clouds (toggled via Graphics Settings!)
  const cloudGroup = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf5f1e8,
    roughness: 0.95,
    transparent: true,
    opacity: 0.82,
  });
  for (let i = 0; i < 14; i++) {
    const cg = new THREE.Group();
    const ang = (i / 14) * Math.PI * 2;
    const dist = 45 + (i % 3) * 38;
    cg.position.set(Math.cos(ang) * dist, 42 + (i % 4) * 5, Math.sin(ang) * dist);
    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(4 + (p === 1 ? 1.8 : 0), 10, 8), cloudMat);
      puff.scale.set(1.8, 0.55, 1.1);
      puff.position.set((p - 1) * 4.5, (p === 1 ? 0.8 : 0), (p % 2) * 1.2);
      cg.add(puff);
    }
    cloudGroup.add(cg);
  }
  overworldGroup.add(cloudGroup);

  // 16. Build Enterable Palace Interior Scenes!
  const weiyangGroup = buildPalaceInterior({
    zone: 'weiyang_interior',
    title: '未央宮前殿',
    textures,
    colliders: colliders.weiyang_interior,
    pillars: pillars.weiyang_interior,
    interactables,
    npcId: 'npc_emperor_wu',
    npcName: '漢武帝 劉徹',
  });
  weiyangGroup.visible = false;

  const changleGroup = buildPalaceInterior({
    zone: 'changle_interior',
    title: '長樂宮正殿',
    textures,
    colliders: colliders.changle_interior,
    pillars: pillars.changle_interior,
    interactables,
    npcId: 'npc_dowager_dou',
    npcName: '竇太后・輪台史官',
  });
  changleGroup.visible = false;

  // 17. Designer Test World (實驗世界：只有一片很大的綠地與幾片牆)
  const testWorldGroup = new THREE.Group();
  testWorldGroup.visible = false;

  const testGrassTex = textures.grassGround.clone();
  testGrassTex.needsUpdate = true;
  testGrassTex.repeat.set(36, 36);
  const testFieldGeo = new THREE.PlaneGeometry(260, 260, 1, 1);
  testFieldGeo.rotateX(-Math.PI / 2);
  const testFieldMat = new THREE.MeshStandardMaterial({
    map: testGrassTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const testFieldMesh = new THREE.Mesh(testFieldGeo, testFieldMat);
  testFieldMesh.receiveShadow = true;
  testWorldGroup.add(testFieldMesh);

  // Several test walls for collision, climbing (C), eave-blocking, and combat cover testing
  const testWalls: { x: number; z: number; w: number; d: number; h: number; eaveBlock: boolean; palaceStyle?: boolean }[] = [
    // North wall directly ahead of spawn (climbable over top!)
    { x: 0, z: -12, w: 18, d: 2.2, h: 4.4, eaveBlock: false },
    // West palace-style wall with overhanging eaves (blocks climbing past top!)
    { x: -16, z: 0, w: 2.2, d: 16, h: 4.5, eaveBlock: true, palaceStyle: true },
    // East tall rammed-earth wall (climbable)
    { x: 16, z: 0, w: 2.2, d: 14, h: 5.4, eaveBlock: false },
    // South-East low cover wall
    { x: 10, z: 22, w: 10, d: 1.8, h: 2.4, eaveBlock: false },
    // North-West wing wall
    { x: -12, z: -24, w: 12, d: 2.0, h: 3.8, eaveBlock: false },
  ];

  for (const tw of testWalls) {
    addWallSegment({
      parent: testWorldGroup,
      x: tw.x,
      z: tw.z,
      w: tw.w,
      d: tw.d,
      h: tw.h,
      material: tw.palaceStyle ? palaceWallMat : wallMat,
      capMaterial: capMat,
      colliders: colliders.test_world,
      minimapStructures: testWorldMinimapStructures,
      climbable: true,
      eaveBlock: tw.eaveBlock,
      tag: tw.palaceStyle ? 'palace_wall' : 'wall',
      baseYOverride: 0,
    });
  }

  const testWorldBuiltGroup = new THREE.Group();
  testWorldGroup.add(testWorldBuiltGroup);

  const testWorldBaseColliderCount = colliders.test_world.length;
  const testWorldBasePillarCount = pillars.test_world.length;
  const testWorldBaseMinimapCount = testWorldMinimapStructures.length;

  return {
    overworldGroup,
    weiyangGroup,
    changleGroup,
    testWorldGroup,
    testWorldBuiltGroup,
    colliders,
    pillars,
    waterZones,
    waterMeshes,
    testWorldWaterZones: [],
    testWorldWaterMeshes: [],
    interactables,
    lanternLights,
    lanternBulbs,
    testWorldLanternLights: [],
    testWorldLanternBulbs: [],
    testWorldBaseColliderCount,
    testWorldBasePillarCount,
    testWorldBaseMinimapCount,
    cloudGroup,
    foliageMeshes,
    minimapStructures,
    testWorldMinimapStructures,
  };
}

let testBuildSeq = 0;

/**
 * Unconditionally builds any normal-game structure inside the Test World at (x, z).
 */
export function buildStructureInTestWorld(
  world: BuiltWorldData,
  textures: ProceduralTexturePack,
  structureId: string,
  x: number,
  z: number,
  yaw = 0,
): { ok: boolean; label: string } {
  const parent = world.testWorldBuiltGroup;
  const colliders = world.colliders.test_world;
  const pillars = world.pillars.test_world;
  const minimap = world.testWorldMinimapStructures;
  const seq = ++testBuildSeq;

  const snapRot = Math.round(yaw / (Math.PI * 0.5)) * (Math.PI * 0.5);
  const rotated90 = Math.abs(Math.sin(snapRot)) > 0.7;

  const wallMat = new THREE.MeshStandardMaterial({ map: textures.rammedEarth, roughness: 0.88 });
  const palaceWallMat = new THREE.MeshStandardMaterial({ color: 0x8b271e, roughness: 0.7 });
  const capMat = new THREE.MeshStandardMaterial({ map: textures.roofTiles, roughness: 0.65 });

  const addTree = (tx: number, tz: number, isFruit: boolean) => {
    const g = new THREE.Group();
    g.position.set(tx, 0, tz);
    const trunkMat = new THREE.MeshStandardMaterial({ map: textures.woodGrain, roughness: 0.88 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 2.8, 8), trunkMat);
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    g.add(trunk);

    if (isFruit) {
      const fruitLeafMat = new THREE.MeshStandardMaterial({ color: 0x4b7738, roughness: 0.76 });
      const fruitMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.35 });
      const clusters: [number, number, number, number][] = [
        [0, 3.25, 0, 1.3],
        [-0.85, 2.95, 0.45, 0.95],
        [0.85, 3.0, -0.35, 1.0],
        [0.15, 3.85, 0.2, 0.88],
      ];
      for (const [cx, cy, cz, cr] of clusters) {
        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(cr, 0), fruitLeafMat);
        crown.position.set(cx, cy, cz);
        crown.castShadow = true;
        g.add(crown);
      }
      for (let f = 0; f < 6; f++) {
        const ang = (f / 6) * Math.PI * 2;
        const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), fruitMat);
        fruit.position.set(Math.cos(ang) * 1.38, 2.7 + (f % 2) * 0.55, Math.sin(ang) * 1.38);
        g.add(fruit);
      }
    } else {
      const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x365b33, roughness: 0.8 });
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.75, 2.4, 8), pineLeafMat);
      c1.position.y = 3.0;
      c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.0, 8), pineLeafMat);
      c2.position.y = 4.3;
      c2.castShadow = true;
      g.add(c1, c2);
    }

    parent.add(g);
    pillars.push({ x: tx, z: tz, radius: 0.45, minY: 0, maxY: 3 });
    minimap.push({ x: tx, z: tz, w: 1.8, d: 1.8, color: isFruit ? '#4d7c0f' : '#15803d' });
    world.interactables.push({
      id: `test_tree_${seq}_${Math.round(tx)}_${Math.round(tz)}`,
      zone: 'test_world',
      type: isFruit ? 'fruit_tree' : 'tree',
      label: isFruit ? '採摘關中鮮果（按 G）' : '砍伐樹木取得薪柴（按 G）',
      x: tx,
      y: 0,
      z: tz,
      radius: 2.8,
      mesh: g,
      harvestCooldown: 0,
    });
  };

  const addLantern = (lx: number, lz: number, withLight: boolean) => {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.7 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffd28a,
      emissive: 0xff8c24,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 3.2, 8), postMat);
    post.position.set(lx, 1.6, lz);
    parent.add(post);

    const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.55, 8), bulbMat);
    bulb.position.set(lx, 3.2, lz);
    parent.add(bulb);
    world.testWorldLanternBulbs.push(bulb);

    if (withLight && world.testWorldLanternLights.length < 4) {
      const pt = new THREE.PointLight(0xff9c3b, 0, 22, 1.8);
      pt.position.set(lx, 3.4, lz);
      parent.add(pt);
      world.testWorldLanternLights.push(pt);
    }
    minimap.push({ x: lx, z: lz, w: 0.9, d: 0.9, color: '#fbbf24' });
  };

  const addGateTower = (gx: number, gz: number) => {
    const gateTower = buildHanBuilding({
      x: gx,
      z: gz,
      w: 13.5,
      d: 5.2,
      wallH: 4.2,
      roofH: 3.1,
      style: 'palace',
      textures,
      colliders: [],
      pillars: [],
      minimapStructures: minimap,
      label: '長安南門',
      baseYOverride: 0,
    });
    gateTower.position.y = 5.4;
    parent.add(gateTower);
    for (const bx of [-5.6, 5.6]) {
      const bastion = new THREE.Mesh(new THREE.BoxGeometry(2.6, 5.8, 4.4), wallMat);
      bastion.position.set(gx + bx, 2.9, gz);
      bastion.castShadow = true;
      parent.add(bastion);
      colliders.push({
        minX: gx + bx - 1.3,
        maxX: gx + bx + 1.3,
        minY: 0,
        maxY: 5.8,
        minZ: gz - 2.2,
        maxZ: gz + 2.2,
        climbable: true,
      });
    }
  };

  if (structureId === 'tree_pine') {
    addTree(x, z, false);
    return { ok: true, label: '關中松樹' };
  }

  if (structureId === 'tree_fruit') {
    addTree(x, z, true);
    return { ok: true, label: '關中果樹' };
  }

  if (structureId === 'lantern') {
    addLantern(x, z, true);
    return { ok: true, label: '長安街燈' };
  }

  if (structureId === 'stove') {
    const st = buildCookingStove(x, z, textures, 0);
    parent.add(st);
    colliders.push({
      minX: x - 0.85,
      maxX: x + 0.85,
      minY: 0,
      maxY: 1.0,
      minZ: z - 0.6,
      maxZ: z + 0.6,
      climbable: false,
    });
    minimap.push({ x, z, w: 1.8, d: 1.3, color: '#ea580c' });
    world.interactables.push({
      id: `test_stove_${seq}`,
      zone: 'test_world',
      type: 'stove',
      label: '使用漢式灶台烹煮（按 G）',
      x,
      y: 0,
      z,
      radius: 2.8,
      mesh: st,
    });
    return { ok: true, label: '漢式灶台' };
  }

  if (structureId === 'city_wall') {
    addWallSegment({
      parent,
      x,
      z,
      w: rotated90 ? 2.6 : 16,
      d: rotated90 ? 16 : 2.6,
      h: 6.2,
      material: wallMat,
      capMaterial: capMat,
      colliders,
      minimapStructures: minimap,
      climbable: true,
      eaveBlock: false,
      tag: 'wall',
      baseYOverride: 0,
    });
    return { ok: true, label: '長安城牆段' };
  }

  if (structureId === 'palace_wall') {
    addWallSegment({
      parent,
      x,
      z,
      w: rotated90 ? 1.6 : 16,
      d: rotated90 ? 16 : 1.6,
      h: 4.4,
      material: palaceWallMat,
      capMaterial: capMat,
      colliders,
      minimapStructures: minimap,
      climbable: true,
      eaveBlock: false,
      tag: 'palace_wall',
      baseYOverride: 0,
    });
    return { ok: true, label: '皇宮朱牆段' };
  }

  if (structureId === 'house') {
    const b = buildHanBuilding({
      x,
      z,
      w: 8.4,
      d: 6.2,
      wallH: 3.2,
      roofH: 1.9,
      rotY: snapRot,
      style: 'house',
      textures,
      colliders,
      pillars,
      minimapStructures: minimap,
      label: '長安民宅',
      baseYOverride: 0,
    });
    parent.add(b);
    return { ok: true, label: '長安民宅' };
  }

  if (structureId === 'shop') {
    const b = buildHanBuilding({
      x,
      z,
      w: 8.6,
      d: 6.0,
      wallH: 3.3,
      roofH: 2.0,
      rotY: snapRot,
      style: 'shop',
      textures,
      colliders,
      pillars,
      minimapStructures: minimap,
      label: '西市商店',
      hasPorchPillars: true,
      baseYOverride: 0,
    });
    parent.add(b);
    const doorOff = 4.2;
    const dx = Math.sin(snapRot) * doorOff;
    const dz = Math.cos(snapRot) * doorOff;
    world.interactables.push({
      id: `test_shop_${seq}`,
      zone: 'test_world',
      type: 'shop',
      label: '長安西市商店（按 G 開啟）',
      x: x + dx,
      y: 0,
      z: z + dz,
      radius: 3.4,
    });
    return { ok: true, label: '西市商店' };
  }

  if (structureId === 'yamen') {
    const b = buildHanBuilding({
      x,
      z,
      w: 11.0,
      d: 6.6,
      wallH: 3.8,
      roofH: 2.4,
      rotY: snapRot,
      style: 'yamen',
      textures,
      colliders,
      pillars,
      minimapStructures: minimap,
      label: '縣衙官府',
      hasPorchPillars: true,
      baseYOverride: 0,
    });
    parent.add(b);
    return { ok: true, label: '縣衙官府' };
  }

  if (structureId === 'palace_weiyang' || structureId === 'palace_changle') {
    const isWeiyang = structureId === 'palace_weiyang';
    const b = buildHanBuilding({
      x,
      z,
      w: isWeiyang ? 18 : 16,
      d: isWeiyang ? 11 : 10.5,
      wallH: isWeiyang ? 5.4 : 5.0,
      roofH: isWeiyang ? 3.4 : 3.1,
      style: 'palace',
      textures,
      colliders,
      pillars,
      minimapStructures: minimap,
      label: isWeiyang ? '未央宮' : '長樂宮',
      hasPorchPillars: true,
      baseYOverride: 0,
    });
    parent.add(b);
    world.interactables.push({
      id: `test_palace_${seq}`,
      zone: 'test_world',
      type: 'palace_door',
      targetZone: isWeiyang ? 'weiyang_interior' : 'changle_interior',
      label: isWeiyang ? '進入未央宮大殿（按 G）' : '進入長樂宮大殿（按 G）',
      x,
      y: 0,
      z: z + (isWeiyang ? 6.8 : 6.5),
      radius: 3.4,
    });
    return { ok: true, label: isWeiyang ? '未央宮大殿' : '長樂宮大殿' };
  }

  if (structureId === 'gate_tower') {
    addGateTower(x, z);
    return { ok: true, label: '長安南門城樓' };
  }

  if (structureId === 'bridge_stream') {
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x2c6f82,
      roughness: 0.16,
      metalness: 0.22,
      transparent: true,
      opacity: 0.84,
    });
    const streamW = 30;
    const streamD = 8.5;
    const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(streamW, streamD), waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(x, 0.05, z);
    parent.add(waterMesh);
    world.testWorldWaterMeshes.push(waterMesh);
    world.testWorldWaterZones.push({
      minX: x - streamW / 2,
      maxX: x + streamW / 2,
      minZ: z - streamD / 2,
      maxZ: z + streamD / 2,
      surfaceY: 0.55,
    });

    const bridgeMat = new THREE.MeshStandardMaterial({ map: textures.stoneRoad, roughness: 0.82 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.45, streamD + 1.2), bridgeMat);
    deck.position.set(x, 0.65, z);
    deck.receiveShadow = true;
    deck.castShadow = true;
    parent.add(deck);
    for (const sx of [-3.35, 3.35]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, streamD + 1.2), bridgeMat);
      rail.position.set(x + sx, 1.25, z);
      parent.add(rail);
    }
    colliders.push({
      minX: x - 3.6,
      maxX: x + 3.6,
      minY: 0,
      maxY: 0.88,
      minZ: z - (streamD + 1.2) / 2,
      maxZ: z + (streamD + 1.2) / 2,
      climbable: false,
      tag: 'bridge',
    });
    minimap.push({ x, z, w: streamW, d: streamD, color: '#255c70' });
    minimap.push({ x, z, w: 7.2, d: streamD + 1.2, color: '#b8a990' });
    return { ok: true, label: '石拱橋與溪流' };
  }

  if (structureId === 'changan_city') {
    const cx = THREE.MathUtils.clamp(x, -68, 68);
    const cz = THREE.MathUtils.clamp(z, -72, 72);

    const addRoad = (rx: number, rz: number, w: number, d: number) => {
      const roadTex = textures.stoneRoad.clone();
      roadTex.needsUpdate = true;
      roadTex.repeat.set(Math.max(1, w / 4), Math.max(1, d / 4));
      const mat = new THREE.MeshStandardMaterial({
        map: roadTex,
        bumpMap: textures.stoneBump,
        bumpScale: 0.04,
        roughness: 0.85,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(cx + rx, 0.04, cz + rz);
      m.receiveShadow = true;
      parent.add(m);
      minimap.push({ x: cx + rx, z: cz + rz, w, d, color: '#9c8b73' });
    };

    // Roads inside Chang'an
    addRoad(0, -2, 8, 74);
    addRoad(0, 6, 84, 7);
    addRoad(0, 20, 74, 5.5);
    addRoad(0, -10, 52, 9);

    // Outer Chang'an City Walls + South Gate Tower
    addWallSegment({ parent, x: cx - 23.5, z: cz + 33, w: 38, d: 2.6, h: 6.2, material: wallMat, capMaterial: capMat, colliders, minimapStructures: minimap, baseYOverride: 0 });
    addWallSegment({ parent, x: cx + 23.5, z: cz + 33, w: 38, d: 2.6, h: 6.2, material: wallMat, capMaterial: capMat, colliders, minimapStructures: minimap, baseYOverride: 0 });
    addGateTower(cx, cz + 33);

    addWallSegment({ parent, x: cx - 23.5, z: cz - 37, w: 38, d: 2.6, h: 6.2, material: wallMat, capMaterial: capMat, colliders, minimapStructures: minimap, baseYOverride: 0 });
    addWallSegment({ parent, x: cx + 23.5, z: cz - 37, w: 38, d: 2.6, h: 6.2, material: wallMat, capMaterial: capMat, colliders, minimapStructures: minimap, baseYOverride: 0 });
    addWallSegment({ parent, x: cx - 42, z: cz - 17, w: 2.6, d: 39, h: 6.2, material: wallMat, capMaterial: capMat, colliders, minimapStructures: minimap, baseYOverride: 0 });
    addWallSegment({ parent, x: cx - 42, z: cz + 22, w: 2.6, d: 23, h: 6.2, material: wallMat, capMaterial: capMat, colliders, minimapStructures: minimap, baseYOverride: 0 });
    addWallSegment({ parent, x: cx + 42, z: cz - 17, w: 2.6, d: 39, h: 6.2, material: wallMat, capMaterial: capMat, colliders, minimapStructures: minimap, baseYOverride: 0 });
    addWallSegment({ parent, x: cx + 42, z: cz + 22, w: 2.6, d: 23, h: 6.2, material: wallMat, capMaterial: capMat, colliders, minimapStructures: minimap, baseYOverride: 0 });

    // Palace Inner Walls
    addWallSegment({ parent, x: cx - 22, z: cz - 14.5, w: 36, d: 1.6, h: 4.4, material: palaceWallMat, capMaterial: capMat, colliders, minimapStructures: minimap, climbable: true, eaveBlock: false, tag: 'palace_wall', baseYOverride: 0 });
    addWallSegment({ parent, x: cx + 22, z: cz - 14.5, w: 36, d: 1.6, h: 4.4, material: palaceWallMat, capMaterial: capMat, colliders, minimapStructures: minimap, climbable: true, eaveBlock: false, tag: 'palace_wall', baseYOverride: 0 });

    // Weiyang & Changle Palaces
    parent.add(buildHanBuilding({
      x: cx - 14,
      z: cz - 26,
      w: 18,
      d: 11,
      wallH: 5.4,
      roofH: 3.4,
      style: 'palace',
      textures,
      colliders,
      pillars,
      minimapStructures: minimap,
      label: '未央宮',
      hasPorchPillars: true,
      baseYOverride: 0,
    }));
    world.interactables.push({
      id: `test_city_weiyang_${seq}`,
      zone: 'test_world',
      type: 'palace_door',
      targetZone: 'weiyang_interior',
      label: '進入未央宮大殿（按 G）',
      x: cx - 14,
      y: 0,
      z: cz - 19.2,
      radius: 3.4,
    });

    parent.add(buildHanBuilding({
      x: cx + 16,
      z: cz - 26,
      w: 16,
      d: 10.5,
      wallH: 5.0,
      roofH: 3.1,
      style: 'palace',
      textures,
      colliders,
      pillars,
      minimapStructures: minimap,
      label: '長樂宮',
      hasPorchPillars: true,
      baseYOverride: 0,
    }));
    world.interactables.push({
      id: `test_city_changle_${seq}`,
      zone: 'test_world',
      type: 'palace_door',
      targetZone: 'changle_interior',
      label: '進入長樂宮大殿（按 G）',
      x: cx + 16,
      y: 0,
      z: cz - 19.5,
      radius: 3.4,
    });

    // Chang'an Urban Blocks
    const cityBlocks: { x: number; z: number; w: number; d: number; style: 'house' | 'shop' | 'yamen'; label?: string; porch?: boolean }[] = [
      { x: 9.2, z: 26.8, w: 8.6, d: 6.4, style: 'house' },
      { x: 18.2, z: 26.8, w: 8.4, d: 6.4, style: 'house' },
      { x: 27.0, z: 26.8, w: 8.4, d: 6.4, style: 'house' },
      { x: 35.4, z: 26.8, w: 7.4, d: 6.4, style: 'house' },
      { x: 8.8, z: 13.4, w: 7.4, d: 5.8, style: 'house' },
      { x: 16.8, z: 13.4, w: 8.0, d: 5.8, style: 'house', label: '住屋', porch: true },
      { x: 25.2, z: 13.4, w: 8.0, d: 5.8, style: 'house' },
      { x: 33.4, z: 13.4, w: 7.6, d: 5.8, style: 'house' },
      { x: 9.2, z: -1.6, w: 8.4, d: 6.2, style: 'house' },
      { x: 18.0, z: -1.6, w: 8.4, d: 6.2, style: 'house' },
      { x: 26.8, z: -1.6, w: 8.4, d: 6.2, style: 'house' },
      { x: 35.2, z: -1.6, w: 7.6, d: 6.2, style: 'house' },
      { x: -9.2, z: 26.8, w: 8.6, d: 6.4, style: 'house' },
      { x: -18.2, z: 26.8, w: 8.4, d: 6.4, style: 'house' },
      { x: -27.0, z: 26.8, w: 8.4, d: 6.4, style: 'house' },
      { x: -35.4, z: 26.8, w: 7.4, d: 6.4, style: 'house' },
      { x: -9.2, z: 13.4, w: 8.2, d: 5.8, style: 'house' },
      { x: -20.5, z: 13.0, w: 11.4, d: 6.8, style: 'yamen', label: '長安縣衙', porch: true },
      { x: -32.8, z: 13.4, w: 9.2, d: 5.8, style: 'house' },
      { x: -9.2, z: -1.6, w: 8.6, d: 6.0, style: 'shop', label: '西市商店', porch: true },
      { x: -18.2, z: -1.6, w: 8.4, d: 6.0, style: 'house' },
      { x: -27.0, z: -1.6, w: 8.4, d: 6.0, style: 'house' },
      { x: -35.2, z: -1.6, w: 7.6, d: 6.0, style: 'house' },
    ];
    for (const h of cityBlocks) {
      parent.add(buildHanBuilding({
        x: cx + h.x,
        z: cz + h.z,
        w: h.w,
        d: h.d,
        wallH: h.style === 'yamen' ? 3.8 : 3.2,
        roofH: h.style === 'yamen' ? 2.4 : 1.9,
        style: h.style,
        textures,
        colliders,
        pillars,
        minimapStructures: minimap,
        label: h.label,
        hasPorchPillars: Boolean(h.porch),
        baseYOverride: 0,
      }));
    }

    // Home Stove & Shop interactables inside built city
    const stove = buildCookingStove(cx + 19.8, cz + 17.4, textures, 0);
    parent.add(stove);
    world.interactables.push({
      id: `test_city_stove_${seq}`,
      zone: 'test_world',
      type: 'stove',
      label: '使用住屋灶台烹煮（按 G）',
      x: cx + 19.8,
      y: 0,
      z: cz + 17.4,
      radius: 2.8,
      mesh: stove,
    });
    world.interactables.push({
      id: `test_city_shop_${seq}`,
      zone: 'test_world',
      type: 'shop',
      label: '長安西市商店（按 G 開啟）',
      x: cx - 9.2,
      y: 0,
      z: cz + 2.6,
      radius: 3.4,
    });

    // Street lanterns along main avenues
    const cityLanterns: [number, number][] = [
      [-4.8, 28],
      [4.8, 28],
      [-4.8, 12],
      [4.8, 12],
      [-4.8, -6],
      [4.8, -6],
    ];
    cityLanterns.forEach(([lx, lz], idx) => addLantern(cx + lx, cz + lz, idx < 2));

    return { ok: true, label: '長安城（完整城池）' };
  }

  return { ok: false, label: structureId };
}

export function clearBuiltStructuresInTestWorld(world: BuiltWorldData): void {
  while (world.testWorldBuiltGroup.children.length > 0) {
    world.testWorldBuiltGroup.remove(world.testWorldBuiltGroup.children[0]);
  }
  world.colliders.test_world.length = world.testWorldBaseColliderCount;
  world.pillars.test_world.length = world.testWorldBasePillarCount;
  world.testWorldMinimapStructures.length = world.testWorldBaseMinimapCount;
  world.testWorldWaterZones.length = 0;
  world.testWorldWaterMeshes.length = 0;
  world.testWorldLanternLights.length = 0;
  world.testWorldLanternBulbs.length = 0;
  world.interactables = world.interactables.filter(
    (it) => it.zone !== 'test_world' || it.type === 'loot',
  );
}
