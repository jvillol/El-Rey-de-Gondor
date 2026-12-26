import { CONFIG } from "./datos.js";
import { to2DX, to2DY, circleRectCollision, resolveObstacles } from "./estado.js";
import { WATER_Y, getTerrainHeight2D } from "./escena.js";

// Re-exporta utilidades base AABB/círculo para centralizar la física de colisiones en este módulo
export { circleRectCollision, resolveObstacles };

// Resolución deslizante limpia (empuje fuera de AABB/círculo en 3 pasadas con margen de radio)
// para que Aragorn, compañeros y enemigos jamás atraviesen ni se enganchen en columnas, pedestales, barriles, cajas, rocas o vallas.
export function resolverColisionesSolidasConProps(entity, room) {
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

// Acota una entidad dentro de los muros exteriores del mapa
export function acotarEntidadAMuros(entity) {
  if (!entity) return;
  const r = entity.radius || 18;
  const minX = CONFIG.wallThickness + r, maxX = CONFIG.worldWidth - CONFIG.wallThickness - r;
  const minY = CONFIG.wallThickness + r, maxY = CONFIG.worldHeight - CONFIG.wallThickness - r;
  entity.x = Math.max(minX, Math.min(maxX, entity.x));
  entity.y = Math.max(minY, Math.min(maxY, entity.y));
}

// Acota a un enemigo/jefe dentro de los límites de su sala asignada (Sala 1, Sala 2 o Arena del Jefe)
export function acotarEnemigoASala(orc) {
  if (!orc) return;
  if (orc.isBoss || orc.campId === 99 || orc.roomStage === 3) {
    orc.x = Math.max(to2DX(-20.2), Math.min(to2DX(20.2), orc.x));
    orc.y = Math.max(to2DY(-71.5), Math.min(to2DY(-28.4), orc.y));
  } else if (orc.roomStage === 1) {
    orc.y = Math.max(to2DY(33.6), Math.min(to2DY(70.5), orc.y));
  } else {
    orc.y = Math.max(to2DY(-24.4), Math.min(to2DY(30.4), orc.y));
  }
}
