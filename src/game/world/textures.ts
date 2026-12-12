import * as THREE from 'three';

export interface ProceduralTexturePack {
  stoneRoad: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  rammedEarth: THREE.CanvasTexture;
  roofTiles: THREE.CanvasTexture;
  plasterWall: THREE.CanvasTexture;
  woodGrain: THREE.CanvasTexture;
  grassGround: THREE.CanvasTexture;
  farmSoil: THREE.CanvasTexture;
  palaceFloor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const all: THREE.CanvasTexture[] = [];

  // 1. Stone flagstone road + bump
  const [roadC, roadCtx] = makeCanvas(256);
  const [roadBumpC, roadBumpCtx] = makeCanvas(256);
  roadCtx.fillStyle = '#7d7568';
  roadCtx.fillRect(0, 0, 256, 256);
  roadBumpCtx.fillStyle = '#2a2a2a';
  roadBumpCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + offset;
      const y = row * 32;
      const shade = 112 + ((row * 17 + col * 31) & 23);
      roadCtx.fillStyle = `rgb(${shade + 10}, ${shade + 4}, ${shade - 6})`;
      roadCtx.fillRect(x + 2, y + 2, 60, 28);
      roadBumpCtx.fillStyle = `rgb(${180 + (shade % 40)}, ${180 + (shade % 40)}, ${180 + (shade % 40)})`;
      roadBumpCtx.fillRect(x + 3, y + 3, 58, 26);
    }
  }
  const stoneRoad = finalizeTexture(roadC, maxAnisotropy, true, 1, 1);
  const stoneBump = finalizeTexture(roadBumpC, maxAnisotropy, false, 1, 1);
  all.push(stoneRoad, stoneBump);

  // 2. Rammed-earth Han city wall (夯土城牆)
  const [earthC, earthCtx] = makeCanvas(256);
  earthCtx.fillStyle = '#8b775c';
  earthCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    const tone = 122 + ((y * 13) % 24);
    earthCtx.fillStyle = `rgb(${tone + 18}, ${tone + 2}, ${tone - 18})`;
    earthCtx.fillRect(0, y, 256, 15);
    earthCtx.fillStyle = 'rgba(42,32,20,0.22)';
    earthCtx.fillRect(0, y + 14, 256, 2);
  }
  for (let i = 0; i < 450; i++) {
    earthCtx.fillStyle = i % 2 === 0 ? 'rgba(65,50,34,0.18)' : 'rgba(215,195,162,0.15)';
    earthCtx.fillRect((i * 53) % 256, (i * 97) % 256, 4, 2);
  }
  const rammedEarth = finalizeTexture(earthC, maxAnisotropy, true, 1, 1);
  all.push(rammedEarth);

  // 3. Han clay grey-slate roof tiles (漢代青灰瓦)
  const [roofC, roofCtx] = makeCanvas(256);
  roofCtx.fillStyle = '#383d44';
  roofCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    const grad = roofCtx.createLinearGradient(x, 0, x + 16, 0);
    grad.addColorStop(0, '#2a2f36');
    grad.addColorStop(0.5, '#525964');
    grad.addColorStop(1, '#262a31');
    roofCtx.fillStyle = grad;
    roofCtx.fillRect(x, 0, 15, 256);
  }
  for (let y = 0; y < 256; y += 24) {
    roofCtx.fillStyle = 'rgba(15,18,22,0.48)';
    roofCtx.fillRect(0, y, 256, 3);
  }
  const roofTiles = finalizeTexture(roofC, maxAnisotropy, true, 1, 1);
  all.push(roofTiles);

  // 4. Whitewashed plaster + timber frame house wall
  const [plasterC, plasterCtx] = makeCanvas(256);
  plasterCtx.fillStyle = '#ded4c2';
  plasterCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 360; i++) {
    plasterCtx.fillStyle = i % 2 === 0 ? 'rgba(130,115,96,0.1)' : 'rgba(255,250,240,0.14)';
    plasterCtx.fillRect((i * 71) % 256, (i * 43) % 256, 8, 6);
  }
  // Base stone plinth + timber beams
  plasterCtx.fillStyle = '#6c665d';
  plasterCtx.fillRect(0, 212, 256, 44);
  plasterCtx.fillStyle = '#5c3420';
  plasterCtx.fillRect(0, 0, 256, 16);
  plasterCtx.fillRect(0, 120, 256, 12);
  plasterCtx.fillRect(0, 0, 14, 256);
  plasterCtx.fillRect(242, 0, 14, 256);
  const plasterWall = finalizeTexture(plasterC, maxAnisotropy, true, 1, 1);
  all.push(plasterWall);

  // 5. Lacquered dark timber wood grain
  const [woodC, woodCtx] = makeCanvas(256);
  woodCtx.fillStyle = '#6b3b23';
  woodCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 4) {
    const v = 90 + ((x * 23) % 24);
    woodCtx.fillStyle = `rgb(${v + 12}, ${Math.floor(v * 0.56)}, ${Math.floor(v * 0.34)})`;
    woodCtx.fillRect(x, 0, 3, 256);
  }
  const woodGrain = finalizeTexture(woodC, maxAnisotropy, true, 1, 1);
  all.push(woodGrain);

  // 6. Guanzhong plains grass & earth ground (organic seeded mottling, zero diagonal tiling)
  const [grassC, grassCtx] = makeCanvas(256);
  grassCtx.fillStyle = '#5c7442';
  grassCtx.fillRect(0, 0, 256, 256);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 180; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 8 + rand() * 20;
    grassCtx.fillStyle =
      i % 3 === 0
        ? 'rgba(74, 102, 48, 0.22)'
        : i % 3 === 1
          ? 'rgba(116, 134, 72, 0.2)'
          : 'rgba(128, 114, 74, 0.16)';
    grassCtx.beginPath();
    grassCtx.arc(x, y, r, 0, Math.PI * 2);
    grassCtx.fill();
  }
  for (let i = 0; i < 1400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    grassCtx.fillStyle =
      i % 2 === 0 ? 'rgba(62, 86, 40, 0.35)' : 'rgba(136, 154, 88, 0.28)';
    grassCtx.fillRect(x, y, 2, 4 + rand() * 4);
  }
  const grassGround = finalizeTexture(grassC, maxAnisotropy, true, 18, 18);
  all.push(grassGround);

  // 7. Furrowed farmland soil
  const [soilC, soilCtx] = makeCanvas(256);
  soilCtx.fillStyle = '#5d432c';
  soilCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 18) {
    soilCtx.fillStyle = '#47311e';
    soilCtx.fillRect(0, y, 256, 6);
    soilCtx.fillStyle = '#705338';
    soilCtx.fillRect(0, y + 6, 256, 6);
  }
  const farmSoil = finalizeTexture(soilC, maxAnisotropy, true, 6, 6);
  all.push(farmSoil);

  // 8. Imperial palace patterned stone floor
  const [palC, palCtx] = makeCanvas(256);
  palCtx.fillStyle = '#5e564d';
  palCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      palCtx.fillStyle = (x + y) % 128 === 0 ? '#746a5e' : '#655c52';
      palCtx.fillRect(x + 2, y + 2, 60, 60);
      palCtx.strokeStyle = 'rgba(205, 168, 96, 0.28)';
      palCtx.strokeRect(x + 8, y + 8, 48, 48);
    }
  }
  const palaceFloor = finalizeTexture(palC, maxAnisotropy, true, 6, 8);
  all.push(palaceFloor);

  // 9. Soft radial contact shadow disc
  const [shC, shCtx] = makeCanvas(128);
  const rad = shCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  rad.addColorStop(0, 'rgba(0,0,0,0.52)');
  rad.addColorStop(0.6, 'rgba(0,0,0,0.22)');
  rad.addColorStop(1, 'rgba(0,0,0,0)');
  shCtx.fillStyle = rad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeTexture(shC, maxAnisotropy, true, 1, 1);
  all.push(contactShadow);

  return {
    stoneRoad,
    stoneBump,
    rammedEarth,
    roofTiles,
    plasterWall,
    woodGrain,
    grassGround,
    farmSoil,
    palaceFloor,
    contactShadow,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
