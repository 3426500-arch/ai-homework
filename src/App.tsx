import { useEffect, useRef, useState } from 'react';
import { CommonMenuK } from './components/CommonMenuK';
import { DesignerPanel } from './components/DesignerPanel';
import { GameHud } from './components/GameHud';
import {
  BackpackModal,
  CookingStoveModal,
  DeathModal,
  DialogueBox,
  PauseSaveModal,
  QuestModal,
  ShopModal,
  WorldMapModal,
} from './components/Panels';
import { IntroCreationModal, TitleScreen } from './components/TitleAndIntro';
import {
  createInitialQuests,
  DEFAULT_AUDIO,
  DEFAULT_GRAPHICS,
  DEFAULT_KEY_BINDINGS,
  INVENTORY_SIZE,
  MAX_HP,
} from './game/data';
import { HanGameEngine } from './game/engine';
import type {
  AudioSettings,
  DialogueState,
  ElementType,
  GameScreen,
  Gender,
  GraphicsSettings,
  HudSnapshot,
  InventorySlot,
  KeyBindings,
  QuestDef,
  RegionId,
} from './game/types';

type ActiveOverlay = 'none' | 'backpack' | 'map' | 'quests' | 'stove' | 'shop' | 'designer';

const INITIAL_HUD: HudSnapshot = {
  hp: MAX_HP,
  maxHp: MAX_HP,
  coins: 0,
  playerName: '漢室游俠兒',
  playerGender: '男',
  regionId: 'baling',
  regionName: '霸陵縣',
  sceneZone: 'overworld',
  timeOfDay: 10.5,
  isNight: false,
  isRaining: false,
  isSwimming: false,
  isClimbing: false,
  isSprinting: false,
  isDrawingBow: false,
  bowCharge: 0,
  nightSealActive: false,
  hasPalaceDecree: false,
  activeElement: 'metal',
  primedSkill: null,
  cooldowns: { normal: 0, power: 0, special: 0 },
  hotbarIndex: 0,
  hotbarItems: [null, null, null],
  interactPrompt: null,
  stolenCount: 0,
  swillCount: 0,
  activeBuffLabels: [],
  playerPos: [0, 0, 60],
  playerYaw: Math.PI,
  navTarget: null,
  enemyBars: [],
  chapterBanner: null,
  toastMessage: null,
  freezeClicksNeeded: 0,
  coopPlayers: 1,
  timeDialCooldown: 0,
  teleportCooldown: 0,
  isTestWorld: false,
  isFlying: false,
  testPreventDeath: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<HanGameEngine | null>(null);

  const [screen, setScreen] = useState<GameScreen>('title');
  const [hasSave, setHasSave] = useState<boolean>(() => HanGameEngine.hasSavedGame());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [inventory, setInventory] = useState<(InventorySlot | null)[]>(
    () => Array(INVENTORY_SIZE).fill(null),
  );
  const [hotbarSlotIndices, setHotbarSlotIndices] = useState<[number, number, number]>([0, 1, 2]);
  const [quests, setQuests] = useState<QuestDef[]>(() => createInitialQuests());
  const [activeNavQuestId, setActiveNavQuestId] = useState<string | null>('q_prologue');
  const [unlockedRegions, setUnlockedRegions] = useState<RegionId[]>([]);
  const [overlay, setOverlay] = useState<ActiveOverlay>('none');
  const [menuKOpen, setMenuKOpen] = useState(false);
  const [elementWheelOpen, setElementWheelOpen] = useState(false);
  const [dialogue, setDialogue] = useState<DialogueState | null>(null);

  // Settings mirrored for K menu controls
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(DEFAULT_AUDIO);
  const [graphicsSettings, setGraphicsSettings] = useState<GraphicsSettings>(DEFAULT_GRAPHICS);
  const [keyBindings, setKeyBindings] = useState<KeyBindings>(DEFAULT_KEY_BINDINGS);
  const [friendsVersion, setFriendsVersion] = useState(0);

  // Keep refs for engine callbacks so engine mounts ONCE and never resets canvas
  const overlayRef = useRef(overlay);
  overlayRef.current = overlay;
  const menuKRef = useRef(menuKOpen);
  menuKRef.current = menuKOpen;
  const elemWheelRef = useRef(elementWheelOpen);
  elemWheelRef.current = elementWheelOpen;
  const screenRef = useRef(screen);
  screenRef.current = screen;

  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const engine = new HanGameEngine(el, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onInventoryChange: (inv, hb) => {
        setInventory(inv);
        setHotbarSlotIndices(hb);
      },
      onQuestsChange: (qs, navId) => {
        setQuests(qs);
        setActiveNavQuestId(navId);
      },
      onUnlockedRegionsChange: (regs) => setUnlockedRegions(regs),
      onOpenStove: () => setOverlay('stove'),
      onOpenShop: () => setOverlay('shop'),
      onDialogueChange: (dlg) => setDialogue(dlg),
      onScreenChange: (nextScreen) => {
        setScreen(nextScreen);
        engine.setScreen(nextScreen);
      },
      onElementChange: (_elType: ElementType) => {},
      onTogglePanel: (panel) => {
        if (panel === 'pause') {
          if (overlayRef.current !== 'none') {
            setOverlay('none');
            return;
          }
          if (menuKRef.current) {
            setMenuKOpen(false);
            return;
          }
          if (screenRef.current === 'paused') {
            setScreen('playing');
            engine.setScreen('playing');
          } else if (screenRef.current === 'playing') {
            setScreen('paused');
            engine.setScreen('paused');
          }
          return;
        }
        if (panel === 'menu') {
          setMenuKOpen((prev) => {
            const next = !prev;
            if (next) {
              setElementWheelOpen(false);
              engine.setElementWheelOpen(false);
            }
            return next;
          });
          return;
        }
        if (panel === 'elementWheel') {
          setElementWheelOpen((prev) => {
            const next = !prev;
            if (next) setMenuKOpen(false);
            engine.setElementWheelOpen(next);
            return next;
          });
          return;
        }
        if (panel === 'designer') {
          if (!engine.isTestWorld) return;
          setOverlay((prev) => (prev === 'designer' ? 'none' : 'designer'));
          return;
        }
        setOverlay((prev) => (prev === panel ? 'none' : panel));
      },
    });

    engineRef.current = engine;
    document.body.dataset.state = 'title';

    // Support ?autostart=1 for automated testing directly in gameplay
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewGame('漢室游俠兒', '男');
      setScreen('playing');
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Only full-screen modals (backpack, map, quests, stove, shop, dialogue) block movement.
  // Spec: K menu leaves player FREE to move!
  useEffect(() => {
    const blocking = overlay !== 'none' || dialogue !== null;
    engineRef.current?.setModalBlocking(blocking);
  }, [overlay, dialogue]);

  useEffect(() => {
    engineRef.current?.setElementWheelOpen(elementWheelOpen);
  }, [elementWheelOpen]);

  const handleStartNewFromTitle = () => {
    setScreen('intro');
    engineRef.current?.setScreen('intro');
  };

  const handleContinueSave = () => {
    if (engineRef.current?.loadFromLocalStorage()) {
      setAudioSettings(engineRef.current.audioSettings);
      setGraphicsSettings(engineRef.current.graphicsSettings);
      setKeyBindings(engineRef.current.keyBindings);
      setScreen('playing');
    }
  };

  const handleConfirmCharacter = (name: string, gender: Gender) => {
    engineRef.current?.startNewGame(name, gender);
    setScreen('playing');
  };

  const handleEnterTestWorld = () => {
    setOverlay('none');
    setMenuKOpen(false);
    setElementWheelOpen(false);
    setDialogue(null);
    engineRef.current?.startTestWorld();
    setScreen('playing');
  };

  const handleSaveAndReturnTitle = () => {
    engineRef.current?.saveToLocalStorage();
    setHasSave(HanGameEngine.hasSavedGame());
    setOverlay('none');
    setMenuKOpen(false);
    setElementWheelOpen(false);
    setDialogue(null);
    setScreen('title');
    engineRef.current?.setScreen('title');
  };

  const handleResume = () => {
    setScreen('playing');
    engineRef.current?.setScreen('playing');
  };

  const handleAdvanceDialogue = () => {
    if (!dialogue) return;
    if (dialogue.currentIndex < dialogue.lines.length - 1) {
      setDialogue({ ...dialogue, currentIndex: dialogue.currentIndex + 1 });
    } else {
      setDialogue(null);
    }
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0e0c0a]">
      {/* Isolated WebGL canvas mount — NEVER re-created on React HUD state updates */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {screen === 'title' && (
        <TitleScreen
          hasSave={hasSave}
          onStartNew={handleStartNewFromTitle}
          onContinue={handleContinueSave}
          onEnterTestWorld={handleEnterTestWorld}
        />
      )}

      {screen === 'intro' && (
        <IntroCreationModal
          onConfirm={handleConfirmCharacter}
          onCancel={() => {
            setScreen('title');
            engineRef.current?.setScreen('title');
          }}
        />
      )}

      {screen === 'playing' && (
        <GameHud
          hud={hud}
          unlockedRegions={unlockedRegions}
          minimapStructures={engineRef.current?.world.minimapStructures ?? []}
          testWorldMinimapStructures={engineRef.current?.world.testWorldMinimapStructures ?? []}
          elementWheelOpen={elementWheelOpen}
          onToggleQuests={() => setOverlay((o) => (o === 'quests' ? 'none' : 'quests'))}
          onToggleMenu={() => {
            setMenuKOpen((v) => {
              if (!v) setElementWheelOpen(false);
              return !v;
            });
          }}
          onToggleBackpack={() => setOverlay((o) => (o === 'backpack' ? 'none' : 'backpack'))}
          onToggleMap={() => setOverlay((o) => (o === 'map' ? 'none' : 'map'))}
          onToggleDesigner={() => {
            if (!hud.isTestWorld) return;
            setOverlay((o) => (o === 'designer' ? 'none' : 'designer'));
          }}
          onTogglePreventDeath={() => engineRef.current?.toggleTestPreventDeath()}
          onToggleElementWheel={() => {
            setElementWheelOpen((v) => {
              if (!v) setMenuKOpen(false);
              return !v;
            });
          }}
          onSelectElement={(el) => engineRef.current?.setElement(el)}
          onSkillClick={(slot) => engineRef.current?.triggerSkill(slot)}
          onAttackDown={() => engineRef.current?.beginBasicAttack()}
          onAttackUp={() => engineRef.current?.endBasicAttack()}
          onCycleHotbar={() => engineRef.current?.cycleHotbar()}
          onInteractClick={() => engineRef.current?.triggerInteract()}
        />
      )}

      {/* Left-half Common Functions Menu (K) — player remains movable while open! */}
      {screen === 'playing' && menuKOpen && engineRef.current && (
        <CommonMenuK
          key={friendsVersion}
          uid={engineRef.current.uid}
          timeOfDay={hud.timeOfDay}
          timeDialCooldown={hud.timeDialCooldown}
          audioSettings={audioSettings}
          graphicsSettings={graphicsSettings}
          keyBindings={keyBindings}
          friends={engineRef.current.friends}
          onClose={() => setMenuKOpen(false)}
          onAudioChange={(next) => {
            setAudioSettings(next);
            engineRef.current?.updateAudioSettings(next);
          }}
          onGraphicsChange={(next) => {
            setGraphicsSettings(next);
            engineRef.current?.updateGraphicsSettings(next);
          }}
          onKeyBindingsChange={(next) => {
            setKeyBindings(next);
            engineRef.current?.updateKeyBindings(next);
          }}
          onApplyTime={(hr) => engineRef.current!.adjustTimeToHour(hr)}
          onAddFriend={(fUid) => {
            const res = engineRef.current!.addFriendByUid(fUid);
            setFriendsVersion((v) => v + 1);
            return res;
          }}
          onJoinFriend={(fUid) => engineRef.current!.requestJoinFriendWorld(fUid)}
        />
      )}

      {screen === 'playing' && overlay === 'backpack' && (
        <BackpackModal
          inventory={inventory}
          hotbarSlotIndices={hotbarSlotIndices}
          coins={hud.coins}
          onClose={() => setOverlay('none')}
          onDropItem={(slotIdx, all) => engineRef.current?.dropInventoryItem(slotIdx, all)}
          onAssignHotbar={(hbIdx, invIdx) => engineRef.current?.assignHotbarSlot(hbIdx, invIdx)}
        />
      )}

      {screen === 'playing' && overlay === 'map' && (
        <WorldMapModal
          unlockedRegions={unlockedRegions}
          playerPos={hud.playerPos}
          teleportCooldown={hud.teleportCooldown}
          onClose={() => setOverlay('none')}
          onTeleport={(rid) => engineRef.current!.teleportToRegion(rid)}
        />
      )}

      {screen === 'playing' && overlay === 'quests' && (
        <QuestModal
          quests={quests}
          activeNavQuestId={activeNavQuestId}
          onClose={() => setOverlay('none')}
          onNavigate={(qid) => engineRef.current?.setQuestNavigation(qid)}
        />
      )}

      {screen === 'playing' && overlay === 'stove' && (
        <CookingStoveModal
          inventory={inventory}
          onClose={() => setOverlay('none')}
          onConsumeItem={(id, qty) => engineRef.current?.consumeItemFromInventory(id, qty) ?? false}
          onGiveItem={(id, qty, opts) => engineRef.current?.giveItem(id, qty, opts)}
        />
      )}

      {screen === 'playing' && overlay === 'shop' && (
        <ShopModal
          coins={hud.coins}
          onClose={() => setOverlay('none')}
          onBuy={(id) => engineRef.current?.buyShopItem(id)}
        />
      )}

      {screen === 'playing' && overlay === 'designer' && hud.isTestWorld && engineRef.current && (
        <DesignerPanel
          activeActorCount={engineRef.current.getActiveActorCount()}
          coins={hud.coins}
          preventDeath={hud.testPreventDeath}
          isFlying={hud.isFlying}
          onClose={() => setOverlay('none')}
          onGiveItem={(id, qty, opts) => engineRef.current?.designerGiveItem(id, qty, opts)}
          onGiveAllItems={() => engineRef.current?.designerGiveAllItems()}
          onGiveCoins={(amt) => engineRef.current?.designerGiveCoins(amt)}
          onClearInventory={() => engineRef.current?.designerClearInventory()}
          onFullHeal={() => engineRef.current?.designerFullHeal()}
          onTogglePreventDeath={() => engineRef.current?.toggleTestPreventDeath()}
          onTestDamage={(amt) => engineRef.current?.designerTestDamage(amt)}
          onToggleFlight={() => engineRef.current?.toggleTestFlight()}
          onBuildStructure={(id) => engineRef.current?.designerBuildStructure(id)}
          onClearBuiltStructures={() => engineRef.current?.designerClearBuiltStructures()}
          onSummonActor={(kind, count) => engineRef.current?.designerSummonActor(kind, count)}
          onClearActors={() => engineRef.current?.designerClearActors()}
          onOpenStove={() => setOverlay('stove')}
          onOpenShop={() => setOverlay('shop')}
        />
      )}

      {screen === 'playing' && dialogue && (
        <DialogueBox dialogue={dialogue} onAdvance={handleAdvanceDialogue} />
      )}

      {screen === 'paused' && (
        <PauseSaveModal
          isTestWorld={hud.isTestWorld}
          onResume={handleResume}
          onSaveAndReturnTitle={handleSaveAndReturnTitle}
        />
      )}

      {screen === 'dead' && (
        <DeathModal
          coins={hud.coins}
          isTestWorld={hud.isTestWorld}
          onRespawn={() => {
            engineRef.current?.respawnAfterDeath();
            setScreen('playing');
          }}
        />
      )}
    </main>
  );
}
