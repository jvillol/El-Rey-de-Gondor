import { CONFIG, NIVELES, LEVELS, obtenerRangoPerfecto, detectarZonaActual } from "./datos.js";
import {
  state, aragorn, mouse, gpState, effects,
  getCurrentLevel, getCurrentRoom, getBowMaxCharge, getDamageReduction,
  getLevelUpCardRects, getShopCardRects, shopContinueButton, restartButton
} from "./estado.js";
import {
  ctx, to3DX, to3DZ, to2DX, to2DY, WATER_Y, biomeHasFluidPlane, getTerrainHeight3D, getTerrainHeight2D,
  camState, project3DToScreen
} from "./escena.js";
import {
  getCurrentZoneInfo, isNearGrace, isNearLockedRoom1Gate, isNearLockedFogGate,
  isNearFogGate, computeBowAim3D, getTitleStartButtonRect, getPauseMenuRects
} from "./controles.js";
import { contarEnemigosRestantesNivel } from "./niveles.js";
import { obtenerAlturaSuelo2D } from "./colisiones.js";

    export function drawMinimap() {
      const room = getCurrentRoom();
      const restantes = contarEnemigosRestantesNivel(room);
      const modoRezagados = Boolean(room && !room.bossDefeated && restantes > 0 && restantes <= 5);
      if (!aragorn.hasMinimap && !modoRezagados) return;
      const mapW = 186, mapH = 198, mapX = CONFIG.width - mapW - 14, mapY = 78;

      ctx.save();
      ctx.fillStyle = "rgba(12, 16, 14, 0.86)";
      ctx.fillRect(mapX, mapY, mapW, mapH);
      ctx.strokeStyle = "rgba(226, 207, 162, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(mapX, mapY, mapW, mapH);

      const mx = (wx) => mapX + 10 + (wx / CONFIG.worldWidth) * (mapW - 20);
      const my = (wy) => mapY + 10 + (wy / CONFIG.worldHeight) * (mapH - 20);

      // Detalle ambiental y trazado del bioma en el minimapa
      if (state.activeBiomeType === "minas_tirith") {
        // Fase 18B · Trazado bifurcado de las 7 zonas de Minas Tirith (Ruta Oeste, Ruta Este, Plaza de la Fuente, Atalaya y Ciudadela)
        const fillRectW = (x1, z1, x2, z2, col) => {
          const rx1 = mx(to2DX(x1)), ry1 = my(to2DY(z1));
          const rx2 = mx(to2DX(x2)), ry2 = my(to2DY(z2));
          ctx.fillStyle = col;
          ctx.fillRect(Math.min(rx1, rx2), Math.min(ry1, ry2), Math.abs(rx2 - rx1), Math.abs(ry2 - ry1));
        };
        // 1) Puerta del Primer Círculo (Plaza Baja)
        fillRectW(-23, 58, 23, 82, "rgba(225, 222, 212, 0.22)");
        // 2) Callejuela de los Artesanos (Ruta Oeste) + Plazoleta lateral
        fillRectW(-22, 28, -8, 58, "rgba(210, 205, 192, 0.24)");
        fillRectW(-34, 38, -22, 48, "rgba(255, 217, 102, 0.22)");
        // 3) Adarve de la Muralla Exterior (Ruta Este)
        fillRectW(8, 28, 23, 58, "rgba(218, 224, 232, 0.24)");
        // 4) Plaza de la Fuente y los Cuarteles
        fillRectW(-22, 2, 23, 28, "rgba(225, 222, 212, 0.26)");
        // Fuente central azul
        ctx.fillStyle = "rgba(96, 188, 255, 0.78)";
        ctx.beginPath(); ctx.arc(mx(to2DX(0)), my(to2DY(18)), 3.2, 0, Math.PI * 2); ctx.fill();
        // 5) Atalaya del Baluarte (Mirador Oeste elevado) + Rampa
        fillRectW(-31, 11, -22, 19, "rgba(214, 190, 140, 0.34)");
        fillRectW(-55, 4, -31, 26, "rgba(235, 210, 145, 0.28)");
        // 6) Gran Avenida Escalonada
        fillRectW(-8, -26, 8, 2, "rgba(235, 230, 218, 0.30)");
        // 7) Plaza de la Ciudadela y el Árbol Blanco
        fillRectW(-24, -74, 24, -26, "rgba(238, 236, 230, 0.28)");
        // Árbol Blanco
        ctx.fillStyle = "#e6f2ff";
        ctx.beginPath(); ctx.arc(mx(to2DX(0)), my(to2DY(-68)), 2.8, 0, Math.PI * 2); ctx.fill();
        // Cofres opcionales en minimapa
        if (room.extraChests) {
          for (const ch of room.extraChests) {
            if (ch.opened) continue;
            ctx.fillStyle = "#ffd700";
            ctx.fillRect(mx(ch.x) - 2.5, my(ch.y) - 2.5, 5, 5);
          }
        }
      } else if (biomeHasFluidPlane()) {
        ctx.fillStyle = "rgba(230, 80, 20, 0.38)";
        ctx.fillRect(mapX + 10, my(to2DY(14)), mapW - 20, 18);
      } else if (state.activeBiomeType === "moria") {
        ctx.fillStyle = "rgba(255, 110, 30, 0.25)";
        ctx.fillRect(mx(to2DX(-8)), mapY + 18, 4, mapH - 36);
        ctx.fillRect(mx(to2DX(7)), mapY + 18, 4, mapH - 36);
      }

      // Umbral de la Puerta de Niebla del Jefe en el minimapa (ámbar-rojizo sellado, dorado abierto)
      const div2Y = my(to2DY(-26));
      if (!room.bossDefeated) {
        ctx.strokeStyle = room.room2Cleared ? "#ffe066" : "#ff6b4a";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(mx(to2DX(-4.4)), div2Y);
        ctx.lineTo(mx(to2DX(4.4)), div2Y);
        ctx.stroke();
      }

      // Punto de Gracia en Zona 1 + Hoguera intermedia + Atajos desbloqueables
      if (room.shrinePos) {
        ctx.fillStyle = "#ffe066";
        ctx.beginPath(); ctx.arc(mx(room.shrinePos.x), my(room.shrinePos.y), 4.2, 0, Math.PI * 2); ctx.fill();
      }
      if (room.midGracePos) {
        ctx.fillStyle = room.midGraceActivated ? "#80ffdb" : "#ff9e2c";
        ctx.beginPath(); ctx.arc(mx(room.midGracePos.x), my(room.midGracePos.y), 4.0, 0, Math.PI * 2); ctx.fill();
      }
      if (room.shortcuts) {
        for (const sc of room.shortcuts) {
          ctx.fillStyle = sc.opened ? "#63e6be" : "#ff922b";
          ctx.fillRect(mx(sc.x) - 3.5, my(sc.y) - 2, 7, 4);
        }
      }
      // Marcador central de la Arena del Jefe en Zona 3
      if (room.bossMarkerPos && room.orcs.every((o) => !o.isBoss)) {
        ctx.strokeStyle = "#ff9e3d";
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(mx(room.bossMarkerPos.x), my(room.bossMarkerPos.y), 4.5, 0, Math.PI * 2); ctx.stroke();
      }
      // Enemigos y Jefe (Fase 23B: pulso rojo brillante en minimapa cuando quedan <= 5 rezagados)
      const pulseWave = (state.worldTime * 2.4) % 1;
      for (const o of room.orcs) {
        if (!o || o.hp <= 0) continue;
        const oxm = mx(o.x), oym = my(o.y);
        if (!o.isBoss && modoRezagados) {
          ctx.strokeStyle = `rgba(255, 48, 48, ${(1 - pulseWave) * 0.92})`;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(oxm, oym, 3.8 + pulseWave * 7.2, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = "#ff2a2a";
          ctx.beginPath(); ctx.arc(oxm, oym, 3.6, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = o.isBoss ? "#ff4747" : "#c96a4b";
          ctx.beginPath(); ctx.arc(oxm, oym, o.isBoss ? 4.8 : 2.4, 0, Math.PI * 2); ctx.fill();
        }
      }
      // Portal activo
      if (room.portalActive) {
        ctx.fillStyle = "#70e8ff";
        ctx.beginPath(); ctx.arc(mx(room.portalPos.x), my(room.portalPos.y), 5, 0, Math.PI * 2); ctx.fill();
      }
      // Posición de Aragorn
      ctx.fillStyle = "#8ce99a";
      ctx.beginPath(); ctx.arc(mx(aragorn.x), my(aragorn.y), 4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    export function drawHUD() {
      ctx.clearRect(0, 0, CONFIG.width, CONFIG.height);

      // Fase 18A · Pantalla de Inicio con precarga real antes de mostrar el HUD de combate
      if (state.gameState === "TITLE") {
        drawTitleScreen();
        return;
      }

      // Barras de vida 2D proyectadas sobre enemigos cercanos, acompañante, Lock-On y textos flotantes
      const room = getCurrentRoom();
      for (const orc of room.orcs) {
        if (!orc.mesh || !orc.mesh.visible) continue; // Fase 25A · Si el enemigo está oculto (>68m), jamás dibuja su barra flotando
        const dHero = Math.hypot(orc.x - aragorn.x, orc.y - aragorn.y);
        if (dHero > 1700 && state.lockedTarget !== orc) continue;
        // Fase 23C · Usa la altura real 3D sobre walkableSurface (orc.z, ej. y=4.5 en Ciudadela) en vez de getTerrainHeight2D (=0)
        const oy = (orc.z !== undefined ? orc.z : obtenerAlturaSuelo2D(orc.x, orc.y, 0, room)) + (orc.bossJumpZ || 0);
        const h = orc.role === "balrog" ? 5.2 : orc.role === "sauron" ? 5.0 : (orc.role === "troll" || orc.role === "brute" || orc.role === "cave_troll") ? 4.8 : (orc.role === "witch_king" || orc.role === "orthanc_specter" || orc.role === "lurtz") ? 3.5 : orc.role === "wraith" ? 3.1 : 2.7;
        const sp = project3DToScreen(to3DX(orc.x), oy + h, to3DZ(orc.y));
        if (sp.visible) {
          // Los enemigos comunes muestran su barra encima; el Jefe usa la gran barra épica inferior estilo Elden Ring
          if (!orc.isBoss) {
            const bw = 44;
            ctx.fillStyle = "rgba(10, 12, 16, 0.86)";
            ctx.fillRect(sp.x - bw / 2 - 1, sp.y - 4, bw + 2, 7);
            ctx.fillStyle = orc.staggerTimer > 0 ? "#ffd966" : "#b83227";
            ctx.fillRect(sp.x - bw / 2, sp.y - 3, bw * Math.max(0, orc.hp / orc.maxHp), 5);
            // Fase 10B · Barra fina de postura amarilla/ámbar bajo la vida de élites y escuderos
            const esEliteOEscudero = orc.arquetipo === "escudero" || orc.role === "troll" || orc.role === "brute" || orc.role === "mumakil" || orc.role === "black_guard";
            if (esEliteOEscudero && orc.maxPoise > 0) {
              const poiseDmgFrac = Math.max(0, Math.min(1, 1 - (orc.poise || 0) / orc.maxPoise));
              ctx.fillStyle = "rgba(12, 12, 14, 0.82)";
              ctx.fillRect(sp.x - bw / 2 - 1, sp.y + 4, bw + 2, 4);
              ctx.fillStyle = poiseDmgFrac > 0.75 ? "#fff08a" : "#f0a829";
              ctx.fillRect(sp.x - bw / 2, sp.y + 4.5, bw * poiseDmgFrac, 3);
            }
          }
          if (orc.staggerTimer > 0) {
            ctx.font = "700 11px 'Segoe UI', sans-serif";
            ctx.textAlign = "center";
            ctx.fillStyle = "#ffd966";
            ctx.fillText("¡ATURDIDO! (CRÍTICO)", sp.x, sp.y - 9);
          }
        }

        // Retícula icónica de Lock-On estilo Elden Ring centrada en el pecho/torso real (baseY + h * 0.58)
        if (state.lockedTarget === orc) {
          const lp = project3DToScreen(to3DX(orc.x), oy + h * 0.58, to3DZ(orc.y));
          if (lp.visible) {
            ctx.save();
            ctx.strokeStyle = "rgba(255, 240, 195, 0.92)";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(lp.x, lp.y, 14, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(lp.x, lp.y, 4.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // Mira de precisión 3D para el Arco: centrada en pantalla con mando, Pointer Lock o al tensar (ignora cursor antiguo)
      if (aragorn.weapon === "bow" && state.gameState === "playing") {
        const chargeRatio = aragorn.isChargingBow ? Math.min(aragorn.bowCharge / getBowMaxCharge(), 1) : 0;
        const aimInfo = computeBowAim3D(aragorn.isChargingBow ? chargeRatio : 0.75);
        const usarCentroMira = Boolean(camState.pointerLocked || gpState.connected || aragorn.isChargingBow || aragorn.isAimingBow);
        const cx = usarCentroMira ? CONFIG.width / 2 : (mouse.screenX || CONFIG.width / 2);
        const cy = usarCentroMira ? CONFIG.height / 2 : (mouse.screenY || CONFIG.height / 2);
        const hasTarget = Boolean(aimInfo.targetOrc);
        const isCritReady = aragorn.isChargingBow && chargeRatio >= 0.88;

        ctx.save();

        // Guía de trayectoria balística 3D proyectada cuando estás tensando el arco o haciendo zoom con clic derecho
        if ((aragorn.isChargingBow || aragorn.isAimingBow) && aragorn.arrows > 0) {
          const steps = 14;
          const pts = [];
          for (let s = 1; s <= steps; s++) {
            const t = (aimInfo.flightT * s) / steps;
            const px3 = aimInfo.muzzleX + aimInfo.vx3 * t;
            const py3 = aimInfo.muzzleY + aimInfo.vy3 * t - 0.5 * aimInfo.grav3D * t * t;
            const pz3 = aimInfo.muzzleZ + aimInfo.vz3 * t;
            const sp = project3DToScreen(px3, py3, pz3);
            if (sp.visible) pts.push(sp);
          }
          if (pts.length >= 2) {
            ctx.strokeStyle = isCritReady ? "rgba(255, 232, 120, 0.72)" : (hasTarget ? "rgba(255, 130, 110, 0.62)" : "rgba(235, 242, 250, 0.45)");
            ctx.lineWidth = isCritReady ? 2.2 : 1.6;
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
            ctx.stroke();
            ctx.setLineDash([]);

            // Anillo de impacto en el punto 3D exacto donde caerá la flecha
            const endSp = pts[pts.length - 1];
            ctx.strokeStyle = hasTarget ? "#ff6b5b" : (isCritReady ? "#ffe066" : "rgba(255, 240, 195, 0.75)");
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(endSp.x, endSp.y, hasTarget ? 8 : 5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        // Punto central de puntería + cruceta dinámica que se cierra al tensar
        const spread = aragorn.isChargingBow ? Math.max(5, 18 - chargeRatio * 13) : (aragorn.isAimingBow ? 9 : 14);
        const mainCol = hasTarget ? "#ff7666" : (isCritReady ? "#ffe680" : (aragorn.isChargingBow ? "#ffd166" : "rgba(238, 244, 252, 0.85)"));

        // Anillo circular de carga alrededor de la mira
        if (aragorn.isChargingBow) {
          ctx.strokeStyle = "rgba(12, 16, 22, 0.65)";
          ctx.lineWidth = 3.6;
          ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.stroke();

          ctx.strokeStyle = isCritReady ? "#fff0a6" : (hasTarget ? "#ff7b6b" : "#e6b84c");
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(cx, cy, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chargeRatio);
          ctx.stroke();
        }

        // Brazos de la cruceta con sombra oscura para verse nítidos tanto sobre mármol claro como cavernas oscuras
        for (const [col, lw] of [["rgba(0, 0, 0, 0.65)", 3.4], [mainCol, 1.8]]) {
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(cx - spread - 8, cy); ctx.lineTo(cx - spread, cy);
          ctx.moveTo(cx + spread, cy); ctx.lineTo(cx + spread + 8, cy);
          ctx.moveTo(cx, cy - spread - 8); ctx.lineTo(cx, cy - spread);
          ctx.moveTo(cx, cy + spread); ctx.lineTo(cx, cy + spread + 8);
          ctx.stroke();
        }

        // Punto central milimétrico
        ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
        ctx.beginPath(); ctx.arc(cx, cy, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = hasTarget ? "#ff5c4d" : "#fff7d6";
        ctx.beginPath(); ctx.arc(cx, cy, 2.1, 0, Math.PI * 2); ctx.fill();

        // Corchetes de fijación cuando un enemigo entra en la mira
        if (hasTarget) {
          const b = 11;
          ctx.strokeStyle = "#ff7666";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(cx - b, cy - b + 4); ctx.lineTo(cx - b, cy - b); ctx.lineTo(cx - b + 4, cy - b);
          ctx.moveTo(cx + b - 4, cy - b); ctx.lineTo(cx + b, cy - b); ctx.lineTo(cx + b, cy - b + 4);
          ctx.moveTo(cx - b, cy + b - 4); ctx.lineTo(cx - b, cy + b); ctx.lineTo(cx - b + 4, cy + b);
          ctx.moveTo(cx + b - 4, cy + b); ctx.lineTo(cx + b, cy + b); ctx.lineTo(cx + b, cy + b - 4);
          ctx.stroke();
        }

        if (isCritReady) {
          ctx.font = "700 11px 'Segoe UI', sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(0,0,0,0.75)";
          ctx.fillText("CRÍTICO", cx + 1, cy + 31);
          ctx.fillStyle = "#ffe680";
          ctx.fillText("CRÍTICO", cx, cy + 30);
        }
        ctx.restore();
      }

      if (state.companion) {
        const cy = Math.max(WATER_Y - 0.14, getTerrainHeight2D(state.companion.x, state.companion.y));
        const sp = project3DToScreen(to3DX(state.companion.x), cy + 3.2, to3DZ(state.companion.y));
        if (sp.visible) {
          const bw = 42;
          ctx.fillStyle = "rgba(10, 14, 20, 0.85)";
          ctx.fillRect(sp.x - bw / 2 - 1, sp.y - 4, bw + 2, 7);
          ctx.fillStyle = state.companion.hp / state.companion.maxHp > 0.35 ? "#51cf66" : "#ff6b6b";
          ctx.fillRect(sp.x - bw / 2, sp.y - 3, bw * Math.max(0, state.companion.hp / state.companion.maxHp), 5);
          ctx.font = "600 11px 'Segoe UI', sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#cfe3f7";
          ctx.fillText(state.companion.name, sp.x, sp.y - 8);
        }
      }

      // La barra de carga del arco ahora está integrada como anillo circular limpio alrededor de la cruceta

      for (const fx of effects) {
        const sp = project3DToScreen(to3DX(fx.x), fx.offsetY, to3DZ(fx.y));
        if (!sp.visible) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, fx.timer / fx.maxTimer);
        ctx.font = `700 ${fx.size}px 'Segoe UI', sans-serif`;
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
        ctx.fillText(fx.text, sp.x + 1, sp.y + 1);
        ctx.fillStyle = fx.color;
        ctx.fillText(fx.text, sp.x, sp.y);
        ctx.restore();
      }

      // BRÚJULA DE MUNDO ABIERTO ESTILO ELDEN RING (con separación automática antisolapamiento entre Gracia, Jefe y puntos cardinales)
      const compW = 430, compH = 28, compX = CONFIG.width / 2 - compW / 2, compY = 14;
      ctx.save();
      ctx.fillStyle = "rgba(10, 13, 19, 0.76)";
      ctx.fillRect(compX, compY, compW, compH);
      ctx.strokeStyle = "rgba(218, 186, 118, 0.55)";
      ctx.lineWidth = 1.1;
      ctx.strokeRect(compX, compY, compW, compH);
      // Marca central sutil de rumbo actual
      ctx.fillStyle = "rgba(218, 186, 118, 0.45)";
      ctx.fillRect(CONFIG.width / 2 - 0.5, compY + 1, 1, 4);

      const angleToCompassPx = (yaw) => {
        let diff = yaw - camState.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) >= 1.38) return null;
        return CONFIG.width / 2 + (diff / 1.38) * (compW * 0.44);
      };

      const questMarkers = [];
      const bossTarget = room.orcs.find((o) => o.isBoss);
      if (bossTarget) {
        questMarkers.push({ label: "★ Jefe", yaw: Math.atan2(bossTarget.x - aragorn.x, -(bossTarget.y - aragorn.y)), col: "#ff857a" });
      } else if (!room.fogGateCrossed && room.fogGatePos) {
        questMarkers.push({ label: "❖ Niebla", yaw: Math.atan2(room.fogGatePos.x - aragorn.x, -(room.fogGatePos.y - aragorn.y)), col: "#ffe07d" });
      } else if (room.fogGateCrossed && room.bossMarkerPos) {
        questMarkers.push({ label: "⚔ Arena", yaw: Math.atan2(room.bossMarkerPos.x - aragorn.x, -(room.bossMarkerPos.y - aragorn.y)), col: "#ffb870" });
      }
      if (room.portalActive) {
        questMarkers.push({ label: "◈ Portal", yaw: Math.atan2(room.portalPos.x - aragorn.x, -(room.portalPos.y - aragorn.y)), col: "#70e8ff" });
      }
      if (room.shrinePos && !room.fogGateCrossed) {
        questMarkers.push({ label: "✦ Gracia", yaw: Math.atan2(room.shrinePos.x - aragorn.x, -(room.shrinePos.y - aragorn.y)), col: "#ffe066" });
      }

      ctx.textAlign = "center";
      ctx.font = "700 12px 'Segoe UI', sans-serif";
      const visibleQuests = [];
      for (const q of questMarkers) {
        const truePx = angleToCompassPx(q.yaw);
        if (truePx !== null) {
          const w = ctx.measureText(q.label).width + 18;
          visibleQuests.push({ ...q, truePx, px: truePx, w });
        }
      }

      // Ordena de izquierda a derecha y separa horizontalmente las etiquetas que coinciden en rumbo (ej. ✦ Gracia y ★ Jefe hacia el Norte)
      visibleQuests.sort((a, b) => a.truePx - b.truePx);
      for (let pass = 0; pass < 5; pass++) {
        for (let i = 0; i < visibleQuests.length; i++) {
          const minX = compX + visibleQuests[i].w * 0.5 + 8;
          const maxX = compX + compW - visibleQuests[i].w * 0.5 - 8;
          visibleQuests[i].px = Math.max(minX, Math.min(maxX, visibleQuests[i].px));
        }
        for (let i = 0; i < visibleQuests.length - 1; i++) {
          const a = visibleQuests[i], b = visibleQuests[i + 1];
          const minGap = (a.w + b.w) * 0.5;
          const gap = b.px - a.px;
          if (gap < minGap) {
            const push = (minGap - gap) * 0.5 + 0.5;
            a.px -= push;
            b.px += push;
          }
        }
      }
      for (let i = 0; i < visibleQuests.length; i++) {
        const minX = compX + visibleQuests[i].w * 0.5 + 8;
        const maxX = compX + compW - visibleQuests[i].w * 0.5 - 8;
        visibleQuests[i].px = Math.max(minX, Math.min(maxX, visibleQuests[i].px));
      }

      // Puntos cardinales (se ocultan suavemente si hay una etiqueta importante justo encima para que nunca se pisen)
      const cardinals = [
        { label: "N", yaw: 0 },
        { label: "E", yaw: Math.PI / 2 },
        { label: "S", yaw: Math.PI },
        { label: "O", yaw: -Math.PI / 2 }
      ];
      ctx.font = "600 11px 'Segoe UI', sans-serif";
      for (const c of cardinals) {
        const cpx = angleToCompassPx(c.yaw);
        if (cpx === null) continue;
        const blocked = visibleQuests.some((q) => Math.abs(cpx - q.px) < q.w * 0.5 + 10);
        if (!blocked) {
          ctx.fillStyle = "#98a9bd";
          ctx.fillText(c.label, cpx, compY + 19);
        }
      }

      // Dibuja el marcador triangular exacto arriba y su texto desplazado sin solaparse
      ctx.font = "700 12px 'Segoe UI', sans-serif";
      for (const q of visibleQuests) {
        ctx.fillStyle = q.col;
        ctx.beginPath();
        ctx.moveTo(q.truePx - 3.5, compY + 2);
        ctx.lineTo(q.truePx + 3.5, compY + 2);
        ctx.lineTo(q.truePx, compY + 6.5);
        ctx.closePath();
        ctx.fill();
        ctx.fillText(q.label, q.px, compY + 20);
      }
      ctx.restore();

      // BARRAS ESTILO ELDEN RING (Arriba a la izquierda: Vida Carmesí, Resistencia Esmeralda y XP)
      const barX = 20, barY = 18, barW = 295;
      ctx.save();
      // Marco sutil
      ctx.fillStyle = "rgba(8, 10, 14, 0.72)";
      ctx.fillRect(barX - 8, barY - 8, barW + 16, state.companion ? 98 : 78);
      ctx.strokeStyle = "rgba(214, 185, 118, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(barX - 8, barY - 8, barW + 16, state.companion ? 98 : 78);

      // Barra de Vida (Carmesí)
      const hpRatio = Math.max(0, aragorn.hp / aragorn.maxHp);
      ctx.fillStyle = "#1c1315";
      ctx.fillRect(barX, barY, barW, 14);
      ctx.fillStyle = "#a82424";
      ctx.fillRect(barX, barY, barW * hpRatio, 14);
      ctx.strokeStyle = "rgba(226, 207, 162, 0.55)";
      ctx.strokeRect(barX, barY, barW, 14);
      ctx.textAlign = "left";
      ctx.font = "600 11px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#f4f8ff";
      ctx.fillText(`Vida ${aragorn.hp}/${aragorn.maxHp}   ·   Nv.${aragorn.level}`, barX + 6, barY + 11);

      // Barra de Resistencia / Stamina (Esmeralda)
      const stRatio = Math.max(0, aragorn.stamina / aragorn.maxStamina);
      // Barra de Resistencia / Estamina (Esmeralda — parpadea en ámbar si baja del 25%)
      ctx.fillStyle = "#111f16";
      ctx.fillRect(barX, barY + 20, barW * 0.86, 12);
      ctx.fillStyle = stRatio < 0.25 ? "#e09f3e" : "#2f9e44";
      ctx.fillRect(barX, barY + 20, barW * 0.86 * stRatio, 12);
      ctx.strokeStyle = aragorn.parryWindowTimer > 0 ? "#ffd966" : "rgba(226, 207, 162, 0.5)";
      ctx.strokeRect(barX, barY + 20, barW * 0.86, 12);
      ctx.font = "600 9.5px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#e6f4ea";
      ctx.fillText(`Estamina ${Math.round(aragorn.stamina)}/${aragorn.maxStamina}`, barX + 6, barY + 29);

      // Barra de XP (Dorada)
      ctx.fillStyle = "#1a1812";
      ctx.fillRect(barX, barY + 35, barW * 0.72, 4);
      ctx.fillStyle = "#e0bd63";
      ctx.fillRect(barX, barY + 35, barW * 0.72 * Math.min(1, aragorn.xp / aragorn.xpToNext), 4);

      // Monedas y mejoras compactas
      ctx.font = "600 11.5px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#ffd700";
      ctx.fillText(`Oro: ${aragorn.coins}`, barX, barY + 56);
      ctx.fillStyle = "#9fb3c8";
      ctx.fillText(`Vel+${aragorn.upgrades.speed} Atq+${aragorn.upgrades.attack} Def:${Math.round(getDamageReduction() * 100)}%`, barX + 78, barY + 56);

      if (state.companion) {
        ctx.fillStyle = state.companion.hp / state.companion.maxHp > 0.35 ? "#8ce99a" : "#ff857a";
        ctx.fillText(`Aliado: ${state.companion.name} (${state.companion.hp}/${state.companion.maxHp})`, barX, barY + 76);
      }
      ctx.restore();

      // Indicador visual discreto cuando hay un Mando de Xbox activo
      if (gpState.connected) {
        const padX = 12;
        const padY = 18 + (state.companion ? 98 : 78) + 2;
        const padW = 148, padH = 24;
        ctx.save();
        ctx.fillStyle = "rgba(10, 18, 16, 0.82)";
        ctx.fillRect(padX, padY, padW, padH);
        ctx.strokeStyle = "rgba(110, 231, 160, 0.55)";
        ctx.lineWidth = 1.1;
        ctx.strokeRect(padX, padY, padW, padH);

        // LED verde de conexión + mini icono de mando dibujado
        ctx.fillStyle = "#51cf66";
        ctx.beginPath(); ctx.arc(padX + 12, padY + 12, 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#d8f5e0";
        ctx.lineWidth = 1.4;
        ctx.strokeRect(padX + 22, padY + 7, 14, 9);
        ctx.fillStyle = "#d8f5e0";
        ctx.fillRect(padX + 25, padY + 10, 3, 3);
        ctx.fillRect(padX + 31, padY + 10, 2, 2);

        ctx.textAlign = "left";
        ctx.font = "600 11px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#b8f2c9";
        ctx.fillText("Mando conectado", padX + 42, padY + 16);
        ctx.restore();
      }

      // RANURAS RÁPIDAS ESTILO ELDEN RING (Abajo a la izquierda: Arma, Frasco de Athelas, Flechas)
      const slotY = CONFIG.height - 86;
      const drawSlot = (x, title, val, keyHint, accent, active = false) => {
        ctx.save();
        ctx.fillStyle = active ? "rgba(32, 40, 48, 0.9)" : "rgba(10, 13, 18, 0.82)";
        ctx.fillRect(x, slotY, 74, 70);
        ctx.strokeStyle = active ? "#e2cfa2" : "rgba(214, 185, 118, 0.42)";
        ctx.lineWidth = active ? 2 : 1.2;
        ctx.strokeRect(x, slotY, 74, 70);
        ctx.textAlign = "center";
        ctx.font = "700 10.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#93a4b8";
        ctx.fillText(`[${keyHint}]`, x + 37, slotY + 15);
        ctx.font = "700 13px 'Segoe UI', sans-serif";
        ctx.fillStyle = accent;
        ctx.fillText(val, x + 37, slotY + 41);
        ctx.font = "500 10px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#d0dbe8";
        ctx.fillText(title, x + 37, slotY + 60);
        ctx.restore();
      };
      const isPad = Boolean(gpState.connected);
      drawSlot(18, "Arma", aragorn.weapon === "sword" ? "Andúril" : "Arco", isPad ? "Y/RB" : "Q", "#e2cfa2", true);
      drawSlot(100, "Athelas", `${aragorn.flasks}/${aragorn.maxFlasks}`, isPad ? "R" : "R", aragorn.flasks > 0 ? "#51cf66" : "#7a8594", aragorn.flasks > 0);
      drawSlot(182, "Flechas", String(aragorn.arrows), isPad ? "RT" : "Arco", aragorn.arrows > 0 ? "#ffe066" : "#e06c75", aragorn.weapon === "bow");

      // FASE 9C · Medidor compacto de "Modo Perfecto" (estilo El Retorno del Rey) encima de las ranuras rápidas
      {
        const pmVal = state.perfectMeter || 0;
        const rango = obtenerRangoPerfecto(pmVal);
        const esPerfecto = pmVal >= 90;
        const pulse = esPerfecto ? (0.65 + Math.sin(state.worldTime * 10) * 0.35) : 0.45;
        const pmX = 18, pmY = slotY - 46, pmW = 238, pmH = 36;
        ctx.save();
        ctx.fillStyle = esPerfecto ? "rgba(38, 28, 8, 0.88)" : "rgba(10, 13, 18, 0.80)";
        ctx.fillRect(pmX, pmY, pmW, pmH);
        ctx.strokeStyle = esPerfecto ? `rgba(255, 217, 102, ${pulse})` : "rgba(214, 185, 118, 0.42)";
        ctx.lineWidth = esPerfecto ? 2.0 : 1.1;
        ctx.strokeRect(pmX, pmY, pmW, pmH);
        ctx.textAlign = "left";
        ctx.font = "700 11.5px Georgia, 'Segoe UI', serif";
        ctx.fillStyle = rango.color;
        ctx.fillText(esPerfecto ? "✦ MODO PERFECTO ✦" : `Rango: ${rango.nombre}`, pmX + 8, pmY + 15);
        ctx.textAlign = "right";
        ctx.font = "600 10.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#e8e0cc";
        ctx.fillText(`x${rango.dmgMult.toFixed(2)} Daño${rango.xpMult > 1 ? ` · x${rango.xpMult} XP` : ""}`, pmX + pmW - 8, pmY + 15);
        // Barra de progreso
        ctx.fillStyle = "#181a20";
        ctx.fillRect(pmX + 8, pmY + 22, pmW - 16, 7);
        ctx.fillStyle = rango.color;
        ctx.fillRect(pmX + 8, pmY + 22, (pmW - 16) * (pmVal / 100), 7);
        ctx.restore();
      }

      // FASE 9C · Subtítulo cinematográfico de lore de compañeros (parte inferior-media, 3.5s)
      if (state.companionDialogue && state.companionDialogue.timer > 0) {
        const dlg = state.companionDialogue;
        const alpha = Math.min(1, dlg.timer * 2.2, (dlg.maxTimer - dlg.timer) * 4 + 0.15);
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        ctx.font = "italic 14px Georgia, 'Times New Roman', serif";
        const fullTxt = `${dlg.speaker}: "${dlg.text}"`;
        const boxW = Math.min(720, Math.max(320, ctx.measureText(fullTxt).width + 44));
        const boxH = 38;
        const boxX = CONFIG.width / 2 - boxW / 2;
        const boxY = CONFIG.height - 176;
        ctx.fillStyle = "rgba(8, 10, 15, 0.80)";
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeStyle = "rgba(218, 186, 118, 0.48)";
        ctx.lineWidth = 1.1;
        ctx.strokeRect(boxX, boxY, boxW, boxH);
        ctx.textAlign = "center";
        ctx.fillStyle = "#ffe599";
        ctx.fillText(fullTxt, CONFIG.width / 2, boxY + 24);
        ctx.restore();
      }

      // Fase 18A · Única franja inferior discreta de controles (oculta si hay Jefe activo para 0 solapamientos)
      if (state.gameState === "playing" && !room.fogGateCrossed) {
        ctx.save();
        const hint = gpState.connected
          ? "A: Saltar/Interact · B: Rodar · X/RT: Atacar · LT/LB: Bloquear · R3: Fijar · Start: Pausa"
          : (camState.pointerLocked
            ? "Esc: Pausa · [H] Controles · E: Interactuar · Sens: (-/+)"
            : "Clic: cámara · Esc: Pausa · [H] Controles · Espacio: Saltar · C: Rodar · E: Interactuar");
        ctx.font = "500 11px 'Segoe UI', sans-serif";
        const hw = Math.min(540, Math.max(300, ctx.measureText(hint).width + 26));
        ctx.fillStyle = "rgba(8, 12, 18, 0.66)";
        ctx.fillRect(CONFIG.width - hw - 14, CONFIG.height - 30, hw, 22);
        ctx.textAlign = "center";
        ctx.fillStyle = "#cfdbe8";
        ctx.fillText(hint, CONFIG.width - hw / 2 - 14, CONFIG.height - 15);
        ctx.restore();
      }

      // AVISOS CONTEXTUALES DISCRETOS ESTILO DARK SOULS (adaptativos para teclado [E] o mando [A])
      if (state.gameState === "playing") {
        const btnInteract = gpState.connected ? "A" : "E";
        let promptText = null;
        let nearShortcutPrompt = null;
        if (room.shortcuts && room.shortcuts.length > 0) {
          const hzP = to3DZ(aragorn.y);
          for (const sc of room.shortcuts) {
            if (!sc.opened && Math.hypot(aragorn.x - sc.x, aragorn.y - sc.y) <= 102) {
              const canUnlock = sc.unlockSide === "south" ? (hzP > sc.wz) : (hzP < sc.wz);
              nearShortcutPrompt = canUnlock
                ? `Tirar de la palanca · Abrir atajo (${sc.label || "Reja"}) [${btnInteract}]`
                : `Examinar ${sc.label || "reja"} [${btnInteract}]`;
              break;
            }
          }
        }
        const nearChest = Boolean(
          room.optionalChestPos && !room.optionalChestOpened &&
          Math.hypot(aragorn.x - room.optionalChestPos.x, aragorn.y - room.optionalChestPos.y) < 92
        );
        if (room.portalActive && room.portalDelay <= 0 && Math.hypot(aragorn.x - room.portalPos.x, aragorn.y - room.portalPos.y) < 92) {
          promptText = state.currentLevelIndex + 1 < NIVELES.length
            ? `Tocar la Gracia y avanzar al siguiente nivel [${btnInteract}]`
            : `Tocar la Gracia de la Victoria [${btnInteract}]`;
        } else if (nearShortcutPrompt) {
          promptText = nearShortcutPrompt;
        } else if (nearChest) {
          promptText = `Abrir Cofre de Gondor [${btnInteract}]`;
        } else if (isNearLockedFogGate(room)) {
          const restSeal = Math.max(1, contarEnemigosRestantesNivel(room));
          promptText = `SELLO ACTIVO — Quedan ${restSeal} enemigos por derrotar`;
        } else if (isNearFogGate(room)) {
          promptText = `Atravesar la niebla [${btnInteract}]`;
        } else if (isNearGrace(room)) {
          const enemigoCerca = room.orcs.some((o) => o.hp > 0 && o.aggroed && Math.hypot(o.x - aragorn.x, o.y - aragorn.y) < 200);
          if (enemigoCerca && state.bannerTimer > 0 && /Gracia/i.test(state.bannerTitle || "")) {
            state.bannerTimer = 0;
          }
          promptText = enemigoCerca
            ? "Enemigos cerca · No puedes descansar en la Hoguera"
            : `Descansar en la Hoguera (revive enemigos menores) [${btnInteract}]`;
        }
        if (promptText) {
          ctx.save();
          ctx.font = "600 14px Georgia, 'Segoe UI', serif";
          const pw = Math.max(290, ctx.measureText(promptText).width + 44);
          const ph = 36;
          const px = CONFIG.width / 2 - pw / 2;
          const py = CONFIG.height - 132;
          ctx.fillStyle = "rgba(8, 10, 14, 0.86)";
          ctx.fillRect(px, py, pw, ph);
          ctx.strokeStyle = "rgba(255, 220, 125, 0.78)";
          ctx.lineWidth = 1.4;
          ctx.strokeRect(px, py, pw, ph);
          ctx.fillStyle = "#ffe599";
          ctx.textAlign = "center";
          ctx.fillText(promptText, CONFIG.width / 2, py + 23);
          ctx.restore();
        }
      }

      // Etiqueta flotante sobre la nueva Gracia / Portal dorado que aparece en el suelo al derrotar al Boss
      if (state.gameState === "playing" && room.portalActive && room.portalPos) {
        const px3 = to3DX(room.portalPos.x), pz3 = to3DZ(room.portalPos.y);
        const py3 = getTerrainHeight3D(px3, pz3);
        const sp = project3DToScreen(px3, py3 + 2.35, pz3);
        if (sp.visible) {
          ctx.save();
          ctx.textAlign = "center";
          ctx.font = "700 13px Georgia, serif";
          const graceLabel = state.currentLevelIndex + 1 < LEVELS.length ? "✦ Gracia · Siguiente Nivel" : "✦ Gracia del Rey de Gondor";
          ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
          ctx.fillText(graceLabel, sp.x + 1, sp.y + 1);
          ctx.fillStyle = "#ffe680";
          ctx.fillText(graceLabel, sp.x, sp.y);
          ctx.restore();
        }
      }

      // Fase 18B + 23B · Etiqueta dinámica de nivel, zona actual y contador discreto de enemigos restantes para el sello del Jefe
      const lvl = getCurrentLevel();
      const zonaDinamica = detectarZonaActual(lvl.bioma, to3DX(aragorn.x), to3DZ(aragorn.y), aragorn.z || 0, room);
      const zoneLabel = zonaDinamica.esJefe ? `${zonaDinamica.nombre} · Jefe` : zonaDinamica.nombre;
      const zoneColor = zonaDinamica.esJefe ? "#ff857a" : "#e8d8b0";
      const restBadge = contarEnemigosRestantesNivel(room);
      const badgeW = 342, badgeH = 58, badgeX = CONFIG.width - badgeW - 14, badgeY = 14;
      ctx.fillStyle = "rgba(8, 14, 24, 0.84)";
      ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
      ctx.strokeStyle = "rgba(226, 207, 162, 0.48)";
      ctx.strokeRect(badgeX, badgeY, badgeW, badgeH);
      ctx.font = "600 12.5px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#e2cfa2";
      ctx.fillText(`Nivel ${lvl.id} · ${lvl.name}`, badgeX + badgeW / 2, badgeY + 17);
      ctx.font = "600 11px 'Segoe UI', sans-serif";
      ctx.fillStyle = zoneColor;
      ctx.fillText(zoneLabel, badgeX + badgeW / 2, badgeY + 34);
      if (!room.bossDefeated) {
        ctx.font = "600 10.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = restBadge > 0 ? (restBadge <= 5 ? "#ff6b6b" : "#c8d6e5") : "#8ce99a";
        ctx.fillText(
          restBadge > 0 ? `Enemigos restantes: ${restBadge}${restBadge <= 5 ? " (marcados en minimapa)" : ""}` : "Camino al Jefe abierto ✓",
          badgeX + badgeW / 2,
          badgeY + 50
        );
      }

      // Fase 23B · Contador superior de defensa del Muro del Bajo durante las 3 oleadas de Abismo de Helm
      if (state.gameState === "playing" && room.helmSiege && room.helmSiege.phase === "combat") {
        const vivosWave = room.orcs.filter((o) => o._fromHelmSiege && o.hp > 0).length + (room.helmSiege.spawnQueue ? room.helmSiege.spawnQueue.length : 0);
        const hTxt = `DEFIENDE EL MURO — Oleada ${room.helmSiege.wave}/3 (Quedan ${vivosWave})`;
        ctx.save();
        ctx.font = "700 14.5px Georgia, 'Segoe UI', serif";
        const hw = Math.max(380, ctx.measureText(hTxt).width + 44);
        const hx = CONFIG.width / 2 - hw / 2, hy = 16;
        ctx.fillStyle = "rgba(18, 10, 8, 0.88)";
        ctx.fillRect(hx, hy, hw, 36);
        ctx.strokeStyle = "rgba(255, 179, 71, 0.85)";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(hx, hy, hw, 36);
        ctx.textAlign = "center";
        ctx.fillStyle = "#ffe08a";
        ctx.fillText(hTxt, CONFIG.width / 2, hy + 23);
        ctx.restore();
      }

      // Fase 23B · Bandas negras cinematográficas y diálogo de 2 líneas (Asalto al Muro del Bajo)
      if (state.helmCinematic && state.helmCinematic.active) {
        const cine = state.helmCinematic;
        const curLine = cine.lines[cine.idx] || cine.lines[0];
        ctx.save();
        ctx.fillStyle = "rgba(4, 5, 8, 0.94)";
        ctx.fillRect(0, 0, CONFIG.width, 72);
        ctx.fillRect(0, CONFIG.height - 112, CONFIG.width, 112);
        ctx.strokeStyle = "rgba(218, 186, 118, 0.45)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, 72); ctx.lineTo(CONFIG.width, 72);
        ctx.moveTo(0, CONFIG.height - 112); ctx.lineTo(CONFIG.width, CONFIG.height - 112);
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.font = "700 13px Georgia, serif";
        ctx.fillStyle = "#d9b976";
        ctx.fillText(cine.title || "ASALTO AL MURO DEL BAJO", CONFIG.width / 2, 42);

        if (curLine) {
          ctx.font = "700 15px Georgia, serif";
          ctx.fillStyle = curLine.speaker === "Legolas" ? "#8ce99a" : "#ffe08a";
          ctx.fillText(curLine.speaker.toUpperCase(), CONFIG.width / 2, CONFIG.height - 84);
          ctx.font = "italic 17px Georgia, 'Times New Roman', serif";
          ctx.fillStyle = "#f5efe0";
          ctx.fillText(`"${curLine.text}"`, CONFIG.width / 2, CONFIG.height - 54);
        }
        ctx.font = "500 11.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#9fb3c8";
        ctx.fillText(gpState.connected ? "Pulsa [A] para continuar" : "Pulsa [Enter] o [Espacio] para continuar", CONFIG.width / 2, CONFIG.height - 20);
        ctx.restore();
      }

      // Contador de FPS en tiempo real (esquina superior derecha junto al cartel de nivel)
      const fpsW = 74, fpsH = 24, fpsX = badgeX - fpsW - 8, fpsY = 14;
      ctx.save();
      ctx.fillStyle = "rgba(8, 14, 22, 0.82)";
      ctx.fillRect(fpsX, fpsY, fpsW, fpsH);
      ctx.strokeStyle = state.currentFps >= 50 ? "rgba(110, 231, 160, 0.55)" : (state.currentFps >= 30 ? "rgba(255, 217, 102, 0.55)" : "rgba(255, 118, 102, 0.65)");
      ctx.lineWidth = 1.1;
      ctx.strokeRect(fpsX, fpsY, fpsW, fpsH);
      ctx.font = "700 11.5px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = state.currentFps >= 50 ? "#8ce99a" : (state.currentFps >= 30 ? "#ffd966" : "#ff857a");
      ctx.fillText(`${state.currentFps} FPS`, fpsX + fpsW / 2, fpsY + 16);
      ctx.restore();

      drawMinimap();

      // INTERFAZ ÉPICA DE BOSS ESTILO ELDEN RING (en la parte inferior en cuanto Aragorn cruza la Puerta de Niebla, oculta fuera de la Arena)
      const inBossArena = Boolean(room.fogGateCrossed);
      const bosses = inBossArena ? room.orcs.filter((o) => o.isBoss && o.hp > 0) : [];
      if (bosses.length > 0) {
        const mainBoss = bosses[0];
        const totalHp = bosses.reduce((a, b) => a + Math.max(0, b.hp), 0);
        const totalMax = bosses.reduce((a, b) => a + b.maxHp, 0);

        if (state.bossUiLastBossRef !== mainBoss) {
          state.bossUiLastBossRef = mainBoss;
          state.bossUiLagHp = totalHp;
        } else if (state.bossUiLagHp > totalHp) {
          state.bossUiLagHp = Math.max(totalHp, state.bossUiLagHp - totalMax * 0.34 * (1 / 60));
        } else {
          state.bossUiLagHp = totalHp;
        }

        const bw = 560, bh = 13;
        const bx = CONFIG.width / 2 - bw / 2;
        const by = CONFIG.height - 44;
        const hpFrac = Math.max(0, Math.min(1, totalHp / Math.max(1, totalMax)));
        const lagFrac = Math.max(hpFrac, Math.min(1, state.bossUiLagHp / Math.max(1, totalMax)));
        const isPhase2 = bosses.some((b) => b.phaseTwoActive);

        ctx.save();
        // Sombra degradada elegante bajo el nombre y la barra estilo Elden Ring
        const bgGrad = ctx.createLinearGradient(bx - 28, 0, bx + bw + 28, 0);
        bgGrad.addColorStop(0, "rgba(6, 7, 10, 0)");
        bgGrad.addColorStop(0.12, "rgba(8, 9, 13, 0.84)");
        bgGrad.addColorStop(0.88, "rgba(8, 9, 13, 0.84)");
        bgGrad.addColorStop(1, "rgba(6, 7, 10, 0)");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(bx - 28, by - 32, bw + 56, 56);

        // Nombre y título épico del Jefe encima de la barra
        const bossTitle = mainBoss.name || lvl.bossName;
        ctx.textAlign = "left";
        ctx.font = "600 16.5px Georgia, 'Times New Roman', serif";
        ctx.fillStyle = "rgba(0, 0, 0, 0.9)";
        ctx.fillText(bossTitle, bx + 3, by - 9);
        ctx.fillStyle = isPhase2 ? "#ffd4a3" : "#f2e3bc";
        ctx.fillText(bossTitle, bx + 2, by - 10);

        // Fase 23A · Muestra siempre el HP real decreciente del Jefe a la derecha (evita confundir el daño de combo acumulado con una subida de vida)
        const hpReadout = `${Math.ceil(totalHp)} / ${Math.round(totalMax)}`;
        ctx.textAlign = "right";
        ctx.font = "700 12.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#e8d399";
        ctx.fillText(hpReadout, bx + bw - 2, by - 10);

        if (isPhase2) {
          ctx.textAlign = "right";
          ctx.font = "700 11.5px Georgia, serif";
          ctx.fillStyle = "#ff6b35";
          ctx.fillText("🔥 FASE II", bx + bw - 92, by - 10);
        }

        // Fondo oscuro interior de la barra
        ctx.fillStyle = "#140d0e";
        ctx.fillRect(bx, by, bw, bh);

        // Estela dorada de daño reciente (clásico efecto Souls/Elden Ring)
        if (lagFrac > hpFrac) {
          ctx.fillStyle = "#d9a441";
          ctx.fillRect(bx + bw * hpFrac, by + 1, bw * (lagFrac - hpFrac), bh - 2);
        }

        // Relleno rojo carmesí largo y estilizado con brillo superior
        if (hpFrac > 0) {
          const barGrad = ctx.createLinearGradient(0, by, 0, by + bh);
          if (isPhase2) {
            barGrad.addColorStop(0, "#ff5c33");
            barGrad.addColorStop(0.45, "#c9251e");
            barGrad.addColorStop(1, "#6e100c");
          } else {
            barGrad.addColorStop(0, "#d9382e");
            barGrad.addColorStop(0.48, "#a61e19");
            barGrad.addColorStop(1, "#5c0e0c");
          }
          ctx.fillStyle = barGrad;
          ctx.fillRect(bx, by, bw * hpFrac, bh);

          // Brillo especular fino en el borde superior del carmesí
          ctx.fillStyle = "rgba(255, 225, 210, 0.24)";
          ctx.fillRect(bx, by + 1, bw * hpFrac, 2);
        }

        // Marco metálico dorado envejecido con muesca al 50% (umbral de Fase 2) y remates en diamante
        ctx.strokeStyle = isPhase2 ? "rgba(255, 165, 95, 0.88)" : "rgba(214, 186, 124, 0.82)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, bw, bh);

        // Marca sutil del 50% de salud
        ctx.fillStyle = "rgba(226, 207, 162, 0.45)";
        ctx.fillRect(bx + bw * 0.5 - 0.5, by, 1, 4);
        ctx.fillRect(bx + bw * 0.5 - 0.5, by + bh - 4, 1, 4);

        // Remates ornamentales laterales estilo Elden Ring
        ctx.fillStyle = isPhase2 ? "#ff9e5e" : "#dcc07c";
        for (const endX of [bx - 4, bx + bw + 4]) {
          ctx.beginPath();
          ctx.moveTo(endX, by + bh / 2 - 4.5);
          ctx.lineTo(endX + 4.5, by + bh / 2);
          ctx.lineTo(endX, by + bh / 2 + 4.5);
          ctx.lineTo(endX - 4.5, by + bh / 2);
          ctx.closePath();
          ctx.fill();
        }

        // Fase 10B · Barra fina de postura del Jefe (amarilla/ámbar) bajo la barra de vida para leer el Riposte
        if (mainBoss.maxPoise > 0) {
          const bossPoiseDmg = Math.max(0, Math.min(1, 1 - (mainBoss.poise || 0) / mainBoss.maxPoise));
          const py = by + bh + 5;
          ctx.fillStyle = "#17140d";
          ctx.fillRect(bx, py, bw, 4);
          ctx.fillStyle = bossPoiseDmg > 0.75 ? "#fff08a" : "#e6a82e";
          ctx.fillRect(bx, py, bw * bossPoiseDmg, 4);
          ctx.strokeStyle = "rgba(226, 207, 162, 0.35)";
          ctx.lineWidth = 0.8;
          ctx.strokeRect(bx, py, bw, 4);
        }
        // Fase 15B + 16 + 19 · Subtítulo cinematográfico de Fase 2 solo cuando el jefe actual está realmente en Fase 2
        if (isPhase2 && state.bossPhase2SubTimer > 0 && state.bossPhase2Subtitle) {
          const subAlpha = Math.min(1, state.bossPhase2SubTimer * 1.4, (4.2 - state.bossPhase2SubTimer) * 3.0 + 0.1);
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, subAlpha));
          ctx.textAlign = "center";
          ctx.font = "italic 600 13.5px Georgia, 'Times New Roman', serif";
          ctx.fillStyle = "#ffca80";
          ctx.fillText(`— ${state.bossPhase2Subtitle} —`, CONFIG.width / 2, by - 30);
          ctx.restore();
        }
        ctx.restore();
      } else {
        state.bossUiLastBossRef = null;
      }

      // FASE 9D · Destello cálido de hoguera + Banner cinematográfico ("HOGUERA ENCENDIDA" / "DESCANSANDO EN LA HOGUERA")
      if (state.bonfireFlashTimer > 0) {
        const fAlpha = Math.min(0.38, (state.bonfireFlashTimer / 0.75) * 0.38);
        ctx.save();
        const radG = ctx.createRadialGradient(CONFIG.width / 2, CONFIG.height / 2, CONFIG.height * 0.15, CONFIG.width / 2, CONFIG.height / 2, CONFIG.width * 0.65);
        radG.addColorStop(0, `rgba(255, 210, 110, ${fAlpha * 0.35})`);
        radG.addColorStop(1, `rgba(255, 130, 35, ${fAlpha})`);
        ctx.fillStyle = radG;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
        ctx.restore();
      }
      if (state.bonfireBannerTimer > 0) {
        const maxB = state.bonfireBannerMax || 3.0;
        const fadeIn = Math.min(1, Math.max(0, (maxB - state.bonfireBannerTimer) * 2.8));
        const fadeOut = Math.min(1, Math.max(0, state.bonfireBannerTimer * 1.4));
        const alpha = Math.min(fadeIn, fadeOut);
        const cy = CONFIG.height * 0.38;
        ctx.save();
        ctx.globalAlpha = alpha;
        const bandG = ctx.createLinearGradient(0, cy - 48, 0, cy + 48);
        bandG.addColorStop(0, "rgba(0, 0, 0, 0)");
        bandG.addColorStop(0.25, "rgba(18, 10, 4, 0.78)");
        bandG.addColorStop(0.75, "rgba(18, 10, 4, 0.78)");
        bandG.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = bandG;
        ctx.fillRect(0, cy - 48, CONFIG.width, 96);

        const lineG = ctx.createLinearGradient(CONFIG.width * 0.22, 0, CONFIG.width * 0.78, 0);
        lineG.addColorStop(0, "rgba(255, 195, 90, 0)");
        lineG.addColorStop(0.5, "rgba(255, 205, 105, 0.75)");
        lineG.addColorStop(1, "rgba(255, 195, 90, 0)");
        ctx.fillStyle = lineG;
        ctx.fillRect(CONFIG.width * 0.22, cy - 26, CONFIG.width * 0.56, 1.2);
        ctx.fillRect(CONFIG.width * 0.22, cy + 28, CONFIG.width * 0.56, 1.2);

        ctx.textAlign = "center";
        ctx.font = "600 32px Georgia, 'Times New Roman', serif";
        ctx.shadowColor = "rgba(255, 145, 35, 0.85)";
        ctx.shadowBlur = 18;
        ctx.fillStyle = "#ffe29a";
        ctx.fillText((state.bonfireBannerText || "HOGUERA ENCENDIDA").split("").join(" "), CONFIG.width / 2, cy + 7);
        ctx.shadowBlur = 0;
        if (state.bonfireBannerSub) {
          ctx.font = "500 12.5px Georgia, 'Segoe UI', serif";
          ctx.fillStyle = "#e8d8bc";
          ctx.fillText(state.bonfireBannerSub, CONFIG.width / 2, cy + 23);
        }
        ctx.restore();
      }

      // FASE 9D · Cartel cinematográfico de entrada a zona (centrado arriba-medio, tipografía serif + línea fina, ~2.8s)
      if (state.zoneBannerTimer > 0 && !(state.victoryBannerTimer > 0) && !(state.bonfireBannerTimer > 0)) {
        const maxZ = state.zoneBannerMax || 2.8;
        const fadeIn = Math.min(1, Math.max(0, (maxZ - state.zoneBannerTimer) * 2.2));
        const fadeOut = Math.min(1, Math.max(0, state.zoneBannerTimer * 1.45));
        const alpha = Math.min(fadeIn, fadeOut);
        const zy = CONFIG.height * 0.21;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.textAlign = "center";
        ctx.font = "600 28px Georgia, 'Times New Roman', serif";
        const zTxt = state.zoneBannerText || "";
        const zW = Math.min(CONFIG.width * 0.62, Math.max(260, ctx.measureText(zTxt).width + 90));
        ctx.shadowColor = "rgba(0, 0, 0, 0.92)";
        ctx.shadowBlur = 12;
        ctx.fillStyle = "#f2e6cc";
        ctx.fillText(zTxt, CONFIG.width / 2, zy);
        ctx.shadowBlur = 0;
        const zLine = ctx.createLinearGradient(CONFIG.width / 2 - zW / 2, 0, CONFIG.width / 2 + zW / 2, 0);
        zLine.addColorStop(0, "rgba(226, 207, 162, 0)");
        zLine.addColorStop(0.5, "rgba(226, 207, 162, 0.78)");
        zLine.addColorStop(1, "rgba(226, 207, 162, 0)");
        ctx.fillStyle = zLine;
        ctx.fillRect(CONFIG.width / 2 - zW / 2, zy + 10, zW, 1.3);
        ctx.restore();
      }

      // VICTORIA ESTILO SOULS: gran cartel central elegante con letras doradas ("BALROG DERROTADO", etc. durante 3.5s)
      if (state.victoryBannerTimer > 0) {
        const maxDur = state.victoryBannerMax || 3.5;
        const fadeIn = Math.min(1, Math.max(0, (maxDur - state.victoryBannerTimer) * 2.4));
        const fadeOut = Math.min(1, Math.max(0, state.victoryBannerTimer * 1.25));
        const alpha = Math.min(fadeIn, fadeOut);
        const cy = CONFIG.height * 0.40;
        const bandH = 114;

        ctx.save();
        ctx.globalAlpha = alpha;

        // Banda negra cinematográfica difuminada arriba y abajo
        const bandGrad = ctx.createLinearGradient(0, cy - bandH / 2, 0, cy + bandH / 2);
        bandGrad.addColorStop(0, "rgba(0, 0, 0, 0)");
        bandGrad.addColorStop(0.20, "rgba(4, 5, 8, 0.78)");
        bandGrad.addColorStop(0.50, "rgba(4, 5, 8, 0.90)");
        bandGrad.addColorStop(0.80, "rgba(4, 5, 8, 0.78)");
        bandGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = bandGrad;
        ctx.fillRect(0, cy - bandH / 2, CONFIG.width, bandH);

        // Líneas doradas ornamentales horizontales estilo Dark Souls / Elden Ring
        const lineGrad = ctx.createLinearGradient(CONFIG.width * 0.14, 0, CONFIG.width * 0.86, 0);
        lineGrad.addColorStop(0, "rgba(232, 199, 102, 0)");
        lineGrad.addColorStop(0.5, "rgba(242, 210, 120, 0.68)");
        lineGrad.addColorStop(1, "rgba(232, 199, 102, 0)");
        ctx.fillStyle = lineGrad;
        ctx.fillRect(CONFIG.width * 0.14, cy - 34, CONFIG.width * 0.72, 1.2);
        ctx.fillRect(CONFIG.width * 0.14, cy + 32, CONFIG.width * 0.72, 1.2);

        // Tipografía serif dorada grande con resplandor cálido (autoajustada al ancho para nombres largos de Jefe)
        const rawTitle = state.victoryBannerText || "ENEMIGO ABATIDO";
        const displayStr = rawTitle.length > 22 ? rawTitle : rawTitle.split("").join(" ");
        const fontSize = rawTitle.length > 24 ? 34 : 42;
        ctx.textAlign = "center";
        ctx.font = `600 ${fontSize}px Georgia, 'Times New Roman', serif`;
        ctx.shadowColor = "rgba(255, 196, 77, 0.78)";
        ctx.shadowBlur = 22;
        ctx.fillStyle = "rgba(255, 215, 115, 0.35)";
        ctx.fillText(displayStr, CONFIG.width / 2, cy + 13);

        ctx.shadowBlur = 10;
        const goldGrad = ctx.createLinearGradient(0, cy - 22, 0, cy + 20);
        goldGrad.addColorStop(0, "#fff2be");
        goldGrad.addColorStop(0.5, "#e7c160");
        goldGrad.addColorStop(1, "#b3872e");
        ctx.fillStyle = goldGrad;
        ctx.fillText(displayStr, CONFIG.width / 2, cy + 13);
        ctx.restore();
      }

      // Fase 14B · Canal único de avisos temporales (sin solaparse con victoria/hoguera/zona y tope estricto de 2.5s)
      if (state.bannerTimer > 2.5) state.bannerTimer = 2.5;
      const hayBannerPrioritario = (state.victoryBannerTimer > 0) || (state.bonfireBannerTimer > 0) || (state.zoneBannerTimer > 0);
      if (state.bannerTimer > 0 && !hayBannerPrioritario) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, state.bannerTimer * 1.4);
        // Si la barra inferior del Jefe está visible, coloca el aviso arriba bajo la brújula para no taparla nunca
        const toastY = bosses.length > 0 ? 52 : CONFIG.height - 82;
        ctx.fillStyle = "rgba(8, 12, 20, 0.84)";
        ctx.fillRect(CONFIG.width / 2 - 280, toastY, 560, 56);
        ctx.strokeStyle = "rgba(226, 207, 162, 0.55)";
        ctx.strokeRect(CONFIG.width / 2 - 280, toastY, 560, 56);
        ctx.textAlign = "center";
        ctx.font = "700 17px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#e2cfa2";
        ctx.fillText(state.bannerTitle, CONFIG.width / 2, toastY + 25);
        ctx.font = "500 12.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#d0dbe8";
        ctx.fillText(state.bannerSubtitle, CONFIG.width / 2, toastY + 46);
        ctx.restore();
      }

      if (state.roomTransitionAlpha > 0) {
        ctx.fillStyle = `rgba(6, 9, 15, ${state.roomTransitionAlpha.toFixed(2)})`;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
      }

      if (state.nivelCargandoGPU && state.gameState === "playing") {
        ctx.save();
        ctx.fillStyle = "rgba(6, 9, 15, 0.72)";
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
        ctx.textAlign = "center";
        ctx.font = "600 20px Georgia, 'Segoe UI', serif";
        ctx.fillStyle = "#e2cfa2";
        ctx.fillText(`Preparando Nivel ${lvl.id}: ${lvl.name}...`, CONFIG.width / 2, CONFIG.height / 2 - 6);
        ctx.font = "500 13px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#b8c7d9";
        ctx.fillText("Precargando personajes, animaciones y shaders en GPU", CONFIG.width / 2, CONFIG.height / 2 + 22);
        ctx.restore();
      }

      // Fase 10B · Guía rápida de controles estilo Dark Souls (tecla H)
      if (state.showControlsOverlay && state.gameState === "playing") {
        const cw = 520, ch = 310, cx0 = CONFIG.width / 2 - cw / 2, cy0 = CONFIG.height / 2 - ch / 2;
        ctx.save();
        ctx.fillStyle = "rgba(7, 10, 16, 0.90)";
        ctx.fillRect(cx0, cy0, cw, ch);
        ctx.strokeStyle = "rgba(226, 207, 162, 0.72)";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(cx0, cy0, cw, ch);
        ctx.textAlign = "center";
        ctx.font = "700 20px Georgia, 'Times New Roman', serif";
        ctx.fillStyle = "#ffe29a";
        ctx.fillText("GUÍA DE CONTROLES · EL REY DE GONDOR", CONFIG.width / 2, cy0 + 34);
        const filas = [
          ["WASD / Stick Izq",       "Moverse · Mantener Shift: Correr"],
          ["Espacio / Botón A",      "Saltar"],
          ["Clic Izq / X",           "Ataque ligero (Espada) · Tensar y disparar (Arco)"],
          ["V (Espada)",             "Ataque pesado (rompe postura y escudos)"],
          ["Clic Der / LT / LB",     "Bloquear · Justo antes del golpe: PARRY PERFECTO"],
          ["C / Toque Shift / B",    "Esquiva rodando con i-frames (evita ataques rojos)"],
          ["Clic Izq (cerca aturd.)", "REMATE / RIPOSTE crítico (x2.5 daño)"],
          ["Q / Y · R · F / Tab",    "Cambiar Espada/Arco · Frasco Athelas · Fijar objetivo"],
          ["E",                      "Interactuar: Hogueras, Cofres, Atajos y Puerta de Niebla"]
        ];
        ctx.textAlign = "left";
        for (let i = 0; i < filas.length; i++) {
          const ry = cy0 + 68 + i * 24;
          ctx.font = "700 12.5px 'Segoe UI', sans-serif";
          ctx.fillStyle = "#ffd966";
          ctx.fillText(filas[i][0], cx0 + 24, ry);
          ctx.font = "500 12.5px 'Segoe UI', sans-serif";
          ctx.fillStyle = "#dbe4ee";
          ctx.fillText(filas[i][1], cx0 + 195, ry);
        }
        ctx.textAlign = "center";
        ctx.font = "600 11.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#9fb3c8";
        ctx.fillText("Pulsa [H] para cerrar esta guía", CONFIG.width / 2, cy0 + ch - 16);
        ctx.restore();
      }

      // Pantallas de Pausa, Subida de Nivel, Tienda y Fin de Partida
      if (state.gameState === "PAUSED") drawPauseScreen();
      if (state.gameState === "levelup") drawLevelUpScreen();
      if (state.gameState === "shop") drawShop();
      if (state.gameState === "gameover" || state.gameState === "victory") drawEndScreen();
    }

    export function drawTitleScreen() {
      ctx.save();
      const bgGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.height);
      bgGrad.addColorStop(0, "rgba(6, 9, 16, 0.80)");
      bgGrad.addColorStop(0.5, "rgba(8, 11, 18, 0.68)");
      bgGrad.addColorStop(1, "rgba(4, 6, 12, 0.90)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

      ctx.textAlign = "center";
      ctx.font = "600 15px Georgia, 'Times New Roman', serif";
      ctx.fillStyle = "#c8b58a";
      ctx.fillText("CRÓNICAS DE LA TIERRA MEDIA", CONFIG.width / 2, CONFIG.height * 0.28);

      ctx.font = "700 58px Georgia, 'Times New Roman', serif";
      ctx.shadowColor = "rgba(255, 200, 90, 0.55)";
      ctx.shadowBlur = 22;
      ctx.fillStyle = "#f5dc96";
      ctx.fillText("EL REY DE GONDOR", CONFIG.width / 2, CONFIG.height * 0.39);
      ctx.shadowBlur = 0;

      const lineG = ctx.createLinearGradient(CONFIG.width * 0.25, 0, CONFIG.width * 0.75, 0);
      lineG.addColorStop(0, "rgba(226, 207, 162, 0)");
      lineG.addColorStop(0.5, "rgba(226, 207, 162, 0.8)");
      lineG.addColorStop(1, "rgba(226, 207, 162, 0)");
      ctx.fillStyle = lineG;
      ctx.fillRect(CONFIG.width * 0.25, CONFIG.height * 0.43, CONFIG.width * 0.5, 1.5);

      const pct = Math.round((state.titleLoadProgress || 0) * 100);
      const barW = 360, barH = 10, barX = CONFIG.width / 2 - barW / 2, barY = CONFIG.height * 0.52;
      ctx.fillStyle = "rgba(18, 22, 30, 0.9)";
      ctx.fillRect(barX, barY, barW, barH);
      ctx.fillStyle = state.titleReady ? "#63e6be" : "#e7c160";
      ctx.fillRect(barX, barY, barW * Math.min(1, state.titleLoadProgress || 0), barH);
      ctx.strokeStyle = "rgba(226, 207, 162, 0.55)";
      ctx.strokeRect(barX, barY, barW, barH);

      ctx.font = "500 13.5px 'Segoe UI', sans-serif";
      ctx.fillStyle = state.titleReady ? "#b8f2c9" : "#d8ccb2";
      ctx.fillText(
        state.titleReady ? "Recursos y texturas PBR listos (100%)" : `Cargando texturas y modelos... ${pct}%`,
        CONFIG.width / 2, barY - 12
      );

      const btn = getTitleStartButtonRect();
      const hover = mouse.screenX >= btn.x && mouse.screenX <= btn.x + btn.w && mouse.screenY >= btn.y && mouse.screenY <= btn.y + btn.h;
      ctx.fillStyle = state.titleReady ? (hover ? "#2d6a43" : "#1e4d30") : "rgba(35, 38, 45, 0.75)";
      ctx.fillRect(btn.x, btn.y, btn.w, btn.h);
      ctx.strokeStyle = state.titleReady ? (hover ? "#ffe066" : "#e2cfa2") : "rgba(140, 145, 155, 0.45)";
      ctx.lineWidth = state.titleReady ? 2.2 : 1.2;
      ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);
      ctx.font = "700 18px Georgia, 'Segoe UI', serif";
      ctx.fillStyle = state.titleReady ? "#fff5d6" : "#8b949e";
      ctx.fillText(state.titleReady ? "COMENZAR AVENTURA" : "CARGANDO...", CONFIG.width / 2, btn.y + 35);

      ctx.font = "500 12.5px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#9fb3c8";
      ctx.fillText(
        gpState.connected ? "Pulsa [A] o [Start] en el mando para comenzar" : "Haz clic o pulsa [Enter] para comenzar · [Esc] Pausa",
        CONFIG.width / 2, btn.y + 84
      );
      ctx.restore();
    }

    export function drawPauseScreen() {
      const btns = getPauseMenuRects();
      ctx.save();
      ctx.fillStyle = "rgba(5, 8, 14, 0.82)";
      ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
      ctx.textAlign = "center";
      ctx.font = "700 36px Georgia, 'Times New Roman', serif";
      ctx.fillStyle = "#f2dca0";
      ctx.fillText("P A U S A", CONFIG.width / 2, CONFIG.height * 0.24);

      for (const b of btns) {
        const hover = (mouse.screenX >= b.x && mouse.screenX <= b.x + b.w && mouse.screenY >= b.y && mouse.screenY <= b.y + b.h) || (gpState.connected && (gpState.pauseIndex || 0) === b.index);
        ctx.fillStyle = hover ? "rgba(34, 52, 74, 0.96)" : "rgba(15, 22, 34, 0.92)";
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.strokeStyle = hover ? "#ffe066" : "rgba(226, 207, 162, 0.55)";
        ctx.lineWidth = hover ? 2.4 : 1.3;
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.font = "600 15.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = hover ? "#fff5d6" : "#dce6f2";
        ctx.fillText(b.label, b.x + b.w / 2, b.y + 28);
      }

      if (state.showControlsOverlay) {
        ctx.font = "500 12px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#ffd966";
        ctx.fillText(
          "WASD/Stick: Mover · Espacio/A: Saltar · Clic/X: Atacar · V: Pesado · Clic Der/LT: Bloquear/Parry · C/B: Rodar · E/A: Interactuar · R3/Tab: Fijar",
          CONFIG.width / 2, CONFIG.height - 46
        );
      }
      ctx.restore();
    }

    export function drawLevelUpScreen() {
      const cards = getLevelUpCardRects();
      ctx.save();
      ctx.fillStyle = "rgba(6, 10, 18, 0.88)";
      ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
      ctx.textAlign = "center";
      ctx.font = "700 38px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#ffd966";
      ctx.fillText(`¡ARAGORN SUBE A NIVEL ${aragorn.level}!`, CONFIG.width / 2, 140);
      ctx.font = "500 16px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#d0dbe8";
      ctx.fillText(
        gpState.connected
          ? "Stick/Cruceta + [A] Confirmar · Selección rápida: [X] 1 · [Y] 2 · [B] 3"
          : "Elige una mejora permanente (haz clic o pulsa 1, 2 o 3):",
        CONFIG.width / 2, 186
      );

      const padBadges = ["X", "Y", "B"];
      for (const c of cards) {
        const hover = (mouse.screenX >= c.x && mouse.screenX <= c.x + c.w && mouse.screenY >= c.y && mouse.screenY <= c.y + c.h) || (gpState.connected && gpState.menuIndex === c.index);
        ctx.fillStyle = hover ? "rgba(30, 46, 66, 0.96)" : "rgba(15, 23, 35, 0.94)";
        ctx.fillRect(c.x, c.y, c.w, c.h);
        ctx.strokeStyle = hover ? "#ffe066" : c.item.accent;
        ctx.lineWidth = hover ? 3 : 1.8;
        ctx.strokeRect(c.x, c.y, c.w, c.h);
        ctx.fillStyle = c.item.accent;
        ctx.beginPath(); ctx.arc(c.x + c.w / 2, c.y + 42, 18, 0, Math.PI * 2); ctx.fill();
        ctx.font = "700 18px 'Segoe UI', sans-serif"; ctx.fillStyle = "#080d14";
        ctx.fillText(gpState.connected ? (padBadges[c.index] || String(c.index + 1)) : String(c.index + 1), c.x + c.w / 2, c.y + 48);
        ctx.font = "700 20px 'Segoe UI', sans-serif"; ctx.fillStyle = "#ffffff";
        ctx.fillText(c.item.name, c.x + c.w / 2, c.y + 94);
        ctx.font = "600 13px 'Segoe UI', sans-serif"; ctx.fillStyle = c.item.accent;
        ctx.fillText(`${c.item.stat} (Nv.${aragorn.upgrades[c.item.id] || 0})`, c.x + c.w / 2, c.y + 120);
        ctx.font = "500 12.5px 'Segoe UI', sans-serif"; ctx.fillStyle = "#c8d5e3";
        ctx.fillText(c.item.desc, c.x + c.w / 2, c.y + 158);
        ctx.font = "700 13px 'Segoe UI', sans-serif"; ctx.fillStyle = "#ffe89e";
        ctx.fillText("ELEGIR MEJORA", c.x + c.w / 2, c.y + 196);
      }
      ctx.restore();
    }

    export function drawShop() {
      const nextLvl = LEVELS[state.currentLevelIndex];
      const { compCards, upgradeCards, supplyCards } = getShopCardRects();
      ctx.save();
      ctx.fillStyle = "rgba(6, 10, 17, 0.92)";
      ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
      ctx.textAlign = "center";
      ctx.font = "700 32px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#e2cfa2";
      ctx.fillText("Campamento del Rey de Gondor", CONFIG.width / 2, 54);
      ctx.font = "600 15.5px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#ffd700";
      ctx.fillText(`Tus monedas: ${aragorn.coins}   ·   Vida: ${aragorn.hp}/${aragorn.maxHp}   ·   Flechas: ${aragorn.arrows}`, CONFIG.width / 2, 88);
      ctx.font = "500 13.5px 'Segoe UI', sans-serif";
      ctx.fillStyle = "#b8c7d9";
      ctx.fillText(
        gpState.connected
          ? "Stick/Cruceta: Navegar · [A] Reclutar/Comprar · [Start] Continuar al siguiente nivel"
          : "Recluta a un héroe (1 nivel) o compra mejoras permanentes:",
        CONFIG.width / 2, 120
      );

      let shopItemIdx = 0;
      const isPadSel = (idx) => Boolean(gpState.connected && (gpState.shopIndex || 0) === idx);

      for (const c of compCards) {
        const myIdx = shopItemIdx++;
        const owned = state.companion && state.companion.id === c.item.id;
        const hover = (mouse.screenX >= c.x && mouse.screenX <= c.x + c.w && mouse.screenY >= c.y && mouse.screenY <= c.y + c.h) || isPadSel(myIdx);
        ctx.fillStyle = owned ? "rgba(29, 77, 46, 0.85)" : (hover ? "rgba(28, 42, 60, 0.95)" : "rgba(15, 23, 35, 0.92)");
        ctx.fillRect(c.x, c.y, c.w, c.h);
        ctx.strokeStyle = owned ? "#63e6be" : (hover ? "#ffe066" : c.item.accent);
        ctx.lineWidth = hover || owned ? 2.5 : 1.5;
        ctx.strokeRect(c.x, c.y, c.w, c.h);
        ctx.fillStyle = c.item.accent;
        ctx.beginPath(); ctx.arc(c.x + c.w / 2, c.y + 30, 15, 0, Math.PI * 2); ctx.fill();
        ctx.font = "700 15px 'Segoe UI', sans-serif"; ctx.fillStyle = "#0b111a";
        ctx.fillText(c.item.name[0], c.x + c.w / 2, c.y + 36);
        ctx.font = "700 16.5px 'Segoe UI', sans-serif"; ctx.fillStyle = "#f4f8ff";
        ctx.fillText(c.item.name, c.x + c.w / 2, c.y + 68);
        ctx.font = "500 11.5px 'Segoe UI', sans-serif"; ctx.fillStyle = c.item.accent;
        ctx.fillText(c.item.title, c.x + c.w / 2, c.y + 86);
        ctx.fillStyle = "#c8d5e3";
        ctx.fillText(c.item.desc, c.x + c.w / 2, c.y + 112);
        ctx.font = "700 14.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = owned ? "#8ce99a" : (aragorn.coins >= c.item.cost ? "#ffd700" : "#e06c75");
        ctx.fillText(owned ? "CONTRATADO (1 nivel)" : `${c.item.cost} monedas`, c.x + c.w / 2, c.y + 144);
      }

      ctx.font = "600 13px 'Segoe UI', sans-serif"; ctx.fillStyle = "#e2cfa2";
      ctx.fillText("Mejoras permanentes de Aragorn", CONFIG.width / 2, 330);
      for (const u of upgradeCards) {
        const myIdx = shopItemIdx++;
        const hover = (mouse.screenX >= u.x && mouse.screenX <= u.x + u.w && mouse.screenY >= u.y && mouse.screenY <= u.y + u.h) || isPadSel(myIdx);
        ctx.fillStyle = hover ? "rgba(30, 44, 62, 0.96)" : "rgba(15, 23, 35, 0.92)";
        ctx.fillRect(u.x, u.y, u.w, u.h);
        ctx.strokeStyle = hover ? "#ffe066" : u.item.accent;
        ctx.lineWidth = hover ? 2.5 : 1.5;
        ctx.strokeRect(u.x, u.y, u.w, u.h);
        ctx.font = "700 15px 'Segoe UI', sans-serif"; ctx.fillStyle = u.item.accent;
        ctx.fillText(`${u.item.stat} (Nv.${u.level})`, u.x + u.w / 2, u.y + 26);
        ctx.font = "500 11px 'Segoe UI', sans-serif"; ctx.fillStyle = "#c8d5e3";
        ctx.fillText(u.item.name, u.x + u.w / 2, u.y + 48);
        ctx.font = "700 14px 'Segoe UI', sans-serif"; ctx.fillStyle = aragorn.coins >= u.cost ? "#ffd700" : "#e06c75";
        ctx.fillText(`${u.cost} monedas`, u.x + u.w / 2, u.y + 74);
      }

      for (const s of supplyCards) {
        const myIdx = shopItemIdx++;
        const boughtMap = s.item.id === "minimap" && aragorn.hasMinimap;
        const hover = (mouse.screenX >= s.x && mouse.screenX <= s.x + s.w && mouse.screenY >= s.y && mouse.screenY <= s.y + s.h) || isPadSel(myIdx);
        ctx.fillStyle = boughtMap ? "rgba(29, 77, 46, 0.85)" : (hover ? "rgba(28, 42, 60, 0.95)" : "rgba(15, 23, 35, 0.92)");
        ctx.fillRect(s.x, s.y, s.w, s.h);
        ctx.strokeStyle = boughtMap ? "#63e6be" : (hover ? "#ffe066" : "rgba(226, 207, 162, 0.5)");
        ctx.lineWidth = hover ? 2.5 : 1.5;
        ctx.strokeRect(s.x, s.y, s.w, s.h);
        ctx.font = "600 14px 'Segoe UI', sans-serif"; ctx.fillStyle = "#f0f5fa";
        ctx.fillText(s.item.name, s.x + s.w / 2, s.y + 23);
        ctx.font = "700 13.5px 'Segoe UI', sans-serif";
        ctx.fillStyle = boughtMap ? "#8ce99a" : (aragorn.coins >= s.item.cost ? "#ffd700" : "#e06c75");
        ctx.fillText(boughtMap ? "COMPRADO" : `${s.item.cost} monedas`, s.x + s.w / 2, s.y + 45);
      }

      if (state.shopMessageTimer > 0 && state.shopMessage) {
        ctx.font = "600 14.5px 'Segoe UI', sans-serif"; ctx.fillStyle = "#ffe89e";
        ctx.fillText(state.shopMessage, CONFIG.width / 2, 566);
      }

      const contIdx = shopItemIdx++;
      const bh = (mouse.screenX >= shopContinueButton.x && mouse.screenX <= shopContinueButton.x + shopContinueButton.width && mouse.screenY >= shopContinueButton.y && mouse.screenY <= shopContinueButton.y + shopContinueButton.height) || isPadSel(contIdx);
      ctx.fillStyle = bh ? "#276b41" : "#1b4d2e";
      ctx.fillRect(shopContinueButton.x, shopContinueButton.y, shopContinueButton.width, shopContinueButton.height);
      ctx.strokeStyle = bh ? "#ffe066" : "#e2cfa2"; ctx.lineWidth = bh ? 3 : 2;
      ctx.strokeRect(shopContinueButton.x, shopContinueButton.y, shopContinueButton.width, shopContinueButton.height);
      ctx.font = "700 16px 'Segoe UI', sans-serif"; ctx.fillStyle = "#ffffff";
      ctx.fillText(`Continuar al Nivel ${nextLvl.id} → (${gpState.connected ? "Start / A" : "Enter"})`, CONFIG.width / 2, shopContinueButton.y + 29);
      ctx.restore();
    }

    export function drawEndScreen() {
      const isWin = state.gameState === "victory";
      ctx.save();
      ctx.fillStyle = "rgba(6, 9, 15, 0.88)";
      ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
      const cy = CONFIG.height / 2 - 42;
      if (!isWin) {
        const bGrad = ctx.createLinearGradient(0, cy - 52, 0, cy + 44);
        bGrad.addColorStop(0, "rgba(0,0,0,0)");
        bGrad.addColorStop(0.5, "rgba(18, 4, 4, 0.92)");
        bGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = bGrad;
        ctx.fillRect(0, cy - 52, CONFIG.width, 96);
      }
      ctx.textAlign = "center";
      ctx.font = "700 48px Georgia, 'Segoe UI', serif";
      ctx.fillStyle = isWin ? "#ffd966" : "#c92a2a";
      ctx.fillText(isWin ? "¡Sauron ha caído · Victoria para Gondor!" : "H A S   C A Í D O", CONFIG.width / 2, cy);
      if (isWin) {
        ctx.font = "600 19px Georgia, 'Segoe UI', serif";
        ctx.fillStyle = "#f2e3bc";
        ctx.fillText("La Torre Oscura se derrumba y Aragorn es coronado Rey de Gondor", CONFIG.width / 2, cy + 36);
      }
      const lvlEnd = getCurrentLevel();
      const lvlNum = lvlEnd ? lvlEnd.id : (state.currentLevelIndex + 1);
      const lvlNom = lvlEnd ? ` (${lvlEnd.name})` : "";
      ctx.font = "500 16.5px 'Segoe UI', sans-serif"; ctx.fillStyle = "#d8e1eb";
      ctx.fillText(`Nivel alcanzado: ${lvlNum}/${NIVELES.length}${lvlNom}   ·   Enemigos derrotados: ${state.orcsDefeated}`, CONFIG.width / 2, CONFIG.height / 2 + 24);
      ctx.fillStyle = "#1b4d2e"; ctx.fillRect(restartButton.x, restartButton.y, restartButton.width, restartButton.height);
      ctx.strokeStyle = "#e2cfa2"; ctx.lineWidth = 2; ctx.strokeRect(restartButton.x, restartButton.y, restartButton.width, restartButton.height);
      ctx.font = "600 16px 'Segoe UI', sans-serif"; ctx.fillStyle = "#f4f8ff";
      const hasCp = Boolean(state.checkpoint && state.checkpoint.levelIndex === state.currentLevelIndex);
      const retryHint = gpState.connected ? "A / Start" : "R / Start";
      ctx.fillText(isWin ? `Jugar de nuevo (${retryHint})` : (hasCp ? `Reaparecer en Hoguera (${retryHint})` : `Reintentar (${retryHint})`), CONFIG.width / 2, restartButton.y + 30);
      if (!isWin) {
        ctx.font = "500 12px 'Segoe UI', sans-serif";
        ctx.fillStyle = "#9fb3c8";
        ctx.fillText(
          gpState.connected
            ? "Consejo: Bloquea con LT/LB al destello dorado (Parry) · Rueda con B en auras rojas · Remata con X"
            : "Consejo: Bloquea justo al destello dorado (Parry) · Rueda con C en avisos rojos · Remata con Clic Izq",
          CONFIG.width / 2, restartButton.y + 74
        );
      }
      ctx.restore();
    }

