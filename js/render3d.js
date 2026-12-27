import * as THREE from "three";
import { CONFIG, COMBATE_SOULS } from "./datos.js";
import { state, aragorn, S, getCurrentRoom, getBowMaxCharge } from "./estado.js";
import {
  to3DX, to3DZ, WATER_Y, getTerrainHeight3D, getTerrainHeight2D,
  renderer, scene, camera, camState, ambientLight, hemiLight, dirLight, fillLight, heroLight,
  skyGroup, ambCount, ambPositions, ambPhases, ambGeo, ambParticles,
  sharedWaterBumpTex, sharedFogGateTex, torchLights, campBonfire3D, aragornMesh, grupoEscenario, fxGroup
} from "./escena.js";
import { isSprintHeld } from "./controles.js";
import { activarImpactoEnemigo, desactivarImpactoEnemigo, clavarPiesEnSuelo } from "./modelosLoader.js";
import {
  aplicarRelieveOrganicoMalla, crearRocaPBR, crearFranjaCaminoGravilla,
  obtenerMaterialPBRBioma, aplicarMaterialesPBRAlEscenario, aplicarAtmosferaEpicaNivel,
  activeFireEmitters, limpiarFuegosActivos, crearLlamaYChispas3D, actualizarFuegosActivos,
  crearTexturaParticulaCircularSuave, inicializarEntornoIBL, normalizarMaterialesModelo3D
} from "./materialesPBR.js";
import { obtenerMallasOclusorasCamara, actualizarCamara3D } from "./camara.js";
import { obtenerAlturaSuelo2D } from "./colisiones.js";
import { contarEnemigosRestantesNivel } from "./niveles.js";
import { spawnParticles } from "./pools.js";

// =========================================================================
// FASE 9B + 11B · ESTELA FINA DE ANDÚRIL, TEXTURA CIRCULAR SUAVE Y POOLS DE CHISPAS/CENIZAS
// =========================================================================
const SOFT_CIRCLE_PARTICLE_TEX = crearTexturaParticulaCircularSuave();

// Aplica la textura radial circular suave al PointsMaterial ambiental (elimina cuadrados duros)
if (ambParticles && ambParticles.material) {
  ambParticles.material.map = SOFT_CIRCLE_PARTICLE_TEX;
  ambParticles.material.transparent = true;
  ambParticles.material.depthWrite = false;
  ambParticles.material.alphaTest = 0.02;
  ambParticles.material.needsUpdate = true;
}

function crearTexturaEstelaEspada() {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0.0, "rgba(255, 255, 255, 0.0)");
  grad.addColorStop(0.55, "rgba(255, 255, 255, 0.35)");
  grad.addColorStop(0.88, "rgba(255, 255, 255, 0.95)");
  grad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 64);
  // Suaviza bordes superior e inferior del arco
  g.globalCompositeOperation = "destination-in";
  const vGrad = g.createLinearGradient(0, 0, 0, 64);
  vGrad.addColorStop(0.0, "rgba(255, 255, 255, 0.0)");
  vGrad.addColorStop(0.42, "rgba(255, 255, 255, 0.85)");
  vGrad.addColorStop(0.58, "rgba(255, 255, 255, 0.85)");
  vGrad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
  g.fillStyle = vGrad;
  g.fillRect(0, 0, 128, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { sharedAsset: true };
  return tex;
}
const SLASH_TRAIL_TEX = crearTexturaEstelaEspada();

// Fase 18A · Renderizador cinematográfico (ACESFilmic, SRGB, PCFSoftShadowMap con frustum dinámico 45m) + selector Calidad Alta/Media
export function aplicarCalidadGrafica(calidad = "high") {
  state.graphicsQuality = calidad === "medium" ? "medium" : "high";
  const esAlta = state.graphicsQuality === "high";
  if (renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = state.currentBiomeExposure || 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const maxPR = esAlta ? (state.activeBiomeType === "minas_tirith" ? 1.25 : 1.5) : 1.05;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPR));
  }
  if (dirLight) {
    dirLight.castShadow = true;
    const sz = esAlta ? 2048 : 1024;
    if (dirLight.shadow.mapSize.width !== sz) {
      dirLight.shadow.mapSize.set(sz, sz);
      if (dirLight.shadow.map) {
        dirLight.shadow.map.dispose();
        dirLight.shadow.map = null;
      }
    }
    dirLight.shadow.camera.left = -24;
    dirLight.shadow.camera.right = 24;
    dirLight.shadow.camera.top = 24;
    dirLight.shadow.camera.bottom = -24;
    dirLight.shadow.camera.near = 4;
    dirLight.shadow.camera.far = 115;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.normalBias = 0.04;
    dirLight.shadow.camera.updateProjectionMatrix();
  }
}
aplicarCalidadGrafica("high");
inicializarEntornoIBL(renderer);

let _andurilTrailMesh = null;
let _andurilTrailTimer = 0;
let _andurilTrailDur = 0.18;

// Fase 16 · Visor de depuración de colisiones [F9] (rojo: biomeColliders, verde: walkableSurfaces)
let _debugColGroup = null;
let _debugColKey = "";
function actualizarVisorColisionesF9() {
  if (!state.debugCollidersF9) {
    if (_debugColGroup) _debugColGroup.visible = false;
    return;
  }
  const room = getCurrentRoom();
  if (!room) return;
  const key = `${state.tokenCargaNivel || 0}_${(room.biomeColliders || []).length}_${(room.walkableSurfaces || []).length}`;
  if (!_debugColGroup) {
    _debugColGroup = new THREE.Group();
    _debugColGroup.name = "DebugCollidersF9";
    scene.add(_debugColGroup);
  }
  _debugColGroup.visible = true;
  if (_debugColKey === key) return;
  _debugColKey = key;
  while (_debugColGroup.children.length > 0) {
    const ch = _debugColGroup.children.pop();
    if (ch.geometry) ch.geometry.dispose();
  }
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, wireframe: true, transparent: true, opacity: 0.72, depthTest: true });
  const grnMat = new THREE.MeshBasicMaterial({ color: 0x38d96b, wireframe: true, transparent: true, opacity: 0.85, depthTest: true });

  for (const c of (room.biomeColliders || [])) {
    if (!c || c.disabled) continue;
    const minX = to3DX(Math.min(c.x, c.x + c.w)), maxX = to3DX(Math.max(c.x, c.x + c.w));
    const minZ = to3DZ(Math.min(c.y, c.y + c.h)), maxZ = to3DZ(Math.max(c.y, c.y + c.h));
    const w3 = Math.max(0.25, Math.abs(maxX - minX));
    const d3 = Math.max(0.25, Math.abs(maxZ - minZ));
    const h3 = Math.max(0.6, Math.min(12.0, c.h3D !== undefined ? c.h3D : 6.0));
    const baseY = Math.max(-1.0, c.baseY !== undefined ? c.baseY : 0);
    const box = new THREE.Mesh(new THREE.BoxGeometry(w3, h3, d3), redMat);
    box.position.set((minX + maxX) * 0.5, baseY + h3 * 0.5, (minZ + maxZ) * 0.5);
    _debugColGroup.add(box);
  }

  for (const s of (room.walkableSurfaces || [])) {
    if (!s) continue;
    const w3 = Math.max(0.3, s.maxX - s.minX);
    const d3 = Math.max(0.3, s.maxZ - s.minZ);
    const cx = (s.minX + s.maxX) * 0.5, cz = (s.minZ + s.maxZ) * 0.5;
    if (s.type === "ramp") {
      const dy = (s.yEnd || 0) - (s.yStart || 0);
      const yMid = ((s.yStart || 0) + (s.yEnd || 0)) * 0.5;
      const span = s.axis === "x" ? w3 : d3;
      const slopeLen = Math.hypot(span, dy);
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(s.axis === "x" ? slopeLen : w3, s.axis === "x" ? d3 : slopeLen, 2, 2),
        grnMat
      );
      plane.rotation.x = -Math.PI / 2;
      const ang = Math.atan2(dy, span);
      if (s.axis === "x") plane.rotation.y = 0, plane.rotation.z = ang;
      else plane.rotation.x = -Math.PI / 2 - ang;
      plane.position.set(cx, yMid + 0.08, cz);
      _debugColGroup.add(plane);
    } else {
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(w3, d3, 2, 2), grnMat);
      plane.rotation.x = -Math.PI / 2;
      plane.position.set(cx, (s.y || 0) + 0.08, cz);
      _debugColGroup.add(plane);
    }
  }
}

export function activarEstelaAnduril(esRemate = false) {
  if (!_andurilTrailMesh) {
    const geo = new THREE.RingGeometry(1.38, 1.92, 22, 1, -Math.PI * 0.56, Math.PI * 1.12);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x9fd9ff, map: SLASH_TRAIL_TEX, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false
    });
    _andurilTrailMesh = new THREE.Mesh(geo, mat);
    _andurilTrailMesh.position.set(0, 1.32, 0.25);
    _andurilTrailMesh.visible = false;
    _andurilTrailMesh.renderOrder = 6;
    aragornMesh.add(_andurilTrailMesh);
  }
  _andurilTrailDur = COMBATE_SOULS.slashTrailDur || 0.18;
  _andurilTrailTimer = _andurilTrailDur;
  _andurilTrailMesh.visible = true;
  _andurilTrailMesh.material.color.setHex(esRemate ? 0xffd86b : 0x9fd9ff);
  const sc = esRemate ? 1.24 : 1.06;
  _andurilTrailMesh.scale.set(sc, 1, sc);
  _andurilTrailMesh.rotation.set(esRemate ? 0.10 : -0.06, -0.75, 0.14);
}

const METAL_SPARK_POOL_SIZE = 28;
const METAL_SPARK_GEO = new THREE.PlaneGeometry(0.055, 0.095);
const METAL_SPARK_MAT_GOLD = new THREE.MeshBasicMaterial({
  color: 0xffdf73, map: SOFT_CIRCLE_PARTICLE_TEX, transparent: true, opacity: 0.90,
  alphaTest: 0.02, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
});
const METAL_SPARK_MAT_WHITE = new THREE.MeshBasicMaterial({
  color: 0xffffff, map: SOFT_CIRCLE_PARTICLE_TEX, transparent: true, opacity: 0.90,
  alphaTest: 0.02, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
});
const metalSparksPool = [];
for (let i = 0; i < METAL_SPARK_POOL_SIZE; i++) {
  const m = new THREE.Mesh(METAL_SPARK_GEO, i % 2 === 0 ? METAL_SPARK_MAT_GOLD : METAL_SPARK_MAT_WHITE);
  m.visible = false;
  m.renderOrder = 6;
  fxGroup.add(m);
  metalSparksPool.push({ mesh: m, active: false, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.30 });
}

// Fase 10B + 11B + 12 · Pool reciclado de cenizas oscuras/humo con textura circular suave y billboarding a cámara
const ASH_POOL_SIZE = 32;
const ASH_GEO = new THREE.PlaneGeometry(0.15, 0.15);
const ASH_MAT_DARK = new THREE.MeshBasicMaterial({
  color: 0x2a272a, map: SOFT_CIRCLE_PARTICLE_TEX, transparent: true, opacity: 0.72,
  alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide
});
const ASH_MAT_EMBER = new THREE.MeshBasicMaterial({
  color: 0xd96226, map: SOFT_CIRCLE_PARTICLE_TEX, transparent: true, opacity: 0.80,
  alphaTest: 0.02, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
});
const ashPool = [];
for (let i = 0; i < ASH_POOL_SIZE; i++) {
  const m = new THREE.Mesh(ASH_GEO, i % 4 === 0 ? ASH_MAT_EMBER : ASH_MAT_DARK);
  m.visible = false;
  m.renderOrder = 5;
  fxGroup.add(m);
  ashPool.push({ mesh: m, active: false, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.60 });
}

export function dispararCenizasMuerte3D(x2D, y2D, count = 10, radio = 0.8) {
  const wx = to3DX(x2D), wz = to3DZ(y2D);
  const wy = obtenerAlturaSuelo2D(x2D, y2D, 0) + 0.55;
  let spawned = 0;
  for (let i = 0; i < ashPool.length && spawned < count; i++) {
    const a = ashPool[i];
    if (a.active) continue;
    a.active = true;
    const ang = Math.random() * Math.PI * 2;
    const r = Math.random() * radio;
    a.vx = Math.cos(ang) * (0.4 + Math.random() * 1.1);
    a.vy = 1.2 + Math.random() * 2.2;
    a.vz = Math.sin(ang) * (0.4 + Math.random() * 1.1);
    a.maxLife = 0.55 + Math.random() * 0.35;
    a.life = a.maxLife;
    a.mesh.position.set(wx + Math.cos(ang) * r, wy + Math.random() * 1.1, wz + Math.sin(ang) * r);
    a.mesh.scale.setScalar(0.8 + Math.random() * 0.9);
    a.mesh.visible = true;
    spawned++;
  }
}

export function dispararChispasMetalicas3D(x2D, y2D, count = 12) {
  const wx = to3DX(x2D), wz = to3DZ(y2D);
  const wy = obtenerAlturaSuelo2D(x2D, y2D, 0) + 1.35;
  let spawned = 0;
  for (let i = 0; i < metalSparksPool.length && spawned < count; i++) {
    const sp = metalSparksPool[i];
    if (sp.active) continue;
    sp.active = true;
    const ang = Math.random() * Math.PI * 2;
    const spd = 3.2 + Math.random() * 5.4;
    sp.vx = Math.cos(ang) * spd;
    sp.vy = 2.4 + Math.random() * 4.2;
    sp.vz = Math.sin(ang) * spd;
    sp.maxLife = 0.24 + Math.random() * 0.18;
    sp.life = sp.maxLife;
    sp.mesh.position.set(wx, wy, wz);
    sp.mesh.scale.setScalar(0.85 + Math.random() * 0.45);
    sp.mesh.visible = true;
    spawned++;
  }
}

function actualizarEfectosCombate3D(dt) {
  if (_andurilTrailMesh && _andurilTrailTimer > 0) {
    _andurilTrailTimer = Math.max(0, _andurilTrailTimer - dt);
    const p = 1 - _andurilTrailTimer / Math.max(0.01, _andurilTrailDur);
    _andurilTrailMesh.rotation.y = -0.85 + p * 1.9;
    _andurilTrailMesh.material.opacity = Math.sin(p * Math.PI) * 0.28;
    if (_andurilTrailTimer <= 0) _andurilTrailMesh.visible = false;
  }
  for (let i = 0; i < metalSparksPool.length; i++) {
    const sp = metalSparksPool[i];
    if (!sp.active) continue;
    sp.life -= dt;
    if (sp.life <= 0) {
      sp.active = false;
      sp.mesh.visible = false;
      continue;
    }
    sp.vy -= 18.5 * dt; // Gravedad realista sobre las chispas metálicas
    sp.mesh.position.x += sp.vx * dt;
    sp.mesh.position.y += sp.vy * dt;
    sp.mesh.position.z += sp.vz * dt;
    sp.mesh.quaternion.copy(camera.quaternion);
    const ratio = sp.life / sp.maxLife;
    sp.mesh.scale.setScalar(Math.max(0.15, ratio * 0.9));
  }
  for (let i = 0; i < ashPool.length; i++) {
    const a = ashPool[i];
    if (!a.active) continue;
    a.life -= dt;
    if (a.life <= 0) {
      a.active = false;
      a.mesh.visible = false;
      continue;
    }
    a.mesh.position.x += a.vx * dt;
    a.mesh.position.y += a.vy * dt;
    a.mesh.position.z += a.vz * dt;
    a.mesh.quaternion.copy(camera.quaternion);
    const sc = Math.max(0.05, (a.life / a.maxLife) * 1.05);
    a.mesh.scale.setScalar(sc);
  }
}

// Re-exporta los helpers extraídos a materialesPBR.js y camara.js para mantener compatibilidad total con otros módulos
export {
  aplicarRelieveOrganicoMalla, crearRocaPBR, crearFranjaCaminoGravilla,
  obtenerMaterialPBRBioma, aplicarMaterialesPBRAlEscenario, aplicarAtmosferaEpicaNivel,
  activeFireEmitters, limpiarFuegosActivos, crearLlamaYChispas3D,
  obtenerMallasOclusorasCamara, actualizarCamara3D
};

// Garantiza en CADA frame que solo se vea el arma equipada de Aragorn (espada .glb en mano derecha / arco .glb en mano izquierda).
// Recorre una sola vez el esqueleto para registrar todos los contenedores "Arma_*" (aunque hubiera duplicados) y los fuerza cada frame.
function aplicarArmaActivaAragorn(u) {
  const gi = u && u.glbInst;
  if (!gi || !gi.clon) return;
  if (!gi._armasAragorn) {
    const lista = [];
    gi.clon.traverse((n) => {
      if (!n.name || !n.name.startsWith("Arma_")) return;
      if (/arco/i.test(n.name)) lista.push({ obj: n, tipo: "arco" });
      else if (/espada/i.test(n.name)) lista.push({ obj: n, tipo: "espada" });
    });
    gi._armasAragorn = lista;
  }
  const arcoEquipado = aragorn.weapon === "bow";
  for (const a of gi._armasAragorn) a.obj.visible = (a.tipo === "arco") ? arcoEquipado : !arcoEquipado;
  if (gi.armaDerechaObj) gi.armaDerechaObj.visible = !arcoEquipado;
  if (gi.armaIzquierdaObj) gi.armaIzquierdaObj.visible = arcoEquipado;
}

    export function sync3DScene(dt = 0.016) {
      // Parpadeo orgánico de los halos aditivos de hogueras, antorchas y braseros (0 PointLights dinámicas)
      for (let i = 0; i < torchLights.length; i++) {
        const tl = torchLights[i];
        if (tl.mat) {
          const wave = Math.sin(state.worldTime * 10.5 + tl.phase) * 0.08 + Math.cos(state.worldTime * 17.3 + tl.phase * 1.7) * 0.04;
          tl.mat.opacity = Math.max(0.16, tl.baseOpacity + wave);
          const sc = 1.0 + wave * 0.55;
          tl.mesh.scale.setScalar(sc);
        } else if (tl.light) {
          tl.light.intensity =
            tl.baseInt +
            Math.sin(state.worldTime * 10.5 + tl.phase) * (tl.baseInt * 0.22) +
            Math.cos(state.worldTime * 17.3 + tl.phase * 1.7) * (tl.baseInt * 0.10);
        }
      }

      // Fase 3: anima llamas/chispas reales y recoloca el pool fijo de 4 PointLight en los 4 fuegos más cercanos a Aragorn
      actualizarFuegosActivos();
      // Fase 9B: actualiza estela de Andúril y chispas metálicas con gravedad
      actualizarEfectosCombate3D(dt > 0 ? dt : 0.016);
      // Fase 16 + 18A: visor de colisiones [F9] y ocultar cualquier reja residual en Minas Tirith
      actualizarVisorColisionesF9();
      if (state.activeBiomeType === "minas_tirith" && state.roomGate1Mesh) {
        state.roomGate1Mesh.visible = false;
      }
      if (state.roomPortalMesh && state.roomPortalMesh.visible) {
        if (state.roomPortalMesh.userData && state.roomPortalMesh.userData.portalRing) {
          state.roomPortalMesh.userData.portalRing.rotation.z = state.worldTime * 2.1;
          if (state.roomPortalMesh.userData.graceCore) {
            state.roomPortalMesh.userData.graceCore.rotation.y = state.worldTime * 2.6;
            state.roomPortalMesh.userData.graceCore.position.y = 0.72 + Math.sin(state.worldTime * 3.4) * 0.08;
          }
        } else {
          state.roomPortalMesh.rotation.y = state.worldTime * 1.8;
        }
      }
      // Animación de bruma viva en la Puerta de Niebla translúcida estilo Dark Souls
      sharedFogGateTex.offset.x = (sharedFogGateTex.offset.x + dt * 0.09) % 1;
      sharedFogGateTex.offset.y = (sharedFogGateTex.offset.y + dt * 0.045) % 1;
      if (state.roomFogGateMesh && state.roomFogGateMesh.userData) {
        const fgu = state.roomFogGateMesh.userData;
        if (fgu.fogMatFront && fgu.fogMatFront.map) {
          fgu.fogMatFront.map.offset.y = (fgu.fogMatFront.map.offset.y + dt * 0.075) % 1;
          fgu.fogMatFront.map.offset.x = (fgu.fogMatFront.map.offset.x + dt * 0.032) % 1;
        }
        if (fgu.fogMatGlow && fgu.fogMatGlow.map) {
          fgu.fogMatGlow.map.offset.y = (fgu.fogMatGlow.map.offset.y - dt * 0.055 + 1) % 1;
          fgu.fogMatGlow.map.offset.x = (fgu.fogMatGlow.map.offset.x - dt * 0.025 + 1) % 1;
        }
      }
      if (state.roomShrineMesh && state.roomShrineMesh.userData) {
        if (state.roomShrineMesh.userData.water) {
          state.roomShrineMesh.userData.water.rotation.y = state.worldTime * 1.4;
          state.roomShrineMesh.userData.water.position.y = 0.68 + Math.sin(state.worldTime * 3.2) * 0.06;
        }
        if (state.roomShrineMesh.userData.floorRing) {
          state.roomShrineMesh.userData.floorRing.rotation.z = state.worldTime * 0.45;
        }
      }
      if (state.roomBossMarkerMesh && state.roomBossMarkerMesh.userData) {
        const curRoomRef = getCurrentRoom();
        const bmu = state.roomBossMarkerMesh.userData;
        const hideEmblem = Boolean(curRoomRef && (curRoomRef.bossDefeated || curRoomRef.orcs.some((o) => o.isBoss)));
        if (bmu.emblem) {
          bmu.emblem.visible = !hideEmblem;
          bmu.emblem.rotation.y = state.worldTime * 1.6;
          bmu.emblem.position.y = 1.65 + Math.sin(state.worldTime * 2.6) * 0.22;
        }
        if (bmu.outerRune) bmu.outerRune.rotation.z = state.worldTime * 0.35;
        if (bmu.innerRune) bmu.innerRune.rotation.z = -state.worldTime * 0.65;
      }
      // Fase 10B · Partículas ambientales vivas por bioma con el único THREE.Points reciclado (ambParticles)
      const biomaAct = state.activeBiomeType || "moria";
      if (ambParticles && ambParticles.material) {
        const ambPreset = {
          moria:        { col: 0xd4a872, size: 0.24, op: 0.62 },
          isengard:     { col: 0xff8c38, size: 0.28, op: 0.68 },
          minas_tirith: { col: 0xffe6a3, size: 0.22, op: 0.58 },
          helm:         { col: 0xb8d4f2, size: 0.20, op: 0.66 },
          mordor:       { col: 0xff5a1a, size: 0.34, op: 0.78 }
        }[biomaAct] || { col: 0xffe6a3, size: 0.22, op: 0.6 };
        ambParticles.material.color.setHex(ambPreset.col);
        ambParticles.material.size = ambPreset.size;
        ambParticles.material.opacity = ambPreset.op;
      }
      const posAttr = ambGeo.attributes.position;
      for (let i = 0; i < ambCount; i++) {
        const ph = ambPhases[i];
        let px = posAttr.getX(i), py = posAttr.getY(i), pz = posAttr.getZ(i);
        if (biomaAct === "helm") {
          // Lluvia diagonal oscura/plateada cayendo en ángulo
          px -= dt * 3.8;
          py -= dt * 15.5;
          pz += dt * 1.4;
        } else if (biomaAct === "mordor") {
          // Ceniza volcánica densa y chispas anaranjadas subiendo desde el suelo
          px += Math.sin(state.worldTime * 1.4 + ph) * dt * 0.85;
          py += (1.85 + Math.sin(ph) * 0.65) * dt;
          pz += Math.cos(state.worldTime * 1.2 + ph) * dt * 0.75;
        } else if (biomaAct === "isengard") {
          // Ceniza oscura y chispas ascendentes de forja
          px += Math.sin(state.worldTime * 0.9 + ph) * dt * 0.55 + dt * 0.28;
          py += (1.05 + Math.cos(ph) * 0.35) * dt;
          pz += Math.cos(state.worldTime * 0.8 + ph) * dt * 0.45;
        } else if (biomaAct === "minas_tirith") {
          // Motas doradas suaves y polvo de piedra flotando en la luz
          px += Math.sin(state.worldTime * 0.55 + ph) * dt * 0.32;
          py += Math.sin(state.worldTime * 0.75 + ph * 1.4) * dt * 0.24;
          pz += Math.cos(state.worldTime * 0.50 + ph) * dt * 0.30;
        } else {
          // Moria: polvo mineral y brasas lejanas en suspensión
          px += Math.sin(state.worldTime * 0.65 + ph) * dt * 0.34;
          py += (0.38 + Math.sin(state.worldTime * 1.1 + ph) * 0.22) * dt;
          pz += Math.cos(state.worldTime * 0.6 + ph * 1.3) * dt * 0.32;
        }
        if (px > 29) px = -29;
        if (px < -29) px = 29;
        if (py > 14) py = 0.45;
        if (py < 0.35) py = 13.6;
        if (pz > 29) pz = -29;
        if (pz < -29) pz = 29;
        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;

      // Corriente suave del agua y posición estabilizada de la cámara de sombras (evita el parpadeo/shimmering al caminar o saltar)
      sharedWaterBumpTex.offset.x = (sharedWaterBumpTex.offset.x + dt * 0.022) % 1;
      sharedWaterBumpTex.offset.y = (sharedWaterBumpTex.offset.y + dt * 0.015) % 1;

      const ax = to3DX(aragorn.x), az = to3DZ(aragorn.y);
      // Fase 10B · Contraste atmosférico suave (lerp) al entrar en pasadizos techados vs. plazas abiertas
      const curRoomAtmos = getCurrentRoom();
      let enPasadizoTechado = false;
      if (curRoomAtmos && curRoomAtmos.corridorZones) {
        for (let ci = 0; ci < curRoomAtmos.corridorZones.length; ci++) {
          const cz = curRoomAtmos.corridorZones[ci];
          if (ax >= cz.minX && ax <= cz.maxX && az >= cz.minZ && az <= cz.maxZ) {
            enPasadizoTechado = true;
            break;
          }
        }
      }
      const atmosLerp = Math.min(1, dt * 3.2);
      const baseFogD = state.currentBiomeBaseFogDens || 0.0065;
      const baseAmbI = state.currentBiomeBaseAmbInt || 0.70;
      const baseHemiI = state.currentBiomeBaseHemiInt || 1.25;
      if (scene.fog && scene.fog.isFogExp2) {
        scene.fog.density += ((enPasadizoTechado ? baseFogD * 1.48 : baseFogD) - scene.fog.density) * atmosLerp;
      }
      if (!(biomaAct === "helm" && state.stormFlashIntensity > 0)) {
        ambientLight.intensity += ((enPasadizoTechado ? baseAmbI * 0.72 : baseAmbI) - ambientLight.intensity) * atmosLerp;
        hemiLight.intensity += ((enPasadizoTechado ? baseHemiI * 0.76 : baseHemiI) - hemiLight.intensity) * atmosLerp;
      }
      const camBackX = -Math.sin(camState.yaw) * 2.4;
      const camBackZ = Math.cos(camState.yaw) * 2.4;
      heroLight.position.set(ax + camBackX, 3.0 + aragorn.z, az + camBackZ);
      skyGroup.position.set(ax, 0, az);
      ambParticles.position.set(ax, Math.max(0, aragorn.z * 0.5), az);

      // Lluvia 3D ligera y relámpagos ocasionales en Nivel 4 - Abismo de Helm
      if (state.helmRainMesh) {
        state.helmRainMesh.position.set(ax, Math.max(0, aragorn.z), az);
        const rArr = state.helmRainMesh.geometry.attributes.position.array;
        const fall = dt * 28.0;
        const wind = dt * 4.4;
        for (let i = 0; i < rArr.length; i += 6) {
          rArr[i] -= wind;
          rArr[i + 1] -= fall;
          rArr[i + 3] -= wind;
          rArr[i + 4] -= fall;
          if (rArr[i + 1] < 0) {
            const nx = (Math.random() - 0.5) * 52;
            const nz = (Math.random() - 0.5) * 52;
            const ny = 18 + Math.random() * 4;
            rArr[i] = nx; rArr[i + 1] = ny; rArr[i + 2] = nz;
            rArr[i + 3] = nx - 0.22; rArr[i + 4] = ny - 1.35; rArr[i + 5] = nz + 0.12;
          }
        }
        state.helmRainMesh.geometry.attributes.position.needsUpdate = true;
      }
      if (state.activeBiomeType === "helm") {
        state.stormLightningTimer -= dt;
        if (state.stormLightningTimer <= 0) {
          state.stormLightningTimer = 5.2 + Math.random() * 4.8;
          state.stormFlashIntensity = 1.0;
        }
        if (state.stormFlashIntensity > 0) {
          state.stormFlashIntensity = Math.max(0, state.stormFlashIntensity - dt * 3.8);
          const pulse = state.stormFlashIntensity > 0.55 && state.stormFlashIntensity < 0.72 ? 0.25 : state.stormFlashIntensity;
          dirLight.intensity = state.currentBiomeBaseDirInt + pulse * 3.6;
          ambientLight.intensity = state.currentBiomeBaseAmbInt + pulse * 0.85;
          scene.background.setHex(pulse > 0.35 ? 0x2c4466 : state.currentBiomeBaseFogHex);
          scene.fog.color.setHex(pulse > 0.35 ? 0x2c4466 : state.currentBiomeBaseFogHex);
        } else {
          dirLight.intensity = state.currentBiomeBaseDirInt;
          ambientLight.intensity = state.currentBiomeBaseAmbInt;
        }
      }

      // El Ojo de Sauron vigilando el horizonte en Nivel 5 - Mordor
      if (state.eyeOfSauronGroup && state.eyeOfSauronGroup.userData && state.eyeOfSauronGroup.userData.eyePivot) {
        const ep = state.eyeOfSauronGroup.userData.eyePivot;
        ep.rotation.y = Math.sin(state.worldTime * 0.65) * 0.32;
        if (state.eyeOfSauronGroup.userData.outerEyeGlow) {
          const sPulse = 1.0 + Math.sin(state.worldTime * 5.2) * 0.08;
          state.eyeOfSauronGroup.userData.outerEyeGlow.scale.set(1.45 * sPulse, 0.78 * sPulse, 0.45);
        }
      }
      const snapX = Math.round(ax / 1.5) * 1.5;
      const snapZ = Math.round(az / 1.5) * 1.5;
      dirLight.position.set(snapX - 28, 40, snapZ - 34);
      dirLight.target.position.set(snapX, 0, snapZ);
      dirLight.target.updateMatrixWorld();
      // Luz de relleno suave opuesta al sol para que las espaldas de Aragorn y orcos nunca queden negras a contraluz
      fillLight.position.set(snapX + 26, 22, snapZ + 38);
      fillLight.target.position.set(snapX, 1.2, snapZ);
      fillLight.target.updateMatrixWorld();

      // Cámara 3D: seguimiento, Raycaster anti-clipping, suavizado y fijación de objetivo
      actualizarCamara3D(dt, ax, az);

      // Aragorn 3D (siempre a pie: pies clavados al suelo/rampa sin hundirse en roll, ataque, bloqueo ni daño)
      const u = aragornMesh.userData;
      const groundSafeY = Math.max(aragorn.groundZ || 0, aragorn.z);
      aragornMesh.position.set(ax, groundSafeY, az);
      aragornMesh.rotation.y = Math.atan2(Math.cos(aragorn.aimAngle), Math.sin(aragorn.aimAngle));
      aragornMesh.rotation.z = aragorn.turnLean || 0;
      aragornMesh.visible = state.gameState === "gameover" || !(aragorn.invulnTimer > 0 && aragorn.dashTimer <= 0 && Math.floor(aragorn.invulnTimer * 18) % 2 === 0);

      // Si existe el clip Voltereta.fbx, él hace el giro completo (no se superpone la voltereta manual)
      const rolloConClip = Boolean(u.glbInst && u.glbInst.tieneClip && u.glbInst.tieneClip("voltereta"));
      if (aragorn.dashTimer > 0 && !rolloConClip) {
        // Voltereta 3D real estilo Elden Ring (siempre >= 0 sobre el suelo)
        const rollP = 1 - aragorn.dashTimer / Math.max(0.05, aragorn.dashDurationCur);
        u.rider.rotation.x = rollP * Math.PI * 2;
        u.rider.position.y = Math.max(0, Math.sin(rollP * Math.PI) * 0.75 + 0.55);
      } else {
        u.rider.rotation.x = 0;
        u.rider.position.y = 0;
      }

      const curMoveSpd = Math.hypot(aragorn.vx, aragorn.vy);
      const isMoving = curMoveSpd > 10;
      const swing = isMoving ? Math.sin(aragorn.walkCycle) * 0.65 : 0;

      if (!aragorn.grounded && aragorn.dashTimer <= 0) {
        u.leftLeg.rotation.x = 0.52;
        u.rightLeg.rotation.x = -0.28;
      } else {
        u.leftLeg.rotation.x = swing; u.rightLeg.rotation.x = -swing;
      }
      u.cloak.rotation.x = 0.15 + (!aragorn.grounded ? 0.48 : (isMoving ? 0.35 + Math.sin(aragorn.walkCycle) * 0.1 : 0));

      // Arma activa de Aragorn: al equipar/usar el arco oculta la espada; al volver a la espada oculta el arco
      const usandoArcoEquipado = aragorn.weapon === "bow";
      const disparandoArcoAhora = Boolean(
        (aragorn.weapon === "bow" && (aragorn.isChargingBow || aragorn.isAimingBow)) ||
        (aragorn.fbxBowAnimTimer && aragorn.fbxBowAnimTimer > 0)
      );
      if (aragorn.fbxSwordAnimTimer > 0) aragorn.fbxSwordAnimTimer = Math.max(0, aragorn.fbxSwordAnimTimer - dt);
      if (aragorn.fbxBowAnimTimer > 0) aragorn.fbxBowAnimTimer = Math.max(0, aragorn.fbxBowAnimTimer - dt);

      u.swordGroup.visible = !u.glbInst && !usandoArcoEquipado;
      u.bowGroup.visible = !u.glbInst && usandoArcoEquipado;
      if (u.sheathedHilt) u.sheathedHilt.visible = !u.glbInst && usandoArcoEquipado;
      u.blockAura.visible = aragorn.isBlocking && aragorn.weapon === "sword";
      if (u.blockAura.visible) {
        // Fase 12 · Reflejo defensivo muy fino y sutil
        u.blockAura.material.color.setHex(aragorn.parryWindowTimer > 0 ? 0xffe07d : 0x8fd4ff);
        u.blockAura.material.opacity = aragorn.parryWindowTimer > 0 ? 0.30 : 0.14;
        u.blockAura.material.blending = THREE.AdditiveBlending;
        u.blockAura.material.depthWrite = false;
        u.blockAura.scale.set(0.76, 0.76, 0.22);
      }
      u.slashArc.visible = aragorn.swordTimer > 0;
      if (u.slashArc.visible) {
        // Fase 12 · Estela fina de Andúril con opacidad contenida (~0.26)
        if (!u.slashArc.userData._estelaSuave) {
          u.slashArc.userData._estelaSuave = true;
          u.slashArc.material.map = SLASH_TRAIL_TEX;
          u.slashArc.material.transparent = true;
          u.slashArc.material.blending = THREE.AdditiveBlending;
          u.slashArc.material.depthWrite = false;
          u.slashArc.material.needsUpdate = true;
        }
        u.slashArc.material.color.setHex(aragorn.isHeavyAttack ? 0xffd86b : 0x9fd9ff);
        u.slashArc.material.opacity = aragorn.isHeavyAttack ? 0.26 : 0.18;
        const sc = aragorn.isHeavyAttack ? 1.16 : (aragorn.comboStep === 3 ? 1.08 : 0.94);
        u.slashArc.scale.set(sc, sc, 1);
      }

      if (aragorn.swordTimer > 0) {
        const p = 1 - aragorn.swordTimer / Math.max(0.05, aragorn.swordDurationCur);
        if (aragorn.isHeavyAttack) {
          u.armPivot.rotation.y = -1.6 + p * 3.2;
          u.armPivot.rotation.x = -0.55 + Math.sin(p * Math.PI) * 1.1;
        } else if (aragorn.comboStep === 2) {
          u.armPivot.rotation.y = 1.25 - p * 2.5;
          u.armPivot.rotation.x = 0;
        } else {
          u.armPivot.rotation.y = -1.25 + p * 2.5;
          u.armPivot.rotation.x = aragorn.comboStep === 3 ? Math.sin(p * Math.PI) * 0.7 : 0;
        }
      } else if (aragorn.isBlocking) {
        u.armPivot.rotation.y = -0.85;
        u.armPivot.rotation.x = -0.25;
      } else if (aragorn.weapon === "bow") {
        // Anima la postura del brazo del arco, la cuerda tensándose y la flecha colocada
        const drawRatio = aragorn.isChargingBow ? Math.min(aragorn.bowCharge / getBowMaxCharge(), 1) : 0;
        u.armPivot.rotation.y = 0;
        u.armPivot.rotation.x = (aragorn.isChargingBow || aragorn.isAimingBow) ? -(0.30 - camState.pitch) * 0.75 : 0.08;
        if (u.nockedArrow) {
          u.nockedArrow.visible = aragorn.arrows > 0 && (aragorn.isChargingBow || aragorn.isAimingBow);
          const pullX = -drawRatio * 0.46;
          u.nockedArrow.position.x = pullX;
          const ang = Math.atan2(-pullX, 0.81);
          const lenScale = Math.hypot(0.81, pullX) / 0.81;
          u.bowStringTop.position.set(pullX * 0.5, 0.41, 0);
          u.bowStringTop.rotation.z = ang;
          u.bowStringTop.scale.y = lenScale;
          u.bowStringBot.position.set(pullX * 0.5, -0.41, 0);
          u.bowStringBot.rotation.z = -ang;
          u.bowStringBot.scale.y = lenScale;
        }
      } else {
        u.armPivot.rotation.y = 0;
        u.armPivot.rotation.x = 0;
      }

      // Animación Mixamo de Aragorn (correr, espada, arco) + visibilidad exclusiva del arma equipada (Espada_Aragorn.glb vs Arco.glb)
      if (u.glbInst) {
        const gi = u.glbInst;
        if (gi.armaDerechaObj) gi.armaDerechaObj.visible = !usandoArcoEquipado;
        if (gi.armaIzquierdaObj) gi.armaIzquierdaObj.visible = usandoArcoEquipado;

        if (gi.mixer && gi.playClip) {
          const tiene = (k) => Boolean(gi.tieneClip && gi.tieneClip(k));
          const muerto = state.gameState === "gameover";
          if (muerto && tiene("morir")) {
            gi.playClip("morir", 1.0);
          } else if (aragorn.dashTimer > 0 && tiene("voltereta")) {
            // La voltereta (clip largo de Mixamo) se acelera para encajar en la duración real de la esquiva
            const durRoll = (gi.clipDuracion && gi.clipDuracion.voltereta) || 1.5;
            gi.playClip("voltereta", Math.min(8, Math.max(1, durRoll / Math.max(0.2, aragorn.dashDurationCur || 0.26))));
          } else if (!usandoArcoEquipado && (aragorn.swordTimer > 0 || (aragorn.fbxSwordAnimTimer && aragorn.fbxSwordAnimTimer > 0))) {
            // Fase 24 · Combo en 3 pasos: Golpe 1 (espada) -> Golpe 2 (Aragor_Combo) -> Golpe 3 (Aragorn_Patada) con fallback silencioso
            if (!aragorn.isHeavyAttack && aragorn.comboStep === 2 && tiene("combo2")) {
              const dur2 = (gi.clipDuracion && gi.clipDuracion.combo2) || 0.85;
              gi.playClip("combo2", Math.max(1.0, Math.min(1.85, dur2 / 0.54)));
            } else if (!aragorn.isHeavyAttack && aragorn.comboStep === 3 && tiene("combo3")) {
              const dur3 = (gi.clipDuracion && gi.clipDuracion.combo3) || 0.90;
              gi.playClip("combo3", Math.max(1.0, Math.min(1.85, dur3 / 0.58)));
            } else {
              gi.playClip("espada", aragorn.isHeavyAttack ? 1.45 : 1.75);
            }
          } else if (usandoArcoEquipado && aragorn.fbxBowAnimTimer && aragorn.fbxBowAnimTimer > 0) {
            gi.playClip(tiene("arcoDisparo") ? "arcoDisparo" : "arco", 1.25);
          } else if (usandoArcoEquipado && (aragorn.isChargingBow || aragorn.isAimingBow)) {
            gi.playClip(tiene("arcoTensar") ? "arcoTensar" : "arco", 1.15);
          } else if (!aragorn.grounded && tiene("salto")) {
            gi.playClip("salto", 1.2);
          } else if (isMoving) {
            gi.playClip("correr", isSprintHeld() ? 1.28 : 1.0);
          } else if (usandoArcoEquipado && tiene("arcoIdle")) {
            gi.playClip("arcoIdle", 1.0);
          } else {
            gi.playClip("idle", 0);
          }
          gi.mixer.update(dt);
          // Fix definitivo anti-hundimiento: clava la suela real de los pies exactamente en groundSafeY (excepto al morir)
          if (gi.root) gi.root.position.y = Math.max(0, gi.root.position.y);
          if (!muerto) clavarPiesEnSuelo(gi, groundSafeY);
        }
        aplicarArmaActivaAragorn(u);
        normalizarMaterialesModelo3D(aragornMesh);
      }

      // Acompañante 3D sobre terreno continuo y superficies navegables (escaleras/plataformas)
      if (state.companion && state.companionMesh) {
        normalizarMaterialesModelo3D(state.companionMesh);
        const cu = state.companionMesh.userData;
        const cy = state.companion.z !== undefined
          ? state.companion.z
          : obtenerAlturaSuelo2D(state.companion.x, state.companion.y, 0);
        state.companionMesh.position.set(to3DX(state.companion.x), cy, to3DZ(state.companion.y));
        const compSpd = Math.hypot(state.companion.vx, state.companion.vy);
        const compMoving = compSpd > 8;
        const ang = compSpd > 5 ? Math.atan2(state.companion.vx, state.companion.vy) : (state.companion.facing > 0 ? Math.PI / 2 : -Math.PI / 2);
        state.companionMesh.rotation.y = ang;
        state.companionMesh.visible = !(state.companion.invulnTimer > 0 && Math.floor(state.companion.invulnTimer * 18) % 2 === 0);
        const cs = compMoving ? Math.sin(state.companion.walkCycle) * 0.6 : 0;
        if (cu.leftLeg) { cu.leftLeg.rotation.x = cs; cu.rightLeg.rotation.x = -cs; }
        if (cu.weaponPivot) cu.weaponPivot.rotation.x = state.companion.swingTimer > 0 ? 1.0 : 0;
        if (cu.shieldMesh) {
          cu.shieldMesh.position.z = state.companion.isBlocking ? 0.62 : 0.36;
          // Fase 23A · Escudo de Faramir con acero azulado oscuro PBR de Gondor (elimina el brillo blanco plano)
          if (state.companion.id === "faramir" && !cu._faramirShieldStyled) {
            cu._faramirShieldStyled = true;
            const gondorFaceMat = new THREE.MeshStandardMaterial({
              color: 0x1e2c3d, roughness: 0.56, metalness: 0.42, envMapIntensity: 0.72
            });
            const gondorRimMat = new THREE.MeshStandardMaterial({
              color: 0x4b5563, roughness: 0.52, metalness: 0.55, envMapIntensity: 0.78
            });
            const gondorEmblemMat = new THREE.MeshStandardMaterial({
              color: 0x9aa6b5, roughness: 0.50, metalness: 0.48, envMapIntensity: 0.74
            });
            let idxM = 0;
            cu.shieldMesh.traverse((n) => {
              if (!n.isMesh) return;
              n.material = idxM === 0 ? gondorFaceMat : (idxM === 1 ? gondorRimMat : gondorEmblemMat);
              idxM++;
            });
          }
        }

        if (cu.glbInst) {
          const gi = cu.glbInst;
          const compRealSpd = state.companion.moveSpeedReal !== undefined ? state.companion.moveSpeedReal : compSpd;
          const compEnAccion = state.companion.swingTimer > 0 || state.companion.isBlocking || state.companion.dodgeTimer > 0;
          if (gi.mixer && gi.playClip) {
            gi.mixer.timeScale = 1;
            if (compEnAccion) {
              gi.playClip("action", state.companion.swingTimer > 0 ? 1.25 : 1.0);
            } else if (compRealSpd > 14) {
              gi.playClip("run", Math.max(0.7, Math.min(1.65, compRealSpd / 235)));
            } else {
              gi.playClip("idle", 0);
            }
            gi.mixer.update(dt);
            clavarPiesEnSuelo(gi, cy);
          } else if (gi.root) {
            const isDwarfComp = state.companion.id === "gimli";
            const walkBob = compMoving ? Math.abs(Math.sin(state.companion.walkCycle)) * (isDwarfComp ? 0.085 : 0.068) : Math.sin(state.worldTime * 2.4) * 0.014;
            const swayZ = compMoving ? Math.sin(state.companion.walkCycle) * (isDwarfComp ? 0.07 : 0.048) : 0;
            let leanX = compMoving ? 0.06 : 0;
            let twistY = compMoving ? Math.sin(state.companion.walkCycle) * 0.05 : 0;
            if (state.companion.dodgeTimer > 0) {
              leanX = 0.24;
            } else if (state.companion.swingTimer > 0) {
              leanX = 0.26;
              twistY = 0.38;
            } else if (state.companion.isBlocking) {
              leanX = -0.07;
              twistY = -0.22;
            }
            gi.root.position.y = walkBob;
            gi.root.rotation.set(leanX, twistY, swayZ);
          }
        }
      }

      // Fase 23B · Parpadeo sutil en las barreras de defensa del Muro del Bajo cuando están activas
      if (state.helmSiegeBarriers && state.helmSiegeBarriers.visible && state.helmSiegeBarriers.userData) {
        const pulseB = 0.16 + Math.sin(state.worldTime * 4.5) * 0.06;
        state.helmSiegeBarriers.userData.barMat.opacity = pulseB;
        state.helmSiegeBarriers.userData.edgeMat.opacity = 0.42 + Math.sin(state.worldTime * 6.0) * 0.14;
      }

      // Fase 19 + 23B · Visibilidad/spawn progresivo por distancia (los últimos <= 5 rezagados siempre visibles para no bloquear el sello)
      const room = getCurrentRoom();
      const restantesNivel = contarEnemigosRestantesNivel(room);
      const forzarVisRezagados = restantesNivel > 0 && restantesNivel <= 5;
      const setCastShadowMeshes = (root, on) => {
        root.traverse((n) => { if (n.isMesh) n.castShadow = on; });
      };
      for (const orc of room.orcs) {
        if (!orc.mesh) continue;
        normalizarMaterialesModelo3D(orc.mesh);
        const distM = Math.hypot(aragorn.x - orc.x, aragorn.y - orc.y) * S;
        let vis = false;
        if (orc.hp > 0 && !orc.bossHidden) {
          if (orc.isBoss) {
            vis = Boolean(room && room.fogGateCrossed);
          } else {
            if (forzarVisRezagados) {
              orc._revealed = true;
              vis = true;
            } else {
              if (!orc._revealed && distM <= 28.0) {
                orc._revealed = true;
                orc._revealFade = 0.01;
                spawnParticles(orc.x, orc.y, 6, ["#d8d2c5", "#9aa2ad"]);
              }
              if (!orc.aggroed && distM > 32.0) {
                vis = false;
              } else {
                vis = Boolean(orc._revealed || orc.aggroed || distM <= 28.0);
              }
            }
          }
        }
        orc.mesh.visible = vis;
        const wantShadow = vis && (orc.isBoss || distM < 26.0);
        if (orc._castShadowOn !== wantShadow) {
          orc._castShadowOn = wantShadow;
          setCastShadowMeshes(orc.mesh, wantShadow);
        }
        if (!vis) continue;
        if (orc._revealFade > 0 && orc._revealFade < 1) {
          orc._revealFade = Math.min(1, orc._revealFade + dt * 4.5);
          orc.mesh.scale.setScalar(0.85 + 0.15 * orc._revealFade);
        } else if (orc._revealFade === 1) {
          orc.mesh.scale.setScalar(1);
          orc._revealFade = 0;
        }
        const oy = orc.z !== undefined
          ? orc.z
          : obtenerAlturaSuelo2D(orc.x, orc.y, 0);
        orc.mesh.position.set(to3DX(orc.x), oy + (orc.bossJumpZ || 0), to3DZ(orc.y));
        if (orc.isBoss && orc.bossState === "attack" && (orc.bossAttackType === "heavy_slash" || orc.bossAttackType === "rush_charge")) {
          // Fija la orientación 3D del jefe hacia el ángulo exacto del tajo o embestida
          orc.mesh.rotation.y = Math.atan2(Math.cos(orc.bossAttackAngle), Math.sin(orc.bossAttackAngle));
        } else if (orc.aggroed) {
          orc.mesh.rotation.y = Math.atan2(aragorn.x - orc.x, aragorn.y - orc.y);
        } else if (Math.hypot(orc.vx, orc.vy) > 3) {
          orc.mesh.rotation.y = Math.atan2(orc.vx, orc.vy);
        }
        const ou = orc.mesh.userData;
        const os = Math.hypot(orc.vx, orc.vy) > 5 ? Math.sin(orc.walkCycle) * 0.65 : 0;

        if (ou.leftLeg) { ou.leftLeg.rotation.x = os; ou.rightLeg.rotation.x = -os; }
        if (ou.legs) ou.legs.forEach((l, idx) => { l.rotation.x = idx % 2 === 0 ? os : -os; });
        if (ou.horse) {
          if (ou.horse.userData.mixer && ou.horse.userData.playAnim) {
            const orcSpd = Math.hypot(orc.vx, orc.vy);
            ou.horse.userData.playAnim(orcSpd > 135 ? "Gallop" : (orcSpd > 8 ? "Walk" : "Idle"), 1.05);
            ou.horse.userData.mixer.update(dt);
          } else {
            ou.horse.userData.legs.forEach((l, idx) => { l.rotation.x = idx % 2 === 0 ? os : -os; });
          }
        }
        if (ou.leftWing && orc.role === "fell_beast") {
          const flap = Math.sin(state.worldTime * 5.2) * 0.55;
          ou.leftWing.rotation.z = flap;
          ou.rightWing.rotation.z = -flap;
          ou.body.position.y = 2.6 + Math.sin(state.worldTime * 3.8) * 0.35;
        }
        if (ou.whip) ou.whip.rotation.y = Math.sin(state.worldTime * 8) * 0.55;
        if (ou.weaponPivot) {
          ou.weaponPivot.rotation.x = orc.staggerTimer > 0 ? 0.55 : (orc.state === "windup" ? -1.25 : orc.state === "attack" ? 0.95 : 0);
        }

        // Efectos visuales 3D telegrafiados y Aura de Fuego de Fase 2 para los Bosses estilo Elden Ring
        if (orc.isBoss) {
          // Fase 23A · Maza de Sauron orientada por el mango inferior con la cabeza hacia arriba/adelante + hierro forjado oscuro de Mordor
          if (orc.role === "sauron" && ou.glbInst && ou.glbInst.armaDerechaObj && !ou._sauronMazaFixed) {
            ou._sauronMazaFixed = true;
            ou.glbInst.armaDerechaObj.rotation.set(0.35, 0, -0.10);
            ou.glbInst.armaDerechaObj.position.set(0.02, 0.04, 0.04);
            const mordorIronMat = new THREE.MeshStandardMaterial({
              color: 0x262930, roughness: 0.45, metalness: 0.72, emissive: 0x090a0d, emissiveIntensity: 0.05, envMapIntensity: 0.85
            });
            ou.glbInst.armaDerechaObj.traverse((n) => {
              if (n.isMesh) n.material = mordorIronMat;
            });
          }
          // Fase 12 · Luz puntual cálida + brasas en el torso del Balrog para distinguirlo claramente sobre el suelo oscuro de Moria
          if (orc.role === "balrog" && !ou._balrogGlowLight) {
            const bLight = new THREE.PointLight(0xff5a1a, 5.2, 20, 1.5);
            bLight.position.set(0, 3.2, 0.6);
            orc.mesh.add(bLight);
            ou._balrogGlowLight = bLight;
          }
          if (ou._balrogGlowLight) {
            ou._balrogGlowLight.intensity = 4.8 + Math.sin(state.worldTime * 11.5) * 0.9;
          }
          if (ou.telegraphBeacon) {
            const showBeacon = orc.staggerTimer <= 0 && (orc.bossState === "prepare" || orc.bossState === "phase_transition");
            ou.telegraphBeacon.visible = showBeacon;
            if (showBeacon) {
              const pulse = 1 + Math.sin(state.worldTime * 26) * 0.28;
              ou.telegraphBeacon.scale.set(pulse, pulse, pulse);
              if (ou.haloRing) ou.haloRing.rotation.z = state.worldTime * 7.5;
              // Fase 10B + 15B · Código de color estricto: dorado/blanco parryable vs. rojo intenso imbloqueable
              const esImbloqueable = Boolean(orc.bossUnblockable || orc.bossState === "phase_transition");
              const colHex = esImbloqueable ? 0xff1e1e : 0xffe066;
              if (ou.coreOrb) ou.coreOrb.material.color.setHex(esImbloqueable ? 0xff5a40 : 0xffffff);
              if (ou.haloRing) ou.haloRing.material.color.setHex(colHex);
              if (ou.telegraphLight) {
                ou.telegraphLight.color.setHex(colHex);
                ou.telegraphLight.intensity = 4.2 + Math.sin(state.worldTime * 28) * 1.4;
              }
            }
          }
          if (ou.bossSlashArc) {
            const isMeleeBossAtk = ["slash", "whip_sweep", "thrust", "shield_bash", "slam_wave", "heavy_slash"].includes(orc.bossAttackType);
            const showArc = orc.staggerTimer <= 0 && orc.bossState === "attack" && isMeleeBossAtk;
            ou.bossSlashArc.visible = showArc;
            if (showArc) {
              const p = 1 - Math.max(0, orc.bossTimer) / Math.max(0.05, orc.bossMaxTimer || 0.3);
              ou.bossSlashArc.material.color.setHex(orc.bossUnblockable || orc.bossAttackType === "whip_sweep" ? 0xff4518 : 0xffd97d);
              ou.bossSlashArc.material.opacity = Math.max(0.18, Math.sin(p * Math.PI) * 0.58);
              ou.bossSlashArc.rotation.z = -1.1 + p * 2.2;
            }
          }
          if (ou.phaseTwoAura) {
            const showAura = Boolean(orc.phaseTwoActive || orc.bossState === "phase_transition");
            ou.phaseTwoAura.visible = showAura;
            if (showAura) {
              if (ou.phaseFireRing) ou.phaseFireRing.rotation.z = state.worldTime * 2.6;
              if (ou.phaseEmbers) {
                for (const emb of ou.phaseEmbers) {
                  const a = state.worldTime * 3.1 + emb.userData.phase;
                  emb.position.x = Math.cos(a) * emb.userData.rad;
                  emb.position.z = Math.sin(a) * emb.userData.rad;
                  emb.position.y = emb.userData.baseY + Math.sin(state.worldTime * 6.5 + emb.userData.phase) * 0.24;
                }
              }
            }
          }

          // Paso 4 (Jefe de Nivel 3 - Espectro de Orthanc): destello emisivo claro en arma/cuerpo ~0.42s antes del golpe fuerte
          if (orc.role === "orthanc_specter" && ou.glbInst && ou.glbInst.clon) {
            if (!ou._mtTelegraphMats) {
              const mats = [];
              const collect = (node) => {
                if (!node) return;
                node.traverse((n) => {
                  if (!n.isMesh || !n.material) return;
                  const arr = Array.isArray(n.material) ? n.material : [n.material];
                  for (const m of arr) {
                    if (m && m.emissive && !mats.some((e) => e.mat === m)) {
                      mats.push({ mat: m, origHex: m.emissive.getHex(), origInt: m.emissiveIntensity || 0 });
                    }
                  }
                });
              };
              collect(ou.glbInst.clon);
              collect(ou.glbInst.armaDerechaObj);
              ou._mtTelegraphMats = mats;
            }
            const flashActive = orc.staggerTimer <= 0 && (
              (orc.bossState === "prepare" && orc.bossTimer <= 0.44) ||
              orc.bossState === "phase_transition"
            );
            if (flashActive) {
              // Fase 14B · Tinte emisivo sutil (<= 0.35) que conserva la silueta y texturas del modelo en Fase 2
              const flashHex = orc.phaseTwoActive || orc.bossState === "phase_transition" ? 0xd9481e : 0x6bb8e8;
              const pulse = 0.24 + Math.sin(state.worldTime * 22) * 0.09;
              for (const entry of ou._mtTelegraphMats) {
                entry.mat.emissive.setHex(flashHex);
                entry.mat.emissiveIntensity = Math.min(0.35, pulse);
              }
              ou._mtTelegraphWasActive = true;
            } else if (ou._mtTelegraphWasActive) {
              for (const entry of ou._mtTelegraphMats) {
                entry.mat.emissive.setHex(entry.origHex);
                entry.mat.emissiveIntensity = entry.origInt;
              }
              ou._mtTelegraphWasActive = false;
            }
          }
        }

        // Animación de modelos .FBX (AnimationMixer con animations[0])
        // Fase 2B: si el enemigo está desactivado fuera de su radio de activación, saltamos mixer.update(dt) para ahorrar CPU
        if (ou.glbInst && orc._iaActiva !== false) {
          const gi = ou.glbInst;
          const orcSpd = Math.hypot(orc.vx, orc.vy);
          const orcMoving = orcSpd > 6;
          const isArcherFbx = orc.role === "archer";
          const orcRealSpd = orc.moveSpeedReal !== undefined ? orc.moveSpeedReal : orcSpd;
          // Histéresis suave para evitar micro-tirones entre run e idle cuando el enemigo apenas se mueve
          orc._animRunning = orc._animRunning ? (orcRealSpd > 8) : (orcRealSpd > 16);
          const orcMovingReal = orc._animRunning;
          const isTrollFbx = !orc.isBoss && (orc.role === "troll" || orc.role === "brute");
          const accionPrioritaria = Boolean(
            orc.staggerTimer > 0 ||
            orc.state === "attack" ||
            orc.state === "windup" ||
            orc.state === "guard" ||
            (orc.isBoss && (orc.bossState === "attack" || orc.bossState === "prepare" || orc.bossState === "phase_transition"))
          );

          if (orc.hitReactTimer > 0) orc.hitReactTimer = Math.max(0, orc.hitReactTimer - dt);
          // Reacción de impacto (Golpe.fbx) al recibir un golpe o romperse la postura: sustituye brevemente la animación normal
          const impactoAhora = !orc.isBoss && gi.mixer && orc.hitReactTimer > 0 && activarImpactoEnemigo(gi, Boolean(orc.hitReactFresh));
          orc.hitReactFresh = false;
          if (!impactoAhora && gi.impactoActivo) desactivarImpactoEnemigo(gi);

          if (impactoAhora) {
            gi.mixer.timeScale = 1;
            gi.mixer.update(dt);
            gi.root.position.y = 0;
            gi.root.rotation.set(0, 0, 0);
          } else if (gi.mixer && gi.accionExtraActiva) {
            // Acción prioritaria activa (Escudo, Escudo_Ataque, Lanza, Arquero_Idle/Tensar/Disparo): NO cambiar a run/idle
            gi.mixer.timeScale = 1;
            gi.mixer.update(dt);
            gi.root.position.y = 0;
            if (!orc.arquetipo) gi.root.rotation.set(0, 0, 0);
          } else if (gi.mixer && gi.playClip && isArcherFbx) {
            gi.mixer.timeScale = 1;
            if (orcMovingReal && !accionPrioritaria && orc.shootRecoilTimer <= 0 && !orc._bowDrawing) {
              gi.playClip("run", Math.max(0.7, Math.min(1.5, orcRealSpd / 210)));
              gi.mixer.update(dt);
              gi.root.position.y = 0;
            } else {
              gi.playClip("idle", 0);
              gi.mixer.update(dt);
              const recoil = orc.shootRecoilTimer > 0 ? Math.sin((orc.shootRecoilTimer / 0.28) * Math.PI) : 0;
              const walkBob = Math.sin(state.worldTime * 2.1 + (orc.animPhase || 0)) * 0.012;
              gi.root.position.y = walkBob;
              gi.root.rotation.set(-recoil * 0.14, 0.22 - recoil * 0.08, 0);
            }
          } else if (gi.mixer && gi.playClip && isTrollFbx) {
            gi.mixer.timeScale = 1;
            // Troll/Bruto: golpe sincronizado o aturdimiento tienen prioridad total; correr al desplazarse; idle firme al detenerse
            if (orc.state === "attack" || orc.staggerTimer > 0) {
              gi.playClip("action", 1.0);
              gi.mixer.update(dt);
              gi.root.position.y = 0;
              gi.root.rotation.set(0, 0, 0);
            } else if (orcMovingReal) {
              gi.playClip("run", Math.max(0.65, Math.min(1.35, orcRealSpd / 170)));
              gi.mixer.update(dt);
              gi.root.position.y = 0;
              gi.root.rotation.set(0, 0, 0);
            } else {
              gi.playClip("idle", 0);
              gi.mixer.update(dt);
              gi.root.position.y = 0;
              gi.root.rotation.set(0, 0, 0);
            }
          } else if (gi.mixer && gi.playClip) {
            gi.mixer.timeScale = 1;
            if (accionPrioritaria) {
              const animSpd = orc.phaseTwoActive ? 1.40 : 1.18;
              gi.playClip("action", animSpd);
            } else if (orcMovingReal) {
              const runSpd = Math.max(0.68, Math.min(1.75, orcRealSpd / (orc.isBoss ? 250 : 215)));
              gi.playClip("run", orc.phaseTwoActive ? runSpd * 1.15 : runSpd);
            } else {
              gi.playClip("idle", 0);
            }
            gi.mixer.update(dt);
          } else if (gi.root) {
            const ph = orc.animPhase || 0;
            let bobY = 0, tiltX = 0, twistY = 0, swayZ = 0;

            if (orcMoving) {
              bobY = Math.abs(Math.sin(orc.walkCycle)) * 0.07;
              swayZ = Math.sin(orc.walkCycle) * 0.055;
              twistY = Math.sin(orc.walkCycle) * 0.05;
              tiltX = 0.05;
            } else {
              bobY = Math.sin(state.worldTime * 2.2 + ph) * 0.018;
            }
            if (orc.hitFlashTimer > 0) tiltX -= 0.14;
            gi.root.position.y = bobY;
            gi.root.rotation.set(tiltX, twistY, swayZ);
          }
          // Fix definitivo anti-hundimiento: clava la suela real de los pies del enemigo/jefe sobre oy + salto
          clavarPiesEnSuelo(gi, oy + (orc.bossJumpZ || 0));
        }

        // Inclinación visible cuando el enemigo está aturdido (Postura rota / Parry)
        orc.mesh.rotation.x = orc.staggerTimer > 0 ? 0.28 + Math.sin(state.worldTime * 22) * 0.05 : 0;
      }

      // Refuerzo final del frame: nunca se ve la espada con el arco equipado (ni al revés)
      aplicarArmaActivaAragorn(aragornMesh.userData);
    }

