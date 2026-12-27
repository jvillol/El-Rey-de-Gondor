import * as THREE from "three";
import { CONFIG, NIVELES } from "./datos.js";
import {
  addBox, addCyl, addSphere, makeMat, addLowPolyIco,
  createDeformedIcosahedronGeo, woodCrateTex
} from "./materiales.js";
import {
  disposeObjeto3D, liberarEscenaCompletaGPU, addContactShadow
} from "./modelosLoader.js";
import { state, aragorn, to2DX, to2DY, getCurrentLevel, getCurrentRoom, showBanner } from "./estado.js";
import {
  S, to3DX, to3DZ, WATER_Y, biomeHasFluidPlane, getTerrainHeight3D, getTerrainHeight2D,
  renderer, scene, ambientLight, hemiLight, dirLight, fillLight, heroLight,
  paintedSkyTexCache, skyDomeMat, celestialBody, celestialBodyMat, horizonRing, horizonRingMat, ambMat,
  createPaintedSkyTexture, sharedWaterBumpTex, sharedFogGateTex,
  grupoEscenario, torchLights, campBonfire3D, clearGroup,
  fallbackTrunkMat, fallbackLeafMats, sharedGrassTexSet, sharedDirtRoadTexSet,
  sharedRuinsGroundTexSet, sharedMoriaSlabTexSet, sharedWhiteMarbleTexSet,
  sharedDarkMudTexSet, getRuinStoneSetForLevel, sharedWoodPlankMat,
  sharedLavaFloorTex, sharedLavaBumpTex, addBiomePointLight
} from "./escena.js";
import { crearLlamaYChispas3D } from "./render3d.js";
import {
  crearTexturaNieblaDarkSouls, obtenerMaterialSilleriaGondor, obtenerMaterialPiedraMoria,
  obtenerMaterialPiedraIsengard, obtenerMaterialMaderaIsengard, obtenerMaterialBarroIsengard,
  obtenerMaterialPiedraHelm, obtenerMaterialBasaltoMordor, aplicarUVMundoCaja, crearMaterialAguaFuente
} from "./materialesPBR.js";

let modeloArbolBase = null;
let roomTreesGroup = null;
let currentTreePlacements = [];
let dioramaLoadToken = 0;
let mtShortcutGateRef = null;

// Interacción [E] exclusiva del atajo lateral de Minas Tirith (Paso 3 Dark Souls)
window.addEventListener("keydown", (e) => {
  if (e.code !== "KeyE" || e.repeat) return;
  if (state.gameState !== "playing" || state.activeBiomeType !== "minas_tirith") return;
  const room = getCurrentRoom();
  if (!room || room.shortcutOpened) return;
  const ax = to3DX(aragorn.x), az = to3DZ(aragorn.y);
  const distGate = Math.hypot(ax - (-5.8), az - 8.7);
  if (distGate > 5.8) return;

  if (ax > -5.8) {
    // Lado Este (Patio Bajo): cerrado desde este lado
    showBanner("Portón cerrado", "Se abre desde el otro lado (sube por la Rampa Sur a la Terraza Alta)", 2.3);
  } else {
    // Lado Oeste (Terraza Alta): desbloquea el atajo
    room.shortcutOpened = true;
    if (room.biomeColliders) {
      room.biomeColliders = room.biomeColliders.filter((c) => !c.isShortcutGate);
    }
    if (mtShortcutGateRef) {
      if (mtShortcutGateRef.grate) mtShortcutGateRef.grate.position.y += 4.3;
      if (mtShortcutGateRef.leverArm) mtShortcutGateRef.leverArm.rotation.z = -0.65;
      if (mtShortcutGateRef.indicatorMat) {
        mtShortcutGateRef.indicatorMat.color.setHex(0x63e6be);
        mtShortcutGateRef.indicatorMat.emissive.setHex(0x40c097);
      }
    }
    showBanner("Atajo desbloqueado", "Portón lateral abierto · Conexión directa entre la Terraza Alta y el Patio Este", 2.8);
  }
});

    export function poblarArbolesEnMapa() {
      if (!roomTreesGroup) return;
      clearGroup(roomTreesGroup);
      for (const p of currentTreePlacements) {
        const h = 4.5 * p.tScale;
        const treeGrp = new THREE.Group();
        treeGrp.position.set(p.tx, p.ty, p.tz);
        treeGrp.rotation.set(p.leanX, p.rotY, p.leanZ);
        addCyl(treeGrp, 0.16 * p.tScale, 0.36 * p.tScale, h, 0, h * 0.48, 0, fallbackTrunkMat, 6);
        addLowPolyIco(treeGrp, 1.55 * p.tScale, 0, h + 0.4 * p.tScale, 0, fallbackLeafMats[p.idx % 3], p.idx * 37 + 1, 1, 0.24, 1.2, 0.86, 1.15);
        roomTreesGroup.add(treeGrp);
      }
    }

    export function vaciarGrupoEscenario() {
      dioramaLoadToken++; // Invalida cualquier carga asíncrona de diorama (ej. Minas_Tirith.glb) en curso
      for (const child of grupoEscenario.children) {
        disposeObjeto3D(child);
      }
      while (grupoEscenario.children.length > 0) {
        grupoEscenario.remove(grupoEscenario.children[0]);
      }

      torchLights.length = 0;
      state.roomPortalMesh = null;
      state.roomShrineMesh = null;
      state.roomGate1Mesh = null;
      state.roomFogGateMesh = null;
      state.roomBossMarkerMesh = null;
      state.eyeOfSauronGroup = null;
      state.helmRainMesh = null;
      state.stormFlashIntensity = 0;
      roomTreesGroup = null;
      currentTreePlacements = [];
      state.roomCrateMeshes = [];
      state.roomDoorBars = [];
      state.helmSiegeBarriers = null;
      mtShortcutGateRef = null;
    }

    // Fase 23B · Barreras temporales translúcidas con colisión sólida en los extremos del tramo del Muro del Bajo (wx = -22.5 y +16.5)
    export function activarBarrerasMuroDelBajo(room, activo) {
      if (!room) return;
      if (room.biomeColliders) {
        room.biomeColliders = room.biomeColliders.filter((c) => !c.isHelmSiegeBarrier);
      }
      if (!activo) {
        if (state.helmSiegeBarriers) state.helmSiegeBarriers.visible = false;
        return;
      }
      if (!state.helmSiegeBarriers) {
        const grp = new THREE.Group();
        grp.name = "HelmSiegeBarriers";
        const barMat = new THREE.MeshBasicMaterial({
          color: 0xffb347,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const edgeMat = new THREE.MeshBasicMaterial({
          color: 0xffdf8e,
          transparent: true,
          opacity: 0.52,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        for (const bx of [-22.5, 16.5]) {
          const wall = new THREE.Mesh(new THREE.PlaneGeometry(15.2, 3.8), barMat);
          wall.rotation.y = Math.PI / 2;
          wall.position.set(bx, 2.5 + 1.9, 69.0);
          wall.renderOrder = 5;
          grp.add(wall);
          for (const ez of [61.6, 76.4]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.9, 6), edgeMat);
            post.position.set(bx, 2.5 + 1.95, ez);
            post.renderOrder = 5;
            grp.add(post);
          }
          const topStrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 15.2), edgeMat);
          topStrip.position.set(bx, 2.5 + 3.8, 69.0);
          topStrip.renderOrder = 5;
          grp.add(topStrip);
        }
        grp.userData = { barMat, edgeMat };
        grupoEscenario.add(grp);
        state.helmSiegeBarriers = grp;
      }
      state.helmSiegeBarriers.visible = true;
      if (room.biomeColliders) {
        for (const bx of [-22.5, 16.5]) {
          const x1 = to2DX(bx - 0.6), x2 = to2DX(bx + 0.6);
          const y1 = to2DY(61.0), y2 = to2DY(77.0);
          room.biomeColliders.push({
            x: Math.min(x1, x2), y: Math.min(y1, y2),
            w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
            h3D: 12.0, baseY: 1.5, isHelmSiegeBarrier: true
          });
        }
      }
    }

    export function actualizarVisualPuertaSala3(room = getCurrentRoom()) {
      if (!state.roomFogGateMesh || !state.roomFogGateMesh.userData) return;
      const u = state.roomFogGateMesh.userData;
      const unlocked = Boolean(room && room.room2Cleared);
      const lockedInside = Boolean(room && room.fogGateLocked);
      if (u.portcullis) u.portcullis.visible = !unlocked;
      if (u.fogMatFront) {
        // Fase 23B · Sello ámbar-rojizo apagado mientras queden enemigos; dorado-plateado translúcido al abrirse el camino al Jefe
        u.fogMatFront.color.setHex(unlocked ? 0xe2decb : 0x8c3a24);
        u.fogMatFront.opacity = lockedInside ? 0.68 : (unlocked ? 0.56 : 0.50);
      }
      if (u.fogMatGlow) {
        u.fogMatGlow.color.setHex(unlocked ? 0xffdf91 : 0xb84e26);
        u.fogMatGlow.opacity = lockedInside ? 0.34 : (unlocked ? 0.30 : 0.26);
      }
      if (u.sillMat) {
        u.sillMat.color.setHex(unlocked ? 0x9e9580 : 0x2d3036);
        u.sillMat.emissive.setHex(unlocked ? 0x8a7240 : 0x262930);
      }
      if (u.fogLight) {
        u.fogLight.color.setHex(unlocked ? 0xffd466 : 0xff3824);
        u.fogLight.intensity = lockedInside ? 5.0 : (unlocked ? 4.2 : 3.4);
      }
    }


    export function crearPasadizo3D(parent, pushCollider3D, {
      x1, z1, x2, z2, ancho = 7.4, alto = 5.4, yBase = 0, yFin = yBase,
      matMuro, matTecho, matViga, conTecho = true, conAntorchas = true, abrirLado = null
    }) {
      const grp = new THREE.Group();
      grp.name = "PasadizoDarkSouls3D";
      const dx = x2 - x1, dz = z2 - z1;
      const esEjeZ = Math.abs(dz) >= Math.abs(dx);
      const len = Math.max(2.0, esEjeZ ? Math.abs(dz) : Math.abs(dx));
      const cx = (x1 + x2) * 0.5, cz = (z1 + z2) * 0.5;
      const yMid = (yBase + yFin) * 0.5;
      const thick = 1.35;
      const halfW = ancho * 0.5;

      const addCleanBox = (w, h, d, x, y, z, mat, esTecho = false) => {
        const m = addBox(grp, w, h, d, x, y, z, mat);
        m.castShadow = false;
        m.receiveShadow = true;
        m.userData.esPasadizo = true;
        if (esTecho) m.userData.esTechoPasadizo = true;
        return m;
      };

      // Registra la zona techada en room.corridorZones para que la cámara baje y se acerque suavemente en pasadizos estrechos
      const curRoomP = getCurrentRoom();
      if (conTecho && curRoomP) {
        if (!curRoomP.corridorZones) curRoomP.corridorZones = [];
        curRoomP.corridorZones.push({
          minX: Math.min(x1, x2) - (esEjeZ ? halfW + 0.5 : 0.5),
          maxX: Math.max(x1, x2) + (esEjeZ ? halfW + 0.5 : 0.5),
          minZ: Math.min(z1, z2) - (esEjeZ ? 0.5 : halfW + 0.5),
          maxZ: Math.max(z1, z2) + (esEjeZ ? 0.5 : halfW + 0.5),
          roofY: Math.max(yBase, yFin) + alto
        });
      }

      // Suelo del corredor elevado +0.05 para evitar z-fighting con el terreno base y terrazas
      if (esEjeZ) addCleanBox(ancho + 0.36, 0.24, len - 0.08, cx, yMid - 0.07, cz, matMuro);
      else addCleanBox(len - 0.08, 0.24, ancho + 0.36, cx, yMid - 0.07, cz, matMuro);

      // Muros laterales cerrados (con hueco opcional para alcoba lateral o emboscada) y colisiones sólidas
      for (const side of [-1, 1]) {
        const tieneHueco = abrirLado && abrirLado.side === side;
        const tramos = tieneHueco
          ? [[0, abrirLado.fromT], [abrirLado.toT, 1]]
          : [[0, 1]];
        for (const [t0, t1] of tramos) {
          const segLen = (t1 - t0) * len;
          if (segLen < 0.8) continue;
          const tMid = (t0 + t1) * 0.5;
          const sy = yBase + (yFin - yBase) * tMid;
          if (esEjeZ) {
            const zMinS = Math.min(z1, z2) + t0 * len;
            const zMaxS = Math.min(z1, z2) + t1 * len;
            const wx = cx + side * (halfW + thick * 0.5);
            addCleanBox(thick, alto + 1.2, segLen, wx, sy + alto * 0.5 - 0.2, (zMinS + zMaxS) * 0.5, matMuro);
            // Solapa 0.8m en los extremos exteriores para sellar esquinas y giros en L sin rendijas
            const padStart = t0 === 0 ? 0.8 : 0.15;
            const padEnd = t1 === 1 ? 0.8 : 0.15;
            if (pushCollider3D) pushCollider3D(wx - thick * 0.65, zMinS - padStart, wx + thick * 0.65, zMaxS + padEnd, alto + 2.5);
          } else {
            const xMinS = Math.min(x1, x2) + t0 * len;
            const xMaxS = Math.min(x1, x2) + t1 * len;
            const wz = cz + side * (halfW + thick * 0.5);
            addCleanBox(segLen, alto + 1.2, thick, (xMinS + xMaxS) * 0.5, sy + alto * 0.5 - 0.2, wz, matMuro);
            const padStart = t0 === 0 ? 0.8 : 0.15;
            const padEnd = t1 === 1 ? 0.8 : 0.15;
            if (pushCollider3D) pushCollider3D(xMinS - padStart, wz - thick * 0.65, xMaxS + padEnd, wz + thick * 0.65, alto + 2.5);
          }
        }
      }

      // Techo abovedado/cerrado + vigas transversales + dinteles de arco en entrada y salida
      if (conTecho) {
        if (esEjeZ) {
          addCleanBox(ancho + thick * 2, 0.75, len + 0.4, cx, Math.max(yBase, yFin) + alto + 0.25, cz, matTecho || matMuro, true);
        } else {
          addCleanBox(len + 0.4, 0.75, ancho + thick * 2, cx, Math.max(yBase, yFin) + alto + 0.25, cz, matTecho || matMuro, true);
        }
      }
      const numVigas = Math.max(2, Math.floor(len / 4.4));
      for (let v = 0; v <= numVigas; v++) {
        const t = v / numVigas;
        const vy = yBase + (yFin - yBase) * t + alto - 0.25;
        if (esEjeZ) {
          const vz = Math.min(z1, z2) + t * len;
          addCleanBox(ancho + 0.6, 0.65, 0.75, cx, vy, vz, matViga || matTecho || matMuro);
          if (conAntorchas && v > 0 && v < numVigas && v % 2 === 1) {
            const sideT = (v % 4 === 1) ? -1 : 1;
            const tx = cx + sideT * (halfW - 0.35);
            crearLlamaYChispas3D(grp, tx, yBase + (yFin - yBase) * t + 2.35, vz, 0.65);
          }
        } else {
          const vx = Math.min(x1, x2) + t * len;
          addCleanBox(0.75, 0.65, ancho + 0.6, vx, vy, cz, matViga || matTecho || matMuro);
          if (conAntorchas && v > 0 && v < numVigas && v % 2 === 1) {
            const sideT = (v % 4 === 1) ? -1 : 1;
            const tz = cz + sideT * (halfW - 0.35);
            crearLlamaYChispas3D(grp, vx, yBase + (yFin - yBase) * t + 2.35, tz, 0.65);
          }
        }
      }

      parent.add(grp);
      return grp;
    }

    export function cargarBioma(nivelInput) {
      vaciarGrupoEscenario();

      const level = typeof nivelInput === "number"
        ? (NIVELES.find((l) => l.id === nivelInput) || getCurrentLevel())
        : (nivelInput || getCurrentLevel());
      const room = getCurrentRoom();
      if (room) {
        room.biomeColliders = [];
        room.corridorZones = [];
      }
      const bioma = level.bioma || "moria";
      state.activeBiomeType = bioma;
      // Empujón extra de FPS en Nivel 3 (diorama 132k tris): tope 1.25x en Minas Tirith, 1.5x en el resto
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, bioma === "minas_tirith" ? 1.25 : 1.5));

      // Atmósfera e iluminación personalizada para los 5 niveles
      const biomeAtmos = {
        moria: {
          fog: 0x181c2b, fogDens: 0.0044,
          amb: 0x8ea4cc, ambInt: 1.45,
          dir: 0xc8daf7, dirInt: 2.20,
          sky: 0xa4b8de, ground: 0xa86a42, hemiInt: 2.10,
          fill: 0xff8c42, fillInt: 1.15,
          heroCol: 0xffe4b8, heroInt: 1.80,
          horizon: 0x181c2b, showHorizonRing: false,
          moon: 0x000000, showCelestial: false,
          part: 0xff7b29, partSize: 0.30, water: 0xe04400
        },
        isengard: {
          fog: 0x332b24, fogDens: 0.0044,
          amb: 0xb59c84, ambInt: 1.35,
          dir: 0xffbe80, dirInt: 2.20,
          sky: 0xb5bec9, ground: 0x8a5838, hemiInt: 1.95,
          fill: 0xff7b33, fillInt: 1.05,
          heroCol: 0xffe0b5, heroInt: 1.60,
          horizon: 0x332b24, showHorizonRing: true,
          moon: 0xffb36b, showCelestial: false,
          part: 0xff9238, partSize: 0.30, water: 0xd9480f
        },
        minas_tirith: {
          fog: 0x3b373a, fogDens: 0.0072,
          amb: 0x8f8783, ambInt: 0.58,
          dir: 0xf0be8c, dirInt: 1.68,
          sky: 0x6b778a, ground: 0x454144, hemiInt: 0.88,
          fill: 0x9aa4b5, fillInt: 0.42,
          heroCol: 0xffcf99, heroInt: 1.18,
          horizon: 0x3b373a, showHorizonRing: true,
          moon: 0xe6d4be, showCelestial: true,
          part: 0xff9d47, partSize: 0.30, water: 0x3d4852
        },
        helm: {
          fog: 0x1d2e47, fogDens: 0.0043,
          amb: 0x8fb2db, ambInt: 1.45,
          dir: 0xc2deff, dirInt: 2.25,
          sky: 0x96bce8, ground: 0x677994, hemiInt: 2.15,
          fill: 0x85b4e8, fillInt: 1.05,
          heroCol: 0xffe8c8, heroInt: 1.70,
          horizon: 0x1d2e47, showHorizonRing: true,
          moon: 0xdbeeff, showCelestial: true,
          part: 0x9ec5f5, partSize: 0.24, water: 0x1d2d3d
        },
        mordor: {
          fog: 0x47170e, fogDens: 0.0043,
          amb: 0xc46b4b, ambInt: 1.40,
          dir: 0xff8c52, dirInt: 2.35,
          sky: 0xe07553, ground: 0x993d26, hemiInt: 2.05,
          fill: 0xff5e1a, fillInt: 1.15,
          heroCol: 0xffd2a6, heroInt: 1.75,
          horizon: 0x47170e, showHorizonRing: true,
          moon: 0xff5912, showCelestial: false,
          part: 0xff6a1a, partSize: 0.35, water: 0xe63900
        }
      }[bioma];

      state.currentBiomeBaseDirInt = biomeAtmos.dirInt;
      state.currentBiomeBaseAmbInt = biomeAtmos.ambInt;
      state.currentBiomeBaseFogHex = biomeAtmos.fog;
      state.stormLightningTimer = 3.5 + Math.random() * 3.5;
      state.stormFlashIntensity = 0;

      scene.background.setHex(biomeAtmos.fog);
      scene.fog.color.setHex(biomeAtmos.fog);
      scene.fog.density = biomeAtmos.fogDens;
      ambientLight.color.setHex(biomeAtmos.amb);
      ambientLight.intensity = biomeAtmos.ambInt;
      dirLight.color.setHex(biomeAtmos.dir);
      dirLight.intensity = biomeAtmos.dirInt;
      hemiLight.color.setHex(biomeAtmos.sky);
      hemiLight.groundColor.setHex(biomeAtmos.ground);
      hemiLight.intensity = biomeAtmos.hemiInt;
      fillLight.color.setHex(biomeAtmos.fill);
      fillLight.intensity = biomeAtmos.fillInt;
      heroLight.color.setHex(biomeAtmos.heroCol);
      heroLight.intensity = biomeAtmos.heroInt;

      skyDomeMat.map = paintedSkyTexCache[level.id] || createPaintedSkyTexture(level.id);
      skyDomeMat.needsUpdate = true;
      horizonRingMat.color.setHex(biomeAtmos.horizon);
      horizonRing.visible = biomeAtmos.showHorizonRing;
      celestialBodyMat.color.setHex(biomeAtmos.moon);
      celestialBody.visible = biomeAtmos.showCelestial;
      ambMat.color.setHex(biomeAtmos.part);
      ambMat.size = biomeAtmos.partSize;

      const W3 = CONFIG.worldWidth * S;
      const H3 = CONFIG.worldHeight * S;

      // 1. SUELO 3D ESPECÍFICO DE CADA UNO DE LOS 5 NIVELES
      const terrGeo = new THREE.PlaneGeometry(W3 + 70, H3 + 70, 160, 160);
      terrGeo.rotateX(-Math.PI / 2);
      const posArr = terrGeo.attributes.position;
      const colors = new Float32Array(posArr.count * 3);
      const tmpC = new THREE.Color();

      if (bioma === "moria") {
        // Fase 22A · Fondo abisal plano muy por debajo de los salones (y = -10.5) para el foso del Puente de Khazad-dûm (cero bultos bajo el suelo)
        const cAbyss = new THREE.Color(0x0b0c12);
        for (let i = 0; i < posArr.count; i++) {
          posArr.setY(i, -10.5);
          colors[i * 3] = cAbyss.r; colors[i * 3 + 1] = cAbyss.g; colors[i * 3 + 2] = cAbyss.b;
        }
      } else if (bioma === "isengard") {
        // Fase 22B · Suelo base profundo plano (y = -4.2) bajo los patios y las Fosas de Fundición (0 manchas ovaladas ni bultos)
        const cMudBase = new THREE.Color(0x2d2722);
        for (let i = 0; i < posArr.count; i++) {
          posArr.setY(i, -4.2);
          colors[i * 3] = cMudBase.r; colors[i * 3 + 1] = cMudBase.g; colors[i * 3 + 2] = cMudBase.b;
        }
      } else if (bioma === "minas_tirith") {
        // Fase 21 · Suelo base 100% plano bajo las losas (y = -0.22) para eliminar el antiguo montículo de getTerrainHeight3D en el flanco izquierdo
        const cMarbleBright = new THREE.Color(0xeae5dc);
        const cMarbleWarm = new THREE.Color(0xd1cbc0);
        for (let i = 0; i < posArr.count; i++) {
          const vx = posArr.getX(i), vz = posArr.getZ(i);
          posArr.setY(i, -0.22);
          const checker = ((Math.floor(vx * 0.3) + Math.floor(vz * 0.3)) & 1) ? 0.14 : 0.0;
          tmpC.copy(cMarbleWarm).lerp(cMarbleBright, 0.50 + checker);
          colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
        }
      } else if (bioma === "helm") {
        // Fase 22C · Suelo base plano bajo la fortaleza de Helm (y = -0.35, sin bultos heredados ni calzada deformada)
        const cWetDark = new THREE.Color(0x212936);
        for (let i = 0; i < posArr.count; i++) {
          posArr.setY(i, -0.35);
          colors[i * 3] = cWetDark.r; colors[i * 3 + 1] = cWetDark.g; colors[i * 3 + 2] = cWetDark.b;
        }
      } else {
        // Fase 22D · Mordor: lecho volcánico plano muy por debajo del mar de lava (y = -4.6)
        const cObsidian = new THREE.Color(0x140a08);
        for (let i = 0; i < posArr.count; i++) {
          posArr.setY(i, -4.6);
          colors[i * 3] = cObsidian.r; colors[i * 3 + 1] = cObsidian.g; colors[i * 3 + 2] = cObsidian.b;
        }
      }
      terrGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      terrGeo.computeVertexNormals();

      let terrainMat;
      if (bioma === "moria") {
        terrainMat = new THREE.MeshStandardMaterial({
          vertexColors: true, map: sharedMoriaSlabTexSet.map, bumpMap: sharedMoriaSlabTexSet.bumpMap,
          bumpScale: 0.095, roughnessMap: sharedMoriaSlabTexSet.roughnessMap, roughness: 0.84, metalness: 0.14
        });
      } else if (bioma === "isengard") {
        terrainMat = new THREE.MeshStandardMaterial({
          vertexColors: true, map: sharedDarkMudTexSet.map, bumpMap: sharedDarkMudTexSet.bumpMap,
          bumpScale: 0.09, roughnessMap: sharedDarkMudTexSet.roughnessMap, roughness: 0.72, metalness: 0.06
        });
      } else if (bioma === "minas_tirith") {
        terrainMat = new THREE.MeshStandardMaterial({
          color: 0x8b8e94,
          vertexColors: true, map: sharedWhiteMarbleTexSet.map, bumpMap: sharedWhiteMarbleTexSet.bumpMap,
          bumpScale: 0.075, roughnessMap: sharedWhiteMarbleTexSet.roughnessMap, roughness: 0.86, metalness: 0.05
        });
      } else if (bioma === "helm") {
        terrainMat = new THREE.MeshStandardMaterial({
          vertexColors: true, map: sharedRuinsGroundTexSet.map, bumpMap: sharedRuinsGroundTexSet.bumpMap,
          bumpScale: 0.085, roughnessMap: sharedRuinsGroundTexSet.roughnessMap, roughness: 0.54, metalness: 0.14
        });
      } else {
        terrainMat = new THREE.MeshStandardMaterial({
          vertexColors: true, map: sharedLavaFloorTex, bumpMap: sharedLavaBumpTex, bumpScale: 0.085, roughness: 0.88, metalness: 0.08
        });
      }
      const terrainMesh = new THREE.Mesh(terrGeo, terrainMat);
      terrainMesh.receiveShadow = true;
      terrainMesh.frustumCulled = false;
      grupoEscenario.add(terrainMesh);

      const stoneSets = getRuinStoneSetForLevel(level);
      const isMarble = bioma === "minas_tirith";
      const isWetHelm = bioma === "helm";
      const wallMat = new THREE.MeshStandardMaterial({
        color: isMarble ? 0x878990 : 0xffffff,
        map: isMarble ? sharedWhiteMarbleTexSet.map : stoneSets.wall.map,
        bumpMap: isMarble ? sharedWhiteMarbleTexSet.bumpMap : stoneSets.wall.bumpMap,
        bumpScale: isMarble ? 0.075 : 0.085,
        roughnessMap: isMarble ? sharedWhiteMarbleTexSet.roughnessMap : stoneSets.wall.roughnessMap,
        roughness: isWetHelm ? 0.56 : (isMarble ? 0.84 : 0.88),
        metalness: isWetHelm ? 0.14 : 0.06
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: isMarble ? 0xa3a5ab : (bioma === "isengard" ? 0x6b645c : (bioma === "mordor" ? 0x593d36 : 0x8a929e)),
        map: isMarble ? sharedWhiteMarbleTexSet.map : stoneSets.block.map,
        bumpMap: isMarble ? sharedWhiteMarbleTexSet.bumpMap : stoneSets.block.bumpMap,
        bumpScale: isMarble ? 0.065 : 0.075,
        roughnessMap: isMarble ? sharedWhiteMarbleTexSet.roughnessMap : stoneSets.block.roughnessMap,
        roughness: isWetHelm ? 0.52 : (isMarble ? 0.78 : 0.86),
        metalness: isWetHelm ? 0.16 : 0.08
      });
      const sceneryMat = new THREE.MeshStandardMaterial({
        color: level.rockHex, bumpMap: stoneSets.block.bumpMap, bumpScale: 0.035,
        roughnessMap: stoneSets.block.roughnessMap, roughness: isWetHelm ? 0.65 : 0.90, metalness: 0.06, flatShading: true
      });
      const darkCliffMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(level.rockHex).multiplyScalar(isMarble ? 0.82 : 0.72),
        bumpMap: stoneSets.block.bumpMap, bumpScale: 0.035, roughness: 0.92, metalness: 0.05, flatShading: true
      });
      const mossyCapMat = new THREE.MeshStandardMaterial({
        color: level.rockHex, roughness: 0.88, metalness: 0.04, flatShading: true
      });
      const woodPlankMat = sharedWoodPlankMat;
      const darkIronMat = makeMat(0x20232a, 0.36, 0.82);
      const obsidianMat = makeMat(0x111318, 0.22, 0.78);
      const outerFlameMat = makeMat(0xff7b1a, 0.2, 0, 0xff5500, 2.2);
      const innerFlameMat = makeMat(0xfff3b0, 0.1, 0, 0xffd166, 2.7);
      const lavaGlowMat = makeMat(0xff4d00, 0.22, 0.05, 0xff3800, 2.8);

      const roadCenterAtZ = (z) => {
        const pinch1 = Math.min(1, Math.abs(z - 32) / 9.5);
        const pinch2 = Math.min(1, Math.abs(z + 26) / 9.5);
        return Math.sin(z * 0.05) * 2.4 * pinch1 * pinch2;
      };

      // Calzada central legacy desactivada (los 4 biomas reconstruidos usan sus propias losas PBR)
      if (false) {
        const roadLen = 142;
        const roadGeo = new THREE.PlaneGeometry(6.2, roadLen, 16, 160);
        roadGeo.rotateX(-Math.PI / 2);
        const rPos = roadGeo.attributes.position;
        for (let i = 0; i < rPos.count; i++) {
          const lx = rPos.getX(i), lz = rPos.getZ(i) - 3;
          const wx = lx + roadCenterAtZ(lz);
          rPos.setXYZ(i, wx, getTerrainHeight3D(wx, lz) + 0.024, lz);
        }
        roadGeo.computeVertexNormals();
        const useStone = bioma === "minas_tirith" || bioma === "helm";
        const roadTex = isMarble ? sharedWhiteMarbleTexSet : (useStone ? stoneSets.block : sharedDirtRoadTexSet);
        const roadMat = new THREE.MeshStandardMaterial({
          map: roadTex.map,
          bumpMap: roadTex.bumpMap,
          bumpScale: 0.08,
          roughnessMap: roadTex.roughnessMap,
          alphaMap: sharedDirtRoadTexSet.alphaMap,
          transparent: true,
          depthWrite: false,
          roughness: isWetHelm ? 0.50 : (isMarble ? 0.56 : 0.88),
          metalness: isWetHelm ? 0.14 : 0.04,
          polygonOffset: true,
          polygonOffsetFactor: -1
        });
        const roadMesh = new THREE.Mesh(roadGeo, roadMat);
        roadMesh.renderOrder = 1;
        roadMesh.receiveShadow = true;
        grupoEscenario.add(roadMesh);
      }

      // 2. PLANO DE LAVA INCANDESCENTE EN MORDOR (Nivel 5)
      if (biomeHasFluidPlane(bioma)) {
        const lavaPlaneMat = new THREE.MeshStandardMaterial({
          color: 0xe63900,
          bumpMap: sharedWaterBumpTex,
          bumpScale: 0.05,
          roughness: 0.30,
          metalness: 0.12,
          transparent: true,
          depthWrite: false,
          opacity: 0.94,
          emissive: 0xff3b00,
          emissiveIntensity: 1.05
        });
        const lavaMesh = new THREE.Mesh(new THREE.PlaneGeometry(W3 + 100, H3 + 100), lavaPlaneMat);
        lavaMesh.rotation.x = -Math.PI / 2;
        lavaMesh.position.y = bioma === "mordor" ? -3.8 : WATER_Y;
        lavaMesh.renderOrder = 2;
        lavaMesh.userData.skipPBR = true;
        grupoEscenario.add(lavaMesh);
      }

      // Helper para registrar muros físicos y barreras entre salas
      const pushCollider3D = (minWX, minWZ, maxWX, maxWZ, h3D = 15, extra = {}) => {
        if (!room || !room.biomeColliders) return;
        const x1 = to2DX(Math.min(minWX, maxWX));
        const x2 = to2DX(Math.max(minWX, maxWX));
        const y1 = to2DY(Math.min(minWZ, maxWZ));
        const y2 = to2DY(Math.max(minWZ, maxWZ));
        room.biomeColliders.push({
          x: x1, y: y1, w: Math.max(8, x2 - x1), h: Math.max(8, y2 - y1),
          h3D, baseY: -2.0, ...extra
        });
      };

      // Fase 16 + 20A + 22A + 22B · Regla de oro (Visual + Colisión siempre acoplados con Box3 real + UV en metros reales)
      const _solidBox3 = new THREE.Box3();
      const crearMuroSolido = (parent, w, h, d, x, y, z, mat, extraCol = {}) => {
        const esPiedraMoria = bioma === "moria" && mat !== woodPlankMat && mat !== darkIronMat && mat !== obsidianMat;
        const esPiedraMT = bioma === "minas_tirith" && mat !== woodPlankMat;
        const esPiedraIse = bioma === "isengard" && mat !== woodPlankMat && mat !== darkIronMat;
        const esPiedraHelm = bioma === "helm" && mat !== woodPlankMat && mat !== darkIronMat;
        const esPiedraMordor = bioma === "mordor" && mat !== woodPlankMat && mat !== darkIronMat && mat !== obsidianMat;
        const useMat = esPiedraMT
          ? obtenerMaterialSilleriaGondor(mat === trimMat)
          : (esPiedraMoria ? obtenerMaterialPiedraMoria(mat === trimMat)
            : (esPiedraIse ? obtenerMaterialPiedraIsengard(mat === trimMat)
              : (esPiedraHelm ? obtenerMaterialPiedraHelm(mat === trimMat)
                : (esPiedraMordor ? obtenerMaterialBasaltoMordor(mat === trimMat) : mat))));
        const m = addBox(parent, w, h, d, x, y, z, useMat);
        if (esPiedraMT || esPiedraMoria || esPiedraIse || esPiedraHelm || esPiedraMordor) aplicarUVMundoCaja(m, 4.0);
        else if (mat === woodPlankMat || mat === darkIronMat || mat === obsidianMat) m.userData.skipPBR = true;
        m.castShadow = false;
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.updateMatrixWorld(true);
        _solidBox3.setFromObject(m);
        pushCollider3D(
          _solidBox3.min.x, _solidBox3.min.z, _solidBox3.max.x, _solidBox3.max.z,
          extraCol.h3D !== undefined ? extraCol.h3D : Math.max(2.6, (_solidBox3.max.y - _solidBox3.min.y) + 1.2),
          { baseY: _solidBox3.min.y - 0.4, ...extraCol }
        );
        return m;
      };
      const crearRocaSolida = (parent, rad, x, y, z, mat, seed, detail = 1, rough = 0.26, sx = 1, sy = 1, sz = 1, flat = true) => {
        const m = addLowPolyIco(parent, rad, x, y, z, mat, seed, detail, rough, sx, sy, sz, flat);
        m.updateMatrixWorld(true);
        _solidBox3.setFromObject(m);
        pushCollider3D(
          _solidBox3.min.x + 0.25, _solidBox3.min.z + 0.25, _solidBox3.max.x - 0.25, _solidBox3.max.z - 0.25,
          Math.max(3.5, (_solidBox3.max.y - _solidBox3.min.y) + 1.5),
          { baseY: _solidBox3.min.y - 0.5 }
        );
        return m;
      };

      const buildStandingTorch3D = (tx, tz, phase = 0, colHex = 0xff8426) => {
        const ty = getTerrainHeight3D(tx, tz);
        addCyl(grupoEscenario, 0.24, 0.36, 1.35, tx, ty + 0.5, tz, wallMat, 8);
        addCyl(grupoEscenario, 0.07, 0.09, 1.5, tx, ty + 1.8, tz, darkIronMat, 7);
        addCyl(grupoEscenario, 0.28, 0.15, 0.3, tx, ty + 2.55, tz, darkIronMat, 8);
        // Fase 11B: solo brasas en el cuenco + llama/chispas 3D suaves (0 esferas naranjas flotantes)
        addCyl(grupoEscenario, 0.22, 0.18, 0.08, tx, ty + 2.66, tz, lavaGlowMat, 7);
        crearLlamaYChispas3D(grupoEscenario, tx, ty + 2.62, tz, 0.78);
      };

      const buildDwarvenBrazier3D = (bx, bz, phase = 0) => {
        const by = getTerrainHeight3D(bx, bz);
        addBox(grupoEscenario, 1.25, 0.95, 1.25, bx, by + 0.35, bz, wallMat);
        addCyl(grupoEscenario, 0.76, 0.44, 0.58, bx, by + 1.08, bz, darkIronMat, 8);
        // Fase 11B: brasas incandescentes dentro del cuenco + llama/chispas 3D (sin esfera naranja flotante)
        addCyl(grupoEscenario, 0.62, 0.48, 0.12, bx, by + 1.32, bz, lavaGlowMat, 8);
        crearLlamaYChispas3D(grupoEscenario, bx, by + 1.32, bz, 1.12);
      };

      const buildPortcullisGrate = (width, height) => {
        const pGrp = new THREE.Group();
        pGrp.name = "PortcullisFallback";
        // Fase 11B · Hierro forjado oscuro / acero envejecido (sin rojo neón) + pequeño sello cálido en el mecanismo
        const barMat = makeMat(0x2a2d33, 0.55, 0.75, 0x000000, 0.0);
        const lockSealMat = makeMat(0x8c6230, 0.42, 0.65, 0xc97b28, 0.55);
        const barCount = 7;
        for (let b = 0; b < barCount; b++) {
          const bx = -width * 0.44 + (b / (barCount - 1)) * (width * 0.88);
          addCyl(pGrp, 0.085, 0.085, height, bx, height * 0.5, 0, barMat, 6);
          addCyl(pGrp, 0.02, 0.13, 0.35, bx, 0.22, 0, barMat, 6);
        }
        for (const hy of [height * 0.25, height * 0.55, height * 0.85]) {
          addBox(pGrp, width * 0.94, 0.16, 0.20, 0, hy, 0, barMat);
        }
        // Sello/cerradura sutil en el centro del travesaño inferior
        addBox(pGrp, 0.38, 0.34, 0.26, 0, height * 0.25, 0, lockSealMat);
        return pGrp;
      };

      // =======================================================================
      // ESTRUCTURA EN 3 SALAS BLOQUEADAS ("PASA PANTALLAS": SALA 1 -> SALA 2 -> SALA 3)
      // =======================================================================
      const isWalledFortress = bioma === "minas_tirith" || bioma === "helm";
      const isMoria = bioma === "moria";
      const isMT = bioma === "minas_tirith";
      const isIsengard = bioma === "isengard";
      const isHelm = bioma === "helm";
      const isMordor = bioma === "mordor";

      // 1-3. Cierres exteriores legacy desactivados (los 5 niveles están reconstruidos desde cero con crearMuroSolido)
      if (!isMT && !isMoria && !isIsengard && !isHelm && !isMordor) {
      pushCollider3D(-32, 72.5, 32, 82, 16);
      pushCollider3D(-36, 32.5, -24.0, 74, 16);
      pushCollider3D(24.0, 32.5, 36, 74, 16);

      for (let i = 0; i <= 10; i++) {
        const sx = -24 + i * 4.8;
        if (isWalledFortress) {
          addBox(grupoEscenario, 5.0, 6.2 + (i % 2) * 1.1, 2.8, sx, 2.6, 73.8, wallMat);
        } else if (isMoria) {
          addBox(grupoEscenario, 5.2, 26, 3.4, sx, 12, 74.0, darkCliffMat);
        } else {
          addLowPolyIco(grupoEscenario, 4.4 + (i % 3) * 0.9, sx, 2.8, 74.2 + (i % 2) * 1.2, i % 2 === 0 ? sceneryMat : darkCliffMat, i * 19 + 3, 1, 0.26, 1.2, 1.15, 0.95, true);
        }
      }
      for (const side of [-1, 1]) {
        for (let z = 36; z <= 72; z += 5.2) {
          const wx = side * 25.4;
          if (isWalledFortress) {
            addBox(grupoEscenario, 2.8, 5.8 + (Math.abs(Math.round(z)) % 2) * 1.2, 5.4, wx, 2.4, z, z % 2 === 0 ? wallMat : trimMat);
          } else if (isMoria) {
            addBox(grupoEscenario, 3.6, 26, 5.6, wx, 12, z, darkCliffMat);
          } else {
            addLowPolyIco(grupoEscenario, 4.3, wx + side * 0.8, 2.6, z, z % 2 === 0 ? darkCliffMat : sceneryMat, Math.round(z * 13) + side, 1, 0.28, 1.0, 1.2, 1.25, true);
          }
        }
      }

      // 2. ARCO DE PASO ENTRE ZONA INICIAL Y ZONA INTERMEDIA (wz = 32): paso abierto sin reja bloqueada (Fase 18B)
      pushCollider3D(-78, 30.3, -4.6, 33.7, 16);
      pushCollider3D(4.6, 30.3, 78, 33.7, 16);
      {
        const archY = getTerrainHeight3D(0, 32);
        for (const side of [-1, 1]) {
          for (let d = 6.8; d <= 30; d += 4.6) {
            const wx = side * d;
            const wy = getTerrainHeight3D(wx, 32);
            if (isMoria) {
              addBox(grupoEscenario, 4.9, 26, 3.6, wx, 12, 32, wallMat);
            } else if (isWalledFortress) {
              const wh = 6.2 + (Math.round(d) % 2) * 1.1;
              addBox(grupoEscenario, 4.8, wh + 2, 3.0, wx, wy + wh * 0.5 - 0.6, 32, wallMat);
              addBox(grupoEscenario, 1.8, 1.2, 3.2, wx, wy + wh + 0.5, 32, trimMat);
            } else {
              addLowPolyIco(grupoEscenario, 4.2, wx, wy + 2.5, 32 + (Math.round(d) % 2) * 0.8, d < 12 ? sceneryMat : darkCliffMat, Math.round(d * 29), 1, 0.27, 1.15, 1.32, 0.92, true);
            }
          }
        }
        const archH = isMoria ? 9.5 : 7.4;
        addBox(grupoEscenario, 2.2, archH + 1.5, 3.0, -5.5, archY + archH * 0.5 - 0.5, 32, trimMat);
        addBox(grupoEscenario, 2.2, archH + 1.5, 3.0, 5.5, archY + archH * 0.5 - 0.5, 32, trimMat);
        // Colisionadores sólidos individuales en ambos pilares del arco (vano central abierto)
        pushCollider3D(-6.8, 30.2, -4.2, 33.8, archH + 2.0);
        pushCollider3D(4.2, 30.2, 6.8, 33.8, archH + 2.0);
        addBox(grupoEscenario, 13.4, 1.7, 3.2, 0, archY + archH + 0.5, 32, wallMat);
        addBox(grupoEscenario, 9.6, 0.85, 3.4, 0, archY + archH + 1.6, 32, trimMat);
        if (isMoria) {
          addBox(grupoEscenario, 14.0, 14.5, 3.2, 0, archY + archH + 8.5, 32, wallMat);
          buildDwarvenBrazier3D(-6.2, 35.2, 0.5);
          buildDwarvenBrazier3D(6.2, 35.2, 2.1);
        } else {
          buildStandingTorch3D(-5.8, 35.0, 0.6);
          buildStandingTorch3D(5.8, 35.0, 2.3);
        }

        // Contenedor oculto para compatibilidad (sin reja cerrada)
        state.roomGate1Mesh = new THREE.Group();
        state.roomGate1Mesh.visible = false;
      }

      // 3. Cierre lateral de SALA 2
      pushCollider3D(-38, -26, -27.2, 31.5, 16);
      pushCollider3D(27.2, -26, 37.2, 31.5, 16);
      for (const side of [-1, 1]) {
        for (let z = -22; z <= 28; z += 5.4) {
          const wx = side * 28.6;
          const wy = getTerrainHeight3D(wx, z);
          if (isMoria) {
            addBox(grupoEscenario, 3.8, 26, 5.8, wx, 12, z, darkCliffMat);
          } else if (isWalledFortress) {
            const wh = 6.0 + (Math.abs(Math.round(z)) % 2) * 1.4;
            addBox(grupoEscenario, 2.8, wh + 2, 5.5, wx, wy + wh * 0.5 - 0.6, z, z % 2 === 0 ? wallMat : trimMat);
          } else {
            addLowPolyIco(grupoEscenario, 4.5, wx + side * 0.9, wy + 2.5, z, Math.round(z) % 2 === 0 ? sceneryMat : darkCliffMat, Math.round((z + 50) * 17) + side, 1, 0.28, 1.0, 1.25, 1.25, true);
          }
        }
      }
      } // fin legacy
      if (isMT || isMoria || isIsengard || isHelm || isMordor) {
        state.roomGate1Mesh = new THREE.Group();
        state.roomGate1Mesh.visible = false;
      }

      // 4. BARRERA DEL JEFE (wz = -26, centrada en x=0: y=4.5 en Minas Tirith y Mordor, y=3.5 en Helm, y=2.5 en Moria, y=0 en Isengard)
      const fogGateCX = 0.0;
      const fogGateBaseY = (bioma === "minas_tirith" || bioma === "mordor") ? 4.5 : (bioma === "helm" ? 3.5 : (bioma === "moria" ? 2.5 : 0.0));
      pushCollider3D(-78, -27.7, fogGateCX - 4.2, -24.3, 17);
      pushCollider3D(fogGateCX + 4.2, -27.7, 78, -24.3, 17);
      if (!room || !room.bossDefeated) {
        pushCollider3D(fogGateCX - 4.4, -26.7, fogGateCX + 4.4, -25.3, 15, { isFogGate: true });
      }
      {
        const gateY = fogGateBaseY;
        if (!isMT && !isMoria && !isIsengard && !isHelm && !isMordor) {
          for (const side of [-1, 1]) {
            for (let d = 6.2; d <= 30; d += 4.6) {
              const wx = fogGateCX + side * d;
              const wy = getTerrainHeight3D(wx, -26);
              if (isMoria) {
                addBox(grupoEscenario, 4.9, 26, 3.8, wx, 12, -26, wallMat);
              } else if (isWalledFortress) {
                const wh = 6.8 + (Math.round(d) % 2) * 1.3;
                addBox(grupoEscenario, 4.8, wh + 2, 3.2, wx, wy + wh * 0.5 - 0.6, -26, wallMat);
                addBox(grupoEscenario, 1.8, 1.2, 3.3, wx, wy + wh + 0.5, -26, trimMat);
              } else {
                addLowPolyIco(grupoEscenario, 4.4, wx, wy + 2.9, -26, d < 12 ? sceneryMat : darkCliffMat, Math.round(d * 41) + 7, 1, 0.26, 1.15, 1.42, 0.92, true);
              }
            }
          }
        }
        const pH = isMoria ? 10.2 : 8.2;
        const esNivelReconstruido = isMT || isMoria || isIsengard || isHelm || isMordor;
        const pDepth = esNivelReconstruido ? 2.0 : 3.6;
        addBox(grupoEscenario, 2.4, pH + 1.6, pDepth, fogGateCX - 5.0, gateY + pH * 0.5 - 0.5, -26, trimMat);
        addBox(grupoEscenario, 2.4, pH + 1.6, pDepth, fogGateCX + 5.0, gateY + pH * 0.5 - 0.5, -26, trimMat);
        // Colisionadores sólidos individuales en ambos pilares del portal de la Arena del Jefe (vano central libre)
        pushCollider3D(fogGateCX - 6.2, -27.2, fogGateCX - 3.8, -24.8, pH + 6.0);
        pushCollider3D(fogGateCX + 3.8, -27.2, fogGateCX + 6.2, -24.8, pH + 6.0);
        addBox(grupoEscenario, 12.6, 1.9, pDepth + 0.2, fogGateCX, gateY + pH + 0.6, -26, wallMat);
        addBox(grupoEscenario, 8.8, 1.0, pDepth + 0.4, fogGateCX, gateY + pH + 1.9, -26, trimMat);
        if (isMoria) {
          addBox(grupoEscenario, 13.0, 14, pDepth, fogGateCX, gateY + pH + 8.2, -26, wallMat);
        }
        // Fase 25A · En los 5 niveles reconstruidos las antorchas del umbral ya se colocan sobre walkableSurface en niveles.js (evita postes fantasma en las escaleras de Helm/MT/Mordor)
        if (!esNivelReconstruido) {
          buildStandingTorch3D(fogGateCX - 5.4, -22.8, 1.1, 0xff9429);
          buildStandingTorch3D(fogGateCX + 5.4, -22.8, 2.9, 0xff9429);
        }

        state.roomFogGateMesh = new THREE.Group();
        state.roomFogGateMesh.position.set(fogGateCX, gateY, -26);

        const portcullis = buildPortcullisGrate(7.6, pH - 0.3);
        state.roomFogGateMesh.add(portcullis);

        const dsFogTex1 = crearTexturaNieblaDarkSouls();
        const dsFogTex2 = dsFogTex1.clone();
        dsFogTex2.needsUpdate = true;
        const fogMatFront = new THREE.MeshBasicMaterial({
          color: 0xd2d6dc,
          map: dsFogTex1,
          transparent: true,
          opacity: 0.56,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const fogMatGlow = new THREE.MeshBasicMaterial({
          color: 0xdfd3b8,
          map: dsFogTex2,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const curtain1 = new THREE.Mesh(new THREE.PlaneGeometry(7.8, pH - 0.2), fogMatFront);
        curtain1.position.set(0, (pH - 0.2) * 0.5, 0.14);
        curtain1.renderOrder = 4;
        state.roomFogGateMesh.add(curtain1);

        const curtain2 = new THREE.Mesh(new THREE.PlaneGeometry(7.8, pH - 0.2), fogMatGlow);
        curtain2.position.set(0, (pH - 0.2) * 0.5, -0.14);
        curtain2.renderOrder = 4;
        state.roomFogGateMesh.add(curtain2);

        // Fase 16 · Sin línea amarilla/brillante en la base de la Puerta de Niebla
        const sillMat = makeMat(0x2d3036, 0.55, 0.5, 0x000000, 0.0);

        state.roomFogGateMesh.visible = !(room && room.bossDefeated);
        state.roomFogGateMesh.userData = { fogMatFront, fogMatGlow, fogLight: null, sillMat, portcullis };
        actualizarVisualPuertaSala3(room);
        grupoEscenario.add(state.roomFogGateMesh);
      }

      // 5. SALA 3: ARENA DEL JEFE (wz ∈ [-76, -27]) — Moria y Minas Tirith construyen sus propias arenas cerradas en sus bloques dedicados
      if (isMoria) {
        // Fase 22A · Abismo de la Llama de Udûn se construye limpio en el bloque dedicado de Moria (0 colisionadores legacy)
      } else {
        const isMinasTirith = bioma === "minas_tirith";
        const arenaCX = 0, arenaCZ = -51.5, arenaR = 24.2;

        if (isMinasTirith || isIsengard || isHelm || isMordor) {
          // Fase 17A + 22A-22D · Todos los niveles construyen sus propias arenas cerradas en sus bloques dedicados
        } else {
          const segs = 20;
          for (let s = 0; s < segs; s++) {
            const ang = (s / segs) * Math.PI * 2;
            const rx = arenaCX + Math.sin(ang) * arenaR;
            const rz = arenaCZ + Math.cos(ang) * arenaR;
            if (rz > -29.2 && Math.abs(rx) < 6.4) continue;
            const ry = getTerrainHeight3D(rx, rz);
            const colPad = 3.6;
            pushCollider3D(rx - colPad, rz - colPad, rx + colPad, rz + colPad, 16);

            if (isWalledFortress) {
              const wh = 5.4 + (s % 2) * 1.6;
              const pillar = addBox(grupoEscenario, 4.5, wh + 2, 2.6, rx, ry + wh * 0.5 - 0.5, rz, s % 2 === 0 ? wallMat : trimMat);
              pillar.rotation.y = ang;
              if (s % 2 === 0) {
                const tx = arenaCX + Math.sin(ang) * (arenaR - 2.6);
                const tz = arenaCZ + Math.cos(ang) * (arenaR - 2.6);
                buildStandingTorch3D(tx, tz, s * 1.1);
              }
            } else {
              addLowPolyIco(grupoEscenario, 4.3, rx, ry + 2.6, rz, s % 2 === 0 ? sceneryMat : darkCliffMat, s * 31 + 9, 1, 0.26, 1.15, 1.35, 1.05, true);
              if (s % 2 === 0) {
                const mx = arenaCX + Math.sin(ang) * (arenaR - 2.8);
                const mz = arenaCZ + Math.cos(ang) * (arenaR - 2.8);
                const my = getTerrainHeight3D(mx, mz);
                addCyl(grupoEscenario, 0.55, 0.78, 5.2, mx, my + 2.4, mz, bioma === "isengard" ? obsidianMat : trimMat, 7);
              }
            }
          }
        }
      }

      // Estrado rúnico central de la Arena del Jefe (centrado en x=0 en todos los niveles)
      {
        const bmx = 0;
        const bmz = bioma === "moria" ? -48.0 : (bioma === "mordor" ? -53.0 : (bioma === "minas_tirith" || bioma === "helm" ? -50.0 : -49.0));
        const bmy = (bioma === "minas_tirith" || bioma === "mordor") ? 4.5 : (bioma === "helm" ? 3.5 : (bioma === "moria" ? 2.5 : 0.0));
        state.roomBossMarkerMesh = new THREE.Group();
        state.roomBossMarkerMesh.position.set(bmx, bmy, bmz);

        addCyl(state.roomBossMarkerMesh, 3.1, 3.5, 0.28, 0, 0.14, 0, trimMat, 16);
        const outerRune = new THREE.Mesh(
          new THREE.RingGeometry(2.35, 2.75, 32),
          new THREE.MeshBasicMaterial({ color: 0xffb703, side: THREE.DoubleSide, transparent: true, opacity: 0.82, depthWrite: false })
        );
        outerRune.rotation.x = -Math.PI / 2;
        outerRune.position.y = 0.30;
        state.roomBossMarkerMesh.add(outerRune);

        const innerRune = new THREE.Mesh(
          new THREE.RingGeometry(1.15, 1.42, 24),
          new THREE.MeshBasicMaterial({ color: 0xff5c4d, side: THREE.DoubleSide, transparent: true, opacity: 0.78, depthWrite: false })
        );
        innerRune.rotation.x = -Math.PI / 2;
        innerRune.position.y = 0.31;
        state.roomBossMarkerMesh.add(innerRune);

        const emblem = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.62, 0),
          makeMat(0xffd166, 0.18, 0.5, 0xff5400, 1.8)
        );
        emblem.position.y = 1.65;
        state.roomBossMarkerMesh.add(emblem);

        state.roomBossMarkerMesh.userData = { emblem, outerRune, innerRune };
        grupoEscenario.add(state.roomBossMarkerMesh);
      }

      // Fase 18A · Siluetas lejanas oscuras difuminadas en FogExp2 (se omiten en Moria por ser 100% subterránea)
      if (!isMoria) {
      const horizonSilMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(biomeAtmos.fog).multiplyScalar(0.65),
        roughness: 0.97,
        metalness: 0.02,
        flatShading: true
      });
      for (let i = 0; i < 36; i++) {
        const ang = (i / 36) * Math.PI * 2;
        const rx = Math.cos(ang) * (W3 * 0.62 + (i % 3) * 4.5);
        const rz = Math.sin(ang) * (H3 * 0.62 + ((i + 1) % 3) * 4.5);
        if (rz < -76 && Math.abs(rx) < 40) continue;
        const rad = 9.0 + (i % 4) * 2.2;
        const sy = 1.15 + (i % 3) * 0.35;
        const crag = addLowPolyIco(grupoEscenario, rad, rx, rad * sy * 0.36, rz, horizonSilMat, i * 17 + level.id, 1, 0.24, 1.35, sy, 1.15, true);
        crag.rotation.y = i * 0.73;
        crag.castShadow = false;
        crag.receiveShadow = false;
      }
      }

      const structures3D = [];
      for (const st of (room.platforms || []).concat(room.obstacles || [], room.crates || [])) {
        structures3D.push({
          x: to3DX(st.x + st.w / 2),
          z: to3DZ(st.y + st.h / 2),
          rx: (st.w * S) * 0.5 + 1.8,
          rz: (st.h * S) * 0.5 + 1.8
        });
      }
      const overlapsStructure3D = (wx, wz, extraPad = 0) => {
        if (Math.hypot(wx, wz - 58.5) < 5.2 + extraPad) return true;
        if (Math.hypot(wx, wz - 66.0) < 4.5 + extraPad) return true;
        if (Math.hypot(wx - 9.5, wz - 62.0) < 4.4 + extraPad) return true;
        if (Math.abs(wz - 32) < 4.5 + extraPad) return true;
        if (Math.abs(wz + 26) < 4.8 + extraPad) return true;
        if (wz < -27.5 && Math.hypot(wx, wz + 51.5) < 21.5 + extraPad) return true;
        for (const s of structures3D) {
          if (Math.abs(wx - s.x) < s.rx + extraPad && Math.abs(wz - s.z) < s.rz + extraPad) return true;
        }
        return false;
      };

      // =======================================================================
      // AMBIENTACIÓN MONUMENTAL EXCLUSIVA DE CADA UNO DE LOS 5 NIVELES
      // =======================================================================
      if (bioma === "moria") {
        // =====================================================================
        // FASE 22A · BORRÓN Y CUENTA NUEVA — MINAS DE MORIA (CRUZ SUBTERRÁNEA + GIRO)
        // 100% subterránea (bóvedas a y=18m y fondos cerrados, sin cielo exterior),
        // piedra tallada enana PBR con aplicarUVMundoCaja(m, 4.0) y suelos 100% planos:
        //   1) Vestíbulo de las Puertas de Durin (34m x 28m, y=0, Oeste mirando al Este)
        //   2) Gran Sala de Dwarrowdelf (46m x 44m, y=0, corazón monumental en cruz)
        //      - Ala Norte-Oeste: Cámara de Mazarbul (24m x 22m, y=0, Tumba de Balin + rayo cenital)
        //      - Ala Sur-Este: Forja Abandonada de Khazad (26m x 22m, y=0, Troll élite opcional)
        //   3) Descenso a las Profundidades (14m ancho, giro Norte, rampa maciza y=0->2.5 + hoguera)
        //   4) Puente de Khazad-dûm (11m x 34m, y=2.5, barandillas sólidas sobre abismo con lava)
        //   5) Abismo de la Llama de Udûn (44m x 44m, y=2.5, Arena del Balrog)
        // =====================================================================
        const moriaStoneMat = obtenerMaterialPiedraMoria(false);
        const moriaTrimMat = obtenerMaterialPiedraMoria(true);
        const mithrilRunesMat = new THREE.MeshStandardMaterial({
          color: 0x99d6ff, emissive: 0x4dabf7, emissiveIntensity: 1.65, roughness: 0.25, metalness: 0.4
        });
        const addDwarfStone = (w, h, d, x, y, z, mat = moriaStoneMat) => {
          const m = addBox(grupoEscenario, w, h, d, x, y, z, mat);
          if (mat === moriaStoneMat || mat === moriaTrimMat) aplicarUVMundoCaja(m, 4.0);
          else m.userData.skipPBR = true;
          m.castShadow = false;
          m.receiveShadow = true;
          m.frustumCulled = false;
          return m;
        };
        const buildDwarfPillar = (px, pz, baseY = 0, topY = 18.0) => {
          const h = Math.max(4.0, topY - baseY);
          crearMuroSolido(grupoEscenario, 2.4, h, 2.4, px, baseY + h * 0.5, pz, moriaTrimMat, { h3D: h + 2 });
          addDwarfStone(3.0, 0.9, 3.0, px, baseY + 0.45, pz, moriaStoneMat);
          addDwarfStone(3.0, 1.1, 3.0, px, topY - 0.55, pz, moriaStoneMat);
          addDwarfStone(2.6, 0.35, 2.6, px, baseY + h * 0.45, pz, darkIronMat);
        };

        // --- TECHO SUBTERRÁNEO ABOVEDADO A y = 18m + CIERRES PERIMETRALES (CERO CIELO EXTERIOR) ---
        const ceilMesh = addDwarfStone(165, 1.4, 175, -6, 18.7, -2, moriaStoneMat);
        ceilMesh.receiveShadow = false;
        // Arcos/vigas abovedadas monumentales a y = 16.5..18m (cámara jamás choca con ellas)
        for (let vz = -68; vz <= 64; vz += 12) {
          addDwarfStone(136, 1.6, 1.8, -6, 17.4, vz, moriaTrimMat);
        }
        // Cortinas de roca oscura rodeando el horizonte abisal de Moria (garantiza 0 cielo visible)
        addDwarfStone(170, 34, 2.0, -6, 4.0, -82, darkCliffMat);
        addDwarfStone(170, 34, 2.0, -6, 4.0, 76, darkCliffMat);
        addDwarfStone(2.0, 34, 166, -74, 4.0, -3, darkCliffMat);
        addDwarfStone(2.0, 34, 166, 62, 4.0, -3, darkCliffMat);

        // --- ZONA 1: VESTÍBULO DE LAS PUERTAS DE DURIN (34m x 28m: wx ∈ [-62, -28], wz ∈ [30, 58], y = 0) ---
        addDwarfStone(34.0, 0.40, 28.0, -45.0, -0.20, 44.0, moriaStoneMat);
        // Muro Oeste (espalda) con el Arco Monumental de las Puertas de Durin
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 29.6, -62.9, 9.0, 44.0, moriaStoneMat, { h3D: 18 });
        addDwarfStone(0.7, 9.5, 1.4, -61.8, 4.75, 39.2, moriaTrimMat);
        addDwarfStone(0.7, 9.5, 1.4, -61.8, 4.75, 48.8, moriaTrimMat);
        addDwarfStone(0.8, 1.6, 11.4, -61.8, 10.1, 44.0, moriaTrimMat);
        addDwarfStone(0.25, 7.6, 0.25, -61.5, 4.2, 40.3, mithrilRunesMat);
        addDwarfStone(0.25, 7.6, 0.25, -61.5, 4.2, 47.7, mithrilRunesMat);
        addDwarfStone(0.25, 0.28, 7.6, -61.5, 8.1, 44.0, mithrilRunesMat);
        // Muros Norte y Sur del Vestíbulo
        crearMuroSolido(grupoEscenario, 35.6, 18.0, 1.8, -45.0, 9.0, 29.1, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 35.6, 18.0, 1.8, -45.0, 9.0, 58.9, moriaStoneMat, { h3D: 18 });
        // Muro Este del Vestíbulo flanqueando el paso amplio de 14m (wz ∈ [37, 51] abierto hacia Dwarrowdelf)
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 7.6, -28.0, 9.0, 33.2, moriaTrimMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 7.6, -28.0, 9.0, 54.8, moriaTrimMat, { h3D: 18 });
        addDwarfStone(2.2, 4.5, 16.0, -28.0, 15.8, 44.0, moriaTrimMat); // Dintel monumental sobre el paso de 14m
        buildDwarfPillar(-42.0, 35.5, 0, 18.0);
        buildDwarfPillar(-42.0, 52.5, 0, 18.0);

        // --- ZONA 2: GRAN SALA DE DWARROWDELF (46m x 44m: wx ∈ [-28, 18], wz ∈ [22, 66], y = 0) ---
        addDwarfStone(46.0, 0.40, 44.0, -5.0, -0.20, 44.0, moriaStoneMat);
        // Dos hileras de pilares gigantes muy espaciados (>= 14m entre filas para combate libre)
        for (const px of [-16.0, 6.0]) {
          for (const pz of [34.0, 54.0]) buildDwarfPillar(px, pz, 0, 18.0);
        }
        // Muro Sur continuo de Dwarrowdelf
        crearMuroSolido(grupoEscenario, 48.0, 18.0, 1.8, -5.0, 9.0, 66.9, moriaStoneMat, { h3D: 18 });
        // Muro Oeste de Dwarrowdelf (cerrado entre Vestíbulo y esquinas Norte/Sur)
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 8.6, -28.9, 9.0, 62.6, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 8.6, -28.9, 9.0, 26.0, moriaStoneMat, { h3D: 18 });
        // Muro Este de Dwarrowdelf con abertura amplia de 14m (wz ∈ [42, 56]) hacia Forja Abandonada de Khazad
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 20.6, 18.9, 9.0, 31.7, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 11.4, 18.9, 9.0, 61.7, moriaStoneMat, { h3D: 18 });
        // Muro Norte de Dwarrowdelf dividido alrededor de:
        //   - Abertura Noroeste a Cámara de Mazarbul (wx ∈ [-28, -18])
        //   - Abertura Central al Descenso a las Profundidades (wx ∈ [-7, +7])
        crearMuroSolido(grupoEscenario, 11.2, 18.0, 1.8, -12.5, 9.0, 22.0, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 12.6, 18.0, 1.8, 13.3, 9.0, 22.0, moriaStoneMat, { h3D: 18 });

        // --- ALA LATERAL NORTE-OESTE: CÁMARA DE MAZARBUL (24m x 22m: wx ∈ [-42, -18], wz ∈ [2, 24], y = 0) ---
        addDwarfStone(24.0, 0.40, 22.0, -30.0, -0.20, 13.0, moriaTrimMat);
        crearMuroSolido(grupoEscenario, 25.6, 18.0, 1.8, -30.0, 9.0, 1.1, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 23.6, -42.9, 9.0, 13.0, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 22.6, -17.1, 9.0, 12.5, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 15.0, 18.0, 1.8, -35.5, 9.0, 24.9, moriaStoneMat, { h3D: 18 });
        // Tumba de Balin en el centro (-30, 13) + Rayo de luz vertical cenital desde el techo
        crearMuroSolido(grupoEscenario, 3.6, 1.15, 2.0, -30.0, 0.58, 13.0, moriaTrimMat, { h3D: 1.8 });
        addDwarfStone(3.2, 0.22, 1.6, -30.0, 1.24, 13.0, makeMat(0xadb5bd, 0.55, 0.1));
        const sunShaftMat = new THREE.MeshBasicMaterial({
          color: 0xcbe4ff, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
        });
        const sunShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.8, 17.5, 14, 1, true), sunShaftMat);
        sunShaft.position.set(-30.0, 9.2, 13.0);
        sunShaft.renderOrder = 4;
        grupoEscenario.add(sunShaft);

        // --- ALA LATERAL SUR-ESTE: FORJA ABANDONADA DE KHAZAD (26m x 22m: wx ∈ [18, 44], wz ∈ [38, 60], y = 0) ---
        addDwarfStone(26.0, 0.40, 22.0, 31.0, -0.20, 49.0, moriaTrimMat);
        crearMuroSolido(grupoEscenario, 27.6, 18.0, 1.8, 31.0, 9.0, 37.1, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 27.6, 18.0, 1.8, 31.0, 9.0, 60.9, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 24.6, 44.9, 9.0, 49.0, moriaStoneMat, { h3D: 18 });
        // Hornos apagados en el muro Este y yunques de hierro en la Forja
        for (const fz of [43.0, 55.0]) {
          crearMuroSolido(grupoEscenario, 2.6, 4.4, 3.8, 42.5, 2.2, fz, moriaTrimMat, { h3D: 5.5 });
          addDwarfStone(1.0, 1.6, 2.0, 41.0, 1.1, fz, obsidianMat);
        }
        for (const [ax, az] of [[24.0, 40.5], [35.0, 40.5], [24.0, 57.5]]) {
          crearMuroSolido(grupoEscenario, 1.4, 1.1, 0.9, ax, 0.55, az, darkIronMat, { h3D: 1.6 });
        }

        // --- ZONA 3: DESCENSO A LAS PROFUNDIDADES (14m ancho, giro Norte, subida maciza y = 0 -> 2.5 + rellano hoguera, ida y vuelta fluida) ---
        for (let i = 0; i < 10; i++) {
          const sy = 2.5 * (1 - (i + 1) / 10); // rasante exacta en el borde sur de cada peldaño (y=2.25..0.00) para subir y bajar sin trabas
          const hBlock = Math.max(0.5, sy + 0.55);
          const sz = 14.0 + (i + 0.5) * 0.8;
          addDwarfStone(14.0, hBlock, 0.86, 0.0, sy - hBlock * 0.5, sz, i % 2 === 0 ? moriaStoneMat : moriaTrimMat);
        }
        crearMuroSolido(grupoEscenario, 1.6, 18.0, 9.0, -7.8, 9.0, 18.0, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.6, 18.0, 9.0, 7.8, 9.0, 18.0, moriaStoneMat, { h3D: 18 });
        // Rellano amplio con la Hoguera Intermedia (18m x 6m: wx ∈ [-9, 9], wz ∈ [8, 14], y = 2.5)
        addDwarfStone(18.0, 3.0, 6.0, 0.0, 2.5 - 1.5, 11.0, moriaStoneMat);
        crearMuroSolido(grupoEscenario, 1.6, 18.0, 7.0, -9.8, 9.0, 11.0, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.6, 18.0, 7.0, 9.8, 9.0, 11.0, moriaStoneMat, { h3D: 18 });
        // Muros frontales del rellano enmarcando la entrada al Puente de Khazad-dûm (wx ∈ [-5.5, 5.5] abierto)
        crearMuroSolido(grupoEscenario, 4.0, 18.0, 1.6, -7.8, 9.0, 8.0, moriaTrimMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 4.0, 18.0, 1.6, 7.8, 9.0, 8.0, moriaTrimMat, { h3D: 18 });

        // --- ZONA 4: PUENTE DE KHAZAD-DÛM (11m ancho x 34m largo: wx ∈ [-5.5, 5.5], wz ∈ [-26, 8], y = 2.5) ---
        addDwarfStone(11.0, 1.4, 34.0, 0.0, 2.5 - 0.7, -9.0, moriaTrimMat);
        // Pilares monumentales bajando al abismo bajo el puente
        for (const pz of [2.0, -9.0, -20.0]) {
          addDwarfStone(10.0, 12.5, 2.6, 0.0, -4.5, pz, moriaStoneMat);
        }
        // Barandillas / parapetos sólidos a ambos lados del puente (imposible caer o cruzar al abismo, con vista al foso)
        crearMuroSolido(grupoEscenario, 1.1, 1.45, 34.6, -6.05, 2.5 + 0.72, -9.0, moriaTrimMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.1, 1.45, 34.6, 6.05, 2.5 + 0.72, -9.0, moriaTrimMat, { h3D: 16 });
        // Resplandor lejano de lava en el fondo del abismo (y = -9.0, muy por debajo del puente)
        const abyssLava = new THREE.Mesh(new THREE.PlaneGeometry(78, 36), lavaGlowMat);
        abyssLava.rotation.x = -Math.PI / 2;
        abyssLava.position.set(0, -9.0, -9.0);
        abyssLava.userData.skipPBR = true;
        grupoEscenario.add(abyssLava);

        // --- ZONA 5: ABISMO DE LA LLAMA DE UDÛN (44m x 44m: wx ∈ [-22, 22], wz ∈ [-70, -26], y = 2.5) ---
        addDwarfStone(44.0, 3.0, 44.0, 0.0, 2.5 - 1.5, -48.0, moriaStoneMat);
        // Muros perimetrales cerrados no saltables (Box3 acoplado)
        crearMuroSolido(grupoEscenario, 45.6, 18.0, 1.8, 0.0, 9.0, -70.9, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 45.6, -22.9, 9.0, -48.0, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 18.0, 45.6, 22.9, 9.0, -48.0, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 18.4, 18.0, 1.8, -13.6, 9.0, -26.0, moriaStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 18.4, 18.0, 1.8, 13.6, 9.0, -26.0, moriaStoneMat, { h3D: 18 });
        // Pilares enanos rotos perimetrales + fosos de brasas exteriores (fuera de los muros de colisión)
        for (const side of [-1, 1]) {
          for (const pz of [-34.0, -48.0, -62.0]) {
            addDwarfStone(2.0, 7.5 + (Math.abs(pz) % 3) * 1.4, 2.0, side * 20.6, 2.5 + 3.8, pz, moriaTrimMat);
          }
          const outerEmbers = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 42), lavaGlowMat);
          outerEmbers.rotation.x = -Math.PI / 2;
          outerEmbers.position.set(side * 27.5, -1.5, -48.0);
          outerEmbers.userData.skipPBR = true;
          grupoEscenario.add(outerEmbers);
        }
      } else if (bioma === "isengard") {
        // =====================================================================
        // FASE 22B · BORRÓN Y CUENTA NUEVA — ISENGARD (SEMICÍRCULO INDUSTRIAL EN L, 6 ZONAS)
        // Barro oscuro apisonado sin manchas ovaladas, piedra volcánica + hierro forjado PBR (UV 4m),
        // tablones de madera carbonizada en toda rampa/pasarela y bloques macizos bajo cada desnivel:
        //   1) Brecha de la Muralla Anular (38m x 30m, y=0, Sur-Oeste avanzando al Este)
        //   2) Explanada de las Forjas de Guerra (48m x 36m, y=0, gran curva industrial)
        //   3) Fosas de Fundición (Ala Sur-Este opcional, 26m x 26m, y=-2.2, rampa maciza 12m)
        //   4) Dique de la Presa (Ruta elevada Norte, 14m x 40m, y=+2.4, sobre agua represada)
        //   5) Calzada de los Barracones y Maquinaria (38m x 36m + corredor 22m, y=0, encara Orthanc)
        //   6) Anillo de Orthanc (46m x 46m, y=0, arena de obsidiana + Torre de Orthanc al fondo)
        // =====================================================================
        const iseStoneMat = obtenerMaterialPiedraIsengard(false);
        const iseTrimMat = obtenerMaterialPiedraIsengard(true);
        const iseWoodMat = obtenerMaterialMaderaIsengard();
        const iseMudMat = obtenerMaterialBarroIsengard();
        const whiteHandBannerMat = makeMat(0x1b1c20, 0.78, 0.08);
        const whiteHandMarkMat = makeMat(0xe8e6e0, 0.65, 0.05);
        const damWaterMat = new THREE.MeshStandardMaterial({
          color: 0x16242b, roughness: 0.18, metalness: 0.22, envMapIntensity: 1.2
        });
        const addIse = (w, h, d, x, y, z, mat = iseStoneMat, tile = 4.0) => {
          const m = addBox(grupoEscenario, w, h, d, x, y, z, mat);
          if (mat === iseStoneMat || mat === iseTrimMat || mat === iseWoodMat || mat === iseMudMat) {
            aplicarUVMundoCaja(m, tile);
          } else {
            m.userData.skipPBR = true;
          }
          m.castShadow = false;
          m.receiveShadow = true;
          m.frustumCulled = false;
          return m;
        };
        const addWhiteHandBanner = (x, y, z, rotY = 0) => {
          const grp = new THREE.Group();
          grp.position.set(x, y, z);
          grp.rotation.y = rotY;
          addBox(grp, 1.3, 3.0, 0.08, 0, 0, 0, whiteHandBannerMat).userData.skipPBR = true;
          addBox(grp, 0.55, 0.9, 0.10, 0, 0.15, 0.01, whiteHandMarkMat).userData.skipPBR = true;
          addBox(grp, 1.5, 0.14, 0.14, 0, 1.55, 0, darkIronMat).userData.skipPBR = true;
          grupoEscenario.add(grp);
        };

        // --- TORRE NEGRA DE ORTHANC (colosal tras el perímetro Norte, decorado lejano sin estorbar la cámara) ---
        const orthanc = new THREE.Group();
        orthanc.position.set(0, 0, -108);
        addCyl(orthanc, 7.6, 11.8, 36, 0, 18, 0, obsidianMat, 8).userData.skipPBR = true;
        addCyl(orthanc, 5.4, 7.8, 34, 0, 52, 0, obsidianMat, 8).userData.skipPBR = true;
        addCyl(orthanc, 4.4, 5.5, 22, 0, 79, 0, obsidianMat, 8).userData.skipPBR = true;
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + Math.PI / 4;
          const fx = Math.cos(ang), fz = Math.sin(ang);
          const fin = addBox(orthanc, 1.5, 84, 5.8, fx * 5.8, 42, fz * 5.8, obsidianMat);
          fin.userData.skipPBR = true;
          fin.rotation.y = -ang + Math.PI / 2;
          const spire = addCyl(orthanc, 0.08, 1.45, 16, fx * 3.6, 97, fz * 3.6, obsidianMat, 4);
          spire.userData.skipPBR = true;
          spire.rotation.y = -ang;
        }
        addBox(orthanc, 1.6, 4.8, 1.6, 0, 48, 6.2, lavaGlowMat).userData.skipPBR = true;
        grupoEscenario.add(orthanc);

        // --- ZONA 1: BRECHA DE LA MURALLA ANULAR (38m x 30m: wx ∈ [-46, -8], wz ∈ [52, 82], y = 0) ---
        addIse(38.0, 0.40, 30.0, -27.0, -0.20, 67.0, iseMudMat, 6.0);
        crearMuroSolido(grupoEscenario, 40.0, 4.2, 1.8, -27.0, 2.1, 82.9, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 31.6, -46.9, 2.4, 67.0, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 40.0, 4.6, 1.8, -27.0, 2.3, 51.1, iseStoneMat, { h3D: 16 });
        // Muro Este parcial dejando paso abierto de 18m (wz ∈ [54, 72]) hacia Explanada de las Forjas
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 10.6, -8.0, 2.4, 77.3, iseTrimMat, { h3D: 16 });
        addWhiteHandBanner(-14.0, 3.0, 52.1, 0);
        addWhiteHandBanner(-36.0, 3.0, 52.1, 0);
        // Troncos talados alrededor del patio de entrada
        const stumpMat = makeMat(0x2c2017, 0.94, 0.04);
        for (const [sx, sz] of [[-41, 74], [-40, 60], [-16, 77], [-14, 57]]) {
          addCyl(grupoEscenario, 0.48, 0.68, 1.05, sx, 0.52, sz, stumpMat, 7).userData.skipPBR = true;
        }

        // --- ZONA 2: EXPLANADA DE LAS FORJAS DE GUERRA (48m x 36m: wx ∈ [-8, 40], wz ∈ [36, 72], y = 0) ---
        addIse(48.0, 0.40, 36.0, 16.0, -0.20, 54.0, iseMudMat, 6.0);
        crearMuroSolido(grupoEscenario, 50.0, 4.6, 1.8, 16.0, 2.3, 72.9, iseStoneMat, { h3D: 16 });
        // Muro Este dividido alrededor de la rampa a Fosas de Fundición (wz ∈ [48, 60] abierto)
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 12.6, 40.9, 2.4, 41.7, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 12.6, 40.9, 2.4, 66.3, iseStoneMat, { h3D: 16 });
        // Muro Norte dividido alrededor del paso bajo a Calzada (wx ∈ [-8, 14] abierto) y rampa al Dique (wx ∈ [22, 36] abierto)
        crearMuroSolido(grupoEscenario, 8.4, 5.2, 1.8, 18.0, 2.6, 36.0, iseTrimMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 5.4, 5.2, 1.8, 38.7, 2.6, 36.0, iseTrimMat, { h3D: 16 });
        // Pilares de hierro sólidos en el borde Sur de la Explanada (Box3 acoplado, sin pasarela fantasma atravesable)
        for (const [px, pz] of [[0.0, 70.5], [16.0, 70.5], [32.0, 70.5]]) {
          crearMuroSolido(grupoEscenario, 1.4, 7.5, 1.4, px, 3.75, pz, darkIronMat, { h3D: 8.0 });
          addWhiteHandBanner(px, 4.5, pz - 0.8, Math.PI);
        }

        // --- ZONA 3: FOSAS DE FUNDICIÓN (Ala Sur-Este opcional: rampa 12m wx 40->48, fosa 26m x 26m wx 48..74, wz 40..66, y = -2.2) ---
        for (let i = 0; i < 10; i++) {
          const t = (i + 0.5) / 10;
          const sy = -2.2 * t; // y=0 en x=40 -> y=-2.2 en x=48
          const hBlock = Math.max(0.5, sy + 4.2);
          const sx = 40.0 + (i + 0.5) * 0.8;
          addIse(0.88, hBlock, 12.0, sx, sy - hBlock * 0.5, 54.0, iseWoodMat, 3.0);
        }
        crearMuroSolido(grupoEscenario, 9.0, 5.8, 1.4, 44.0, 0.6, 47.3, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 9.0, 5.8, 1.4, 44.0, 0.6, 60.7, iseStoneMat, { h3D: 16 });
        // Suelo macizo de las Fosas de Fundición (y = -2.2) + parapetos perimetrales no saltables
        addIse(26.0, 2.0, 26.0, 61.0, -2.2 - 1.0, 53.0, iseMudMat, 5.0);
        crearMuroSolido(grupoEscenario, 27.6, 3.4, 1.6, 61.0, -2.2 + 1.7, 39.2, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 27.6, 3.4, 1.6, 61.0, -2.2 + 1.7, 66.8, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 3.4, 28.4, 74.8, -2.2 + 1.7, 53.0, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 3.4, 8.6, 47.2, -2.2 + 1.7, 43.5, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 3.4, 8.6, 47.2, -2.2 + 1.7, 62.5, iseStoneMat, { h3D: 16 });
        // Fosos de escoria incandescente exteriores (tras los parapetos intransitables)
        for (const [lx, lz, lw, ld] of [[61.0, 35.0, 28.0, 5.5], [61.0, 71.0, 28.0, 5.5], [78.5, 53.0, 5.5, 30.0]]) {
          const slag = new THREE.Mesh(new THREE.PlaneGeometry(lw, ld), lavaGlowMat);
          slag.rotation.x = -Math.PI / 2;
          slag.position.set(lx, -3.4, lz);
          slag.userData.skipPBR = true;
          grupoEscenario.add(slag);
        }

        // --- ZONA 4: DIQUE DE LA PRESA (Ruta elevada Norte: rampa Sur wz 36->28, dique 14m x 40m wz -12..28, rampa Oeste wx 22->14, y = +2.4) ---
        for (let i = 0; i < 10; i++) {
          const t = (i + 0.5) / 10;
          const sy = 2.4 * (1 - t); // y=2.4 en z=28 -> y=0 en z=36
          const hBlock = Math.max(0.5, sy + 0.5);
          const sz = 28.0 + (i + 0.5) * 0.8;
          addIse(14.0, hBlock, 0.88, 29.0, sy - hBlock * 0.5, sz, iseWoodMat, 3.0);
        }
        crearMuroSolido(grupoEscenario, 1.5, 5.2, 8.8, 21.25, 2.2, 32.0, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 5.2, 8.8, 36.75, 2.2, 32.0, iseStoneMat, { h3D: 16 });
        // Base maciza + cubierta de madera oscura del Dique de la Presa (14m x 40m, y = +2.4)
        addIse(14.0, 2.8, 40.0, 29.0, 2.4 - 1.4, 8.0, iseStoneMat, 4.0);
        addIse(13.8, 0.22, 39.8, 29.0, 2.4 - 0.11, 8.0, iseWoodMat, 3.0);
        // Parapetos del Dique (lado Este continuo frente al agua represada; lado Oeste abierto en wz ∈ [-8, 4] para rampa de bajada)
        crearMuroSolido(grupoEscenario, 1.5, 2.8, 41.2, 36.75, 2.4 + 1.4, 8.0, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 15.6, 2.8, 1.5, 29.0, 2.4 + 1.4, -12.75, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 2.8, 24.4, 21.25, 2.4 + 1.4, 16.2, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 2.8, 4.6, 21.25, 2.4 + 1.4, -10.3, iseStoneMat, { h3D: 16 });
        // Rampa maciza Oeste de bajada del Dique hacia Calzada (wx 14->22, wz -8..4, y=0 en x=14 -> y=2.4 en x=22)
        for (let i = 0; i < 10; i++) {
          const t = (i + 0.5) / 10;
          const sy = 2.4 * t;
          const hBlock = Math.max(0.5, sy + 0.5);
          const sx = 14.0 + (i + 0.5) * 0.8;
          addIse(0.88, hBlock, 12.0, sx, sy - hBlock * 0.5, -2.0, iseWoodMat, 3.0);
        }
        crearMuroSolido(grupoEscenario, 8.8, 5.2, 1.5, 18.0, 2.2, -8.75, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 8.8, 5.2, 1.5, 18.0, 2.2, 4.75, iseStoneMat, { h3D: 16 });
        // Agua oscura represada al exterior Este del Dique (decorado atmosférico)
        const damLake = new THREE.Mesh(new THREE.PlaneGeometry(36, 56), damWaterMat);
        damLake.rotation.x = -Math.PI / 2;
        damLake.position.set(56.0, -1.4, 8.0);
        damLake.userData.skipPBR = true;
        grupoEscenario.add(damLake);

        // --- ZONA 5: CALZADA DE LOS BARRACONES Y MAQUINARIA (corredor 22m + plaza 38m x 36m: wx ∈ [-24, 14], wz ∈ [-26, 10], y = 0) ---
        addIse(22.0, 0.40, 26.0, 3.0, -0.20, 23.0, iseMudMat, 6.0);
        addIse(38.0, 0.40, 36.0, -5.0, -0.20, -8.0, iseMudMat, 6.0);
        // Cierres laterales de la Calzada y conector Sur
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 26.8, -8.9, 2.4, 23.0, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 26.8, 14.9, 2.4, 23.0, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 16.4, 4.8, 1.8, -16.8, 2.4, 10.9, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 37.6, -24.9, 2.4, -8.0, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 18.4, 14.9, 2.4, -17.2, iseStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 6.4, 14.9, 2.4, 7.6, iseStoneMat, { h3D: 16 });
        // Fase 25A · Eliminado muro duplicado en wz=-26.0 (el perímetro de Zona 6 Anillo de Orthanc ya cierra ambos lados de la Puerta de Niebla)
        // Carros de asedio y herrería en los flancos de la Calzada
        for (const [cx, cz] of [[-17.5, -4.0], [-17.5, -18.0]]) {
          crearMuroSolido(grupoEscenario, 3.6, 1.5, 1.8, cx, 0.75, cz, woodPlankMat, { h3D: 2.0 });
        }

        // --- ZONA 6: ANILLO DE ORTHANC (46m x 46m: wx ∈ [-23, 23], wz ∈ [-72, -26], y = 0, Arena del Espectro de Orthanc) ---
        addIse(46.0, 0.40, 46.0, 0.0, -0.20, -49.0, iseStoneMat, 4.0);
        // Anillo central de obsidiana pulida
        const orthancRing = new THREE.Mesh(new THREE.RingGeometry(9.5, 14.5, 36), obsidianMat);
        orthancRing.rotation.x = -Math.PI / 2;
        orthancRing.position.set(0, 0.04, -49.0);
        orthancRing.userData.skipPBR = true;
        grupoEscenario.add(orthancRing);
        // Muros y columnas perimetrales cerradas no saltables
        crearMuroSolido(grupoEscenario, 47.6, 4.8, 1.8, 0.0, 2.4, -72.9, iseStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 47.6, -23.9, 2.4, -49.0, iseStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 47.6, 23.9, 2.4, -49.0, iseStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 19.0, 4.8, 1.8, -14.5, 2.4, -26.0, iseStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 19.0, 4.8, 1.8, 14.5, 2.4, -26.0, iseStoneMat, { h3D: 18 });
        for (const side of [-1, 1]) {
          for (let cz = -68; cz <= -32; cz += 9.0) {
            addIse(1.8, 8.2, 1.8, side * 21.8, 4.1, cz, obsidianMat);
          }
        }
      } else if (bioma === "minas_tirith") {
        // Fase 21 · Eliminada la carga del modelo externo modelos/Minas_Tirith.glb; se conserva únicamente el cielo/horizonte y la arquitectura propia del nivel (incluida la Torre Blanca procedural).

        // =====================================================================
        // FASE 18B · GRAN DISTRITO ABIERTO DE MINAS TIRITH (7 ZONAS INTERCONECTADAS)
        // Ciudad explorable estilo "El Retorno del Rey" con Box3 automático en todo muro/fachada
        // y bases macizas bajo toda rampa/escalinata (0 huecos, 0 z-fighting):
        //   1) Puerta del Primer Círculo (46m x 24m, y=0) -> bifurca en Ruta Oeste y Ruta Este
        //   2) Callejuela de los Artesanos (Ruta Oeste, 14m x 30m + Plazoleta lateral con Cofre, y=0)
        //   3) Adarve de la Muralla Exterior (Ruta Este panorámica, 15m x 30m, y=0)
        //   4) Plaza de la Fuente y los Cuarteles (45m x 26m, y=0) con Fuente central y Hoguera Principal
        //   5) Atalaya del Baluarte (Mirador opcional Oeste, 24m x 22m, y=2.6) con rampa sólida
        //   6) Gran Avenida Escalonada (16m ancho, subida maciza y=0->4.5 con descansillo 22m x 10m)
        //   7) Plaza de la Ciudadela y el Árbol Blanco (48m x 48m, y=4.5) + Torre Blanca de Ecthelion
        // =====================================================================
        const mtMarbleMat = obtenerMaterialSilleriaGondor(false);
        const mtTrimMat = obtenerMaterialSilleriaGondor(true);
        const gondorBlueMat = makeMat(0x1f3a5c, 0.72, 0.08);
        const gondorBannerMat = makeMat(0xeef2f7, 0.65, 0.05);
        const fountainWaterMat = crearMaterialAguaFuente();
        const addStone = (w, h, d, x, y, z, mat = mtMarbleMat) => {
          const esPiedraMT = mat === mtMarbleMat || mat === mtTrimMat || mat === wallMat || mat === trimMat;
          const useMat = esPiedraMT ? (mat === mtTrimMat || mat === trimMat ? mtTrimMat : mtMarbleMat) : mat;
          const m = addBox(grupoEscenario, w, h, d, x, y, z, useMat);
          if (esPiedraMT) aplicarUVMundoCaja(m, 4.0);
          else m.userData.skipPBR = true;
          m.castShadow = false;
          m.receiveShadow = true;
          m.frustumCulled = false;
          return m;
        };
        const addGondorBannerWall = (x, y, z, rotY = 0) => {
          const bGrp = new THREE.Group();
          bGrp.position.set(x, y, z);
          bGrp.rotation.y = rotY;
          addBox(bGrp, 1.35, 3.2, 0.08, 0, 0, 0, gondorBlueMat).userData.skipPBR = true;
          addBox(bGrp, 0.85, 2.2, 0.10, 0, 0.1, 0.01, gondorBannerMat).userData.skipPBR = true;
          addBox(bGrp, 1.55, 0.16, 0.16, 0, 1.65, 0, mtTrimMat);
          grupoEscenario.add(bGrp);
        };
        const buildSolidRampZ = (w, zMin, zMax, yStart, yEnd, steps = 12) => {
          const stepD = (zMax - zMin) / steps;
          for (let i = 0; i < steps; i++) {
            const t = (i + 0.5) / steps;
            const sy = yStart + (yEnd - yStart) * t;
            const hBlock = Math.max(0.45, sy + 0.45);
            const sz = zMin + (i + 0.5) * stepD;
            addStone(w, hBlock, stepD + 0.08, 0.0, sy - hBlock * 0.5, sz, i % 2 === 0 ? mtMarbleMat : mtTrimMat);
          }
        };
        const buildSolidRampX = (d, xMin, xMax, zCenter, yStart, yEnd, steps = 10) => {
          const stepW = (xMax - xMin) / steps;
          for (let i = 0; i < steps; i++) {
            const t = (i + 0.5) / steps;
            const sy = yStart + (yEnd - yStart) * t;
            const hBlock = Math.max(0.45, sy + 0.45);
            const sx = xMin + (i + 0.5) * stepW;
            addStone(stepW + 0.08, hBlock, d, sx, sy - hBlock * 0.5, zCenter, i % 2 === 0 ? mtMarbleMat : mtTrimMat);
          }
        };

        // --- ZONA 1: PUERTA DEL PRIMER CÍRCULO (Plaza Baja: wx ∈ [-23, 23], wz ∈ [58, 82], y = 0) ---
        addStone(46.0, 0.30, 24.0, 0.0, -0.14, 70.0, mtMarbleMat);
        crearMuroSolido(grupoEscenario, 48.0, 3.0, 1.4, 0.0, 1.5, 82.7, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.4, 3.0, 25.4, -23.7, 1.5, 70.0, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.4, 3.0, 25.4, 23.7, 1.5, 70.0, mtMarbleMat, { h3D: 16 });
        for (let mx = -21; mx <= 21; mx += 4.2) {
          addStone(1.8, 1.0, 1.5, mx, 3.5, 82.7, mtTrimMat);
        }
        // Carros volcados, barricadas espaciadas y catapulta de Gondor en Plaza Baja (visual + colisión)
        for (const [wx, wz] of [[-12.5, 67.0], [12.5, 67.0]]) {
          crearMuroSolido(grupoEscenario, 3.6, 1.35, 1.4, wx, 0.68, wz, woodPlankMat, { h3D: 1.8 });
        }
        // Catapulta defensiva de Gondor en el flanco Este de la Plaza Baja
        {
          const cat = new THREE.Group();
          cat.position.set(16.5, 0, 74.5);
          cat.rotation.y = -0.35;
          addBox(cat, 3.4, 0.55, 4.4, 0, 0.55, 0, woodPlankMat);
          addBox(cat, 0.45, 2.8, 0.45, -1.3, 1.8, 0.4, woodPlankMat);
          addBox(cat, 0.45, 2.8, 0.45, 1.3, 1.8, 0.4, woodPlankMat);
          const arm = addBox(cat, 0.35, 0.35, 5.2, 0, 2.4, -0.4, woodPlankMat);
          arm.rotation.x = 0.48;
          addBox(cat, 3.2, 0.35, 0.4, 0, 3.1, 0.4, darkIronMat);
          grupoEscenario.add(cat);
          pushCollider3D(14.3, 72.0, 18.8, 77.0, 3.8);
        }
        // Humo de batalla y torres de asedio de Mordor en el horizonte exterior del Pelennor
        const smokeMat = new THREE.MeshBasicMaterial({ color: 0x26242a, transparent: true, opacity: 0.36, depthWrite: false });
        for (const [tx, tz] of [[-40, 72], [40, 66], [38, 42], [39, 18]]) {
          addStone(5.4, 19.0, 5.4, tx, 9.5, tz, obsidianMat);
          addStone(6.2, 1.2, 6.2, tx, 19.4, tz, darkIronMat);
          const plume = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 1.3, 28, 8, 1, true), smokeMat);
          plume.position.set(tx + 2.4, 24, tz - 2.0);
          grupoEscenario.add(plume);
        }

        // --- BLOQUE URBANO CENTRAL DE GONDOR (wx ∈ [-8, 8], wz ∈ [28, 58]) que bifurca Ruta Oeste y Ruta Este ---
        crearMuroSolido(grupoEscenario, 16.0, 10.5, 30.0, 0.0, 5.25, 43.0, mtMarbleMat, { h3D: 16 });
        addStone(16.6, 0.75, 30.6, 0.0, 10.6, 43.0, mtTrimMat); // Cornisa superior
        addGondorBannerWall(0.0, 5.6, 58.15, 0);
        addGondorBannerWall(0.0, 5.6, 27.85, Math.PI);
        // Puertas de madera, contrafuertes y estandartes en ambos flancos del bloque central
        for (let cz = 32; cz <= 54; cz += 7.2) {
          addStone(0.8, 10.2, 1.4, -8.3, 5.1, cz, mtTrimMat);
          addStone(0.8, 10.2, 1.4, 8.3, 5.1, cz, mtTrimMat);
          addStone(0.28, 2.8, 1.9, -8.1, 1.4, cz + 3.4, woodPlankMat);
          addGondorBannerWall(-8.2, 6.0, cz + 3.4, -Math.PI / 2);
          addGondorBannerWall(8.2, 6.0, cz + 3.4, Math.PI / 2);
        }

        // --- ZONA 2: CALLEJUELA DE LOS ARTESANOS (Ruta Oeste: wx ∈ [-22, -8], wz ∈ [28, 58], y = 0) + Plazoleta lateral ---
        addStone(14.0, 0.30, 30.0, -15.0, -0.14, 43.0, mtTrimMat);
        // Plazoleta lateral Oeste escondida (wx ∈ [-34, -22], wz ∈ [38, 48], y = 0) con Cofre de Gondor
        addStone(12.0, 0.30, 10.0, -28.0, -0.14, 43.0, mtMarbleMat);
        // Fachadas urbanas Oeste flanqueando la entrada a la plazoleta
        crearMuroSolido(grupoEscenario, 1.8, 9.2, 10.4, -22.9, 4.6, 53.0, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 9.2, 10.4, -22.9, 4.6, 33.0, mtMarbleMat, { h3D: 16 });
        // Cierre perimetral sólido de la Plazoleta lateral Oeste (sin toldos bajos que tapen la cámara)
        crearMuroSolido(grupoEscenario, 12.6, 8.5, 1.4, -28.5, 4.25, 48.7, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 12.6, 8.5, 1.4, -28.5, 4.25, 37.3, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.4, 8.5, 12.4, -34.7, 4.25, 43.0, mtMarbleMat, { h3D: 16 });

        // --- ZONA 3: ADARVE DE LA MURALLA EXTERIOR (Ruta Este panorámica: wx ∈ [8, 23], wz ∈ [28, 58], y = 0) ---
        addStone(15.0, 0.30, 30.0, 15.5, -0.14, 43.0, mtTrimMat);
        // Muralla exterior almenada a la derecha (no saltable, abierta al cielo del Pelennor)
        crearMuroSolido(grupoEscenario, 1.4, 2.7, 30.6, 23.7, 1.35, 43.0, mtMarbleMat, { h3D: 16 });
        for (let cz = 30; cz <= 56; cz += 4.0) {
          addStone(1.5, 1.2, 1.8, 23.7, 3.2, cz, mtTrimMat);
        }
        // Trebuchet decorativo de Gondor sobre el Adarve Exterior
        {
          const treb = new THREE.Group();
          treb.position.set(19.8, 0, 44.0);
          addBox(treb, 2.8, 0.5, 4.0, 0, 0.35, 0, woodPlankMat);
          addBox(treb, 0.4, 4.2, 0.4, -1.0, 2.2, 0, woodPlankMat);
          addBox(treb, 0.4, 4.2, 0.4, 1.0, 2.2, 0, woodPlankMat);
          const beam = addBox(treb, 0.32, 0.32, 5.8, 0, 3.8, 0, woodPlankMat);
          beam.rotation.x = -0.35;
          grupoEscenario.add(treb);
          pushCollider3D(18.0, 41.8, 21.6, 46.2, 4.5);
        }

        // --- ZONA 4: PLAZA DE LA FUENTE Y LOS CUARTELES (Nudo central: wx ∈ [-22, 23], wz ∈ [2, 28], y = 0) ---
        addStone(45.0, 0.30, 26.0, 0.5, -0.14, 15.0, mtMarbleMat);
        // Muro Este continuo
        crearMuroSolido(grupoEscenario, 1.4, 3.0, 26.8, 23.7, 1.5, 15.0, mtMarbleMat, { h3D: 16 });
        for (let cz = 4; cz <= 26; cz += 4.2) addStone(1.5, 1.1, 1.8, 23.7, 3.4, cz, mtTrimMat);
        // Muro Oeste dividido alrededor de la rampa a la Atalaya del Baluarte (wz ∈ [11, 19] abierto)
        crearMuroSolido(grupoEscenario, 1.6, 4.2, 9.4, -22.8, 2.1, 23.3, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 4.2, 9.4, -22.8, 2.1, 6.7, mtMarbleMat, { h3D: 16 });
        // Muro Norte flanqueando la Gran Avenida Escalonada (wx ∈ [-8, 8] abierto)
        crearMuroSolido(grupoEscenario, 15.2, 4.5, 1.6, -15.4, 2.25, 2.0, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 16.2, 4.5, 1.6, 15.9, 2.25, 2.0, mtMarbleMat, { h3D: 16 });
        // Fuente central de piedra blanca de Gondor en (0, 18, y = 0)
        {
          const fGrp = new THREE.Group();
          fGrp.position.set(0.0, 0.0, 18.0);
          addCyl(fGrp, 4.2, 4.5, 0.85, 0, 0.42, 0, mtMarbleMat, 12);
          addCyl(fGrp, 3.6, 3.6, 0.14, 0, 0.78, 0, fountainWaterMat, 12).userData.skipPBR = true;
          addCyl(fGrp, 0.75, 1.15, 2.4, 0, 1.5, 0, mtTrimMat, 10);
          addCyl(fGrp, 1.85, 0.7, 0.45, 0, 2.6, 0, mtMarbleMat, 10);
          addCyl(fGrp, 0.35, 0.55, 1.3, 0, 3.3, 0, mtTrimMat, 8);
          grupoEscenario.add(fGrp);
          pushCollider3D(-4.3, 13.7, 4.3, 22.3, 4.2);
        }

        // --- ZONA 5: ATALAYA DEL BALUARTE (Mirador elevado opcional Oeste: rampa wx ∈ [-31, -22], terraza wx ∈ [-55, -31], wz ∈ [4, 26], y = 2.6) ---
        buildSolidRampX(8.0, -31.0, -22.0, 15.0, 2.6, 0.0, 10);
        // Fase 19 · Parapetos laterales cerrados a ras de la rampa de la Atalaya (desde y=-0.4 hasta y=5.8) para impedir colarse por los bordes
        crearMuroSolido(grupoEscenario, 10.4, 6.2, 1.4, -26.5, 2.7, 10.4, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 10.4, 6.2, 1.4, -26.5, 2.7, 19.6, mtMarbleMat, { h3D: 16 });
        // Base maciza de la Atalaya (y = -0.2 .. 2.6) para impedir meterse debajo
        addStone(24.0, 2.8, 22.0, -43.0, 2.6 - 1.42, 15.0, mtMarbleMat);
        addStone(24.4, 0.22, 22.4, -43.0, 2.6 - 0.11, 15.0, mtTrimMat);
        // Parapetos perimetrales almenados no saltables de la Atalaya
        crearMuroSolido(grupoEscenario, 25.6, 2.8, 1.4, -43.0, 2.6 + 1.4, 3.3, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 25.6, 2.8, 1.4, -43.0, 2.6 + 1.4, 26.7, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.4, 2.8, 24.4, -55.7, 2.6 + 1.4, 15.0, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.4, 2.8, 7.6, -30.3, 2.6 + 1.4, 7.2, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.4, 2.8, 7.6, -30.3, 2.6 + 1.4, 22.8, mtMarbleMat, { h3D: 16 });
        for (let az = 6; az <= 24; az += 4.5) addStone(1.5, 1.0, 1.6, -55.7, 2.6 + 3.2, az, mtTrimMat);

        // --- ZONA 6: GRAN AVENIDA ESCALONADA (16m ancho, subida maciza continua y = 0 -> 4.5 con descansillo 22m x 10m) ---
        buildSolidRampZ(16.0, -8.0, 2.0, 2.2, 0.0, 12);
        // Fase 19 · Parapetos a ras en ambos costados de la Gran Avenida Escalonada (0 huecos laterales)
        crearMuroSolido(grupoEscenario, 1.5, 6.2, 11.2, -8.55, 2.7, -3.0, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 6.2, 11.2, 8.55, 2.7, -3.0, mtMarbleMat, { h3D: 16 });
        // Descansillo central amplio de combate (22m x 10m: wx ∈ [-11, 11], wz ∈ [-18, -8], y = 2.2)
        addStone(22.0, 2.4, 10.0, 0.0, 2.2 - 1.22, -13.0, mtMarbleMat);
        addStone(22.4, 0.22, 10.4, 0.0, 2.2 - 0.11, -13.0, mtTrimMat);
        crearMuroSolido(grupoEscenario, 1.4, 3.0, 10.8, -11.7, 2.2 + 1.5, -13.0, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.4, 3.0, 10.8, 11.7, 2.2 + 1.5, -13.0, mtMarbleMat, { h3D: 16 });
        for (const side of [-1, 1]) {
          crearMuroSolido(grupoEscenario, 3.6, 3.0, 1.2, side * 9.8, 2.2 + 1.5, -8.0, mtTrimMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 3.6, 3.0, 1.2, side * 9.8, 2.2 + 1.5, -18.0, mtTrimMat, { h3D: 16 });
          // Columnas monumentales flanqueando la Avenida
          addStone(1.5, 6.2, 1.5, side * 9.6, 2.2 + 3.1, -13.0, mtTrimMat);
        }
        // Tramo superior macizo (16m ancho: wx ∈ [-8, 8], wz ∈ [-26, -18], y = 2.2 -> 4.5)
        buildSolidRampZ(16.0, -26.0, -18.0, 4.5, 2.2, 10);
        crearMuroSolido(grupoEscenario, 1.5, 7.8, 9.2, -8.55, 3.7, -22.0, mtMarbleMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 7.8, 9.2, 8.55, 3.7, -22.0, mtMarbleMat, { h3D: 16 });

        // --- ZONA 7: PLAZA DE LA CIUDADELA Y EL ÁRBOL BLANCO (48m x 48m: wx ∈ [-24, 24], wz ∈ [-74, -26], y = 4.5) ---
        addStone(48.0, 4.7, 48.0, 0.0, 4.5 - 2.38, -50.04, mtMarbleMat);
        addStone(48.4, 0.24, 48.4, 0.0, 4.5 - 0.12, -50.04, mtTrimMat);
        // Columnata perimetral cerrada no saltable (Box3 acoplado en los 4 lados)
        crearMuroSolido(grupoEscenario, 49.6, 3.4, 1.6, 0.0, 4.5 + 1.7, -74.6, mtMarbleMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.6, 3.4, 49.6, -24.6, 4.5 + 1.7, -50.0, mtMarbleMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.6, 3.4, 49.6, 24.6, 4.5 + 1.7, -50.0, mtMarbleMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 19.6, 3.8, 1.6, -15.2, 4.5 + 1.9, -26.0, mtMarbleMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 19.6, 3.8, 1.6, 15.2, 4.5 + 1.9, -26.0, mtMarbleMat, { h3D: 18 });
        for (const side of [-1, 1]) {
          for (let cz = -70; cz <= -32; cz += 9.0) {
            addStone(1.5, 6.6, 1.5, side * 22.6, 4.5 + 3.3, cz, mtTrimMat);
          }
        }

        // Anillo central de losas en la Plaza de la Ciudadela (0, -50, y = 4.5)
        const ringOuter = new THREE.Mesh(new THREE.RingGeometry(9.0, 14.2, 36), mtTrimMat);
        ringOuter.rotation.x = -Math.PI / 2;
        ringOuter.position.set(0.0, 4.54, -50.0);
        ringOuter.receiveShadow = true;
        ringOuter.castShadow = false;
        grupoEscenario.add(ringOuter);

        // Árbol Blanco de Gondor al fondo Norte de la Plaza de la Ciudadela (0, 4.5, -68.0)
        const treeGrp = new THREE.Group();
        treeGrp.position.set(0.0, 4.5, -68.0);
        const treeMat = makeMat(0xedf2fa, 0.35, 0.1, 0xd8e6ff, 0.42);
        addCyl(treeGrp, 2.8, 3.1, 0.45, 0, 0.22, 0, mtTrimMat, 14);
        addCyl(treeGrp, 0.42, 0.68, 4.2, 0, 2.3, 0, treeMat, 8).userData.skipPBR = true;
        for (let b = 0; b < 6; b++) {
          const ang = (b / 6) * Math.PI * 2;
          const br = addCyl(treeGrp, 0.10, 0.26, 3.4, Math.cos(ang) * 1.1, 4.6, Math.sin(ang) * 1.1, treeMat, 6);
          br.userData.skipPBR = true;
          br.rotation.z = -Math.cos(ang) * 0.62;
          br.rotation.x = Math.sin(ang) * 0.62;
        }
        grupoEscenario.add(treeGrp);
        pushCollider3D(-2.6, -70.6, 2.6, -65.4, 10.0);

        // Gran Torre Blanca de Ecthelion elevándose detrás de la Ciudadela (decorado sin colisión)
        const whiteTower = new THREE.Group();
        whiteTower.position.set(0, 4.5, -96);
        addCyl(whiteTower, 6.4, 8.2, 48, 0, 24, 0, mtMarbleMat, 12);
        addCyl(whiteTower, 4.4, 6.0, 22, 0, 58, 0, mtTrimMat, 12);
        addCyl(whiteTower, 0.3, 4.2, 14, 0, 75, 0, mtMarbleMat, 12);
        grupoEscenario.add(whiteTower);

        // Llamas 3D suaves sobre pebeteros completos de piedra y cuenco de hierro en la Plaza de la Ciudadela
        for (const [bx, bz] of [[-18.0, -34.0], [18.0, -34.0], [-18.0, -66.0], [18.0, -66.0]]) {
          addCyl(grupoEscenario, 0.60, 0.44, 1.0, bx, 4.5 + 0.5, bz, mtTrimMat, 10).castShadow = false;
          addCyl(grupoEscenario, 0.72, 0.48, 0.34, bx, 4.5 + 1.08, bz, darkIronMat, 10).userData.skipPBR = true;
          crearLlamaYChispas3D(grupoEscenario, bx, 4.5 + 1.24, bz, 0.95);
        }
      } else if (bioma === "helm") {
        // =====================================================================
        // FASE 22C · BORRÓN Y CUENTA NUEVA — ABISMO DE HELM (8 ZONAS, FRENTE HORIZONTAL OESTE↔ESTE + REPLIEGUE)
        // Piedra caliza oscura húmeda de Rohan (UV mundo 4m), madera mojada PBR, noche de tormenta y lluvia:
        //   1) Calzada de la Puerta de Cuernavilla (34m x 26m, y=0, extremo Oeste)
        //   2) Adarve del Muro del Bajo: Tramo Oeste (46m x 14m, y=2.5)
        //   3) Adarve del Muro del Bajo: Sector de la Brecha (40m x 14m, y=2.5, 2 bajadas macizas)
        //   4) La Brecha y la Alcantarilla (Ala baja opcional, 32m x 28m, y=0, Berserker + Cofre Grande)
        //   5) Patio Interior del Abismo (54m x 38m, y=0, gran patio central)
        //   6) Cavernas Centelleantes de Aglarond (32m x 26m, y=0, techo 16m, cristales + Hoguera segura)
        //   7) Rampa y Baluarte de Cuernavilla (16m ancho, y=0->1.75->3.5, descansillo 24m x 18m)
        //   8) Plaza del Cuerno de Cuernavilla (48m x 48m, y=3.5, Arena de Lurtz + Torre de Cuernavilla)
        // =====================================================================
        const helmStoneMat = obtenerMaterialPiedraHelm(false);
        const helmTrimMat = obtenerMaterialPiedraHelm(true);
        const helmWoodMat = obtenerMaterialMaderaIsengard();
        const rohanGreenMat = makeMat(0x1f4d2e, 0.76, 0.06);
        const rohanGoldMat = makeMat(0xd4a948, 0.45, 0.35);
        const crystalBlueMat = new THREE.MeshStandardMaterial({
          color: 0x8cc9f5, emissive: 0x3b82c4, emissiveIntensity: 0.72, roughness: 0.22, metalness: 0.25, flatShading: true
        });
        const crystalAmberMat = new THREE.MeshStandardMaterial({
          color: 0xf0be75, emissive: 0xb87228, emissiveIntensity: 0.65, roughness: 0.24, metalness: 0.22, flatShading: true
        });
        const culvertWaterMat = new THREE.MeshStandardMaterial({
          color: 0x162938, roughness: 0.16, metalness: 0.25, transparent: true, opacity: 0.76, envMapIntensity: 1.3
        });
        const addHelm = (w, h, d, x, y, z, mat = helmStoneMat, tile = 4.0) => {
          const m = addBox(grupoEscenario, w, h, d, x, y, z, mat);
          if (mat === helmStoneMat || mat === helmTrimMat || mat === helmWoodMat) aplicarUVMundoCaja(m, tile);
          else m.userData.skipPBR = true;
          m.castShadow = false;
          m.receiveShadow = true;
          m.frustumCulled = false;
          return m;
        };
        const addRohanBanner = (x, y, z, rotY = 0) => {
          const grp = new THREE.Group();
          grp.position.set(x, y, z);
          grp.rotation.y = rotY;
          addBox(grp, 1.3, 3.1, 0.08, 0, 0, 0, rohanGreenMat).userData.skipPBR = true;
          addBox(grp, 0.62, 1.5, 0.10, 0, 0.1, 0.01, rohanGoldMat).userData.skipPBR = true;
          addBox(grp, 1.5, 0.14, 0.14, 0, 1.6, 0, darkIronMat).userData.skipPBR = true;
          grupoEscenario.add(grp);
        };

        // --- ZONA 1: CALZADA DE LA PUERTA DE CUERNAVILLA (34m x 26m: wx ∈ [-72, -38], wz ∈ [56, 82], y = 0) ---
        addHelm(34.0, 0.40, 26.0, -55.0, -0.20, 69.0, helmStoneMat);
        // Gran puerta de madera reforzada a la espalda (muro Oeste wx = -72.9)
        crearMuroSolido(grupoEscenario, 1.8, 7.5, 27.6, -72.9, 3.75, 69.0, helmStoneMat, { h3D: 16 });
        addHelm(0.45, 5.4, 8.2, -71.8, 2.7, 69.0, helmWoodMat, 3.0);
        addHelm(0.55, 0.4, 8.4, -71.7, 1.8, 69.0, darkIronMat);
        addHelm(0.55, 0.4, 8.4, -71.7, 3.8, 69.0, darkIronMat);
        crearMuroSolido(grupoEscenario, 35.6, 4.6, 1.8, -55.0, 2.3, 82.9, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 35.6, 4.6, 1.8, -55.0, 2.3, 55.1, helmStoneMat, { h3D: 16 });
        // Muro Este parcial dejando paso de 14m (wz ∈ [62, 76]) hacia la rampa del Adarve
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 6.6, -38.0, 2.4, 58.7, helmTrimMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 4.8, 6.6, -38.0, 2.4, 79.3, helmTrimMat, { h3D: 16 });
        addRohanBanner(-62.0, 3.2, 56.1, 0);
        addRohanBanner(-46.0, 3.2, 56.1, 0);
        crearMuroSolido(grupoEscenario, 3.6, 1.4, 1.6, -48.0, 0.7, 77.5, helmWoodMat, { h3D: 1.8 });

        // Rampa ancha sólida 14m Oeste->Este (wx ∈ [-38, -30], wz ∈ [62, 76], y = 0 -> 2.5)
        for (let i = 0; i < 10; i++) {
          const t = (i + 0.5) / 10;
          const sy = 2.5 * t;
          const hBlock = Math.max(0.5, sy + 0.5);
          const sx = -38.0 + (i + 0.5) * 0.8;
          addHelm(0.88, hBlock, 14.0, sx, sy - hBlock * 0.5, 69.0, i % 2 === 0 ? helmStoneMat : helmTrimMat);
        }
        crearMuroSolido(grupoEscenario, 8.8, 5.4, 1.5, -34.0, 2.5, 61.25, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 8.8, 5.4, 1.5, -34.0, 2.5, 76.75, helmStoneMat, { h3D: 16 });

        // --- ZONAS 2 Y 3: ADARVE DEL MURO DEL BAJO (TRAMO OESTE + SECTOR BRECHA: 86m x 14m, wx ∈ [-30, 56], wz ∈ [62, 76], y = 2.5) ---
        addHelm(86.0, 3.0, 14.0, 13.0, 2.5 - 1.5, 69.0, helmStoneMat);
        // Muralla almenada exterior mirando al valle tormentoso (wz = 76.8)
        crearMuroSolido(grupoEscenario, 88.0, 2.8, 1.6, 13.0, 2.5 + 1.4, 76.8, helmStoneMat, { h3D: 16 });
        for (let mx = -28; mx <= 54; mx += 4.5) addHelm(1.8, 1.1, 1.7, mx, 2.5 + 3.2, 76.8, helmTrimMat);
        crearMuroSolido(grupoEscenario, 1.6, 4.2, 15.6, 56.8, 2.5 + 2.1, 69.0, helmStoneMat, { h3D: 16 });
        // Parapeto interior (wz = 61.2) con DOS aberturas amplias de 12m para bajadas: wx ∈ [18, 30] (Patio) y wx ∈ [42, 54] (Brecha)
        crearMuroSolido(grupoEscenario, 48.0, 2.8, 1.5, -6.0, 2.5 + 1.4, 61.25, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 12.0, 2.8, 1.5, 36.0, 2.5 + 1.4, 61.25, helmStoneMat, { h3D: 16 });
        // Escalas de asedio Uruk y antorchas lejanas del ejército de Isengard fuera del muro Sur (decorado sin estorbar cámara)
        for (const lx of [-18, 4, 24, 44]) {
          const lad = new THREE.Group();
          lad.position.set(lx, 0, 78.8);
          lad.rotation.x = -0.22;
          addBox(lad, 0.16, 7.2, 0.16, -0.55, 3.4, 0, helmWoodMat).userData.skipPBR = true;
          addBox(lad, 0.16, 7.2, 0.16, 0.55, 3.4, 0, helmWoodMat).userData.skipPBR = true;
          grupoEscenario.add(lad);
          const farTorch = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), lavaGlowMat);
          farTorch.position.set(lx + 4, 1.2, 92 + (Math.abs(lx) % 7));
          farTorch.userData.skipPBR = true;
          grupoEscenario.add(farTorch);
        }

        // Dos bajadas macizas desde el Adarve (wz 62 -> 54, y = 2.5 -> 0)
        for (const [rxMin, rxMax] of [[18.0, 30.0], [42.0, 54.0]]) {
          const rxC = (rxMin + rxMax) * 0.5;
          for (let i = 0; i < 10; i++) {
            const t = (i + 0.5) / 10;
            const sy = 2.5 * t; // y=0 en z=54 -> y=2.5 en z=62
            const hBlock = Math.max(0.5, sy + 0.5);
            const sz = 54.0 + (i + 0.5) * 0.8;
            addHelm(12.0, hBlock, 0.88, rxC, sy - hBlock * 0.5, sz, i % 2 === 0 ? helmStoneMat : helmTrimMat);
          }
          crearMuroSolido(grupoEscenario, 1.4, 5.2, 8.6, rxMin - 0.7, 2.4, 58.0, helmStoneMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 1.4, 5.2, 8.6, rxMax + 0.7, 2.4, 58.0, helmStoneMat, { h3D: 16 });
        }

        // --- ZONA 4: LA BRECHA Y LA ALCANTARILLA (Ala baja opcional: 32m x 28m, wx ∈ [40, 72], wz ∈ [26, 54], y = 0) ---
        addHelm(32.0, 0.40, 28.0, 56.0, -0.20, 40.0, helmTrimMat);
        // Charco de drenaje/alcantarilla en el centro de la Brecha (visual reflectante sin hundimiento)
        const culvert = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), culvertWaterMat);
        culvert.rotation.x = -Math.PI / 2;
        culvert.position.set(56.0, 0.03, 40.0);
        culvert.userData.skipPBR = true;
        grupoEscenario.add(culvert);
        crearMuroSolido(grupoEscenario, 33.6, 5.0, 1.6, 56.0, 2.5, 25.2, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 5.0, 29.6, 72.8, 2.5, 40.0, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 18.6, 5.0, 1.6, 63.3, 2.5, 54.8, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 5.0, 8.6, 40.0, 2.5, 29.5, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 5.0, 6.6, 40.0, 2.5, 51.3, helmStoneMat, { h3D: 16 });

        // --- ZONA 5: PATIO INTERIOR DEL ABISMO (54m x 38m: wx ∈ [-14, 40], wz ∈ [16, 54], y = 0) ---
        addHelm(54.0, 0.40, 38.0, 13.0, -0.20, 35.0, helmStoneMat);
        // Cierres del Patio dejando: escalinata Adarve (wx 18..30, z=54), paso Brecha (x=40, z 34..48), arco Cavernas (x=-14, z 26..40) y Rampa Cuernavilla (wx -8..8, z=16)
        crearMuroSolido(grupoEscenario, 32.4, 5.2, 1.6, 2.0, 2.6, 54.8, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 10.6, 5.2, 1.6, 35.3, 2.6, 54.8, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 5.2, 11.4, 40.8, 2.6, 20.9, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 5.2, 10.6, -14.8, 2.6, 20.5, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 5.2, 14.6, -14.8, 2.6, 47.3, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 6.8, 5.2, 1.6, -11.4, 2.6, 15.2, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 32.8, 5.2, 1.6, 24.4, 2.6, 15.2, helmStoneMat, { h3D: 16 });
        // Barricadas espaciadas de madera reforzada en el Patio Interior
        for (const [bx, bz] of [[4.0, 38.0], [22.0, 42.0]]) {
          crearMuroSolido(grupoEscenario, 3.8, 1.35, 1.4, bx, 0.68, bz, helmWoodMat, { h3D: 1.8 });
        }

        // --- ZONA 6: CAVERNAS CENTELLEANTES DE AGLAROND (32m x 26m: wx ∈ [-46, -14], wz ∈ [20, 46], y = 0, techo 16m) ---
        addHelm(32.0, 0.40, 26.0, -30.0, -0.20, 33.0, helmTrimMat);
        // Techo abovedado alto a y = 16m + muros rocosos cerrados (refugio subterráneo con Hoguera segura)
        addHelm(34.0, 1.2, 28.0, -30.0, 16.4, 33.0, helmStoneMat);
        crearMuroSolido(grupoEscenario, 33.6, 16.0, 1.8, -30.0, 8.0, 19.1, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 33.6, 16.0, 1.8, -30.0, 8.0, 46.9, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 16.0, 28.0, -46.9, 8.0, 33.0, helmStoneMat, { h3D: 16 });
        // Pilares naturales + vetas de cristales azul-ámbar suaves en las Cavernas Centelleantes
        for (const [cx, cz, idx] of [[-24.0, 25.0, 0], [-24.0, 41.0, 1], [-38.0, 24.5, 2], [-38.0, 41.5, 3]]) {
          crearMuroSolido(grupoEscenario, 2.2, 16.0, 2.2, cx, 8.0, cz, helmTrimMat, { h3D: 16 });
          const cMat = idx % 2 === 0 ? crystalBlueMat : crystalAmberMat;
          for (let k = 0; k < 3; k++) {
            const sh = addLowPolyIco(grupoEscenario, 0.42, cx + (k - 1) * 0.7, 1.2 + k * 0.35, cz + (idx % 2 === 0 ? 1.3 : -1.3), cMat, idx * 17 + k, 0, 0.18, 0.55, 2.1, 0.55);
            sh.userData.skipPBR = true;
          }
        }

        // --- ZONA 7: RAMPA Y BALUARTE DE CUERNAVILLA (16m ancho, subida maciza y=0->1.75->3.5, descansillo 24m x 18m) ---
        // Fase 23A · Escalones alineados al borde inferior exacto de la rampa walkableSurface (sin sobresalir por encima de los pies ni tapar la cámara)
        for (let i = 0; i < 12; i++) {
          const sy = 1.75 * (1 - (i + 1) / 12); // rasante exacta en el borde sur de cada peldaño (y=1.60..0.00)
          const hBlock = Math.max(0.5, sy + 0.55);
          const sz = 4.0 + (i + 0.5) * 1.0;
          addHelm(16.0, hBlock, 1.06, 0.0, sy - hBlock * 0.5, sz, i % 2 === 0 ? helmStoneMat : helmTrimMat);
        }
        crearMuroSolido(grupoEscenario, 1.5, 5.2, 12.6, -8.75, 2.2, 10.0, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 5.2, 12.6, 8.75, 2.2, 10.0, helmStoneMat, { h3D: 16 });
        // Descansillo intermedio 24m x 18m (wx ∈ [-12, 12], wz ∈ [-14, 4], y = 1.75)
        addHelm(24.0, 2.2, 18.0, 0.0, 1.75 - 1.1, -5.0, helmStoneMat);
        crearMuroSolido(grupoEscenario, 1.5, 3.2, 18.8, -12.75, 1.75 + 1.6, -5.0, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 3.2, 18.8, 12.75, 1.75 + 1.6, -5.0, helmStoneMat, { h3D: 16 });
        for (const side of [-1, 1]) {
          crearMuroSolido(grupoEscenario, 4.4, 3.2, 1.4, side * 10.2, 1.75 + 1.6, 4.0, helmTrimMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 4.4, 3.2, 1.4, side * 10.2, 1.75 + 1.6, -14.0, helmTrimMat, { h3D: 16 });
          addRohanBanner(side * 11.8, 1.75 + 2.4, -5.0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
        }
        // Tramo superior macizo (wx ∈ [-8, 8], wz ∈ [-26, -14], y = 1.75 -> 3.5) alineado al centímetro con walkableSurface
        for (let i = 0; i < 12; i++) {
          const sy = 3.5 - 1.75 * ((i + 1) / 12); // rasante exacta en el borde sur de cada peldaño (y=3.35..1.75)
          const hBlock = Math.max(0.5, sy + 0.55);
          const sz = -26.0 + (i + 0.5) * 1.0;
          addHelm(16.0, hBlock, 1.06, 0.0, sy - hBlock * 0.5, sz, i % 2 === 0 ? helmStoneMat : helmTrimMat);
        }
        crearMuroSolido(grupoEscenario, 1.5, 6.8, 12.6, -8.75, 3.2, -20.0, helmStoneMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 6.8, 12.6, 8.75, 3.2, -20.0, helmStoneMat, { h3D: 16 });

        // --- ZONA 8: PLAZA DEL CUERNO DE CUERNAVILLA (48m x 48m: wx ∈ [-24, 24], wz ∈ [-74, -26], y = 3.5, Arena de Lurtz) ---
        addHelm(48.0, 3.8, 48.0, 0.0, 3.5 - 1.9, -50.0, helmStoneMat);
        crearMuroSolido(grupoEscenario, 49.6, 3.6, 1.6, 0.0, 3.5 + 1.8, -74.8, helmStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.6, 3.6, 49.6, -24.8, 3.5 + 1.8, -50.0, helmStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.6, 3.6, 49.6, 24.8, 3.5 + 1.8, -50.0, helmStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 19.6, 3.8, 1.6, -15.2, 3.5 + 1.9, -26.0, helmStoneMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 19.6, 3.8, 1.6, 15.2, 3.5 + 1.9, -26.0, helmStoneMat, { h3D: 18 });
        for (const side of [-1, 1]) {
          for (let cz = -70; cz <= -32; cz += 9.5) {
            addHelm(1.6, 6.4, 1.6, side * 22.8, 3.5 + 3.2, cz, helmTrimMat);
          }
          addRohanBanner(side * 12.0, 3.5 + 2.6, -73.8, 0);
        }

        // Imponente Torre de Cuernavilla elevándose fuera del perímetro Norte (decorado lejano sin estorbar la cámara)
        const hornburg = new THREE.Group();
        hornburg.position.set(0, 3.5, -100);
        addHelm(44, 18, 9, 0, 9, 0, helmStoneMat);
        addCyl(hornburg, 5.4, 6.8, 46, 0, 23, -3, helmStoneMat, 12);
        addCyl(hornburg, 6.2, 5.6, 4.2, 0, 47, -3, helmTrimMat, 12);
        grupoEscenario.add(hornburg);

        // Lluvia nocturna diagonal de tormenta
        const rainDrops = 420;
        const rainPos = new Float32Array(rainDrops * 6);
        for (let i = 0; i < rainDrops; i++) {
          const rx = (Math.random() - 0.5) * 52;
          const ry = Math.random() * 20;
          const rz = (Math.random() - 0.5) * 52;
          const base = i * 6;
          rainPos[base] = rx;
          rainPos[base + 1] = ry;
          rainPos[base + 2] = rz;
          rainPos[base + 3] = rx - 0.22;
          rainPos[base + 4] = ry - 1.35;
          rainPos[base + 5] = rz + 0.12;
        }
        const rainGeo = new THREE.BufferGeometry();
        rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
        const rainMat = new THREE.LineBasicMaterial({ color: 0xbcd8f8, transparent: true, opacity: 0.42 });
        state.helmRainMesh = new THREE.LineSegments(rainGeo, rainMat);
        state.helmRainMesh.frustumCulled = false;
        grupoEscenario.add(state.helmRainMesh);
      } else if (bioma === "mordor") {
        // =====================================================================
        // FASE 22D · BORRÓN Y CUENTA NUEVA — MORDOR (TRIDENTE VOLCÁNICO SOBRE ISLAS DE BASALTO, 9 ZONAS)
        // Basalto volcánico negro/ceniza + hierro forjado PBR (UV mundo 4m), mar de lava decorativo a y=-3.8 (0 props sobre lava),
        // parapetos no saltables en toda isla/puente/rampa y apoyo garantizado a y=4.5 en la Meseta de Sauron:
        //   1) Umbral de la Puerta Negra (42m x 24m, y=0)
        //   2) Isla Central de Gorgoroth (44m x 30m, y=0, nudo del tridente)
        //   3) Puente de las Cadenas (Brazo Oeste, 11m x 20m + rampa 6m)
        //   4) Bastión de Cirith (Ala Oeste elevada, 26m x 30m, y=+2.4, Capitán Orco + Cofre Legendario)
        //   5) Pasarela de la Escoria (Brazo Este, 11m x 24m, y=0)
        //   6) Fraguas y Armería de Barad-dûr (Ala Este, 28m x 30m, y=0, Olog-hai Élite + Cofre Grande)
        //   7) Gran Puente de la Lava y Baluarte de Ceniza (puente 14m + baluarte 28m x 12m con Hoguera Segura)
        //   8) Escalera de Barad-dûr (16m ancho, subida maciza y=0->2.25->4.5, descansillo 26m x 12m)
        //   9) Meseta del Ojo de Sauron (54m x 54m, y=4.5, Arena de Sauron + Barad-dûr y el Ojo al fondo)
        // =====================================================================
        const mordorBasaltMat = obtenerMaterialBasaltoMordor(false);
        const mordorTrimMat = obtenerMaterialBasaltoMordor(true);
        const eyeBannerRedMat = makeMat(0x5c110c, 0.78, 0.08);
        const eyeBannerGoldMat = makeMat(0xff6e1a, 0.45, 0.2, 0xc93b08, 0.45);
        const addMordor = (w, h, d, x, y, z, mat = mordorBasaltMat, tile = 4.0) => {
          const m = addBox(grupoEscenario, w, h, d, x, y, z, mat);
          if (mat === mordorBasaltMat || mat === mordorTrimMat) aplicarUVMundoCaja(m, tile);
          else m.userData.skipPBR = true;
          m.castShadow = false;
          m.receiveShadow = true;
          m.frustumCulled = false;
          return m;
        };
        const addEyeBanner = (x, y, z, rotY = 0) => {
          const grp = new THREE.Group();
          grp.position.set(x, y, z);
          grp.rotation.y = rotY;
          addBox(grp, 1.35, 3.2, 0.08, 0, 0, 0, eyeBannerRedMat).userData.skipPBR = true;
          addBox(grp, 0.65, 1.1, 0.10, 0, 0.15, 0.01, eyeBannerGoldMat).userData.skipPBR = true;
          addBox(grp, 1.55, 0.16, 0.16, 0, 1.65, 0, darkIronMat).userData.skipPBR = true;
          grupoEscenario.add(grp);
        };

        // --- BARAD-DÛR Y EL OJO FLAMEANTE DE SAURON (decorado colosal lejano fuera del perímetro Norte, sin estorbar cámara) ---
        state.eyeOfSauronGroup = new THREE.Group();
        state.eyeOfSauronGroup.position.set(0, 0, -132);
        addCyl(state.eyeOfSauronGroup, 14, 22, 34, 0, 17, 0, obsidianMat, 8).userData.skipPBR = true;
        addCyl(state.eyeOfSauronGroup, 9.5, 13.5, 30, 0, 48, 0, obsidianMat, 8).userData.skipPBR = true;
        addCyl(state.eyeOfSauronGroup, 5.2, 8.8, 22, 0, 72, 0, obsidianMat, 8).userData.skipPBR = true;
        const leftHorn = addCyl(state.eyeOfSauronGroup, 0.3, 2.2, 19, -5.4, 89, 0, obsidianMat, 6);
        leftHorn.userData.skipPBR = true; leftHorn.rotation.z = 0.18;
        const rightHorn = addCyl(state.eyeOfSauronGroup, 0.3, 2.2, 19, 5.4, 89, 0, obsidianMat, 6);
        rightHorn.userData.skipPBR = true; rightHorn.rotation.z = -0.18;

        const eyePivot = new THREE.Group();
        eyePivot.position.set(0, 92, 1.5);
        const outerEyeGlow = new THREE.Mesh(
          new THREE.SphereGeometry(5.6, 20, 16),
          new THREE.MeshBasicMaterial({ color: 0xff2a00, transparent: true, opacity: 0.45, fog: false })
        );
        outerEyeGlow.scale.set(1.45, 0.78, 0.45);
        eyePivot.add(outerEyeGlow);
        const fieryIris = new THREE.Mesh(new THREE.SphereGeometry(3.9, 20, 16), new THREE.MeshBasicMaterial({ color: 0xff8800, fog: false }));
        fieryIris.scale.set(1.42, 0.72, 0.52);
        eyePivot.add(fieryIris);
        const innerCore = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 14), new THREE.MeshBasicMaterial({ color: 0xffe066, fog: false }));
        innerCore.scale.set(1.25, 0.66, 0.58);
        eyePivot.add(innerCore);
        eyePivot.add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 4.3, 3.6), new THREE.MeshBasicMaterial({ color: 0x050202, fog: false })));
        const gazeBeam = new THREE.Mesh(
          new THREE.ConeGeometry(9.5, 95, 16, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xff3b00, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false })
        );
        gazeBeam.rotation.x = Math.PI / 2 + 0.42;
        gazeBeam.position.set(0, -18, 42);
        eyePivot.add(gazeBeam);
        state.eyeOfSauronGroup.add(eyePivot);
        state.eyeOfSauronGroup.userData = { eyePivot, outerEyeGlow };
        grupoEscenario.add(state.eyeOfSauronGroup);

        // --- ZONA 1: UMBRAL DE LA PUERTA NEGRA (42m x 24m: wx ∈ [-21, 21], wz ∈ [58, 82], y = 0) ---
        addMordor(42.0, 4.2, 24.0, 0.0, -2.1, 70.0, mordorBasaltMat);
        // Monumental Puerta Negra de Morannon cerrada a la espalda (wz = 82.9)
        crearMuroSolido(grupoEscenario, 43.6, 9.5, 1.8, 0.0, 4.75, 82.9, mordorBasaltMat, { h3D: 18 });
        addMordor(11.0, 8.2, 0.6, 0.0, 4.1, 81.8, darkIronMat);
        addMordor(1.8, 12.5, 2.2, -6.4, 6.25, 82.2, obsidianMat);
        addMordor(1.8, 12.5, 2.2, 6.4, 6.25, 82.2, obsidianMat);
        addEyeBanner(-12.0, 4.6, 81.8, Math.PI);
        addEyeBanner(12.0, 4.6, 81.8, Math.PI);
        crearMuroSolido(grupoEscenario, 1.8, 3.6, 25.6, -21.9, 1.8, 70.0, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.8, 3.6, 25.6, 21.9, 1.8, 70.0, mordorBasaltMat, { h3D: 16 });
        // Muro Norte flanqueando el paso amplio de 16m (wx ∈ [-8, 8]) hacia Isla Central de Gorgoroth
        crearMuroSolido(grupoEscenario, 14.0, 4.2, 1.8, -15.0, 2.1, 58.0, mordorTrimMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 14.0, 4.2, 1.8, 15.0, 2.1, 58.0, mordorTrimMat, { h3D: 16 });

        // --- ZONA 2: ISLA CENTRAL DE GORGOROTH (44m x 30m: wx ∈ [-22, 22], wz ∈ [28, 58], y = 0) ---
        addMordor(44.0, 4.2, 30.0, 0.0, -2.1, 43.0, mordorBasaltMat);
        // Cierres perimetrales dejando 3 brazos abiertos: Oeste (z 37.5..48.5), Este (z 37.5..48.5), Norte (x -7..7)
        for (const side of [-1, 1]) {
          crearMuroSolido(grupoEscenario, 1.6, 3.4, 10.6, side * 22.8, 1.7, 32.5, mordorBasaltMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 1.6, 3.4, 10.6, side * 22.8, 1.7, 53.5, mordorBasaltMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 16.0, 3.6, 1.6, side * 15.0, 1.8, 28.0, mordorBasaltMat, { h3D: 16 });
          // Obeliscos de obsidiana perimetrales
          addMordor(1.8, 9.5, 1.8, side * 20.4, 4.75, 31.0, obsidianMat);
          addMordor(1.8, 9.5, 1.8, side * 20.4, 4.75, 55.0, obsidianMat);
        }
        // Coberturas de roca sólida en la Isla Central
        crearMuroSolido(grupoEscenario, 3.2, 1.7, 1.6, -10.5, 0.85, 43.0, mordorTrimMat, { h3D: 2.0 });
        crearMuroSolido(grupoEscenario, 3.2, 1.7, 1.6, 10.5, 0.85, 43.0, mordorTrimMat, { h3D: 2.0 });

        // --- ZONA 3 (BRAZO OESTE): PUENTE DE LAS CADENAS (11m ancho x 20m largo: wx ∈ [-42, -22], wz ∈ [37.5, 48.5], y = 0) ---
        addMordor(20.0, 1.6, 11.0, -32.0, -0.8, 43.0, mordorTrimMat);
        addMordor(2.6, 4.6, 10.0, -32.0, -2.5, 43.0, mordorBasaltMat);
        crearMuroSolido(grupoEscenario, 20.6, 1.6, 1.2, -32.0, 0.8, 36.9, mordorTrimMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 20.6, 1.6, 1.2, -32.0, 0.8, 49.1, mordorTrimMat, { h3D: 16 });
        for (const px of [-26, -38]) {
          addMordor(0.9, 4.8, 0.9, px, 2.4, 36.9, darkIronMat);
          addMordor(0.9, 4.8, 0.9, px, 2.4, 49.1, darkIronMat);
        }
        // Rampa maciza Oeste hacia Bastión de Cirith (wx -48..-42, wz 37.5..48.5, y=2.4 en x=-48 -> y=0 en x=-42)
        for (let i = 0; i < 8; i++) {
          const t = (i + 0.5) / 8;
          const sy = 2.4 * (1 - t);
          const hBlock = Math.max(0.6, sy + 4.0);
          const sx = -48.0 + (i + 0.5) * 0.75;
          addMordor(0.84, hBlock, 11.0, sx, sy - hBlock * 0.5, 43.0, i % 2 === 0 ? mordorBasaltMat : mordorTrimMat);
        }
        crearMuroSolido(grupoEscenario, 6.8, 4.8, 1.3, -45.0, 2.0, 36.85, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 6.8, 4.8, 1.3, -45.0, 2.0, 49.15, mordorBasaltMat, { h3D: 16 });

        // --- ZONA 4 (ALA OESTE ELEVADA): BASTIÓN DE CIRITH (26m x 30m: wx ∈ [-74, -48], wz ∈ [28, 58], y = +2.4) ---
        addMordor(26.0, 6.6, 30.0, -61.0, 2.4 - 3.3, 43.0, mordorBasaltMat);
        crearMuroSolido(grupoEscenario, 27.6, 3.6, 1.6, -61.0, 2.4 + 1.8, 27.2, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 27.6, 3.6, 1.6, -61.0, 2.4 + 1.8, 58.8, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 3.6, 31.6, -74.8, 2.4 + 1.8, 43.0, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 3.6, 10.6, -47.2, 2.4 + 1.8, 32.5, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 3.6, 10.6, -47.2, 2.4 + 1.8, 53.5, mordorBasaltMat, { h3D: 16 });
        addEyeBanner(-73.8, 2.4 + 3.0, 43.0, Math.PI / 2);

        // --- ZONA 5 (BRAZO ESTE): PASARELA DE LA ESCORIA (11m ancho x 24m largo: wx ∈ [22, 46], wz ∈ [37.5, 48.5], y = 0) ---
        addMordor(24.0, 1.6, 11.0, 34.0, -0.8, 43.0, mordorTrimMat);
        addMordor(2.6, 4.6, 10.0, 34.0, -2.5, 43.0, mordorBasaltMat);
        crearMuroSolido(grupoEscenario, 24.6, 1.6, 1.2, 34.0, 0.8, 36.9, mordorTrimMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 24.6, 1.6, 1.2, 34.0, 0.8, 49.1, mordorTrimMat, { h3D: 16 });

        // --- ZONA 6 (ALA ESTE): FRAGUAS Y ARMERÍA DE BARAD-DÛR (28m x 30m: wx ∈ [46, 74], wz ∈ [28, 58], y = 0) ---
        addMordor(28.0, 4.2, 30.0, 60.0, -2.1, 43.0, mordorBasaltMat);
        crearMordorWalls: {
          crearMuroSolido(grupoEscenario, 29.6, 3.8, 1.6, 60.0, 1.9, 27.2, mordorBasaltMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 29.6, 3.8, 1.6, 60.0, 1.9, 58.8, mordorBasaltMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 1.6, 3.8, 31.6, 74.8, 1.9, 43.0, mordorBasaltMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 1.6, 3.8, 10.6, 45.2, 1.9, 32.5, mordorBasaltMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 1.6, 3.8, 10.6, 45.2, 1.9, 53.5, mordorBasaltMat, { h3D: 16 });
        }
        // Hornos macizos oscuros en el muro Este de las Fraguas (sobre la isla, jamás sobre lava)
        for (const fz of [35.0, 51.0]) {
          crearMuroSolido(grupoEscenario, 2.8, 4.8, 4.2, 72.0, 2.4, fz, mordorTrimMat, { h3D: 6.0 });
          addMordor(0.6, 1.8, 2.2, 70.4, 1.2, fz, lavaGlowMat);
        }

        // --- ZONA 7 (EJE CENTRAL NORTE): GRAN PUENTE DE LA LAVA + BALUARTE DE CENIZA (puente 14m wz 14..28 + baluarte 28m x 12m wz 2..14, y = 0) ---
        addMordor(14.0, 1.6, 14.0, 0.0, -0.8, 21.0, mordorTrimMat);
        addMordor(13.0, 4.6, 2.6, 0.0, -2.5, 21.0, mordorBasaltMat);
        crearMuroSolido(grupoEscenario, 1.3, 1.8, 14.6, -7.65, 0.9, 21.0, mordorTrimMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.3, 1.8, 14.6, 7.65, 0.9, 21.0, mordorTrimMat, { h3D: 16 });
        // Baluarte de Ceniza (28m x 12m: wx ∈ [-14, 14], wz ∈ [2, 14], y = 0) con Hoguera Intermedia Segura
        addMordor(28.0, 4.2, 12.0, 0.0, -2.1, 8.0, mordorBasaltMat);
        crearMuroSolido(grupoEscenario, 1.6, 3.4, 13.6, -14.8, 1.7, 8.0, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.6, 3.4, 13.6, 14.8, 1.7, 8.0, mordorBasaltMat, { h3D: 16 });
        for (const side of [-1, 1]) {
          crearMuroSolido(grupoEscenario, 7.6, 3.4, 1.4, side * 11.2, 1.7, 14.7, mordorBasaltMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 6.8, 3.4, 1.4, side * 11.4, 1.7, 1.3, mordorBasaltMat, { h3D: 16 });
        }

        // --- ZONA 8: ESCALERA DE BARAD-DÛR (16m ancho, subida maciza y=0->2.25->4.5, descansillo 26m x 12m) ---
        for (let i = 0; i < 10; i++) {
          const t = (i + 0.5) / 10;
          const sy = 2.25 * (1 - t); // y=2.25 en z=-6 -> y=0 en z=2
          const hBlock = Math.max(0.6, sy + 4.0);
          const sz = -6.0 + (i + 0.5) * 0.8;
          addMordor(16.0, hBlock, 0.88, 0.0, sy - hBlock * 0.5, sz, i % 2 === 0 ? mordorBasaltMat : mordorTrimMat);
        }
        crearMuroSolido(grupoEscenario, 1.5, 5.6, 8.8, -8.75, 2.4, -2.0, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 5.6, 8.8, 8.75, 2.4, -2.0, mordorBasaltMat, { h3D: 16 });
        // Descansillo de combate de la Guardia Negra (26m x 12m: wx ∈ [-13, 13], wz ∈ [-18, -6], y = 2.25)
        addMordor(26.0, 6.4, 12.0, 0.0, 2.25 - 3.2, -12.0, mordorBasaltMat);
        crearMuroSolido(grupoEscenario, 1.5, 3.4, 12.8, -13.75, 2.25 + 1.7, -12.0, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 3.4, 12.8, 13.75, 2.25 + 1.7, -12.0, mordorBasaltMat, { h3D: 16 });
        for (const side of [-1, 1]) {
          crearMuroSolido(grupoEscenario, 5.4, 3.4, 1.4, side * 10.7, 2.25 + 1.7, -6.0, mordorTrimMat, { h3D: 16 });
          crearMuroSolido(grupoEscenario, 5.4, 3.4, 1.4, side * 10.7, 2.25 + 1.7, -18.0, mordorTrimMat, { h3D: 16 });
          addEyeBanner(side * 12.8, 2.25 + 2.8, -12.0, side > 0 ? -Math.PI / 2 : Math.PI / 2);
        }
        // Tramo superior macizo (16m ancho: wx ∈ [-8, 8], wz ∈ [-26, -18], y = 2.25 -> 4.5)
        for (let i = 0; i < 10; i++) {
          const t = (i + 0.5) / 10;
          const sy = 4.5 - 2.25 * t; // y=4.5 en z=-26 -> y=2.25 en z=-18
          const hBlock = Math.max(0.6, sy + 4.0);
          const sz = -26.0 + (i + 0.5) * 0.8;
          addMordor(16.0, hBlock, 0.88, 0.0, sy - hBlock * 0.5, sz, i % 2 === 0 ? mordorBasaltMat : mordorTrimMat);
        }
        crearMuroSolido(grupoEscenario, 1.5, 7.6, 8.8, -8.75, 3.6, -22.0, mordorBasaltMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 1.5, 7.6, 8.8, 8.75, 3.6, -22.0, mordorBasaltMat, { h3D: 16 });

        // --- ZONA 9: MESETA DEL OJO DE SAURON (54m x 54m: wx ∈ [-27, 27], wz ∈ [-80, -26], y = 4.5, Arena de Sauron) ---
        addMordor(54.0, 8.6, 54.0, 0.0, 4.5 - 4.3, -53.0, mordorBasaltMat);
        // Anillo volcánico de obsidiana en el centro de la Meseta
        const sauronRing = new THREE.Mesh(new THREE.RingGeometry(11.0, 16.5, 36), obsidianMat);
        sauronRing.rotation.x = -Math.PI / 2;
        sauronRing.position.set(0, 4.54, -53.0);
        sauronRing.userData.skipPBR = true;
        grupoEscenario.add(sauronRing);
        // Parapetos perimetrales cerrados y monolitos de obsidiana (Box3 acoplado, no saltables)
        crearMuroSolido(grupoEscenario, 55.6, 3.8, 1.8, 0.0, 4.5 + 1.9, -80.9, mordorBasaltMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 3.8, 55.6, -27.9, 4.5 + 1.9, -53.0, mordorBasaltMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 1.8, 3.8, 55.6, 27.9, 4.5 + 1.9, -53.0, mordorBasaltMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 22.8, 4.0, 1.8, -16.8, 4.5 + 2.0, -26.0, mordorBasaltMat, { h3D: 18 });
        crearMuroSolido(grupoEscenario, 22.8, 4.0, 1.8, 16.8, 4.5 + 2.0, -26.0, mordorBasaltMat, { h3D: 18 });
        for (const side of [-1, 1]) {
          for (let cz = -76; cz <= -32; cz += 11.0) {
            addMordor(2.0, 9.5, 2.0, side * 25.8, 4.5 + 4.75, cz, obsidianMat);
          }
          addEyeBanner(side * 14.0, 4.5 + 3.0, -79.8, 0);
        }
      }

      // PLATAFORMAS, RUINAS, PEÑASCOS Y ATALAYAS ESCALABLES CON CIMIENTOS PROFUNDOS
      const obsMat = wallMat;
      const foundDepth = 1.9;
      let rockPlatSeed = 501;
      for (const plat of (room.platforms || [])) {
        const px = to3DX(plat.x + plat.w / 2), pz = to3DZ(plat.y + plat.h / 2);
        const pw = plat.w * S, pd = plat.h * S, ph = plat.h3D;
        const by = plat.baseY || 0;

        if (plat.style === "step") {
          for (let s = 1; s <= 3; s++) {
            const sh = (ph * s) / 3;
            const frac = 1 - (s - 1) * 0.24;
            const totalH = sh + foundDepth;
            addBox(grupoEscenario, pw * frac, totalH, pd * frac, px, by + sh - totalH / 2, pz, s === 3 ? trimMat : obsMat);
          }
        } else if (plat.style === "rock") {
          rockPlatSeed += 17;
          addLowPolyIco(grupoEscenario, 1.0, px, by + ph * 0.24, pz, sceneryMat, rockPlatSeed, 1, 0.22, pw * 0.55, ph * 0.85 + 0.65, pd * 0.55, true);
          addLowPolyIco(grupoEscenario, 1.0, px, by + ph - 0.12, pz, mossyCapMat, rockPlatSeed + 3, 1, 0.14, pw * 0.46, 0.16, pd * 0.46, true);
        } else if (plat.style === "wood" && bioma !== "moria") {
          const postH = ph + foundDepth;
          for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            addCyl(grupoEscenario, 0.18, 0.24, postH, px + cx * pw * 0.42, by + ph - postH / 2, pz + cz * pd * 0.42, woodPlankMat, 8);
          }
          addBox(grupoEscenario, pw + 0.14, 0.26, pd + 0.14, px, by + ph - 0.13, pz, woodPlankMat);
        } else {
          const totalH = ph + foundDepth;
          addBox(grupoEscenario, pw, totalH, pd, px, by + ph - totalH / 2, pz, obsMat);
          addBox(grupoEscenario, pw + 0.22, 0.18, pd + 0.22, px, by + ph - 0.09, pz, trimMat);
          if (ph >= 1.4) {
            for (const [cx, cz] of [[-1, -1], [1, -1]]) {
              addBox(grupoEscenario, 0.34, 0.55, 0.34, px + cx * (pw * 0.44), by + ph + 0.25, pz + cz * (pd * 0.44), trimMat);
            }
          }
        }
      }

      for (const obs of room.obstacles) {
        const ox = to3DX(obs.x + obs.w / 2), oz = to3DZ(obs.y + obs.h / 2);
        const ow = obs.w * S, od = obs.h * S, oh = obs.h3D || 1.65;
        const by = obs.baseY || 0;
        const totalH = oh + foundDepth;
        addBox(grupoEscenario, ow, totalH, od, ox, by + oh - totalH / 2, oz, obsMat);
        addBox(grupoEscenario, ow + 0.18, 0.22, od + 0.18, ox, by + oh - 0.11, oz, trimMat);
      }

      // Cajas rompibles 3D en los campamentos
      const crateMat = new THREE.MeshStandardMaterial({ map: woodCrateTex, roughness: 0.85, metalness: 0.05 });
      for (const c of room.crates) {
        const cx3 = to3DX(c.x + c.w / 2), cz3 = to3DZ(c.y + c.h / 2);
        const hw = (c.w * S) * 0.45, hd = (c.h * S) * 0.45;
        const minCornerY = Math.min(c.baseY || 0, getTerrainHeight3D(cx3 - hw, cz3 - hd), getTerrainHeight3D(cx3 + hw, cz3 + hd));
        const crateH = (c.baseY || 0) + 1.25 - minCornerY;
        const cm = addBox(grupoEscenario, c.w * S, crateH, c.h * S, cx3, minCornerY + crateH / 2, cz3, crateMat);
        c.mesh = cm;
        state.roomCrateMeshes.push(cm);
      }

      // Fase 9C · Barriles explosivos / Pebeteros volcables interactivos en las arenas de combate (brillo cálido identificable)
      if (room && room.explosives && room.explosives.length > 0) {
        const expWoodMat = makeMat(0x5c2b1e, 0.78, 0.12, 0x6b1d0a, 0.45);
        const expBandMat = makeMat(0x28262b, 0.35, 0.85, 0xff5a1a, 0.75);
        for (const ex of room.explosives) {
          if (ex.exploded) continue;
          const ex3 = to3DX(ex.x), ez3 = to3DZ(ex.y);
          const ey3 = ex.y3D !== undefined ? ex.y3D : getTerrainHeight3D(ex3, ez3);
          const grp = new THREE.Group();
          grp.position.set(ex3, ey3, ez3);
          addCyl(grp, 0.52, 0.56, 1.28, 0, 0.64, 0, expWoodMat, 10);
          addCyl(grp, 0.57, 0.57, 0.14, 0, 0.32, 0, expBandMat, 10);
          addCyl(grp, 0.57, 0.57, 0.14, 0, 0.96, 0, expBandMat, 10);
          crearLlamaYChispas3D(grp, 0, 1.24, 0, 0.55);
          ex.mesh = grp;
          grupoEscenario.add(grp);
        }
      }

      // Fase 9D · Atajos desbloqueables estilo Dark Souls (reja metálica + marco de piedra + palanca en el lado desbloqueable)
      if (room && room.shortcuts && room.shortcuts.length > 0) {
        const leverGlowMat = makeMat(0xffc966, 0.25, 0.65, 0xff9e2c, 1.4);
        for (const sc of room.shortcuts) {
          const sy = sc.y3D !== undefined ? sc.y3D : getTerrainHeight3D(sc.wx, sc.wz);
          const scGrp = new THREE.Group();
          scGrp.position.set(sc.wx, sy, sc.wz);
          // Pilares y dintel del arco del atajo
          const halfW = sc.width * 0.5;
          addBox(scGrp, 1.1, sc.height + 0.8, 2.4, -halfW - 0.35, (sc.height + 0.8) * 0.5, 0, trimMat);
          addBox(scGrp, 1.1, sc.height + 0.8, 2.4, halfW + 0.35, (sc.height + 0.8) * 0.5, 0, trimMat);
          addBox(scGrp, sc.width + 2.2, 1.1, 2.5, 0, sc.height + 0.55, 0, wallMat);

          // Reja levadiza (se eleva suavemente al desbloquear el atajo)
          const gate = buildPortcullisGrate(sc.width, sc.height);
          gate.position.y = sc.opened ? sc.height - 0.8 : 0;
          scGrp.add(gate);
          sc.gateMesh = gate;
          sc.baseGateY = 0;

          // Pedestal y palanca interactiva colocada en el lado desbloqueable ("north" => -Z)
          const leverSideZ = sc.unlockSide === "south" ? 1.75 : -1.75;
          const leverX = halfW - 0.45;
          addBox(scGrp, 0.72, 1.1, 0.72, leverX, 0.55, leverSideZ, trimMat);
          const leverPivot = new THREE.Group();
          leverPivot.position.set(leverX, 1.1, leverSideZ);
          addCyl(leverPivot, 0.05, 0.06, 1.05, 0, 0.52, 0, darkIronMat, 6);
          const handle = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), leverGlowMat);
          handle.position.y = 1.04;
          leverPivot.add(handle);
          leverPivot.rotation.x = sc.opened ? -0.65 : 0.45;
          scGrp.add(leverPivot);
          sc.leverMesh = leverPivot;

          grupoEscenario.add(scGrp);
          if (!sc.opened) {
            pushCollider3D(sc.wx - halfW, sc.wz - 0.9, sc.wx + halfW, sc.wz + 0.9, sc.height + 2.0, {
              isShortcut: true,
              shortcutTag: sc.colliderTag,
              disabled: false
            });
          }
        }
      }

      // Textura de gradiente vertical suave para haces de luz de hogueras/portales (~3.2m, nunca atraviesan techos)
      const beamCanvas = document.createElement("canvas");
      beamCanvas.width = 16; beamCanvas.height = 64;
      const bCtx = beamCanvas.getContext("2d");
      const bGrad = bCtx.createLinearGradient(0, 64, 0, 0);
      bGrad.addColorStop(0.0, "rgba(255, 232, 150, 0.78)");
      bGrad.addColorStop(0.55, "rgba(255, 224, 130, 0.32)");
      bGrad.addColorStop(1.0, "rgba(255, 224, 130, 0.0)");
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(0, 0, 16, 64);
      const graceBeamTex = new THREE.CanvasTexture(beamCanvas);
      graceBeamTex.colorSpace = THREE.SRGBColorSpace;

      // Punto de Gracia 3D en Zona 1 (luz dorada en el suelo estilo Dark Souls / Elden Ring para descansar)
      if (room.shrinePos) {
        const sx = to3DX(room.shrinePos.x), sz = to3DZ(room.shrinePos.y);
        const sy = getTerrainHeight3D(sx, sz);
        state.roomShrineMesh = new THREE.Group();
        state.roomShrineMesh.position.set(sx, sy, sz);

        // Disco de luz dorada en el suelo + anillos rúnicos concéntricos
        const floorGlow = new THREE.Mesh(
          new THREE.CircleGeometry(1.85, 28),
          new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false })
        );
        floorGlow.rotation.x = -Math.PI / 2;
        floorGlow.position.y = 0.05;
        state.roomShrineMesh.add(floorGlow);

        const floorRing = new THREE.Mesh(
          new THREE.RingGeometry(1.35, 1.62, 28),
          new THREE.MeshBasicMaterial({ color: 0xfff0a8, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })
        );
        floorRing.rotation.x = -Math.PI / 2;
        floorRing.position.y = 0.06;
        state.roomShrineMesh.add(floorRing);

        addCyl(state.roomShrineMesh, 0.68, 0.95, 0.22, 0, 0.08, 0, trimMat, 12);
        const water = addCyl(state.roomShrineMesh, 0.06, 0.34, 1.15, 0, 0.68, 0, makeMat(0xffe680, 0.12, 0.1, 0xffcc33, 2.4), 8);
        const graceBeam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.48, 3.2, 12, 1, true),
          new THREE.MeshBasicMaterial({ color: 0xffe58f, map: graceBeamTex, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
        );
        graceBeam.position.y = 1.6;
        state.roomShrineMesh.add(graceBeam);

        state.roomShrineMesh.userData = { water, graceBeam, floorRing };
        grupoEscenario.add(state.roomShrineMesh);
      }

      // Nueva Gracia / Portal dorado en el suelo de la Arena al derrotar al Jefe
      const px = to3DX(room.portalPos.x), pz = to3DZ(room.portalPos.y);
      const py = bioma === "minas_tirith" ? 4.5 : getTerrainHeight3D(px, pz);
      state.roomPortalMesh = new THREE.Group();
      state.roomPortalMesh.position.set(px, py, pz);

      const portalDisc = new THREE.Mesh(
        new THREE.CircleGeometry(2.15, 32),
        new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false })
      );
      portalDisc.rotation.x = -Math.PI / 2;
      portalDisc.position.y = 0.05;
      state.roomPortalMesh.add(portalDisc);

      const portalRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.65, 0.16, 12, 32),
        makeMat(0xfff0a8, 0.18, 0.45, 0xffcc33, 2.0)
      );
      portalRing.rotation.x = Math.PI / 2;
      portalRing.position.y = 0.16;
      state.roomPortalMesh.add(portalRing);

      const graceCore = addCyl(state.roomPortalMesh, 0.06, 0.38, 1.35, 0, 0.75, 0, makeMat(0xfff3bf, 0.1, 0.1, 0xffd43b, 2.6), 10);
      const portalColumn = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.58, 3.2, 14, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffe899, map: graceBeamTex, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false })
      );
      portalColumn.position.y = 1.6;
      state.roomPortalMesh.add(portalColumn);

      state.roomPortalMesh.userData = { portalRing, graceCore };
      state.roomPortalMesh.visible = Boolean(room.portalActive);
      grupoEscenario.add(state.roomPortalMesh);

      // Optimización de sombras para altos FPS: proyectan sombra SOLO los personajes principales (no props pequeños del mapa)
      grupoEscenario.traverse((nodo) => {
        if (nodo.isMesh) {
          nodo.castShadow = false;
        }
      });
    }

    export function buildRoom3D() {
      cargarBioma(getCurrentLevel());
    }

