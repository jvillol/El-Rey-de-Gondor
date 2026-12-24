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

      upgrades: { speed: 0, attack: 0, defense: 0, bowCharge: 0, swordSpeed: 0, vitality: 0 }
    };


    export const arrows = [];
    export const enemyArrows = [];
    export const allyProjectiles = [];
    export const bossHazards = [];        // Zonas rojas de aviso 3D en el suelo (estilo Elden Ring)
    export const bossShockwaves = [];     // Anillos expansivos rojos/naranjas en 3D (esquivables saltando o rodando)
    export const particles = [];
    export const effects = [];
    export const corpses = [];           // Cadáveres de enemigos con animación de muerte (se liberan tras 3-4 s)

    export function getCurrentLevel() { return LEVELS[state.currentLevelIndex]; }
    export function getCurrentRoom() { return state.dungeon[state.currentRoomKey]; }
    export function getSwordDamage() { return CONFIG.baseSwordDamage + (aragorn.level - 1) * 5 + aragorn.upgrades.attack * 8; }
    export function getSwordCooldown() { return Math.max(0.13, CONFIG.swordCooldown * Math.pow(0.86, aragorn.upgrades.swordSpeed)); }
    export function getSwordReach() { return CONFIG.swordReach + aragorn.upgrades.swordSpeed * 8; }
    export function getBowMaxCharge() { return Math.max(0.22, CONFIG.bowMaxCharge * Math.pow(0.78, aragorn.upgrades.bowCharge)); }
    export function getMoveSpeed() { return CONFIG.walkSpeed * (1 + aragorn.upgrades.speed * 0.14); }
    export function getDashCooldown() { return Math.max(0.35, CONFIG.dashCooldown * Math.pow(0.88, aragorn.upgrades.speed)); }
    export function getDamageReduction() { return Math.min(0.60, aragorn.upgrades.defense * 0.14); }
    export function triggerShake(a) { state.screenShake = Math.max(state.screenShake, a); }
    export function showBanner(t, s, d = 2.6) { state.bannerTitle = t; state.bannerSubtitle = s; state.bannerTimer = d; }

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

    export const S = CONFIG.worldScale;
    export const to3DX = (x) => (x - CONFIG.worldWidth / 2) * S;
    export const to3DZ = (y) => (y - CONFIG.worldHeight / 2) * S;
    export const to2DX = (wx) => wx / S + CONFIG.worldWidth / 2;
    export const to2DY = (wz) => wz / S + CONFIG.worldHeight / 2;

    export const WATER_Y = -0.15;
    export function biomeHasFluidPlane(bioma = state.activeBiomeType) {
      return bioma === "mordor";
    }

    export function getTerrainHeight3D(wx, wz) {
      // Nivel 1 - Minas de Moria: suelo subterráneo de grandes losas oscuras en 3 salas conectadas
      if (state.activeBiomeType === "moria") {
        let h = Math.sin(wx * 0.08) * Math.cos(wz * 0.08) * 0.06;
        if (wz < -26) {
          const f = Math.min(1, (-26 - wz) / 4.5);
          h = h * (1 - f) + 0.65 * f;
        } else if (wz > 33) {
          const f = Math.min(1, (wz - 33) / 4.0);
          h = h * (1 - f) + 0.22 * f;
        }
        if (Math.abs(wx) > 29) {
          const c = Math.min(1, (Math.abs(wx) - 29) / 22);
          h += c * c * 3.2;
        }
        return h;
      }

      // Nivel 3 - Minas Tirith (Paso 2 Dark Souls: 2 alturas jugables conectadas por rampas anchas + Arena elevada)
      if (state.activeBiomeType === "minas_tirith") {
        const smooth = (t) => {
          const c = Math.max(0, Math.min(1, t));
          return c * c * (3 - 2 * c);
        };
        let h = 0.24 + Math.sin(wx * 0.04) * Math.cos(wz * 0.04) * 0.05;

        // Terraza elevada Oeste en Sala 2 (Nivel Alto: +2.40u) conectada por Rampa Sur (wz 27->16) y Rampa Norte (wz -12->-22)
        if (wz > -22.5 && wz < 27.5 && wx < -4.8) {
          const xBlend = smooth((-4.8 - wx) / 2.6); // Transición suave en el borde Este de la terraza
          let zBlend = 1.0;
          if (wz > 16.0) zBlend = smooth((27.0 - wz) / 11.0);       // Rampa Sur ancha (subida suave)
          else if (wz < -12.0) zBlend = smooth((wz + 22.0) / 10.0); // Rampa Norte ancha (bajada hacia Puerta de Niebla)
          h += 2.40 * xBlend * zBlend;
        }

        // Sala 1 (Patio de entrada al sur) y Sala 3 (Explanada elevada de la Ciudadela del Jefe)
        if (wz > 33) {
          const f = smooth((wz - 33) / 4.5);
          h = h * (1 - f * 0.85) + 0.26 * (f * 0.85);
        } else if (wz < -26) {
          const f = smooth((-26 - wz) / 6.0);
          h = h * (1 - f * 0.92) + 1.05 * (f * 0.92);
        }

        // Ladera exterior más allá de las murallas
        if (Math.abs(wx) > 28.5) {
          const c = Math.min(1, (Math.abs(wx) - 28.5) / 24);
          h += c * c * 3.8;
        }
        return Math.max(0.10, h);
      }

      // Nivel 4 - Abismo de Helm: patios pavimentados de piedra gris de fortaleza
      if (state.activeBiomeType === "helm") {
        let h = 0.22 + Math.sin(wx * 0.05) * Math.cos(wz * 0.05) * 0.14;
        if (Math.abs(wx) < 6.0) {
          const rf = 1 - Math.abs(wx) / 6.0;
          h = h * (1 - rf * 0.75) + 0.25 * (rf * 0.75);
        }
        if (wz > 33) {
          const f = Math.min(1, (wz - 33) / 4.5);
          h = h * (1 - f * 0.85) + 0.28 * (f * 0.85);
        } else if (wz < -26) {
          const f = Math.min(1, (-26 - wz) / 5.0);
          h = h * (1 - f * 0.90) + 0.95 * (f * 0.90);
        }
        if (Math.abs(wx) > 28) {
          const c = Math.min(1, (Math.abs(wx) - 28) / 24);
          h += c * c * 3.8;
        }
        return Math.max(0.08, h);
      }

      // Nivel 2 - Isengard: barro oscuro irregular con depresiones industriales laterales y explanada firme hacia Orthanc
      if (state.activeBiomeType === "isengard") {
        let h = 0.22 + Math.sin(wx * 0.065) * Math.cos(wz * 0.058) * 0.42 + Math.sin(wx * 0.13 + wz * 0.09) * 0.16;
        const roadD = Math.abs(wx - Math.sin(wz * 0.04) * 2.6);
        if (roadD < 5.4) {
          const rf = 1 - roadD / 5.4;
          h = h * (1 - rf * 0.72) + 0.26 * (rf * 0.72);
        }
        if (wz > 32.5) {
          const f = Math.min(1, (wz - 32.5) / 5.0);
          h = Math.max(0.22, h * (1 - f * 0.85) + 0.34 * (f * 0.85));
        } else if (wz < -25.5) {
          const f = Math.min(1, (-25.5 - wz) / 5.0);
          h = Math.max(0.32, h * (1 - f * 0.90) + 0.88 * (f * 0.90));
        }
        if (Math.abs(wx) > 28) {
          const c = Math.min(1, (Math.abs(wx) - 28) / 24);
          h += c * c * 3.9;
        }
        return Math.max(0.04, h);
      }

      // Nivel 5 - Mordor: suelo volcánico negro escarpado con canal de lava incandescente en Zona 2 y explanada de Barad-dûr en Zona 3
      let h = 0.28 + Math.sin(wx * 0.058) * Math.cos(wz * 0.054) * 0.64 + Math.sin(wx * 0.12 + wz * 0.09) * 0.20;
      const lavaCenter = 20.5 + Math.sin(wx * 0.07) * 2.4;
      const distLava = Math.abs(wz - lavaCenter);
      if (distLava < 7.8 && wz < 30.2 && wz > 10.0 && Math.abs(wx) > 4.2) {
        const t = 1 - distLava / 7.8;
        h = h * (1 - t * 0.88) - t * t * 0.45;
      }
      const roadD = Math.abs(wx - Math.sin(wz * 0.04) * 2.8);
      if (roadD < 4.8) {
        const rf = 1 - roadD / 4.8;
        h = h * (1 - rf * 0.68) + 0.30 * (rf * 0.68);
      }
      if (wz > 32.5) {
        const f = Math.min(1, (wz - 32.5) / 5.0);
        h = Math.max(0.24, h * (1 - f * 0.84) + 0.40 * (f * 0.84));
      } else if (wz < -25.5) {
        const f = Math.min(1, (-25.5 - wz) / 5.0);
        h = Math.max(0.36, h * (1 - f * 0.90) + 0.96 * (f * 0.90));
      }
      if (Math.abs(wx) > 28) {
        const c = Math.min(1, (Math.abs(wx) - 28) / 24);
        h += c * c * 4.2;
      }
      return h;
    }

    export function getTerrainHeight2D(x, y) {
      return getTerrainHeight3D(to3DX(x), to3DZ(y));
    }

    // Fase 5: resolución de colisiones deslizante en 2 pasadas contra muros, columnas y biomeColliders (anti-atravesamiento y anti-esquinas)
    export function resolveObstacles(entity, room) {
      if (!room) return;
      const r = Math.max(12, entity.radius || 18);
      const ez = entity.z !== undefined ? entity.z : Math.max(WATER_Y - 0.14, getTerrainHeight2D(entity.x, entity.y));
      const solids = room.obstacles.concat(room.crates, room.platforms || [], room.biomeColliders || []);
      for (let pass = 0; pass < 2; pass++) {
        let moved = false;
        for (let i = 0; i < solids.length; i++) {
          const obs = solids[i];
          const topY = (obs.baseY || 0) + (obs.h3D !== undefined ? obs.h3D : 2.1);
          if (ez >= topY - 0.40) continue;
          const closestX = Math.max(obs.x, Math.min(entity.x, obs.x + obs.w));
          const closestY = Math.max(obs.y, Math.min(entity.y, obs.y + obs.h));
          const dx = entity.x - closestX;
          const dy = entity.y - closestY;
          const dSq = dx * dx + dy * dy;
          if (dSq < r * r) {
            if (dSq < 1e-6) {
              // Centro dentro del AABB (ej. tras embestida o esquina): empuja fuera por el eje de menor penetración
              const penLeft = entity.x - obs.x;
              const penRight = (obs.x + obs.w) - entity.x;
              const penTop = entity.y - obs.y;
              const penBot = (obs.y + obs.h) - entity.y;
              const minPen = Math.min(penLeft, penRight, penTop, penBot);
              if (minPen === penLeft) entity.x = obs.x - r;
              else if (minPen === penRight) entity.x = obs.x + obs.w + r;
              else if (minPen === penTop) entity.y = obs.y - r;
              else entity.y = obs.y + obs.h + r;
            } else {
              const d = Math.sqrt(dSq);
              const ov = r - d;
              entity.x += (dx / d) * ov;
              entity.y += (dy / d) * ov;
            }
            moved = true;
          }
        }
        if (!moved) break;
      }
    }

