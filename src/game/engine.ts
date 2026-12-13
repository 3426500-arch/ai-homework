import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HanAudioEngine } from './audio';
import {
  activateSkill,
  applyIncomingPhysicalDamage,
  createCombatant,
  getEffectiveSlowTier,
  getOutgoingDamageMultiplier,
  hasStatus,
  resolveWeaponStrike,
  tickCombatantStatuses,
  tickSkillCooldowns,
  type CombatantState,
} from './combatRules';
import {
  createInitialCropPlots,
  createInitialQuests,
  DAY_DURATION_SECONDS,
  DEFAULT_AUDIO,
  DEFAULT_GRAPHICS,
  DEFAULT_KEY_BINDINGS,
  ELEMENT_ORDER,
  ELEMENTS,
  INVENTORY_SIZE,
  ITEMS,
  MAX_HP,
  REGIONS,
  STRUCTURE_CATALOG,
  TIME_DIAL_COOLDOWN_SEC,
} from './data';
import {
  addItemToInventory,
  applyDeathPenalty,
  applySwillFertilizer,
  calculateMoveSpeedMultiplier,
  canTeleportBetweenYamen,
  countItemInInventory,
  dropFromSlot,
  evaluateTheftPenalty,
  generateUid,
  getCropProgress,
  getFoodHealAmount,
  getRegionAtPosition,
  getSwillPenalties,
  isNightHour,
  tickInventorySpoilage,
} from './rules';
import type {
  AudioSettings,
  CropPlotState,
  DialogueState,
  ElementType,
  FriendEntry,
  GameScreen,
  Gender,
  GraphicsSettings,
  HudSnapshot,
  InventorySlot,
  KeyBindings,
  QuestDef,
  RegionId,
  SaveData,
  SceneZone,
  SkillSlot,
} from './types';
import {
  buildPlayerRig,
  spawnWorldActor,
  type ActorKind,
  type ArrowProjectile,
  type PlayerRig,
  type WorldActor,
} from './world/entities';
import { createProceduralTextures, type ProceduralTexturePack } from './world/textures';
import {
  buildStructureInTestWorld,
  buildWesternHanWorld,
  clearBuiltStructuresInTestWorld,
  groundHeightAt,
  type BuiltWorldData,
  type InteractablePoint,
} from './world/worldBuilder';

const SAVE_STORAGE_KEY = 'hanwu_changan_save_v1';

// Pre-allocated scratch math objects (Zero-GC render loop)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _v3Proj = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onInventoryChange: (inv: (InventorySlot | null)[], hotbarIndices: [number, number, number]) => void;
  onQuestsChange: (quests: QuestDef[], navQuestId: string | null) => void;
  onUnlockedRegionsChange: (regions: RegionId[]) => void;
  onOpenStove: () => void;
  onOpenShop: () => void;
  onDialogueChange: (dlg: DialogueState | null) => void;
  onScreenChange: (screen: GameScreen) => void;
  onTogglePanel: (panel: 'backpack' | 'map' | 'menu' | 'quests' | 'elementWheel' | 'pause' | 'designer') => void;
  onElementChange: (el: ElementType) => void;
}

export class HanGameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  public audio = new HanAudioEngine();

  private isSoftwareGl = false;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private dirLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private textures!: ProceduralTexturePack;
  public world!: BuiltWorldData;
  private playerRig!: PlayerRig;
  private decoyGhost!: THREE.Group;

  // Pooled particles & rain
  private particleMesh!: THREE.InstancedMesh;
  private particles: { active: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; maxLife: number; color: THREE.Color }[] = [];
  private particleIdx = 0;
  private rainMesh!: THREE.InstancedMesh;
  private rainDrops: { x: number; y: number; z: number; speed: number }[] = [];

  // Actors, arrows, crop visuals
  private actors: WorldActor[] = [];
  private arrows: ArrowProjectile[] = [];
  private cropMeshes = new Map<string, THREE.Group>();
  private navBeaconMesh!: THREE.Mesh;

  // Loop & timing
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private hudEmitAccum = 0;
  private hitstopTimer = 0;
  private cameraTrauma = 0;
  private swillDotAccum = 0;
  private banditKilledCount = 0;

  // Game State
  public screen: GameScreen = 'title';
  public isTestWorld = false;
  public testPreventDeath = false;
  private testActorSeq = 0;
  private lastTestPalaceReturnPos: [number, number] | null = null;
  public playerName = '漢室游俠兒';
  public playerGender: Gender = '男';
  public uid = generateUid();
  public sceneZone: SceneZone = 'overworld';
  public coins = 0;
  public inventory: (InventorySlot | null)[] = Array(INVENTORY_SIZE).fill(null);
  public hotbarSlotIndices: [number, number, number] = [0, 1, 2];
  public hotbarIndex = 0;
  public unlockedRegions: RegionId[] = [];
  public quests: QuestDef[] = createInitialQuests();
  public activeNavQuestId: string | null = 'q_prologue';
  public hasPalaceDecree = false;
  public nightSealActive = false;
  public stolenCount = 0;
  public stolenItemsLog: string[] = [];
  public cropPlots: CropPlotState[] = createInitialCropPlots(Date.now());
  public friends: FriendEntry[] = [
    { uid: '88412069', name: '衛青副將', online: true, region: '長安縣' },
    { uid: '61904412', name: '霍去病旅帥', online: false, region: '槐里縣' },
  ];
  public coopPlayers = 1;

  // Settings & bindings
  public keyBindings: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  public audioSettings: AudioSettings = { ...DEFAULT_AUDIO };
  public graphicsSettings: GraphicsSettings = { ...DEFAULT_GRAPHICS };

  // Time & weather
  public timeOfDay = 10.5; // Start in crisp late morning
  public targetTimeOfDay: number | null = null;
  public timeDialCooldown = 0;
  public teleportCooldown = 0;
  public isRaining = false;
  private weatherCheckTimer = 60;
  private nightSpawnedForCycle = false;

  // Player physics & combat state
  public playerCombat: CombatantState = createCombatant('player', MAX_HP);
  private px = 0;
  private py = 0;
  private pz = 60; // Spawn on open southern road outside Chang'an facing North toward South Gate!
  private pvx = 0;
  private pvy = 0;
  private pvz = 0;
  private playerYaw = Math.PI; // Facing -Z (North toward Chang'an South Gate!)
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private isSprinting = false;
  private isClimbing = false;
  private isSwimming = false;
  private isFlying = false;
  private walkCycleDist = 0;
  private swordSwingTimer = 0;
  private isDrawingBow = false;
  private bowCharge = 0;
  private activeElement: ElementType = 'metal';
  private primedSkill: SkillSlot | null = null;
  private cooldowns: Record<SkillSlot, number> = { normal: 0, power: 0, special: 0 };
  private freezeClicksNeeded = 0;
  private metalAuraTickAccum = 0;
  private decoyPos = new THREE.Vector3();

  // Diagonal Over-the-Shoulder Third-person camera state (斜肩視角)
  private camYaw = 0; // Behind player looking -Z (North)
  private camPitch = 0.24;
  private camDist = 4.6;
  private camCurrentPos = new THREE.Vector3(0.85, 4.2, 65);
  private camCurrentLook = new THREE.Vector3(0.85, 1.5, 48);
  private isDraggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private titleOrbitAngle = 0;

  // Input state
  private keysHeld = new Set<string>();
  private lastWPressTime = 0;
  private lastSpacePressTime = 0;
  private elementWheelOpen = false;
  private modalBlockingMove = false;
  private chapterBanner: string | null = null;
  private chapterBannerTimer = 0;
  private toastMessage: string | null = null;
  private toastTimer = 0;
  private nearestInteractable: InteractablePoint | null = null;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.initThree();
    this.spawnInitialActors();
    this.buildCropPlotMeshes();
    this.bindEvents();
    this.syncCallbacksAll();
    this.lastTimeMs = performance.now();
    this.startLoop();
  }

  private initThree(): void {
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'han-game-canvas');

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8db6d4);
    this.scene.fog = new THREE.Fog(0x8db6d4, 55, this.graphicsSettings.viewDistance);

    // Mandatory studio environment reflection via RoomEnvironment on all devices
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.2, 320);

    // Warm directional key light + cool HemisphereLight fill
    this.hemiLight = new THREE.HemisphereLight(0xb8d7f5, 0x6e5942, 0.72);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    this.dirLight.position.set(42, 65, 36);
    this.dirLight.castShadow = !this.isSoftwareGl;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 5;
    this.dirLight.shadow.camera.far = 175;
    const d = 58;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.02;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Procedural textures & Western Han World
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.world = buildWesternHanWorld(this.textures);
    this.scene.add(this.world.overworldGroup);
    this.scene.add(this.world.weiyangGroup);
    this.scene.add(this.world.changleGroup);
    this.scene.add(this.world.testWorldGroup);

    // Player character rig & Yin decoy phantom
    this.playerRig = buildPlayerRig(this.textures.contactShadow);
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.scene.add(this.playerRig.root);

    this.decoyGhost = buildPlayerRig(this.textures.contactShadow).root;
    this.decoyGhost.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (m && m.clone) {
          const cm = m.clone();
          cm.transparent = true;
          cm.opacity = 0.48;
          (o as THREE.Mesh).material = cm;
        }
      }
    });
    this.decoyGhost.visible = false;
    this.scene.add(this.decoyGhost);

    // Yellow quest navigation beacon spire
    this.navBeaconMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.36, 0),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    this.navBeaconMesh.visible = false;
    this.scene.add(this.navBeaconMesh);

    // Zero-GC pooled combat/elemental particles
    const maxParticles = 120;
    const pGeo = new THREE.SphereGeometry(0.12, 6, 6);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, maxParticles);
    this.particleMesh.frustumCulled = false;
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        color: new THREE.Color(0xffffff),
      });
      this.particleMesh.setMatrixAt(i, zeroMat);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.scene.add(this.particleMesh);

    // Pooled rain streaks
    const rainCount = 140;
    const rGeo = new THREE.BoxGeometry(0.03, 0.9, 0.03);
    const rMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.45 });
    this.rainMesh = new THREE.InstancedMesh(rGeo, rMat, rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    for (let i = 0; i < rainCount; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 44,
        y: Math.random() * 22,
        z: (Math.random() - 0.5) * 44,
        speed: 18 + Math.random() * 8,
      });
    }
    this.scene.add(this.rainMesh);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Initial weather roll (20% chance of rain)
    this.isRaining = Math.random() < 0.2;
    this.rainMesh.visible = this.isRaining && this.sceneZone === 'overworld';
  }

  private spawnInitialActors(): void {
    // 1. Rural domestic animals outside Chang'an (Baling & Weicheng)
    const livestockSpecs: [ActorKind, number, number][] = [
      ['chicken', 7.5, 50],
      ['chicken', 10.5, 48],
      ['rabbit', -9.5, 55],
      ['rabbit', -12.5, 52],
      ['pig', 15, 42],
      ['dog', -14, 41],
      ['cow', 24, 46],
      ['chicken', -18, -58],
      ['pig', 22, -64],
      ['cow', -8, -66],
    ];
    livestockSpecs.forEach(([kind, x, z], i) => {
      this.addActor(`animal_${i}`, kind, x, z);
    });

    // 2. Huaili Mountain Bandits (group of 5: 3 sword + 2 bow)
    const banditSpecs: [ActorKind, number, number][] = [
      ['bandit_sword', -56, 22],
      ['bandit_sword', -60, 12],
      ['bandit_bow', -66, 20],
      ['bandit_sword', -58, -4],
      ['bandit_bow', -68, -2],
    ];
    banditSpecs.forEach(([kind, x, z], i) => {
      this.addActor(`bandit_${i}`, kind, x, z);
    });

    // 3. Duling Farmers tending the farmlands
    this.addActor('farmer_0', 'farmer', 58, -4);
    this.addActor('farmer_1', 'farmer', 68, -9);
  }

  private getActiveWorldGroup(): THREE.Group {
    if (this.sceneZone === 'test_world') return this.world.testWorldGroup;
    if (this.sceneZone === 'weiyang_interior') return this.world.weiyangGroup;
    if (this.sceneZone === 'changle_interior') return this.world.changleGroup;
    return this.world.overworldGroup;
  }

  private getTerrainHeightAt(x: number, z: number): number {
    return this.sceneZone === 'overworld' ? groundHeightAt(x, z) : 0;
  }

  private clearAllActors(): void {
    for (const a of this.actors) {
      this.world.overworldGroup.remove(a.mesh);
      this.world.overworldGroup.remove(a.contactShadow);
      this.world.testWorldGroup.remove(a.mesh);
      this.world.testWorldGroup.remove(a.contactShadow);
    }
    this.actors = [];
  }

  private clearTestWorldLoot(): void {
    this.world.interactables = this.world.interactables.filter((item) => {
      if (item.zone === 'test_world') {
        if (item.mesh) this.world.testWorldGroup.remove(item.mesh);
        return false;
      }
      return true;
    });
  }

  private addActor(id: string, kind: ActorKind, x: number, z: number): WorldActor {
    const actor = spawnWorldActor(id, kind, x, z, this.textures.contactShadow);
    const y = this.getTerrainHeightAt(x, z);
    actor.y = y;
    actor.mesh.position.set(x, y, z);
    actor.contactShadow.position.set(x, y + 0.02, z);
    this.getActiveWorldGroup().add(actor.mesh);
    this.getActiveWorldGroup().add(actor.contactShadow);
    this.actors.push(actor);
    return actor;
  }

  private buildCropPlotMeshes(): void {
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c8a36, roughness: 0.8 });
    const milletMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.6 });
    const melonMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.45 });

    for (const plot of this.cropPlots) {
      const g = new THREE.Group();
      const y = groundHeightAt(plot.x, plot.z);
      g.position.set(plot.x, y, plot.z);
      for (let k = 0; k < 4; k++) {
        const ox = (k % 2 === 0 ? -0.45 : 0.45);
        const oz = (k < 2 ? -0.45 : 0.45);
        if (plot.cropItemId === 'crop_melon') {
          const melon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), melonMat);
          melon.position.set(ox, 0.22, oz);
          g.add(melon);
        } else {
          const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.85, 6), stemMat);
          stalk.position.set(ox, 0.42, oz);
          const head = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.26, 6), milletMat);
          head.position.set(ox, 0.92, oz);
          g.add(stalk, head);
        }
      }
      this.world.overworldGroup.add(g);
      this.cropMeshes.set(plot.id, g);

      this.world.interactables.push({
        id: `int_${plot.id}`,
        zone: 'overworld',
        type: 'crop',
        cropId: plot.id,
        label: `田間作物：${plot.cropName}（按 G 盜採 / 右鍵餿水施肥）`,
        x: plot.x,
        y,
        z: plot.z,
        radius: 2.3,
        mesh: g,
      });
    }
    this.refreshCropVisuals();
  }

  public refreshCropVisuals(): void {
    const now = Date.now();
    for (const plot of this.cropPlots) {
      const mesh = this.cropMeshes.get(plot.id);
      if (!mesh) continue;
      if (plot.harvested) {
        mesh.visible = false;
      } else {
        mesh.visible = true;
        const { progress } = getCropProgress(plot, now);
        const sc = 0.35 + progress * 0.65;
        mesh.scale.set(sc, sc, sc);
      }
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);

    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('contextmenu', this.handleContextMenu);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);

    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleBlur = (): void => {
    this.keysHeld.clear();
    this.isDraggingCam = false;
    this.isDrawingBow = false;
    this.bowCharge = 0;
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.handleBlur();
    }
  };

  private isTypingInInput(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    return Boolean(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable));
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isTypingInInput(e)) return;
    const code = e.code;

    if (this.screen === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.callbacks.onScreenChange('intro');
      }
      return;
    }

    if (code === 'Escape') {
      if (this.screen === 'playing' || this.screen === 'paused') {
        e.preventDefault();
        this.callbacks.onTogglePanel('pause');
      }
      return;
    }

    if (this.screen !== 'playing') return;

    const kb = this.keyBindings;

    // UI Toggle hotkeys
    if (!e.repeat) {
      if (code === kb.backpack) {
        e.preventDefault();
        this.callbacks.onTogglePanel('backpack');
        return;
      }
      if (code === kb.map) {
        e.preventDefault();
        this.callbacks.onTogglePanel('map');
        return;
      }
      if (code === kb.menu) {
        e.preventDefault();
        this.callbacks.onTogglePanel('menu');
        return;
      }
      if (code === kb.quests) {
        e.preventDefault();
        this.callbacks.onTogglePanel('quests');
        return;
      }
      if (code === kb.elementWheel) {
        e.preventDefault();
        this.callbacks.onTogglePanel('elementWheel');
        return;
      }
      if (code === 'KeyT' && this.isTestWorld) {
        e.preventDefault();
        this.callbacks.onTogglePanel('designer');
        return;
      }
      if (code === kb.hotbarCycle) {
        e.preventDefault();
        this.cycleHotbar();
        return;
      }
      if (code === kb.interact) {
        e.preventDefault();
        this.triggerInteract();
        return;
      }
      if (code === kb.jump) {
        e.preventDefault();
        if (this.isTestWorld && this.sceneZone === 'test_world' && !this.modalBlockingMove) {
          const now = performance.now();
          if (now - this.lastSpacePressTime < 320) {
            this.lastSpacePressTime = 0;
            this.toggleTestFlight();
            return;
          }
          this.lastSpacePressTime = now;
        }
        this.jumpBufferTimer = 0.14;
      }
      if (code === kb.climb) {
        e.preventDefault();
        this.toggleClimb();
      }
      if (code === kb.sprint || code === 'ControlRight') {
        // Ctrl tap toggles sprint (stays active while W is held!)
        this.isSprinting = true;
      }
      if (code === kb.forward) {
        const now = performance.now();
        if (now - this.lastWPressTime < 300) {
          this.isSprinting = true;
        }
        this.lastWPressTime = now;
      }
      if (code === kb.skillNormal) {
        this.triggerSkill('normal');
      }
      if (code === kb.skillPower) {
        this.triggerSkill('power');
      }
      if (code === kb.skillSpecial) {
        this.triggerSkill('special');
      }
      if (code === kb.attack) {
        this.beginBasicAttack();
      }
    }

    this.keysHeld.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    this.keysHeld.delete(code);

    if (code === this.keyBindings.forward) {
      // Sprint ends once W is released
      this.isSprinting = false;
    }
    if (code === this.keyBindings.jump && !this.isFlying && this.pvy > 2) {
      this.pvy *= 0.48;
    }
    if (code === this.keyBindings.attack && this.isDrawingBow) {
      this.releaseBowShot();
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.screen !== 'playing') return;
    this.audio.unlock();

    if (e.button === 0) {
      // If frozen by Water Special, rapid left-clicks break ice!
      if (this.freezeClicksNeeded > 0) {
        this.freezeClicksNeeded = Math.max(0, this.freezeClicksNeeded - 1);
        if (this.freezeClicksNeeded === 0) {
          this.playerCombat.effects = this.playerCombat.effects.filter((ef) => ef.type !== 'water_freeze');
          this.showToast('成功掙脫玄冰封脈！');
        }
        return;
      }
      this.isDraggingCam = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    } else if (e.button === 2) {
      // Right-click eats selected food or uses selected item (Night Seal / Swill Fertilizer)
      this.useSelectedHotbarItem();
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.isDraggingCam || this.screen !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.camYaw -= dx * 0.0055;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0045, -0.28, 1.15);
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.isDraggingCam = false;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.screen !== 'playing') return;
    e.preventDefault();
    if (this.elementWheelOpen) {
      const idx = ELEMENT_ORDER.indexOf(this.activeElement);
      const dir = e.deltaY > 0 ? 1 : -1;
      const nextEl = ELEMENT_ORDER[(idx + dir + ELEMENT_ORDER.length) % ELEMENT_ORDER.length];
      this.setElement(nextEl);
    } else {
      // Diagonal over-the-shoulder 3rd-person zoom range (never first-person!)
      this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.006, 2.8, 10.5);
    }
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  // --- Public API for React UI ---

  public setScreen(screen: GameScreen): void {
    this.screen = screen;
    document.body.dataset.state = screen === 'dead' ? 'gameover' : screen === 'intro' ? 'title' : screen;
    if (screen === 'playing') {
      this.audio.unlock();
      this.keysHeld.clear();
    }
  }

  public setModalBlocking(blocking: boolean): void {
    this.modalBlockingMove = blocking;
    if (blocking) {
      this.keysHeld.clear();
      this.isDraggingCam = false;
    }
  }

  public setElementWheelOpen(open: boolean): void {
    this.elementWheelOpen = open;
  }

  public startNewGame(name: string, gender: Gender): void {
    this.isTestWorld = false;
    this.testPreventDeath = false;
    this.isFlying = false;
    this.lastSpacePressTime = 0;
    this.lastTestPalaceReturnPos = null;
    this.playerName = name;
    this.playerGender = gender;
    this.uid = generateUid();
    this.coins = 0;
    this.inventory = Array(INVENTORY_SIZE).fill(null); // Spec: start with ZERO items!
    this.hotbarSlotIndices = [0, 1, 2];
    this.hotbarIndex = 0;
    this.unlockedRegions = [];
    this.quests = createInitialQuests();
    this.activeNavQuestId = 'q_prologue';
    this.hasPalaceDecree = false;
    this.nightSealActive = false;
    this.stolenCount = 0;
    this.stolenItemsLog = [];
    this.cooldowns = { normal: 0, power: 0, special: 0 };
    this.primedSkill = null;
    this.playerCombat = createCombatant('player', MAX_HP);
    clearBuiltStructuresInTestWorld(this.world);
    this.clearTestWorldLoot();
    this.clearAllActors();
    this.switchSceneZone('overworld', 0, 60);
    this.spawnInitialActors();
    this.playerYaw = Math.PI;
    this.camYaw = 0;
    this.timeOfDay = 10.5;
    this.setScreen('playing');
    this.syncCallbacksAll();
    this.showToast(`歡迎來到建元元年長安南郊，${name}！請沿大道拾取兵刃返回城內住屋。`);
  }

  public startTestWorld(): void {
    this.isTestWorld = true;
    this.testPreventDeath = false;
    this.isFlying = false;
    this.lastSpacePressTime = 0;
    this.lastTestPalaceReturnPos = null;
    this.playerName = '遊戲設計者';
    this.playerGender = '男';
    this.uid = generateUid();
    this.coins = 0;
    this.inventory = Array(INVENTORY_SIZE).fill(null);
    this.hotbarSlotIndices = [0, 1, 2];
    this.hotbarIndex = 0;
    this.unlockedRegions = ['baling', 'changan', 'duling', 'huaili', 'weicheng'];
    this.quests = createInitialQuests();
    this.activeNavQuestId = null;
    this.hasPalaceDecree = false;
    this.nightSealActive = false;
    this.stolenCount = 0;
    this.stolenItemsLog = [];
    this.cooldowns = { normal: 0, power: 0, special: 0 };
    this.primedSkill = null;
    this.freezeClicksNeeded = 0;
    this.playerCombat = createCombatant('player', MAX_HP);
    for (const ar of this.arrows) this.scene.remove(ar.mesh);
    this.arrows = [];
    clearBuiltStructuresInTestWorld(this.world);
    this.clearTestWorldLoot();
    this.clearAllActors();
    this.switchSceneZone('test_world', 0, 14);
    this.playerYaw = Math.PI;
    this.camYaw = 0;
    this.timeOfDay = 10.5;
    this.setScreen('playing');
    this.syncCallbacksAll();
    this.showToast('已進入設計者「測試世界」！按 T 開啟控制台，連按兩下空白鍵可飛行。');
  }

  public toggleTestPreventDeath(): void {
    if (!this.isTestWorld) return;
    this.testPreventDeath = !this.testPreventDeath;
    this.audio.playSkillCast(this.testPreventDeath ? 659.25 : 392);
    this.showToast(
      this.testPreventDeath
        ? '【免死保護：已開啟】會受到傷害，生命值歸零時將立即回滿！'
        : '【免死保護：已關閉】生命值歸零時將正常死亡。',
    );
    this.emitHudNow();
  }

  public designerTestDamage(amount = 500): void {
    if (!this.isTestWorld) return;
    this.playerCombat.hp = Math.max(0, this.playerCombat.hp - amount);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
    this.audio.playHitImpact(false);
    this.showToast(`【設計者測試】承受 ${amount} 點傷害（目前 HP：${Math.ceil(this.playerCombat.hp)}/${MAX_HP}）`);
    if (this.playerCombat.hp <= 0) {
      this.triggerPlayerDeath();
    } else {
      this.emitHudNow();
    }
  }

  public toggleTestFlight(): void {
    if (!this.isTestWorld || this.sceneZone !== 'test_world') return;
    this.isFlying = !this.isFlying;
    if (this.isFlying) {
      this.isClimbing = false;
      this.grounded = false;
      const floor = this.getSupportFloorY(this.px, this.pz, this.py);
      if (this.py <= floor + 0.15) {
        this.py = floor + 0.45;
      }
      this.pvy = 0;
      this.audio.playSkillCast(587.33);
      this.spawnBurst(this.px, this.py + 0.4, this.pz, 0x38bdf8, 12);
      this.showToast('【飛行模式：開啟】空白鍵上升、Shift / C 下降，連按兩下空白鍵降落');
    } else {
      this.pvy = 0;
      this.audio.playSkillCast(392);
      this.showToast('【飛行模式：關閉】正在降落');
    }
    this.emitHudNow();
  }

  public designerBuildStructure(structureId: string): void {
    if (!this.isTestWorld || this.sceneZone !== 'test_world') return;
    const blueprint = STRUCTURE_CATALOG.find((s) => s.id === structureId);
    const dist = blueprint?.offsetDist ?? 10;

    this.camera.getWorldDirection(_rayDir);
    _rayDir.y = 0;
    if (_rayDir.lengthSq() < 0.001) _rayDir.set(0, 0, -1);
    _rayDir.normalize();

    const bx = THREE.MathUtils.clamp(this.px + _rayDir.x * dist, -108, 108);
    const bz = THREE.MathUtils.clamp(this.pz + _rayDir.z * dist, -108, 108);
    const res = buildStructureInTestWorld(
      this.world,
      this.textures,
      structureId,
      bx,
      bz,
      this.playerYaw,
    );
    if (res.ok) {
      this.audio.playSkillCast(523.25);
      this.spawnBurst(bx, 1.2, bz, 0xfacc15, 18);
      this.showToast(`【設計者】已在前方一鍵建造「${res.label}」！`);
      this.emitHudNow();
    }
  }

  public designerClearBuiltStructures(): void {
    if (!this.isTestWorld) return;
    clearBuiltStructuresInTestWorld(this.world);
    this.audio.playHitImpact(false);
    this.showToast('【設計者】已清除實驗世界內所有自建結構');
    this.emitHudNow();
  }

  public designerGiveItem(itemId: string, count = 1, options?: { salted?: boolean }): void {
    if (!this.isTestWorld) return;
    const def = ITEMS[itemId];
    if (!def) return;
    this.giveItem(itemId, count, options);
    this.audio.playPickup();
    this.showToast(`【設計者】已獲取 ${options?.salted ? '加鹽' : ''}${def.name} ×${count}`);
    this.emitHudNow();
  }

  public designerGiveAllItems(): void {
    if (!this.isTestWorld) return;
    for (const def of Object.values(ITEMS)) {
      if (def.testWorldOnly) continue;
      this.giveItem(def.id, 1);
    }
    this.audio.playPickup();
    this.showToast('【設計者】已無條件獲取遊戲內所有正常物品 ×1');
    this.emitHudNow();
  }

  public designerGiveCoins(amount: number): void {
    if (!this.isTestWorld) return;
    this.coins += amount;
    this.audio.playPickup();
    this.showToast(`【設計者】已增加 ${amount} 錢`);
    this.emitHudNow();
  }

  public designerClearInventory(): void {
    if (!this.isTestWorld) return;
    this.inventory = Array(INVENTORY_SIZE).fill(null);
    this.updateEquippedWeaponVisual();
    this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
    this.showToast('【設計者】已清空背包');
    this.emitHudNow();
  }

  public designerFullHeal(): void {
    if (!this.isTestWorld) return;
    this.playerCombat.hp = MAX_HP;
    this.playerCombat.effects = [];
    this.freezeClicksNeeded = 0;
    this.audio.playSkillCast(523.25);
    this.showToast('【設計者】已回復滿血並清除異常狀態');
    this.emitHudNow();
  }

  public designerSummonActor(kind: ActorKind, count = 1): void {
    if (!this.isTestWorld || this.sceneZone !== 'test_world') return;
    this.camera.getWorldDirection(_rayDir);
    _rayDir.y = 0;
    if (_rayDir.lengthSq() < 0.001) _rayDir.set(0, 0, -1);
    _rayDir.normalize();
    const rightX = -_rayDir.z;
    const rightZ = _rayDir.x;

    let summonedName = '';
    for (let i = 0; i < count; i++) {
      const spread = count === 1 ? 0 : (i - (count - 1) / 2) * 2.4;
      const dist = 5.5 + (i % 2) * 1.2;
      const sx = THREE.MathUtils.clamp(this.px + _rayDir.x * dist + rightX * spread, -110, 110);
      const sz = THREE.MathUtils.clamp(this.pz + _rayDir.z * dist + rightZ * spread, -110, 110);
      const actor = this.addActor(`test_actor_${++this.testActorSeq}`, kind, sx, sz);
      summonedName = actor.name;
      this.spawnBurst(sx, 0.8, sz, 0xfacc15, 10);
    }
    this.audio.playSkillCast(587.33);
    this.showToast(`【設計者】已招喚 ${summonedName} ×${count}`);
    this.emitHudNow();
  }

  public designerClearActors(): void {
    if (!this.isTestWorld) return;
    this.clearAllActors();
    this.clearTestWorldLoot();
    this.showToast('【設計者】已清除測試場上所有生物與掉落物');
    this.emitHudNow();
  }

  public getActiveActorCount(): number {
    return this.actors.filter((a) => !a.dead).length;
  }

  public exportSaveData(): SaveData {
    return {
      version: 1,
      playerName: this.playerName,
      playerGender: this.playerGender,
      uid: this.uid,
      hp: this.playerCombat.hp,
      coins: this.coins,
      playerPos: [this.px, this.py, this.pz],
      sceneZone: this.sceneZone,
      inventory: this.inventory,
      hotbarSlotIndices: this.hotbarSlotIndices,
      unlockedRegions: this.unlockedRegions,
      quests: this.quests,
      activeNavQuestId: this.activeNavQuestId,
      hasPalaceDecree: this.hasPalaceDecree,
      nightSealActive: this.nightSealActive,
      timeOfDay: this.timeOfDay,
      keyBindings: this.keyBindings,
      audioSettings: this.audioSettings,
      graphicsSettings: this.graphicsSettings,
      friends: this.friends,
      stolenCount: this.stolenCount,
      cropPlots: this.cropPlots,
    };
  }

  public saveToLocalStorage(): void {
    if (this.isTestWorld) return; // Designer test world never overwrites player's normal story save!
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.exportSaveData()));
    } catch {
      // Ignore storage quota errors
    }
  }

  public static hasSavedGame(): boolean {
    try {
      return Boolean(localStorage.getItem(SAVE_STORAGE_KEY));
    } catch {
      return false;
    }
  }

  public loadFromLocalStorage(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw) as SaveData;
      this.isTestWorld = false;
      this.testPreventDeath = false;
      this.isFlying = false;
      this.lastSpacePressTime = 0;
      this.lastTestPalaceReturnPos = null;
      this.playerName = data.playerName || '漢室游俠兒';
      this.playerGender = data.playerGender || '男';
      this.uid = data.uid || generateUid();
      this.playerCombat = createCombatant('player', MAX_HP);
      this.playerCombat.hp = Math.max(1, Math.min(MAX_HP, data.hp ?? MAX_HP));
      this.coins = data.coins ?? 0;
      this.inventory = Array.isArray(data.inventory) ? data.inventory : Array(INVENTORY_SIZE).fill(null);
      while (this.inventory.length < INVENTORY_SIZE) this.inventory.push(null);
      this.hotbarSlotIndices = data.hotbarSlotIndices || [0, 1, 2];
      this.unlockedRegions = data.unlockedRegions || [];
      this.quests = data.quests || createInitialQuests();
      this.activeNavQuestId = data.activeNavQuestId ?? null;
      this.hasPalaceDecree = Boolean(data.hasPalaceDecree);
      this.nightSealActive = Boolean(data.nightSealActive);
      this.timeOfDay = data.timeOfDay ?? 10.5;
      if (data.keyBindings) this.keyBindings = { ...DEFAULT_KEY_BINDINGS, ...data.keyBindings };
      if (data.audioSettings) this.updateAudioSettings(data.audioSettings);
      if (data.graphicsSettings) this.updateGraphicsSettings(data.graphicsSettings);
      if (data.friends) this.friends = data.friends;
      this.stolenCount = data.stolenCount ?? 0;
      if (Array.isArray(data.cropPlots) && data.cropPlots.length > 0) {
        this.cropPlots = data.cropPlots;
        this.refreshCropVisuals();
      }
      const pos = data.playerPos || [0, 0, 60];
      clearBuiltStructuresInTestWorld(this.world);
      this.clearTestWorldLoot();
      this.clearAllActors();
      const targetZone = data.sceneZone === 'test_world' ? 'overworld' : (data.sceneZone || 'overworld');
      this.switchSceneZone(targetZone, pos[0], pos[2]);
      if (targetZone === 'overworld') {
        this.spawnInitialActors();
      }
      this.setScreen('playing');
      this.syncCallbacksAll();
      this.showToast('已載入先前存檔進度');
      return true;
    } catch {
      return false;
    }
  }

  public setElement(el: ElementType): void {
    this.activeElement = el;
    // Note: switching elements NEVER cancels or resets active skill cooldowns!
    this.primedSkill = null;
    this.callbacks.onElementChange(el);
    this.emitHudNow();
  }

  public cycleHotbar(): void {
    this.hotbarIndex = (this.hotbarIndex + 1) % 3;
    this.updateEquippedWeaponVisual();
    this.emitHudNow();
  }

  public assignHotbarSlot(hotbarIdx: 0 | 1 | 2, invIdx: number): void {
    this.hotbarSlotIndices[hotbarIdx] = invIdx;
    this.updateEquippedWeaponVisual();
    this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
    this.emitHudNow();
  }

  public dropInventoryItem(slotIndex: number, dropAll: boolean): void {
    this.inventory = dropFromSlot(this.inventory, slotIndex, dropAll);
    this.updateEquippedWeaponVisual();
    this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
    this.showToast(dropAll ? '已丟棄整疊物品' : '已丟棄 1 件物品');
  }

  public giveItem(itemId: string, count: number, options?: { salted?: boolean; halfCooked?: boolean; spoilage?: number }): void {
    const res = addItemToInventory(this.inventory, itemId, count, options);
    this.inventory = res.inventory;
    // Auto-assign newly acquired weapon or food to an empty hotbar slot for effortless play
    const def = ITEMS[itemId];
    if (def && (def.category === 'weapon' || def.heal || def.buildStructureId)) {
      const slotIdx = this.inventory.findIndex((s) => s?.itemId === itemId);
      if (slotIdx >= 0 && !this.hotbarSlotIndices.includes(slotIdx)) {
        for (let h = 0; h < 3; h++) {
          const curInv = this.inventory[this.hotbarSlotIndices[h]];
          if (!curInv) {
            this.hotbarSlotIndices[h] = slotIdx;
            break;
          }
        }
      }
    }
    this.updateEquippedWeaponVisual();
    this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
  }

  public consumeItemFromInventory(itemId: string, count = 1): boolean {
    if (countItemInInventory(this.inventory, itemId) < count) return false;
    let left = count;
    const next = this.inventory.map((s) => (s ? { ...s } : null));
    for (let i = 0; i < next.length && left > 0; i++) {
      const s = next[i];
      if (s && s.itemId === itemId) {
        const take = Math.min(left, s.count);
        s.count -= take;
        left -= take;
        if (s.count <= 0) next[i] = null;
      }
    }
    this.inventory = next;
    this.updateEquippedWeaponVisual();
    this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
    return true;
  }

  public buyShopItem(itemId: string): boolean {
    const def = ITEMS[itemId];
    if (!def || !def.price) return false;
    if (this.coins < def.price) {
      this.showToast('錢財不足！');
      return false;
    }
    this.coins -= def.price;
    this.giveItem(itemId, 1);
    this.audio.playPickup();
    this.showToast(`購得 ${def.name}（花費 ${def.price} 錢）`);
    this.emitHudNow();
    return true;
  }

  public updateKeyBindings(next: KeyBindings): void {
    this.keyBindings = { ...next };
  }

  public updateAudioSettings(next: AudioSettings): void {
    this.audioSettings = { ...next };
    this.audio.updateSettings(next);
  }

  public updateGraphicsSettings(next: GraphicsSettings): void {
    this.graphicsSettings = { ...next };
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.far = next.viewDistance;
    }
    if (this.world) {
      this.world.cloudGroup.visible = next.cloudsEnabled;
      const waterOp = next.waterClarity === 'high' ? 0.68 : next.waterClarity === 'medium' ? 0.82 : 0.94;
      for (const wm of this.world.waterMeshes) {
        (wm.material as THREE.MeshStandardMaterial).opacity = waterOp;
      }
      for (const wm of this.world.testWorldWaterMeshes) {
        (wm.material as THREE.MeshStandardMaterial).opacity = waterOp;
      }
      const foliageVis = next.foliageDetail !== 'low';
      this.world.foliageMeshes.forEach((f, idx) => {
        f.visible = foliageVis || idx % 2 === 0;
      });
    }
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = next.shadowQuality !== 'off';
      this.dirLight.castShadow = next.shadowQuality !== 'off';
    }
  }

  public adjustTimeToHour(hour: number): { ok: boolean; reason?: string } {
    if (this.timeDialCooldown > 0) {
      return { ok: false, reason: `時間調節冷卻中（尚餘 ${Math.ceil(this.timeDialCooldown)} 秒）` };
    }
    this.targetTimeOfDay = ((hour % 24) + 24) % 24;
    this.timeDialCooldown = TIME_DIAL_COOLDOWN_SEC;
    // Spec: If Night Seal is active and player adjusts time to daytime, Night Seal ends immediately!
    if (this.nightSealActive && !isNightHour(this.targetTimeOfDay)) {
      this.nightSealActive = false;
      this.showToast('天色已調至白日，夜行符印效果隨即失效！');
    } else {
      this.showToast(`天色正緩緩流轉至 ${Math.floor(this.targetTimeOfDay)} 時（作物生長仍依實際時間計算）`);
    }
    this.emitHudNow();
    return { ok: true };
  }

  public setQuestNavigation(questId: string | null): void {
    this.activeNavQuestId = questId;
    this.callbacks.onQuestsChange([...this.quests], this.activeNavQuestId);
    if (questId) {
      this.showToast('已開啟黃色任務導航標記');
    }
    this.emitHudNow();
  }

  public teleportToRegion(targetRegionId: RegionId): { ok: boolean; reason?: string } {
    const nearYamen = this.getNearbyUnlockedYamenId();
    const check = canTeleportBetweenYamen({
      nearUnlockedYamenId: nearYamen,
      targetRegionId,
      unlockedRegions: this.unlockedRegions,
      teleportCooldownSec: this.teleportCooldown,
    });
    if (!check.ok) {
      this.showToast(check.reason || '無法傳送');
      return check;
    }
    const targetRegion = REGIONS.find((r) => r.id === targetRegionId);
    if (!targetRegion) return { ok: false, reason: '未知地區' };

    this.teleportCooldown = check.nextCooldown ?? 300;
    this.switchSceneZone('overworld', targetRegion.yamenPos[0], targetRegion.yamenPos[1] + 5);
    this.audio.playSkillCast(523.25);
    this.showToast(`已透過官府驛道傳送至 ${targetRegion.yamenName}！`);
    this.emitHudNow();
    return { ok: true };
  }

  public addFriendByUid(uid: string): { ok: boolean; message: string } {
    const cleaned = uid.trim();
    if (!/^\d{8}$/.test(cleaned)) {
      return { ok: false, message: '請輸入正確的八碼數字 UID' };
    }
    if (cleaned === this.uid) {
      return { ok: false, message: '無法將自己加為好友' };
    }
    if (this.friends.some((f) => f.uid === cleaned)) {
      return { ok: false, message: '該玩家已在好友名單中' };
    }
    this.friends.push({
      uid: cleaned,
      name: `長安義士#${cleaned.slice(-3)}`,
      online: true,
      region: '長安縣',
    });
    return { ok: true, message: `已添加好友 UID ${cleaned}` };
  }

  public requestJoinFriendWorld(uid: string): string {
    const hasActiveQuest = this.quests.some((q) => q.status === 'active');
    if (hasActiveQuest && this.coopPlayers === 1) {
      return '進行主線或支線任務期間不可允許他人聯機或進入世界（多人模式上限 4 人，聯機中任務暫停）。';
    }
    const friend = this.friends.find((f) => f.uid === uid);
    if (!friend) return '找不到此好友';
    this.coopPlayers = Math.min(4, this.coopPlayers + 1);
    this.showToast(`已向 ${friend.name} 發送進入世界申請（目前世界人數 ${this.coopPlayers}/4）`);
    this.emitHudNow();
    return `已連線至 ${friend.name} 的世界（天氣、天色與作物時間以房主為準）。`;
  }

  public respawnAfterDeath(): void {
    const pen = applyDeathPenalty(this.coins);
    this.coins = pen.newCoins;
    this.playerCombat = createCombatant('player', MAX_HP);
    this.freezeClicksNeeded = 0;
    this.stolenCount = 0;
    this.stolenItemsLog = [];
    if (this.isTestWorld) {
      this.switchSceneZone('test_world', 0, 14);
      this.setScreen('playing');
      this.showToast(`已於測試世界原點復活（損失半數錢財 ${pen.lostCoins} 錢，背包物品完整保留）`);
    } else {
      this.switchSceneZone('overworld', 16.8, 17.8); // Respawn at Chang'an home!
      this.setScreen('playing');
      this.showToast(`已於長安住屋復活（損失半數錢財 ${pen.lostCoins} 錢，背包物品完整保留）`);
    }
    this.emitHudNow();
  }

  // --- Combat & Skill Triggers ---

  public getSelectedHotbarSlot(): InventorySlot | null {
    const invIdx = this.hotbarSlotIndices[this.hotbarIndex];
    return this.inventory[invIdx] ?? null;
  }

  public getEquippedWeapon(): { type: 'sword' | 'bow' | 'fist'; damage: number } {
    const slot = this.getSelectedHotbarSlot();
    if (slot) {
      const def = ITEMS[slot.itemId];
      if (def?.weaponType === 'sword') return { type: 'sword', damage: def.baseDamage ?? 110 };
      if (def?.weaponType === 'bow') return { type: 'bow', damage: def.baseDamage ?? 95 };
    }
    // Unarmed fallback if player hasn't equipped sword/bow yet
    return { type: 'fist', damage: 45 };
  }

  private updateEquippedWeaponVisual(): void {
    const w = this.getEquippedWeapon();
    this.playerRig.swordMesh.visible = w.type === 'sword';
    this.playerRig.bowMesh.visible = w.type === 'bow';
  }

  public triggerSkill(slot: SkillSlot): void {
    if (this.screen !== 'playing') return;
    if (this.cooldowns[slot] > 0) {
      this.showToast(`${slot === 'normal' ? '普通' : slot === 'power' ? '強度' : '特殊'}技能冷卻中`);
      return;
    }
    const res = activateSkill({
      caster: this.playerCombat,
      element: this.activeElement,
      slot,
      cooldowns: this.cooldowns,
      isNight: isNightHour(this.timeOfDay),
    });
    if (res.primedSlot) {
      this.primedSkill = res.primedSlot;
    } else {
      this.primedSkill = null;
      if (this.activeElement === 'yin' && slot === 'special') {
        this.decoyPos.set(this.px, this.py, this.pz);
        this.decoyGhost.position.copy(this.decoyPos);
        this.decoyGhost.rotation.y = this.playerYaw;
        this.decoyGhost.visible = true;
      }
    }
    this.audio.playSkillCast(slot === 'normal' ? 440 : slot === 'power' ? 523 : 659);
    this.spawnBurst(this.px, this.py + 1.1, this.pz, ELEMENTS[this.activeElement].hex, 16);
    if (res.log) this.showToast(res.log);
    this.emitHudNow();
  }

  public beginBasicAttack(): void {
    if (this.screen !== 'playing') return;
    const w = this.getEquippedWeapon();
    if (w.type === 'bow') {
      this.isDrawingBow = true;
      this.bowCharge = 0.25;
      // Lock player facing camera crosshair direction immediately
      this.playerYaw = this.camYaw + Math.PI;
      return;
    }
    // Sword or unarmed strike in exact crosshair aim direction (can swing into empty air!)
    this.performMeleeStrike(w.damage);
  }

  public endBasicAttack(): void {
    if (this.isDrawingBow) {
      this.releaseBowShot();
    }
  }

  private performMeleeStrike(baseDamage: number): void {
    this.swordSwingTimer = 0.28;
    this.audio.playSwordSwing();

    // Crosshair aim direction
    this.camera.getWorldDirection(_rayDir);
    _rayDir.y = 0;
    if (_rayDir.lengthSq() < 0.001) _rayDir.set(0, 0, -1);
    _rayDir.normalize();
    this.playerYaw = Math.atan2(_rayDir.x, _rayDir.z);

    // Elemental slash particle arc
    const elemHex = this.primedSkill ? ELEMENTS[this.activeElement].hex : 0xf1f5f9;
    this.spawnBurst(
      this.px + _rayDir.x * 1.4,
      this.py + 1.15,
      this.pz + _rayDir.z * 1.4,
      elemHex,
      this.primedSkill ? 14 : 6,
    );

    // Find closest valid attackable actor (hostile enemy or animal ONLY — never friendly NPCs or teammates!)
    let hitTarget: WorldActor | null = null;
    let bestDist = 3.6;

    if (this.sceneZone === 'overworld' || this.sceneZone === 'test_world') {
      for (const a of this.actors) {
        if (a.dead) continue;
        if (!a.hostile && !a.isAnimal) continue; // Friendly fire protection!
        const dx = a.x - this.px;
        const dz = a.z - this.pz;
        const dist = Math.hypot(dx, dz);
        if (dist < bestDist) {
          const dot = (dx * _rayDir.x + dz * _rayDir.z) / Math.max(0.01, dist);
          if (dot > 0.28 || dist < 1.3) {
            bestDist = dist;
            hitTarget = a;
          }
        }
      }
    }

    const swillPen = getSwillPenalties(countItemInInventory(this.inventory, 'swill'));
    const primed = this.primedSkill;
    this.primedSkill = null;

    const strike = resolveWeaponStrike({
      attacker: this.playerCombat,
      target: hitTarget ? hitTarget.combat : null,
      baseDamage,
      element: this.activeElement,
      primedSkill: primed,
      cooldowns: this.cooldowns,
      swillWeaknessTier: swillPen.weaknessTier,
    });

    if (hitTarget) {
      this.onActorDamaged(hitTarget, strike.damageDealt, strike.triggeredEffect);
    }
    this.emitHudNow();
  }

  private releaseBowShot(): void {
    this.isDrawingBow = false;
    const charge = Math.max(0.3, Math.min(1, this.bowCharge));
    this.bowCharge = 0;

    this.audio.playBowRelease();
    this.camera.getWorldDirection(_rayDir).normalize();
    const speed = 22 + charge * 22;

    const arrowGroup = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6),
      new THREE.MeshStandardMaterial({ color: 0x8b5a2b }),
    );
    shaft.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.16, 6),
      new THREE.MeshStandardMaterial({
        color: this.primedSkill ? ELEMENTS[this.activeElement].hex : 0xe2e8f0,
        metalness: 0.7,
        roughness: 0.25,
      }),
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.5;
    arrowGroup.add(shaft, tip);

    const sx = this.px + _rayDir.x * 0.9;
    const sy = this.py + 1.45;
    const sz = this.pz + _rayDir.z * 0.9;
    arrowGroup.position.set(sx, sy, sz);
    this.scene.add(arrowGroup);

    const w = this.getEquippedWeapon();
    const primed = this.primedSkill;
    this.primedSkill = null;

    this.arrows.push({
      mesh: arrowGroup,
      x: sx,
      y: sy,
      z: sz,
      vx: _rayDir.x * speed,
      vy: _rayDir.y * speed + 1.8, // Slight loft, gravity pulls it down!
      vz: _rayDir.z * speed,
      fromPlayer: true,
      damage: Math.round(w.damage * (0.65 + charge * 0.65)),
      primedSkill: primed,
      age: 0,
      alive: true,
    });
    this.emitHudNow();
  }

  private onActorDamaged(actor: WorldActor, damage: number, effectLabel: string | null): void {
    actor.hitFlashTimer = 0.1;
    actor.alerted = true;
    this.hitstopTimer = 0.04;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.25);
    this.audio.playHitImpact(damage > 130);
    this.spawnBurst(actor.x, actor.y + 1.0, actor.z, ELEMENTS[this.activeElement].hex, 14);

    // Spec: If player attacks Xiuyi Chief, all nearby Xiuyi Envoys immediately rush to intercept & counterattack!
    if (actor.kind === 'xiuyi_chief') {
      for (const other of this.actors) {
        if (!other.dead && other.kind === 'xiuyi_envoy') {
          other.alerted = true;
        }
      }
      this.showToast('繡衣使者見長官遇襲，蜂擁上前攔阻反擊！');
    } else if (effectLabel) {
      this.showToast(`命中 ${actor.name}（-${damage}・${effectLabel}）`);
    }

    if (actor.combat.hp <= 0 && !actor.dead) {
      this.killActor(actor);
    }
  }

  private killActor(actor: WorldActor): void {
    actor.dead = true;
    actor.deathTimer = 0.45;
    this.audio.playHitImpact(true);
    this.spawnBurst(actor.x, actor.y + 0.8, actor.z, 0xf59e0b, 22);

    // Scatter loot onto ground per exact GDD drop tables!
    if (actor.kind === 'chicken') this.spawnGroundLoot('raw_chicken', '生雞肉', actor.x, actor.z, 1);
    else if (actor.kind === 'pig') this.spawnGroundLoot('raw_pork', '生豬肉', actor.x, actor.z, 2);
    else if (actor.kind === 'cow') this.spawnGroundLoot('raw_beef', '生牛肉', actor.x, actor.z, 2);
    else if (actor.kind === 'rabbit') this.spawnGroundLoot('raw_rabbit', '生兔肉', actor.x, actor.z, 1);
    else if (actor.kind === 'dog') this.spawnGroundLoot('raw_dog', '生狗肉', actor.x, actor.z, 1);
    else if (actor.kind === 'bandit_sword' || actor.kind === 'bandit_bow') {
      const rewardCoins = 12 + Math.floor(Math.random() * 18);
      this.coins += rewardCoins;
      const rationDrop = 1 + Math.floor(Math.random() * 3); // 1..3 rations
      this.spawnGroundLoot('ration', `乾糧 ×${rationDrop}`, actor.x, actor.z, rationDrop);
      this.banditKilledCount++;
      this.showToast(`擊殺 ${actor.name}！獲得 ${rewardCoins} 錢，地上散落乾糧`);
      this.checkQuestProgress('bandit_kill');
    } else if (actor.kind === 'xiuyi_chief') {
      // 100% guaranteed Night Seal drop!
      this.spawnGroundLoot('night_seal', '夜行符印', actor.x, actor.z, 1);
      this.showToast('擊殺繡衣直指！戰利品「夜行符印」已散落於地！');
    } else if (actor.kind === 'xiuyi_envoy') {
      // Drops NOTHING per spec!
      this.showToast('擊退繡衣使者（無掉落物）');
    }
  }

  private spawnGroundLoot(itemId: string, label: string, x: number, z: number, count: number): void {
    const g = new THREE.Group();
    const y = this.getTerrainHeightAt(x, z);
    g.position.set(x, y, z);
    const bag = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.24, 0),
      new THREE.MeshStandardMaterial({ color: ITEMS[itemId]?.color || '#d97706', roughness: 0.55 }),
    );
    bag.position.y = 0.24;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.44, 16),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    g.add(bag, ring);
    const zone = this.sceneZone;
    this.getActiveWorldGroup().add(g);

    this.world.interactables.push({
      id: `loot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      zone,
      type: 'loot',
      itemId,
      count,
      label: `拾取 ${label}（按 G）`,
      x,
      y,
      z,
      radius: 2.4,
      mesh: g,
    });
  }

  private useSelectedHotbarItem(): void {
    const invIdx = this.hotbarSlotIndices[this.hotbarIndex];
    const slot = this.inventory[invIdx];
    if (!slot) return;
    const def = ITEMS[slot.itemId];
    if (!def) return;

    // 0. Test-World-only one-click structure blueprint item (unconditional, unlimited reuse!)
    if (def.buildStructureId) {
      if (!this.isTestWorld || this.sceneZone !== 'test_world') {
        this.showToast('此建造道具僅限於實驗世界使用！');
        return;
      }
      this.designerBuildStructure(def.buildStructureId);
      return;
    }

    // 1. Night Seal usage
    if (slot.itemId === 'night_seal') {
      if (!isNightHour(this.timeOfDay)) {
        this.showToast('夜行符印僅於夜晚生效！');
        return;
      }
      this.nightSealActive = true;
      this.inventory = dropFromSlot(this.inventory, invIdx, false);
      this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
      this.audio.playSkillCast(587);
      this.showToast('已啟用夜行符印：今夜不受繡衣使者抓捕！');
      this.emitHudNow();
      return;
    }

    // 2. Swill fertilization on nearby growing crop!
    if (slot.itemId === 'swill') {
      if (this.nearestInteractable?.type === 'crop' && this.nearestInteractable.cropId) {
        const idx = this.cropPlots.findIndex((p) => p.id === this.nearestInteractable!.cropId);
        if (idx >= 0 && !this.cropPlots[idx].harvested) {
          this.cropPlots[idx] = applySwillFertilizer(this.cropPlots[idx], 1);
          this.inventory = dropFromSlot(this.inventory, invIdx, false);
          this.refreshCropVisuals();
          this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
          this.audio.playPickup();
          const prog = getCropProgress(this.cropPlots[idx], Date.now());
          this.showToast(`以餿水施肥成功！加速生長 1 分鐘（距成熟尚餘 ${prog.remainingMinutes} 分鐘）`);
          this.emitHudNow();
          return;
        }
      }
      this.showToast('餿水不可食用，請於杜陵農田旁按右鍵對作物施肥！');
      return;
    }

    // 3. Eat food (no cooldown, heals immediately unless frozen!)
    const heal = getFoodHealAmount(slot);
    if (heal > 0) {
      if (hasStatus(this.playerCombat, 'water_freeze')) {
        this.showToast('玄冰封脈狀態中無法回復生命值！');
        return;
      }
      this.playerCombat.hp = Math.min(MAX_HP, this.playerCombat.hp + heal);
      this.inventory = dropFromSlot(this.inventory, invIdx, false);
      this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
      this.audio.playPickup();
      this.showToast(`食用 ${def.name}，回復 ${heal} 點生命值`);
      this.emitHudNow();
    }
  }

  // --- Interaction, Quests, Palaces, Theft Law ---

  public triggerInteract(): void {
    if (this.screen !== 'playing') return;

    // Check if near an alerted farmer to return stolen crops!
    if (this.stolenCount > 0) {
      const nearFarmer = this.actors.find(
        (a) => a.kind === 'farmer' && !a.dead && Math.hypot(a.x - this.px, a.z - this.pz) < 4.5,
      );
      if (nearFarmer) {
        this.resolveFarmerConfrontation(nearFarmer);
        return;
      }
    }

    const target = this.nearestInteractable;
    if (!target) return;

    if (target.type === 'loot' && target.itemId) {
      this.giveItem(target.itemId, target.count ?? 1);
      if (target.mesh) this.getActiveWorldGroup().remove(target.mesh);
      this.world.interactables = this.world.interactables.filter((i) => i.id !== target.id);
      this.audio.playPickup();
      this.showToast(`拾取了 ${ITEMS[target.itemId]?.name ?? target.itemId} ×${target.count ?? 1}`);
      this.checkQuestProgress('pick_gear');
      this.emitHudNow();
      return;
    }

    if (target.type === 'tree' || target.type === 'fruit_tree') {
      if ((target.harvestCooldown ?? 0) > 0) {
        this.showToast('此樹尚待恢復，請稍候再採');
        return;
      }
      target.harvestCooldown = 18;
      const itemId = target.type === 'fruit_tree' ? 'fruit' : 'firewood';
      const qty = target.type === 'fruit_tree' ? 2 : 3;
      this.giveItem(itemId, qty);
      this.audio.playHitImpact(false);
      this.spawnBurst(target.x, target.y + 2.2, target.z, target.type === 'fruit_tree' ? 0xf97316 : 0x92400e, 10);
      this.showToast(`獲得 ${ITEMS[itemId].name} ×${qty}`);
      this.emitHudNow();
      return;
    }

    if (target.type === 'crop' && target.cropId) {
      const plot = this.cropPlots.find((p) => p.id === target.cropId);
      if (!plot || plot.harvested) return;
      const prog = getCropProgress(plot, Date.now());
      if (!prog.mature) {
        this.showToast(`${plot.cropName} 尚在生長中（剩餘約 ${prog.remainingMinutes} 分鐘，可用餿水右鍵加速）`);
        return;
      }
      plot.harvested = true;
      this.refreshCropVisuals();
      this.giveItem(plot.cropItemId, 2);
      this.stolenCount += 2;
      this.stolenItemsLog.push(plot.cropItemId, plot.cropItemId);
      this.audio.playPickup();

      // Alert nearby Duling farmers!
      let spotted = false;
      for (const a of this.actors) {
        if (a.kind === 'farmer' && !a.dead && Math.hypot(a.x - this.px, a.z - this.pz) < 26) {
          a.alerted = true;
          spotted = true;
        }
      }
      this.showToast(
        spotted
          ? `盜採 ${plot.cropName} ×2 被杜陵農人發現！（已盜 ${this.stolenCount} 件，靠近農人按 G 歸還，或小心被綁送官府！）`
          : `悄悄採收 ${plot.cropName} ×2（累計盜採 ${this.stolenCount} 件）`,
      );
      this.emitHudNow();
      return;
    }

    if (target.type === 'stove') {
      this.callbacks.onOpenStove();
      return;
    }

    if (target.type === 'shop') {
      this.callbacks.onOpenShop();
      return;
    }

    if (target.type === 'yamen' && target.regionId) {
      this.visitYamen(target.regionId);
      return;
    }

    if (target.type === 'palace_door' && target.targetZone) {
      this.tryEnterPalace(target.targetZone);
      return;
    }

    if (target.type === 'palace_exit') {
      if (this.isTestWorld) {
        const ret = this.lastTestPalaceReturnPos ?? [0, 14];
        this.switchSceneZone('test_world', ret[0], ret[1]);
        this.showToast('已步出宮殿，返回設計者測試世界');
        return;
      }
      const exitX = this.sceneZone === 'weiyang_interior' ? -14 : 16;
      this.switchSceneZone('overworld', exitX, -18.5);
      this.showToast('已步出宮殿，返回長安皇城');
      return;
    }

    if (target.type === 'npc' && target.npcId) {
      this.talkToNpc(target.npcId);
    }
  }

  private visitYamen(regionId: RegionId): void {
    const region = REGIONS.find((r) => r.id === regionId);
    if (!region) return;
    if (!this.unlockedRegions.includes(regionId)) {
      this.unlockedRegions.push(regionId);
      this.callbacks.onUnlockedRegionsChange([...this.unlockedRegions]);
      this.audio.playSkillCast(587);
      this.showToast(`已點亮【${region.name}】區域地圖！可於各已解鎖官府間傳送（按 M 開啟地圖）`);
    } else {
      this.showToast(`身處 ${region.yamenName}，按 M 開啟地圖可傳送至其他已解鎖官府`);
    }

    if (regionId === 'changan') {
      this.checkQuestProgress('visit_changan_yamen');
    } else if (regionId === 'huaili') {
      this.checkQuestProgress('visit_huaili_yamen');
    }
    this.emitHudNow();
  }

  private tryEnterPalace(targetZone: SceneZone): void {
    const night = isNightHour(this.timeOfDay);
    if (!this.isTestWorld && !night && !this.hasPalaceDecree) {
      this.showToast('白日無詔不得入宮！請先至長安縣衙推進第一章領取詔令，或待入夜後攀爬宮牆潛入。');
      return;
    }
    if (this.isTestWorld && this.sceneZone === 'test_world') {
      this.lastTestPalaceReturnPos = [this.px, this.pz];
    }
    this.switchSceneZone(targetZone, 0, 14);
    this.audio.playDialogueChime();
    this.showToast(targetZone === 'weiyang_interior' ? '已步入未央宮前殿' : '已步入長樂宮正殿');
  }

  private switchSceneZone(zone: SceneZone, x: number, z: number): void {
    this.sceneZone = zone;
    this.world.overworldGroup.visible = zone === 'overworld';
    this.world.weiyangGroup.visible = zone === 'weiyang_interior';
    this.world.changleGroup.visible = zone === 'changle_interior';
    this.world.testWorldGroup.visible = zone === 'test_world';
    this.rainMesh.visible = this.isRaining && (zone === 'overworld' || zone === 'test_world');

    this.px = x;
    this.pz = z;
    this.py = this.getTerrainHeightAt(x, z);
    this.pvx = 0;
    this.pvy = 0;
    this.pvz = 0;
    this.isClimbing = false;
    if (zone !== 'test_world') {
      this.isFlying = false;
    }
    this.playerRig.root.position.set(this.px, this.py, this.pz);

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    const shoulderOffset = 0.85;
    const anchorX = this.px + cosY * shoulderOffset;
    const anchorY = this.py + 1.5;
    const anchorZ = this.pz - sinY * shoulderOffset;

    this.camCurrentPos.set(
      anchorX + sinY * cosP * this.camDist,
      anchorY + sinP * this.camDist + 0.35,
      anchorZ + cosY * cosP * this.camDist,
    );
    this.camCurrentLook.set(
      anchorX - sinY * 12,
      anchorY - sinP * 8 + 0.08,
      anchorZ - cosY * 12,
    );
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
    this.emitHudNow();
  }

  private resolveFarmerConfrontation(farmer: WorldActor): void {
    const verdict = evaluateTheftPenalty(this.stolenCount);
    // Return all stolen crop items in inventory
    for (const itemId of this.stolenItemsLog) {
      this.consumeItemFromInventory(itemId, 1);
    }
    this.stolenCount = 0;
    this.stolenItemsLog = [];
    farmer.alerted = false;

    if (verdict.executePlayer) {
      this.showToast(verdict.summary);
      this.triggerPlayerDeath();
      return;
    }
    if (verdict.fineCoins > 0) {
      this.coins = Math.max(0, this.coins - verdict.fineCoins);
    }
    this.showToast(verdict.summary);
    this.emitHudNow();
  }

  private talkToNpc(npcId: string): void {
    this.audio.playDialogueChime();
    if (this.coopPlayers > 1) {
      this.showToast('多人聯機狀態下無法推進主線或支線任務');
      return;
    }

    if (npcId === 'npc_elder') {
      const prologue = this.quests.find((q) => q.id === 'q_prologue');
      if (prologue && prologue.status === 'active') {
        this.completeObjective('q_prologue', 'obj_reach_home');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '里正老伯',
          title: '長安城東里正',
          lines: [
            `「${this.playerName}，你總算平安回到長安住屋了！屋前便是灶台，記得砍些薪柴、打些野味烹煮，加點西市買來的食鹽更是補血耐放。」`,
            '「聽聞今歲建元元年，景帝駕崩，十六歲太子劉徹剛剛即位為漢武帝，朝中銳意革新，長安縣丞正召募義士登錄戶籍。」',
            '「往西街走去便是長安縣衙，去拜訪縣丞即可開啟第一章，並點亮長安縣版圖！」',
          ],
          currentIndex: 0,
        });
      } else {
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '里正老伯',
          title: '長安城東里正',
          lines: [
            '「夜裡城內有繡衣使者巡邏，莫要輕舉妄動；若真遇上繡衣直指，據說身上帶有『夜行符印』。」',
          ],
          currentIndex: 0,
        });
      }
      return;
    }

    if (npcId === 'npc_magistrate') {
      const ch1 = this.quests.find((q) => q.id === 'q_ch1');
      const ch2 = this.quests.find((q) => q.id === 'q_ch2');
      if (ch1 && ch1.status === 'available') {
        this.activateQuest('q_ch1');
        this.hasPalaceDecree = true;
        this.visitYamen('changan');
        this.completeObjective('q_ch1', 'obj_ch1_yamen');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '長安縣丞',
          title: '京兆尹屬官',
          lines: [
            '「壯士來得正好！建元新政初行，陛下於未央宮召見賢良方正，特賜你入宮詔令一枚，白日可憑此詔進入未央宮。」',
            '「此外，西市郎官張騫與宮門外東方朔皆有要事相商（第一章附屬支線，切記於進入第二章前拜訪！）。」',
          ],
          currentIndex: 0,
        });
        return;
      }
      if (ch2 && ch2.status === 'available') {
        this.activateQuest('q_ch2');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '長安縣丞',
          title: '京兆尹屬官',
          lines: [
            '「西鄙槐里山道近來山賊橫行，且城內入夜後繡衣使者四出巡查。煩請赴槐里縣衙點亮地圖並剿滅至少兩名山賊，再回未央宮覆命。」',
          ],
          currentIndex: 0,
        });
        return;
      }
      this.callbacks.onDialogueChange({
        active: true,
        speaker: '長安縣丞',
        title: '京兆尹屬官',
        lines: ['「凡親赴各縣官府，地圖即由暗轉明，並可於已解鎖官府間每五分鐘傳送一次。」'],
        currentIndex: 0,
      });
      return;
    }

    if (npcId === 'npc_zhangqian') {
      const s1 = this.quests.find((q) => q.id === 'q_ch1_s1');
      if (s1 && (s1.status === 'available' || s1.status === 'active')) {
        s1.status = 'active';
        this.completeObjective('q_ch1_s1', 'obj_s1_talk');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '張騫',
          title: '漢郎官・未來博望侯',
          lines: [
            '「匈奴阻絕西域之道，陛下欲聯大月氏共擊之，張某願應募西行！多謝義士於西市相助籌糧，此二份太牢炙牛贈君防身。」',
          ],
          currentIndex: 0,
        });
      } else {
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '張騫',
          title: '漢郎官',
          lines: ['「萬里黃沙在前，吾輩漢家兒郎安能畏怯！」'],
          currentIndex: 0,
        });
      }
      return;
    }

    if (npcId === 'npc_dongfangshuo') {
      const s2 = this.quests.find((q) => q.id === 'q_ch1_s2');
      if (s2 && (s2.status === 'available' || s2.status === 'active')) {
        s2.status = 'active';
        this.completeObjective('q_ch1_s2', 'obj_s2_talk');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '東方朔',
          title: '太中大夫',
          lines: [
            '「哈哈！陛下欲廣開上林苑，朔以三不可諫之——民失農桑，國損賦稅！義士既有興致，這幾枚關中鮮果便送你解渴吧。」',
          ],
          currentIndex: 0,
        });
      } else {
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '東方朔',
          title: '太中大夫',
          lines: ['「陸沉於俗，避世金馬門，豈不快哉！」'],
          currentIndex: 0,
        });
      }
      return;
    }

    if (npcId === 'npc_simaxiangru') {
      const s21 = this.quests.find((q) => q.id === 'q_ch2_s1');
      if (s21 && (s21.status === 'available' || s21.status === 'active')) {
        s21.status = 'active';
        this.completeObjective('q_ch2_s1', 'obj_ch2_s1_talk');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '司馬相如',
          title: '中郎將・漢賦大家',
          lines: [
            '「觀杜陵嘉禾鬱鬱，乃知《上林賦》之末須歸於節儉恤民。與君論賦甚暢，贈熟肉兩份。」',
          ],
          currentIndex: 0,
        });
      } else {
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '司馬相如',
          title: '漢賦大家',
          lines: ['「田間作物須五日（實際百二十分鐘）方熟，聞說以餿水施肥亦可加速生長。」'],
          currentIndex: 0,
        });
      }
      return;
    }

    if (npcId === 'npc_emperor_wu') {
      const ch1 = this.quests.find((q) => q.id === 'q_ch1');
      const ch2 = this.quests.find((q) => q.id === 'q_ch2');
      if (ch1 && ch1.status === 'active') {
        this.completeObjective('q_ch1', 'obj_ch1_weiyang');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '漢武帝 劉徹',
          title: '大漢天子',
          lines: [
            `「${this.playerName}，朕初臨大寶，欲興太學、罷黜百家、北逐匈奴，然長樂宮太皇太后猶執黃老之治。」`,
            '「卿既懷五行陰陽武藝，可出宮留意西鄙槐里匪患，待回長安縣衙再領新命！」',
          ],
          currentIndex: 0,
        });
        return;
      }
      if (ch2 && ch2.status === 'active') {
        this.completeObjective('q_ch2', 'obj_ch2_report');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '漢武帝 劉徹',
          title: '大漢天子',
          lines: [
            '「槐里山賊既平，卿功不可沒！朕賜夜行符印一枚。他日可赴長樂宮殿內，共議大漢晚歲與民休息之策。」',
          ],
          currentIndex: 0,
        });
        return;
      }
      this.callbacks.onDialogueChange({
        active: true,
        speaker: '漢武帝 劉徹',
        title: '大漢天子',
        lines: ['「大漢疆域萬里，望卿遍歷關中諸縣，明察民情！」'],
        currentIndex: 0,
      });
      return;
    }

    if (npcId === 'npc_dowager_dou') {
      const ch3 = this.quests.find((q) => q.id === 'q_ch3');
      if (ch3 && (ch3.status === 'available' || ch3.status === 'active')) {
        ch3.status = 'active';
        this.completeObjective('q_ch3', 'obj_ch3_changle');
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '輪台史官',
          title: '長樂宮太史令',
          lines: [
            '「征和四年，陛下回首數十載開邊拓土、海內虛耗，終於頒下《輪台罪己詔》：『朕即位以來，所為狂悖，使天下愁苦，不可追悔。自今事有傷害百姓、糜費天下者，悉罷之！』」',
            '「一部漢武盛世史詩，自建元即位始，至輪台罪己終。然關中大地仍任君馳騁探索！」',
          ],
          currentIndex: 0,
        });
      } else {
        this.callbacks.onDialogueChange({
          active: true,
          speaker: '長樂宮史官',
          title: '宮中內史',
          lines: ['「長樂宮乃太皇太后居所，請先完成前兩章主線，再來見證《輪台罪己詔》。」'],
          currentIndex: 0,
        });
      }
      return;
    }

    if (npcId === 'npc_palace_guard') {
      this.callbacks.onDialogueChange({
        active: true,
        speaker: '皇宮侍衛',
        title: '北軍羽林衛',
        lines: [
          this.hasPalaceDecree
            ? '「既持有長安縣衙所發詔令，請逕自前往未央宮或長樂宮正門按 G 入殿。」'
            : '「白日無詔令不得擅闖皇宮！若待夜幕降臨……哼，宮牆雖高，本衛可不會放過任何翻牆之人。」',
        ],
        currentIndex: 0,
      });
    }
  }

  private activateQuest(questId: string): void {
    const q = this.quests.find((x) => x.id === questId);
    if (!q) return;
    q.status = 'active';
    this.activeNavQuestId = questId;

    // Unlock chapter side quests, and mark previous chapter's uncompleted side quests as MISSED!
    for (const sq of this.quests) {
      if (sq.type === 'side') {
        if (sq.chapter === q.chapter && sq.status === 'locked') {
          sq.status = 'available';
        } else if (sq.chapter < q.chapter && (sq.status === 'available' || sq.status === 'locked')) {
          sq.status = 'missed';
        }
      }
    }
    this.callbacks.onQuestsChange([...this.quests], this.activeNavQuestId);
  }

  private checkQuestProgress(event: 'pick_gear' | 'visit_changan_yamen' | 'visit_huaili_yamen' | 'bandit_kill'): void {
    if (event === 'pick_gear') {
      this.completeObjective('q_prologue', 'obj_pick_gear');
    } else if (event === 'visit_changan_yamen') {
      const ch1 = this.quests.find((q) => q.id === 'q_ch1');
      if (ch1 && ch1.status === 'active') {
        this.hasPalaceDecree = true;
        this.completeObjective('q_ch1', 'obj_ch1_yamen');
      }
    } else if (event === 'visit_huaili_yamen' || event === 'bandit_kill') {
      const ch2 = this.quests.find((q) => q.id === 'q_ch2');
      if (
        ch2 &&
        ch2.status === 'active' &&
        this.unlockedRegions.includes('huaili') &&
        this.banditKilledCount >= 2
      ) {
        this.completeObjective('q_ch2', 'obj_ch2_huaili');
      }
    }
  }

  private completeObjective(questId: string, objId: string): void {
    const q = this.quests.find((x) => x.id === questId);
    if (!q || q.status === 'completed') return;
    const obj = q.objectives.find((o) => o.id === objId);
    if (!obj || obj.done) return;
    obj.done = true;

    if (q.objectives.every((o) => o.done)) {
      q.status = 'completed';
      this.coins += q.rewardCoins;
      if (q.rewardItems) {
        for (const r of q.rewardItems) this.giveItem(r.itemId, r.count);
      }
      if (q.grantsPalaceDecree) this.hasPalaceDecree = true;

      if (q.type === 'main') {
        // Spec: Top-center completion banner + unlock next chapter availability (not forced immediately!)
        const chLabel = q.chapter === 0 ? '序章' : `第 ${q.chapter} 章`;
        this.chapterBanner = `${chLabel}【${q.title}】已完成！可前往觸發附屬支線劇情或與關鍵人物對話開啟下章`;
        this.chapterBannerTimer = 7.5;

        const nextMain = this.quests.find((x) => x.type === 'main' && x.chapter === q.chapter + 1);
        if (nextMain && nextMain.status === 'locked') {
          nextMain.status = 'available';
        }
        // Make current chapter's side quests available if any
        for (const sq of this.quests) {
          if (sq.type === 'side' && sq.chapter === q.chapter + 1 && sq.status === 'locked') {
            sq.status = 'available';
          }
        }
      } else {
        this.showToast(`支線完成：【${q.title}】（獲賞 ${q.rewardCoins} 錢）`);
      }
    }
    this.callbacks.onQuestsChange([...this.quests], this.activeNavQuestId);
    this.emitHudNow();
  }

  private toggleClimb(): void {
    if (this.isClimbing) {
      this.isClimbing = false;
      return;
    }
    const wall = this.findNearbyClimbableWall();
    if (wall) {
      this.isClimbing = true;
      this.pvy = 0;
      this.showToast('開始攀爬牆壁（按 W 上攀、Space 跳離；遇外伸屋簷將受阻）');
    } else {
      this.showToast('請靠近牆壁後再按 C 攀爬');
    }
  }

  private findNearbyClimbableWall() {
    const list = this.world.colliders[this.sceneZone];
    const pad = 0.85;
    for (const box of list) {
      if (!box.climbable) continue;
      if (
        this.px >= box.minX - pad &&
        this.px <= box.maxX + pad &&
        this.pz >= box.minZ - pad &&
        this.pz <= box.maxZ + pad &&
        this.py <= box.maxY + 0.5
      ) {
        return box;
      }
    }
    return null;
  }

  private getNearbyUnlockedYamenId(): RegionId | null {
    if (this.sceneZone !== 'overworld') return null;
    for (const r of REGIONS) {
      if (!this.unlockedRegions.includes(r.id)) continue;
      if (Math.hypot(this.px - r.yamenPos[0], this.pz - r.yamenPos[1]) < 9.5) {
        return r.id;
      }
    }
    return null;
  }

  public showToast(msg: string): void {
    this.toastMessage = msg;
    this.toastTimer = 4.2;
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleIdx];
      this.particleIdx = (this.particleIdx + 1) % this.particles.length;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 4.2;
      p.vx = Math.cos(ang) * spd;
      p.vy = 1.5 + Math.random() * 3.8;
      p.vz = Math.sin(ang) * spd;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.35;
      p.color.setHex(colorHex);
    }
  }

  private triggerPlayerDeath(): boolean {
    if (this.isTestWorld && this.testPreventDeath) {
      this.playerCombat.hp = MAX_HP;
      this.freezeClicksNeeded = 0;
      for (const a of this.actors) {
        if (!a.dead && (a.kind === 'xiuyi_envoy' || a.kind === 'xiuyi_chief')) {
          const dx = a.x - this.px;
          const dz = a.z - this.pz;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.6) {
            const nx = dist > 0.01 ? dx / dist : 1;
            const nz = dist > 0.01 ? dz / dist : 0;
            a.x += nx * 3.2;
            a.z += nz * 3.2;
            a.attackCooldown = 1.5;
            this.syncActorTransform(a);
          }
        }
      }
      this.audio.playSkillCast(659.25);
      this.spawnBurst(this.px, this.py + 1.1, this.pz, 0x4ade80, 20);
      this.showToast('【免死保護】生命值歸零，已立即回滿！');
      this.emitHudNow();
      return false;
    }
    this.isFlying = false;
    this.setScreen('dead');
    this.callbacks.onScreenChange('dead');
    return true;
  }

  // --- Main Simulation & Software-WebGL Paced Render Loop ---

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      if (this.disposed) return;
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTimeMs) / 1000;
      this.lastTimeMs = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.update(dt);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private update(dt: number): void {
    // Title / Intro camera flyover of Chang'an South Gate & Weiyang Palace
    if (this.screen === 'title' || this.screen === 'intro') {
      this.titleOrbitAngle += dt * 0.14;
      const camX = Math.sin(this.titleOrbitAngle) * 26;
      const camZ = 58 + Math.cos(this.titleOrbitAngle) * 14;
      this.camera.position.set(camX, 14 + Math.sin(this.titleOrbitAngle * 1.5) * 2, camZ);
      this.camera.lookAt(0, 5.5, 18);
      this.updateSkyAndLighting(dt);
      this.world.cloudGroup.rotation.y += dt * 0.008;
      return;
    }

    if (this.screen === 'paused' || this.screen === 'dead') {
      return;
    }

    // Hitstop pauses physics briefly while visual flashes & shake continue
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.6);
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      return;
    }

    // Timers
    if (this.chapterBannerTimer > 0) {
      this.chapterBannerTimer -= dt;
      if (this.chapterBannerTimer <= 0) this.chapterBanner = null;
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastMessage = null;
    }
    if (this.timeDialCooldown > 0) this.timeDialCooldown = Math.max(0, this.timeDialCooldown - dt);
    if (this.teleportCooldown > 0) this.teleportCooldown = Math.max(0, this.teleportCooldown - dt);

    // 1. Time of Day (24 real min = 24 game hours) & Weather (20% rain)
    this.updateTimeAndWeather(dt);
    this.updateSkyAndLighting(dt);

    // 2. Inventory Spoilage & Swill Penalties
    this.updateSpoilageAndSwill(dt);

    // 3. Player combat statuses & cooldowns
    tickSkillCooldowns(this.cooldowns, dt);
    const statusRes = tickCombatantStatuses(this.playerCombat, dt, this.isSwimming);
    if (statusRes.reboundDamage > 0) {
      this.showToast(`孤注陰冥結束，雙倍返還 ${statusRes.reboundDamage} 點傷害！`);
    }
    if (!hasStatus(this.playerCombat, 'yin_decoy')) {
      this.decoyGhost.visible = false;
    }

    // Metal Special Aura (enemies < 1m take max weapon damage every 1s)
    if (hasStatus(this.playerCombat, 'metal_aura')) {
      this.metalAuraTickAccum += dt;
      if (this.metalAuraTickAccum >= 1.0) {
        this.metalAuraTickAccum -= 1.0;
        const w = this.getEquippedWeapon();
        const swillPen = getSwillPenalties(countItemInInventory(this.inventory, 'swill'));
        const maxWeaponDmg = Math.round(
          w.damage * getOutgoingDamageMultiplier(this.playerCombat, swillPen.weaknessTier),
        );
        for (const a of this.actors) {
          if (!a.dead && (a.hostile || a.isAnimal) && Math.hypot(a.x - this.px, a.z - this.pz) < 2.2) {
            applyIncomingPhysicalDamage(a.combat, maxWeaponDmg);
            this.onActorDamaged(a, maxWeaponDmg, '劍氣凌霄');
          }
        }
      }
    }

    if (this.playerCombat.hp <= 0) {
      if (this.triggerPlayerDeath()) return;
    }

    // 4. Player Movement, Flight, Climbing, Swimming & Collisions
    this.updatePlayerPhysics(dt);

    // 5. Night Xiuyi Patrol Spawner & Actor AI
    if (this.sceneZone === 'overworld') {
      this.updateNightPatrolSpawns();
      this.updateActors(dt);
    } else if (this.sceneZone === 'test_world') {
      this.updateActors(dt);
    }

    // 6. Arrows, Particles, Rain & Interactables
    this.updateArrows(dt);
    if (this.playerCombat.hp <= 0) {
      if (this.triggerPlayerDeath()) return;
    }
    this.updateParticles(dt);
    this.updateRain(dt);
    this.updateNearestInteractable(dt);
    this.updateNavBeacon(dt);

    // 7. Third-person Diagonal Over-the-Shoulder Camera & Throttled HUD Sync (<= 10Hz)
    this.updateCamera(dt);
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHudNow();
    }
  }

  private updateTimeAndWeather(dt: number): void {
    if (this.targetTimeOfDay !== null) {
      let diff = this.targetTimeOfDay - this.timeOfDay;
      if (diff > 12) diff -= 24;
      if (diff < -12) diff += 24;
      if (Math.abs(diff) < 0.08) {
        this.timeOfDay = this.targetTimeOfDay;
        this.targetTimeOfDay = null;
      } else {
        this.timeOfDay = (this.timeOfDay + Math.sign(diff) * Math.min(Math.abs(diff), dt * 6.5) + 24) % 24;
      }
    } else {
      this.timeOfDay = (this.timeOfDay + (24 / DAY_DURATION_SECONDS) * dt) % 24;
    }

    // Clear Night Seal automatically at dawn
    if (this.nightSealActive && !isNightHour(this.timeOfDay)) {
      this.nightSealActive = false;
    }

    // Weather check every 60 seconds: 20% chance of rain
    this.weatherCheckTimer -= dt;
    if (this.weatherCheckTimer <= 0) {
      this.weatherCheckTimer = 60;
      this.isRaining = Math.random() < 0.2;
      this.rainMesh.visible = this.isRaining && (this.sceneZone === 'overworld' || this.sceneZone === 'test_world');
    }
  }

  private updateSkyAndLighting(dt: number): void {
    this.world.cloudGroup.rotation.y += dt * 0.005;

    if (this.sceneZone === 'weiyang_interior' || this.sceneZone === 'changle_interior') {
      this.scene.background = new THREE.Color(0x1b120e);
      if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.setHex(0x1b120e);
      }
      this.dirLight.intensity = 0.55;
      this.hemiLight.intensity = 0.55;
      return;
    }

    // Sun angle from timeOfDay (6 = sunrise, 12 = noon, 18 = sunset, 0 = midnight)
    const sunAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const dayFactor = THREE.MathUtils.clamp((sunY + 0.15) / 0.65, 0, 1);

    this.dirLight.position.set(this.px + sunX * 65, Math.max(12, sunY * 72 + 12), this.pz + 32);
    this.dirLight.target.position.set(this.px, 0, this.pz);

    // Warm golden dawn/dusk, crisp daytime sky, deep indigo night
    const nightSky = _colorA.setHex(0x141b2d);
    const daySky = _colorB.setHex(this.isRaining ? 0x5c6e7a : 0x89b4d4);
    const skyCol = nightSky.clone().lerp(daySky, dayFactor);
    if (dayFactor > 0.1 && dayFactor < 0.45) {
      skyCol.lerp(new THREE.Color(0xd98a5b), 0.35);
    }

    this.scene.background = skyCol;
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(skyCol);
    }

    this.dirLight.intensity = THREE.MathUtils.lerp(0.35, this.isRaining ? 1.1 : 1.9, dayFactor);
    this.dirLight.color.setHex(dayFactor < 0.35 ? 0x9db8e6 : dayFactor < 0.6 ? 0xffcb8c : 0xfff3d9);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.32, 0.78, dayFactor);

    // Street lanterns glow at night
    const nightGlow = 1 - dayFactor;
    for (const pt of this.world.lanternLights) {
      pt.intensity = nightGlow * 22;
    }
    for (const b of this.world.lanternBulbs) {
      (b.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.15 + nightGlow * 1.8;
    }
    for (const pt of this.world.testWorldLanternLights) {
      pt.intensity = nightGlow * 22;
    }
    for (const b of this.world.testWorldLanternBulbs) {
      (b.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.15 + nightGlow * 1.8;
    }
  }

  private updateSpoilageAndSwill(dt: number): void {
    const spoilRes = tickInventorySpoilage(this.inventory, dt);
    if (spoilRes.newlySpoiledCount > 0) {
      this.inventory = spoilRes.inventory;
      this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
      this.showToast(`有 ${spoilRes.newlySpoiledCount} 件食物已腐敗，轉化為「餿水」`);
    } else {
      this.inventory = spoilRes.inventory;
    }

    const swillCount = countItemInInventory(this.inventory, 'swill');
    const pen = getSwillPenalties(swillCount);
    if (pen.dotPercentPer5Min > 0) {
      this.swillDotAccum += dt;
      if (this.swillDotAccum >= 300) {
        this.swillDotAccum -= 300;
        const loss = Math.round((MAX_HP * pen.dotPercentPer5Min) / 100);
        this.playerCombat.hp = Math.max(0, this.playerCombat.hp - loss);
        this.showToast(`持有過量餿水惡臭蝕體，損失 ${loss} 點生命值！`);
      }
    }
  }

  private getSupportFloorY(x: number, z: number, currentY: number): number {
    let floor = this.getTerrainHeightAt(x, z);
    if (
      this.sceneZone === 'overworld' &&
      Math.abs(x) < 4.2 &&
      ((z < -41.5 && z > -54.5) || (z > 63.5 && z < 73.5))
    ) {
      floor = Math.max(floor, 0.4);
    }
    for (const box of this.world.colliders[this.sceneZone]) {
      if (
        x >= box.minX - 0.32 &&
        x <= box.maxX + 0.32 &&
        z >= box.minZ - 0.32 &&
        z <= box.maxZ + 0.32
      ) {
        if (box.tag === 'bridge' || currentY >= box.maxY - 0.35) {
          floor = Math.max(floor, box.maxY);
        }
      }
    }
    return floor;
  }

  private updatePlayerPhysics(dt: number): void {
    const kb = this.keyBindings;

    // Bow charging while holding Q
    if (this.isDrawingBow) {
      this.bowCharge = Math.min(1, this.bowCharge + dt * 1.15);
      this.playerYaw = this.camYaw + Math.PI;
    }

    // Swimming detection
    let inWater = false;
    let waterSurfY = -0.35;
    if (!this.isFlying) {
      if (this.sceneZone === 'overworld') {
        for (const wz of this.world.waterZones) {
          if (this.px >= wz.minX && this.px <= wz.maxX && this.pz >= wz.minZ && this.pz <= wz.maxZ) {
            const onBridge = Math.abs(this.px) < 4.2 && this.py >= 0.15;
            if (!onBridge) {
              inWater = true;
              waterSurfY = wz.surfaceY;
            }
            break;
          }
        }
      } else if (this.sceneZone === 'test_world') {
        for (const wz of this.world.testWorldWaterZones) {
          if (this.px >= wz.minX && this.px <= wz.maxX && this.pz >= wz.minZ && this.pz <= wz.maxZ) {
            const support = this.getSupportFloorY(this.px, this.pz, this.py);
            if (support < wz.surfaceY) {
              inWater = true;
              waterSurfY = wz.surfaceY;
            }
            break;
          }
        }
      }
    }
    this.isSwimming = inWater;

    // Input direction
    let moveForward = 0;
    let moveRight = 0;
    if (!this.modalBlockingMove && !hasStatus(this.playerCombat, 'wood_root')) {
      if (this.keysHeld.has(kb.forward) || this.keysHeld.has('ArrowUp')) moveForward += 1;
      if (this.keysHeld.has(kb.backward) || this.keysHeld.has('ArrowDown')) moveForward -= 1;
      if (this.keysHeld.has(kb.right) || this.keysHeld.has('ArrowRight')) moveRight += 1;
      if (this.keysHeld.has(kb.left) || this.keysHeld.has('ArrowLeft')) moveRight -= 1;
    }

    // Climbing mode (C near wall)
    if (this.isClimbing && !this.isFlying) {
      const wall = this.findNearbyClimbableWall();
      if (!wall) {
        this.isClimbing = false;
      } else {
        const climbSpeed = 4.2;
        if (moveForward > 0) {
          const nextY = this.py + climbSpeed * dt;
          // Spec: Outward-extending eaves physically block climbing upward!
          if (wall.eaveBlockY !== undefined && nextY >= wall.eaveBlockY) {
            this.py = wall.eaveBlockY;
            this.showToast('上方有向外延伸的屋簷阻擋，無法繼續攀爬！');
          } else if (nextY >= wall.maxY) {
            // Reached top of climbable wall (e.g. Imperial Palace Wall at night!) -> vault over!
            this.py = wall.maxY + 0.1;
            const fwdX = -Math.sin(this.camYaw);
            const fwdZ = -Math.cos(this.camYaw);
            this.px += fwdX * 1.4;
            this.pz += fwdZ * 1.4;
            this.isClimbing = false;
          } else {
            this.py = nextY;
          }
        } else if (moveForward < 0) {
          const floor = this.getTerrainHeightAt(this.px, this.pz);
          this.py = Math.max(floor, this.py - climbSpeed * dt);
          if (this.py <= floor + 0.05) this.isClimbing = false;
        }
        if (this.jumpBufferTimer > 0) {
          this.jumpBufferTimer = 0;
          this.isClimbing = false;
          this.pvy = 6.5;
        }
        this.playerRig.root.position.set(this.px, this.py, this.pz);
        this.animatePlayerRig(dt, Math.abs(moveForward));
        return;
      }
    }

    // Horizontal movement speed with HP ratio, swimming, slow tiers, and Yang Speed buff
    const swillPen = getSwillPenalties(countItemInInventory(this.inventory, 'swill'));
    const slowTier = getEffectiveSlowTier(this.playerCombat, swillPen.slowTier);
    const speedMult = calculateMoveSpeedMultiplier({
      hp: this.playerCombat.hp,
      isSwimming: this.isSwimming,
      isSprinting: this.isSprinting && !this.isDrawingBow,
      slowTier,
      hasYangSpeedBuff: Boolean(hasStatus(this.playerCombat, 'yang_speed')),
    });
    const baseWalkSpeed = this.isFlying ? 12.5 : 5.6;
    const speed = this.isFlying
      ? baseWalkSpeed * (this.isSprinting && !this.isDrawingBow ? 1.72 : 1.0)
      : baseWalkSpeed * speedMult;

    let movingMag = 0;
    if (moveForward !== 0 || moveRight !== 0) {
      const len = Math.hypot(moveForward, moveRight);
      const nf = moveForward / len;
      const nr = moveRight / len;
      // Camera forward on XZ is (-sin(camYaw), -cos(camYaw)), right is (cos(camYaw), -sin(camYaw))
      const sinY = Math.sin(this.camYaw);
      const cosY = Math.cos(this.camYaw);
      const dirX = -sinY * nf + cosY * nr;
      const dirZ = -cosY * nf - sinY * nr;

      this.pvx = dirX * speed;
      this.pvz = dirZ * speed;
      movingMag = speed;

      if (!this.isDrawingBow) {
        const targetYaw = Math.atan2(dirX, dirZ);
        let diff = targetYaw - this.playerYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.playerYaw += diff * Math.min(1, dt * 12);
      }
    } else {
      this.pvx *= Math.max(0, 1 - dt * 12);
      this.pvz *= Math.max(0, 1 - dt * 12);
    }

    // Apply horizontal motion & resolve strict solid wall + round pillar collisions
    const worldBound = this.sceneZone === 'test_world' ? 118 : 92;
    let nextX = THREE.MathUtils.clamp(this.px + this.pvx * dt, -worldBound, worldBound);
    let nextZ = THREE.MathUtils.clamp(this.pz + this.pvz * dt, -worldBound, worldBound);

    // Daytime Palace Gate Guard barrier (unless holding decree or nighttime!)
    if (
      this.sceneZone === 'overworld' &&
      !isNightHour(this.timeOfDay) &&
      !this.hasPalaceDecree &&
      nextZ < -13.6 &&
      this.pz >= -13.6 &&
      Math.abs(nextX) < 5.5
    ) {
      nextZ = -13.6;
      this.showToast('皇宮侍衛：「白日無詔令不得進入皇宮！」（請至長安縣衙領詔，或入夜後按 C 攀爬宮牆）');
    }

    const resolved = this.resolveCollisions(nextX, nextZ, this.py);
    this.px = resolved.x;
    this.pz = resolved.z;

    // Vertical physics (Flight mode in Test World vs Gravity / Swimming)
    const effectiveFloor = this.getSupportFloorY(this.px, this.pz, this.py);
    if (this.isFlying && this.isTestWorld && this.sceneZone === 'test_world') {
      let flyVy = 0;
      if (!this.modalBlockingMove) {
        if (this.keysHeld.has(kb.jump)) flyVy += 10.5;
        if (this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight') || this.keysHeld.has(kb.climb)) {
          flyVy -= 10.5;
        }
      }
      this.pvy = flyVy;
      this.py = THREE.MathUtils.clamp(this.py + this.pvy * dt, effectiveFloor, 65);
      this.grounded = false;
      this.jumpBufferTimer = 0;
    } else if (this.isSwimming) {
      this.py = THREE.MathUtils.damp(this.py, waterSurfY - 0.85, 6, dt);
      this.pvy = 0;
      this.grounded = true;
    } else {
      if (this.grounded) this.coyoteTimer = 0.1;
      else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

      if (this.jumpBufferTimer > 0) {
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
        if (this.coyoteTimer > 0) {
          this.pvy = 8.4;
          this.grounded = false;
          this.coyoteTimer = 0;
          this.jumpBufferTimer = 0;
        }
      }

      this.pvy -= 21 * dt;
      this.py += this.pvy * dt;

      if (this.py <= effectiveFloor) {
        this.py = effectiveFloor;
        this.pvy = 0;
        this.grounded = true;
      } else {
        this.grounded = false;
      }
    }

    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.playerYaw;
    this.animatePlayerRig(dt, movingMag);
  }

  private resolveCollisions(nx: number, nz: number, py: number): { x: number; z: number } {
    let x = nx;
    let z = nz;
    const r = 0.48;

    // 1. Solid Building Wall AABBs (cannot pass through walls!)
    for (const box of this.world.colliders[this.sceneZone]) {
      if (box.tag === 'bridge') continue;
      if (py >= box.maxY - 0.25) continue;
      if (x + r > box.minX && x - r < box.maxX && z + r > box.minZ && z - r < box.maxZ) {
        const penLeft = x + r - box.minX;
        const penRight = box.maxX - (x - r);
        const penTop = z + r - box.minZ;
        const penBottom = box.maxZ - (z - r);
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);
        if (minPen === penLeft) x = box.minX - r;
        else if (minPen === penRight) x = box.maxX + r;
        else if (minPen === penTop) z = box.minZ - r;
        else z = box.maxZ + r;
      }
    }

    // 2. Round Colonnade Pillars (true circular push-out so player walks smoothly around columns!)
    for (const p of this.world.pillars[this.sceneZone]) {
      if (py >= p.maxY) continue;
      const dx = x - p.x;
      const dz = z - p.z;
      const dist = Math.hypot(dx, dz);
      const minD = r + p.radius;
      if (dist < minD && dist > 0.0001) {
        x = p.x + (dx / dist) * minD;
        z = p.z + (dz / dist) * minD;
      }
    }

    return { x, z };
  }

  private animatePlayerRig(dt: number, speedMag: number): void {
    this.walkCycleDist += speedMag * dt * 1.45;
    const swing = speedMag > 0.2 ? Math.sin(this.walkCycleDist) * 0.65 : 0;

    if (this.isFlying) {
      const tilt = speedMag > 0.5 ? 0.34 : 0.08;
      this.playerRig.bodyGroup.rotation.x = THREE.MathUtils.damp(this.playerRig.bodyGroup.rotation.x, tilt, 8, dt);
      this.playerRig.leftLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.leftLeg.rotation.x, 0.25, 8, dt);
      this.playerRig.rightLeg.rotation.x = THREE.MathUtils.damp(this.playerRig.rightLeg.rotation.x, 0.12, 8, dt);
      this.playerRig.leftArm.rotation.x = this.isDrawingBow ? -1.4 : 0.45;
      if (this.swordSwingTimer > 0) {
        this.swordSwingTimer = Math.max(0, this.swordSwingTimer - dt);
        this.playerRig.rightArm.rotation.x = -1.7 + (1 - this.swordSwingTimer / 0.28) * 2.2;
      } else {
        this.playerRig.rightArm.rotation.x = this.isDrawingBow ? -1.2 : 0.45;
      }
    } else if (this.isSwimming) {
      this.playerRig.bodyGroup.rotation.x = THREE.MathUtils.damp(this.playerRig.bodyGroup.rotation.x, 0.72, 8, dt);
      this.playerRig.leftArm.rotation.x = Math.sin(performance.now() * 0.007) * 0.9 - 0.8;
      this.playerRig.rightArm.rotation.x = -Math.sin(performance.now() * 0.007) * 0.9 - 0.8;
    } else {
      this.playerRig.bodyGroup.rotation.x = THREE.MathUtils.damp(this.playerRig.bodyGroup.rotation.x, 0, 10, dt);
      this.playerRig.leftLeg.rotation.x = swing;
      this.playerRig.rightLeg.rotation.x = -swing;
      this.playerRig.leftArm.rotation.x = this.isDrawingBow ? -1.4 : -swing * 0.8;
      if (this.swordSwingTimer > 0) {
        this.swordSwingTimer = Math.max(0, this.swordSwingTimer - dt);
        this.playerRig.rightArm.rotation.x = -1.7 + (1 - this.swordSwingTimer / 0.28) * 2.2;
      } else {
        this.playerRig.rightArm.rotation.x = this.isDrawingBow ? -1.2 : swing * 0.8;
      }
    }

    // Elemental aura ring feedback
    const auraMat = this.playerRig.auraRing.material as THREE.MeshBasicMaterial;
    const showAura = this.primedSkill !== null || this.playerCombat.effects.length > 0;
    auraMat.color.setHex(ELEMENTS[this.activeElement].hex);
    auraMat.opacity = showAura ? 0.62 : 0;
    this.playerRig.auraRing.rotation.z += dt * 1.6;
  }

  private updateNightPatrolSpawns(): void {
    const night = isNightHour(this.timeOfDay);
    if (night && !this.nightSpawnedForCycle) {
      this.nightSpawnedForCycle = true;
      // Spawn patrolling Xiuyi Envoys inside Chang'an every night!
      this.addActor('xiuyi_n1', 'xiuyi_envoy', -10, 20);
      this.addActor('xiuyi_n2', 'xiuyi_envoy', 12, 6);
      this.addActor('xiuyi_n3', 'xiuyi_envoy', 0, -4);
      // 25% chance each night for Xiuyi Chief (繡衣直指) to accompany them!
      if (Math.random() < 0.25) {
        this.addActor('xiuyi_chief_n', 'xiuyi_chief', -6, 6);
        this.showToast('入夜警訊：繡衣直指親率繡衣使者夜巡長安！');
      } else {
        this.showToast('入夜警訊：繡衣使者已於長安城內展開夜巡，切勿被擒！');
      }
    } else if (!night && this.nightSpawnedForCycle) {
      this.nightSpawnedForCycle = false;
      // Despawn night envoys at sunrise
      this.actors = this.actors.filter((a) => {
        if (a.kind === 'xiuyi_envoy' || a.kind === 'xiuyi_chief') {
          this.world.overworldGroup.remove(a.mesh);
          this.world.overworldGroup.remove(a.contactShadow);
          return false;
        }
        return true;
      });
    }
  }

  private updateActors(dt: number): void {
    const playerHidden = Boolean(hasStatus(this.playerCombat, 'yin_decoy'));
    let activeAttackers = 0;

    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];

      if (a.dead) {
        a.deathTimer -= dt;
        a.mesh.rotation.x = THREE.MathUtils.lerp(a.mesh.rotation.x, Math.PI * 0.48, dt * 8);
        if (a.deathTimer <= 0) {
          this.getActiveWorldGroup().remove(a.mesh);
          this.getActiveWorldGroup().remove(a.contactShadow);
          this.actors.splice(i, 1);
        }
        continue;
      }

      // Tick actor combat statuses (burn, poison, drown, root, slow, freeze)
      tickCombatantStatuses(a.combat, dt, false);
      if (a.combat.hp <= 0) {
        this.killActor(a);
        continue;
      }

      if (a.hitFlashTimer > 0) {
        a.hitFlashTimer -= dt;
        a.mesh.scale.setScalar(a.isBoss ? 1.24 : 1.08);
      } else {
        a.mesh.scale.setScalar(a.isBoss ? 1.15 : 1.0);
      }

      a.attackCooldown = Math.max(0, a.attackCooldown - dt);
      const rooted = Boolean(hasStatus(a.combat, 'wood_root'));
      const slowTier = getEffectiveSlowTier(a.combat);
      const moveSpeed = rooted ? 0 : a.speed * Math.max(0.35, 1 - slowTier * 0.12);

      const dx = this.px - a.x;
      const dz = this.pz - a.z;
      const distToPlayer = Math.hypot(dx, dz);

      // 1. Livestock AI: wander peacefully, flee when hurt
      if (a.isAnimal) {
        if (a.alerted && distToPlayer < 16) {
          const awayX = -dx / Math.max(0.1, distToPlayer);
          const awayZ = -dz / Math.max(0.1, distToPlayer);
          a.x += awayX * moveSpeed * dt;
          a.z += awayZ * moveSpeed * dt;
          a.yaw = Math.atan2(awayX, awayZ);
        } else {
          a.wanderTimer -= dt;
          if (a.wanderTimer <= 0) {
            a.wanderTimer = 2.5 + Math.random() * 4;
            a.wanderAngle = Math.random() * Math.PI * 2;
          }
          a.x += Math.sin(a.wanderAngle) * moveSpeed * 0.38 * dt;
          a.z += Math.cos(a.wanderAngle) * moveSpeed * 0.38 * dt;
          a.yaw = a.wanderAngle;
        }
        this.syncActorTransform(a);
        continue;
      }

      // 2. Duling Farmer AI: chase thief if crops stolen; catch => Han law resolution!
      if (a.kind === 'farmer') {
        if (a.alerted && this.stolenCount > 0 && !playerHidden) {
          if (distToPlayer < 2.2) {
            this.resolveFarmerConfrontation(a);
          } else {
            a.x += (dx / distToPlayer) * moveSpeed * dt;
            a.z += (dz / distToPlayer) * moveSpeed * dt;
            a.yaw = Math.atan2(dx, dz);
          }
        }
        this.syncActorTransform(a);
        continue;
      }

      // 3. Hostile Enemies (Bandits, Xiuyi Envoys, Xiuyi Chief)
      const xiuyiIgnores =
        (a.kind === 'xiuyi_envoy' || a.kind === 'xiuyi_chief') && this.nightSealActive && !a.alerted;

      if (!playerHidden && !xiuyiIgnores && distToPlayer < a.aggroRange) {
        a.alerted = true;
      }

      if (a.alerted && !playerHidden && !xiuyiIgnores) {
        a.yaw = Math.atan2(dx, dz);

        // Spec: If caught by Xiuyi Envoy without Night Seal => instant execution!
        if (a.kind === 'xiuyi_envoy' && !this.nightSealActive && distToPlayer < 1.65) {
          this.showToast('遭繡衣使者當場擒獲，依漢律處以死刑！');
          this.triggerPlayerDeath();
          return;
        }

        // Ranged kiter vs Melee chaser behavior policies
        if (a.ranged) {
          if (distToPlayer > a.attackRange) {
            a.x += (dx / distToPlayer) * moveSpeed * dt;
            a.z += (dz / distToPlayer) * moveSpeed * dt;
          } else if (distToPlayer < 7.5) {
            // Kite backward
            a.x -= (dx / distToPlayer) * moveSpeed * 0.65 * dt;
            a.z -= (dz / distToPlayer) * moveSpeed * 0.65 * dt;
          }
        } else if (distToPlayer > a.attackRange) {
          a.x += (dx / distToPlayer) * moveSpeed * dt;
          a.z += (dz / distToPlayer) * moveSpeed * dt;
        }

        // Attack telegraph & crowd token budget (<= 3 simultaneous attackers)
        if (distToPlayer <= a.attackRange + 0.5 && a.attackCooldown <= 0 && activeAttackers < 3) {
          activeAttackers++;
          if (!a.isWindingUp) {
            a.isWindingUp = true;
            a.windupTimer = 0.45; // Clear windup telegraph!
          } else {
            a.windupTimer -= dt;
            a.mesh.position.y = a.y + Math.sin(a.windupTimer * 22) * 0.08;
            if (a.windupTimer <= 0) {
              a.isWindingUp = false;
              a.attackCooldown = a.ranged ? 2.4 : 1.5;
              this.executeEnemyAttack(a);
            }
          }
        }
      } else {
        // Patrol / idle around home post
        a.wanderTimer -= dt;
        if (a.wanderTimer <= 0) {
          a.wanderTimer = 3 + Math.random() * 3;
          a.wanderAngle = Math.random() * Math.PI * 2;
        }
        const patrolDist = Math.hypot(a.x - a.homeX, a.z - a.homeZ);
        if (patrolDist > 12) {
          a.wanderAngle = Math.atan2(a.homeX - a.x, a.homeZ - a.z);
        }
        a.x += Math.sin(a.wanderAngle) * moveSpeed * 0.28 * dt;
        a.z += Math.cos(a.wanderAngle) * moveSpeed * 0.28 * dt;
        a.yaw = a.wanderAngle;
      }

      this.syncActorTransform(a);
    }
  }

  private executeEnemyAttack(actor: WorldActor): void {
    if (actor.ranged) {
      // Enemy bow shoots an arrow dealing 50 HP damage per spec!
      const dx = this.px - actor.x;
      const dy = this.py + 1.0 - (actor.y + 1.3);
      const dz = this.pz - actor.z;
      const dist = Math.max(1, Math.hypot(dx, dz));
      const spd = 22;

      const ag = new THREE.Group();
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6),
        new THREE.MeshStandardMaterial({ color: 0xdc2626 }),
      );
      shaft.rotation.x = Math.PI / 2;
      ag.add(shaft);
      ag.position.set(actor.x, actor.y + 1.3, actor.z);
      this.scene.add(ag);

      this.arrows.push({
        mesh: ag,
        x: actor.x,
        y: actor.y + 1.3,
        z: actor.z,
        vx: (dx / dist) * spd,
        vy: (dy / dist) * spd + dist * 0.18,
        vz: (dz / dist) * spd,
        fromPlayer: false,
        damage: 50, // Exact spec: arrow deals 50 HP
        primedSkill: null,
        age: 0,
        alive: true,
      });
      this.audio.playBowRelease();
    } else {
      // Spec: Sword slash deals variable body-part damage up to max 150 HP!
      const partMultiplier = [0.55, 0.75, 1.0][Math.floor(Math.random() * 3)];
      const rawDamage = Math.round(150 * partMultiplier);
      const res = applyIncomingPhysicalDamage(this.playerCombat, rawDamage);
      if (res.reflectedDamage > 0) {
        actor.combat.hp = Math.max(0, actor.combat.hp - res.reflectedDamage);
        this.showToast(`不動反震反彈 ${res.reflectedDamage} 點傷害予 ${actor.name}！`);
        if (actor.combat.hp <= 0) this.killActor(actor);
      } else if (res.actualDamage > 0) {
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.45);
        this.audio.playHitImpact(true);
        this.showToast(`遭 ${actor.name} 斬擊（-${res.actualDamage} 生命值）`);
      }
    }
  }

  private syncActorTransform(a: WorldActor): void {
    const bound = this.sceneZone === 'test_world' ? 115 : 90;
    a.x = THREE.MathUtils.clamp(a.x, -bound, bound);
    a.z = THREE.MathUtils.clamp(a.z, -bound, bound);
    a.y = this.getTerrainHeightAt(a.x, a.z);
    a.mesh.position.set(a.x, a.y, a.z);
    a.mesh.rotation.y = a.yaw;
    a.contactShadow.position.set(a.x, a.y + 0.02, a.z);
  }

  private updateArrows(dt: number): void {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const ar = this.arrows[i];
      ar.age += dt;
      // Spec: Arrow falls gradually under gravity!
      ar.vy -= 14.5 * dt;
      ar.x += ar.vx * dt;
      ar.y += ar.vy * dt;
      ar.z += ar.vz * dt;
      ar.mesh.position.set(ar.x, ar.y, ar.z);
      ar.mesh.lookAt(ar.x + ar.vx, ar.y + ar.vy, ar.z + ar.vz);

      let remove = ar.age > 4.5 || ar.y < this.getTerrainHeightAt(ar.x, ar.z);

      if (!remove && ar.fromPlayer && (this.sceneZone === 'overworld' || this.sceneZone === 'test_world')) {
        for (const a of this.actors) {
          if (a.dead || (!a.hostile && !a.isAnimal)) continue;
          if (Math.hypot(a.x - ar.x, a.z - ar.z) < 0.95 && Math.abs(a.y + 1.0 - ar.y) < 1.2) {
            const swillPen = getSwillPenalties(countItemInInventory(this.inventory, 'swill'));
            const strike = resolveWeaponStrike({
              attacker: this.playerCombat,
              target: a.combat,
              baseDamage: ar.damage,
              element: this.activeElement,
              primedSkill: ar.primedSkill,
              cooldowns: this.cooldowns,
              swillWeaknessTier: swillPen.weaknessTier,
            });
            this.onActorDamaged(a, strike.damageDealt, strike.triggeredEffect);
            remove = true;
            break;
          }
        }
      } else if (!remove && !ar.fromPlayer) {
        if (Math.hypot(this.px - ar.x, this.pz - ar.z) < 0.85 && Math.abs(this.py + 1.0 - ar.y) < 1.1) {
          const res = applyIncomingPhysicalDamage(this.playerCombat, 50);
          if (res.actualDamage > 0) {
            this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.3);
            this.audio.playHitImpact(false);
            this.showToast(`中箭受傷（-${res.actualDamage} 生命值）`);
          }
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(ar.mesh);
        this.arrows.splice(i, 1);
      }
    }
  }

  private updateParticles(dt: number): void {
    const m = new THREE.Matrix4();
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        m.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, m);
        continue;
      }
      p.vy -= 9.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const sc = 1 - p.life / p.maxLife;
      m.makeTranslation(p.x, p.y, p.z).scale(_v3A.set(sc, sc, sc));
      this.particleMesh.setMatrixAt(i, m);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (dirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateRain(dt: number): void {
    if (!this.rainMesh.visible) return;
    const m = new THREE.Matrix4();
    for (let i = 0; i < this.rainDrops.length; i++) {
      const d = this.rainDrops[i];
      d.y -= d.speed * dt;
      if (d.y < 0) {
        d.y = 20 + Math.random() * 6;
        d.x = this.px + (Math.random() - 0.5) * 44;
        d.z = this.pz + (Math.random() - 0.5) * 44;
      }
      m.makeTranslation(d.x, d.y, d.z);
      this.rainMesh.setMatrixAt(i, m);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  private updateNearestInteractable(dt: number): void {
    let best: InteractablePoint | null = null;
    let bestDist = Infinity;

    for (const item of this.world.interactables) {
      if ((item.harvestCooldown ?? 0) > 0) {
        item.harvestCooldown = Math.max(0, (item.harvestCooldown ?? 0) - dt);
      }
      if (item.zone !== this.sceneZone) continue;
      if (item.type === 'crop' && item.cropId) {
        const plot = this.cropPlots.find((p) => p.id === item.cropId);
        if (plot?.harvested) continue;
      }
      const d = Math.hypot(item.x - this.px, item.z - this.pz);
      if (d <= item.radius && d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    this.nearestInteractable = best;
  }

  private updateNavBeacon(dt: number): void {
    const obj = this.getActiveNavObjective();
    if (!obj || obj.targetZone !== this.sceneZone) {
      this.navBeaconMesh.visible = false;
      return;
    }
    this.navBeaconMesh.visible = true;
    const bx = obj.targetPos[0];
    const bz = obj.targetPos[2];
    const by = this.getTerrainHeightAt(bx, bz) + 3.4 + Math.sin(performance.now() * 0.004) * 0.35;
    this.navBeaconMesh.position.set(bx, by, bz);
    this.navBeaconMesh.rotation.y += dt * 2.2;
  }

  private getActiveNavObjective() {
    if (!this.activeNavQuestId) return null;
    const q = this.quests.find((x) => x.id === this.activeNavQuestId);
    if (!q || q.status === 'completed' || q.status === 'missed') return null;
    return q.objectives.find((o) => !o.done) ?? null;
  }

  private updateCamera(dt: number): void {
    // Diagonal Over-the-Shoulder Third-person view (斜肩視角); zooms slightly tighter when drawing bow
    const dist = this.isDrawingBow ? 3.0 : this.camDist;
    const pitch = this.isDrawingBow ? THREE.MathUtils.clamp(this.camPitch, -0.25, 0.55) : this.camPitch;
    const shoulderOffset = this.isDrawingBow ? 0.72 : 0.85;

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);

    const anchorX = this.px + cosY * shoulderOffset;
    const anchorY = this.py + (this.isDrawingBow ? 1.55 : 1.5);
    const anchorZ = this.pz - sinY * shoulderOffset;

    _camGoal.set(
      anchorX + sinY * cosP * dist,
      anchorY + sinP * dist + 0.35,
      anchorZ + cosY * cosP * dist,
    );

    // Keep camera above terrain
    const camFloor = this.getTerrainHeightAt(_camGoal.x, _camGoal.z) + 0.6;
    if (_camGoal.y < camFloor) _camGoal.y = camFloor;

    // Swill > 300 dizzy irregular camera wobble!
    const swillPen = getSwillPenalties(countItemInInventory(this.inventory, 'swill'));
    let swayX = 0;
    let swayY = 0;
    if (swillPen.dizzy) {
      const t = performance.now() * 0.0025;
      swayX = Math.sin(t * 2.3) * 0.45;
      swayY = Math.cos(t * 1.7) * 0.35;
    }

    // Impact trauma shake
    const shake = this.cameraTrauma * this.cameraTrauma * 0.4;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;

    const k = 1 - Math.exp(-12 * dt);
    this.camCurrentPos.lerp(_camGoal, k);
    this.camera.position.set(
      this.camCurrentPos.x + swayX + shakeX,
      this.camCurrentPos.y + swayY + shakeY,
      this.camCurrentPos.z,
    );

    _camTarget.set(
      anchorX - sinY * 12,
      anchorY - sinP * 8 + 0.08,
      anchorZ - cosY * 12,
    );
    this.camCurrentLook.lerp(_camTarget, k);
    this.camera.lookAt(this.camCurrentLook);
  }

  private projectToScreen(wx: number, wy: number, wz: number): { x: number; y: number; visible: boolean } {
    _v3Proj.set(wx, wy, wz).project(this.camera);
    const visible = _v3Proj.z >= -1 && _v3Proj.z <= 1;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    return {
      x: (_v3Proj.x * 0.5 + 0.5) * w,
      y: (-_v3Proj.y * 0.5 + 0.5) * h,
      visible,
    };
  }

  private emitHudNow(): void {
    const region = getRegionAtPosition(this.px, this.pz);
    const swillCount = countItemInInventory(this.inventory, 'swill');
    const swillPen = getSwillPenalties(swillCount);

    // Floating enemy health bars above heads
    const enemyBars: HudSnapshot['enemyBars'] = [];
    if (this.sceneZone === 'overworld' || this.sceneZone === 'test_world') {
      for (const a of this.actors) {
        if (a.dead) continue;
        const dist = Math.hypot(a.x - this.px, a.z - this.pz);
        if (dist > 26) continue;
        if (!a.hostile && a.combat.hp === a.combat.maxHp) continue;
        const proj = this.projectToScreen(a.x, a.y + (a.isBoss ? 2.45 : a.isAnimal ? 1.15 : 2.15), a.z);
        if (proj.visible) {
          const statuses: string[] = [];
          if (hasStatus(a.combat, 'wood_root')) statuses.push('束縛');
          if (hasStatus(a.combat, 'wood_poison')) statuses.push('中毒');
          if (hasStatus(a.combat, 'fire_burn')) statuses.push('燃燒');
          if (hasStatus(a.combat, 'fire_detonate')) statuses.push('引爆');
          if (hasStatus(a.combat, 'water_drown')) statuses.push('溺水');
          if (hasStatus(a.combat, 'water_freeze')) statuses.push('冰凍');
          if (hasStatus(a.combat, 'slow')) statuses.push('緩速');
          enemyBars.push({
            id: a.id,
            name: a.name,
            hp: Math.ceil(a.combat.hp),
            maxHp: a.combat.maxHp,
            screenX: proj.x,
            screenY: proj.y,
            visible: true,
            isBoss: a.isBoss,
            statuses,
          });
        }
      }
    }

    // Yellow Navigation marker projection
    let navTarget: HudSnapshot['navTarget'] = null;
    const navObj = this.getActiveNavObjective();
    if (navObj && navObj.targetZone === this.sceneZone) {
      const tx = navObj.targetPos[0];
      const tz = navObj.targetPos[2];
      const ty = (this.sceneZone === 'overworld' ? groundHeightAt(tx, tz) : 0) + 3.2;
      const proj = this.projectToScreen(tx, ty, tz);
      navTarget = {
        label: navObj.text,
        screenX: proj.x,
        screenY: proj.y,
        distance: Math.round(Math.hypot(tx - this.px, tz - this.pz)),
        visible: proj.visible,
        worldX: tx,
        worldZ: tz,
      };
    }

    // Active buffs/debuffs labels
    const activeBuffLabels: HudSnapshot['activeBuffLabels'] = [];
    if (swillPen.weaknessTier > 0) activeBuffLabels.push({ label: `餿水虛弱${swillPen.weaknessTier}級`, color: '#a3e635' });
    if (swillPen.slowTier > 0) activeBuffLabels.push({ label: `餿水緩速${swillPen.slowTier}級`, color: '#84cc16' });
    if (swillPen.dizzy) activeBuffLabels.push({ label: '暈眩', color: '#eab308' });
    if (this.nightSealActive) activeBuffLabels.push({ label: '夜行符印', color: '#a78bfa' });
    if (this.isFlying) activeBuffLabels.push({ label: '飛行中', color: '#38bdf8' });
    if (this.isTestWorld && this.testPreventDeath) activeBuffLabels.push({ label: '免死保護', color: '#4ade80' });
    if (this.isSwimming) activeBuffLabels.push({ label: '游泳減速', color: '#38bdf8' });
    if (this.isClimbing) activeBuffLabels.push({ label: '攀爬中', color: '#fbbf24' });
    for (const ef of this.playerCombat.effects) {
      const mapName: Partial<Record<typeof ef.type, string>> = {
        metal_atk: '銳金+10%',
        metal_absorb: '蓄勢吸傷',
        metal_aura: '劍氣凌霄',
        fire_ramp: `連炎×${this.playerCombat.fireRampMultiplier}`,
        earth_dr: '厚土-60%',
        earth_immune: '坤元免疫',
        earth_reflect: '不動反震',
        yin_dr: '幽冥-80%',
        yin_reckless: '孤注陰冥',
        yin_decoy: '離魂殘影',
        yang_atk: '烈陽+80%',
        yang_speed: '逐日+20%',
        yang_empower: '天陽增幅',
      };
      const lbl = mapName[ef.type];
      if (lbl) {
        activeBuffLabels.push({ label: lbl, color: '#facc15', remaining: Math.ceil(ef.remaining) });
      }
    }

    // Interact prompt (prioritize returning stolen goods to chasing farmer!)
    let interactPrompt = this.nearestInteractable?.label ?? null;
    if (this.stolenCount > 0) {
      const nearFarmer = this.actors.find(
        (a) => a.kind === 'farmer' && !a.dead && Math.hypot(a.x - this.px, a.z - this.pz) < 4.5,
      );
      if (nearFarmer) {
        interactPrompt = `向杜陵農人歸還盜採作物（共 ${this.stolenCount} 件，按 G）`;
      }
    }

    this.callbacks.onHudUpdate({
      hp: Math.ceil(this.playerCombat.hp),
      maxHp: MAX_HP,
      coins: this.coins,
      playerName: this.playerName,
      playerGender: this.playerGender,
      regionId: region.id,
      regionName:
        this.sceneZone === 'test_world'
          ? '設計者實驗綠地'
          : this.sceneZone === 'weiyang_interior'
            ? '未央宮前殿'
            : this.sceneZone === 'changle_interior'
              ? '長樂宮正殿'
              : region.name,
      sceneZone: this.sceneZone,
      timeOfDay: this.timeOfDay,
      isNight: isNightHour(this.timeOfDay),
      isRaining: this.isRaining,
      isSwimming: this.isSwimming,
      isClimbing: this.isClimbing,
      isSprinting: this.isSprinting,
      isDrawingBow: this.isDrawingBow,
      bowCharge: this.bowCharge,
      nightSealActive: this.nightSealActive,
      hasPalaceDecree: this.hasPalaceDecree,
      activeElement: this.activeElement,
      primedSkill: this.primedSkill,
      cooldowns: { ...this.cooldowns },
      hotbarIndex: this.hotbarIndex,
      hotbarItems: [
        this.inventory[this.hotbarSlotIndices[0]] ?? null,
        this.inventory[this.hotbarSlotIndices[1]] ?? null,
        this.inventory[this.hotbarSlotIndices[2]] ?? null,
      ],
      interactPrompt,
      stolenCount: this.stolenCount,
      swillCount,
      activeBuffLabels,
      playerPos: [this.px, this.py, this.pz],
      playerYaw: this.playerYaw,
      navTarget,
      enemyBars,
      chapterBanner: this.chapterBanner,
      toastMessage: this.toastMessage,
      freezeClicksNeeded: this.freezeClicksNeeded,
      coopPlayers: this.coopPlayers,
      timeDialCooldown: this.timeDialCooldown,
      teleportCooldown: this.teleportCooldown,
      isTestWorld: this.isTestWorld,
      isFlying: this.isFlying,
      testPreventDeath: this.testPreventDeath,
    });
  }

  private syncCallbacksAll(): void {
    this.callbacks.onInventoryChange([...this.inventory], [...this.hotbarSlotIndices] as [number, number, number]);
    this.callbacks.onQuestsChange([...this.quests], this.activeNavQuestId);
    this.callbacks.onUnlockedRegionsChange([...this.unlockedRegions]);
    this.callbacks.onElementChange(this.activeElement);
    this.emitHudNow();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.unbindEvents();
    this.audio.dispose();
    this.textures.dispose();
    this.renderer.dispose();
  }
}
