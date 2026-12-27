import * as THREE from "three";
import { CONFIG, LEVELS } from "./datos.js";
import {
  state, aragorn, mouse, keys, gpState, arrows, enemyArrows, SHIFT_TAP_MS, GAMEPAD_DEADZONE,
  getCurrentLevel, getCurrentRoom, getSwordCooldown, getBowMaxCharge,
  getDashCooldown, triggerShake, showBanner,
  getLevelUpCardRects, getShopCardRects, restartButton, shopContinueButton
} from "./estado.js";
import {
  S, to3DX, to3DZ, to2DX, to2DY, WATER_Y, biomeHasFluidPlane,
  getTerrainHeight3D, getTerrainHeight2D, stage, camera, camState, roomGroup,
  MOUSE_YAW_SENS, MOUSE_PITCH_SENS, raycaster, groundPlane, rayHitPoint
} from "./escena.js";
import {
  spawnParticles, addFloatingText, spawnWaterOrAirRing, createArrow3DMesh, releaseProjectileMesh,
  applyUpgrade, chooseLevelUp
} from "./pools.js";
import { actualizarVisualPuertaSala3 } from "./biomas.js";
import {
  spawnSala3Boss, setCompanion, enterNextDungeonLevel, advanceToNextLevel, irANivelDePrueba, resetGame, respawnAtCheckpoint, contarEnemigosRestantesNivel
} from "./niveles.js";
import { avanzarCinematicaMuroHelm } from "./iaEnemigos.js";
import { reaparecerEnHogueraConservandoProgreso } from "./combate.js";
import { aplicarCalidadGrafica } from "./render3d.js";
import { rebloquearPunteroCamara } from "./camara.js";
import { obtenerAlturaSuelo, obtenerAlturaSuelo2D } from "./colisiones.js";

// Fase 18A · Rectángulos compartidos para botones de Pantalla de Título y Menú de Pausa
export function getTitleStartButtonRect() {
  return { x: CONFIG.width / 2 - 165, y: CONFIG.height * 0.62, w: 330, h: 56 };
}

export function getPauseMenuRects() {
  const bw = 340, bh = 44, gap = 12;
  const x = CONFIG.width / 2 - bw / 2;
  const startY = CONFIG.height * 0.34;
  const labels = [
    "Reanudar",
    "Reaparecer en última hoguera",
    `Calidad gráfica: ${state.graphicsQuality === "medium" ? "Media" : "Alta"}`,
    state.showControlsOverlay ? "Ocultar Controles" : "Ver Controles",
    "Volver al menú principal"
  ];
  return labels.map((label, index) => ({ index, label, x, y: startY + index * (bh + gap), w: bw, h: bh }));
}

export function ejecutarAccionPausa(idx) {
  if (idx === 0) {
    state.showControlsOverlay = false;
    state.gameState = "playing";
    rebloquearPunteroCamara();
  } else if (idx === 1) {
    state.showControlsOverlay = false;
    reaparecerEnHogueraConservandoProgreso();
  } else if (idx === 2) {
    aplicarCalidadGrafica(state.graphicsQuality === "high" ? "medium" : "high");
  } else if (idx === 3) {
    state.showControlsOverlay = !state.showControlsOverlay;
  } else if (idx === 4) {
    state.showControlsOverlay = false;
    state.gameState = "TITLE";
    if (document.pointerLockElement === stage) document.exitPointerLock();
  }
}

    window.addEventListener("gamepadconnected", (e) => {
      gpState.connected = true;
      showBanner("Mando conectado", "Stick Izq/Cruceta: Mover · A: Saltar · X/RT: Atacar/Arco · LT/LB: Bloquear · Y/RB: Arma", 2.8);
      console.log("[El Rey de Gondor] Mando conectado:", e.gamepad.id);
    });

    window.addEventListener("gamepaddisconnected", (e) => {
      const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
      gpState.connected = pads.length > 0;
      gpState.moveX = 0; gpState.moveY = 0; gpState.camX = 0; gpState.camY = 0;
      console.log("[El Rey de Gondor] Mando desconectado:", e.gamepad.id);
    });

    export function applyDeadzone(val, dz = GAMEPAD_DEADZONE) {
      if (Math.abs(val) < dz) return 0;
      const sign = val > 0 ? 1 : -1;
      return sign * Math.min(1, (Math.abs(val) - dz) / (1 - dz));
    }

    export function pollXboxGamepad(dt) {
      if (!navigator.getGamepads) return;
      const pads = navigator.getGamepads();
      let gp = null;
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) { gp = pads[i]; break; }
      }
      if (!gp) {
        gpState.connected = false;
        gpState.moveX = 0; gpState.moveY = 0; gpState.camX = 0; gpState.camY = 0;
        gpState.sprintHeld = false;
        return;
      }
      if (!gpState.connected) {
        gpState.connected = true;
      }

      const btn = (idx) => Boolean(gp.buttons[idx] && gp.buttons[idx].pressed);
      const trig = (idx, thr = 0.35) => Boolean(gp.buttons[idx] && (gp.buttons[idx].pressed || gp.buttons[idx].value > thr));

      // 1. Stick izquierdo (con deadzone 0.25) + Cruceta (D-Pad: 12 Arriba, 13 Abajo, 14 Izquierda, 15 Derecha)
      let lx = applyDeadzone(gp.axes[0] || 0, GAMEPAD_DEADZONE);
      let ly = applyDeadzone(gp.axes[1] || 0, GAMEPAD_DEADZONE);
      const dpadX = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
      const dpadY = (btn(13) ? 1 : 0) - (btn(12) ? 1 : 0);
      if (dpadX !== 0) lx = dpadX;
      if (dpadY !== 0) ly = dpadY;
      gpState.moveX = Math.max(-1, Math.min(1, lx));
      gpState.moveY = Math.max(-1, Math.min(1, ly));

      // Stick derecho para girar la cámara suavemente con deadzone 0.25
      gpState.camX = applyDeadzone(gp.axes[2] || 0, GAMEPAD_DEADZONE);
      gpState.camY = applyDeadzone(gp.axes[3] || 0, GAMEPAD_DEADZONE);
      if (state.gameState === "playing") {
        if (Math.abs(gpState.camX) > 0 && !state.lockedTarget) {
          camState.targetYaw += gpState.camX * 2.35 * camState.sensitivity * dt;
        }
        if (Math.abs(gpState.camY) > 0) {
          camState.targetPitch = Math.max(0.12, Math.min(0.56, camState.targetPitch + gpState.camY * 1.35 * camState.sensitivity * dt));
        }
      }

      // L3 (pulsar stick izquierdo) mantiene carrera / galope
      gpState.sprintHeld = btn(10);

      // Estados actuales de botones estándar de Xbox
      const jumpHeld = btn(0);                   // Botón A: Saltar
      const rollHeld = btn(1);                   // Botón B: Rodar / Esquivar
      const attackHeld = btn(2) || trig(7);      // Botón X o Gatillo derecho (RT): Espada / Cargar y soltar Arco
      const blockHeld = btn(4) || trig(6);       // Botón LB o Gatillo izquierdo (LT): Cubrirse / Bloquear
      const swapHeld = btn(3) || btn(5);         // Botón Y o Botón RB: Cambiar entre Espada y Arco (una vez por pulsación)
      const startHeld = btn(9);                  // Botón Start (Menu): Reiniciar en "Has caído"
      const lockOnHeld = btn(11);                // R3 (pulsar stick derecho): Fijar objetivo

      // Debounce al entrar en menús (TITLE / PAUSED / levelup / gameover / shop) para no confirmar por accidente un botón pulsado en combate
      if (gpState._lastState !== state.gameState) {
        gpState._lastState = state.gameState;
        gpState._menuDebounce = (state.gameState === "levelup" || state.gameState === "gameover" || state.gameState === "shop" || state.gameState === "PAUSED" || state.gameState === "TITLE") ? 0.30 : 0;
        if (state.gameState === "levelup") gpState.menuIndex = 0;
        if (state.gameState === "shop") gpState.shopIndex = 0;
        if (state.gameState === "PAUSED") gpState.pauseIndex = 0;
      }
      if ((gpState._menuDebounce || 0) > 0) {
        gpState._menuDebounce = Math.max(0, gpState._menuDebounce - dt);
      }
      const menuListo = (gpState._menuDebounce || 0) <= 0;

      // Fase 18A · Pantalla de Título (A / Start comienza la aventura cuando termina la precarga)
      if (state.gameState === "TITLE") {
        if (menuListo && state.titleReady && ((jumpHeld && !gpState.prevJump) || (startHeld && !gpState.prevStart))) {
          state.gameState = "playing";
        }
      } else if (state.gameState === "PAUSED") {
        // Fase 18A · Menú de Pausa con mando (D-Pad/Stick Up/Down + A confirma, Start/B reanuda)
        const navY = gpState.moveY > 0.5 ? 1 : (gpState.moveY < -0.5 ? -1 : 0);
        if (navY !== 0 && gpState.prevMenuNavY === 0) {
          gpState.pauseIndex = ((gpState.pauseIndex || 0) + navY + 5) % 5;
        }
        gpState.prevMenuNavY = navY;
        if (menuListo) {
          if ((startHeld && !gpState.prevStart) || (rollHeld && !gpState.prevRoll)) {
            ejecutarAccionPausa(0);
          } else if (jumpHeld && !gpState.prevJump) {
            ejecutarAccionPausa(gpState.pauseIndex || 0);
          }
        }
      } else if (state.gameState === "playing" && startHeld && !gpState.prevStart) {
        state.gameState = "PAUSED";
        gpState.pauseIndex = 0;
        if (document.pointerLockElement === stage) document.exitPointerLock();
      } else if (menuListo && ((startHeld && !gpState.prevStart) || (state.gameState === "gameover" && jumpHeld && !gpState.prevJump))) {
        if (state.gameState === "gameover") {
          reaparecerEnHogueraConservandoProgreso();
        } else if (state.gameState === "victory" && startHeld && !gpState.prevStart) {
          resetGame();
        } else if (state.gameState === "shop" && startHeld && !gpState.prevStart) {
          enterNextDungeonLevel();
        }
      }

      // Fase 14A · Navegación completa con mando en el Campamento entre niveles (D-Pad/Stick + A comprar/confirmar + Start continuar)
      if (state.gameState === "shop") {
        const { compCards, upgradeCards, supplyCards } = getShopCardRects();
        const allItems = [
          ...compCards.map((c) => ({ cx: c.x + c.w / 2, cy: c.y + c.h / 2 })),
          ...upgradeCards.map((u) => ({ cx: u.x + u.w / 2, cy: u.y + u.h / 2 })),
          ...supplyCards.map((s) => ({ cx: s.x + s.w / 2, cy: s.y + s.h / 2 })),
          { cx: shopContinueButton.x + shopContinueButton.width / 2, cy: shopContinueButton.y + shopContinueButton.height / 2 }
        ];
        const total = allItems.length;
        if (gpState.shopIndex === undefined || gpState.shopIndex >= total) gpState.shopIndex = 0;
        const navX = gpState.moveX > 0.5 ? 1 : (gpState.moveX < -0.5 ? -1 : 0);
        const navY = gpState.moveY > 0.5 ? 1 : (gpState.moveY < -0.5 ? -1 : 0);
        if (navX !== 0 && gpState.prevMenuNav === 0) {
          gpState.shopIndex = (gpState.shopIndex + navX + total) % total;
        } else if (navY !== 0 && gpState.prevMenuNavY === 0) {
          const rowStarts = [0, compCards.length, compCards.length + upgradeCards.length, total - 1];
          let curRow = 0;
          for (let r = rowStarts.length - 1; r >= 0; r--) {
            if (gpState.shopIndex >= rowStarts[r]) { curRow = r; break; }
          }
          const nextRow = (curRow + navY + rowStarts.length) % rowStarts.length;
          gpState.shopIndex = rowStarts[nextRow];
        }
        gpState.prevMenuNav = navX;
        gpState.prevMenuNavY = navY;
        if (menuListo && jumpHeld && !gpState.prevJump && allItems[gpState.shopIndex]) {
          const sel = allItems[gpState.shopIndex];
          handleShopClick(sel.cx, sel.cy);
        }
      } else if (state.gameState === "levelup") {
        const navDir = gpState.moveX > 0.5 ? 1 : (gpState.moveX < -0.5 ? -1 : 0);
        if (navDir !== 0 && gpState.prevMenuNav === 0 && state.levelUpChoices.length > 0) {
          gpState.menuIndex = (gpState.menuIndex + navDir + state.levelUpChoices.length) % state.levelUpChoices.length;
        }
        gpState.prevMenuNav = navDir;
        if (menuListo && state.levelUpChoices.length > 0) {
          if (jumpHeld && !gpState.prevJump) {
            chooseLevelUp(gpState.menuIndex);
          } else if (btn(2) && !gpState.prevBtnX && state.levelUpChoices.length >= 1) {
            chooseLevelUp(0);
          } else if (btn(3) && !gpState.prevBtnY && state.levelUpChoices.length >= 2) {
            chooseLevelUp(1);
          } else if (rollHeld && !gpState.prevRoll && state.levelUpChoices.length >= 3) {
            chooseLevelUp(2);
          }
        }
      } else if (state.gameState === "playing") {
        // Fase 23B · Durante la cinemática del Muro del Bajo, A avanza el diálogo y congela acciones de combate
        if (state.helmCinematic && state.helmCinematic.active) {
          if (jumpHeld && !gpState.prevJump) avanzarCinematicaMuroHelm();
          gpState.prevJump = jumpHeld;
          gpState.prevRoll = rollHeld;
          gpState.prevAttack = attackHeld;
          gpState.prevBlock = blockHeld;
          gpState.prevSwap = swapHeld;
          gpState.prevStart = startHeld;
          gpState.prevLockOn = lockOnHeld;
          gpState.prevBtnX = btn(2);
          gpState.prevBtnY = btn(3);
          return;
        }
        // Botón A: Atravesar Puerta de Niebla o Descansar en la Gracia si estás junto a ellas; si no, Saltar
        if (jumpHeld && !gpState.prevJump) {
          if (!tryContextInteraction("A")) {
            tryJump();
          }
        }

        // Botón B: Rodar / Esquivar
        if (rollHeld && !gpState.prevRoll) {
          tryDashOrCharge();
        }

        // Botón Y o RB: Si pulsas Y junto al Punto de Gracia descansas en él; en cualquier otro lugar cambia entre Espada y Arco
        if (swapHeld && !gpState.prevSwap) {
          gpState.chargingBowWithPad = false;
          gpState.blockingWithPad = false;
          gpState.aimingWithPad = false;
          if (!(btn(3) && isNearGrace(getCurrentRoom()) && tryContextInteraction("Y"))) {
            toggleWeapon();
          }
        }

        // Botón X o Gatillo derecho (RT): Espadazo o Mantener y soltar para cargar y disparar el Arco
        if (aragorn.weapon === "sword") {
          if (attackHeld && !gpState.prevAttack) {
            trySwordAttack(false);
          }
        } else if (aragorn.weapon === "bow") {
          if (attackHeld && !gpState.prevAttack) {
            if (aragorn.arrows > 0) {
              aragorn.isChargingBow = true;
              aragorn.bowCharge = 0;
              gpState.chargingBowWithPad = true;
            } else {
              addFloatingText(aragorn.x, aragorn.y, "¡Sin flechas!", "#ff857a", 13);
            }
          } else if (!attackHeld && gpState.prevAttack && gpState.chargingBowWithPad) {
            if (aragorn.isChargingBow) {
              fireArrow();
              aragorn.isChargingBow = false;
              aragorn.bowCharge = 0;
            }
            gpState.chargingBowWithPad = false;
          }
        }

        // Gatillo izquierdo (LT) o Botón LB: Cubrirse / Bloquear con la espada (o zoom suave con el arco)
        if (aragorn.weapon === "sword") {
          if (blockHeld) {
            if (!gpState.prevBlock && !aragorn.isBlocking) {
              aragorn.parryWindowTimer = 0.24;
            }
            aragorn.isBlocking = true;
            gpState.blockingWithPad = true;
          } else if (!blockHeld && gpState.prevBlock && gpState.blockingWithPad) {
            aragorn.isBlocking = false;
            gpState.blockingWithPad = false;
          }
        } else if (aragorn.weapon === "bow") {
          if (blockHeld) {
            aragorn.isAimingBow = true;
            gpState.aimingWithPad = true;
          } else if (!blockHeld && gpState.prevBlock && gpState.aimingWithPad) {
            aragorn.isAimingBow = false;
            gpState.aimingWithPad = false;
          }
        }

        // R3: Fijar objetivo
        if (lockOnHeld && !gpState.prevLockOn) toggleLockOn();
      }

      gpState.prevJump = jumpHeld;
      gpState.prevRoll = rollHeld;
      gpState.prevAttack = attackHeld;
      gpState.prevBlock = blockHeld;
      gpState.prevSwap = swapHeld;
      gpState.prevStart = startHeld;
      gpState.prevLockOn = lockOnHeld;
      gpState.prevBtnX = btn(2);
      gpState.prevBtnY = btn(3);
    }

    export function isSprintHeld() {
      return (keys.shift && (performance.now() - keys.shiftDownAt) >= SHIFT_TAP_MS) || gpState.sprintHeld;
    }

    // Dirección de ataque libre: hacia donde mira la cámara (ratón capturado) o hacia el cursor
    export function getFreeAimAngle() {
      if (camState.pointerLocked) return Math.atan2(-Math.cos(camState.yaw), Math.sin(camState.yaw));
      return Math.atan2(mouse.y - aragorn.y, mouse.x - aragorn.x);
    }

    export function changeCameraSensitivity(delta) {
      camState.sensitivity = Math.max(0.3, Math.min(2.0, Math.round((camState.sensitivity + delta) * 100) / 100));
      showBanner("Sensibilidad de cámara", `${Math.round(camState.sensitivity * 100)}%  (teclas - y +)`, 1.3);
    }


    export function tryJump() {
      if (state.gameState !== "playing" || aragorn.dashTimer > 0) return;
      if (!aragorn.grounded) return;
      if (!consumeStamina(9)) {
        addFloatingText(aragorn.x, aragorn.y, "Sin resistencia", "#a8dadc", 12);
        return;
      }
      aragorn.vz = 9.6;
      aragorn.grounded = false;
      aragorn.jumpsLeft = 0;
      aragorn.isBlocking = false;
      spawnParticles(aragorn.x, aragorn.y, 6, ["#cdbf9e", "#8f8370"]);
    }

    export function consumeStamina(cost) {
      if (aragorn.stamina < cost * 0.45) return false;
      aragorn.stamina = Math.max(0, aragorn.stamina - cost);
      aragorn.staminaDelay = 0.55;
      return true;
    }

    export function toggleLockOn() {
      if (state.gameState !== "playing") return;
      const room = getCurrentRoom();
      if (state.lockedTarget && room.orcs.includes(state.lockedTarget) && state.lockedTarget.hp > 0) {
        state.lockedTarget = null;
        return;
      }
      // Fase 11A · Fija al enemigo vivo más cercano dentro de 18m (450u) en el cono frontal de la cámara
      const maxLockDist = 450; // 18 metros (25u = 1m)
      const fwdX = Math.sin(camState.yaw), fwdY = -Math.cos(camState.yaw);
      let best = null, bestScore = Infinity;
      for (const orc of room.orcs) {
        if (orc.hp <= 0) continue;
        const dx = orc.x - aragorn.x, dy = orc.y - aragorn.y;
        const d = Math.hypot(dx, dy);
        if (d > maxLockDist) continue;
        const inv = 1 / (d || 1);
        const dot = (dx * inv) * fwdX + (dy * inv) * fwdY;
        if (dot < 0.15 && d > 95) continue; // Cono frontal (salvo enemigo pegado cuerpo a cuerpo)
        const score = d - dot * 160 - (orc.isBoss ? 100 : 0);
        if (score < bestScore) { bestScore = score; best = orc; }
      }
      state.lockedTarget = best;
    }

    export function useAthelasFlask() {
      if (state.gameState !== "playing") return;
      if (aragorn.flasks <= 0) { addFloatingText(aragorn.x, aragorn.y, "Sin Frascos de Athelas", "#ff857a", 13); return; }
      if (aragorn.hp >= aragorn.maxHp) { addFloatingText(aragorn.x, aragorn.y, "Vida al máximo", "#b8f2c9", 13); return; }
      aragorn.flasks -= 1;
      const heal = Math.round(aragorn.maxHp * 0.45);
      aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + heal);
      spawnParticles(aragorn.x, aragorn.y, 18, ["#51cf66", "#80ffdb", "#ffe066"]);
      addFloatingText(aragorn.x, aragorn.y, `+${heal} Frasco de Athelas`, "#8ce99a", 15);
    }

    export function toggleWeapon() {
      if (state.gameState !== "playing") return;
      aragorn.weapon = aragorn.weapon === "sword" ? "bow" : "sword";
      aragorn.isBlocking = false;
      aragorn.isChargingBow = false;
      aragorn.isAimingBow = false;
      aragorn.bowCharge = 0;
    }

    export function getCurrentZoneInfo(room = getCurrentRoom()) {
      const wz = to3DZ(aragorn.y);
      if ((room && room.fogGateCrossed) || wz < -26.2) {
        return { id: 3, short: "Sala 3/3 · Jefe", color: "#ffb870" };
      }
      if (wz > 32.2) {
        const rem1 = room ? room.orcs.filter((o) => o.roomStage === 1 && o.hp > 0).length : 0;
        return {
          id: 1,
          short: `Sala 1/3 · Enemigos: ${rem1}`,
          color: rem1 > 0 ? "#ffe07d" : "#8ce99a"
        };
      }
      const rem2 = room ? room.orcs.filter((o) => o.roomStage === 2 && o.hp > 0).length : 0;
      return {
        id: 2,
        short: `Sala 2/3 · Enemigos: ${rem2}`,
        color: rem2 > 0 ? "#ff9e7a" : "#8ce99a"
      };
    }

    export function isNearGrace(room = getCurrentRoom()) {
      if (!room || room.fogGateCrossed) return false;
      const nearStart = Boolean(room.shrinePos && Math.hypot(aragorn.x - room.shrinePos.x, aragorn.y - room.shrinePos.y) < 92);
      const nearMid = Boolean(room.midGracePos && Math.hypot(aragorn.x - room.midGracePos.x, aragorn.y - room.midGracePos.y) < 96);
      return nearStart || nearMid;
    }

    export function isNearLockedRoom1Gate(room = getCurrentRoom()) {
      if (!room || room.room1Cleared || room.fogGateCrossed) return false;
      const wx = to3DX(aragorn.x), wz = to3DZ(aragorn.y);
      return Math.abs(wx) < 5.2 && wz >= 31.8 && wz <= 36.6;
    }

    export function isNearLockedFogGate(room = getCurrentRoom()) {
      if (!room || room.room2Cleared || room.fogGateCrossed || room.bossDefeated) return false;
      const wx = to3DX(aragorn.x), wz = to3DZ(aragorn.y);
      return Math.abs(wx) < 5.0 && wz >= -26.8 && wz <= -20.8;
    }

    export function isNearFogGate(room = getCurrentRoom()) {
      if (!room || !room.room2Cleared || room.fogGateCrossed || room.bossDefeated) return false;
      const wx = to3DX(aragorn.x), wz = to3DZ(aragorn.y);
      return Math.abs(wx) < 5.0 && wz >= -26.8 && wz <= -20.8;
    }

    export function restAtGrace(room = getCurrentRoom()) {
      if (!room || (!room.shrinePos && !room.midGracePos)) return false;
      const isMid = Boolean(room.midGracePos && Math.hypot(aragorn.x - room.midGracePos.x, aragorn.y - room.midGracePos.y) < 110);
      const pos = isMid ? room.midGracePos : room.shrinePos;
      if (!pos) return false;

      aragorn.hp = aragorn.maxHp;
      aragorn.stamina = aragorn.maxStamina;
      aragorn.flasks = aragorn.maxFlasks;
      aragorn.arrows = Math.max(aragorn.arrows, CONFIG.startingArrows);
      if (state.companion) state.companion.hp = state.companion.maxHp;

      // Guarda la posición como checkpoint de reaparición en el nivel actual
      state.checkpoint = { levelIndex: state.currentLevelIndex, x: pos.x, y: pos.y };
      if (isMid) {
        room.midGraceActivated = true;
        if (room.midGraceRingMesh && room.midGraceRingMesh.material) {
          room.midGraceRingMesh.material.color.setHex(0x80ffdb);
          room.midGraceRingMesh.material.opacity = 0.85;
        }
      }

      const gy = getTerrainHeight2D(pos.x, pos.y);
      spawnWaterOrAirRing(pos.x, pos.y, gy + 0.12, isMid ? 0x80ffdb : 0xffe07d, 3.6);
      spawnParticles(pos.x, pos.y, 26, ["#ffd966", "#fff3bf", "#80ffdb"]);
      addFloatingText(aragorn.x, aragorn.y, isMid ? "¡PUNTO DE GRACIA ACTIVADO!" : "¡Gracia descansada · Vida y Athelas al máximo!", "#ffe07d", 15);
      showBanner(
        isMid ? "PUNTO DE GRACIA ACTIVADO" : "Gracia Restaurada",
        isMid ? "Reaparición guardada en este punto · Vida, Resistencia y Athelas al máximo" : "Vida, Resistencia y Frascos de Athelas recuperados",
        2.6
      );
      return true;
    }

    export function crossFogGate(room = getCurrentRoom()) {
      const restantes = contarEnemigosRestantesNivel(room);
      if (!room || !room.room2Cleared || restantes > 0 || (room.helmSiege && !room.helmSiege.completed) || room.fogGateCrossed) {
        if (room && !room.fogGateCrossed && !room.bossDefeated && (restantes > 0 || (room.helmSiege && !room.helmSiege.completed))) {
          showBanner("SELLO ACTIVO", `Quedan ${Math.max(1, restantes)} enemigos por derrotar antes de enfrentar al Jefe`, 2.2);
        }
        return false;
      }
      room.fogGateCrossed = true;
      room.fogGateLocked = true;
      room.currentStage = 3;
      state.lockedTarget = null;

      // Cruza el umbral hacia el interior de la Sala 3 (Arena del Jefe)
      aragorn.x = to2DX(0);
      aragorn.y = to2DY(-30.4);
      const insideH = Math.max(WATER_Y - 0.16, getTerrainHeight3D(0, -30.4));
      aragorn.z = insideH;
      aragorn.groundZ = insideH;
      aragorn.vz = 0;
      aragorn.vx = 0;
      aragorn.vy = 0;
      aragorn.grounded = true;
      aragorn.isBlocking = false;
      aragorn.isChargingBow = false;
      aragorn.bowCharge = 0;
      aragorn.aimAngle = -Math.PI / 2;
      camState.targetYaw = 0;
      camState.yaw = 0;

      if (state.companion) {
        state.companion.x = to2DX(-2.2);
        state.companion.y = to2DY(-29.4);
        state.companion.vx = 0;
        state.companion.vy = 0;
      }

      // Carga diferida: genera al Boss de la Sala 3 únicamente al atravesar la Puerta de Niebla dorada
      const lvl = getCurrentLevel();
      const spawnedBoss = spawnSala3Boss(room, lvl);
      let awakenedBossName = spawnedBoss ? spawnedBoss.name : null;
      for (const o of room.orcs) {
        if (!o.isBoss && o.campId !== 99) {
          o.aggroed = false;
          o.vx = 0;
          o.vy = 0;
        } else {
          o.aggroed = true;
          if (o.isBoss && !awakenedBossName) awakenedBossName = o.name;
        }
      }
      for (const ea of enemyArrows) {
        releaseProjectileMesh(ea.mesh);
      }
      enemyArrows.length = 0;

      // Intensifica visualmente la Puerta de Niebla para indicar que ha quedado sellada detrás de Aragorn
      if (state.roomFogGateMesh && state.roomFogGateMesh.userData) {
        if (state.roomFogGateMesh.userData.fogMatFront) state.roomFogGateMesh.userData.fogMatFront.opacity = 0.86;
        if (state.roomFogGateMesh.userData.fogMatGlow) state.roomFogGateMesh.userData.fogMatGlow.opacity = 0.48;
        if (state.roomFogGateMesh.userData.fogLight) state.roomFogGateMesh.userData.fogLight.intensity = 5.0;
      }

      state.roomTransitionAlpha = 0.35;
      spawnParticles(aragorn.x, aragorn.y, 20, ["#ffe07d", "#ffd166", "#ffffff"]);
      showBanner(
        awakenedBossName || lvl.bossName,
        "¡La puerta de niebla se ha cerrado tras de ti! · Derrota al Jefe para abrir el paso",
        3.4
      );
      return true;
    }

    export function tryContextInteraction(sourceBtn = "E") {
      if (state.gameState !== "playing") return false;
      const room = getCurrentRoom();
      if (room && room.portalActive && room.portalDelay <= 0 && Math.hypot(aragorn.x - room.portalPos.x, aragorn.y - room.portalPos.y) < 92 && (sourceBtn === "E" || sourceBtn === "A")) {
        advanceToNextLevel();
        return true;
      }
      if (isNearLockedFogGate(room) && (sourceBtn === "E" || sourceBtn === "A")) {
        const rest = contarEnemigosRestantesNivel(room);
        showBanner("SELLO ACTIVO", `Quedan ${Math.max(1, rest)} enemigos por derrotar antes de enfrentar al Jefe`, 2.2);
        return true;
      }
      if (isNearFogGate(room) && (sourceBtn === "E" || sourceBtn === "A")) {
        return crossFogGate(room);
      }
      if (room && room.optionalChestPos && !room.optionalChestOpened && Math.hypot(aragorn.x - room.optionalChestPos.x, aragorn.y - room.optionalChestPos.y) < 88 && (sourceBtn === "E" || sourceBtn === "A")) {
        room.optionalChestOpened = true;
        aragorn.coins += 35;
        aragorn.arrows += 6;
        aragorn.flasks = Math.min(aragorn.maxFlasks + 1, aragorn.flasks + 1);
        const cy = getTerrainHeight2D(room.optionalChestPos.x, room.optionalChestPos.y);
        spawnWaterOrAirRing(room.optionalChestPos.x, room.optionalChestPos.y, cy + 0.15, 0xffd700, 3.0);
        spawnParticles(room.optionalChestPos.x, room.optionalChestPos.y, 24, ["#ffd700", "#fff3bf", "#51cf66"]);
        addFloatingText(aragorn.x, aragorn.y, "+35 monedas · +6 flechas · +1 Athelas", "#ffd966", 15);
        showBanner("¡Cofre de Gondor saqueado!", "Has encontrado monedas, flechas y un frasco de Athelas", 2.4);
        return true;
      }
      if (isNearGrace(room) && (sourceBtn === "E" || sourceBtn === "A" || sourceBtn === "Y")) {
        return restAtGrace(room);
      }
      return false;
    }

    export function getCameraMoveInput() {
      const kbFwd = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
      const kbRight = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      // Combina teclado (WASD / Flechas) y mando de Xbox (Stick izquierdo / Cruceta) al mismo tiempo
      const inFwd = Math.max(-1, Math.min(1, kbFwd - gpState.moveY));
      const inRight = Math.max(-1, Math.min(1, kbRight + gpState.moveX));
      const fwdX = Math.sin(camState.yaw), fwdY = -Math.cos(camState.yaw);
      const rgtX = Math.cos(camState.yaw), rgtY = Math.sin(camState.yaw);
      let dx = fwdX * inFwd + rgtX * inRight;
      let dy = fwdY * inFwd + rgtY * inRight;
      const l = Math.hypot(dx, dy);
      const mag = Math.min(1, l);
      if (l > 0.01) { dx = (dx / l) * mag; dy = (dy / l) * mag; }
      return { dx, dy, moving: l > 0.01 };
    }

    export function tryDashOrCharge() {
      if (state.gameState !== "playing" || aragorn.dashCooldownTimer > 0) return;
      if (!consumeStamina(22)) {
        addFloatingText(aragorn.x, aragorn.y, "Sin resistencia", "#a8dadc", 12);
        return;
      }
      const inp = getCameraMoveInput();
      let dx = inp.dx, dy = inp.dy;
      if (!inp.moving) {
        dx = Math.cos(aragorn.aimAngle);
        dy = Math.sin(aragorn.aimAngle);
      }
      aragorn.dashDirX = dx;
      aragorn.dashDirY = dy;
      aragorn.aimAngle = Math.atan2(dy, dx);
      aragorn.dashDurationCur = 0.26;
      aragorn.dashTimer = aragorn.dashDurationCur;
      aragorn.dashCooldownTimer = getDashCooldown() * 0.72;
      spawnParticles(aragorn.x, aragorn.y, 10, ["#e6cfa0", "#ffffff"]);
    }

    export function trySwordAttack(heavy = false) {
      if (state.gameState !== "playing" || aragorn.isBlocking || aragorn.swordCooldownTimer > 0 || aragorn.dashTimer > 0) return;
      const cost = heavy ? 28 : 15;
      if (!consumeStamina(cost)) {
        addFloatingText(aragorn.x, aragorn.y, "Sin resistencia", "#a8dadc", 12);
        return;
      }
      aragorn.isHeavyAttack = heavy;
      if (heavy) {
        aragorn.comboStep = 3;
        aragorn.swordDurationCur = 0.26;
        aragorn.swordCooldownTimer = getSwordCooldown() * 1.45;
      } else {
        aragorn.comboStep = aragorn.comboResetTimer > 0 ? ((aragorn.comboStep % 3) + 1) : 1;
        aragorn.comboResetTimer = 0.95;
        aragorn.swordDurationCur = aragorn.comboStep === 3 ? 0.22 : CONFIG.swordDuration;
        aragorn.swordCooldownTimer = aragorn.comboStep === 3 ? getSwordCooldown() * 1.15 : getSwordCooldown();
      }
      // Ataque en salto (estilo Elden Ring): golpe fuerte que cae en picado sobre el enemigo
      aragorn.isJumpAttack = !aragorn.grounded;
      if (aragorn.isJumpAttack) {
        aragorn.isHeavyAttack = true;
        aragorn.comboStep = 3;
        aragorn.swordDurationCur = 0.3;
        aragorn.vz = Math.min(aragorn.vz, -3.5);
        addFloatingText(aragorn.x, aragorn.y, "¡Ataque en salto!", "#ffd966", 13);
      }
      aragorn.swordTimer = aragorn.swordDurationCur;
      aragorn.fbxSwordAnimTimer = Math.max(0.46, aragorn.swordDurationCur * 2.3);
      aragorn.swordSwingId += 1;
      // Apunta al objetivo fijado o hacia donde mira la cámara / el cursor
      if (state.lockedTarget && state.lockedTarget.hp > 0) {
        aragorn.aimAngle = Math.atan2(state.lockedTarget.y - aragorn.y, state.lockedTarget.x - aragorn.x);
      } else {
        aragorn.aimAngle = getFreeAimAngle();
      }
      aragorn.swordAngle = aragorn.aimAngle;
      // Pequeño paso adelante estilo Elden Ring al dar el espadazo
      aragorn.x += Math.cos(aragorn.swordAngle) * (heavy ? 18 : 10);
      aragorn.y += Math.sin(aragorn.swordAngle) * (heavy ? 18 : 10);
    }


    export function getEnemyChestHeight3D(orc) {
      // Fase 23C · Altura real del pecho/torso (~58% de la altura visual sobre su y3D real)
      const hVis = orc.role === "balrog" ? 5.2 : orc.role === "sauron" ? 5.0 : (orc.role === "troll" || orc.role === "brute" || orc.role === "cave_troll") ? 4.7 : (orc.role === "witch_king" || orc.role === "lurtz" || orc.role === "orthanc_specter") ? 3.5 : orc.role === "wraith" ? 3.1 : orc.role === "warg" ? 1.65 : 2.55;
      return hVis * 0.58;
    }

    // Calcula el punto 3D exacto bajo la cruceta central (reutilizando vectores sin crear basura en el loop)
    const bowRayPt = new THREE.Vector3();
    const bowEnemyPt = new THREE.Vector3();
    const bowClosestPt = new THREE.Vector3();
    const bowScratchDiff = new THREE.Vector3();
    const bowTargetScratch = new THREE.Vector3();

    export function computeBowAim3D(chargeRatio = 1) {
      const room = getCurrentRoom();
      // Fase 12 · Con mando, Pointer Lock o tensando el arco, ignora el cursor antiguo del ratón y apunta siempre desde el centro de la cámara 3D
      const usarCentroCamara = Boolean(camState.pointerLocked || gpState.connected || aragorn.isChargingBow || aragorn.isAimingBow);
      const ndc = usarCentroCamara
        ? { x: 0, y: 0 }
        : {
            x: ((mouse.screenX || CONFIG.width / 2) / CONFIG.width) * 2 - 1,
            y: -((mouse.screenY || CONFIG.height / 2) / CONFIG.height) * 2 + 1
          };
      raycaster.setFromCamera(ndc, camera);
      const ray = raycaster.ray;

      const startX = to3DX(aragorn.x);
      const startZ = to3DZ(aragorn.y);
      const startY = aragorn.z + 1.54;

      const arrowSpeed2D = (520 + (1080 - 520) * chargeRatio) * (1 + aragorn.upgrades.bowCharge * 0.12);
      const speed3D = arrowSpeed2D * S;
      const grav3D = 5.2 * (1 - chargeRatio * 0.58);

      let targetOrc = null;
      let target3D = null;

      // 1. Si el jugador fijó objetivo con F / Tab, apunta directo a su torso con ligera predicción de movimiento
      if (state.lockedTarget && room && room.orcs.includes(state.lockedTarget) && state.lockedTarget.hp > 0) {
        targetOrc = state.lockedTarget;
      } else if (room) {
        // 2. Asistencia magnética suave sobre la cruceta: detecta enemigos cercanos al rayo central de la mira
        let bestScore = Infinity;
        for (const orc of room.orcs) {
          if (orc.hp <= 0) continue;
          const ox = to3DX(orc.x), oz = to3DZ(orc.y);
          const baseY = (orc.z !== undefined ? orc.z : obtenerAlturaSuelo2D(orc.x, orc.y, 0, room)) + (orc.bossJumpZ || 0);
          const oy = baseY + getEnemyChestHeight3D(orc);
          bowEnemyPt.set(ox, oy, oz);
          const tAlong = bowScratchDiff.subVectors(bowEnemyPt, ray.origin).dot(ray.direction);
          if (tAlong < 1.2 || tAlong > 72) continue;
          ray.closestPointToPoint(bowEnemyPt, bowClosestPt);
          const perpDist = bowClosestPt.distanceTo(bowEnemyPt);
          const hitConeR = (orc.radius * S) * 1.45 + 0.56 + tAlong * 0.016;
          if (perpDist <= hitConeR) {
            const score = (perpDist / hitConeR) * 18 + tAlong * 0.18;
            if (score < bestScore) {
              bestScore = score;
              targetOrc = orc;
            }
          }
        }
      }

      if (targetOrc) {
        const ox = to3DX(targetOrc.x), oz = to3DZ(targetOrc.y);
        const baseY = (targetOrc.z !== undefined ? targetOrc.z : obtenerAlturaSuelo2D(targetOrc.x, targetOrc.y, 0, room)) + (targetOrc.bossJumpZ || 0);
        const oy = baseY + getEnemyChestHeight3D(targetOrc);
        const estDist = Math.hypot(ox - startX, oy - startY, oz - startZ);
        const leadT = Math.min(0.65, estDist / Math.max(12, speed3D)) * 0.42;
        target3D = bowTargetScratch.set(
          ox + (targetOrc.vx || 0) * S * leadT,
          oy,
          oz + (targetOrc.vy || 0) * S * leadT
        );
      } else {
        // 3. Revisa cajas rompibles cercanas al rayo o intersecta el terreno 3D real bajo la cruceta
        if (room) {
          for (const c of room.crates) {
            const cx3 = to3DX(c.x + c.w / 2), cz3 = to3DZ(c.y + c.h / 2);
            const cy3 = (c.baseY || 0) + 0.65;
            bowEnemyPt.set(cx3, cy3, cz3);
            const tAlong = bowScratchDiff.subVectors(bowEnemyPt, ray.origin).dot(ray.direction);
            if (tAlong > 1.2 && tAlong < 55) {
              ray.closestPointToPoint(bowEnemyPt, bowClosestPt);
              if (bowClosestPt.distanceTo(bowEnemyPt) < 1.05) {
                target3D = bowTargetScratch.copy(bowEnemyPt);
                break;
              }
            }
          }
        }
        if (!target3D) {
          // Marcha a lo largo del rayo 3D para hallar el punto exacto donde la cruceta toca colinas, suelo o agua
          let hitD = null;
          for (let d = 2.5; d <= 68; d += 0.65) {
            ray.at(d, bowRayPt);
            const terrH = Math.max(WATER_Y, getTerrainHeight3D(bowRayPt.x, bowRayPt.z));
            if (bowRayPt.y <= terrH + 0.05) {
              // Refinamiento fino entre d - 0.65 y d
              let lo = d - 0.65, hi = d;
              for (let k = 0; k < 5; k++) {
                const mid = (lo + hi) * 0.5;
                ray.at(mid, bowRayPt);
                if (bowRayPt.y <= Math.max(WATER_Y, getTerrainHeight3D(bowRayPt.x, bowRayPt.z)) + 0.02) hi = mid;
                else lo = mid;
              }
              hitD = (lo + hi) * 0.5;
              break;
            }
          }
          target3D = bowTargetScratch;
          ray.at(hitD !== null ? hitD : 54, target3D);
          if (hitD !== null) {
            target3D.y = Math.max(WATER_Y + 0.06, getTerrainHeight3D(target3D.x, target3D.z) + 0.08);
          }
        }
      }

      // Vector 3D convergido desde la mano de Aragorn hasta el objetivo exacto de la cruceta (compensa caída por gravedad)
      let dx3 = target3D.x - startX;
      let dy3 = target3D.y - startY;
      let dz3 = target3D.z - startZ;
      const horiz3 = Math.hypot(dx3, dz3);
      if (horiz3 < 0.8) {
        const fwdX = Math.sin(camState.yaw), fwdZ = -Math.cos(camState.yaw);
        dx3 = fwdX * 12;
        dz3 = fwdZ * 12;
      }
      const dist3D = Math.max(1.0, Math.hypot(dx3, dy3, dz3));
      const flightT = dist3D / speed3D;
      const vx3 = dx3 / flightT;
      const vz3 = dz3 / flightT;
      const vy3 = dy3 / flightT + 0.5 * grav3D * flightT;

      const aimAngle2D = Math.atan2(to2DY(startZ + dz3) - aragorn.y, to2DX(startX + dx3) - aragorn.x);
      const muzzleX = startX + (dx3 / dist3D) * 0.85;
      const muzzleY = startY;
      const muzzleZ = startZ + (dz3 / dist3D) * 0.85;

      return {
        muzzleX, muzzleY, muzzleZ,
        target3D, targetOrc,
        vx3, vy3, vz3, grav3D, flightT,
        aimAngle2D, arrowSpeed2D
      };
    }

    export function fireArrow() {
      if (state.gameState !== "playing" || aragorn.arrows <= 0) return;
      aragorn.fbxBowAnimTimer = 0.45;
      const ratio = Math.min(aragorn.bowCharge / getBowMaxCharge(), 1);
      const aim = computeBowAim3D(ratio);
      aragorn.aimAngle = aim.aimAngle2D;
      const isCrit = ratio >= 0.88;
      const mesh = createArrow3DMesh(isCrit);
      mesh.position.set(aim.muzzleX, aim.muzzleY, aim.muzzleZ);
      mesh.lookAt(aim.muzzleX + aim.vx3, aim.muzzleY + aim.vy3, aim.muzzleZ + aim.vz3);

      arrows.push({
        x: to2DX(aim.muzzleX),
        y: to2DY(aim.muzzleZ),
        x3: aim.muzzleX,
        y3: aim.muzzleY,
        z3: aim.muzzleZ,
        vx: aim.vx3 / S,
        vy: aim.vz3 / S,
        vx3: aim.vx3,
        vy3: aim.vy3,
        vz3: aim.vz3,
        grav3D: aim.grav3D,
        age: 0,
        damage: Math.round(20 + 36 * ratio + (aragorn.level - 1) * 4 + aragorn.upgrades.attack * 6),
        isCrit,
        active: true,
        mesh
      });
      aragorn.arrows -= 1;
    }


    export function handleShopClick(mx, my) {
      const { compCards, upgradeCards, supplyCards } = getShopCardRects();
      for (const c of compCards) {
        if (mx >= c.x && mx <= c.x + c.w && my >= c.y && my <= c.y + c.h) {
          if (state.companion && state.companion.id === c.item.id) { state.shopMessage = `${c.item.name} ya está listo`; state.shopMessageTimer = 2.2; return; }
          if (aragorn.coins >= c.item.cost) {
            aragorn.coins -= c.item.cost;
            setCompanion(c.item.id);
            state.shopMessage = `¡${c.item.name} se une durante el próximo nivel!`;
            state.shopMessageTimer = 3.0;
          } else { state.shopMessage = `Te faltan ${c.item.cost - aragorn.coins} monedas`; state.shopMessageTimer = 2.2; }
          return;
        }
      }
      for (const u of upgradeCards) {
        if (mx >= u.x && mx <= u.x + u.w && my >= u.y && my <= u.y + u.h) {
          if (aragorn.coins < u.cost) { state.shopMessage = `Te faltan ${u.cost - aragorn.coins} monedas`; state.shopMessageTimer = 2.2; return; }
          aragorn.coins -= u.cost;
          applyUpgrade(u.item.id);
          state.shopMessage = `¡Mejora comprada: ${u.item.name}!`;
          state.shopMessageTimer = 2.4;
          return;
        }
      }
      for (const s of supplyCards) {
        if (mx >= s.x && mx <= s.x + s.w && my >= s.y && my <= s.y + s.h) {
          if (s.item.id === "minimap" && aragorn.hasMinimap) { state.shopMessage = "Ya tienes el Mapa de este nivel"; state.shopMessageTimer = 2.0; return; }
          if (aragorn.coins < s.item.cost) { state.shopMessage = `No tienes suficientes monedas (${s.item.cost})`; state.shopMessageTimer = 2.2; return; }
          if (s.item.id === "minimap") {
            aragorn.coins -= s.item.cost;
            aragorn.hasMinimap = true;
            state.shopMessage = "¡Mapa del Nivel comprado! Verás el minimapa arriba a la derecha";
            state.shopMessageTimer = 3.0;
          } else if (s.item.id === "arrows") {
            aragorn.coins -= s.item.cost;
            aragorn.arrows += 8;
            state.shopMessage = "¡Compraste +8 flechas!";
            state.shopMessageTimer = 2.2;
          } else if (s.item.id === "heal") {
            if (aragorn.hp >= aragorn.maxHp) { state.shopMessage = "Tu vida ya está al máximo"; state.shopMessageTimer = 2.0; return; }
            aragorn.coins -= s.item.cost;
            aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + 45);
            state.shopMessage = "¡Recuperaste +45 de Vida!";
            state.shopMessageTimer = 2.2;
          }
          return;
        }
      }
      if (mx >= shopContinueButton.x && mx <= shopContinueButton.x + shopContinueButton.width && my >= shopContinueButton.y && my <= shopContinueButton.y + shopContinueButton.height) {
        enterNextDungeonLevel();
      }
    }

    document.addEventListener("pointerlockchange", () => {
      camState.pointerLocked = document.pointerLockElement === stage;
    });

    window.addEventListener("keydown", (e) => {
      if (["Space", "Tab", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault();
      if (e.code === "KeyW" || e.code === "ArrowUp") keys.up = true;
      if (e.code === "KeyS" || e.code === "ArrowDown") keys.down = true;
      if (e.code === "KeyA") keys.left = true;
      if (e.code === "KeyD") keys.right = true;
      if (e.code === "ArrowLeft") keys.camLeft = true;
      if (e.code === "ArrowRight") keys.camRight = true;
      if ((e.code === "ShiftLeft" || e.code === "ShiftRight") && !e.repeat) {
        keys.shift = true;
        keys.shiftDownAt = performance.now();
        keys.shiftUsed = false;
      }

      if (!e.repeat && (e.code === "Minus" || e.code === "NumpadSubtract")) changeCameraSensitivity(-0.15);
      if (!e.repeat && (e.code === "Equal" || e.code === "NumpadAdd")) changeCameraSensitivity(0.15);

      if (e.code === "Escape" && !e.repeat) {
        if (state.gameState === "playing") {
          state.gameState = "PAUSED";
          gpState.pauseIndex = 0;
          if (document.pointerLockElement === stage) document.exitPointerLock();
          return;
        }
        if (state.gameState === "PAUSED") {
          ejecutarAccionPausa(0);
          return;
        }
      }
      if (e.code === "Enter" && !e.repeat && state.gameState === "TITLE" && state.titleReady) {
        state.gameState = "playing";
        rebloquearPunteroCamara();
        return;
      }
      if (state.gameState === "TITLE" || state.gameState === "PAUSED") return;

      if (state.gameState === "levelup" && !e.repeat) {
        if (e.code === "Digit1") { chooseLevelUp(0); return; }
        if (e.code === "Digit2") { chooseLevelUp(1); return; }
        if (e.code === "Digit3") { chooseLevelUp(2); return; }
      }
      // Atajos de teclado de prueba: solo teclas del 1 al 5 para saltar directamente entre los 5 niveles
      if (state.gameState !== "levelup" && !e.repeat) {
        const testLevelKeys = {
          Digit1: 0, Numpad1: 0,
          Digit2: 1, Numpad2: 1,
          Digit3: 2, Numpad3: 2,
          Digit4: 3, Numpad4: 3,
          Digit5: 4, Numpad5: 4
        };
        if (testLevelKeys[e.code] !== undefined) {
          irANivelDePrueba(testLevelKeys[e.code]);
          return;
        }
      }
      if (state.helmCinematic && state.helmCinematic.active) {
        if (!e.repeat && (e.code === "Enter" || e.code === "Space" || e.code === "KeyE")) {
          e.preventDefault();
          avanzarCinematicaMuroHelm();
        }
        return;
      }
      if ((e.code === "KeyF" || e.code === "Tab") && !e.repeat && state.gameState === "playing") toggleLockOn();
      if (e.code === "F9" && !e.repeat) {
        e.preventDefault();
        state.debugCollidersF9 = !state.debugCollidersF9;
        showBanner("Visor de Colisiones [F9]", state.debugCollidersF9 ? "Rojo: colisionadores sólidos · Verde: superficies pisables" : "Oculto", 1.8);
        return;
      }
      if (e.code === "KeyC" && !e.repeat && state.gameState === "playing") tryDashOrCharge();
      if (e.code === "KeyV" && !e.repeat && state.gameState === "playing" && aragorn.weapon === "sword") trySwordAttack(true);
      if (e.code === "KeyQ" && !e.repeat) toggleWeapon();
      if (e.code === "KeyE" && !e.repeat) {
        tryContextInteraction("E");
      }
      if (e.code === "Space" && !e.repeat && state.gameState === "playing") tryJump();
      if (e.code === "Enter" && !e.repeat && state.gameState === "shop") enterNextDungeonLevel();
      if (e.code === "KeyR" && !e.repeat) {
        if (state.gameState === "gameover") reaparecerEnHogueraConservandoProgreso();
        else if (state.gameState === "victory") resetGame();
        else if (state.gameState === "playing") useAthelasFlask();
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "KeyW" || e.code === "ArrowUp") keys.up = false;
      if (e.code === "KeyS" || e.code === "ArrowDown") keys.down = false;
      if (e.code === "KeyA") keys.left = false;
      if (e.code === "KeyD") keys.right = false;
      if (e.code === "ArrowLeft") keys.camLeft = false;
      if (e.code === "ArrowRight") keys.camRight = false;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") {
        const heldMs = performance.now() - keys.shiftDownAt;
        if (keys.shift && !keys.shiftUsed && heldMs < SHIFT_TAP_MS && state.gameState === "playing") {
          tryDashOrCharge();
        }
        keys.shift = false;
      }
    });

    stage.addEventListener("mousemove", (e) => {
      const rect = stage.getBoundingClientRect();
      mouse.screenX = (e.clientX - rect.left) * (CONFIG.width / rect.width);
      mouse.screenY = (e.clientY - rect.top) * (CONFIG.height / rect.height);

      if (state.gameState === "playing" && camState.pointerLocked) {
        // Giro con el ratón como antes, pero con sensibilidad baja y filtrada (sin tirones)
        const mx = Math.max(-38, Math.min(38, e.movementX));
        const my = Math.max(-28, Math.min(28, e.movementY));
        if (!state.lockedTarget) {
          camState.targetYaw += mx * MOUSE_YAW_SENS * camState.sensitivity;
        }
        camState.targetPitch = Math.max(0.12, Math.min(0.56, camState.targetPitch + my * MOUSE_PITCH_SENS * camState.sensitivity));
      } else if (state.gameState === "playing") {
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        groundPlane.constant = -(aragorn.z || 0);
        raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
        if (raycaster.ray.intersectPlane(groundPlane, rayHitPoint)) {
          mouse.x = to2DX(rayHitPoint.x);
          mouse.y = to2DY(rayHitPoint.z);
        }
      }
    });

    stage.addEventListener("contextmenu", (e) => e.preventDefault());

    stage.addEventListener("mousedown", (e) => {
      const rect = stage.getBoundingClientRect();
      const mx = (e.clientX - rect.left) * (CONFIG.width / rect.width);
      const my = (e.clientY - rect.top) * (CONFIG.height / rect.height);

      if (state.gameState === "TITLE") {
        if (e.button === 0 && state.titleReady) {
          const tb = getTitleStartButtonRect();
          if (mx >= tb.x && mx <= tb.x + tb.w && my >= tb.y && my <= tb.y + tb.h) {
            state.gameState = "playing";
            rebloquearPunteroCamara();
          }
        }
        return;
      }
      if (state.gameState === "PAUSED") {
        if (e.button === 0) {
          for (const b of getPauseMenuRects()) {
            if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
              ejecutarAccionPausa(b.index);
              break;
            }
          }
        }
        return;
      }
      if (state.gameState === "levelup") {
        if (e.button === 0) {
          for (const c of getLevelUpCardRects()) {
            if (mx >= c.x && mx <= c.x + c.w && my >= c.y && my <= c.y + c.h) { chooseLevelUp(c.index); break; }
          }
        }
        return;
      }
      if (state.gameState === "shop") {
        if (e.button === 0) handleShopClick(mx, my);
        return;
      }
      if (state.gameState !== "playing") {
        if (e.button === 0 && mx >= restartButton.x && mx <= restartButton.x + restartButton.width && my >= restartButton.y && my <= restartButton.y + restartButton.height) {
          if (state.gameState === "gameover") reaparecerEnHogueraConservandoProgreso();
          else resetGame();
        }
        return;
      }

      // Captura el ratón al hacer clic en el juego para mover la cámara en 3ª persona con sensibilidad suave
      if (!camState.pointerLocked && stage.requestPointerLock) {
        try { stage.requestPointerLock(); } catch (_) {}
      }

      if (e.button === 1) {
        e.preventDefault();
        toggleLockOn();
        return;
      }
      if (e.button === 0) {
        if (aragorn.weapon === "sword") {
          if (keys.shift) keys.shiftUsed = true;
          trySwordAttack(keys.shift);
        } else if (aragorn.weapon === "bow") {
          if (aragorn.arrows > 0) {
            aragorn.isChargingBow = true;
            aragorn.bowCharge = 0;
          } else {
            addFloatingText(aragorn.x, aragorn.y, "¡Sin flechas!", "#ff857a", 13);
          }
        }
      } else if (e.button === 2) {
        if (aragorn.weapon === "sword") {
          if (!aragorn.isBlocking) aragorn.parryWindowTimer = 0.24; // Ventana de Parry Perfecto
          aragorn.isBlocking = true;
        } else if (aragorn.weapon === "bow") {
          // Clic derecho con Arco: zoom de puntería fina sobre el hombro
          aragorn.isAimingBow = true;
        }
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (e.button === 0 && aragorn.isChargingBow) { fireArrow(); aragorn.isChargingBow = false; aragorn.bowCharge = 0; }
      else if (e.button === 2) { aragorn.isBlocking = false; aragorn.isAimingBow = false; }
    });

    window.addEventListener("blur", () => {
      keys.up = keys.down = keys.left = keys.right = keys.shift = keys.camLeft = keys.camRight = false;
      aragorn.isBlocking = false; aragorn.isChargingBow = false; aragorn.isAimingBow = false; aragorn.bowCharge = 0;
    });

