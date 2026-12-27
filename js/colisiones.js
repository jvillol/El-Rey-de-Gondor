import { CONFIG } from "./datos.js";
import { state, to2DX, to2DY, getCurrentRoom, circleRectCollision, resolveObstacles } from "./estado.js";
import { to3DX, to3DZ, WATER_Y, getTerrainHeight3D, getTerrainHeight2D } from "./escena.js";

// Re-exporta utilidades base AABB/círculo para centralizar la física de colisiones en este módulo
export { circleRectCollision, resolveObstacles };

// =========================================================================
// FASE 8A · MOTOR DE ALTURAS NAVEGABLES (room.walkableSurfaces: plataformas y rampas)
// - Devuelve la altura Y más alta alcanzable (surfaceY <= yActual + 0.85) bajo (wx, wz).
// - Si no hay walkableSurfaces (Niveles 1, 2, 4 y 5), devuelve la altura base del terreno sin cambios.
// =========================================================================
export function obtenerAlturaSuelo(wx, wz, yActual = 0, roomOverride = null) {
  const room = roomOverride || getCurrentRoom();
  const usaPlanoBase0 = (state.activeBiomeType === "minas_tirith" || state.activeBiomeType === "moria" || state.activeBiomeType === "isengard" || state.activeBiomeType === "helm" || state.activeBiomeType === "mordor") &&
    room && room.walkableSurfaces && room.walkableSurfaces.length > 0;
  const baseTerrain = usaPlanoBase0
    ? 0
    : Math.max(WATER_Y - 0.16, getTerrainHeight3D(wx, wz));
  let bestY = baseTerrain;

  if (!room || !room.walkableSurfaces || room.walkableSurfaces.length === 0) {
    return bestY;
  }

  // Fase 18B + 19 + 22A + 22C + 22D · Al cruzar la Puerta de Niebla en arenas elevadas (Minas Tirith 4.5, Mordor 4.5, Helm 3.5, Moria 2.5), asegura apoyo inmediato
  if (state.activeBiomeType === "minas_tirith" && wz <= -25.0 && Math.abs(wx) <= 24.5 && ((room && room.fogGateCrossed) || yActual >= 2.8)) {
    bestY = Math.max(bestY, 4.5);
  } else if (state.activeBiomeType === "mordor" && wz <= -25.0 && Math.abs(wx) <= 27.5 && ((room && room.fogGateCrossed) || yActual >= 2.8)) {
    bestY = Math.max(bestY, 4.5);
  } else if (state.activeBiomeType === "moria" && wz <= -25.0 && Math.abs(wx) <= 22.5 && ((room && room.fogGateCrossed) || yActual >= 1.5)) {
    bestY = Math.max(bestY, 2.5);
  } else if (state.activeBiomeType === "helm" && wz <= -25.0 && Math.abs(wx) <= 24.5 && ((room && room.fogGateCrossed) || yActual >= 2.2)) {
    bestY = Math.max(bestY, 3.5);
  }

  const maxStepUp = (yActual !== undefined ? yActual : 0) + 1.05;
  const seamPad = 0.50; // Margen de solapamiento en uniones entre rampas, escaleras y plataformas (sin grietas al cruzar bordes)
  let foundSurfY = -999;
  for (let i = 0; i < room.walkableSurfaces.length; i++) {
    const s = room.walkableSurfaces[i];
    if (!s) continue;
    if (wx < s.minX - seamPad || wx > s.maxX + seamPad || wz < s.minZ - seamPad || wz > s.maxZ + seamPad) continue;
    let sy = 0;
    if (s.type === "ramp") {
      const t = s.axis === "x"
        ? Math.max(0, Math.min(1, (wx - s.minX) / Math.max(0.001, s.maxX - s.minX)))
        : Math.max(0, Math.min(1, (wz - s.minZ) / Math.max(0.001, s.maxZ - s.minZ)));
      sy = s.yStart + (s.yEnd - s.yStart) * t + 0.03;
    } else {
      sy = s.y || 0;
    }
    if (sy <= maxStepUp && sy > foundSurfY) {
      foundSurfY = sy;
    }
  }
  if (foundSurfY > -900) {
    // Soporta tanto superficies elevadas (y > 0) como fosas hundidas (ej. Fosas de Fundición de Isengard a y = -2.2)
    return usaPlanoBase0 ? Math.max(foundSurfY, (bestY > 0 ? bestY : -999)) : Math.max(bestY, foundSurfY);
  }
  return bestY;
}

export function obtenerAlturaSuelo2D(x2D, y2D, yActual = 0, roomOverride = null) {
  return obtenerAlturaSuelo(to3DX(x2D), to3DZ(y2D), yActual, roomOverride);
}

// Resolución deslizante limpia (empuje fuera de AABB/círculo en 3 pasadas con margen de radio)
// para que Aragorn, compañeros y enemigos jamás atraviesen ni se enganchen en columnas, pedestales, barriles, cajas, rocas, vallas
// ni por debajo de plataformas elevadas (surfaceY > yActual + 0.85).
export function resolverColisionesSolidasConProps(entity, room) {
  if (!entity || !room) return;
  resolveObstacles(entity, room);
  const bCols = room.biomeColliders;
  const wSurfs = room.walkableSurfaces;
  if ((!bCols || bCols.length === 0) && (!wSurfs || wSurfs.length === 0)) return;

  const r = Math.max(14, (entity.radius || 18) + 2);
  const ez = entity.z !== undefined ? entity.z : obtenerAlturaSuelo2D(entity.x, entity.y, 0, room);

  const resolverCaja = (minX, maxX, minY, maxY) => {
    const closestX = Math.max(minX, Math.min(entity.x, maxX));
    const closestY = Math.max(minY, Math.min(entity.y, maxY));
    const dx = entity.x - closestX;
    const dy = entity.y - closestY;
    const distSq = dx * dx + dy * dy;
    if (distSq >= r * r) return false;
    if (distSq > 1e-6) {
      const dist = Math.sqrt(distSq);
      const overlap = r - dist + 0.5;
      entity.x += (dx / dist) * overlap;
      entity.y += (dy / dist) * overlap;
    } else {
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
    return true;
  };

  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    if (bCols) {
      for (let i = 0; i < bCols.length; i++) {
        const c = bCols[i];
        if (!c || c.disabled) continue;
        const topY = (c.baseY || 0) + (c.h3D !== undefined ? c.h3D : 6.0);
        if (ez >= topY - 0.30) continue; // Permite saltar sobre obstáculos bajos
        if (resolverCaja(Math.min(c.x, c.x + c.w), Math.max(c.x, c.x + c.w), Math.min(c.y, c.y + c.h), Math.max(c.y, c.y + c.h))) {
          pushed = true;
        }
      }
    }
    // Fase 13 · Plataformas Y costados altos de rampas (surfaceY > ez + 0.95) actúan como paredes sólidas horizontales (prohibido meterse debajo)
    if (wSurfs) {
      const ewx = to3DX(entity.x), ewz = to3DZ(entity.y);
      for (let i = 0; i < wSurfs.length; i++) {
        const s = wSurfs[i];
        if (!s) continue;
        let surfH = 0;
        if (s.type === "platform") {
          surfH = s.y || 0;
        } else if (s.type === "ramp") {
          const t = s.axis === "x"
            ? Math.max(0, Math.min(1, (ewx - s.minX) / Math.max(0.001, s.maxX - s.minX)))
            : Math.max(0, Math.min(1, (ewz - s.minZ) / Math.max(0.001, s.maxZ - s.minZ)));
          surfH = s.yStart + (s.yEnd - s.yStart) * t;
        } else {
          continue;
        }
        if (surfH <= ez + 1.05) continue;
        const minX = to2DX(s.minX), maxX = to2DX(s.maxX);
        const minY = to2DY(s.minZ), maxY = to2DY(s.maxZ);
        if (resolverCaja(Math.min(minX, maxX), Math.max(minX, maxX), Math.min(minY, maxY), Math.max(minY, maxY))) {
          pushed = true;
        }
      }
    }
    if (!pushed) break;
  }

  // Fase 18B + 23D · Sin barreras traseras legacy entre zonas abiertas (desactiva siempre room1Cleared/room2RearLocked para garantizar ida y vuelta en los 5 niveles)
  if (room.room1Cleared) room.room1Cleared = false;
  if (room.room2RearLocked) room.room2RearLocked = false;
  // Fase 23B · Durante la defensa del Muro del Bajo (Abismo de Helm), acota el tramo defendido entre ambas barreras (-21.4..15.4)
  if (state.activeBiomeType === "helm" && room.helmSiege && room.helmSiege.phase === "combat") {
    const ewxH = to3DX(entity.x), ewzH = to3DZ(entity.y);
    if (ewzH >= 61.0 && ewzH <= 77.0 && ez >= 1.8) {
      if (ewxH < -21.4) entity.x = to2DX(-21.4);
      else if (ewxH > 15.4) entity.x = to2DX(15.4);
    }
  }

  // Fase 22D · Salvaguarda de lava en Mordor: si cualquier entidad cayese por debajo de y < -1.5, recibe daño de fuego y regresa a suelo válido
  if (state.activeBiomeType === "mordor") {
    const ezNow = entity.z !== undefined ? entity.z : ez;
    if (ezNow < -1.5) {
      if (entity.hp > 0 && (!entity._lavaTick || performance.now() - entity._lavaTick > 900)) {
        entity._lavaTick = performance.now();
        entity.hp = Math.max(1, entity.hp - 12);
      }
      entity.x = to2DX(0);
      entity.y = to2DY(to3DZ(entity.y) < 28 ? 8.0 : 43.0);
      entity.z = 0.0;
      if (entity.vz !== undefined) entity.vz = 0;
    }
  }

  // Fase 19 + 22A + 22C + 22D · Al cruzar la Puerta de Niebla en arenas elevadas (Minas Tirith 4.5, Mordor 4.5, Helm 3.5, Moria 2.5), garantiza apoyo superior
  if ((state.activeBiomeType === "minas_tirith" || state.activeBiomeType === "mordor" || state.activeBiomeType === "moria" || state.activeBiomeType === "helm") && room.fogGateCrossed && (entity.isPlayer || entity.weapon !== undefined)) {
    const arenaY = (state.activeBiomeType === "minas_tirith" || state.activeBiomeType === "mordor") ? 4.5 : (state.activeBiomeType === "helm" ? 3.5 : 2.5);
    if (to3DZ(entity.y) > -30.5) {
      entity.y = to2DY(-31.8);
    }
    if (entity.z !== undefined && entity.z < arenaY) {
      entity.z = arenaY;
      if (entity.vz && entity.vz < 0) entity.vz = 0;
    }
  }

  // Impide que la altura Y (entity.z) baje jamás por debajo del suelo/rampa/plataforma (evita caer a través del suelo al saltar/rodar)
  const minFloorZ = obtenerAlturaSuelo2D(entity.x, entity.y, entity.z !== undefined ? entity.z : ez, room);
  if (entity.z !== undefined && entity.z < minFloorZ) {
    entity.z = minFloorZ;
    if (entity.vz && entity.vz < 0) entity.vz = 0;
  }
}

// Fase 9D · Desactiva y elimina permanentemente el colisionador sólido de un atajo al abrirlo
export function desactivarColisionAtajo(room, shortcutTag) {
  if (!room || !room.biomeColliders || !shortcutTag) return;
  for (let i = room.biomeColliders.length - 1; i >= 0; i--) {
    const c = room.biomeColliders[i];
    if (c && c.shortcutTag === shortcutTag) {
      c.disabled = true;
      room.biomeColliders.splice(i, 1);
    }
  }
}

// Acota una entidad dentro de los muros exteriores del mapa
export function acotarEntidadAMuros(entity) {
  if (!entity) return;
  const r = entity.radius || 18;
  const minX = CONFIG.wallThickness + r, maxX = CONFIG.worldWidth - CONFIG.wallThickness - r;
  const minY = CONFIG.wallThickness + r, maxY = CONFIG.worldHeight - CONFIG.wallThickness - r;
  entity.x = Math.max(minX, Math.min(maxX, entity.x));
  entity.y = Math.max(minY, Math.min(maxY, entity.y));
}

// Acota a un enemigo/jefe dentro de los límites de su zona (Arena del Jefe vs distrito abierto)
export function acotarEnemigoASala(orc) {
  if (!orc) return;
  if (orc.isBoss || orc.campId === 99 || orc.roomStage === 3) {
    if (state.activeBiomeType === "minas_tirith") {
      // Fase 18B · Plaza de la Ciudadela y el Árbol Blanco (48m x 48m centrada en x=0, wz ∈ [-74, -26])
      orc.x = Math.max(to2DX(-22.2), Math.min(to2DX(22.2), orc.x));
      orc.y = Math.max(to2DY(-72.2), Math.min(to2DY(-28.0), orc.y));
    } else if (state.activeBiomeType === "moria") {
      // Fase 22A · Abismo de la Llama de Udûn (44m x 44m, wx ∈ [-22, 22], wz ∈ [-70, -26])
      orc.x = Math.max(to2DX(-20.5), Math.min(to2DX(20.5), orc.x));
      orc.y = Math.max(to2DY(-68.5), Math.min(to2DY(-28.0), orc.y));
    } else if (state.activeBiomeType === "isengard") {
      // Fase 22B · Anillo de Orthanc (46m x 46m, wx ∈ [-23, 23], wz ∈ [-72, -26])
      orc.x = Math.max(to2DX(-21.2), Math.min(to2DX(21.2), orc.x));
      orc.y = Math.max(to2DY(-70.2), Math.min(to2DY(-28.0), orc.y));
    } else if (state.activeBiomeType === "helm") {
      // Fase 22C · Plaza del Cuerno de Cuernavilla (48m x 48m, wx ∈ [-24, 24], wz ∈ [-74, -26])
      orc.x = Math.max(to2DX(-22.2), Math.min(to2DX(22.2), orc.x));
      orc.y = Math.max(to2DY(-72.2), Math.min(to2DY(-28.0), orc.y));
    } else if (state.activeBiomeType === "mordor") {
      // Fase 22D · Meseta del Ojo de Sauron (54m x 54m, wx ∈ [-27, 27], wz ∈ [-80, -26])
      orc.x = Math.max(to2DX(-25.2), Math.min(to2DX(25.2), orc.x));
      orc.y = Math.max(to2DY(-78.2), Math.min(to2DY(-28.0), orc.y));
    } else {
      orc.x = Math.max(to2DX(-20.2), Math.min(to2DX(20.2), orc.x));
      orc.y = Math.max(to2DY(-71.5), Math.min(to2DY(-28.4), orc.y));
    }
  } else if (state.activeBiomeType === "minas_tirith") {
    // Fase 18B · Distrito abierto de Minas Tirith (incluye Atalaya Oeste hasta wx=-55 y Plaza Baja hasta wz=82)
    orc.x = Math.max(to2DX(-53.5), Math.min(to2DX(22.0), orc.x));
    orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(80.5), orc.y));
  } else if (state.activeBiomeType === "moria") {
    // Fase 22A · Cruz Subterránea de Moria (Oeste Vestíbulo hasta -62, Este Forja hasta +44, Norte Puente hasta -24.4)
    orc.x = Math.max(to2DX(-60.5), Math.min(to2DX(42.5), orc.x));
    orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(64.5), orc.y));
  } else if (state.activeBiomeType === "isengard") {
    // Fase 22B · Semicírculo industrial en L de Isengard (Brecha Oeste -46, Fosas Este +74, Calzada -24..14, Dique +22..36)
    orc.x = Math.max(to2DX(-44.5), Math.min(to2DX(72.5), orc.x));
    orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(80.5), orc.y));
  } else if (state.activeBiomeType === "helm") {
    // Fase 22C · Frente horizontal Oeste↔Este + Repliegue del Abismo de Helm (wx ∈ [-70, +70], wz ∈ [-24.4, 80.5])
    orc.x = Math.max(to2DX(-70.0), Math.min(to2DX(70.0), orc.x));
    orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(80.5), orc.y));
  } else if (state.activeBiomeType === "mordor") {
    // Fase 22D · Tridente Volcánico de Mordor (Bastión Cirith -74 hasta Fraguas +74, wz ∈ [-24.4, 80.5])
    orc.x = Math.max(to2DX(-72.0), Math.min(to2DX(72.0), orc.x));
    orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(80.5), orc.y));
  } else {
    // Zonas abiertas sin barrera intermedia rígida (solo tope antes de la Puerta de Niebla)
    orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(70.5), orc.y));
  }
}
