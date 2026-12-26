import * as THREE from "three";
import { CONFIG } from "./datos.js";
import { state, aragorn, mouse, S, getCurrentRoom } from "./estado.js";
import {
  to3DX, to3DZ, WATER_Y, getTerrainHeight3D,
  renderer, stage, camera, camState, grupoEscenario
} from "./escena.js";
import { isSprintHeld } from "./controles.js";

// Sincroniza pointerLocked aceptando tanto stage como renderer.domElement
if (typeof document !== "undefined") {
  document.addEventListener("pointerlockchange", () => {
    camState.pointerLocked = Boolean(
      document.pointerLockElement === stage ||
      document.pointerLockElement === renderer.domElement
    );
  });
}

// Re-bloquea la cámara inmediatamente tras elegir una mejora o cerrar la tienda (dentro del mismo clic de usuario)
export function rebloquearPunteroCamara() {
  mouse.left = false;
  mouse.right = false;
  aragorn.isBlocking = false;
  aragorn.isAimingBow = false;
  if (typeof document === "undefined" || document.pointerLockElement) return;
  try {
    if (stage && typeof stage.requestPointerLock === "function") {
      stage.requestPointerLock();
    } else if (renderer && renderer.domElement && typeof renderer.domElement.requestPointerLock === "function") {
      renderer.domElement.requestPointerLock();
    }
  } catch (_) {}
}

const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
// Raycaster anti-clipping de cámara con caché ligera de mallas oclusoras (muros, columnas, props grandes)
const _camRaycaster = new THREE.Raycaster();
const _camRayOrigin = new THREE.Vector3();
const _camRayDir = new THREE.Vector3();
const _camOccluderBox = new THREE.Box3();
let _camOccluderMeshes = [];
let _camOccluderToken = -1;
let _camOccluderChildCount = -1;

export function obtenerMallasOclusorasCamara() {
  if (!grupoEscenario) return _camOccluderMeshes;
  const curToken = state.tokenCargaNivel || 0;
  const curCount = grupoEscenario.children.length;
  if (_camOccluderToken === curToken && _camOccluderChildCount === curCount) return _camOccluderMeshes;

  _camOccluderToken = curToken;
  _camOccluderChildCount = curCount;
  const lista = [];
  grupoEscenario.updateMatrixWorld(true);
  grupoEscenario.traverse((n) => {
    if (!n.isMesh || !n.visible || !n.geometry) return;
    if (n.material && (n.material.transparent || n.material.isMeshBasicMaterial)) return;
    let p = n;
    while (p) {
      if (p.userData && p.userData.isVisualBackdropOnly) return;
      p = p.parent;
    }
    const gt = n.geometry.type || "";
    if (gt === "PlaneGeometry" || gt === "RingGeometry") return;
    // Incluye siempre muros/techos de pasadizos (crearPasadizo3D), rocas grandes y rejas cerradas
    if (n.userData && (n.userData.esPasadizo || n.userData.esTechoPasadizo)) {
      lista.push(n);
      return;
    }
    if (gt === "DodecahedronGeometry" || gt === "IcosahedronGeometry") {
      lista.push(n);
      return;
    }
    _camOccluderBox.setFromObject(n);
    const h = _camOccluderBox.max.y - _camOccluderBox.min.y;
    if (h >= 1.55) lista.push(n);
  });
  _camOccluderMeshes = lista;
  return _camOccluderMeshes;
}

// Fase 9B · Zoom dinámico breve (~0.35s) al ejecutar un Remate / Riposte
export function activarZoomRemate(dur = 0.35) {
  state.riposteZoomTimer = dur;
  state.riposteZoomMax = dur;
}

// Seguimiento suave de Aragorn, fijación de objetivo, FOV dinámico, colisión AABB + Raycaster anti-clipping y sacudidas
export function actualizarCamara3D(dt, ax, az) {
  const realDt = dt > 0 ? dt : 0.016;
  if ((state.riposteZoomTimer || 0) > 0) {
    state.riposteZoomTimer = Math.max(0, state.riposteZoomTimer - realDt);
  }
  const ripostePulse = (state.riposteZoomTimer || 0) > 0
    ? Math.sin((state.riposteZoomTimer / Math.max(0.05, state.riposteZoomMax || 0.35)) * Math.PI)
    : 0;

  camState.zSmooth += (aragorn.z - camState.zSmooth) * Math.min(1, realDt * 6.5);

  // Si hay objetivo fijado (R3 / Tab / F / Clic central), orienta suavemente la cámara para mantenerlo encuadrado
  if (state.lockedTarget && state.lockedTarget.hp > 0) {
    const desiredYaw = Math.atan2(state.lockedTarget.x - aragorn.x, -(state.lockedTarget.y - aragorn.y));
    let diff = desiredYaw - camState.targetYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    camState.targetYaw += diff * Math.min(1, realDt * 5.2);
  }

  // Interpolación suave de cámara con ratón de baja sensibilidad
  let yawDiff = camState.targetYaw - camState.yaw;
  while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
  while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
  camState.yaw += yawDiff * Math.min(1, dt * 10.0);
  camState.pitch += (camState.targetPitch - camState.pitch) * Math.min(1, dt * 10.0);

  const isMovingNow = Math.hypot(aragorn.vx, aragorn.vy) > 30;
  const isBowAim = aragorn.weapon === "bow" && (aragorn.isChargingBow || aragorn.isAimingBow);
  // FOV dinámico: zoom cómodo al apuntar con el arco o al clavar un Remate/Riposte, amplitud al correr
  const targetFov = (isBowAim ? 43.5 : (isSprintHeld() && isMovingNow ? 57.5 : 54)) - ripostePulse * 8.5;
  if (Math.abs(camera.fov - targetFov) > 0.05) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, realDt * 9.5);
    camera.updateProjectionMatrix();
  }

  const fwdX = Math.sin(camState.yaw), fwdZ = -Math.cos(camState.yaw);
  const rgtX = Math.cos(camState.yaw), rgtZ = Math.sin(camState.yaw);

  // Detecta si Aragorn está dentro de un pasadizo techado estrecho para acercar y bajar ligeramente la cámara
  const camRoomNow = getCurrentRoom();
  let techoPasadizo = null;
  if (camRoomNow && camRoomNow.corridorZones) {
    for (let i = 0; i < camRoomNow.corridorZones.length; i++) {
      const cz = camRoomNow.corridorZones[i];
      if (ax >= cz.minX && ax <= cz.maxX && az >= cz.minZ && az <= cz.maxZ) {
        techoPasadizo = cz.roofY;
        break;
      }
    }
  }
  const baseDist = (isBowAim ? 4.95 : camState.dist) * (1 - ripostePulse * 0.28);
  const targetDist = techoPasadizo !== null ? Math.min(baseDist, 3.85) : baseDist;
  const horizDist = targetDist * Math.cos(camState.pitch);
  const rawCamY = (isBowAim ? 2.18 : 2.32) + camState.zSmooth * 0.92 + targetDist * Math.sin(camState.pitch);
  const camY = techoPasadizo !== null ? Math.min(rawCamY, techoPasadizo - 1.05) : rawCamY;
  const shoulderOffset = isBowAim ? 1.25 : (techoPasadizo !== null ? 0.16 : 0.36);

  // Fase 11A · Reduce camera.near en interiores/pasadizos estrechos para evitar clipping contra muros o techos cercanos
  const desiredNear = techoPasadizo !== null ? 0.12 : 0.25;
  if (Math.abs(camera.near - desiredNear) > 0.01) {
    camera.near = desiredNear;
    camera.updateProjectionMatrix();
  }

  _camDesiredPos.set(
    ax - fwdX * horizDist + rgtX * shoulderOffset,
    camY,
    az - fwdZ * horizDist + rgtZ * shoulderOffset
  );
  const limX = CONFIG.worldWidth * S * 0.49;
  const limZ = CONFIG.worldHeight * S * 0.49;
  _camDesiredPos.x = Math.max(-limX, Math.min(limX, _camDesiredPos.x));
  _camDesiredPos.z = Math.max(-limZ, Math.min(limZ, _camDesiredPos.z));

  // Colisión de cámara contra muros/colisionadores y Raycaster anti-clipping
  {
    const camRoom = getCurrentRoom();
    const pivotX = ax;
    const pivotY = 1.95 + camState.zSmooth * 0.92;
    const pivotZ = az;
    const dirX = _camDesiredPos.x - pivotX;
    const dirY = _camDesiredPos.y - pivotY;
    const dirZ = _camDesiredPos.z - pivotZ;
    let bestT = 1.0;

    if (camRoom && camRoom.biomeColliders) {
      for (let i = 0; i < camRoom.biomeColliders.length; i++) {
        const c = camRoom.biomeColliders[i];
        if (!c || c.disabled || (c.h3D !== undefined && c.h3D < 2.1)) continue;
        const minX = to3DX(c.x) - 0.35;
        const maxX = to3DX(c.x + c.w) + 0.35;
        const minZ = to3DZ(c.y) - 0.35;
        const maxZ = to3DZ(c.y + c.h) + 0.35;
        const minY = (c.baseY || 0) - 0.5;
        const maxY = (c.baseY || 0) + (c.h3D !== undefined ? c.h3D : 8.0);

        let tmin = 0.0;
        let tmax = bestT;
        if (Math.abs(dirX) < 1e-6) {
          if (pivotX < minX || pivotX > maxX) continue;
        } else {
          const inv = 1 / dirX;
          let t1 = (minX - pivotX) * inv, t2 = (maxX - pivotX) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) continue;
        }
        if (Math.abs(dirZ) < 1e-6) {
          if (pivotZ < minZ || pivotZ > maxZ) continue;
        } else {
          const inv = 1 / dirZ;
          let t1 = (minZ - pivotZ) * inv, t2 = (maxZ - pivotZ) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) continue;
        }
        if (Math.abs(dirY) < 1e-6) {
          if (pivotY < minY || pivotY > maxY) continue;
        } else {
          const inv = 1 / dirY;
          let t1 = (minY - pivotY) * inv, t2 = (maxY - pivotY) * inv;
          if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
          tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
          if (tmin > tmax) continue;
        }
        if (tmin > 0.04 && tmin < bestT) bestT = tmin;
      }
    }

    // Si la barrera trasera de Sala 2 está cerrada (roomGate1Mesh visible), impide que la cámara quede detrás de la reja roja
    if (camRoom && camRoom.room2RearLocked && !camRoom.room2Cleared && pivotZ < 31.5 && _camDesiredPos.z > 31.2) {
      const tGate = (31.2 - pivotZ) / Math.max(0.001, _camDesiredPos.z - pivotZ);
      if (tGate > 0.1 && tGate < bestT) bestT = tGate;
    }

    // Raycaster corto desde hombro/cabeza de Aragorn hacia la cámara contra muros, techos, rocas, columnas y rejas cerradas
    const rayDist = Math.hypot(dirX, dirY, dirZ);
    if (rayDist > 0.45) {
      const oclusoras = obtenerMallasOclusorasCamara();
      if (oclusoras.length > 0) {
        _camRayOrigin.set(pivotX, pivotY, pivotZ);
        _camRayDir.set(dirX / rayDist, dirY / rayDist, dirZ / rayDist);
        _camRaycaster.set(_camRayOrigin, _camRayDir);
        _camRaycaster.near = 0.15;
        _camRaycaster.far = rayDist;
        const hits = _camRaycaster.intersectObjects(oclusoras, false);
        if (hits.length > 0) {
          const distSegura = Math.max(1.25, hits[0].distance - 0.58);
          const tRay = distSegura / rayDist;
          if (tRay < bestT) bestT = tRay;
        }
      }
    }

    if (bestT < 1.0) {
      const safeT = Math.max(0.18, bestT - 0.04);
      _camDesiredPos.set(pivotX + dirX * safeT, pivotY + dirY * safeT, pivotZ + dirZ * safeT);
    }
    if (techoPasadizo !== null) {
      _camDesiredPos.y = Math.min(_camDesiredPos.y, techoPasadizo - 0.95);
    }
  }

  // Evita que la cámara atraviese colinas o acantilados
  const terrUnderCam = Math.max(WATER_Y, getTerrainHeight3D(_camDesiredPos.x, _camDesiredPos.z));
  _camDesiredPos.y = Math.max(terrUnderCam + 1.35, _camDesiredPos.y);

  const lookDist = isBowAim ? 18.0 : 6.8;
  const pitchLookOffset = (0.30 - camState.pitch) * (isBowAim ? 19.5 : 6.2);
  let lookX = ax + fwdX * lookDist + rgtX * (isBowAim ? 0.98 : 0);
  let lookY = 1.88 + camState.zSmooth * 0.92 + pitchLookOffset;
  let lookZ = az + fwdZ * lookDist + rgtZ * (isBowAim ? 0.98 : 0);
  if (state.lockedTarget && state.lockedTarget.hp > 0) {
    const lt = state.lockedTarget;
    const tx = to3DX(lt.x), tz = to3DZ(lt.y);
    const ty = (lt.z !== undefined ? lt.z : Math.max(WATER_Y, getTerrainHeight3D(tx, tz))) + (lt.bossJumpZ || 0);
    const hVis = lt.role === "balrog" ? 5.2 : lt.role === "sauron" ? 5.0 : (lt.role === "troll" || lt.role === "brute" || lt.role === "cave_troll") ? 4.7 : (lt.role === "witch_king" || lt.role === "lurtz" || lt.role === "orthanc_specter") ? 3.5 : 2.6;
    lookX = ax * 0.38 + tx * 0.62;
    lookZ = az * 0.38 + tz * 0.62;
    lookY = ty + hVis * 0.58;
  }

  const smooth = Math.min(1, realDt * 9.5);
  camState.curPos.lerp(_camDesiredPos, smooth);
  camState.curLook.lerp(_camDesiredLook.set(lookX, lookY, lookZ), smooth);
  camera.position.copy(camState.curPos);
  // Sacudida de cámara activa incluso durante el hitstop para maximizar el peso del impacto
  if ((state.screenShake || 0) > 0.05) {
    const sh = Math.min(14, state.screenShake) * 0.028;
    camera.position.x += (Math.random() - 0.5) * sh;
    camera.position.y += (Math.random() - 0.5) * sh;
    camera.position.z += (Math.random() - 0.5) * sh;
  }
  camera.lookAt(camState.curLook);
}
