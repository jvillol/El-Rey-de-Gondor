import { CONFIG, LEVELS, SHOP_COMPANIONS, SHOP_SUPPLIES, UPGRADE_POOL } from "./datos.js";

export const GAMEPAD_DEADZONE = 0.25;
export const SHIFT_TAP_MS = 230;

export const state = {
  activeBiomeType: "moria",
  roomPortalMesh: null,
  roomShrineMesh: null,
  roomGate1Mesh: null,
  roomFogGateMesh: null,
  roomBossMarkerMesh: null,
  roomHorseMesh: null,
  eyeOfSauronGroup: null,
  helmRainMesh: null,
  stormLightningTimer: 4.5,
  stormFlashIntensity: 0,
  currentBiomeBaseDirInt: 1.0,
  currentBiomeBaseAmbInt: 0.5,
  currentBiomeBaseFogHex: 0x07060a,
  roomCrateMeshes: [],
  roomDoorBars: [],

  gameState: "playing",
  currentLevelIndex: 0,
  worldTime: 0,
  roomTransitionAlpha: 0,
  screenShake: 0,
  bannerTimer: 0,
  bannerTitle: "",
  bannerSubtitle: "",
  orcsDefeated: 0,
  shopMessage: "",
  shopMessageTimer: 0,

  dungeon: {},
  currentRoomKey: "0,0",
  companion: null,
  companionMesh: null,

  levelUpChoices: [],
  pendingLevelUps: 0,
  lockedTarget: null,
  victoryBannerTimer: 0,
  victoryBannerText: "",
  bossUiLagHp: 0,
  bossUiLastBossRef: null,
  bossUiComboDmg: 0,
  bossUiComboTimer: 0,
  finalVictoryTimer: 0,
  nivelCargandoGPU: false,
  tokenCargaNivel: 0,
  currentBowAimInfo: null,
  lastTime: 0,
  currentFps: 60
};

    export const shopContinueButton = { x: CONFIG.width / 2 - 155, y: CONFIG.height - 74, width: 310, height: 46 };
    export const restartButton = { x: CONFIG.width / 2 - 115, y: CONFIG.height / 2 + 60, width: 230, height: 48 };

    export const mouse = { x: CONFIG.width * 0.65, y: CONFIG.height * 0.5, screenX: 640, screenY: 360 };

    export const aragorn = {
      x: CONFIG.width * 0.24,
      y: CONFIG.height * 0.5,
      radius: 18,
      vx: 0,
      vy: 0,
      aimAngle: -Math.PI / 2,
      facing: 1,
      walkCycle: 0,

      hp: CONFIG.baseMaxHp,
      maxHp: CONFIG.baseMaxHp,
      stamina: 100,
      maxStamina: 100,
      staminaDelay: 0,
      flasks: 3,
      maxFlasks: 3,
      invulnTimer: 0,
      xp: 0,
      xpToNext: 100,
      level: 1,
      coins: 0,
      hasMinimap: false,

      weapon: "sword",
      isBlocking: false,
      parryWindowTimer: 0,
      swordTimer: 0,
      swordDurationCur: CONFIG.swordDuration,
      swordCooldownTimer: 0,
      swordSwingId: 0,
      swordAngle: -Math.PI / 2,
      comboStep: 0,
      comboResetTimer: 0,
      isHeavyAttack: false,
      arrows: CONFIG.startingArrows,
      isChargingBow: false,
      bowCharge: 0,

      dashTimer: 0,
      dashDurationCur: CONFIG.dashDuration,
      dashCooldownTimer: 0,
      dashDirX: 0,
      dashDirY: -1,

      z: 0,               // Altura 3D (saltos y plataformas)
      vz: 0,              // Velocidad vertical
      grounded: true,
      groundZ: 0,
      isJumpAttack: false,

      hasHorse: false,
      mounted: false,
      upgrades: { speed: 0, attack: 0, defense: 0, bowCharge: 0, swordSpeed: 0, vitality: 0 }
    };


    export const arrows = [];
    export const enemyArrows = [];
    export const allyProjectiles = [];
    export const bossHazards = [];        // Zonas rojas de aviso 3D en el suelo (estilo Elden Ring)
    export const bossShockwaves = [];     // Anillos expansivos rojos/naranjas en 3D (esquivables saltando o rodando)
    export const particles = [];
    export const effects = [];

    export function getCurrentLevel() { return LEVELS[state.currentLevelIndex]; }
    export function getCurrentRoom() { return state.dungeon[state.currentRoomKey]; }
    export function getSwordDamage() { return CONFIG.baseSwordDamage + (aragorn.level - 1) * 5 + aragorn.upgrades.attack * 8; }
    export function getSwordCooldown() { return Math.max(0.13, CONFIG.swordCooldown * Math.pow(0.86, aragorn.upgrades.swordSpeed)); }
    export function getSwordReach() { return CONFIG.swordReach + aragorn.upgrades.swordSpeed * 8; }
    export function getBowMaxCharge() { return Math.max(0.22, CONFIG.bowMaxCharge * Math.pow(0.78, aragorn.upgrades.bowCharge)); }
    export function getMoveSpeed(m) { return m ? CONFIG.horseSpeed * (1 + aragorn.upgrades.speed * 0.12) : CONFIG.walkSpeed * (1 + aragorn.upgrades.speed * 0.14); }
    export function getDashCooldown() { return Math.max(0.35, CONFIG.dashCooldown * Math.pow(0.88, aragorn.upgrades.speed)); }
    export function getDamageReduction() { return Math.min(0.60, aragorn.upgrades.defense * 0.14); }
    export function triggerShake(a) { state.screenShake = Math.max(state.screenShake, a); }
    export function showBanner(t, s, d = 2.6) { state.bannerTitle = t; state.bannerSubtitle = s; state.bannerTimer = d; }

    export function applyUpgrade(id) {
      const up = UPGRADE_POOL.find((u) => u.id === id);
      if (!up) return;
      aragorn.upgrades[id] = (aragorn.upgrades[id] || 0) + 1;
      if (id === "defense") { aragorn.maxHp += 15; aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + 15); }
      else if (id === "vitality") { aragorn.maxHp += 30; aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + 35); }
      spawnParticles(aragorn.x, aragorn.y, 16, [up.accent, "#ffffff", "#ffe066"]);
      addFloatingText(aragorn.x, aragorn.y, `¡Mejora: ${up.stat}!`, up.accent, 16);
    }

    export function openLevelUpMenu() {
      state.levelUpChoices = [...UPGRADE_POOL].sort(() => Math.random() - 0.5).slice(0, 3);
      state.gameState = "levelup";
      aragorn.isBlocking = false;
      aragorn.isChargingBow = false;
      aragorn.isAimingBow = false;
      aragorn.bowCharge = 0;
      if (document.pointerLockElement === stage) document.exitPointerLock();
    }

    export function chooseLevelUp(idx) {
      const c = state.levelUpChoices[idx];
      if (!c) return;
      applyUpgrade(c.id);
      state.pendingLevelUps = Math.max(0, state.pendingLevelUps - 1);
      if (state.pendingLevelUps > 0) openLevelUpMenu();
      else state.gameState = "playing";
    }


    export const keys = { up: false, down: false, left: false, right: false, shift: false, shiftDownAt: 0, shiftUsed: false, camLeft: false, camRight: false };

    export const gpState = {
      connected: false,
      label: "Mando conectado",
      moveX: 0,
      moveY: 0,
      camX: 0,
      camY: 0,
      sprintHeld: false,
      menuIndex: 0,
      prevMenuNav: 0,
      prevJump: false,
      prevRoll: false,
      prevAttack: false,
      prevBlock: false,
      prevSwap: false,
      prevStart: false,
      prevMount: false,
      prevLockOn: false,
      chargingBowWithPad: false,
      blockingWithPad: false,
      aimingWithPad: false
    };


    export function getLevelUpCardRects() {
      const cards = [], cardW = 290, cardH = 220, gap = 28;
      const startX = (CONFIG.width - (cardW * 3 + gap * 2)) / 2;
      for (let i = 0; i < state.levelUpChoices.length; i++) {
        cards.push({ item: state.levelUpChoices[i], index: i, x: startX + i * (cardW + gap), y: 250, w: cardW, h: cardH });
      }
      return cards;
    }

    export function getShopCardRects() {
      const compCards = [], cardW = 260, cardH = 162, gap = 22;
      const startX = (CONFIG.width - (cardW * 4 + gap * 3)) / 2;
      for (let i = 0; i < SHOP_COMPANIONS.length; i++) {
        compCards.push({ item: SHOP_COMPANIONS[i], x: startX + i * (cardW + gap), y: 144, w: cardW, h: cardH });
      }

      const upgradeIds = ["speed", "attack", "defense", "bowCharge"];
      const upgradeCards = [];
      for (let i = 0; i < upgradeIds.length; i++) {
        const up = UPGRADE_POOL.find((u) => u.id === upgradeIds[i]);
        const lvl = aragorn.upgrades[up.id] || 0;
        upgradeCards.push({ item: up, cost: up.baseCost + lvl * 10, level: lvl, x: startX + i * (cardW + gap), y: 344, w: cardW, h: 90 });
      }

      const supplyCards = [], supW = 340, supH = 56, supGap = 24;
      const supStartX = (CONFIG.width - (supW * 3 + supGap * 2)) / 2;
      for (let i = 0; i < SHOP_SUPPLIES.length; i++) {
        supplyCards.push({ item: SHOP_SUPPLIES[i], x: supStartX + i * (supW + supGap), y: 466, w: supW, h: supH });
      }
      return { compCards, upgradeCards, supplyCards };
    }


    export function circleRectCollision(cx, cy, r, rect) {
      const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
      const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
      const dx = cx - closestX, dy = cy - closestY;
      return dx * dx + dy * dy < r * r;
    }

    export function resolveObstacles(entity, room) {
      const ez = entity.z !== undefined ? entity.z : Math.max(WATER_Y - 0.14, getTerrainHeight2D(entity.x, entity.y));
      const solids = room.obstacles.concat(room.crates, room.platforms || [], room.biomeColliders || []);
      for (const obs of solids) {
        const topY = (obs.baseY || 0) + (obs.h3D !== undefined ? obs.h3D : 2.1);
        if (ez >= topY - 0.40) continue;
        const closestX = Math.max(obs.x, Math.min(entity.x, obs.x + obs.w));
        const closestY = Math.max(obs.y, Math.min(entity.y, obs.y + obs.h));
        const dx = entity.x - closestX, dy = entity.y - closestY;
        const dSq = dx * dx + dy * dy;
        if (dSq < entity.radius * entity.radius) {
          const d = Math.sqrt(dSq) || 0.001;
          const ov = entity.radius - d;
          entity.x += (dx / d) * ov;
          entity.y += (dy / d) * ov;
        }
      }
    }

