import * as THREE from "three";
import { CONFIG, NIVELES, LEVELS, ARQUETIPOS, obtenerArquetipo } from "./datos.js";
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
  stage, camState, roomGroup, entityGroup, fxGroup, waterRipples
} from "./escena.js";
import {
  releaseParticleMesh, releaseRippleMesh, releaseProjectileMesh, releaseArrow3DMesh,
  releaseShockwaveEntry, releaseBossAoEEntry, spawnParticles, addFloatingText,
  spawnWaterOrAirRing, addPickupToRoom, breakCrate, playSoulsVictoryChord, openLevelUpMenu,
  spawnBossDeathAshAndLight, spawnBossExpandingShockwave, spawnBossAoE, createProjectileMesh
} from "./pools.js";
import { actualizarVisualPuertaSala3 } from "./biomas.js";
import { spawnSala2Enemies, setCompanion, advanceToNextLevel, enterRoom } from "./niveles.js";
import { isSprintHeld, getFreeAimAngle, getCameraMoveInput, computeBowAim3D } from "./controles.js";

// Fase 7A: resolución deslizante limpia (empuje fuera de AABB/círculo en 3 pasadas con margen de radio)
// para que Aragorn, compañeros y enemigos jamás atraviesen ni se enganchen en columnas, pedestales, barriles, cajas, rocas o vallas.
function resolverColisionesSolidasConProps(entity, room) {
  if (!entity || !room) return;
  resolveObstacles(entity, room);
  const bCols = room.biomeColliders;
  if (!bCols || bCols.length === 0) return;

  const r = Math.max(14, (entity.radius || 18) + 2);
  const ez = entity.z !== undefined ? entity.z : Math.max(WATER_Y - 0.14, getTerrainHeight2D(entity.x, entity.y));
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (let i = 0; i < bCols.length; i++) {
      const c = bCols[i];
      if (!c) continue;
      const topY = (c.baseY || 0) + (c.h3D !== undefined ? c.h3D : 6.0);
      if (ez >= topY - 0.30) continue; // Permite saltar sobre obstáculos bajos

      const minX = Math.min(c.x, c.x + c.w);
      const maxX = Math.max(c.x, c.x + c.w);
      const minY = Math.min(c.y, c.y + c.h);
      const maxY = Math.max(c.y, c.y + c.h);

      const closestX = Math.max(minX, Math.min(entity.x, maxX));
      const closestY = Math.max(minY, Math.min(entity.y, maxY));
      const dx = entity.x - closestX;
      const dy = entity.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq < r * r) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const overlap = r - dist + 0.5;
          entity.x += (dx / dist) * overlap;
          entity.y += (dy / dist) * overlap;
        } else {
          // Centro dentro del AABB: expulsa por el eje de menor penetración
          const dLeft = Math.abs(entity.x - minX);
          const dRight = Math.abs(maxX - entity.x);
          const dTop = Math.abs(entity.y - minY);
          const dBot = Math.abs(maxY - entity.y);
          const m = Math.min(dLeft, dRight, dTop, dBot);
          if (m === dLeft) entity.x = minX - r - 0.5;
          else if (m === dRight) entity.x = maxX + r + 0.5;
          else if (m === dTop) entity.y = minY - r - 0.5;
          else entity.y = maxY + r + 0.5;
        }
        pushed = true;
      }
    }
    if (!pushed) break;
  }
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
            spawnParticles(orc.x, orc.y, 9, ["#70cbff", "#ffe066", "#ffffff"]);
            addFloatingText(orc.x, orc.y, "¡Bloqueado!", "#9ed8ff", 14);
          }
          return false;
        }
      }
      if (orc.staggerTimer > 0 && source === "sword") {
        finalAmt = Math.round(amount * 2.15);
        orc.staggerTimer = 0;
        orc.poise = orc.maxPoise;
        riposte = true;
        isCrit = true;
      } else if (orc.staggerTimer <= 0) {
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

      orc.hp -= finalAmt;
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
          // Enemigos normales: animación de muerte (Morir_Orco.fbx), cuerpo en el suelo ~3.5 s y luego se libera.
          // Jefes, Olífantes (modelo estático) o modelos sin esqueleto: desaparecen como antes.
          const giMuerte = orc.mesh.userData && orc.mesh.userData.glbInst;
          const muerte = (!orc.isBoss && orc.role !== "mumakil" && giMuerte && giMuerte.mixer) ? iniciarMuerteEnemigo(giMuerte) : null;
          if (muerte) {
            orc.mesh.rotation.x = 0;
            corpses.push({ mesh: orc.mesh, gi: giMuerte, action: muerte.action, duracion: muerte.duracion, pausado: false, descanso: 3.5 });
          } else {
            entityGroup.remove(orc.mesh);
          }
        }
        const xpGain = orc.isBoss ? 95 : 25;
        state.orcsDefeated += 1;
        grantXp(xpGain);

        if (orc.isBoss) {
          spawnBossDeathAshAndLight(orc.x, orc.y);
          playSoulsVictoryChord();
          state.victoryBannerText = "ENEMIGO ABATIDO";
          state.victoryBannerTimer = 4.4;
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

    export function damageAragorn(amount, attackerOrc = null) {
      if (state.gameState !== "playing" || aragorn.invulnTimer > 0) return;

      // Esquiva rodando estilo Elden Ring (i-frames generosos al rodar a pie con Espacio)
      if (aragorn.dashTimer > 0) {
        addFloatingText(aragorn.x, aragorn.y, "¡Esquiva perfecta!", "#80ffdb", 14);
        spawnParticles(aragorn.x, aragorn.y, 8, ["#80ffdb", "#ffffff"]);
        aragorn.invulnTimer = 0.24;
        return;
      }
      if (aragorn.isBlocking && aragorn.weapon === "sword") {
        // PARRY PERFECTO si pulsas Clic Derecho justo antes del golpe
        if (aragorn.parryWindowTimer > 0) {
          spawnParticles(aragorn.x, aragorn.y, 20, ["#ffd966", "#ffffff", "#70cbff"]);
          addFloatingText(aragorn.x, aragorn.y, "¡PARRY PERFECTO!", "#ffd966", 17);
          aragorn.stamina = Math.min(aragorn.maxStamina, aragorn.stamina + 25);
          aragorn.invulnTimer = 0.35;
          if (attackerOrc) {
            attackerOrc.staggerTimer = attackerOrc.isBoss ? 1.8 : 2.1;
            attackerOrc.state = "walk";
            if (attackerOrc.isBoss) {
              attackerOrc.bossJumpZ = 0;
              attackerOrc.bossComboLeft = 0;
              attackerOrc.bossState = "recover";
              attackerOrc.bossTimer = 0.75;
            }
            const dx = attackerOrc.x - aragorn.x, dy = attackerOrc.y - aragorn.y;
            const d = Math.hypot(dx, dy) || 1;
            attackerOrc.knockbackVx = (dx / d) * 260;
            attackerOrc.knockbackVy = (dy / d) * 260;
          }
          return;
        }
        // Bloqueo normal consumiendo resistencia
        if (aragorn.stamina >= 14) {
          aragorn.stamina = Math.max(0, aragorn.stamina - 16);
          aragorn.staminaDelay = 0.65;
          spawnParticles(aragorn.x, aragorn.y, 12, ["#70cbff", "#ffe066", "#ffffff"]);
          addFloatingText(aragorn.x, aragorn.y, "Bloqueado", "#9ed8ff", 12);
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
      const finalDmg = Math.max(1, Math.round(amount * (1 - getDamageReduction())));
      aragorn.hp = Math.max(0, aragorn.hp - finalDmg);
      aragorn.invulnTimer = CONFIG.invulnDuration;
      spawnParticles(aragorn.x, aragorn.y, 10, ["#ff6b6b", "#ffd166"]);
      addFloatingText(aragorn.x, aragorn.y, `-${finalDmg}`, "#ff6b6b", 14);
      if (aragorn.hp <= 0) {
        state.gameState = "gameover";
        aragorn.isBlocking = false;
        aragorn.isChargingBow = false;
        aragorn.bowCharge = 0;
        if (document.pointerLockElement === stage) document.exitPointerLock();
      }
    }


    export function updateAragorn(dt) {
      const room = getCurrentRoom();

      // Validar objetivo fijado
      if (state.lockedTarget && (!room.orcs.includes(state.lockedTarget) || state.lockedTarget.hp <= 0)) {
        state.lockedTarget = null;
      }

      // Giro manual pausado y cómodo de cámara solo cuando tú pulsas ← → o Z / X
      if (keys.camLeft) camState.targetYaw -= 1.05 * dt;
      if (keys.camRight) camState.targetYaw += 1.05 * dt;

      if (aragorn.invulnTimer > 0) aragorn.invulnTimer = Math.max(0, aragorn.invulnTimer - dt);
      if (aragorn.parryWindowTimer > 0) aragorn.parryWindowTimer = Math.max(0, aragorn.parryWindowTimer - dt);
      if (aragorn.swordTimer > 0) aragorn.swordTimer = Math.max(0, aragorn.swordTimer - dt);
      if (aragorn.swordCooldownTimer > 0) aragorn.swordCooldownTimer = Math.max(0, aragorn.swordCooldownTimer - dt);
      if (aragorn.comboResetTimer > 0) aragorn.comboResetTimer = Math.max(0, aragorn.comboResetTimer - dt);
      if (aragorn.dashCooldownTimer > 0) aragorn.dashCooldownTimer = Math.max(0, aragorn.dashCooldownTimer - dt);
      if (aragorn.isChargingBow) aragorn.bowCharge = Math.min(getBowMaxCharge(), aragorn.bowCharge + dt);
      if (state.victoryBannerTimer > 0) state.victoryBannerTimer = Math.max(0, state.victoryBannerTimer - dt);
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
        for (let i = room.crates.length - 1; i >= 0; i--) {
          const c = room.crates[i];
          if (Math.hypot(c.x + c.w / 2 - aragorn.x, c.y + c.h / 2 - aragorn.y) < getSwordReach() + 20) breakCrate(room, i);
        }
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

      // Física vertical 3D sobre terreno ondulado + plataformas/ruinas/puentes
      const rawTerrY = getTerrainHeight2D(aragorn.x, aragorn.y);
      let supportZ = Math.max(WATER_Y - 0.16, rawTerrY);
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
        if (aragorn.z <= supportZ + 0.44) {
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

    export function updateCompanion(dt) {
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
                state.companion.attackCooldown = isGandalf ? 1.0 : 0.62;
                allyProjectiles.push({
                  x: state.companion.x + Math.cos(a) * 16, y: state.companion.y + Math.sin(a) * 16,
                  vx: Math.cos(a) * (isGandalf ? 580 : 790), vy: Math.sin(a) * (isGandalf ? 580 : 790),
                  damage: (isGandalf ? 34 : 22) + (aragorn.level - 1) * 3,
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
                state.companion.swingTimer = 0.2;
                state.companion.attackCooldown = state.companion.id === "gimli" ? 0.72 : 0.62;
                const idx = room.orcs.indexOf(nearest);
                const dead = damageOrc(nearest, (state.companion.id === "gimli" ? 32 : 24) + (aragorn.level - 1) * 4, nx, ny, 300, "sword", false);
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
      resolveObstacles(state.companion, room);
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
          if (Math.hypot(a.x - orc.x, a.y - orc.y) < orc.radius + 15) {
            const oy = Math.max(WATER_Y - 0.14, getTerrainHeight2D(orc.x, orc.y)) + (orc.bossJumpZ || 0);
            const enemyTop = oy + (orc.role === "mumakil" ? 6.0 : orc.role === "balrog" ? 5.2 : orc.role === "sauron" ? 5.1 : (orc.role === "troll" || orc.role === "brute" || orc.role === "cave_troll") ? 4.7 : (orc.role === "witch_king" || orc.role === "orthanc_specter" || orc.role === "lurtz") ? 3.85 : orc.role === "wraith" ? 3.25 : 2.75);
            if (a.y3 >= oy - 0.45 && a.y3 <= enemyTop + 0.65) {
              const l = Math.hypot(a.vx, a.vy) || 1;
              if (damageOrc(orc, a.damage, a.vx / l, a.vy / l, 185, "arrow", a.isCrit, a.isCrit ? 28 : 16)) room.orcs.splice(j, 1);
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
            const dmg = (p.style === "gandalf" && orc.isBoss) ? Math.round(p.damage * 1.25) : p.damage;
            if (damageOrc(orc, dmg, p.vx / l, p.vy / l, 160, "arrow", p.style === "gandalf")) room.orcs.splice(j, 1);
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

    // =========================================================================
    // MÁQUINA DE ESTADOS DE BOSSES ESTILO ELDEN RING (PERSEGUIR, PREPARAR, ATACAR, RECUPERARSE + FASE 2)
    // =========================================================================
    export function pickNextBossAttack(orc, dist, avoidRepeat = false) {
      const pool = dist <= orc.radius + 94
        ? ["heavy_slash", "heavy_slash", "jump_shockwave", "rush_charge"]
        : ["rush_charge", "rush_charge", "jump_shockwave", "heavy_slash"];
      const filtered = avoidRepeat ? pool.filter((a) => a !== orc.lastBossAttack) : pool;
      const list = filtered.length > 0 ? filtered : ["heavy_slash", "jump_shockwave", "rush_charge"];
      return list[Math.floor(Math.random() * list.length)];
    }

    export function startBossTelegraphedAttack(orc, target, atkType) {
      orc.bossState = "prepare";
      orc.bossAttackType = atkType;
      orc.lastBossAttack = atkType;
      orc.hasDealtDamage = false;
      orc.vx = 0;
      orc.vy = 0;
      orc.bossJumpZ = 0;

      const dx = target.x - orc.x;
      const dy = target.y - orc.y;
      const dist = Math.hypot(dx, dy) || 1;
      orc.facing = dx >= 0 ? 1 : -1;
      orc.bossAttackAngle = Math.atan2(dy, dx);

      if (atkType === "heavy_slash") {
        // Tajo pesado: levanta el arma durante 0.8 segundos con aviso visual brillante
        orc.bossTimer = 0.80;
        orc.bossMaxTimer = 0.80;
      } else if (atkType === "jump_shockwave") {
        // Golpe en salto / Onda expansiva: flexiona las piernas antes de saltar hacia Aragorn
        orc.bossTimer = 0.42;
        orc.bossMaxTimer = 0.42;
        orc.jumpStartX = orc.x;
        orc.jumpStartY = orc.y;
        const maxLeap = 240;
        const leapDist = Math.min(dist, maxLeap);
        let tx = orc.x + (dx / dist) * leapDist;
        let ty = orc.y + (dy / dist) * leapDist;
        // Mantiene el aterrizaje dentro de los muros de la Arena del Jefe (Zona 3)
        tx = Math.max(to2DX(-18.2), Math.min(to2DX(18.2), tx));
        ty = Math.max(to2DY(-70.2), Math.min(to2DY(-30.5), ty));
        orc.jumpTargetX = tx;
        orc.jumpTargetY = ty;
        spawnWaterOrAirRing(tx, ty, Math.max(WATER_Y + 0.06, getTerrainHeight2D(tx, ty)) + 0.08, 0xff5522, 2.5);
      } else {
        // Embestida rápida: se agacha un instante y fija línea recta hacia la posición de Aragorn
        orc.bossTimer = 0.45;
        orc.bossMaxTimer = 0.45;
        orc.chargeDirX = dx / dist;
        orc.chargeDirY = dy / dist;
        spawnParticles(orc.x, orc.y, 8, ["#ff9e3d", "#ffd166"]);
      }
    }

    export function updateEldenBossAI(orc, room, target, dx, dy, dist, dt) {
      // Transición dramática a FASE 2 al bajar del 50% de vida
      if (!orc.phaseTwoTriggered && orc.hp > 0 && orc.hp <= orc.maxHp * 0.5) {
        orc.phaseTwoTriggered = true;
        orc.phaseTwoActive = true;
        orc.speed = Math.round((orc.baseBossSpeed || orc.speed) * 1.20); // +20% velocidad de movimiento
        orc.bossState = "phase_transition";
        orc.bossTimer = 1.35;
        orc.bossMaxTimer = 1.35;
        orc.bossComboLeft = 0;
        orc.bossJumpZ = 0;
        orc.vx = 0;
        orc.vy = 0;
        // Onda expansiva visual de Fase 2 con empuje sin daño
        spawnBossExpandingShockwave(orc.x, orc.y, 265, 340, 0, true, 0xff551a);
        spawnParticles(orc.x, orc.y, 26, ["#ff3b1f", "#ff9e2c", "#ffd166", "#ffffff"]);
        triggerShake(10);
        addFloatingText(orc.x, orc.y, "¡FASE II!", "#ff6b35", 18);
        showBanner(
          `¡FASE II · ${orc.name.toUpperCase()}!`,
          "Su aura arde en fuego · Se mueve un 20% más rápido y encadena ataques dobles",
          2.7
        );
      }

      if (orc.bossState === "phase_transition") {
        orc.vx = 0;
        orc.vy = 0;
        orc.state = "windup";
        orc.bossTimer -= dt;
        if (Math.random() < dt * 18) {
          spawnParticles(orc.x, orc.y, 2, ["#ff4d1a", "#ffb703"]);
        }
        if (orc.bossTimer <= 0) {
          orc.bossComboLeft = 1; // Encadena 2 ataques seguidos nada más entrar en Fase 2
          startBossTelegraphedAttack(orc, target, pickNextBossAttack(orc, dist, false));
        }
        return;
      }

      if (orc.bossState === "chase") {
        orc.state = "walk";
        orc.chaseDuration = (orc.chaseDuration || 0) + dt;
        orc.vx = (dx / dist) * orc.speed;
        orc.vy = (dy / dist) * orc.speed;
        orc.walkCycle += dt * (orc.phaseTwoActive ? 12.5 : 10.2);

        const inMeleeRange = dist <= orc.radius + 88;
        const readyForMidRange = dist >= 145 && orc.chaseDuration >= (orc.phaseTwoActive ? 0.58 : 0.78);
        const maxChaseReached = orc.chaseDuration >= (orc.phaseTwoActive ? 1.35 : 1.75);

        if (inMeleeRange || readyForMidRange || maxChaseReached) {
          orc.chaseDuration = 0;
          orc.bossComboLeft = orc.phaseTwoActive ? 1 : 0; // En Fase 2 encadena 2 ataques seguidos
          const chosen = inMeleeRange
            ? (Math.random() < 0.64 ? "heavy_slash" : "jump_shockwave")
            : (Math.random() < 0.56 ? "rush_charge" : "jump_shockwave");
          startBossTelegraphedAttack(orc, target, chosen);
        }
        return;
      }

      if (orc.bossState === "prepare") {
        orc.state = "windup";
        orc.vx = 0;
        orc.vy = 0;
        orc.bossTimer -= dt;

        // Durante la primera mitad de la preparación sigue orientándose hacia Aragorn; en el último instante fija el ángulo para permitir esquivar
        if (orc.bossAttackType === "heavy_slash" && orc.bossTimer > 0.30) {
          orc.bossAttackAngle = Math.atan2(dy, dx);
        } else if (orc.bossAttackType === "rush_charge" && orc.bossTimer > 0.20) {
          orc.chargeDirX = dx / dist;
          orc.chargeDirY = dy / dist;
          orc.bossAttackAngle = Math.atan2(dy, dx);
        }

        if (orc.bossTimer <= 0) {
          orc.bossState = "attack";
          orc.hasDealtDamage = false;
          if (orc.bossAttackType === "heavy_slash") {
            orc.bossTimer = 0.30;
            orc.bossMaxTimer = 0.30;
            spawnParticles(orc.x + Math.cos(orc.bossAttackAngle) * 32, orc.y + Math.sin(orc.bossAttackAngle) * 32, 10, ["#ffd166", "#ff6b35", "#ffffff"]);
          } else if (orc.bossAttackType === "jump_shockwave") {
            orc.bossTimer = 0.58;
            orc.bossMaxTimer = 0.58;
            spawnParticles(orc.x, orc.y, 12, ["#d9c7a3", "#ff7b29"]);
          } else {
            // Embestida rápida
            orc.bossTimer = 0.48;
            orc.bossMaxTimer = 0.48;
            orc.bossAttackAngle = Math.atan2(orc.chargeDirY, orc.chargeDirX);
            spawnParticles(orc.x, orc.y, 12, ["#ff8822", "#ffd166", "#ffffff"]);
          }
        }
        return;
      }

      if (orc.bossState === "attack") {
        orc.state = "attack";
        orc.bossTimer -= dt;
        const progress = 1 - Math.max(0, orc.bossTimer) / Math.max(0.01, orc.bossMaxTimer);

        if (orc.bossAttackType === "heavy_slash") {
          // Avance corto durante el barrido pesado
          orc.vx = Math.cos(orc.bossAttackAngle) * (orc.speed * 0.75);
          orc.vy = Math.sin(orc.bossAttackAngle) * (orc.speed * 0.75);

          if (!orc.hasDealtDamage && progress >= 0.22 && progress <= 0.78) {
            const reach = orc.radius + 96;
            const tdx = target.x - orc.x;
            const tdy = target.y - orc.y;
            const tDist = Math.hypot(tdx, tdy);
            let angDiff = Math.atan2(tdy, tdx) - orc.bossAttackAngle;
            while (angDiff > Math.PI) angDiff -= Math.PI * 2;
            while (angDiff < -Math.PI) angDiff += Math.PI * 2;

            if (tDist <= reach && (Math.abs(angDiff) <= 1.38 || tDist <= orc.radius + 26)) {
              orc.hasDealtDamage = true;
              const heavyDmg = Math.round(orc.damage * 1.25);
              if (target === state.companion && state.companion) damageCompanion(heavyDmg, orc);
              else damageAragorn(heavyDmg, orc);
            }
          }
        } else if (orc.bossAttackType === "jump_shockwave") {
          // Trayectoria parabólica en el aire hasta caer con estrépito
          orc.vx = 0;
          orc.vy = 0;
          orc.x = orc.jumpStartX + (orc.jumpTargetX - orc.jumpStartX) * Math.min(1, progress);
          orc.y = orc.jumpStartY + (orc.jumpTargetY - orc.jumpStartY) * Math.min(1, progress);
          orc.bossJumpZ = Math.sin(Math.min(1, progress) * Math.PI) * 3.45;
        } else {
          // Embestida rápida en línea recta hacia la posición de Aragorn
          const chargeSpd = Math.max(545, orc.speed * 3.35);
          orc.vx = orc.chargeDirX * chargeSpd;
          orc.vy = orc.chargeDirY * chargeSpd;
          orc.walkCycle += dt * 20;
          if (Math.random() < dt * 26) {
            spawnParticles(orc.x, orc.y, 2, orc.phaseTwoActive ? ["#ff4d1a", "#ffd166"] : ["#d8c9a8", "#ff9e3d"]);
          }
          if (!orc.hasDealtDamage) {
            const tDist = Math.hypot(target.x - orc.x, target.y - orc.y);
            if (tDist <= orc.radius + target.radius + 14) {
              orc.hasDealtDamage = true;
              const rushDmg = Math.round(orc.damage * 1.15);
              if (target === state.companion && state.companion) damageCompanion(rushDmg, orc);
              else damageAragorn(rushDmg, orc);
            }
          }
        }

        if (orc.bossTimer <= 0) {
          if (orc.bossAttackType === "jump_shockwave") {
            orc.bossJumpZ = 0;
            triggerShake(10);
            spawnParticles(orc.x, orc.y, 20, ["#ff4d1a", "#ff9e2c", "#ffd166"]);
            // Golpe directo solo si Aragorn está justo debajo del aterrizaje
            if (Math.hypot(aragorn.x - orc.x, aragorn.y - orc.y) <= orc.radius + 26) {
              const airH = aragorn.z - (aragorn.groundZ || 0);
              if (airH <= 0.56) damageAragorn(Math.round(orc.damage * 1.2), orc);
            }
            // Anillo rojo/naranja expansivo que hay que esquivar rodando o saltando
            spawnBossExpandingShockwave(
              orc.x,
              orc.y,
              orc.phaseTwoActive ? 275 : 245,
              orc.phaseTwoActive ? 285 : 255,
              Math.round(orc.damage * 1.1),
              false,
              0xff3b1a
            );
          }

          orc.bossJumpZ = 0;
          orc.vx = 0;
          orc.vy = 0;

          if (orc.bossComboLeft > 0) {
            // Fase 2: encadena un segundo ataque seguido antes de abrir la ventana de recuperación
            orc.bossComboLeft -= 1;
            const nextDist = Math.hypot(target.x - orc.x, target.y - orc.y) || 1;
            startBossTelegraphedAttack(orc, target, pickNextBossAttack(orc, nextDist, true));
          } else {
            // Ventana clara de recuperación (1.0 a 1.5 segundos) para que Aragorn pueda contraatacar
            orc.bossState = "recover";
            orc.state = "cooldown";
            orc.bossTimer = 1.05 + Math.random() * 0.45;
            orc.bossMaxTimer = orc.bossTimer;
          }
        }
        return;
      }

      // Estado "recover" (1.0 a 1.5 segundos de respiro tras atacar)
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
    // FASE 2A · ARQUETIPOS DE ENEMIGO (Escudero, Lancero; Arquero y Bruto usan la IA existente)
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

    // Gira el cono de guardia/embestida hacia Aragorn con velocidad limitada y refleja ese giro en el modelo 3D
    function girarArquetipo(orc, angObjetivo, velGiro, dt) {
      const diff = normalizarAngulo(angObjetivo - orc.guardAngle);
      const paso = velGiro * dt;
      orc.guardAngle += Math.max(-paso, Math.min(paso, diff));
      const gi = glbDe(orc);
      if (gi && gi.root) {
        // render3d orienta el modelo siempre hacia Aragorn; este desfase muestra hacia dónde mira realmente su guardia/lanza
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
        const r = reproducirClipEnemigo(gi, cfg.clips.ataque, cfg.ataque.velAnim);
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
        // Contraataque inmediato tras absorber un golpe frontal
        if (orc.contraDelay > 0) {
          orc.contraDelay -= dt;
          if (orc.contraDelay <= 0 && dist <= cfg.ataque.alcance + 30) { iniciarGolpe(); return; }
        }
        if (dist > cfg.ataque.alcance + 14) {
          // Avanza con el escudo en alto hasta tenerlo a tiro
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
        // "walk": se acerca; al llegar a distancia de guardia alza el escudo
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
        // Aviso corto: se detiene, alza la lanza y destella en rojo antes de la embestida
        orc.vx = 0; orc.vy = 0;
        orc.stateTimer -= dt;
        if (orc.stateTimer > 0.14) girarArquetipo(orc, angObj, 2.4, dt); // los últimos instantes la dirección queda fijada (se puede esquivar)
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
          // Rodea a Aragorn mientras espera a que se recargue la embestida
          const sgn = (orc.campId || 0) % 2 === 0 ? 1 : -1;
          orc.vx = (-dy / dist) * orc.speed * 0.5 * sgn + (dx / dist) * (dist < 180 ? -0.3 : 0.1) * orc.speed;
          orc.vy = (dx / dist) * orc.speed * 0.5 * sgn + (dy / dist) * (dist < 180 ? -0.3 : 0.1) * orc.speed;
          orc.walkCycle += dt * 8;
        }
      }
    }

    export function updateOrcs(dt) {
      const room = getCurrentRoom();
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
              const poiseDmg = aragorn.isHeavyAttack ? 52 : (aragorn.comboStep === 3 ? 32 : 18);
              const kbForce = aragorn.isHeavyAttack ? CONFIG.swordKnockback * 1.45 : CONFIG.swordKnockback;
              if (damageOrc(orc, dmg, nx, ny, kbForce, "sword", aragorn.isHeavyAttack, poiseDmg)) { room.orcs.splice(i, 1); continue; }
            }
          }
        }

        // Si el enemigo está aturdido (Postura rota o Parry), no puede atacar ni moverse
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

        // Detección por salas cerradas: cada enemigo solo combate en su propia sala activa
        // FASE 2A: arquetipo (Escudero, Lancero, Arquero, Bruto) y activación de IA/animaciones por radio
        if (!orc._arquetipoInit) inicializarArquetipoEnemigo(orc);
        if (orc.arquetipo) {
          if (!orc.arquetipoListo && equiparArquetipoEnemigo(orc)) orc.arquetipoListo = true;
          const activa = Math.hypot(aragorn.x - orc.x, aragorn.y - orc.y) <= ARQUETIPOS[orc.arquetipo].radioActivacion;
          establecerActivacionEnemigo(orc, activa);
          if (!activa) {
            orc.vx = 0; orc.vy = 0;
            orc.guardiaActiva = false;
            continue;
          }
        }

        if ((orc.isBoss || orc.campId === 99) && !room.fogGateCrossed) {
          orc.aggroed = false;
          orc.vx = 0;
          orc.vy = 0;
          continue;
        }
        const heroWZ = to3DZ(aragorn.y);
        const heroRoomNum = room.fogGateCrossed || heroWZ < -26.2 ? 3 : (heroWZ > 32.0 ? 1 : 2);
        const orcInDifferentRoom = (orc.roomStage || 2) !== heroRoomNum;
        if (orcInDifferentRoom && !orc.isBoss) {
          orc.aggroed = false;
        }
        const aggroRange = orc.isBoss ? 900 : (orc.roomStage === 1 ? 455 : 530);
        if (!orc.aggroed && dist < aggroRange && !orcInDifferentRoom) {
          orc.aggroed = true;
          for (const mate of room.orcs) {
            if (mate.campId === orc.campId && mate.roomStage === orc.roomStage) mate.aggroed = true;
          }
        }
        if (!orc.aggroed) {
          // Patrulla tranquila alrededor de su puesto en la sala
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
          if (orc.roomStage === 1) {
            orc.y = Math.max(to2DY(33.6), Math.min(to2DY(70.5), orc.y));
          } else if (orc.roomStage === 2) {
            orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(30.4), orc.y));
          }
          resolveObstacles(orc, room);
          continue;
        }
        orc.facing = dx >= 0 ? 1 : -1;

        if (orc.isBoss) {
          // IA de Boss estilo Elden Ring con máquina de estados (perseguir, preparar, atacar, recuperarse y Fase 2 al 50%)
          updateEldenBossAI(orc, room, target, dx, dy, dist, dt);
        } else if (orc.role === "wraith") {
          orc.specialCooldown -= dt;
          if (orc.specialCooldown <= 0) {
            orc.specialCooldown = 2.9 + Math.random() * 0.9;
            const ba = Math.atan2(dy, dx);
            spawnEnemyShot(orc.x, orc.y, Math.cos(ba) * 445, Math.sin(ba) * 445, Math.round(orc.damage * 0.7), "wraith");
          }
        }

        if (!orc.isBoss && (orc.arquetipo === "escudero" || orc.arquetipo === "lancero")) {
          if (orc.arquetipo === "escudero") iaEscudero(orc, target, dx, dy, dist, dt);
          else iaLancero(orc, target, dx, dy, dist, dt);
        } else if (!orc.isBoss && orc.role === "archer") {
          const giArch = glbDe(orc);
          const onHighGround = (orc.z || 0) > 1.4;
          orc.shootCooldown -= dt;
          if (orc.shootRecoilTimer > 0) orc.shootRecoilTimer = Math.max(0, orc.shootRecoilTimer - dt);

          // Mantiene distancia (o conserva su posición elevada en Terraza Alta sin caerse del balcón)
          if (onHighGround) {
            orc.vx = 0; orc.vy = 0;
          } else if (dist > 370) {
            orc.vx = (dx / dist) * orc.speed; orc.vy = (dy / dist) * orc.speed; orc.walkCycle += dt * 9;
          } else if (dist < 185) {
            orc.vx = -(dx / dist) * orc.speed * 0.8; orc.vy = -(dy / dist) * orc.speed * 0.8; orc.walkCycle += dt * 8;
          } else {
            orc.vx = 0; orc.vy = 0;
          }

          // Animaciones reales de arquero: tensar antes de disparar -> disparo -> guardia/idle
          if (orc.shootCooldown <= 0.65 && orc.shootCooldown > 0 && !orc._bowDrawing) {
            orc._bowDrawing = true;
            reproducirClipEnemigo(giArch, "arcoTensar", 1.15, false);
          }
          if (orc.shootCooldown <= 0) {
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
          // Olifante (modelos/Olifante.glb): avance implacable + embestida frontal periódica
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
              // Navegación por rampas en Minas Tirith: si el Troll y el jugador están a distinta altura
              // (Terraza Alta Oeste vs Patio Bajo Este), busca la rampa más cercana (o el atajo si está abierto)
              let moveDx = dx, moveDy = dy, moveDist = dist;
              if (state.activeBiomeType === "minas_tirith" && orc.roomStage === 2) {
                const orcWX = to3DX(orc.x), orcWZ = to3DZ(orc.y);
                const tgtWX = to3DX(target.x), tgtWZ = to3DZ(target.y);
                const orcOnTerrace = orcWX < -5.8 && orcWZ > -14.5 && orcWZ < 18.0;
                const tgtOnTerrace = tgtWX < -5.8 && tgtWZ > -14.5 && tgtWZ < 18.0;
                if (orcOnTerrace !== tgtOnTerrace) {
                  const waypoints = [
                    { wx: -14.8, wz: 25.5 },  // Boca Rampa Sur
                    { wx: -14.8, wz: -20.5 }  // Boca Rampa Norte
                  ];
                  if (room.shortcutOpened) waypoints.push({ wx: -5.8, wz: 8.7 }); // Portón de atajo abierto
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

              // Sincronización exacta del ataque del Troll/Bruto con su AnimationAction + golpe en área (AoE) con aviso en el suelo
              const gi = orc.mesh && orc.mesh.userData && orc.mesh.userData.glbInst;
              const clipDur = (gi && gi.mainClipDuration > 0.2) ? gi.mainClipDuration : 1.1;
              if (orc.specialCooldown > 0) orc.specialCooldown -= dt;
              if (orc.state === "walk") {
                const mismoNivel = Math.abs((orc.z || 0) - (target.z || 0)) < 1.35;
                if (orc.specialCooldown <= 0 && dist <= atkRange + 54 && mismoNivel) {
                  // Golpe pesado en área (AoE) con círculo de aviso en el suelo antes del impacto
                  orc.specialCooldown = 5.2 + Math.random() * 1.6;
                  orc.state = "attack";
                  orc.attackElapsed = 0;
                  orc.attackClipDur = clipDur;
                  orc.hasDealtDamage = true; // El daño lo aplica el círculo AoE al detonar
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
                // Frame de impacto real (~48%-55% del clip de ataque)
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
                orc.stateTimer = isFastMelee ? CONFIG.orcWindupTime * 0.65 : CONFIG.orcWindupTime;
                orc.vx = 0; orc.vy = 0;
              } else {
                orc.vx = (dx / dist) * orc.speed; orc.vy = (dy / dist) * orc.speed;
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
              if (orc.stateTimer <= 0) { orc.state = "cooldown"; orc.stateTimer = isFastMelee ? CONFIG.orcAttackCooldown * 0.72 : CONFIG.orcAttackCooldown; }
            } else {
              orc.stateTimer -= dt;
              if (orc.stateTimer <= 0) orc.state = "walk";
            }
          }
        }

        // Fase 5 + Fase 6: movimiento en sub-pasos separados X/Y y registro de desplazamiento real por frame (moveSpeedReal)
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
        if (orc.isBoss || orc.campId === 99 || orc.roomStage === 3) {
          // Mantiene al Jefe dentro de los muros de la Sala 3 (Arena del Jefe)
          orc.x = Math.max(to2DX(-20.2), Math.min(to2DX(20.2), orc.x));
          orc.y = Math.max(to2DY(-71.5), Math.min(to2DY(-28.4), orc.y));
        } else if (orc.roomStage === 1) {
          // Mantiene a los enemigos de vanguardia dentro de la Sala 1
          orc.y = Math.max(to2DY(33.6), Math.min(to2DY(70.5), orc.y));
        } else {
          // Mantiene a los enemigos de emboscada dentro de la Sala 2
          orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(30.4), orc.y));
        }
        resolverColisionesSolidasConProps(orc, room);
        orc.z = getTerrainHeight2D(orc.x, orc.y);
      }

      // 1. DESBLOQUEO DE SALA 1 -> SALA 2: Al caer el último enemigo de la Sala 1, la barrera se disuelve y se generan los enemigos de la Sala 2
      if (!room.room1Cleared) {
        const aliveStage1 = room.orcs.filter((o) => o.roomStage === 1 && o.hp > 0).length;
        if (aliveStage1 === 0) {
          room.room1Cleared = true;
          room.currentStage = 2;
          if (state.roomGate1Mesh) state.roomGate1Mesh.visible = false;
          if (room.biomeColliders) {
            room.biomeColliders = room.biomeColliders.filter((c) => !c.isRoom1Barrier);
          }
          const gx = to2DX(0), gy = to2DY(32.0);
          const gh = Math.max(WATER_Y, getTerrainHeight3D(0, 32.0));
          spawnWaterOrAirRing(gx, gy, gh + 0.14, 0xffe07d, 4.0);
          spawnParticles(gx, gy, 24, ["#ffe066", "#ff9e5e", "#ffffff"]);
          showBanner("¡ZONA DESPEJADA! El camino está abierto", "La barrera de la Sala 1 se ha disuelto · Avanza a la Sala 2", 2.0);
          spawnSala2Enemies(room, getCurrentLevel());
        }
      }

      // 2. DESBLOQUEO DE SALA 2 -> SALA 3: Al caer el último enemigo de la Sala 2, se abren ambas barreras (trasera y Puerta de Niebla dorada)
      if (room.room1Cleared && room.room2Spawned && !room.room2Cleared) {
        const aliveStage2 = room.orcs.filter((o) => o.roomStage === 2 && o.hp > 0).length;
        if (aliveStage2 === 0) {
          room.room2Cleared = true;
          room.room2RearLocked = false;
          if (state.roomGate1Mesh) state.roomGate1Mesh.visible = false;
          actualizarVisualPuertaSala3(room);
          const fgx = to2DX(0), fgy = to2DY(-26.0);
          const fgh = Math.max(WATER_Y, getTerrainHeight3D(0, -26.0));
          spawnWaterOrAirRing(fgx, fgy, fgh + 0.14, 0xffe07d, 4.2);
          spawnParticles(fgx, fgy, 26, ["#ffe066", "#fff3bf", "#ffffff"]);
          showBanner("¡ZONA DESPEJADA! El camino está abierto", "La Puerta de Niebla dorada ya permite entrar al Jefe [E / Botón A]", 2.0);
        }
      }

      const activeBosses = room.orcs.filter((o) => o.isBoss && o.hp > 0);

      // 3. VICTORIA CONTRA EL BOSS EN LA SALA 3 (si es Sauron en el Nivel 5, salta la pantalla de Victoria Final)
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
        // Limpia ondas o peligros residuales del jefe derrotado devolviéndolos al pool y hace brotar luz dorada en la nueva Gracia
        for (const hz of bossHazards) releaseBossAoEEntry(hz.poolEntry || hz);
        bossHazards.length = 0;
        for (const sw of bossShockwaves) releaseShockwaveEntry(sw);
        bossShockwaves.length = 0;
        const pgy = Math.max(WATER_Y, getTerrainHeight2D(room.portalPos.x, room.portalPos.y));
        spawnWaterOrAirRing(room.portalPos.x, room.portalPos.y, pgy + 0.14, 0xffe07d, 4.2);
        spawnParticles(room.portalPos.x, room.portalPos.y, 26, ["#ffe066", "#fff4c2", "#ffffff"]);

        if (state.currentLevelIndex === NIVELES.length - 1) {
          // Nivel 5 completado: al caer Sauron, salta automáticamente la pantalla de Victoria Final tras el destello de "ENEMIGO ABATIDO"
          state.finalVictoryTimer = 2.4;
        }
      }

      // El menú de mejora espera a que termine el momento épico de "ENEMIGO ABATIDO" y no haya combate activo
      const inCombatNow = room.orcs.some((o) => o.aggroed && Math.hypot(o.x - aragorn.x, o.y - aragorn.y) < 760);
      if (!inCombatNow && state.pendingLevelUps > 0 && state.gameState === "playing" && state.victoryBannerTimer <= 1.2) {
        openLevelUpMenu();
      }
    }

    // Cadáveres: reproduce la caída una vez, congela el AnimationMixer al terminar, deja el cuerpo ~3.5 s y lo libera (FPS altos)
    export function updateCorpses(dt) {
      for (let i = corpses.length - 1; i >= 0; i--) {
        const c = corpses[i];
        if (!c.pausado) {
          c.gi.mixer.update(dt);
          if (c.action.time >= c.duracion - 0.03) {
            c.pausado = true;
            c.action.paused = true;
          }
          continue;
        }
        c.descanso -= dt;
        if (c.descanso < 0.8) c.mesh.position.y -= dt * 1.3; // se hunde suavemente en el suelo antes de desaparecer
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

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.timer -= dt;
        p.vy -= (p.grav !== undefined ? p.grav : 14) * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max((p.baseH || 0) + 0.08, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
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

