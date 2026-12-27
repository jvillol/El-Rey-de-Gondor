import * as THREE from "three";
import { CONFIG, NIVELES, LEVELS, ARQUETIPOS, COMBATE_SOULS, obtenerArquetipo, obtenerRangoPerfecto, ZONAS_NIVEL, CARTEL_JEFE_DERROTADO } from "./datos.js";
import {
  disposeObjeto3D, iniciarMuerteEnemigo, liberarInstanciaAnimada,
  equiparArquetipoEnemigo, establecerActivacionEnemigo, establecerDestelloArma,
  reproducirClipEnemigo, finalizarClipEnemigo,
  aplicarFlechaGLBEnProyectil, limpiarFlechaGLBEnProyectil
} from "./modelosLoader.js";
import {
  state, aragorn, keys, arrows, enemyArrows, allyProjectiles,
  bossHazards, bossShockwaves, particles, effects, corpses,
  to2DX, to2DY, getTerrainHeight3D,
  getCurrentLevel, getCurrentRoom, getSwordDamage, getSwordReach,
  getBowMaxCharge, getMoveSpeed, getDamageReduction,
  triggerShake, showBanner, circleRectCollision, resolveObstacles
} from "./estado.js";
import {
  S, to3DX, to3DZ, WATER_Y, biomeHasFluidPlane, getTerrainHeight2D,
  stage, camera, camState, roomGroup, entityGroup, fxGroup, waterRipples
} from "./escena.js";
import {
  releaseParticleMesh, releaseRippleMesh, releaseProjectileMesh, releaseArrow3DMesh,
  releaseShockwaveEntry, releaseBossAoEEntry, spawnParticles, addFloatingText,
  spawnWaterOrAirRing, addPickupToRoom, breakCrate, playSoulsVictoryChord, openLevelUpMenu,
  spawnBossDeathAshAndLight, spawnBossExpandingShockwave, spawnBossAoE, createProjectileMesh
} from "./pools.js";
import { actualizarVisualPuertaSala3 } from "./biomas.js";
import { spawnSala2Enemies, setCompanion, advanceToNextLevel, enterRoom, revivirEnemigosMenoresNivel } from "./niveles.js";
import { isSprintHeld, getFreeAimAngle, getCameraMoveInput, computeBowAim3D } from "./controles.js";
import { resolverColisionesSolidasConProps, obtenerAlturaSuelo2D, desactivarColisionAtajo } from "./colisiones.js";
import { activarZoomRemate, rebloquearPunteroCamara } from "./camara.js";
import { activarEstelaAnduril, dispararChispasMetalicas3D, dispararCenizasMuerte3D } from "./render3d.js";
import { crearTexturaParticulaCircularSuave } from "./materialesPBR.js";
import {
  updateCompanion, updateOrcs, terminarAccionArquetipo, emitirDialogoCompanero,
  pickNextBossAttack, startBossTelegraphedAttack, updateEldenBossAI
} from "./iaEnemigos.js";

export {
  resolverColisionesSolidasConProps,
  updateCompanion, updateOrcs, terminarAccionArquetipo, emitirDialogoCompanero,
  pickNextBossAttack, startBossTelegraphedAttack, updateEldenBossAI
};

// Fase 9C · Medidor de Modo Perfecto (sube con golpes/parry/riposte, decae tras 4.5s, cae -35 al recibir daño)
export function ajustarModoPerfecto(delta) {
  const prev = state.perfectMeter || 0;
  const next = Math.max(0, Math.min(100, prev + delta));
  state.perfectMeter = next;
  if (delta > 0) {
    state.perfectDecayDelay = COMBATE_SOULS.perfectoPuntos.esperaDecaimiento;
    if (prev < 90 && next >= 90) {
      spawnParticles(aragorn.x, aragorn.y, 18, ["#ffd966", "#ffffff", "#fff3bf"]);
      addFloatingText(aragorn.x, aragorn.y, "✦ ¡MODO PERFECTO! ✦", "#ffd966", 18);
      emitirDialogoCompanero("perfecto");
    }
  }
}

// Fase 9C · Barriles explosivos / Pebeteros volcables: daño de fuego en área (radio 4.2m = 105u), aturdimiento y chispas
export function detonarExplosivo(room, idx) {
  if (!room || !room.explosives || !room.explosives[idx]) return;
  const exp = room.explosives[idx];
  if (exp.exploded) return;
  exp.exploded = true;
  if (exp.mesh && exp.mesh.parent) {
    exp.mesh.visible = false;
    exp.mesh.parent.remove(exp.mesh);
  }
  const rad2D = 105; // 4.2 metros
  const dmgFire = 58 + state.currentLevelIndex * 14;
  const ey = Math.max(WATER_Y, getTerrainHeight2D(exp.x, exp.y));
  spawnWaterOrAirRing(exp.x, exp.y, ey + 0.14, 0xff5a1a, 4.4);
  spawnParticles(exp.x, exp.y, 26, ["#ff4d1a", "#ff9e2c", "#ffd966", "#ffffff"]);
  dispararChispasMetalicas3D(exp.x, exp.y, 16);
  triggerShake(9);
  addFloatingText(exp.x, exp.y, "¡EXPLOSIÓN!", "#ff8c24", 17);

  for (let i = room.orcs.length - 1; i >= 0; i--) {
    const o = room.orcs[i];
    if (o.hp <= 0) continue;
    const dx = o.x - exp.x, dy = o.y - exp.y;
    const d = Math.hypot(dx, dy);
    if (d <= rad2D + (o.radius || 18)) {
      const l = d || 1;
      o.staggerTimer = Math.max(o.staggerTimer || 0, o.isBoss ? 1.0 : 1.7);
      if (damageOrc(o, dmgFire, dx / l, dy / l, 320, "fire", true, 45)) {
        room.orcs.splice(i, 1);
      }
    }
  }
  // Solo daña a Aragorn si está pegado al centro (< 1.4m = 35u); fuera del centro es seguro
  if (Math.hypot(aragorn.x - exp.x, aragorn.y - exp.y) < 35) {
    damageAragorn(14, null);
  }
}

// Fase 12 · Comprueba si hay algún enemigo agresivo a menos de 4.5m (112.5u) para bloquear el descanso en hoguera
export function hayEnemigoAgresivoCerca(room = getCurrentRoom(), maxDist2D = 112.5) {
  if (!room || !room.orcs) return false;
  for (let i = 0; i < room.orcs.length; i++) {
    const o = room.orcs[i];
    if (o.hp > 0 && o.aggroed && Math.hypot(o.x - aragorn.x, o.y - aragorn.y) < maxDist2D) return true;
  }
  return false;
}

// Fase 12 · Reaparición en hoguera conservando nivel, mejoras, XP, oro y compañero (solo revive enemigos menores)
export function reaparecerEnHogueraConservandoProgreso() {
  const room = getCurrentRoom();
  if (!room) return;
  const cp = (state.checkpoint && state.checkpoint.levelIndex === state.currentLevelIndex)
    ? state.checkpoint
    : (room.shrinePos || { x: to2DX(0), y: to2DY(58.5) });

  state.gameState = "playing";
  state.lockedTarget = null;
  state.bossUiLastBossRef = null;
  state.bossUiComboDmg = 0;
  state.bossUiComboTimer = 0;
  state.bannerTimer = 0;
  state.zoneBannerTimer = 0;
  state.bonfireBannerTimer = 0;
  state.victoryBannerTimer = 0;
  state.showControlsOverlay = false;

  aragorn.hp = aragorn.maxHp;
  aragorn.stamina = aragorn.maxStamina;
  aragorn.flasks = aragorn.maxFlasks;
  aragorn.arrows = Math.max(aragorn.arrows, CONFIG.startingArrows);
  aragorn.invulnTimer = 1.2;
  aragorn.isBlocking = false;
  aragorn.isChargingBow = false;
  aragorn.isAimingBow = false;
  aragorn.bowCharge = 0;
  aragorn.dashTimer = 0;
  aragorn.swordTimer = 0;
  aragorn.x = cp.x;
  aragorn.y = cp.y;
  const cpH = obtenerAlturaSuelo2D(cp.x, cp.y, 6.0, room);
  aragorn.z = cpH;
  aragorn.groundZ = cpH;
  aragorn.vz = 0; aragorn.vx = 0; aragorn.vy = 0;
  aragorn.grounded = true;
  aragorn.jumpsLeft = 1;
  aragorn.aimAngle = -Math.PI / 2;
  camState.yaw = 0;
  camState.targetYaw = 0;
  camState.zSmooth = cpH;
  camState.curPos.set(to3DX(aragorn.x), cpH + 4.4, to3DZ(aragorn.y) + 9.2);
  camState.curLook.set(to3DX(aragorn.x), cpH + 2.0, to3DZ(aragorn.y) - 6.0);

  if (room.fogGateCrossed && !room.bossDefeated) {
    room.fogGateCrossed = false;
    room.fogGateLocked = false;
    room.currentStage = 2;
    actualizarVisualPuertaSala3(room);
    for (const o of room.orcs) {
      if (o.isBoss && o.hp > 0) {
        o.hp = o.maxHp;
        o.phaseTwoActive = false;
        o.phaseTwoTriggered = false;
        o.aggroed = false;
        o.bossState = "chase";
      }
    }
  }
  revivirEnemigosMenoresNivel(room);
  if (state.companion) {
    state.companion.hp = state.companion.maxHp;
    state.companion.x = aragorn.x - 35;
    state.companion.y = aragorn.y + 20;
  }
  state.roomTransitionAlpha = 0.6;
  showBanner("RENACIDO EN LA HOGUERA", "Conservas tu nivel, mejoras y oro · Vida y frascos al 100%", 2.6);
  rebloquearPunteroCamara();
}

// Fase 9D + 12 · Hoguera con riesgo/recompensa (bloqueada si hay enemigos agresivos a < 4.5m)
export function descansarEnHoguera(room = getCurrentRoom()) {
  if (!room || room.fogGateCrossed) return false;
  const nearMid = Boolean(room.midGracePos && Math.hypot(aragorn.x - room.midGracePos.x, aragorn.y - room.midGracePos.y) < 105);
  const nearStart = Boolean(room.shrinePos && Math.hypot(aragorn.x - room.shrinePos.x, aragorn.y - room.shrinePos.y) < 98);
  if (!nearMid && !nearStart) return false;
  if (hayEnemigoAgresivoCerca(room, 112.5)) {
    addFloatingText(aragorn.x, aragorn.y, "¡Enemigos demasiado cerca!", "#ff857a", 15);
    showBanner("No puedes descansar", "Hay enemigos agresivos demasiado cerca de la hoguera", 1.8);
    return true;
  }

  const pos = nearMid ? room.midGracePos : room.shrinePos;
  const primeraVez = nearMid ? !room.midGraceActivated : !room.shrineUsed;
  if (nearMid) {
    room.midGraceActivated = true;
    if (room.midGraceRingMesh && room.midGraceRingMesh.material) {
      room.midGraceRingMesh.material.color.setHex(0x80ffdb);
      room.midGraceRingMesh.material.opacity = 0.88;
    }
  } else {
    room.shrineUsed = true;
  }

  // Recompensa: recarga al 100% vida, estamina, frascos de Athelas/Miruvor y compañero
  aragorn.hp = aragorn.maxHp;
  aragorn.stamina = aragorn.maxStamina;
  aragorn.flasks = aragorn.maxFlasks;
  aragorn.arrows = Math.max(aragorn.arrows, CONFIG.startingArrows);
  if (state.companion) state.companion.hp = state.companion.maxHp;
  state.checkpoint = { levelIndex: state.currentLevelIndex, x: pos.x, y: pos.y };

  // Riesgo Dark Souls: revive enemigos menores de salas no-jefe respetando jefes caídos y atajos abiertos
  const revividos = revivirEnemigosMenoresNivel(room);

  const gy = obtenerAlturaSuelo2D(pos.x, pos.y, aragorn.z, room);
  spawnWaterOrAirRing(pos.x, pos.y, gy + 0.14, 0xffc857, 4.2);
  spawnParticles(pos.x, pos.y, 28, ["#ffd966", "#ff9e2c", "#fff3bf", "#ffffff"]);
  state.bonfireBannerText = primeraVez ? "HOGUERA ENCENDIDA" : "DESCANSANDO EN LA HOGUERA";
  state.bonfireBannerSub = revividos > 0
    ? "Vida, estamina y frascos restaurados · Los enemigos menores han regresado"
    : "Punto de reaparición guardado · Vida, estamina y frascos al 100%";
  state.bonfireBannerMax = 3.0;
  state.bonfireBannerTimer = 3.0;
  state.bonfireFlashTimer = 0.75;
  addFloatingText(aragorn.x, aragorn.y, primeraVez ? "✦ HOGUERA ENCENDIDA ✦" : "✦ Vida y Frascos al 100% ✦", "#ffd966", 16);
  return true;
}

// Fase 9D · Interacción con atajos desbloqueables (room.shortcuts) al pulsar E
export function intentarInteractuarAtajo(room = getCurrentRoom()) {
  if (!room || !room.shortcuts || room.shortcuts.length === 0) return false;
  const hz = to3DZ(aragorn.y);
  for (const sc of room.shortcuts) {
    if (sc.opened) continue;
    if (Math.hypot(aragorn.x - sc.x, aragorn.y - sc.y) > 102) continue;
    const enLadoDesbloqueable = sc.unlockSide === "south" ? (hz > sc.wz) : (hz < sc.wz);
    if (!enLadoDesbloqueable) {
      addFloatingText(aragorn.x, aragorn.y, "No se abre desde este lado", "#ffd166", 15);
      showBanner("No se abre desde este lado", "Busca la palanca rodeando los pasadizos", 2.2);
      return true;
    }
    sc.opened = true;
    sc.openProgress = 0.01;
    desactivarColisionAtajo(room, sc.colliderTag);
    if (sc.leverMesh) sc.leverMesh.rotation.x = -0.65;
    const gy = obtenerAlturaSuelo2D(sc.x, sc.y, aragorn.z, room);
    spawnWaterOrAirRing(sc.x, sc.y, gy + 0.15, 0x63e6be, 3.4);
    spawnParticles(sc.x, sc.y, 20, ["#63e6be", "#ffd966", "#ffffff"]);
    triggerShake(5);
    addFloatingText(sc.x, sc.y, "¡ATAJO DESBLOQUEADO!", "#63e6be", 16);
    showBanner("ATAJO DESBLOQUEADO", `${sc.label || "Reja"} abierta de forma permanente`, 2.6);
    return true;
  }
  return false;
}

// Captura tecla E (hogueras/atajos), H (guía de controles) y R en gameover (rebloqueo limpio de cámara)
if (typeof window !== "undefined" && !window.__reyGondorFase9DListener) {
  window.__reyGondorFase9DListener = true;
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "KeyH" && state.gameState === "playing") {
      state.showControlsOverlay = !state.showControlsOverlay;
      return;
    }
    if (e.code === "KeyR" && state.gameState === "gameover") {
      state.bannerTimer = 0;
      state.zoneBannerTimer = 0;
      state.bonfireBannerTimer = 0;
      state.victoryBannerTimer = 0;
      rebloquearPunteroCamara();
      return;
    }
    if (e.code !== "KeyE" || state.gameState !== "playing") return;
    const room = getCurrentRoom();
    if (!room) return;
    if (intentarInteractuarAtajo(room) || descansarEnHoguera(room)) {
      e.stopImmediatePropagation();
    }
  }, true);
  window.addEventListener("click", () => {
    if (state.gameState === "gameover") {
      setTimeout(() => {
        if (state.gameState === "playing") rebloquearPunteroCamara();
      }, 0);
    }
  });
}

    export function grantXp(amount) {
      aragorn.xp += amount;
      let leveled = false;
      while (aragorn.xp >= aragorn.xpToNext) {
        aragorn.xp -= aragorn.xpToNext;
        aragorn.level += 1;
        aragorn.xpToNext = Math.round(aragorn.xpToNext * 1.35);
        aragorn.maxHp += 10;
        aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + 20);
        state.pendingLevelUps += 1;
        leveled = true;
      }
      if (leveled) {
        spawnParticles(aragorn.x, aragorn.y, 16, ["#ffe066", "#ffffff", "#80e5ff"]);
        addFloatingText(aragorn.x, aragorn.y, `¡NIVEL ${aragorn.level}! (Mejora al despejar)`, "#ffd166", 15);
      }
    }

    export function damageOrc(orc, amount, kdx, kdy, kForce, source = "sword", isCrit = false, poiseDmg = 18) {
      // Alerta al enemigo golpeado y a los compañeros de su mismo campamento
      orc.aggroed = true;
      const curRoom = getCurrentRoom();
      if (curRoom) {
        for (const mate of curRoom.orcs) {
          if (mate.campId === orc.campId) mate.aggroed = true;
        }
      }
      let finalAmt = amount;
      let riposte = false;

      // FASE 2A · Escudero: la guardia alzada bloquea los golpes frontales (espada y flechas). Hay que rodearlo
      // (el cono de guardia gira despacio) o romperle la postura (ataques pesados) para dañarle.
      if (orc.arquetipo === "escudero" && orc.guardiaActiva && orc.staggerTimer <= 0 && (source === "sword" || source === "arrow")) {
        const cfgG = ARQUETIPOS.escudero.guardia;
        let dGuardia = Math.atan2(-kdy, -kdx) - (orc.guardAngle || 0);
        while (dGuardia > Math.PI) dGuardia -= Math.PI * 2;
        while (dGuardia < -Math.PI) dGuardia += Math.PI * 2;
        if (Math.abs(dGuardia) <= cfgG.cono) {
          orc.poise = Math.max(0, (orc.poise || 40) - poiseDmg * cfgG.factorPostura);
          if (orc.poise <= 0) {
            // Guardia rota: queda aturdido y vulnerable a la réplica crítica del sistema de postura
            orc.staggerTimer = 1.6;
            terminarAccionArquetipo(orc);
            spawnParticles(orc.x, orc.y, 18, ["#ffd966", "#ffffff", "#ffaa33"]);
            addFloatingText(orc.x, orc.y, "¡GUARDIA ROTA!", "#ffd966", 16);
          } else {
            orc.contraDelay = cfgG.retrasoContra;
            orc.knockbackVx = kdx * kForce * 0.12;
            orc.knockbackVy = kdy * kForce * 0.12;
            dispararChispasMetalicas3D(orc.x, orc.y, 12);
            spawnParticles(orc.x, orc.y, 9, ["#70cbff", "#ffe066", "#ffffff"]);
            addFloatingText(orc.x, orc.y, "¡Bloqueado!", "#9ed8ff", 14);
          }
          return false;
        }
      }
      // FASE 9B · Remate / Riposte: ataque a corta distancia (< 2.4m) sobre enemigo aturdido -> daño x2.5, zoom cámara + hitstop 0.075s
      const distAragornOrc = Math.hypot(orc.x - aragorn.x, orc.y - aragorn.y);
      if (orc.staggerTimer > 0 && source === "sword" && distAragornOrc <= (COMBATE_SOULS.riposteRange || 60) + (orc.radius || 18)) {
        finalAmt = Math.round(amount * (COMBATE_SOULS.riposteMult || 2.5));
        if (!orc.isBoss && orc.role !== "troll" && orc.role !== "brute") {
          finalAmt = Math.max(finalAmt, orc.hp); // Muerte garantizada en enemigos menores
        }
        orc.staggerTimer = 0;
        orc.poise = orc.maxPoise;
        riposte = true;
        isCrit = true;
        state.hitstopTimer = Math.max(state.hitstopTimer || 0, COMBATE_SOULS.hitstopRiposte || 0.075);
        activarZoomRemate(COMBATE_SOULS.riposteZoomDur || 0.35);
        activarEstelaAnduril(true);
        dispararChispasMetalicas3D(orc.x, orc.y, 16);
        triggerShake(10);
        showBanner("¡RIPOSTE!", `¡REMATE LETAL (-${finalAmt})!`, 1.15);
      } else if (orc.staggerTimer <= 0) {
        if (source === "sword" && isCrit) {
          // Ataque pesado conectado: micro-pausa de impacto (0.045s) + sacudida
          state.hitstopTimer = Math.max(state.hitstopTimer || 0, COMBATE_SOULS.hitstopHeavy || 0.045);
          triggerShake(5);
        }
        orc.poise = Math.max(0, (orc.poise || 40) - poiseDmg);
        if (orc.poise <= 0) {
          orc.staggerTimer = orc.isBoss ? 1.85 : 1.5;
          orc.state = "walk";
          if (orc.arquetipo) terminarAccionArquetipo(orc);
          if (orc.isBoss) {
            orc.bossJumpZ = 0;
            orc.bossComboLeft = 0;
            orc.bossState = "recover";
            orc.bossTimer = 0.75;
          }
          spawnParticles(orc.x, orc.y, 16, ["#ffd966", "#ffffff", "#ffaa33"]);
          addFloatingText(orc.x, orc.y, "¡POSTURA ROTA!", "#ffd966", 16);
        }
      }

      // Fase 14A · Balance de compañeros: no reciben multiplicador de Modo Perfecto y aplican 0.35x contra Jefes
      if (source === "ally") {
        if (orc.isBoss) finalAmt = Math.max(1, Math.round(finalAmt * 0.35));
      } else {
        const rangoPerf = obtenerRangoPerfecto(state.perfectMeter || 0);
        finalAmt = Math.max(1, Math.round(finalAmt * rangoPerf.dmgMult));
        if (source === "sword" || source === "arrow") {
          const pts = COMBATE_SOULS.perfectoPuntos;
          ajustarModoPerfecto(riposte ? pts.riposte : (isCrit ? pts.pesado : pts.golpe));
        }
      }

      finalAmt = Math.max(1, Math.abs(Math.round(finalAmt || 1)));
      orc.hp = Math.max(0, orc.hp - finalAmt);
      if (orc.isBoss) orc._lastBossHp = orc.hp;
      orc.hitFlashTimer = 0.14;
      // Reacción de impacto (Golpe.fbx) para enemigos normales con esqueleto animado; más larga si se rompe la postura
      if (!orc.isBoss && orc.hp > 0 && orc.mesh && orc.mesh.userData && orc.mesh.userData.glbInst) {
        orc.hitReactTimer = orc.staggerTimer > 0 ? 0.85 : 0.42;
        orc.hitReactFresh = true;
      }
      if (orc.isBoss) {
        state.bossUiComboDmg = (state.bossUiComboTimer > 0 ? state.bossUiComboDmg : 0) + finalAmt;
        state.bossUiComboTimer = 2.2;
      }
      const kb = orc.isBoss ? 0.32 : 0.95;
      orc.knockbackVx = kdx * kForce * kb;
      orc.knockbackVy = kdy * kForce * kb;

      spawnParticles(orc.x, orc.y, riposte ? 18 : 10, riposte ? ["#ffd966", "#ffffff", "#ff6b35"] : (source === "sword" ? ["#ffffff", "#d8ecff", "#ffe28a"] : ["#ffd166", "#ff857a"]));
      addFloatingText(orc.x, orc.y, riposte ? `¡CRÍTICO -${finalAmt}!` : `-${finalAmt}`, isCrit ? "#ffd166" : "#ff857a", isCrit ? 17 : 14);

      if (orc.hp <= 0) {
        const room = getCurrentRoom();
        if (state.lockedTarget === orc) state.lockedTarget = null;
        if (orc.mesh) {
          // Fase 10B · Muerte en cenizas/humo: enemigos animados caen y se disuelven en cenizas; jefes/estáticos se hunden suavemente en ~0.6s soltando cenizas
          dispararCenizasMuerte3D(orc.x, orc.y, orc.isBoss ? 24 : 10, orc.isBoss ? 1.55 : 0.75);
          const giMuerte = orc.mesh.userData && orc.mesh.userData.glbInst;
          const muerte = (!orc.isBoss && giMuerte && giMuerte.mixer) ? iniciarMuerteEnemigo(giMuerte) : null;
          if (muerte) {
            orc.mesh.rotation.x = 0;
            corpses.push({ mesh: orc.mesh, gi: giMuerte, action: muerte.action, duracion: muerte.duracion, pausado: false, descanso: 3.5, x: orc.x, y: orc.y });
          } else {
            corpses.push({ mesh: orc.mesh, gi: giMuerte, dissolveOnly: true, pausado: true, descanso: 0.65, maxDescanso: 0.65, x: orc.x, y: orc.y, isBoss: orc.isBoss });
          }
        }
        const rangoXp = obtenerRangoPerfecto(state.perfectMeter || 0);
        const xpGain = Math.round((orc.isBoss ? 95 : 25) * rangoXp.xpMult);
        state.orcsDefeated += 1;
        grantXp(xpGain);
        if (orc.isBoss || orc.role === "troll" || orc.role === "brute" || orc.role === "black_guard") {
          emitirDialogoCompanero("elite");
        }

        if (orc.isBoss) {
          spawnBossDeathAshAndLight(orc.x, orc.y);
          playSoulsVictoryChord();
          state.victoryBannerText = CARTEL_JEFE_DERROTADO[orc.role] || `${(orc.name || "JEFE").toUpperCase()} DERROTADO`;
          state.victoryBannerMax = 3.5;
          state.victoryBannerTimer = 3.5;
          triggerShake(11);
        } else {
          spawnParticles(orc.x, orc.y, 14, ["#6e7f59", "#3d423a", "#a34839"]);
        }
        if (orc.isBoss || Math.random() < 0.62) {
          addPickupToRoom(room, "coin", orc.x + 14, orc.y + 4, orc.isBoss ? 16 : (orc.role === "brute" || orc.role === "warg" ? 4 : 2 + Math.floor(Math.random() * 2)));
        }
        if (orc.isBoss || aragorn.arrows <= 2 || Math.random() < CONFIG.arrowDropChance) {
          addPickupToRoom(room, "arrows", orc.x - 14, orc.y, orc.isBoss ? 4 : CONFIG.arrowPickupAmount);
        } else if (aragorn.hp < aragorn.maxHp * 0.6 && Math.random() < 0.3) {
          addPickupToRoom(room, "heal", orc.x - 14, orc.y, 20);
        }
        return true;
      }
      return false;
    }

    export function damageCompanion(amount, attackerOrc = null) {
      if (!state.companion || state.companion.invulnTimer > 0) return;
      if (state.companion.dodgeTimer > 0) { addFloatingText(state.companion.x, state.companion.y, "¡Esquiva!", "#8ce99a", 12); return; }

      let finalDmg = amount;
      if (state.companion.id === "faramir" && state.companion.isBlocking) {
        finalDmg = Math.max(2, Math.round(amount * 0.28));
        spawnParticles(state.companion.x, state.companion.y, 8, ["#70cbff", "#ffe066"]);
        addFloatingText(state.companion.x, state.companion.y, `Bloqueo (-${finalDmg})`, "#9ed8ff", 12);
      } else {
        spawnParticles(state.companion.x, state.companion.y, 8, ["#ff857a", "#ffffff"]);
        addFloatingText(state.companion.x, state.companion.y, `-${finalDmg}`, "#ff9e7a", 13);
      }

      state.companion.hp = Math.max(0, state.companion.hp - finalDmg);
      state.companion.invulnTimer = 0.5;
      if (attackerOrc) {
        const dx = state.companion.x - attackerOrc.x, dy = state.companion.y - attackerOrc.y;
        const d = Math.hypot(dx, dy) || 1;
        state.companion.x += (dx / d) * 18; state.companion.y += (dy / d) * 18;
      }
      if (state.companion.hp <= 0) {
        const name = state.companion.name;
        spawnParticles(state.companion.x, state.companion.y, 16, ["#e05a5a", "#ffffff"]);
        showBanner(`¡${name} ha caído!`, "Tendrás que continuar este nivel sin acompañante", 2.8);
        setCompanion(null);
      }
    }


    export function updateBossShockwaves(dt) {
      for (let i = bossShockwaves.length - 1; i >= 0; i--) {
        const w = bossShockwaves[i];
        w.curRadius += w.speed * dt;
        const r3 = Math.max(0.2, w.curRadius * S);
        w.group.scale.set(r3, 1, r3);

        const lifeRatio = Math.min(1, w.curRadius / Math.max(1, w.maxRadius));
        const fade = Math.max(0, 1 - Math.pow(lifeRatio, 1.8));
        w.outerMat.opacity = 0.95 * fade;
        w.innerMat.opacity = 0.62 * fade;
        w.crestMat.opacity = 0.55 * fade;

        // Colisión del anillo expansivo con Aragorn (se esquiva saltando por encima o rodando con i-frames)
        if (!w.hitPlayer) {
          const dx = aragorn.x - w.x;
          const dy = aragorn.y - w.y;
          const dist = Math.hypot(dx, dy);
          if (Math.abs(dist - w.curRadius) <= 22) {
            w.hitPlayer = true;
            if (w.harmlessPush) {
              // Onda dramática de Fase 2: empuja a Aragorn hacia atrás sin quitarle vida
              const d = dist || 1;
              aragorn.x += (dx / d) * 44;
              aragorn.y += (dy / d) * 44;
              resolveObstacles(aragorn, getCurrentRoom());
              addFloatingText(aragorn.x, aragorn.y, "¡Onda de Fase 2!", "#ffb347", 14);
            } else {
              const airHeight = aragorn.z - (aragorn.groundZ || Math.max(WATER_Y - 0.16, getTerrainHeight2D(aragorn.x, aragorn.y)));
              if (airHeight > 0.56) {
                addFloatingText(aragorn.x, aragorn.y, "¡Onda saltada!", "#ffe066", 14);
              } else {
                damageAragorn(w.damage, null);
              }
            }
          }
        }

        if (!w.hitCompanion && state.companion && !w.harmlessPush) {
          const cd = Math.hypot(state.companion.x - w.x, state.companion.y - w.y);
          if (Math.abs(cd - w.curRadius) <= 20) {
            w.hitCompanion = true;
            damageCompanion(Math.round(w.damage * 0.75), null);
          }
        }

        if (w.curRadius >= w.maxRadius) {
          releaseShockwaveEntry(w);
          bossShockwaves.splice(i, 1);
        }
      }
    }


    export function updateBossHazards(dt) {
      for (let i = bossHazards.length - 1; i >= 0; i--) {
        const hz = bossHazards[i];
        hz.timer -= dt;
        const progress = Math.max(0.05, Math.min(1, 1 - hz.timer / hz.maxTimer));
        const fillScale = (hz.r3 || 1) * progress;
        hz.fill.scale.set(fillScale, fillScale, 1);

        if (hz.timer <= 0) {
          // Detonación del ataque de área
          const burstColors = hz.colorHex === 0x40c097 ? ["#40c097", "#b8fff0", "#ffffff"] : ["#ff4d2e", "#ffd166", "#ffffff"];
          spawnParticles(hz.x, hz.y, 12, burstColors);

          if (Math.hypot(aragorn.x - hz.x, aragorn.y - hz.y) <= hz.radius + aragorn.radius * 0.6) {
            const localGround = Math.max(WATER_Y - 0.16, getTerrainHeight2D(aragorn.x, aragorn.y));
            if (aragorn.z - localGround > 0.72) {
              addFloatingText(aragorn.x, aragorn.y, "¡Salto esquivado!", "#ffe066", 14);
            } else {
              damageAragorn(hz.damage, null);
            }
          }
          if (state.companion && Math.hypot(state.companion.x - hz.x, state.companion.y - hz.y) <= hz.radius + state.companion.radius * 0.6) {
            damageCompanion(hz.damage, null);
          }

          releaseBossAoEEntry(hz.poolEntry || hz);
          bossHazards.splice(i, 1);
        }
      }
      updateBossShockwaves(dt);
    }

    export function damageAragorn(amount, attackerOrc = null, opts = null) {
      if (state.gameState !== "playing" || aragorn.invulnTimer > 0) return;

      const isUnblockable = Boolean(opts && opts.unblockable);
      const extraStaminaDrain = (opts && opts.staminaDrain) || 0;

      // FASE 9A · Esquiva rodando con ventana clara de i-frames (~0.35s) para atravesar golpes y áreas (incluidos imbloqueables rojos)
      if (aragorn.dashTimer > 0 || (aragorn.dodgeIFrameTimer && aragorn.dodgeIFrameTimer > 0)) {
        addFloatingText(aragorn.x, aragorn.y, "¡Esquiva perfecta!", "#80ffdb", 14);
        spawnParticles(aragorn.x, aragorn.y, 8, ["#80ffdb", "#ffffff"]);
        aragorn.invulnTimer = COMBATE_SOULS.dodgeIFrames;
        return;
      }
      if (aragorn.isBlocking && aragorn.weapon === "sword") {
        if (isUnblockable) {
          // Fase 15B · Los ataques rojos imbloqueables rompen la guardia (exigen rodar con i-frames)
          aragorn.isBlocking = false;
          aragorn.stamina = Math.max(0, aragorn.stamina - 24);
          addFloatingText(aragorn.x, aragorn.y, "¡IMBLOQUEABLE!", "#ff4d3d", 15);
        } else {
          // PARRY PERFECTO si bloqueas justo antes del golpe (~0.22s): destello dorado, 0 daño, hitstop 0.075s, chispas metálicas, aturde 1.6s
          if (aragorn.parryWindowTimer > 0) {
            state.hitstopTimer = Math.max(state.hitstopTimer || 0, COMBATE_SOULS.hitstopParry || 0.075);
            ajustarModoPerfecto(COMBATE_SOULS.perfectoPuntos.parry);
            dispararChispasMetalicas3D(aragorn.x, aragorn.y, 16);
            spawnParticles(aragorn.x, aragorn.y, 22, ["#ffd966", "#ffffff", "#70cbff"]);
            addFloatingText(aragorn.x, aragorn.y, "¡PARRY PERFECTO!", "#ffd966", 17);
            triggerShake(8);
            aragorn.stamina = Math.min(aragorn.maxStamina, aragorn.stamina + 25);
            aragorn.invulnTimer = 0.35;
            if (attackerOrc) {
              attackerOrc.staggerTimer = COMBATE_SOULS.parryStagger;
              attackerOrc.state = "walk";
              if (attackerOrc.arquetipo) terminarAccionArquetipo(attackerOrc);
              if (attackerOrc.isBoss) {
                attackerOrc.bossJumpZ = 0;
                attackerOrc.bossComboLeft = 0;
                attackerOrc.comboQueue = [];
                attackerOrc.bossState = "recover";
                attackerOrc.bossTimer = 1.25;
              }
              const dx = attackerOrc.x - aragorn.x, dy = attackerOrc.y - aragorn.y;
              const d = Math.hypot(dx, dy) || 1;
              attackerOrc.knockbackVx = (dx / d) * 260;
              attackerOrc.knockbackVy = (dy / d) * 260;
            }
            return;
          }
          // Bloqueo normal consumiendo resistencia (+ drenaje extra si es golpe de escudo)
          const blockCost = 16 + extraStaminaDrain;
          if (aragorn.stamina >= 14) {
            aragorn.stamina = Math.max(0, aragorn.stamina - blockCost);
            aragorn.staminaDelay = 0.65;
            dispararChispasMetalicas3D(aragorn.x, aragorn.y, 10);
            spawnParticles(aragorn.x, aragorn.y, 12, ["#70cbff", "#ffe066", "#ffffff"]);
            addFloatingText(aragorn.x, aragorn.y, extraStaminaDrain > 0 ? "¡Escudo pesado!" : "Bloqueado", "#9ed8ff", 12);
            if (attackerOrc) {
              const dx = attackerOrc.x - aragorn.x, dy = attackerOrc.y - aragorn.y;
              const d = Math.hypot(dx, dy) || 1;
              attackerOrc.knockbackVx = (dx / d) * 210;
              attackerOrc.knockbackVy = (dy / d) * 210;
            }
            return;
          } else {
            // Guardia rota por falta de resistencia
            aragorn.isBlocking = false;
            addFloatingText(aragorn.x, aragorn.y, "¡Guardia rota!", "#ff857a", 14);
          }
        }
      }
      const finalDmg = Math.max(1, Math.round(amount * (1 - getDamageReduction())));
      aragorn.hp = Math.max(0, aragorn.hp - finalDmg);
      ajustarModoPerfecto(COMBATE_SOULS.perfectoPuntos.danoRecibido);
      aragorn.invulnTimer = CONFIG.invulnDuration;
      spawnParticles(aragorn.x, aragorn.y, 10, ["#ff6b6b", "#ffd166"]);
      addFloatingText(aragorn.x, aragorn.y, `-${finalDmg}`, "#ff6b6b", 14);
      if (aragorn.hp <= 0) {
        state.gameState = "gameover";
        state.showControlsOverlay = false;
        state.bannerTimer = 0;
        state.zoneBannerTimer = 0;
        state.bonfireBannerTimer = 0;
        state.victoryBannerTimer = 0;
        aragorn.isBlocking = false;
        aragorn.isChargingBow = false;
        aragorn.bowCharge = 0;
        if (document.pointerLockElement === stage) document.exitPointerLock();
      }
    }


    export function updateAragorn(dt) {
      const room = getCurrentRoom();

      // Validar objetivo fijado (se libera automáticamente si muere o supera 24m = 600u)
      if (
        state.lockedTarget &&
        (!room.orcs.includes(state.lockedTarget) ||
          state.lockedTarget.hp <= 0 ||
          Math.hypot(state.lockedTarget.x - aragorn.x, state.lockedTarget.y - aragorn.y) > 600)
      ) {
        state.lockedTarget = null;
      }

      // Giro manual pausado y cómodo de cámara solo cuando tú pulsas ← → o Z / X
      if (keys.camLeft) camState.targetYaw -= 1.05 * dt;
      if (keys.camRight) camState.targetYaw += 1.05 * dt;

      if (aragorn.invulnTimer > 0) aragorn.invulnTimer = Math.max(0, aragorn.invulnTimer - dt);
      if (aragorn.dodgeIFrameTimer > 0) aragorn.dodgeIFrameTimer = Math.max(0, aragorn.dodgeIFrameTimer - dt);
      if (aragorn.dashTimer > 0 && (!aragorn.dodgeIFrameTimer || aragorn.dodgeIFrameTimer <= 0)) {
        aragorn.dodgeIFrameTimer = COMBATE_SOULS.dodgeIFrames;
      }
      if (aragorn.parryWindowTimer > 0) aragorn.parryWindowTimer = Math.max(0, aragorn.parryWindowTimer - dt);
      if (aragorn.swordTimer > 0) aragorn.swordTimer = Math.max(0, aragorn.swordTimer - dt);
      if (aragorn.swordCooldownTimer > 0) aragorn.swordCooldownTimer = Math.max(0, aragorn.swordCooldownTimer - dt);
      if (aragorn.comboResetTimer > 0) aragorn.comboResetTimer = Math.max(0, aragorn.comboResetTimer - dt);
      // Fase 24 · Ventana de encadenamiento de ~1.1s para el combo de 3 pasos (Golpe 1 -> Aragor_Combo -> Aragorn_Patada)
      // Si expira la ventana, o Aragorn esquiva o bloquea, el siguiente ataque vuelve limpio al Golpe 1.
      if (aragorn.swordSwingId !== aragorn._lastComboSwingId && aragorn.swordTimer > 0) {
        aragorn._lastComboSwingId = aragorn.swordSwingId;
        if (!aragorn.isHeavyAttack) {
          aragorn.comboResetTimer = 1.1;
          aragorn.fbxSwordAnimTimer = aragorn.comboStep === 3 ? 0.56 : (aragorn.comboStep === 2 ? 0.52 : 0.46);
        }
      }
      if ((aragorn.comboResetTimer <= 0 && aragorn.swordTimer <= 0) || aragorn.dashTimer > 0 || aragorn.isBlocking) {
        aragorn.comboStep = 0;
        if (aragorn.dashTimer > 0 || aragorn.isBlocking) aragorn.comboResetTimer = 0;
      }
      if (aragorn.dashCooldownTimer > 0) aragorn.dashCooldownTimer = Math.max(0, aragorn.dashCooldownTimer - dt);
      if (aragorn.isChargingBow) aragorn.bowCharge = Math.min(getBowMaxCharge(), aragorn.bowCharge + dt);
      if (state.victoryBannerTimer > 0) state.victoryBannerTimer = Math.max(0, state.victoryBannerTimer - dt);
      if (state.zoneBannerTimer > 0) state.zoneBannerTimer = Math.max(0, state.zoneBannerTimer - dt);
      if (state.bonfireBannerTimer > 0) state.bonfireBannerTimer = Math.max(0, state.bonfireBannerTimer - dt);
      if (state.bonfireFlashTimer > 0) state.bonfireFlashTimer = Math.max(0, state.bonfireFlashTimer - dt);

      // Fase 9D · Cartel cinematográfico al entrar por primera vez a una zona con nombre + animación de rejas de atajo abiertas
      if (room && state.gameState === "playing" && !state.nivelCargandoGPU) {
        const zonas = ZONAS_NIVEL[state.activeBiomeType];
        if (zonas) {
          const wzNow = to3DZ(aragorn.y);
          for (let zi = 0; zi < zonas.length; zi++) {
            const z = zonas[zi];
            if (wzNow > z.minZ && wzNow <= z.maxZ) {
              if (!room.visitedZones) room.visitedZones = {};
              if (!room.visitedZones[z.id]) {
                room.visitedZones[z.id] = true;
                state.zoneBannerText = z.nombre;
                state.zoneBannerMax = 2.8;
                state.zoneBannerTimer = 2.8;
              }
              break;
            }
          }
        }
        if (room.shortcuts) {
          for (const sc of room.shortcuts) {
            if (sc.opened && sc.gateMesh && sc.openProgress < 1) {
              sc.openProgress = Math.min(1, sc.openProgress + dt * 1.15);
              const ease = 1 - Math.pow(1 - sc.openProgress, 2);
              sc.gateMesh.position.y = (sc.baseGateY || 0) + ease * (sc.height - 0.8);
            }
          }
        }
      }
      if (room && room.portalDelay > 0) room.portalDelay = Math.max(0, room.portalDelay - dt);
      if (state.finalVictoryTimer > 0) {
        state.finalVictoryTimer = Math.max(0, state.finalVictoryTimer - dt);
        if (state.finalVictoryTimer === 0 && state.gameState === "playing") {
          state.gameState = "victory";
          aragorn.isBlocking = false;
          aragorn.isChargingBow = false;
          aragorn.isAimingBow = false;
          aragorn.bowCharge = 0;
          if (document.pointerLockElement === stage) document.exitPointerLock();
          return;
        }
      }
      if (state.bossUiComboTimer > 0) {
        state.bossUiComboTimer = Math.max(0, state.bossUiComboTimer - dt);
        if (state.bossUiComboTimer === 0) state.bossUiComboDmg = 0;
      }

      // Regeneración de resistencia estilo Elden Ring
      if (aragorn.staminaDelay > 0) {
        aragorn.staminaDelay = Math.max(0, aragorn.staminaDelay - dt);
      } else if (aragorn.dashTimer <= 0 && aragorn.swordTimer <= 0) {
        const regen = aragorn.isBlocking ? 12 : 34;
        aragorn.stamina = Math.min(aragorn.maxStamina, aragorn.stamina + regen * dt);
      }

      if (aragorn.swordTimer > 0) {
        if (aragorn.isHeavyAttack && aragorn._lastTrailSwingId !== aragorn.swordSwingId) {
          aragorn._lastTrailSwingId = aragorn.swordSwingId;
          activarEstelaAnduril(false);
        }
        for (let i = room.crates.length - 1; i >= 0; i--) {
          const c = room.crates[i];
          if (Math.hypot(c.x + c.w / 2 - aragorn.x, c.y + c.h / 2 - aragorn.y) < getSwordReach() + 20) breakCrate(room, i);
        }
        if (room.explosives) {
          for (let i = 0; i < room.explosives.length; i++) {
            const ex = room.explosives[i];
            if (!ex.exploded && Math.hypot(ex.x - aragorn.x, ex.y - aragorn.y) < getSwordReach() + 28) {
              detonarExplosivo(room, i);
            }
          }
        }
      }

      // Decaimiento lento del Modo Perfecto tras 4.5s sin combatir
      if ((state.perfectDecayDelay || 0) > 0) {
        state.perfectDecayDelay = Math.max(0, state.perfectDecayDelay - dt);
      } else if ((state.perfectMeter || 0) > 0) {
        state.perfectMeter = Math.max(0, state.perfectMeter - COMBATE_SOULS.perfectoPuntos.tasaDecaimiento * dt);
      }

      const inp = getCameraMoveInput();
      if (aragorn.dashTimer > 0) {
        aragorn.dashTimer = Math.max(0, aragorn.dashTimer - dt);
        const sp = CONFIG.dashSpeed * 0.88;
        aragorn.vx = aragorn.dashDirX * sp;
        aragorn.vy = aragorn.dashDirY * sp;
      } else {
        const base = getMoveSpeed();
        const isSprinting = isSprintHeld() && inp.moving && !aragorn.isBlocking && !aragorn.isChargingBow && aragorn.stamina > 2;
        if (isSprinting) {
          keys.shiftUsed = true;
          aragorn.stamina = Math.max(0, aragorn.stamina - 14 * dt);
          aragorn.staminaDelay = 0.35;
        }
        const sp = aragorn.isBlocking ? base * CONFIG.blockSpeedMultiplier : (aragorn.isChargingBow ? base * 0.6 : (isSprinting ? base * 1.34 : base));
        // Aceleración e inercia fluidas a pie
        const targetVx = inp.dx * sp;
        const targetVy = inp.dy * sp;
        const accel = Math.min(1, dt * 14.0);
        aragorn.vx += (targetVx - aragorn.vx) * accel;
        aragorn.vy += (targetVy - aragorn.vy) * accel;
      }

      // Orientación suave e inclinación natural al girar (con convergencia exacta 3D cuando usa el Arco)
      let turnDiff = 0;
      if (aragorn.weapon === "bow" && (aragorn.isChargingBow || aragorn.isAimingBow || !inp.moving)) {
        const ratio = aragorn.isChargingBow ? Math.min(aragorn.bowCharge / getBowMaxCharge(), 1) : 0.75;
        state.currentBowAimInfo = computeBowAim3D(ratio);
        let diff = state.currentBowAimInfo.aimAngle2D - aragorn.aimAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        aragorn.aimAngle = (aragorn.isChargingBow || aragorn.isAimingBow)
          ? state.currentBowAimInfo.aimAngle2D
          : aragorn.aimAngle + diff * Math.min(1, dt * 16);
      } else if (state.lockedTarget) {
        aragorn.aimAngle = Math.atan2(state.lockedTarget.y - aragorn.y, state.lockedTarget.x - aragorn.x);
      } else if (aragorn.isBlocking) {
        aragorn.aimAngle = getFreeAimAngle();
      } else if (inp.moving && aragorn.swordTimer <= 0 && aragorn.dashTimer <= 0) {
        const targetAng = Math.atan2(inp.dy, inp.dx);
        let diff = targetAng - aragorn.aimAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        turnDiff = diff;
        aragorn.aimAngle += diff * Math.min(1, dt * 14);
      }
      if (aragorn.weapon === "bow" && inp.moving && !aragorn.isChargingBow && !aragorn.isAimingBow) {
        state.currentBowAimInfo = computeBowAim3D(0.75);
      } else if (aragorn.weapon !== "bow") {
        state.currentBowAimInfo = null;
      }
      const targetLean = Math.max(-0.22, Math.min(0.22, -turnDiff * 0.16));
      aragorn.turnLean = (aragorn.turnLean || 0) + (targetLean - (aragorn.turnLean || 0)) * Math.min(1, dt * 10);
      aragorn.facing = Math.cos(aragorn.aimAngle) >= 0 ? 1 : -1;

      // Fase 5: movimiento deslizante en sub-pasos (separa ejes X y Y para que el roll/esquiva jamás atraviese muros ni se atasque en esquinas)
      const minX = CONFIG.wallThickness + aragorn.radius, maxX = CONFIG.worldWidth - CONFIG.wallThickness - aragorn.radius;
      const minY = CONFIG.wallThickness + aragorn.radius, maxY = CONFIG.worldHeight - CONFIG.wallThickness - aragorn.radius;
      const stepTotalX = aragorn.vx * dt;
      const stepTotalY = aragorn.vy * dt;
      const stepDist = Math.hypot(stepTotalX, stepTotalY);
      const subSteps = Math.max(1, Math.min(6, Math.ceil(stepDist / Math.max(6, aragorn.radius * 0.45))));
      const subDx = stepTotalX / subSteps;
      const subDy = stepTotalY / subSteps;
      for (let s = 0; s < subSteps; s++) {
        aragorn.x = Math.max(minX, Math.min(maxX, aragorn.x + subDx));
        resolverColisionesSolidasConProps(aragorn, room);
        aragorn.y = Math.max(minY, Math.min(maxY, aragorn.y + subDy));
        resolverColisionesSolidasConProps(aragorn, room);
      }

      const curSpeed = Math.hypot(aragorn.vx, aragorn.vy);
      if (curSpeed > 12 && aragorn.grounded) {
        aragorn.walkCycle += dt * (isSprintHeld() ? 14 : 11);
      }

      // Barrera trasera automática por sala: al entrar en Sala 2 (o Sala 3) con enemigos vivos,
      // se cierra la entrada detrás de Aragorn hasta despejar la sala actual.
      if (room.room1Cleared && !room.room2Cleared) {
        if (!room.room2RearLocked && to3DZ(aragorn.y) < 30.0) {
          room.room2RearLocked = true;
          if (state.roomGate1Mesh) state.roomGate1Mesh.visible = true;
        }
        if (room.room2RearLocked) {
          aragorn.y = Math.min(aragorn.y, to2DY(30.4));
        }
      }
      if (room.fogGateCrossed && !room.bossDefeated) {
        aragorn.y = Math.min(aragorn.y, to2DY(-27.6));
      }

      resolverColisionesSolidasConProps(aragorn, room);

      // Física vertical 3D sobre terreno continuo + motor de alturas navegables (walkableSurfaces: rampas y plataformas)
      const rawTerrY = getTerrainHeight2D(aragorn.x, aragorn.y);
      let supportZ = obtenerAlturaSuelo2D(aragorn.x, aragorn.y, aragorn.z, room);
      const walkableSurfaces = (room.platforms || []).concat(room.crates, room.obstacles);
      for (const surf of walkableSurfaces) {
        const sh = surf.h3D !== undefined ? surf.h3D : 2.1;
        const topY = (surf.baseY || 0) + sh;
        const pad = aragorn.radius * 0.45;
        if (
          aragorn.x >= surf.x - pad && aragorn.x <= surf.x + surf.w + pad &&
          aragorn.y >= surf.y - pad && aragorn.y <= surf.y + surf.h + pad &&
          aragorn.z >= topY - 0.48
        ) {
          supportZ = Math.max(supportZ, topY);
        }
      }
      aragorn.groundZ = supportZ;

      if (aragorn.grounded && aragorn.vz <= 0) {
        if (aragorn.z <= supportZ + 0.85) {
          aragorn.z = supportZ;
          aragorn.vz = 0;
          aragorn.jumpsLeft = 1;
        } else {
          aragorn.grounded = false;
        }
      }
      if (!aragorn.grounded || aragorn.vz > 0) {
        aragorn.vz -= 24.5 * dt;
        aragorn.z += aragorn.vz * dt;
        if (aragorn.z <= supportZ) {
          aragorn.z = supportZ;
          if (aragorn.isJumpAttack) {
            spawnParticles(aragorn.x, aragorn.y, 14, ["#ffd966", "#ffffff", "#e6cfa0"]);
          }
          aragorn.vz = 0;
          aragorn.grounded = true;
          aragorn.jumpsLeft = 1;
          aragorn.isJumpAttack = false;
        }
      }

      // Salpicaduras y ondas incandescentes en el foso de lava de Mordor
      aragorn.splashTimer = (aragorn.splashTimer || 0) - dt;
      if (biomeHasFluidPlane() && aragorn.grounded && rawTerrY < WATER_Y + 0.03 && Math.abs(aragorn.z - supportZ) < 0.25 && curSpeed > 45 && aragorn.splashTimer <= 0) {
        aragorn.splashTimer = 0.14;
        const isLava = state.activeBiomeType === "mordor";
        const isSpectral = state.activeBiomeType === "morgul";
        spawnWaterOrAirRing(aragorn.x, aragorn.y, WATER_Y + 0.03, isLava ? 0xff7b29 : (isSpectral ? 0x5ef2d6 : 0xe6f4ff), 1.8);
        spawnParticles(
          aragorn.x - Math.cos(aragorn.aimAngle) * 16,
          aragorn.y - Math.sin(aragorn.aimAngle) * 16,
          3,
          isLava ? ["#ff9e2c", "#ff4d00"] : (isSpectral ? ["#80ffdb", "#40c097"] : ["#ffffff", "#dbeeff", "#bcd8eb"])
        );
      }

      // El descanso en el Punto de Gracia ahora se activa manualmente pulsando [E / Botón A / Y] junto a la luz dorada

      if (room.portalActive) {
        if (room.portalDelay > 0) room.portalDelay = Math.max(0, room.portalDelay - dt);
        else if (Math.hypot(aragorn.x - room.portalPos.x, aragorn.y - room.portalPos.y) < 58) advanceToNextLevel();
      }
    }

    export function updateProjectiles(dt) {
      const room = getCurrentRoom();
      const hitWalls = (x, y, projH = 0) => {
        if (x < CONFIG.wallThickness || x > CONFIG.worldWidth - CONFIG.wallThickness || y < CONFIG.wallThickness || y > CONFIG.worldHeight - CONFIG.wallThickness) return true;
        for (const o of room.obstacles.concat(room.biomeColliders || [])) {
          if ((o.baseY || 0) + (o.h3D || 1.65) > 1.15 + projH && circleRectCollision(x, y, 3, o)) return true;
        }
        for (const p of (room.platforms || [])) {
          if ((p.baseY || 0) + p.h3D > 1.25 + projH && circleRectCollision(x, y, 3, p)) return true;
        }
        return false;
      };

      // Flechas 3D reales de Aragorn (trayectoria balística 3D con Flecha.glb, brillo dorado-blanco e impacto en terreno)
      for (let i = arrows.length - 1; i >= 0; i--) {
        const a = arrows[i];
        if (!a._flechaGLB) a._flechaGLB = aplicarFlechaGLBEnProyectil(a.mesh, false);
        a.age = (a.age || 0) + dt;
        a.vy3 -= (a.grav3D || 3.2) * dt;
        a.x3 += a.vx3 * dt;
        a.y3 += a.vy3 * dt;
        a.z3 += a.vz3 * dt;
        a.x = to2DX(a.x3);
        a.y = to2DY(a.z3);

        a.mesh.position.set(a.x3, a.y3, a.z3);
        a.mesh.lookAt(a.x3 + a.vx3, a.y3 + a.vy3, a.z3 + a.vz3);

        let remove = false;
        for (let j = room.orcs.length - 1; j >= 0; j--) {
          const orc = room.orcs[j];
          const hitRad2D = orc.radius + (orc.isBoss ? 24 : 16);
          if (Math.hypot(a.x - orc.x, a.y - orc.y) < hitRad2D) {
            // Fase 23C · Usa la altura real 3D sobre walkableSurface (orc.z, ej. y=4.5 en Minas Tirith/Mordor) para la hitbox vertical
            const oy = (orc.z !== undefined ? orc.z : obtenerAlturaSuelo2D(orc.x, orc.y, 0, room)) + (orc.bossJumpZ || 0);
            const alturaVisual = orc.role === "balrog" ? 5.2 : orc.role === "sauron" ? 5.0 : (orc.role === "troll" || orc.role === "brute" || orc.role === "cave_troll") ? 4.7 : (orc.role === "witch_king" || orc.role === "orthanc_specter" || orc.role === "lurtz") ? 3.5 : orc.role === "wraith" ? 3.1 : 2.7;
            if (a.y3 >= oy - 0.25 && a.y3 <= oy + alturaVisual + 0.45) {
              const l = Math.hypot(a.vx, a.vy) || 1;
              if (damageOrc(orc, a.damage, a.vx / l, a.vy / l, 185, "arrow", a.isCrit, a.isCrit ? 28 : 16)) room.orcs.splice(j, 1);
              remove = true;
              break;
            }
          }
        }
        if (!remove && room.explosives) {
          for (let e = 0; e < room.explosives.length; e++) {
            const ex = room.explosives[e];
            if (!ex.exploded && Math.hypot(a.x - ex.x, a.y - ex.y) < 34) {
              detonarExplosivo(room, e);
              remove = true;
              break;
            }
          }
        }
        if (!remove) {
          for (let c = room.crates.length - 1; c >= 0; c--) {
            const cr = room.crates[c];
            if (circleRectCollision(a.x, a.y, 7, cr) && a.y3 <= (cr.baseY || 0) + 1.55) {
              breakCrate(room, c);
              remove = true;
              break;
            }
          }
        }
        // Colisión 3D real contra muros/plataformas y contra la superficie de las colinas
        if (!remove) {
          const terrH = Math.max(WATER_Y - 0.05, getTerrainHeight3D(a.x3, a.z3));
          if (a.y3 <= terrH + 0.04 || a.age > 3.4) {
            spawnParticles(a.x, a.y, 5, a.y3 <= WATER_Y + 0.05 ? ["#dbeeff", "#ffffff"] : ["#c8b898", "#8f7e63"]);
            remove = true;
          } else if (
            a.x < CONFIG.wallThickness || a.x > CONFIG.worldWidth - CONFIG.wallThickness ||
            a.y < CONFIG.wallThickness || a.y > CONFIG.worldHeight - CONFIG.wallThickness
          ) {
            remove = true;
          } else {
            for (const o of room.obstacles.concat(room.biomeColliders || [])) {
              if (a.y3 < (o.baseY || 0) + (o.h3D || 1.65) && circleRectCollision(a.x, a.y, 4, o)) {
                spawnParticles(a.x, a.y, 5, ["#d8e2ec", "#9aa5b1"]);
                remove = true; break;
              }
            }
            if (!remove) {
              for (const p of (room.platforms || [])) {
                if (a.y3 < (p.baseY || 0) + p.h3D && circleRectCollision(a.x, a.y, 4, p)) {
                  spawnParticles(a.x, a.y, 5, ["#d8e2ec", "#9aa5b1"]);
                  remove = true; break;
                }
              }
            }
          }
        }
        if (remove) { limpiarFlechaGLBEnProyectil(a.mesh); releaseArrow3DMesh(a.mesh); arrows.splice(i, 1); }
      }

      // Proyectiles aliados
      for (let i = allyProjectiles.length - 1; i >= 0; i--) {
        const p = allyProjectiles[i];
        p.x += p.vx * dt; p.y += p.vy * dt;
        const py = Math.max(WATER_Y, getTerrainHeight2D(p.x, p.y));
        p.mesh.position.set(to3DX(p.x), py + 1.4, to3DZ(p.y));
        p.mesh.rotation.y = Math.atan2(p.vx, p.vy);
        let remove = false;
        for (let j = room.orcs.length - 1; j >= 0; j--) {
          const orc = room.orcs[j];
          if (Math.hypot(p.x - orc.x, p.y - orc.y) < orc.radius + 12) {
            const l = Math.hypot(p.vx, p.vy) || 1;
            if (damageOrc(orc, p.damage, p.vx / l, p.vy / l, 120, "ally", false, 6)) room.orcs.splice(j, 1);
            remove = true; break;
          }
        }
        if (!remove && hitWalls(p.x, p.y, py)) remove = true;
        if (remove) { releaseProjectileMesh(p.mesh); allyProjectiles.splice(i, 1); }
      }

      // Proyectiles enemigos (Flecha.glb con estela rojiza orientada en dirección de vuelo)
      for (let i = enemyArrows.length - 1; i >= 0; i--) {
        const ea = enemyArrows[i];
        const esFlechaOrco = ea.style !== "wraith";
        if (esFlechaOrco && !ea._flechaGLB) ea._flechaGLB = aplicarFlechaGLBEnProyectil(ea.mesh, true);
        ea.x += ea.vx * dt; ea.y += ea.vy * dt;
        const ey = Math.max(WATER_Y, getTerrainHeight2D(ea.x, ea.y));
        const ex3 = to3DX(ea.x), ez3 = to3DZ(ea.y);
        ea.mesh.position.set(ex3, ey + 1.4, ez3);
        ea.mesh.lookAt(ex3 + ea.vx * 0.04, ey + 1.4, ez3 + ea.vy * 0.04);
        let remove = false;
        if (Math.hypot(ea.x - aragorn.x, ea.y - aragorn.y) < aragorn.radius + 9) { damageAragorn(ea.damage, null); remove = true; }
        else if (state.companion && Math.hypot(ea.x - state.companion.x, ea.y - state.companion.y) < state.companion.radius + 9) { damageCompanion(ea.damage, null); remove = true; }
        else if (hitWalls(ea.x, ea.y, ey)) remove = true;
        if (remove) { limpiarFlechaGLBEnProyectil(ea.mesh); releaseProjectileMesh(ea.mesh); enemyArrows.splice(i, 1); }
      }
    }

    export function spawnEnemyShot(x, y, vx, vy, damage, style) {
      const col = style === "fire" ? 0xff7b29 : style === "wraith" ? 0x5ef2d6 : style === "bolt" ? 0xffaa2b : 0xff5c4d;
      enemyArrows.push({ x, y, vx, vy, damage, style, mesh: createProjectileMesh(col, style === "fire" ? 0.9 : 1.2) });
    }

    // Cadáveres: reproduce la caída una vez, congela el AnimationMixer y se desvanece suavemente en ~0.6s soltando cenizas oscuras (pool reciclado)
    export function updateCorpses(dt) {
      for (let i = corpses.length - 1; i >= 0; i--) {
        const c = corpses[i];
        if (c.dissolveOnly) {
          c.descanso -= dt;
          const ratio = Math.max(0.05, c.descanso / (c.maxDescanso || 0.65));
          c.mesh.position.y -= dt * (c.isBoss ? 2.4 : 1.7);
          c.mesh.scale.multiplyScalar(Math.max(0.85, 1 - dt * 0.45));
          if (!c._ashMid && ratio < 0.55) {
            c._ashMid = true;
            dispararCenizasMuerte3D(c.x, c.y, c.isBoss ? 16 : 8, c.isBoss ? 1.4 : 0.7);
          }
          if (c.descanso <= 0) {
            entityGroup.remove(c.mesh);
            if (c.gi) liberarInstanciaAnimada(c.gi);
            disposeObjeto3D(c.mesh);
            corpses.splice(i, 1);
          }
          continue;
        }
        if (!c.pausado) {
          c.gi.mixer.update(dt);
          if (c.action.time >= c.duracion - 0.03) {
            c.pausado = true;
            c.action.paused = true;
          }
          continue;
        }
        c.descanso -= dt;
        if (c.descanso < 0.65) {
          c.mesh.position.y -= dt * 1.45;
          if (!c._ashEnd) {
            c._ashEnd = true;
            if (c.x !== undefined) dispararCenizasMuerte3D(c.x, c.y, 7, 0.65);
          }
        }
        if (c.descanso <= 0) {
          entityGroup.remove(c.mesh);
          liberarInstanciaAnimada(c.gi);
          disposeObjeto3D(c.mesh);
          corpses.splice(i, 1);
        }
      }
    }

    export function updatePickupsAndFx(dt) {
      updateCorpses(dt);
      const room = getCurrentRoom();
      for (let i = room.pickups.length - 1; i >= 0; i--) {
        const it = room.pickups[i];
        it.bobTime += dt * 4.5;
        if (it.mesh) {
          const iy = Math.max(WATER_Y, getTerrainHeight2D(it.x, it.y));
          it.mesh.position.y = iy + 0.5 + Math.sin(it.bobTime) * 0.2;
          it.mesh.rotation.y += dt * 3;
        }
        if (Math.hypot(aragorn.x - it.x, aragorn.y - it.y) < aragorn.radius + 26) {
          if (it.type === "coin") { aragorn.coins += it.amount; addFloatingText(it.x, it.y, `+${it.amount} oro`, "#ffd700", 14); }
          else if (it.type === "arrows") { aragorn.arrows += it.amount; addFloatingText(it.x, it.y, `+${it.amount} flechas`, "#ffe89e", 14); }
          else { aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + it.amount); addFloatingText(it.x, it.y, `+${it.amount} Vida`, "#8ce99a", 14); }
          if (it.mesh) entityGroup.remove(it.mesh);
          room.pickups.splice(i, 1);
        }
      }

      for (let i = waterRipples.length - 1; i >= 0; i--) {
        const wr = waterRipples[i];
        wr.timer -= dt;
        const p = 1 - Math.max(0, wr.timer / wr.maxTimer);
        const sc = 0.6 + p * wr.maxScale;
        wr.mesh.scale.set(sc, sc, 1);
        wr.mesh.material.opacity = (1 - p) * 0.68;
        if (wr.timer <= 0) {
          releaseRippleMesh(wr.mesh);
          waterRipples.splice(i, 1);
        }
      }

      if (state.roomTransitionAlpha > 0) state.roomTransitionAlpha = Math.max(0, state.roomTransitionAlpha - dt * 2.6);
      if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
      if (state.shopMessageTimer > 0) state.shopMessageTimer = Math.max(0, state.shopMessageTimer - dt);
      if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 26);

      // Fase 12 · Convierte todas las partículas de impacto/sangre/chispas en sprites circulares suaves (adiós cubos planos)
      if (!updatePickupsAndFx._softGeo) {
        updatePickupsAndFx._softGeo = new THREE.PlaneGeometry(0.16, 0.16);
        updatePickupsAndFx._softTex = crearTexturaParticulaCircularSuave();
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        if (p.mesh && !p.mesh.userData._softCirc) {
          p.mesh.userData._softCirc = true;
          p.mesh.geometry = updatePickupsAndFx._softGeo;
          if (p.mesh.material) {
            p.mesh.material.map = updatePickupsAndFx._softTex;
            p.mesh.material.transparent = true;
            p.mesh.material.depthWrite = false;
            p.mesh.material.alphaTest = 0.02;
            p.mesh.material.side = THREE.DoubleSide;
            p.mesh.material.needsUpdate = true;
          }
        }
        p.timer -= dt;
        p.vy -= (p.grav !== undefined ? p.grav : 14) * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max((p.baseH || 0) + 0.08, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.quaternion.copy(camera.quaternion);
        if (p.fade && p.mesh.material && p.mesh.material.transparent) {
          p.mesh.material.opacity = Math.max(0, p.timer / Math.max(0.01, p.maxTimer || 1));
        }
        if (p.timer <= 0) { releaseParticleMesh(p.mesh); particles.splice(i, 1); }
      }

      for (let i = effects.length - 1; i >= 0; i--) {
        effects[i].timer -= dt;
        effects[i].offsetY += dt * 2.4;
        if (effects[i].timer <= 0) effects.splice(i, 1);
      }
    }

