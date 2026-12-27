import * as THREE from "three";
import { CONFIG, NIVELES, ARQUETIPOS, COMBATE_SOULS, DIALOGOS_COMPANEROS, FASE2_SUBTITULOS_JEFES, obtenerArquetipo, detectarZonaActual } from "./datos.js";
import {
  equiparArquetipoEnemigo, establecerActivacionEnemigo, establecerDestelloArma,
  reproducirClipEnemigo, finalizarClipEnemigo, clipsExtraCache
} from "./modelosLoader.js";
import {
  state, aragorn, enemyArrows, allyProjectiles, bossHazards, bossShockwaves,
  to2DX, to2DY, getTerrainHeight3D,
  getCurrentLevel, getCurrentRoom, getSwordDamage, getSwordReach,
  triggerShake, showBanner
} from "./estado.js";
import { to3DX, to3DZ, WATER_Y, getTerrainHeight2D, camState } from "./escena.js";
import {
  releaseShockwaveEntry, releaseBossAoEEntry, spawnParticles, addFloatingText,
  spawnWaterOrAirRing, openLevelUpMenu,
  spawnBossExpandingShockwave, spawnBossAoE, createProjectileMesh
} from "./pools.js";
import { actualizarVisualPuertaSala3, activarBarrerasMuroDelBajo } from "./biomas.js";
import { spawnSala2Enemies, spawnSala3Boss, contarEnemigosRestantesNivel, spawnUrukOleadaMuro } from "./niveles.js";
import { resolveObstacles, resolverColisionesSolidasConProps, acotarEnemigoASala, obtenerAlturaSuelo2D } from "./colisiones.js";
import { damageOrc, damageAragorn, damageCompanion, spawnEnemyShot } from "./combate.js";

// Fase 9C · Emite un subtítulo breve de lore del compañero activo (cooldown 10s para no spamear)
export function emitirDialogoCompanero(evento) {
  if (!state.companion) return;
  if ((state.companionDialogueCooldown || 0) > 0) return;
  const banco = DIALOGOS_COMPANEROS[state.companion.id];
  const frases = banco && banco[evento];
  if (!frases || frases.length === 0) return;
  const texto = frases[Math.floor(Math.random() * frases.length)];
  state.companionDialogue = {
    speaker: state.companion.name,
    text: texto,
    timer: 3.5,
    maxTimer: 3.5
  };
  state.companionDialogueCooldown = 10.0;
}

// =========================================================================
// FASE 23B · EVENTO CINEMATOGRÁFICO DE HORDA EN EL MURO DEL BAJO (ABISMO DE HELM)
// =========================================================================
function encolarOleadaMuroHelm(siege, numOleada) {
  siege.wave = numOleada;
  siege.spawnTimer = 0.25;
  const xEscalas = [-18.0, -7.5, 4.0, 11.5];
  const cola = [];
  if (numOleada === 1) {
    // Oleada 1: 4 Uruk-hai asaltantes
    for (let i = 0; i < 4; i++) {
      cola.push({ wx: xEscalas[i % xEscalas.length] + (i % 2 ? 0.8 : -0.8), wz: 73.2, role: "warrior", name: "Uruk-hai Asaltante", glbKey: i % 2 === 0 ? "uruk_hai" : "uruk", arq: null });
    }
  } else if (numOleada === 2) {
    // Oleada 2: 5 Uruk-hai + 1 Escudero Uruk-hai
    for (let i = 0; i < 5; i++) {
      cola.push({ wx: xEscalas[i % xEscalas.length] + ((i % 3) - 1) * 0.9, wz: 73.1, role: "warrior", name: "Uruk-hai de Asalto", glbKey: i % 2 === 0 ? "uruk_hai" : "uruk", arq: null });
    }
    cola.push({ wx: 4.0, wz: 72.8, role: "warrior", name: "Escudero del Asalto", glbKey: "uruk_hai", arq: "escudero" });
  } else {
    // Oleada 3: 5 Uruk-hai + 1 Berserker Uruk-hai
    for (let i = 0; i < 5; i++) {
      cola.push({ wx: xEscalas[i % xEscalas.length] + ((i % 3) - 1) * 0.9, wz: 73.1, role: "warrior", name: "Uruk-hai de Élite", glbKey: i % 2 === 0 ? "uruk_hai" : "uruk", arq: null });
    }
    cola.push({ wx: -5.5, wz: 72.8, role: "berserker", name: "Berserker del Asalto", glbKey: "uruk_hai", arq: null });
  }
  siege.spawnQueue = cola;
}

export function avanzarCinematicaMuroHelm(room = getCurrentRoom()) {
  const cine = state.helmCinematic;
  if (!cine || !cine.active) return false;
  if (cine.idx + 1 < cine.lines.length) {
    cine.idx += 1;
    cine.timer = 3.5;
    return true;
  }
  const phase = cine.phase;
  state.helmCinematic = null;
  if (!room || !room.helmSiege) return true;

  if (phase === "intro") {
    room.helmSiege.phase = "combat";
    // Asegura que Aragorn quede dentro del tramo defendido antes de levantar las barreras
    const awx = to3DX(aragorn.x);
    if (awx < -20.5) aragorn.x = to2DX(-20.5);
    else if (awx > 14.5) aragorn.x = to2DX(14.5);
    activarBarrerasMuroDelBajo(room, true);
    encolarOleadaMuroHelm(room.helmSiege, 1);
    showBanner("ASALTO AL MURO DEL BAJO", "Resiste las 3 oleadas de Uruk-hai sobre el parapeto", 2.4);
  } else if (phase === "outro") {
    room.helmSiege.phase = "done";
    room.helmSiege.completed = true;
    room.helmSiege.pendingCount = 0;
    aragorn.flasks = Math.min(aragorn.maxFlasks, aragorn.flasks + 1);
    aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + 30);
    spawnParticles(aragorn.x, aragorn.y, 18, ["#51cf66", "#ffe066", "#ffffff"]);
    addFloatingText(aragorn.x, aragorn.y, "+1 Athelas · +30 Vida", "#8ce99a", 15);
  }
  return true;
}

export function actualizarCinematicaMuroHelm(dt) {
  const cine = state.helmCinematic;
  if (!cine || !cine.active) return;
  // Encuadre suave mirando hacia las escalas y el parapeto exterior (+Z => yaw = Math.PI)
  let diffYaw = Math.PI - camState.targetYaw;
  while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
  while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
  camState.targetYaw += diffYaw * Math.min(1, dt * 3.2);
  camState.targetPitch += (0.26 - camState.targetPitch) * Math.min(1, dt * 3.0);

  cine.timer -= dt;
  if (cine.timer <= 0) {
    avanzarCinematicaMuroHelm();
  }
}

// =========================================================================
// IA DE COMPAÑEROS (Faramir, Legolas, Gimli, Gandalf)
// =========================================================================
export function updateCompanion(dt) {
  if ((state.companionDialogueCooldown || 0) > 0) {
    state.companionDialogueCooldown = Math.max(0, state.companionDialogueCooldown - dt);
  }
  if (state.companionDialogue && state.companionDialogue.timer > 0) {
    state.companionDialogue.timer = Math.max(0, state.companionDialogue.timer - dt);
    if (state.companionDialogue.timer <= 0) state.companionDialogue = null;
  }
  if (!state.companion) return;
  const room = getCurrentRoom();
  if (state.companion.invulnTimer > 0) state.companion.invulnTimer = Math.max(0, state.companion.invulnTimer - dt);
  if (state.companion.attackCooldown > 0) state.companion.attackCooldown = Math.max(0, state.companion.attackCooldown - dt);
  if (state.companion.swingTimer > 0) state.companion.swingTimer = Math.max(0, state.companion.swingTimer - dt);
  if (state.companion.dodgeCooldown > 0) state.companion.dodgeCooldown = Math.max(0, state.companion.dodgeCooldown - dt);
  state.companion.isBlocking = false;
  state.companion.strafeTimer -= dt;
  if (state.companion.strafeTimer <= 0) { state.companion.strafeTimer = 1.1 + Math.random(); state.companion.strafeDir *= -1; }

  if (state.companion.id === "gandalf") {
    state.companion.healTimer -= dt;
    if (state.companion.healTimer <= 0) {
      state.companion.healTimer = 7.5;
      if (aragorn.hp < aragorn.maxHp) {
        aragorn.hp = Math.min(aragorn.maxHp, aragorn.hp + 12);
        spawnParticles(aragorn.x, aragorn.y, 10, ["#ffffff", "#bfe6ff"]);
        addFloatingText(aragorn.x, aragorn.y, "+12 Luz de Gandalf", "#d8f0ff", 13);
      }
      if (state.companion.hp < state.companion.maxHp) state.companion.hp = Math.min(state.companion.maxHp, state.companion.hp + 10);
    }
  }

  const doDodge = (dx, dy) => {
    const l = Math.hypot(dx, dy) || 1;
    state.companion.dodgeDirX = dx / l; state.companion.dodgeDirY = dy / l;
    state.companion.dodgeTimer = 0.2; state.companion.dodgeCooldown = 1.05;
    spawnParticles(state.companion.x, state.companion.y, 6, ["#d8e3ed", "#8fa399"]);
  };

  if (state.companion.dodgeTimer > 0) {
    state.companion.dodgeTimer = Math.max(0, state.companion.dodgeTimer - dt);
    state.companion.vx = state.companion.dodgeDirX * 520; state.companion.vy = state.companion.dodgeDirY * 520;
    state.companion.x += state.companion.vx * dt; state.companion.y += state.companion.vy * dt;
    state.companion.walkCycle += dt * 16;
  } else {
    let dodged = false;
    if (state.companion.dodgeCooldown <= 0) {
      for (const ea of enemyArrows) {
        const tx = state.companion.x - ea.x, ty = state.companion.y - ea.y;
        const d = Math.hypot(tx, ty);
        if (d < 150) {
          const sp = Math.hypot(ea.vx, ea.vy) || 1;
          if ((tx * ea.vx + ty * ea.vy) / (d * sp) > 0.72) {
            const px = -ea.vy / sp, py = ea.vx / sp;
            const side = (px * (CONFIG.width / 2 - state.companion.x) + py * (CONFIG.height / 2 - state.companion.y)) >= 0 ? 1 : -1;
            doDodge(px * side, py * side);
            dodged = true; break;
          }
        }
      }
    }

    let nearest = null, nDist = Infinity, danger = null, dDist = Infinity;
    for (const orc of room.orcs) {
      const d = Math.hypot(orc.x - state.companion.x, orc.y - state.companion.y);
      const dHero = Math.hypot(orc.x - aragorn.x, orc.y - aragorn.y);
      if ((orc.aggroed || dHero < 640) && d < nDist) { nDist = d; nearest = orc; }
      if ((orc.state === "windup" || orc.state === "attack" || orc.role === "warg") && d < orc.radius + 78 && d < dDist) {
        dDist = d; danger = orc;
      }
    }

    if (!dodged && danger) {
      if (state.companion.dodgeCooldown <= 0) { doDodge(state.companion.x - danger.x, state.companion.y - danger.y); dodged = true; }
      else if (state.companion.id === "faramir") state.companion.isBlocking = true;
    }

    if (!dodged) {
      const isRanged = state.companion.id === "legolas" || state.companion.id === "gandalf";
      const lowHp = state.companion.hp < state.companion.maxHp * 0.4;
      let mx = 0, my = 0;
      const speed = isRanged ? 275 : (state.companion.id === "gimli" ? 280 : 265);

      if (nearest) {
        const dx = nearest.x - state.companion.x, dy = nearest.y - state.companion.y;
        const d = nDist || 1, nx = dx / d, ny = dy / d;
        state.companion.facing = dx >= 0 ? 1 : -1;

        if (isRanged) {
          const safe = lowHp ? 290 : 230;
          if (d < safe) { mx = -nx - ny * state.companion.strafeDir * 0.45; my = -ny + nx * state.companion.strafeDir * 0.45; }
          else if (d > 420) { mx = nx; my = ny; }
          else { mx = -ny * state.companion.strafeDir * 0.7; my = nx * state.companion.strafeDir * 0.7; }

          if (state.companion.attackCooldown <= 0 && d < 580) {
            const a = Math.atan2(dy, dx);
            const isGandalf = state.companion.id === "gandalf";
            // Fase 14A · Balance de compañeros: pausa 1.65–1.95s y daño reducido ~55% para apoyar sin derretir jefes
            state.companion.attackCooldown = isGandalf ? 1.95 : 1.65;
            allyProjectiles.push({
              x: state.companion.x + Math.cos(a) * 16, y: state.companion.y + Math.sin(a) * 16,
              vx: Math.cos(a) * (isGandalf ? 580 : 790), vy: Math.sin(a) * (isGandalf ? 580 : 790),
              damage: Math.round((isGandalf ? 15 : 10) + (aragorn.level - 1) * 1.5),
              style: isGandalf ? "gandalf" : "elf",
              mesh: createProjectileMesh(isGandalf ? 0xd8f0ff : 0x63e6be, 1.3)
            });
          }
        } else {
          const strike = nearest.radius + 42;
          if (state.companion.attackCooldown > 0.18 || (lowHp && d < strike + 45)) {
            mx = -nx * 0.65 - ny * state.companion.strafeDir * 0.8; my = -ny * 0.65 + nx * state.companion.strafeDir * 0.8;
            if (state.companion.id === "faramir" && d < strike + 35) state.companion.isBlocking = true;
          } else if (d > strike - 4) {
            mx = nx - ny * state.companion.strafeDir * 0.25; my = ny + nx * state.companion.strafeDir * 0.25;
          }
          if (d <= strike + 6 && state.companion.attackCooldown <= 0) {
            state.companion.swingTimer = 0.22;
            state.companion.attackCooldown = state.companion.id === "gimli" ? 1.85 : 1.70;
            const idx = room.orcs.indexOf(nearest);
            const meleeDmg = Math.round((state.companion.id === "gimli" ? 14 : 11) + (aragorn.level - 1) * 1.8);
            const dead = damageOrc(nearest, meleeDmg, nx, ny, 240, "ally", false, 8);
            if (dead && idx >= 0) room.orcs.splice(idx, 1);
          }
        }
      } else {
        const fx = aragorn.x - aragorn.facing * 56 - state.companion.x, fy = aragorn.y + 18 - state.companion.y;
        if (Math.hypot(fx, fy) > 18) { mx = fx; my = fy; }
      }

      const pad = CONFIG.wallThickness + 65;
      if (state.companion.x < pad) mx += 0.9; if (state.companion.x > CONFIG.worldWidth - pad) mx -= 0.9;
      if (state.companion.y < pad) my += 0.9; if (state.companion.y > CONFIG.worldHeight - pad) my -= 0.9;

      const prevCX = state.companion.x, prevCY = state.companion.y;
      const ml = Math.hypot(mx, my);
      if (ml > 0.08) {
        const sp = state.companion.isBlocking ? speed * 0.55 : speed;
        state.companion.vx = (mx / ml) * sp; state.companion.vy = (my / ml) * sp;
        state.companion.x += state.companion.vx * dt; state.companion.y += state.companion.vy * dt;
        state.companion.walkCycle += dt * 11.5;
      } else { state.companion.vx = 0; state.companion.vy = 0; }
      state.companion.moveSpeedReal = Math.hypot(state.companion.x - prevCX, state.companion.y - prevCY) / Math.max(0.001, dt);
    }
  }

  state.companion.x = Math.max(CONFIG.wallThickness + state.companion.radius, Math.min(CONFIG.worldWidth - CONFIG.wallThickness - state.companion.radius, state.companion.x));
  state.companion.y = Math.max(CONFIG.wallThickness + state.companion.radius, Math.min(CONFIG.worldHeight - CONFIG.wallThickness - state.companion.radius, state.companion.y));
  resolverColisionesSolidasConProps(state.companion, room);

  // Fase 15A · Física vertical y salto automático del compañero ante escalones/plataformas (0.35m–2.1m) + rescate anti-atasco (> 16m durante 2.5s)
  if (state.companion.z === undefined) state.companion.z = obtenerAlturaSuelo2D(state.companion.x, state.companion.y, 0, room);
  if (state.companion.vz === undefined) state.companion.vz = 0;
  const compGround = obtenerAlturaSuelo2D(state.companion.x, state.companion.y, state.companion.z, room);
  const compGrounded = state.companion.z <= compGround + 0.14 && state.companion.vz <= 0;
  if (compGrounded) {
    state.companion.z = compGround;
    state.companion.vz = 0;
    const cSpd = Math.hypot(state.companion.vx, state.companion.vy);
    if (cSpd > 10) {
      const aX = state.companion.x + (state.companion.vx / cSpd) * 42;
      const aY = state.companion.y + (state.companion.vy / cSpd) * 42;
      const aheadH = obtenerAlturaSuelo2D(aX, aY, state.companion.z + 2.1, room);
      const deltaY = aheadH - state.companion.z;
      if ((deltaY >= 0.35 && deltaY <= 2.15) || (aragorn.z > state.companion.z + 0.65 && Math.hypot(aragorn.x - state.companion.x, aragorn.y - state.companion.y) < 260)) {
        state.companion.vz = 9.6;
        state.companion.x += (state.companion.vx / cSpd) * 14;
        state.companion.y += (state.companion.vy / cSpd) * 14;
      }
    }
  } else {
    state.companion.vz -= 24.5 * dt;
    state.companion.z += state.companion.vz * dt;
    if (state.companion.z <= compGround) {
      state.companion.z = compGround;
      state.companion.vz = 0;
    }
  }

  const distToHero = Math.hypot(state.companion.x - aragorn.x, state.companion.y - aragorn.y);
  if (distToHero > 400 || (Math.abs(state.companion.z - aragorn.z) > 2.3 && distToHero > 180)) {
    state.companion._farTimer = (state.companion._farTimer || 0) + dt;
    if (state.companion._farTimer > 2.5) {
      state.companion._farTimer = 0;
      state.companion.x = aragorn.x - Math.cos(aragorn.aimAngle) * 52;
      state.companion.y = aragorn.y - Math.sin(aragorn.aimAngle) * 52;
      resolverColisionesSolidasConProps(state.companion, room);
      state.companion.z = obtenerAlturaSuelo2D(state.companion.x, state.companion.y, aragorn.z + 0.5, room);
      state.companion.vz = 0;
    }
  } else {
    state.companion._farTimer = 0;
  }
}

// =========================================================================
// FASE 15B · MOTOR DE COMBOS MULTI-GOLPE Y PATRONES ÚNICOS PARA LOS 5 JEFES
// - Dorado/blanco: golpes parryables y bloqueables
// - Rojo intenso + marca en el suelo: golpes pesados/áreas/magia imbloqueables (rodar con i-frames)
// =========================================================================
function construirComboJefe(orc, dist) {
  const p2 = Boolean(orc.phaseTwoActive);
  const r = orc.role;
  const rnd = Math.random();

  if (r === "balrog" || r === "cave_troll") {
    // Nivel 1 — Balrog: Combo ígneo (2 golpes, 3 con remate rojo en Fase 2), Látigo de fuego, Salto sísmico (Fase 2)
    if (p2 && rnd < 0.30) {
      return [{ type: "jump_shockwave", windup: 0.48, dur: 0.58, dmgMult: 1.2, unblockable: true, recovery: 1.15 }];
    }
    if (dist > 135 && rnd < 0.65) {
      return [{ type: "whip_sweep", windup: 0.54, dur: 0.32, dmgMult: 1.05, reach: 150, arc: 1.85, unblockable: false, recovery: 1.05 }];
    }
    const seq = [
      { type: "slash", windup: 0.54, dur: 0.28, dmgMult: 1.05, reach: 105, arc: 1.45, unblockable: false },
      { type: "slash", windup: 0.65, dur: 0.30, dmgMult: 1.22, reach: 112, arc: 1.50, unblockable: false, recovery: 1.15 }
    ];
    if (p2) {
      seq[1].recovery = 0;
      seq.push({ type: "slam_wave", windup: 0.70, dur: 0.32, dmgMult: 1.32, reach: 120, arc: 1.35, unblockable: true, recovery: 1.20 });
    }
    return seq;
  }

  if (r === "orthanc_specter") {
    // Nivel 2 — Espectro de Orthanc: Embestida sombría, Combo espectral (3 cortes rápidos), Paso sombrío + Nova oscura (Fase 2)
    if (p2 && rnd < 0.34) {
      return [{ type: "shadow_nova", windup: 0.70, dur: 0.34, dmgMult: 1.28, unblockable: true, recovery: 1.15 }];
    }
    if (dist > 155 || rnd < 0.36) {
      return [{ type: "rush_charge", windup: 0.44, dur: 0.46, dmgMult: 1.12, unblockable: false, recovery: 1.05 }];
    }
    return [
      { type: "slash", windup: 0.42, dur: 0.24, dmgMult: 0.88, reach: 94, arc: 1.32, unblockable: false },
      { type: "slash", windup: 0.30, dur: 0.24, dmgMult: 0.94, reach: 98, arc: 1.36, unblockable: false },
      { type: "slash", windup: 0.32, dur: 0.26, dmgMult: 1.10, reach: 104, arc: 1.45, unblockable: false, recovery: 1.12 }
    ];
  }

  if (r === "witch_king") {
    // Nivel 3 — Rey Brujo: Combo Morgul (mangual + estocada), Grito de terror (rojo), Pilares de fuego negro (Fase 2)
    if (p2 && rnd < 0.36) {
      return [{ type: "black_pillars", windup: 0.62, dur: 0.35, dmgMult: 1.20, unblockable: true, recovery: 1.15 }];
    }
    if (dist < 150 && rnd < 0.32) {
      return [{ type: "terror_scream", windup: 0.62, dur: 0.34, dmgMult: 0.95, unblockable: true, recovery: 1.10 }];
    }
    const seq = [
      { type: "slash", windup: 0.62, dur: 0.30, dmgMult: 1.18, reach: 118, arc: 1.65, unblockable: false },
      { type: "thrust", windup: 0.34, dur: 0.26, dmgMult: 1.12, reach: 122, arc: 0.85, unblockable: false, recovery: 1.10 }
    ];
    if (p2) {
      seq[1].recovery = 0;
      seq.push({ type: "terror_scream", windup: 0.58, dur: 0.30, dmgMult: 0.95, unblockable: true, recovery: 1.15 });
    }
    return seq;
  }

  if (r === "lurtz") {
    // Nivel 4 — Lurtz: Cambio de rango dinámico (> 7m = 175u arco: ráfaga 3 flechas o flecha cargada roja), Combo Uruk (escudo + 2 tajos), Salto demoledor (Fase 2)
    if (dist > 175) {
      if (rnd < 0.45) {
        return [{ type: "charged_arrow", windup: 0.72, dur: 0.28, dmgMult: 1.25, unblockable: true, recovery: 0.95 }];
      }
      return [{ type: "arrow_burst", windup: 0.46, dur: 0.38, dmgMult: 0.78, unblockable: false, recovery: 0.95 }];
    }
    if (p2 && rnd < 0.34) {
      return [{ type: "jump_shockwave", windup: 0.46, dur: 0.54, dmgMult: 1.22, unblockable: true, recovery: 1.10 }];
    }
    return [
      { type: "shield_bash", windup: 0.46, dur: 0.26, dmgMult: 0.85, reach: 88, arc: 1.25, unblockable: false, staminaDrain: 24 },
      { type: "slash", windup: 0.34, dur: 0.24, dmgMult: 1.02, reach: 96, arc: 1.38, unblockable: false },
      { type: "slash", windup: 0.32, dur: 0.26, dmgMult: 1.12, reach: 102, arc: 1.45, unblockable: false, recovery: 1.12 }
    ];
  }

  // Nivel 5 — Sauron: Combo de la Maza (2 barridos + 3º cargado rojo), Aplastamiento de magma (3 olas), Pulso del Anillo (Fase 2)
  if (p2 && rnd < 0.32) {
    return [{ type: "ring_pulse", windup: 0.95, dur: 0.38, dmgMult: 1.30, unblockable: true, recovery: 1.28 }];
  }
  if (dist > 140 && rnd < 0.58) {
    return [{ type: "magma_slam", windup: 0.68, dur: 0.36, dmgMult: 1.15, unblockable: true, recovery: 1.15 }];
  }
  return [
    { type: "slash", windup: 0.58, dur: 0.30, dmgMult: 1.15, reach: 128, arc: 1.65, unblockable: false },
    { type: "slash", windup: 0.48, dur: 0.30, dmgMult: 1.18, reach: 128, arc: 1.65, unblockable: false },
    { type: "slam_wave", windup: 0.72, dur: 0.34, dmgMult: 1.38, reach: 134, arc: 1.55, unblockable: true, recovery: 1.25 }
  ];
}

export function pickNextBossAttack(orc, dist) {
  const q = construirComboJefe(orc, dist);
  return q[0] ? q[0].type : "slash";
}

export function startBossTelegraphedAttack(orc, target, stepOrType) {
  const step = typeof stepOrType === "string"
    ? { type: stepOrType, windup: 0.62, dur: 0.32, dmgMult: 1.15, reach: 104, arc: 1.45, unblockable: stepOrType === "jump_shockwave" }
    : stepOrType;

  orc.bossStep = step;
  orc.bossState = "prepare";
  orc.bossAttackType = step.type;
  orc.bossUnblockable = Boolean(step.unblockable);
  orc.lastBossAttack = step.type;
  orc.hasDealtDamage = false;
  orc.bossHidden = false;
  orc.vx = 0;
  orc.vy = 0;
  orc.bossJumpZ = 0;
  orc.bossTimer = step.windup || 0.6;
  orc.bossMaxTimer = orc.bossTimer;

  const dx = target.x - orc.x;
  const dy = target.y - orc.y;
  const dist = Math.hypot(dx, dy) || 1;
  orc.facing = dx >= 0 ? 1 : -1;
  orc.bossAttackAngle = Math.atan2(dy, dx);
  const by = Math.max(WATER_Y + 0.06, orc.z || getTerrainHeight2D(orc.x, orc.y)) + 0.08;

  // Fase 24 · Variedad de ataque en Jefes humanoides (TODOS EXCEPTO EL BALROG): alterna ataque propio con Ataque_Jefe.fbx sincronizado con el parry
  const esJefeHumanoide = orc.isBoss && orc.role !== "balrog";
  const esAtaqueMeleeJefe = ["slash", "thrust", "shield_bash", "slam_wave", "heavy_slash"].includes(step.type);
  const giBoss = glbDe(orc);
  if (esJefeHumanoide && esAtaqueMeleeJefe && giBoss && clipsExtraCache.ataqueJefe) {
    orc._bossAtkToggle = !orc._bossAtkToggle;
    if (orc._bossAtkToggle) {
      const targetDur = Math.max(0.55, (step.windup || 0.6) + (step.dur || 0.32));
      const clipDur = clipsExtraCache.ataqueJefe.duration || 1.1;
      const ts = Math.max(0.75, Math.min(1.75, clipDur / targetDur));
      reproducirClipEnemigo(giBoss, "ataqueJefe", ts, false);
    } else {
      finalizarClipEnemigo(giBoss);
    }
  } else if (giBoss && giBoss.accionExtraActiva) {
    finalizarClipEnemigo(giBoss);
  }

  // Código visual estricto: rojo intenso en ataques imbloqueables, dorado/blanco en parryables
  const ringCol = orc.bossUnblockable ? 0xff1e1e : 0xffe066;
  spawnWaterOrAirRing(orc.x, orc.y, by, ringCol, orc.bossUnblockable ? 2.8 : 2.0);
  if (orc.bossUnblockable) {
    spawnParticles(orc.x, orc.y, 12, ["#ff2211", "#ff7b29", "#ffffff"]);
  }

  if (step.type === "shadow_nova") {
    // Paso sombrío: desaparece en humo oscuro y reaparece cerca del flanco/espalda de Aragorn antes de la Nova roja
    orc.bossHidden = true;
    orc._shadowStepTimer = 0.36;
    spawnParticles(orc.x, orc.y, 18, ["#26222c", "#5c4d7d", "#18151d"]);
  } else if (step.type === "jump_shockwave") {
    orc.jumpStartX = orc.x;
    orc.jumpStartY = orc.y;
    const leapDist = Math.min(dist, 240);
    let tx = orc.x + (dx / dist) * leapDist;
    let ty = orc.y + (dy / dist) * leapDist;
    if (state.activeBiomeType === "minas_tirith") {
      tx = Math.max(to2DX(-9.5), Math.min(to2DX(35.5), tx));
      ty = Math.max(to2DY(-65.5), Math.min(to2DY(-29.0), ty));
    } else {
      tx = Math.max(to2DX(-18.2), Math.min(to2DX(18.2), tx));
      ty = Math.max(to2DY(-70.2), Math.min(to2DY(-30.5), ty));
    }
    orc.jumpTargetX = tx;
    orc.jumpTargetY = ty;
    spawnWaterOrAirRing(tx, ty, Math.max(WATER_Y + 0.06, orc.z || getTerrainHeight2D(tx, ty)) + 0.08, 0xff2211, 2.8);
  } else if (step.type === "rush_charge") {
    orc.chargeDirX = dx / dist;
    orc.chargeDirY = dy / dist;
  }
}

export function updateEldenBossAI(orc, room, target, dx, dy, dist, dt) {
  if ((state.bossPhase2SubTimer || 0) > 0) {
    state.bossPhase2SubTimer = Math.max(0, state.bossPhase2SubTimer - dt);
  }

  // Fase 23A · Garantía estricta: el HP del jefe nunca puede aumentar durante el combate ni al entrar en Fase II
  if (orc._lastBossHp === undefined) orc._lastBossHp = orc.hp;
  else if (orc.hp > orc._lastBossHp) orc.hp = orc._lastBossHp;
  else orc._lastBossHp = orc.hp;

  // Transición a Fase 2 al bajar del 50% de vida (onda visual de empuje no dañina + subtítulo de lore bajo la barra del Jefe; nunca cura ni reescala HP)
  if (!orc.phaseTwoTriggered && orc.hp > 0 && orc.hp <= orc.maxHp * 0.5) {
    orc.phaseTwoTriggered = true;
    orc.phaseTwoActive = true;
    orc.speed = Math.round((orc.baseBossSpeed || orc.speed) * 1.18);
    orc.bossState = "phase_transition";
    orc.bossUnblockable = true;
    orc.bossTimer = 1.25;
    orc.bossMaxTimer = 1.25;
    orc.comboQueue = [];
    orc.bossJumpZ = 0;
    orc.bossHidden = false;
    orc.vx = 0;
    orc.vy = 0;
    spawnBossExpandingShockwave(orc.x, orc.y, 265, 340, 0, true, 0xff551a);
    spawnParticles(orc.x, orc.y, 26, ["#ff3b1f", "#ff9e2c", "#ffd166", "#ffffff"]);
    triggerShake(10);
    addFloatingText(orc.x, orc.y, "¡FASE II!", "#ff6b35", 18);
    state.bossPhase2Subtitle = FASE2_SUBTITULOS_JEFES[orc.role] || `${orc.name} desata su verdadero poder`;
    state.bossPhase2SubTimer = 4.2;
  }

  if (orc.bossState === "phase_transition") {
    orc.vx = 0;
    orc.vy = 0;
    orc.state = "windup";
    orc.bossTimer -= dt;
    if (Math.random() < dt * 16) spawnParticles(orc.x, orc.y, 2, ["#ff4d1a", "#ffb703"]);
    if (orc.bossTimer <= 0) {
      orc.comboQueue = construirComboJefe(orc, dist);
      startBossTelegraphedAttack(orc, target, orc.comboQueue.shift());
    }
    return;
  }

  if (orc.bossState === "chase") {
    orc.state = "walk";
    orc.bossHidden = false;
    orc.chaseDuration = (orc.chaseDuration || 0) + dt;
    orc.vx = (dx / dist) * orc.speed;
    orc.vy = (dy / dist) * orc.speed;
    orc.walkCycle += dt * (orc.phaseTwoActive ? 12.2 : 10.0);

    const inMeleeRange = dist <= orc.radius + 90;
    const lurtzRangedReady = orc.role === "lurtz" && dist > 175 && orc.chaseDuration >= 0.65;
    const readyForMidRange = dist >= 145 && orc.chaseDuration >= (orc.phaseTwoActive ? 0.62 : 0.85);
    const maxChaseReached = orc.chaseDuration >= (orc.phaseTwoActive ? 1.35 : 1.75);

    if (inMeleeRange || lurtzRangedReady || readyForMidRange || maxChaseReached) {
      orc.chaseDuration = 0;
      orc.comboQueue = construirComboJefe(orc, dist);
      startBossTelegraphedAttack(orc, target, orc.comboQueue.shift());
    }
    return;
  }

  if (orc.bossState === "prepare") {
    orc.state = "windup";
    orc.vx = 0;
    orc.vy = 0;

    // Paso sombrío del Espectro de Orthanc: reaparece tras 0.36s en el flanco/espalda de Aragorn y comienza el aviso rojo de 0.7s
    if (orc.bossAttackType === "shadow_nova" && orc.bossHidden) {
      orc._shadowStepTimer -= dt;
      if (orc._shadowStepTimer <= 0) {
        orc.bossHidden = false;
        const flankAng = (aragorn.aimAngle || 0) + Math.PI + (Math.random() < 0.5 ? 0.55 : -0.55);
        orc.x = aragorn.x + Math.cos(flankAng) * 76;
        orc.y = aragorn.y + Math.sin(flankAng) * 76;
        acotarEnemigoASala(orc);
        const by = Math.max(WATER_Y + 0.06, orc.z || getTerrainHeight2D(orc.x, orc.y)) + 0.08;
        spawnWaterOrAirRing(orc.x, orc.y, by, 0xff1e1e, 3.4);
        spawnParticles(orc.x, orc.y, 18, ["#ff2211", "#6b4ca8", "#ffffff"]);
      }
      return;
    }

    orc.bossTimer -= dt;
    if (orc.bossTimer > 0.24 && orc.bossAttackType !== "jump_shockwave") {
      orc.bossAttackAngle = Math.atan2(dy, dx);
      if (orc.bossAttackType === "rush_charge") {
        orc.chargeDirX = dx / dist;
        orc.chargeDirY = dy / dist;
      }
    }

    if (orc.bossTimer <= 0) {
      const step = orc.bossStep || { type: orc.bossAttackType, dur: 0.32, dmgMult: 1.15 };
      orc.bossState = "attack";
      orc.hasDealtDamage = false;
      orc.bossTimer = step.dur || 0.32;
      orc.bossMaxTimer = orc.bossTimer;

      // Disparo inmediato de habilidades especiales al inicio de la fase de ataque
      const baseAng = Math.atan2(target.y - orc.y, target.x - orc.x);
      if (step.type === "shadow_nova") {
        spawnBossExpandingShockwave(orc.x, orc.y, 185, 290, Math.round(orc.damage * step.dmgMult), false, 0xff2211);
        spawnParticles(orc.x, orc.y, 24, ["#ff2211", "#6f42c1", "#ffffff"]);
        triggerShake(9);
      } else if (step.type === "terror_scream") {
        spawnBossExpandingShockwave(orc.x, orc.y, 195, 310, Math.round(orc.damage * step.dmgMult), false, 0xff1e1e);
        if (dist <= 190) damageAragorn(Math.round(orc.damage * 0.65), orc, { unblockable: true, staminaDrain: 22 });
        triggerShake(8);
      } else if (step.type === "black_pillars") {
        const num = orc.phaseTwoActive ? 3 : 2;
        for (let k = 0; k < num; k++) {
          const ang = baseAng + (k - (num - 1) * 0.5) * 0.85;
          const off = k === 0 ? 0 : 74;
          spawnBossAoE(target.x + Math.cos(ang) * off, target.y + Math.sin(ang) * off, 86, 0.85, Math.round(orc.damage * step.dmgMult), 0xff2211);
        }
        triggerShake(7);
      } else if (step.type === "arrow_burst") {
        for (let k = 0; k < 3; k++) {
          const a = baseAng + (k - 1) * 0.16;
          spawnEnemyShot(orc.x, orc.y, Math.cos(a) * 560, Math.sin(a) * 560, Math.round(orc.damage * step.dmgMult), "bolt");
        }
      } else if (step.type === "charged_arrow") {
        spawnEnemyShot(orc.x, orc.y, Math.cos(baseAng) * 740, Math.sin(baseAng) * 740, Math.round(orc.damage * step.dmgMult), "fire");
        spawnParticles(orc.x, orc.y, 12, ["#ff2211", "#ffd166"]);
      } else if (step.type === "magma_slam") {
        for (let k = -1; k <= 1; k++) {
          const a = baseAng + k * 0.34;
          spawnEnemyShot(orc.x, orc.y, Math.cos(a) * 460, Math.sin(a) * 460, Math.round(orc.damage * step.dmgMult), "fire");
        }
        spawnParticles(orc.x, orc.y, 20, ["#ff3b1a", "#ff9e2c", "#ffd166"]);
        triggerShake(9);
      } else if (step.type === "ring_pulse") {
        spawnBossExpandingShockwave(orc.x, orc.y, 320, 260, Math.round(orc.damage * step.dmgMult), false, 0xff2211);
        spawnParticles(orc.x, orc.y, 26, ["#ffd966", "#ff2211", "#ffffff"]);
        triggerShake(11);
      } else {
        spawnParticles(orc.x + Math.cos(orc.bossAttackAngle) * 32, orc.y + Math.sin(orc.bossAttackAngle) * 32, 10, orc.bossUnblockable ? ["#ff2211", "#ff9e2c"] : ["#ffd166", "#ffffff"]);
      }
    }
    return;
  }

  if (orc.bossState === "attack") {
    const step = orc.bossStep || { type: orc.bossAttackType, dmgMult: 1.15, reach: 100, arc: 1.4 };
    orc.state = "attack";
    orc.bossTimer -= dt;
    const progress = 1 - Math.max(0, orc.bossTimer) / Math.max(0.01, orc.bossMaxTimer);

    if (step.type === "slash" || step.type === "whip_sweep" || step.type === "thrust" || step.type === "shield_bash" || step.type === "slam_wave") {
      const lungeMult = step.type === "thrust" ? 1.45 : 0.72;
      orc.vx = Math.cos(orc.bossAttackAngle) * (orc.speed * lungeMult);
      orc.vy = Math.sin(orc.bossAttackAngle) * (orc.speed * lungeMult);

      if (!orc.hasDealtDamage && progress >= 0.22 && progress <= 0.78) {
        const reach = orc.radius + (step.reach || 98);
        const tdx = target.x - orc.x;
        const tdy = target.y - orc.y;
        const tDist = Math.hypot(tdx, tdy);
        let angDiff = Math.atan2(tdy, tdx) - orc.bossAttackAngle;
        while (angDiff > Math.PI) angDiff -= Math.PI * 2;
        while (angDiff < -Math.PI) angDiff += Math.PI * 2;

        if (tDist <= reach && (Math.abs(angDiff) <= (step.arc || 1.42) || tDist <= orc.radius + 26)) {
          orc.hasDealtDamage = true;
          const hitDmg = Math.round(orc.damage * (step.dmgMult || 1.15));
          if (target === state.companion && state.companion) damageCompanion(hitDmg, orc);
          else damageAragorn(hitDmg, orc, { unblockable: Boolean(step.unblockable), staminaDrain: step.staminaDrain || 0 });
        }
      }
    } else if (step.type === "jump_shockwave") {
      orc.vx = 0;
      orc.vy = 0;
      orc.x = orc.jumpStartX + (orc.jumpTargetX - orc.jumpStartX) * Math.min(1, progress);
      orc.y = orc.jumpStartY + (orc.jumpTargetY - orc.jumpStartY) * Math.min(1, progress);
      orc.bossJumpZ = Math.sin(Math.min(1, progress) * Math.PI) * 3.45;
    } else if (step.type === "rush_charge") {
      const chargeSpd = Math.max(545, orc.speed * 3.35);
      orc.vx = orc.chargeDirX * chargeSpd;
      orc.vy = orc.chargeDirY * chargeSpd;
      orc.walkCycle += dt * 20;
      if (!orc.hasDealtDamage) {
        const tDist = Math.hypot(target.x - orc.x, target.y - orc.y);
        if (tDist <= orc.radius + target.radius + 14) {
          orc.hasDealtDamage = true;
          const rushDmg = Math.round(orc.damage * (step.dmgMult || 1.15));
          if (target === state.companion && state.companion) damageCompanion(rushDmg, orc);
          else damageAragorn(rushDmg, orc, { unblockable: false });
        }
      }
    } else {
      orc.vx = 0;
      orc.vy = 0;
    }

    if (orc.bossTimer <= 0) {
      if (step.type === "jump_shockwave") {
        orc.bossJumpZ = 0;
        triggerShake(10);
        spawnParticles(orc.x, orc.y, 20, ["#ff4d1a", "#ff9e2c", "#ffd166"]);
        if (Math.hypot(aragorn.x - orc.x, aragorn.y - orc.y) <= orc.radius + 32) {
          damageAragorn(Math.round(orc.damage * 1.2), orc, { unblockable: true });
        }
        spawnBossExpandingShockwave(orc.x, orc.y, orc.phaseTwoActive ? 275 : 245, 270, Math.round(orc.damage * 1.1), false, 0xff2211);
      } else if (step.type === "slam_wave") {
        triggerShake(9);
        const fx = orc.x + Math.cos(orc.bossAttackAngle) * 58;
        const fy = orc.y + Math.sin(orc.bossAttackAngle) * 58;
        spawnBossExpandingShockwave(fx, fy, 175, 295, Math.round(orc.damage * 1.05), false, 0xff2211);
      }

      orc.bossJumpZ = 0;
      orc.vx = 0;
      orc.vy = 0;

      if (orc.comboQueue && orc.comboQueue.length > 0) {
        startBossTelegraphedAttack(orc, target, orc.comboQueue.shift());
      } else {
        const giRec = glbDe(orc);
        if (giRec && giRec.accionExtraActiva) finalizarClipEnemigo(giRec);
        orc.bossState = "recover";
        orc.state = "cooldown";
        const baseRec = step.recovery || 1.12;
        orc.bossTimer = orc.phaseTwoActive ? baseRec * 0.82 : baseRec;
        orc.bossMaxTimer = orc.bossTimer;
      }
    }
    return;
  }

  orc.state = "cooldown";
  orc.vx = 0;
  orc.vy = 0;
  orc.bossTimer -= dt;
  if (orc.bossTimer <= 0) {
    orc.bossState = "chase";
    orc.state = "walk";
    orc.chaseDuration = 0;
  }
}

// =========================================================================
// ARQUETIPOS DE ENEMIGO (Escudero, Lancero, Arquero, Bruto)
// =========================================================================
function normalizarAngulo(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function glbDe(orc) {
  return (orc.mesh && orc.mesh.userData && orc.mesh.userData.glbInst) || null;
}

function inicializarArquetipoEnemigo(orc) {
  if (orc.isBoss) { orc._arquetipoInit = true; return; }
  if (orc.arquetipo === undefined) orc.arquetipo = obtenerArquetipo(orc);
  orc._arquetipoInit = true;
  const arq = orc.arquetipo ? ARQUETIPOS[orc.arquetipo] : null;
  if (!arq) return;
  if (orc.hp === orc.maxHp) {
    orc.hp = Math.round(orc.hp * arq.hpMult);
    orc.maxHp = orc.hp;
  }
  orc.speed *= arq.velMult;
  orc.damage = Math.round(orc.damage * arq.danoMult);
  orc.maxPoise = Math.round((orc.maxPoise || 42) * arq.poiseMult);
  orc.poise = orc.maxPoise;
  orc.guardAngle = Math.atan2(aragorn.y - orc.y, aragorn.x - orc.x);
  orc.guardiaActiva = false;
  orc.cooldownEmbestida = 0.8 + Math.random() * 1.2;
}

// Corta guardia, clip propio y destello (aturdimiento, muerte, cambio de estado forzado)
export function terminarAccionArquetipo(orc) {
  orc.guardiaActiva = false;
  orc.contraDelay = 0;
  orc.state = "walk";
  const gi = glbDe(orc);
  if (gi) {
    finalizarClipEnemigo(gi);
    establecerDestelloArma(gi, 0);
    if (gi.root) gi.root.rotation.y = 0;
  }
}

function girarArquetipo(orc, angObjetivo, velGiro, dt) {
  const diff = normalizarAngulo(angObjetivo - orc.guardAngle);
  const paso = velGiro * dt;
  orc.guardAngle += Math.max(-paso, Math.min(paso, diff));
  const gi = glbDe(orc);
  if (gi && gi.root) {
    gi.root.rotation.y = normalizarAngulo(Math.atan2(aragorn.y - orc.y, aragorn.x - orc.x) - orc.guardAngle);
  }
}

function iaEscudero(orc, target, dx, dy, dist, dt) {
  const cfg = ARQUETIPOS.escudero;
  const gi = glbDe(orc);
  const angObj = Math.atan2(dy, dx);
  const iniciarGolpe = () => {
    orc.state = "attack";
    orc.attackElapsed = 0;
    orc.hasDealtDamage = false;
    orc.guardiaActiva = false;
    orc.contraDelay = 0;
    orc.vx = 0; orc.vy = 0;
    const opcEsc = [cfg.clips.ataque];
    if (clipsExtraCache.ataqueEnemigo1) opcEsc.push("ataqueEnemigo1");
    if (clipsExtraCache.ataqueEnemigo2) opcEsc.push("ataqueEnemigo2");
    let clipEsc = opcEsc[Math.floor(Math.random() * opcEsc.length)];
    if (clipEsc === orc._lastAtkVar && (orc._atkStreak || 0) >= 2 && opcEsc.length > 1) {
      const otras = opcEsc.filter((c) => c !== clipEsc);
      clipEsc = otras[Math.floor(Math.random() * otras.length)];
    }
    orc._atkStreak = (clipEsc === orc._lastAtkVar) ? ((orc._atkStreak || 0) + 1) : 1;
    orc._lastAtkVar = clipEsc;
    const r = reproducirClipEnemigo(gi, clipEsc, cfg.ataque.velAnim);
    orc.attackClipDur = r ? r.duracion : 0.9;
  };

  if (orc.state === "guard") {
    orc.guardiaActiva = true;
    girarArquetipo(orc, angObj, cfg.guardia.giro, dt);
    orc.stateTimer -= dt;
    if (dist > 300) {
      orc.guardiaActiva = false;
      orc.state = "walk";
      if (gi) finalizarClipEnemigo(gi);
      if (gi && gi.root) gi.root.rotation.y = 0;
      orc.vx = 0; orc.vy = 0;
      return;
    }
    if (orc.contraDelay > 0) {
      orc.contraDelay -= dt;
      if (orc.contraDelay <= 0 && dist <= cfg.ataque.alcance + 30) { iniciarGolpe(); return; }
    }
    if (dist > cfg.ataque.alcance + 14) {
      orc.vx = (dx / dist) * orc.speed * 0.4; orc.vy = (dy / dist) * orc.speed * 0.4;
    } else {
      orc.vx = 0; orc.vy = 0;
      if (orc.stateTimer <= 0) { iniciarGolpe(); return; }
    }
    if (orc.stateTimer <= 0 && dist > cfg.ataque.alcance + 14) orc.stateTimer = 0.6;
  } else if (orc.state === "attack") {
    orc.vx = 0; orc.vy = 0;
    orc.attackElapsed += dt;
    const prog = orc.attackElapsed / Math.max(0.2, orc.attackClipDur);
    girarArquetipo(orc, angObj, 2.2, dt);
    if (!orc.hasDealtDamage && prog >= cfg.ataque.inicioGolpe && prog <= cfg.ataque.finGolpe) {
      const frontal = Math.abs(normalizarAngulo(angObj - orc.guardAngle)) < 0.9;
      if (dist <= cfg.ataque.alcance && frontal) {
        orc.hasDealtDamage = true;
        spawnParticles(orc.x + Math.cos(orc.guardAngle) * 30, orc.y + Math.sin(orc.guardAngle) * 30, 8, ["#d8ecff", "#ffe066"]);
        if (target === state.companion && state.companion) damageCompanion(orc.damage, orc);
        else damageAragorn(orc.damage, orc);
      }
    }
    if (prog >= 1) {
      orc.state = "cooldown";
      orc.stateTimer = cfg.ataque.enfriamiento;
      if (gi) finalizarClipEnemigo(gi);
    }
  } else if (orc.state === "cooldown") {
    orc.vx = 0; orc.vy = 0;
    orc.guardiaActiva = false;
    girarArquetipo(orc, angObj, 3.0, dt);
    orc.stateTimer -= dt;
    if (orc.stateTimer <= 0) { orc.state = "walk"; if (gi && gi.root) gi.root.rotation.y = 0; }
  } else {
    orc.state = "walk";
    orc.guardiaActiva = false;
    girarArquetipo(orc, angObj, 6.0, dt);
    if (dist > cfg.guardia.distancia) {
      orc.vx = (dx / dist) * orc.speed; orc.vy = (dy / dist) * orc.speed;
      orc.walkCycle += dt * 8.5;
    } else {
      orc.state = "guard";
      orc.stateTimer = 1.1 + Math.random() * 0.8;
      orc.guardiaActiva = true;
      orc.vx = 0; orc.vy = 0;
      reproducirClipEnemigo(gi, cfg.clips.guardia, 1.5);
    }
  }
}

function iaLancero(orc, target, dx, dy, dist, dt) {
  const cfg = ARQUETIPOS.lancero;
  const emb = cfg.embestida;
  const gi = glbDe(orc);
  const angObj = Math.atan2(dy, dx);
  if (orc.cooldownEmbestida > 0) orc.cooldownEmbestida -= dt;

  if (orc.state === "windup") {
    orc.vx = 0; orc.vy = 0;
    orc.stateTimer -= dt;
    if (orc.stateTimer > 0.14) girarArquetipo(orc, angObj, 2.4, dt);
    const k = 1 - Math.max(0, orc.stateTimer) / emb.aviso;
    establecerDestelloArma(gi, 0.8 + k * 2.2 + Math.sin(state.worldTime * 40) * 0.5);
    if (orc.stateTimer <= 0) {
      orc.state = "attack";
      orc.stateTimer = emb.duracion;
      orc.hasDealtDamage = false;
      orc.chargeDirX = Math.cos(orc.guardAngle);
      orc.chargeDirY = Math.sin(orc.guardAngle);
      spawnParticles(orc.x, orc.y, 7, ["#ffd9a0", "#ff9e5e"]);
    }
  } else if (orc.state === "attack") {
    orc.stateTimer -= dt;
    orc.vx = orc.chargeDirX * orc.speed * emb.velMult;
    orc.vy = orc.chargeDirY * orc.speed * emb.velMult;
    orc.walkCycle += dt * 18;
    if (!orc.hasDealtDamage && dist <= emb.radioGolpe + orc.radius * 0.3) {
      const frontal = Math.abs(normalizarAngulo(angObj - orc.guardAngle)) < 1.1;
      if (frontal) {
        orc.hasDealtDamage = true;
        if (target === state.companion && state.companion) damageCompanion(Math.round(orc.damage * 1.15), orc);
        else damageAragorn(Math.round(orc.damage * 1.15), orc);
      }
    }
    if (Math.random() < dt * 30) spawnParticles(orc.x, orc.y, 1, ["#cdbf9e", "#8f8370"]);
    if (orc.stateTimer <= 0) {
      orc.state = "cooldown";
      orc.stateTimer = 0.9;
      orc.cooldownEmbestida = emb.enfriamiento + Math.random() * 0.8;
      orc.vx = 0; orc.vy = 0;
      establecerDestelloArma(gi, 0);
    }
  } else if (orc.state === "cooldown") {
    orc.vx = 0; orc.vy = 0;
    orc.stateTimer -= dt;
    girarArquetipo(orc, angObj, 3.0, dt);
    if (orc.stateTimer <= 0) {
      orc.state = "walk";
      if (gi) { finalizarClipEnemigo(gi); if (gi.root) gi.root.rotation.y = 0; }
    }
  } else {
    orc.state = "walk";
    girarArquetipo(orc, angObj, 6.0, dt);
    if (orc.cooldownEmbestida <= 0 && dist <= emb.distanciaInicio && dist >= emb.distanciaMin) {
      orc.state = "windup";
      orc.stateTimer = emb.aviso;
      orc.vx = 0; orc.vy = 0;
      reproducirClipEnemigo(gi, cfg.clips.ataque, emb.velAnim);
      spawnWaterOrAirRing(orc.x, orc.y, orc.z || 0, 0xff6b35, 1.6);
      addFloatingText(orc.x, orc.y, "¡!", "#ff6b35", 22);
    } else if (dist > 300) {
      orc.vx = (dx / dist) * orc.speed; orc.vy = (dy / dist) * orc.speed;
      orc.walkCycle += dt * 10;
    } else {
      const sgn = (orc.campId || 0) % 2 === 0 ? 1 : -1;
      orc.vx = (-dy / dist) * orc.speed * 0.5 * sgn + (dx / dist) * (dist < 180 ? -0.3 : 0.1) * orc.speed;
      orc.vy = (dx / dist) * orc.speed * 0.5 * sgn + (dy / dist) * (dist < 180 ? -0.3 : 0.1) * orc.speed;
      orc.walkCycle += dt * 8;
    }
  }
}

// =========================================================================
// ACTUALIZACIÓN, PERSECUCIÓN, DECISIÓN Y ATAQUE DE ENEMIGOS Y JEFES
// =========================================================================
export function updateOrcs(dt) {
  const room = getCurrentRoom();

  // Fase 18B · Detección dinámica 3D (x, z, y) de zonas/distritos: dispara cartel serif la primera vez que entras en cada zona
  if (room && state.gameState === "playing" && !state.nivelCargandoGPU) {
    const zInfo = detectarZonaActual(state.activeBiomeType, to3DX(aragorn.x), to3DZ(aragorn.y), aragorn.z || 0, room);
    if (zInfo && zInfo.id) {
      if (!room.visitedZones3D) room.visitedZones3D = {};
      if (!room.visitedZones3D[zInfo.id]) {
        room.visitedZones3D[zInfo.id] = true;
        state.zoneBannerText = zInfo.nombre;
        state.zoneBannerMax = 2.8;
        state.zoneBannerTimer = 2.8;
      }
    }
    // Sincroniza cofres múltiples (Callejuela de los Artesanos + Atalaya del Baluarte) con optionalChestPos
    if (room.extraChests && room.extraChests.length > 0) {
      if (room.optionalChestOpened && room._activeChestRef) {
        room._activeChestRef.opened = true;
        room.optionalChestOpened = false;
        room._activeChestRef = null;
      }
      let bestChest = null, bestD = Infinity;
      for (const ch of room.extraChests) {
        if (ch.opened) continue;
        const d = Math.hypot(aragorn.x - ch.x, aragorn.y - ch.y);
        if (d < bestD) { bestD = d; bestChest = ch; }
      }
      if (bestChest) {
        room._activeChestRef = bestChest;
        room.optionalChestPos = { x: bestChest.x, y: bestChest.y, tier: bestChest.tier || "normal" };
        room.optionalChestOpened = false;
      } else {
        room.optionalChestOpened = true;
      }
    }

    // Fase 23B · Sello de la Puerta de Niebla: exige derrotar a TODOS los enemigos regulares del nivel antes de enfrentar al Jefe
    if (!room.bossDefeated) {
      const restantes = contarEnemigosRestantesNivel(room);
      const caminoAbierto = restantes === 0 && (!room.helmSiege || room.helmSiege.completed);
      if (room.room2Cleared !== caminoAbierto) {
        room.room2Cleared = caminoAbierto;
        actualizarVisualPuertaSala3(room);
        if (caminoAbierto && !room.fogSealOpened) {
          room.fogSealOpened = true;
          showBanner("EL CAMINO AL JEFE ESTÁ ABIERTO", "Todos los enemigos han caído · La Puerta de Niebla te aguarda", 3.4);
        }
      }
    }

    // Fase 23B · Evento Cinematográfico de Horda en el Muro del Bajo (Nivel 4 - Abismo de Helm)
    if (state.activeBiomeType === "helm" && room.helmSiege && !room.helmSiege.completed) {
      const siege = room.helmSiege;
      const awx = to3DX(aragorn.x), awz = to3DZ(aragorn.y);
      if (siege.phase === "idle" && (aragorn.z || 0) >= 1.8 && awz >= 62.0 && awz <= 76.5 && awx >= -14.0 && awx <= 14.0) {
        siege.phase = "intro_cine";
        aragorn.vx = 0; aragorn.vy = 0;
        state.helmCinematic = {
          active: true,
          phase: "intro",
          title: "ASALTO AL MURO DEL BAJO",
          idx: 0,
          timer: 3.5,
          lines: [
            { speaker: "Legolas", text: "¡Aragorn! ¡Las escaleras alcanzan el parapeto! ¡Están subiendo por el Muro del Bajo!" },
            { speaker: "Aragorn", text: "¡Mantén la posición, Legolas! ¡Que ningún Uruk-hai cruce esta muralla!" }
          ]
        };
        return;
      } else if (siege.phase === "combat") {
        if (siege.spawnQueue.length > 0) {
          siege.spawnTimer -= dt;
          if (siege.spawnTimer <= 0) {
            const spec = siege.spawnQueue.shift();
            siege.spawnTimer = 0.38;
            siege.pendingCount = Math.max(0, (siege.pendingCount || 0) - 1);
            const spawned = spawnUrukOleadaMuro(room, spec.wx, spec.wz, spec.role, spec.name, spec.glbKey, spec.arq);
            if (spawned) {
              spawnParticles(spawned.x, spawned.y, 12, ["#c9c2b2", "#8e887b", "#ffffff"]);
              spawnWaterOrAirRing(spawned.x, spawned.y, 2.58, 0xffaa44, 1.4);
            }
          }
        } else {
          const vivosHorda = room.orcs.filter((o) => o._fromHelmSiege && o.hp > 0).length;
          if (vivosHorda === 0) {
            if (siege.wave < 3) {
              encolarOleadaMuroHelm(siege, siege.wave + 1);
              showBanner(`OLEADA ${siege.wave}/3`, siege.wave === 3 ? "¡Un Berserker Uruk-hai trepa por las escaleras!" : "¡Más Uruk-hai asaltan el parapeto!", 2.2);
            } else {
              activarBarrerasMuroDelBajo(room, false);
              siege.phase = "outro_cine";
              siege.pendingCount = 0;
              aragorn.vx = 0; aragorn.vy = 0;
              state.helmCinematic = {
                active: true,
                phase: "outro",
                title: "MURO DEL BAJO DEFENDIDO",
                idx: 0,
                timer: 3.5,
                lines: [
                  { speaker: "Legolas", text: "Las escaleras han caído... ¡hemos resistido la embestida!" },
                  { speaker: "Aragorn", text: "No hay descanso todavía. Hacia la Brecha y Cuernavilla." }
                ]
              };
              return;
            }
          }
        }
      }
    }
  }

  // FASE 9A · Tokens de ataque frontal: máximo 2 enemigos cuerpo a cuerpo presionando de frente a la vez;
  // el resto flanquea/rodea a media distancia (3.5-5.5m) esperando hueco.
  const candidatosToken = [];
  for (let i = 0; i < room.orcs.length; i++) {
    const o = room.orcs[i];
    o._hasAttackToken = false;
    if (o.hp > 0 && o.aggroed && !o.isBoss && o.role !== "archer" && o.staggerTimer <= 0 && o._iaActiva !== false) {
      const d = Math.hypot(aragorn.x - o.x, aragorn.y - o.y);
      // Prioriza los que ya están en medio de un golpe para no cortarles el ataque
      const bonus = (o.state === "attack" || o.state === "windup") ? -160 : 0;
      candidatosToken.push({ o, score: d + bonus });
    }
  }
  candidatosToken.sort((a, b) => a.score - b.score);
  const maxTokens = COMBATE_SOULS.maxAttackTokens || 2;
  for (let k = 0; k < Math.min(maxTokens, candidatosToken.length); k++) {
    candidatosToken[k].o._hasAttackToken = true;
  }

  for (let i = room.orcs.length - 1; i >= 0; i--) {
    const orc = room.orcs[i];
    if (orc.hitFlashTimer > 0) orc.hitFlashTimer = Math.max(0, orc.hitFlashTimer - dt);
    if (orc.chargeHitCooldown > 0) orc.chargeHitCooldown = Math.max(0, orc.chargeHitCooldown - dt);

    if (aragorn.swordTimer > 0 && orc.lastHitSwingId !== aragorn.swordSwingId) {
      const dx = orc.x - aragorn.x, dy = orc.y - aragorn.y, dist = Math.hypot(dx, dy);
      const extraReach = aragorn.isHeavyAttack ? 22 : (aragorn.comboStep === 3 ? 12 : 0);
      if (dist <= getSwordReach() + extraReach + orc.radius) {
        let diff = Math.atan2(dy, dx) - aragorn.swordAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const arcLimit = aragorn.isHeavyAttack ? 1.45 : 1.2;
        if (Math.abs(diff) <= arcLimit || dist < orc.radius + 24) {
          orc.lastHitSwingId = aragorn.swordSwingId;
          const nx = dist ? dx / dist : Math.cos(aragorn.swordAngle), ny = dist ? dy / dist : Math.sin(aragorn.swordAngle);
          const mult = aragorn.isHeavyAttack ? 1.85 : (aragorn.comboStep === 3 ? 1.35 : 1.0);
          const dmg = Math.round(getSwordDamage() * mult);
          // Fase 24 · Golpe 3 (Aragorn_Patada): plus de ruptura de guardia/postura y retroceso táctico contundente
          const esPatadaCombo = !aragorn.isHeavyAttack && aragorn.comboStep === 3;
          const poiseDmg = aragorn.isHeavyAttack ? 52 : (esPatadaCombo ? 48 : 18);
          const kbForce = aragorn.isHeavyAttack ? CONFIG.swordKnockback * 1.45 : (esPatadaCombo ? CONFIG.swordKnockback * 1.60 : CONFIG.swordKnockback);
          if (esPatadaCombo && !orc.isBoss && orc.hp > 0 && orc.staggerTimer <= 0) {
            orc.staggerTimer = Math.max(orc.staggerTimer || 0, 0.35);
          }
          if (damageOrc(orc, dmg, nx, ny, kbForce, "sword", aragorn.isHeavyAttack, poiseDmg)) { room.orcs.splice(i, 1); continue; }
        }
      }
    }

    if (orc.staggerTimer > 0) {
      orc.staggerTimer = Math.max(0, orc.staggerTimer - dt);
      orc.vx = 0; orc.vy = 0;
      if (orc.staggerTimer === 0) orc.poise = orc.maxPoise;
      orc.x += orc.knockbackVx * dt;
      orc.y += orc.knockbackVy * dt;
      const damp = Math.max(0, 1 - 9.5 * dt);
      orc.knockbackVx *= damp; orc.knockbackVy *= damp;
      orc.x = Math.max(CONFIG.wallThickness + orc.radius, Math.min(CONFIG.worldWidth - CONFIG.wallThickness - orc.radius, orc.x));
      orc.y = Math.max(CONFIG.wallThickness + orc.radius, Math.min(CONFIG.worldHeight - CONFIG.wallThickness - orc.radius, orc.y));
      resolveObstacles(orc, room);
      continue;
    }

    let target = aragorn, dx = aragorn.x - orc.x, dy = aragorn.y - orc.y, dist = Math.hypot(dx, dy) || 1;
    if (state.companion) {
      const cdx = state.companion.x - orc.x, cdy = state.companion.y - orc.y, cd = Math.hypot(cdx, cdy) || 1;
      if (cd < dist * 0.92) { target = state.companion; dx = cdx; dy = cdy; dist = cd; }
    }

    if (!orc._arquetipoInit) inicializarArquetipoEnemigo(orc);
    if (orc.arquetipo && !orc.arquetipoListo && equiparArquetipoEnemigo(orc)) {
      orc.arquetipoListo = true;
    }

    if ((orc.isBoss || orc.campId === 99) && !room.fogGateCrossed) {
      orc.aggroed = false;
      orc.vx = 0;
      orc.vy = 0;
      continue;
    }

    // Fase 25A · Activación/dormido estable a 52m–55m (1300u–1375u) para evitar congelado o parpadeo de animaciones a media distancia
    const distHero2D = Math.hypot(aragorn.x - orc.x, aragorn.y - orc.y);
    if (!orc.isBoss) {
      const radioAct = orc._iaActiva ? 1375 : 1300;
      const activa = distHero2D <= radioAct;
      if (activa && !orc._revealed) orc._revealed = true;
      establecerActivacionEnemigo(orc, activa);
      if (!activa) {
        orc.vx = 0;
        orc.vy = 0;
        orc.aggroed = false;
        orc.guardiaActiva = false;
        continue;
      }
    }

    // Fase 20B · Leash estilo Dark Souls (guarda spawnX/spawnZ; si se aleja >24m o el jugador sale >26m, vuelve a su puesto)
    if (orc.spawnX === undefined) orc.spawnX = to3DX(orc.homeX !== undefined ? orc.homeX : orc.x);
    if (orc.spawnZ === undefined) orc.spawnZ = to3DZ(orc.homeY !== undefined ? orc.homeY : orc.y);

    if (!orc.isBoss) {
      const distFromSpawnM = Math.hypot(to3DX(orc.x) - orc.spawnX, to3DZ(orc.y) - orc.spawnZ);
      const distHeroFromSpawnM = Math.hypot(to3DX(aragorn.x) - orc.spawnX, to3DZ(aragorn.y) - orc.spawnZ);
      if (orc.aggroed && (distFromSpawnM > 24.0 || distHeroFromSpawnM > 26.0)) {
        orc.aggroed = false;
        orc._returningHome = true;
        orc.state = "walk";
        orc.guardiaActiva = false;
      }
      if (orc._returningHome) {
        const hx = orc.homeX !== undefined ? orc.homeX : to2DX(orc.spawnX);
        const hy = orc.homeY !== undefined ? orc.homeY : to2DY(orc.spawnZ);
        const rdx = hx - orc.x, rdy = hy - orc.y, rd = Math.hypot(rdx, rdy);
        if (rd <= 45) {
          orc._returningHome = false;
          orc.vx = 0; orc.vy = 0;
        } else {
          orc.vx = (rdx / rd) * orc.speed * 0.85;
          orc.vy = (rdy / rd) * orc.speed * 0.85;
          orc.walkCycle += dt * 8.5;
          orc.x += orc.vx * dt;
          orc.y += orc.vy * dt;
          acotarEnemigoASala(orc);
          resolverColisionesSolidasConProps(orc, room);
          continue;
        }
      }
    }

    // Radio de aggro táctico: 14m (350u) con línea de visión, 17m (425u) si recibió disparo/daño (evita avalanchas de 8-9 enemigos)
    const fueAtacado = orc.hitFlashTimer > 0 || orc.hp < orc.maxHp;
    const aggroRange = orc.isBoss ? 950 : (fueAtacado ? 425 : 350);
    if (!orc.aggroed && dist < aggroRange) {
      let lineaLibre = true;
      if (!orc.isBoss && !fueAtacado && room.biomeColliders && room.biomeColliders.length > 0) {
        // Comprueba 3 puntos intermedios contra muros sólidos altos (>2.2m) para exigir línea de visión
        for (let t = 0.25; t <= 0.75; t += 0.25) {
          const sx = orc.x + (target.x - orc.x) * t;
          const sy = orc.y + (target.y - orc.y) * t;
          for (let ci = 0; ci < room.biomeColliders.length; ci++) {
            const c = room.biomeColliders[ci];
            if (!c || c.disabled || (c.h3D !== undefined && c.h3D < 2.2)) continue;
            const minX = Math.min(c.x, c.x + c.w), maxX = Math.max(c.x, c.x + c.w);
            const minY = Math.min(c.y, c.y + c.h), maxY = Math.max(c.y, c.y + c.h);
            if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) { lineaLibre = false; break; }
          }
          if (!lineaLibre) break;
        }
      }
      if (lineaLibre) {
        orc.aggroed = true;
        for (const mate of room.orcs) {
          if (mate.campId === orc.campId && !mate.isBoss && !mate._returningHome && Math.hypot(mate.x - orc.x, mate.y - orc.y) < 250) {
            mate.aggroed = true;
          }
        }
      }
    }
    if (!orc.aggroed) {
      const patrolAng = state.worldTime * 0.7 + i * 1.9;
      const px = (orc.homeX || orc.x) + Math.cos(patrolAng) * 38;
      const py = (orc.homeY || orc.y) + Math.sin(patrolAng) * 38;
      const pdx = px - orc.x, pdy = py - orc.y, pd = Math.hypot(pdx, pdy);
      if (pd > 8) {
        orc.vx = (pdx / pd) * orc.speed * 0.32;
        orc.vy = (pdy / pd) * orc.speed * 0.32;
        orc.walkCycle += dt * 4.5;
      } else {
        orc.vx = 0; orc.vy = 0;
      }
      orc.x += (orc.vx + orc.knockbackVx) * dt;
      orc.y += (orc.vy + orc.knockbackVy) * dt;
      orc.knockbackVx *= Math.max(0, 1 - 9.5 * dt);
      orc.knockbackVy *= Math.max(0, 1 - 9.5 * dt);
      acotarEnemigoASala(orc);
      resolverColisionesSolidasConProps(orc, room);
      continue;
    }
    orc.facing = dx >= 0 ? 1 : -1;

    if (orc.isBoss) {
      updateEldenBossAI(orc, room, target, dx, dy, dist, dt);
    } else if (orc.role === "wraith") {
      orc.specialCooldown -= dt;
      if (orc.specialCooldown <= 0) {
        orc.specialCooldown = 2.9 + Math.random() * 0.9;
        const ba = Math.atan2(dy, dx);
        spawnEnemyShot(orc.x, orc.y, Math.cos(ba) * 445, Math.sin(ba) * 445, Math.round(orc.damage * 0.7), "wraith");
      }
    }

    if (!orc.isBoss && orc.role !== "archer" && !orc._hasAttackToken) {
      // Flanqueo táctico: rodea lateralmente a media distancia (3.5-5.5m) esperando un token libre
      if (!orc._flankDir) orc._flankDir = (i % 2 === 0 ? 1 : -1);
      orc._flankTimer = (orc._flankTimer || 1.8) - dt;
      if (orc._flankTimer <= 0) {
        orc._flankTimer = 1.6 + Math.random() * 1.4;
        orc._flankDir *= -1;
      }
      const nx = dx / dist, ny = dy / dist;
      const sx = -ny * orc._flankDir, sy = nx * orc._flankDir;
      let radial = 0;
      if (dist < COMBATE_SOULS.flankMinDist) radial = -0.65;
      else if (dist > COMBATE_SOULS.flankMaxDist) radial = 0.72;
      const mvx = sx * 0.78 + nx * radial;
      const mvy = sy * 0.78 + ny * radial;
      const ml = Math.hypot(mvx, mvy) || 1;
      orc.state = "walk";
      orc.guardiaActiva = false;
      orc.vx = (mvx / ml) * orc.speed * 0.78;
      orc.vy = (mvy / ml) * orc.speed * 0.78;
      orc.walkCycle += dt * 8.5;
    } else if (!orc.isBoss && (orc.arquetipo === "escudero" || orc.arquetipo === "lancero")) {
      if (orc.arquetipo === "escudero") iaEscudero(orc, target, dx, dy, dist, dt);
      else iaLancero(orc, target, dx, dy, dist, dt);
    } else if (!orc.isBoss && orc.role === "archer") {
      const giArch = glbDe(orc);
      const onHighGround = (orc.z || 0) > 1.4;
      orc.shootCooldown -= dt;
      if (orc.shootRecoilTimer > 0) orc.shootRecoilTimer = Math.max(0, orc.shootRecoilTimer - dt);

      // Arqueros tácticos: mantienen distancia óptima 9-14m; si Aragorn baja de 5m retroceden antes de tensar
      const retrocediendo = !onHighGround && dist < COMBATE_SOULS.archerRetreatDist;
      if (onHighGround) {
        orc.vx = 0; orc.vy = 0;
      } else if (retrocediendo) {
        orc.vx = -(dx / dist) * orc.speed * 0.95; orc.vy = -(dy / dist) * orc.speed * 0.95; orc.walkCycle += dt * 10;
        orc._bowDrawing = false;
      } else if (dist > COMBATE_SOULS.archerOptMax) {
        orc.vx = (dx / dist) * orc.speed; orc.vy = (dy / dist) * orc.speed; orc.walkCycle += dt * 9;
      } else if (dist < COMBATE_SOULS.archerOptMin) {
        orc.vx = -(dx / dist) * orc.speed * 0.72; orc.vy = -(dy / dist) * orc.speed * 0.72; orc.walkCycle += dt * 8;
      } else {
        orc.vx = 0; orc.vy = 0;
      }

      if (!retrocediendo && orc.shootCooldown <= 0.65 && orc.shootCooldown > 0 && !orc._bowDrawing) {
        orc._bowDrawing = true;
        reproducirClipEnemigo(giArch, "arcoTensar", 1.15, false);
      }
      if (!retrocediendo && orc.shootCooldown <= 0) {
        const isFastCrossbow = orc.faction === "isengard" || orc.faction === "helm_uruk";
        orc.shootCooldown = (isFastCrossbow ? 1.55 : 1.95) + Math.random() * 0.65;
        orc.shootRecoilTimer = 0.36;
        orc._bowDrawing = false;
        reproducirClipEnemigo(giArch, "arcoDisparo", 1.35, false);
        const a = Math.atan2(dy, dx);
        const sp = isFastCrossbow ? 500 : 430;
        const projStyle = isFastCrossbow ? "bolt" : (orc.faction === "barad_dur" ? "fire" : "arrow");
        spawnEnemyShot(orc.x, orc.y, Math.cos(a) * sp, Math.sin(a) * sp, Math.max(9, Math.round(orc.damage * 0.85)), projStyle);
      } else if (!orc._bowDrawing && orc.shootRecoilTimer <= 0 && Math.hypot(orc.vx, orc.vy) < 8) {
        reproducirClipEnemigo(giArch, "arcoIdle", 1.0, true);
      }
    } else if (!orc.isBoss) {
      if (orc.role === "mumakil") {
        orc.specialCooldown -= dt;
        if (orc.specialCooldown <= 0 && dist < 340 && dist > 85) {
          orc.specialCooldown = 3.2 + Math.random() * 1.1;
          orc.mumakChargeTimer = 0.72;
          orc.chargeDirX = dx / dist;
          orc.chargeDirY = dy / dist;
          spawnParticles(orc.x, orc.y, 10, ["#d8c39e", "#ff9e5e"]);
        }
        if (orc.mumakChargeTimer && orc.mumakChargeTimer > 0) {
          orc.mumakChargeTimer -= dt;
          orc.vx = orc.chargeDirX * (orc.speed * 2.18);
          orc.vy = orc.chargeDirY * (orc.speed * 2.18);
          orc.walkCycle += dt * 16;
          if (dist <= orc.radius + target.radius + 16 && orc.chargeHitCooldown <= 0) {
            orc.chargeHitCooldown = 0.55;
            if (target === state.companion && state.companion) damageCompanion(orc.damage, orc);
            else damageAragorn(orc.damage, orc);
          }
        }
      }

      if (!(orc.role === "mumakil" && orc.mumakChargeTimer > 0)) {
        const isTrollMelee = orc.role === "troll" || orc.role === "brute";
        const atkRange = orc.role === "mumakil" ? 76 : isTrollMelee ? 68 : orc.role === "wraith" ? 58 : (orc.role === "black_guard" || orc.role === "berserker") ? 52 : 48;
        const isFastMelee = orc.role === "warg" || orc.role === "berserker";

        if (isTrollMelee) {
          let moveDx = dx, moveDy = dy, moveDist = dist;
          if (state.activeBiomeType === "minas_tirith" && orc.roomStage === 2) {
            const orcWX = to3DX(orc.x), orcWZ = to3DZ(orc.y);
            const tgtWX = to3DX(target.x), tgtWZ = to3DZ(target.y);
            const orcOnTerrace = orcWX < -5.8 && orcWZ > -14.5 && orcWZ < 18.0;
            const tgtOnTerrace = tgtWX < -5.8 && tgtWZ > -14.5 && tgtWZ < 18.0;
            if (orcOnTerrace !== tgtOnTerrace) {
              const waypoints = [
                { wx: -14.8, wz: 25.5 },
                { wx: -14.8, wz: -20.5 }
              ];
              if (room.shortcutOpened) waypoints.push({ wx: -5.8, wz: 8.7 });
              let bestWp = waypoints[0], bestCost = Infinity;
              for (const wp of waypoints) {
                const cost = Math.hypot(wp.wx - orcWX, wp.wz - orcWZ) + Math.hypot(tgtWX - wp.wx, tgtWZ - wp.wz) * 0.6;
                if (cost < bestCost) { bestCost = cost; bestWp = wp; }
              }
              const wp2X = to2DX(bestWp.wx), wp2Y = to2DY(bestWp.wz);
              moveDx = wp2X - orc.x;
              moveDy = wp2Y - orc.y;
              moveDist = Math.hypot(moveDx, moveDy) || 1;
            }
          }

          const gi = orc.mesh && orc.mesh.userData && orc.mesh.userData.glbInst;
          const clipDur = (gi && gi.mainClipDuration > 0.2) ? gi.mainClipDuration : 1.1;
          if (orc.specialCooldown > 0) orc.specialCooldown -= dt;
          if (orc.state === "walk") {
            const mismoNivel = Math.abs((orc.z || 0) - (target.z || 0)) < 1.35;
            if (orc.specialCooldown <= 0 && dist <= atkRange + 54 && mismoNivel) {
              orc.specialCooldown = 5.2 + Math.random() * 1.6;
              orc.state = "attack";
              orc.attackElapsed = 0;
              orc.attackClipDur = clipDur;
              orc.hasDealtDamage = true;
              orc.vx = 0; orc.vy = 0;
              spawnBossAoE(orc.x, orc.y, 118, 0.92, Math.round(orc.damage * 1.15), 0xff5a26);
              spawnParticles(orc.x, orc.y, 10, ["#ff9e5e", "#ffd966"]);
              if (gi && gi.mainAction) {
                gi.mainAction.setLoop(THREE.LoopOnce, 1);
                gi.mainAction.clampWhenFinished = true;
                gi.mainAction.reset().play();
                gi.mainAction.time = 0;
                gi.mainAction.timeScale = 0.92;
              }
            } else if (dist <= atkRange && mismoNivel) {
              orc.state = "attack";
              orc.attackElapsed = 0;
              orc.attackClipDur = clipDur;
              orc.hasDealtDamage = false;
              orc.vx = 0; orc.vy = 0;
              if (gi && gi.mainAction) {
                gi.mainAction.setLoop(THREE.LoopOnce, 1);
                gi.mainAction.clampWhenFinished = true;
                gi.mainAction.reset().play();
                gi.mainAction.time = 0;
                gi.mainAction.timeScale = 1.0;
              }
            } else {
              orc.vx = (moveDx / moveDist) * orc.speed; orc.vy = (moveDy / moveDist) * orc.speed;
              orc.walkCycle += dt * 9.5;
            }
          } else if (orc.state === "attack") {
            orc.vx = 0; orc.vy = 0;
            orc.attackElapsed = (orc.attackElapsed || 0) + dt;
            const dur = orc.attackClipDur || clipDur;
            const progress = (gi && gi.mainAction && dur > 0) ? (gi.mainAction.time / dur) : (orc.attackElapsed / dur);
            if (!orc.hasDealtDamage && progress >= 0.48 && progress <= 0.72 && dist <= atkRange + 24) {
              orc.hasDealtDamage = true;
              if (target === state.companion && state.companion) damageCompanion(orc.damage, orc);
              else damageAragorn(orc.damage, orc);
            }
            if (progress >= 0.96 || orc.attackElapsed >= dur + 0.08) {
              orc.state = "cooldown";
              orc.stateTimer = CONFIG.orcAttackCooldown * 1.15;
            }
          } else {
            orc.stateTimer -= dt;
            if (orc.stateTimer <= 0) orc.state = "walk";
          }
        } else if (orc.state === "walk") {
          if (dist <= atkRange) {
            orc.state = "windup";
            orc.stateTimer = isFastMelee ? CONFIG.orcWindupTime * 0.68 : CONFIG.orcWindupTime;
            orc.vx = 0; orc.vy = 0;
            // Fase 24 · Variedad de ataques en enemigos con espada (alternando propio, Ataque_Enemigo y Ataque_Enemigo2 sin repetir 3 veces seguidas)
            const esEspadachin = orc.role !== "archer" && orc.role !== "warg" && orc.role !== "troll" && orc.role !== "brute";
            const giAtk = glbDe(orc);
            if (esEspadachin && giAtk && (clipsExtraCache.ataqueEnemigo1 || clipsExtraCache.ataqueEnemigo2)) {
              const opciones = [0];
              if (clipsExtraCache.ataqueEnemigo1) opciones.push(1);
              if (clipsExtraCache.ataqueEnemigo2) opciones.push(2);
              let elegido = opciones[Math.floor(Math.random() * opciones.length)];
              if (elegido === orc._lastAtkVar && (orc._atkStreak || 0) >= 2 && opciones.length > 1) {
                const otras = opciones.filter((v) => v !== elegido);
                elegido = otras[Math.floor(Math.random() * otras.length)];
              }
              orc._atkStreak = (elegido === orc._lastAtkVar) ? ((orc._atkStreak || 0) + 1) : 1;
              orc._lastAtkVar = elegido;
              if (elegido === 1 || elegido === 2) {
                const claveClip = elegido === 1 ? "ataqueEnemigo1" : "ataqueEnemigo2";
                const durClip = (clipsExtraCache[claveClip] && clipsExtraCache[claveClip].duration) || 0.9;
                const durTotal = orc.stateTimer + CONFIG.orcAttackDuration + 0.14;
                const ts = Math.max(0.85, Math.min(1.85, durClip / Math.max(0.35, durTotal)));
                reproducirClipEnemigo(giAtk, claveClip, ts, false);
              } else if (giAtk.accionExtraActiva) {
                finalizarClipEnemigo(giAtk);
              }
            }
            // Breve destello telegrafiado antes de lanzar el golpe
            spawnParticles(orc.x + (dx / dist) * 18, orc.y + (dy / dist) * 18, 4, ["#ffe066", "#ff8833"]);
          } else {
            // Espadachines / Uruk-hai: alternan presión frontal con un paso lateral breve al acercarse
            const nx = dx / dist, ny = dy / dist;
            orc._stepPhase = (orc._stepPhase || Math.random() * 6.28) + dt * 2.2;
            const sideBias = dist < 170 ? Math.sin(orc._stepPhase) * 0.34 : 0;
            orc.vx = (nx - ny * sideBias) * orc.speed;
            orc.vy = (ny + nx * sideBias) * orc.speed;
            orc.walkCycle += dt * (orc.role === "warg" ? 22 : (orc.role === "mumakil" ? 8.5 : (orc.role === "berserker" ? 13.5 : 10)));
          }
        } else if (orc.state === "windup") {
          orc.stateTimer -= dt;
          if (orc.stateTimer <= 0) { orc.state = "attack"; orc.stateTimer = CONFIG.orcAttackDuration; orc.hasDealtDamage = false; }
        } else if (orc.state === "attack") {
          orc.stateTimer -= dt;
          if (!orc.hasDealtDamage && dist <= atkRange + 20) {
            orc.hasDealtDamage = true;
            if (target === state.companion && state.companion) damageCompanion(orc.damage, orc);
            else damageAragorn(orc.damage, orc);
          }
          if (orc.stateTimer <= 0) {
            // Ventana breve de recuperación tras golpear (oportunidad de castigo)
            orc.state = "cooldown";
            orc.stateTimer = isFastMelee ? CONFIG.orcAttackCooldown * 0.78 : CONFIG.orcAttackCooldown * 1.08;
          }
        } else {
          orc.stateTimer -= dt;
          if (orc.stateTimer <= 0) {
            orc.state = "walk";
            const giEnd = glbDe(orc);
            if (giEnd && giEnd.accionExtraActiva) finalizarClipEnemigo(giEnd);
          }
        }
      }
    }

    const prevOrcX = orc.x, prevOrcY = orc.y;
    const orcStepX = (orc.vx + orc.knockbackVx) * dt;
    const orcStepY = (orc.vy + orc.knockbackVy) * dt;
    const orcDist = Math.hypot(orcStepX, orcStepY);
    const orcSub = Math.max(1, Math.min(5, Math.ceil(orcDist / Math.max(8, orc.radius * 0.5))));
    const oMinX = CONFIG.wallThickness + orc.radius, oMaxX = CONFIG.worldWidth - CONFIG.wallThickness - orc.radius;
    const oMinY = CONFIG.wallThickness + orc.radius, oMaxY = CONFIG.worldHeight - CONFIG.wallThickness - orc.radius;
    for (let s = 0; s < orcSub; s++) {
      orc.x = Math.max(oMinX, Math.min(oMaxX, orc.x + orcStepX / orcSub));
      resolverColisionesSolidasConProps(orc, room);
      orc.y = Math.max(oMinY, Math.min(oMaxY, orc.y + orcStepY / orcSub));
      resolverColisionesSolidasConProps(orc, room);
    }
    orc.moveSpeedReal = Math.hypot(orc.x - prevOrcX, orc.y - prevOrcY) / Math.max(0.001, dt);
    const damp = Math.max(0, 1 - 9.5 * dt);
    orc.knockbackVx *= damp; orc.knockbackVy *= damp;
    acotarEnemigoASala(orc);
    resolverColisionesSolidasConProps(orc, room);
    // Fase 15A · Salto automático de enemigos ante bordes/plataformas (0.35m–2.1m) o cuando Aragorn está más alto
    if (orc.z === undefined) orc.z = obtenerAlturaSuelo2D(orc.x, orc.y, 0, room);
    if (orc.vz === undefined) orc.vz = 0;
    const orcGround = obtenerAlturaSuelo2D(orc.x, orc.y, orc.z, room);
    const orcGrounded = orc.z <= orcGround + 0.14 && orc.vz <= 0;
    if (orcGrounded) {
      orc.z = orcGround;
      orc.vz = 0;
      if (!orc.isBoss && orc.role !== "mumakil" && orc.aggroed) {
        const oSpd = Math.hypot(orc.vx, orc.vy);
        if (oSpd > 8) {
          const aX = orc.x + (orc.vx / oSpd) * 42;
          const aY = orc.y + (orc.vy / oSpd) * 42;
          const aheadH = obtenerAlturaSuelo2D(aX, aY, orc.z + 2.1, room);
          const deltaY = aheadH - orc.z;
          if ((deltaY >= 0.35 && deltaY <= 2.1) || (aragorn.z > orc.z + 0.65 && Math.hypot(aragorn.x - orc.x, aragorn.y - orc.y) < 190 && (orc._jumpCd || 0) <= 0)) {
            orc.vz = 9.2;
            orc._jumpCd = 1.4;
            orc.x += (orc.vx / oSpd) * 12;
            orc.y += (orc.vy / oSpd) * 12;
          }
        }
      }
    } else {
      orc.vz -= 24.5 * dt;
      orc.z += orc.vz * dt;
      if (orc.z <= orcGround) {
        orc.z = orcGround;
        orc.vz = 0;
      }
    }
    if ((orc._jumpCd || 0) > 0) orc._jumpCd = Math.max(0, orc._jumpCd - dt);
  }

  // Fase 18B · Sin barreras rígidas por sala: zonas abiertas conectadas hasta la Puerta de Niebla del Jefe
  // Aviso de lore del compañero al cruzar la Puerta de Niebla del Jefe
  if (room.fogGateCrossed && !room._bossDialogueFired) {
    room._bossDialogueFired = true;
    emitirDialogoCompanero("jefe");
  }

  // Disparador del Jefe con comprobación estricta de altura Y al cruzar la Puerta de Niebla (0, -26)
  if (!room.fogGateCrossed && !room.bossDefeated) {
    const awx = to3DX(aragorn.x), awz = to3DZ(aragorn.y);
    const isMT = state.activeBiomeType === "minas_tirith";
    const bossY = isMT ? 4.5 : obtenerAlturaSuelo2D(room.bossMarkerPos.x, room.bossMarkerPos.y, 0, room);
    if (awz < -26.4 && Math.abs(awx) < 10.0 && Math.abs(aragorn.z - bossY) < 1.8) {
      room.fogGateCrossed = true;
      room.fogGateLocked = true;
      room.currentStage = 3;
      state.lockedTarget = null;
      const lvl = getCurrentLevel();
      const spawnedBoss = spawnSala3Boss(room, lvl);
      if (state.roomFogGateMesh && state.roomFogGateMesh.userData) {
        if (state.roomFogGateMesh.userData.fogMatFront) state.roomFogGateMesh.userData.fogMatFront.opacity = 0.86;
        if (state.roomFogGateMesh.userData.fogMatGlow) state.roomFogGateMesh.userData.fogMatGlow.opacity = 0.48;
      }
      showBanner(
        (spawnedBoss && spawnedBoss.name) || lvl.bossName,
        "¡La puerta de niebla se ha cerrado tras de ti! · Derrota al Jefe",
        3.2
      );
    }
  }

  const activeBosses = room.orcs.filter((o) => o.isBoss && o.hp > 0);

  // 3. VICTORIA CONTRA EL BOSS EN LA SALA 3
  if (!room.portalActive && room.fogGateCrossed && room.bossSpawned && activeBosses.length === 0) {
    room.cleared = true;
    room.bossDefeated = true;
    room.fogGateLocked = false;
    room.portalActive = true;
    room.portalDelay = 1.4;
    if (state.roomPortalMesh) state.roomPortalMesh.visible = true;
    if (state.roomFogGateMesh) state.roomFogGateMesh.visible = false;
    if (state.roomBossMarkerMesh) state.roomBossMarkerMesh.visible = false;
    if (room.biomeColliders) {
      room.biomeColliders = room.biomeColliders.filter((c) => !c.isFogGate);
    }
    for (const hz of bossHazards) releaseBossAoEEntry(hz.poolEntry || hz);
    bossHazards.length = 0;
    for (const sw of bossShockwaves) releaseShockwaveEntry(sw);
    bossShockwaves.length = 0;
    const pgy = Math.max(WATER_Y, getTerrainHeight2D(room.portalPos.x, room.portalPos.y));
    spawnWaterOrAirRing(room.portalPos.x, room.portalPos.y, pgy + 0.14, 0xffe07d, 4.2);
    spawnParticles(room.portalPos.x, room.portalPos.y, 26, ["#ffe066", "#fff4c2", "#ffffff"]);

    if (state.currentLevelIndex === NIVELES.length - 1) {
      state.finalVictoryTimer = 2.4;
    }
  }

  const inCombatNow = room.orcs.some((o) => o.aggroed && Math.hypot(o.x - aragorn.x, o.y - aragorn.y) < 760);
  if (!inCombatNow && state.pendingLevelUps > 0 && state.gameState === "playing" && state.victoryBannerTimer <= 1.2) {
    openLevelUpMenu();
  }
}
