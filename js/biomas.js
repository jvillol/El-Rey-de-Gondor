import * as THREE from "three";
import { CONFIG, NIVELES } from "./datos.js";
import {
  addBox, addCyl, addSphere, makeMat, addLowPolyIco,
  createDeformedIcosahedronGeo, woodCrateTex
} from "./materiales.js";
import {
  disposeObjeto3D, liberarEscenaCompletaGPU, addContactShadow, cargarDioramaEscenarioGLB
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
import { crearTexturaNieblaDarkSouls } from "./materialesPBR.js";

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
      mtShortcutGateRef = null;
    }

    export function actualizarVisualPuertaSala3(room = getCurrentRoom()) {
      if (!state.roomFogGateMesh || !state.roomFogGateMesh.userData) return;
      const u = state.roomFogGateMesh.userData;
      const unlocked = Boolean(room && room.room2Cleared);
      const lockedInside = Boolean(room && room.fogGateLocked);
      if (u.portcullis) u.portcullis.visible = !unlocked;
      if (u.fogMatFront) {
        // Fase 14B · Bruma translúcida gris-plateada con matiz marfil sutil (sin amarillo opaco)
        u.fogMatFront.color.setHex(unlocked ? 0xd2d6dc : 0x525760);
        u.fogMatFront.opacity = lockedInside ? 0.62 : (unlocked ? 0.56 : 0.36);
      }
      if (u.fogMatGlow) {
        u.fogMatGlow.color.setHex(unlocked ? 0xdfd3b8 : 0x454952);
        u.fogMatGlow.opacity = lockedInside ? 0.28 : (unlocked ? 0.24 : 0.14);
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
        const cSlabDark = new THREE.Color(0x232630);
        const cSlabMid = new THREE.Color(0x323645);
        const cAvenue = new THREE.Color(0x3f4454);
        for (let i = 0; i < posArr.count; i++) {
          const vx = posArr.getX(i), vz = posArr.getZ(i);
          const vy = getTerrainHeight3D(vx, vz);
          posArr.setY(i, vy);
          const checker = ((Math.floor(vx * 0.25) + Math.floor(vz * 0.25)) & 1) ? 0.22 : 0.0;
          tmpC.copy(cSlabDark).lerp(cSlabMid, 0.35 + checker);
          if (Math.abs(vx) < 6.5) tmpC.lerp(cAvenue, (1 - Math.abs(vx) / 6.5) * 0.55);
          colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
        }
      } else if (bioma === "isengard") {
        // Fase 15A · Color uniforme de tierra/barro húmedo (elimina el patrón sin+cos que dibujaba manchas negras ovaladas)
        const cMudBase = new THREE.Color(0x3f3730);
        for (let i = 0; i < posArr.count; i++) {
          const vx = posArr.getX(i), vz = posArr.getZ(i);
          posArr.setY(i, getTerrainHeight3D(vx, vz));
          colors[i * 3] = cMudBase.r; colors[i * 3 + 1] = cMudBase.g; colors[i * 3 + 2] = cMudBase.b;
        }
      } else if (bioma === "minas_tirith") {
        const cMarbleBright = new THREE.Color(0xeae5dc);
        const cMarbleWarm = new THREE.Color(0xd1cbc0);
        const cScorch = new THREE.Color(0x968e83);
        for (let i = 0; i < posArr.count; i++) {
          const vx = posArr.getX(i), vz = posArr.getZ(i);
          const vy = getTerrainHeight3D(vx, vz);
          posArr.setY(i, vy);
          const checker = ((Math.floor(vx * 0.3) + Math.floor(vz * 0.3)) & 1) ? 0.16 : 0.0;
          tmpC.copy(cMarbleWarm).lerp(cMarbleBright, 0.48 + checker);
          const scorchN = Math.sin(vx * 0.18) * Math.cos(vz * 0.15);
          if (scorchN > 0.55) tmpC.lerp(cScorch, (scorchN - 0.55) * 0.9);
          colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
        }
      } else if (bioma === "helm") {
        const cWetDark = new THREE.Color(0x28303b);
        const cWetSlate = new THREE.Color(0x434f61);
        const cCauseway = new THREE.Color(0x566478);
        for (let i = 0; i < posArr.count; i++) {
          const vx = posArr.getX(i), vz = posArr.getZ(i);
          const vy = getTerrainHeight3D(vx, vz);
          posArr.setY(i, vy);
          const n = (Math.sin(vx * 0.11 + vz * 0.09) + 1) * 0.5;
          tmpC.copy(cWetDark).lerp(cWetSlate, 0.35 + n * 0.55);
          if (Math.abs(vx) < 5.6) tmpC.lerp(cCauseway, (1 - Math.abs(vx) / 5.6) * 0.6);
          colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
        }
      } else {
        const cObsidian = new THREE.Color(0x140d0c);
        const cBasalt = new THREE.Color(0x2b1915);
        const cEmberShore = new THREE.Color(0x592011);
        for (let i = 0; i < posArr.count; i++) {
          const vx = posArr.getX(i), vz = posArr.getZ(i);
          const vy = getTerrainHeight3D(vx, vz);
          posArr.setY(i, vy);
          if (vy < WATER_Y + 0.18) {
            tmpC.copy(cEmberShore);
          } else {
            const n = (Math.sin(vx * 0.09 + vz * 0.08) + 1) * 0.5;
            tmpC.copy(cObsidian).lerp(cBasalt, n * 0.85);
          }
          colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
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

      // Calzada central conectando Sala 1 -> Sala 2 -> Sala 3 (en Isengard se omite el overlay de tierra con manchas ovaladas; usa el suelo PBR continuo)
      if (bioma === "minas_tirith" || bioma === "helm") {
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
        const lavaMesh = new THREE.Mesh(new THREE.PlaneGeometry(W3 + 60, H3 + 60), lavaPlaneMat);
        lavaMesh.rotation.x = -Math.PI / 2;
        lavaMesh.position.y = WATER_Y;
        lavaMesh.renderOrder = 2;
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

      // Fase 16 · Regla de oro (Visual + Colisión siempre acoplados con el mismo Box3 real)
      const _solidBox3 = new THREE.Box3();
      const crearMuroSolido = (parent, w, h, d, x, y, z, mat, extraCol = {}) => {
        const m = addBox(parent, w, h, d, x, y, z, mat);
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

      // 1. Cierre exterior de SALA 1 (Vanguardia: wz ∈ [33, 73], wx ∈ [-24, 24])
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

      // 2. BARRERA ENTRE SALA 1 Y SALA 2 (wz = 32): Arco + Rastrillo de Hierro forjado (colisión de muro a muro hasta limpiar Sala 1)
      pushCollider3D(-78, 30.3, -4.6, 33.7, 16);
      pushCollider3D(4.6, 30.3, 78, 33.7, 16);
      if (!room || !room.room1Cleared) {
        pushCollider3D(-25.0, 30.8, 25.0, 33.4, 16, { isRoom1Barrier: true });
      }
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
        // Colisionadores sólidos individuales en ambos pilares del arco Sala 1 -> Sala 2 (vano central libre)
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

        // Fase 7B: barrera medieval con barrotes oscuros y brillo rojizo sutil (sustituida por Arch_bars en decorarNivelConProps3D)
        state.roomGate1Mesh = new THREE.Group();
        state.roomGate1Mesh.position.set(0, archY, 32);
        state.roomGate1Mesh.add(buildPortcullisGrate(8.8, archH - 0.3));

        const gate1Sill = new THREE.Mesh(
          new THREE.BoxGeometry(8.8, 0.12, 0.75),
          makeMat(0x2c2e33, 0.58, 0.72, 0x3a2618, 0.22)
        );
        gate1Sill.position.y = 0.06;
        state.roomGate1Mesh.add(gate1Sill);

        state.roomGate1Mesh.visible = !(room && room.room1Cleared);
        grupoEscenario.add(state.roomGate1Mesh);
      }

      // 3. Cierre lateral de SALA 2 (en Minas Tirith se ensancha en +X para el giro 90° de la Escalinata en L)
      const sala2EastWall = bioma === "minas_tirith" ? 38.5 : 27.2;
      pushCollider3D(-38, -26, -27.2, 31.5, 16);
      pushCollider3D(sala2EastWall, -26, sala2EastWall + 10, 31.5, 16);
      for (const side of [-1, 1]) {
        for (let z = -22; z <= 28; z += 5.4) {
          const wx = side < 0 ? -28.6 : (bioma === "minas_tirith" ? 39.2 : 28.6);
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

      // 4. BARRERA ENTRE SALA 2 Y SALA 3 (wz = -26): Puerta de Niebla (en Minas Tirith desplazada al final del giro +X en wx=30, y=4.5)
      const fogGateCX = bioma === "minas_tirith" ? 30.0 : 0.0;
      const fogGateBaseY = bioma === "minas_tirith" ? 4.5 : getTerrainHeight3D(0, -26);
      pushCollider3D(-78, -27.7, fogGateCX - 4.2, -24.3, 17);
      pushCollider3D(fogGateCX + 4.2, -27.7, 78, -24.3, 17);
      if (!room || !room.bossDefeated) {
        pushCollider3D(fogGateCX - 4.4, -26.7, fogGateCX + 4.4, -25.3, 15, { isFogGate: true });
      }
      {
        const gateY = fogGateBaseY;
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
        const pH = isMoria ? 10.2 : 8.2;
        addBox(grupoEscenario, 2.4, pH + 1.6, 3.6, fogGateCX - 5.0, gateY + pH * 0.5 - 0.5, -26, trimMat);
        addBox(grupoEscenario, 2.4, pH + 1.6, 3.6, fogGateCX + 5.0, gateY + pH * 0.5 - 0.5, -26, trimMat);
        // Colisionadores sólidos individuales en ambos pilares del portal de la Arena del Jefe (vano central libre)
        pushCollider3D(fogGateCX - 6.4, -28.0, fogGateCX - 3.7, -24.0, pH + 6.0);
        pushCollider3D(fogGateCX + 3.7, -28.0, fogGateCX + 6.4, -24.0, pH + 6.0);
        addBox(grupoEscenario, 12.6, 1.9, 3.8, fogGateCX, gateY + pH + 0.6, -26, wallMat);
        addBox(grupoEscenario, 8.8, 1.0, 4.0, fogGateCX, gateY + pH + 1.9, -26, trimMat);
        if (isMoria) {
          addBox(grupoEscenario, 13.0, 14, 3.6, fogGateCX, gateY + pH + 8.2, -26, wallMat);
          buildDwarvenBrazier3D(fogGateCX - 5.6, -22.6, 1.1);
          buildDwarvenBrazier3D(fogGateCX + 5.6, -22.6, 2.9);
        } else {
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

      // 5. SALA 3: ARENA DEL JEFE (wz ∈ [-76, -27])
      if (isMoria) {
        pushCollider3D(-34, -77, -23.5, -26.5, 22);
        pushCollider3D(23.5, -77, 34, -26.5, 22);
        pushCollider3D(-26, -84, 26, -75.5, 22);
        for (const side of [-1, 1]) {
          for (let z = -74; z <= -30; z += 5.5) {
            addBox(grupoEscenario, 3.8, 26, 5.8, side * 25.0, 12, z, darkCliffMat);
          }
          const lavaTrench = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 40), lavaGlowMat);
          lavaTrench.position.set(side * 21.2, getTerrainHeight3D(side * 21.2, -52) + 0.05, -52);
          grupoEscenario.add(lavaTrench);
        }
        for (let x = -22; x <= 22; x += 5.5) {
          addBox(grupoEscenario, 5.8, 26, 3.8, x, 12, -76.8, wallMat);
        }
        for (const [bx, bz] of [[-12, -38], [12, -38], [-12, -52], [12, -52], [-12, -66], [12, -66]]) {
          buildDwarvenBrazier3D(bx, bz, bx + bz);
        }
      } else {
        const isMinasTirith = bioma === "minas_tirith";
        const arenaCX = 0, arenaCZ = -51.5, arenaR = 24.2;

        if (isMinasTirith) {
          // Fase 13 · Minas Tirith usa su propia Plaza Superior rectangular elevada (wx ∈ [-12, 38], wz ∈ [-68, -26]) con acceso limpio por (30, -26).
          // Se omite el anillo circular legacy centrado en x=0 que bloqueaba la escalinata, la Puerta de Niebla y la Plaza Superior.
          pushCollider3D(-38, -84, -12.5, -24.0, 30);
          pushCollider3D(38.5, -84, 48, -24.0, 30);
          pushCollider3D(-38, -88, 48, -68.5, 30);
          pushCollider3D(-38, 31.5, -24.0, 76, 30);
          pushCollider3D(24.0, 31.5, 38, 76, 30);
          pushCollider3D(-38, -27.0, -26.8, 33.0, 30);
          pushCollider3D(37.5, -27.0, 48, 33.0, 30);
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

      // Estrado rúnico central de la Arena del Jefe (en Minas Tirith centrado en Plaza del Árbol Blanco 13, -47, y=4.5 para no dejar bloque suelto junto al pilar izquierdo)
      {
        const bmx = bioma === "minas_tirith" ? 13.0 : 0;
        const bmz = bioma === "minas_tirith" ? -47.0 : -51.5;
        const bmy = bioma === "minas_tirith" ? 4.5 : getTerrainHeight3D(bmx, bmz);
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

      // Cierre perimetral lejano de montañas/roca (deja despejado el horizonte norte para ver Orthanc, la Ciudadela o el Ojo de Sauron)
      for (let i = 0; i < 48; i++) {
        const ang = (i / 48) * Math.PI * 2;
        const rx = Math.cos(ang) * (W3 * 0.515 + (i % 3) * 3.2);
        const rz = Math.sin(ang) * (H3 * 0.515 + ((i + 1) % 3) * 3.2);
        if (!isMoria && rz < -78 && Math.abs(rx) < 34) continue;
        const rad = isMoria ? (7.8 + (i % 3) * 1.6) : (5.6 + (i % 4) * 1.35);
        const sy = isMoria ? (2.3 + (i % 3) * 0.45) : (1.1 + (i % 3) * 0.38);
        const rockMat = i % 2 === 0 ? sceneryMat : darkCliffMat;
        const crag = addLowPolyIco(grupoEscenario, rad, rx, rad * sy * 0.42, rz, rockMat, i * 17 + level.id, 1, 0.28, 1.15, sy, 0.95, true);
        crag.rotation.y = i * 0.73;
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
        // --- NIVEL 1: MINAS DE MORIA (Subterráneo oscuro, filas de enormes pilares enanos, cristales y braseros) ---
        const moriaPillarMat = trimMat;
        const moriaBaseMat = wallMat;
        const mithrilCrystalMat = new THREE.MeshStandardMaterial({
          color: 0x74c0fc, roughness: 0.18, metalness: 0.35, emissive: 0x339af0, emissiveIntensity: 1.85, flatShading: true
        });
        const amberCrystalMat = new THREE.MeshStandardMaterial({
          color: 0xffb74d, roughness: 0.2, metalness: 0.25, emissive: 0xff6d00, emissiveIntensity: 1.9, flatShading: true
        });

        const buildMoriaColossusPillar = (px, pz) => {
          const py = getTerrainHeight3D(px, pz);
          addBox(grupoEscenario, 3.2, 1.4, 3.2, px, py + 0.4, pz, moriaBaseMat);
          addBox(grupoEscenario, 2.5, 1.1, 2.5, px, py + 1.45, pz, moriaPillarMat);
          addCyl(grupoEscenario, 1.05, 1.22, 21, px, py + 12.0, pz, moriaPillarMat, 8);
          addBox(grupoEscenario, 2.45, 0.55, 2.45, px, py + 7.5, pz, darkIronMat);
          addBox(grupoEscenario, 2.45, 0.55, 2.45, px, py + 15.0, pz, darkIronMat);
          addCyl(grupoEscenario, 2.4, 1.15, 2.4, px, py + 22.8, pz, moriaBaseMat, 4);
          pushCollider3D(px - 1.55, pz - 1.55, px + 1.55, pz + 1.55, 22);
        };

        for (const pz of [62, 46]) {
          for (const px of [-13.5, 13.5]) buildMoriaColossusPillar(px, pz);
          addBox(grupoEscenario, 52, 1.8, 2.4, 0, 24.4, pz, moriaBaseMat);
        }
        for (const pz of [20, 6, -10]) {
          for (const px of [-20.5, -9.8, 9.8, 20.5]) {
            if (!overlapsStructure3D(px, pz, 0.5)) buildMoriaColossusPillar(px, pz);
          }
          addBox(grupoEscenario, 58, 1.8, 2.5, 0, 24.4, pz, moriaBaseMat);
        }
        for (const pz of [-36, -51.5, -66]) {
          for (const px of [-16.8, 16.8]) buildMoriaColossusPillar(px, pz);
          addBox(grupoEscenario, 52, 1.8, 2.6, 0, 24.4, pz, moriaBaseMat);
        }

        // Fase 16 · Techo subterráneo continuo en Moria (y = 14.5) y cierre total del fondo sobre la Puerta del Balrog (sin cielo exterior)
        const ceilingGeo = new THREE.PlaneGeometry(W3 + 40, H3 + 40, 20, 20);
        ceilingGeo.rotateX(Math.PI / 2);
        const ceilingMesh = new THREE.Mesh(ceilingGeo, darkCliffMat);
        ceilingMesh.position.y = 14.8;
        ceilingMesh.frustumCulled = false;
        grupoEscenario.add(ceilingMesh);
        // Cierre superior opaco tras la Puerta de Niebla del Balrog para impedir ver el cielo
        addBox(grupoEscenario, 64, 16, 4.0, 0, 14.5, -26.5, darkCliffMat);
        addBox(grupoEscenario, 64, 16, 4.0, 0, 14.5, -77.0, darkCliffMat);

        // Fase 16 · Eliminadas las tiras brillantes blancas/amarillas (lavaCracks) del suelo de Sala 1/2 y el foco bajo el pilar

        for (const [bx, bz] of [[-5.5, 62], [5.5, 62], [-5.2, 18], [5.2, 18], [-5.2, -4], [5.2, -4]]) {
          buildDwarvenBrazier3D(bx, bz, bx * 0.7 + bz * 0.3);
        }

        // FASE 8B · MORIA (5 ZONAS CONECTADAS ESTILO DARK SOULS)
        // Zona 2 (Pasadizo de las Minas en L, wz 34..51) con alcoba lateral Oeste (cofre/emboscada de trasgos)
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: 34.5, x2: 0, z2: 50.5, ancho: 8.2, alto: 5.8,
          yBase: 0.25, yFin: 0.25, matMuro: moriaBaseMat, matTecho: darkCliffMat, matViga: moriaPillarMat,
          conTecho: true, conAntorchas: true, abrirLado: { side: -1, fromT: 0.25, toT: 0.72 }
        });
        // Alcoba lateral Oeste en Pasadizo de las Minas (wx -17..-4.5, wz 39..47)
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: -17.5, z1: 43.0, x2: -4.2, z2: 43.0, ancho: 7.4, alto: 5.2,
          yBase: 0.25, yFin: 0.25, matMuro: moriaBaseMat, matTecho: darkCliffMat, matViga: moriaPillarMat,
          conTecho: true, conAntorchas: true
        });
        crearMuroSolido(grupoEscenario, 1.6, 6.2, 9.2, -18.0, 3.0, 43.0, moriaBaseMat);

        // Zona 3 (Sala de los Pilares): estrado central elevado (y = 1.6) con rampa Sur suave
        addBox(grupoEscenario, 12.0, 1.8, 12.0, 0.0, 1.6 - 0.9, 13.0, moriaPillarMat).userData.sinRelieveOrganico = true;
        for (let st = 0; st < 8; st++) {
          const sy = (1.6 * (st + 0.5)) / 8;
          const sz = 25.0 - (st + 0.5) * (6.0 / 8);
          addBox(grupoEscenario, 6.8, sy + 0.2, 0.85, 0.0, sy * 0.5, sz, moriaBaseMat).userData.sinRelieveOrganico = true;
        }

        // Zona 4 (Galería Estrecha descendente hacia la Cámara de Mazarbul / Puente, wz -24..2) — limpia, sin reja falsa ni bloque blanco suelto
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: -24.0, x2: 0, z2: 2.0, ancho: 7.8, alto: 5.6,
          yBase: 0.65, yFin: 1.60, matMuro: moriaBaseMat, matTecho: darkCliffMat, matViga: moriaPillarMat,
          conTecho: true, conAntorchas: true
        });
        // Cierre sólido del flanco Este y Oeste de la galería previa al Balrog (visual + colisión acoplados)
        crearMuroSolido(grupoEscenario, 2.4, 15.0, 29.0, 24.8, 7.2, -12.0, moriaBaseMat, { h3D: 16 });
        crearMuroSolido(grupoEscenario, 2.4, 15.0, 29.0, -24.8, 7.2, -12.0, moriaBaseMat, { h3D: 16 });

        let cs = 4421;
        const crand = () => { cs = (cs * 9301 + 49297) % 233280; return cs / 233280; };
        for (let i = 0; i < 18; i++) {
          const side = i % 2 === 0 ? -1 : 1;
          const rz = -22 + crand() * 90;
          const maxW = rz > 33 ? 21.5 : 24.5;
          const rx = side * (maxW - 1.5 - crand() * 2.5);
          if (overlapsStructure3D(rx, rz, 0.8)) continue;
          const ry = getTerrainHeight3D(rx, rz);
          crearRocaSolida(grupoEscenario, 1.0 + crand() * 0.7, rx, ry + 0.35, rz, darkCliffMat, i * 19, 1, 0.28, 1.2, 0.75, 1.0, true);
          const cMat = i % 3 === 0 ? amberCrystalMat : mithrilCrystalMat;
          for (let k = 0; k < 3; k++) {
            const shard = addLowPolyIco(grupoEscenario, 0.34 + crand() * 0.2, rx + (k - 1) * 0.38, ry + 0.82 + k * 0.14, rz, cMat, i * 31 + k, 0, 0.18, 0.5, 2.1, 0.5);
            shard.rotation.set((crand() - 0.5) * 0.4, crand() * Math.PI, (crand() - 0.5) * 0.4);
          }
        }
      } else if (bioma === "isengard") {
        // --- NIVEL 2: ISENGARD (Barro oscuro, fosos con resplandor de forja, andamiajes industriales y Torre Negra de Orthanc al fondo) ---
        const orthanc = new THREE.Group();
        orthanc.position.set(0, 0, -118);
        addCyl(orthanc, 7.6, 11.8, 36, 0, 18, 0, obsidianMat, 8);
        addCyl(orthanc, 5.4, 7.8, 34, 0, 52, 0, obsidianMat, 8);
        addCyl(orthanc, 4.4, 5.5, 22, 0, 79, 0, obsidianMat, 8);
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + Math.PI / 4;
          const fx = Math.cos(ang), fz = Math.sin(ang);
          const fin = addBox(orthanc, 1.5, 84, 5.8, fx * 5.8, 42, fz * 5.8, obsidianMat);
          fin.rotation.y = -ang + Math.PI / 2;
          const spire = addCyl(orthanc, 0.08, 1.45, 16, fx * 3.6, 97, fz * 3.6, obsidianMat, 4);
          spire.rotation.y = -ang;
        }
        addBox(orthanc, 1.6, 4.8, 1.6, 0, 48, 6.2, lavaGlowMat);
        grupoEscenario.add(orthanc);

        const buildForgePit3D = (fx, fz, pw = 6.2, pd = 8.4, phase = 0) => {
          const fy = getTerrainHeight3D(fx, fz);
          const pit = new THREE.Group();
          pit.position.set(fx, fy, fz);
          addBox(pit, pw + 0.8, 0.55, pd + 0.8, 0, 0.12, 0, darkIronMat);
          addBox(pit, pw, 0.16, pd, 0, 0.34, 0, lavaGlowMat);
          for (let g = -2; g <= 2; g++) {
            addBox(pit, pw + 0.4, 0.14, 0.24, 0, 0.46, g * (pd * 0.19), darkIronMat);
          }
          for (const sx of [-pw * 0.48, pw * 0.48]) {
            addCyl(pit, 0.16, 0.20, 4.6, sx, 2.3, -pd * 0.35, woodPlankMat, 6);
          }
          addBox(pit, pw + 1.2, 0.28, 0.34, 0, 4.5, -pd * 0.35, woodPlankMat);
          grupoEscenario.add(pit);
          pushCollider3D(fx - pw * 0.52, fz - pd * 0.52, fx + pw * 0.52, fz + pd * 0.52, 1.4);
          addBiomePointLight(fx, fy + 1.6, fz, 0xff5912, 6.8, 32, phase);
        };

        for (const [fx, fz, pw, pd, ph] of [
          [-14.0, 52.0, 5.2, 6.8, 0.4], [14.0, 52.0, 5.2, 6.8, 1.9],
          [-21.0, 21.0, 4.2, 5.6, 0.8], [16.5, 15.0, 5.4, 7.0, 2.4],
          [-22.2, -3.5, 3.6, 5.0, 1.5], [21.5, 4.0, 3.8, 5.2, 3.1]
        ]) {
          if (!overlapsStructure3D(fx, fz, 0.5)) buildForgePit3D(fx, fz, pw, pd, ph);
        }

        const stumpMat = new THREE.MeshStandardMaterial({ color: 0x2b2018, roughness: 0.94, flatShading: true });
        for (const [sx, sz] of [[-18, 63], [19, 57], [-11, 39], [11, 39], [-21, 7], [21, 3], [-20, -18], [20, -19]]) {
          const sy = getTerrainHeight3D(sx, sz);
          addCyl(grupoEscenario, 0.48, 0.68, 1.05, sx, sy + 0.45, sz, stumpMat, 7);
        }

        // FASE 8B · ISENGARD (5 ZONAS CONECTADAS ESTILO DARK SOULS)
        // Zona 2 (Pasadizo de las Forjas, wz 34..50): corredor techado industrial con braseros y giro a la izquierda
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: 34.5, x2: 0, z2: 49.5, ancho: 8.4, alto: 5.5,
          yBase: 0.30, yFin: 0.30, matMuro: wallMat, matTecho: obsidianMat, matViga: darkIronMat,
          conTecho: true, conAntorchas: true, abrirLado: { side: -1, fromT: 0.22, toT: 0.75 }
        });
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: -18.0, z1: 42.0, x2: -4.2, z2: 42.0, ancho: 7.4, alto: 5.2,
          yBase: 0.30, yFin: 0.30, matMuro: wallMat, matTecho: obsidianMat, matViga: darkIronMat,
          conTecho: true, conAntorchas: true
        });
        addBox(grupoEscenario, 1.4, 5.6, 8.8, -18.5, 2.8, 42.0, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(-19.5, 37.6, -17.6, 46.4, 6.0);

        // Zona 3 (Foso de Guerra): terraza elevada Oeste (y = 2.2) para arqueros Uruk-hai con rampa Sur
        addBox(grupoEscenario, 9.5, 2.4, 14.0, -16.2, 2.2 - 1.2, 13.0, wallMat).userData.sinRelieveOrganico = true;
        for (let st = 0; st < 8; st++) {
          const sy = (2.2 * (st + 0.5)) / 8;
          const sz = 27.0 - (st + 0.5) * (7.0 / 8);
          addBox(grupoEscenario, 5.8, sy + 0.25, 0.95, -16.2, sy * 0.5, sz, trimMat).userData.sinRelieveOrganico = true;
        }

        // Zona 4 (Trinchera de Orthanc, wz -24..1): pasillo estrecho con vigas y emboscada lateral Este
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: -24.0, x2: 0, z2: 1.5, ancho: 8.0, alto: 5.4,
          yBase: 0.30, yFin: 0.30, matMuro: wallMat, matTecho: obsidianMat, matViga: darkIronMat,
          conTecho: true, conAntorchas: true, abrirLado: { side: 1, fromT: 0.28, toT: 0.68 }
        });
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 4.0, z1: -11.5, x2: 16.5, z2: -11.5, ancho: 7.4, alto: 5.0,
          yBase: 0.30, yFin: 0.30, matMuro: wallMat, matTecho: obsidianMat, matViga: darkIronMat,
          conTecho: true, conAntorchas: true
        });
        addBox(grupoEscenario, 1.4, 5.4, 8.8, 17.0, 2.7, -11.5, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(16.2, -16.0, 18.0, -7.0, 6.0);
        // Fase 9D · Mamparos laterales en wz = -14 dejando el vano del atajo Oeste (wx = -14.8) entre Trinchera y Foso de Guerra
        addBox(grupoEscenario, 9.2, 6.6, 2.2, 22.1, 3.0, -14.0, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(17.5, -15.3, 26.8, -12.7, 8.0);
        addBox(grupoEscenario, 9.2, 6.6, 2.2, -22.1, 3.0, -14.0, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(-26.8, -15.3, -17.5, -12.7, 8.0);
        addBox(grupoEscenario, 7.5, 6.6, 2.2, -8.35, 3.0, -14.0, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(-12.1, -15.3, -4.5, -12.7, 8.0);
      } else if (bioma === "minas_tirith") {
        // --- NIVEL 3: MINAS TIRITH (Paso 1: Diorama visual GLB de fondo + respaldo geométrico temporal) ---
        // Respaldo geométrico ligero visible mientras descarga modelos/Minas_Tirith.glb (o si fallase)
        const citadelFallback = new THREE.Group();
        citadelFallback.name = "minas_tirith_fallback_citadel";
        citadelFallback.position.set(0, 0, -124);
        addCyl(citadelFallback, 26, 34, 24, 0, 12, 0, wallMat, 12);
        addCyl(citadelFallback, 18, 23, 22, 0, 34, -4, trimMat, 12);
        const prow = addBox(citadelFallback, 8, 48, 36, 0, 24, 14, wallMat);
        prow.rotation.x = -0.12;
        addCyl(citadelFallback, 2.6, 3.4, 34, 0, 62, -6, wallMat, 10);
        addCyl(citadelFallback, 0.2, 2.8, 9, 0, 83, -6, trimMat, 10);
        grupoEscenario.add(citadelFallback);

        // Carga bajo demanda del diorama real (132k triángulos, solo visual, sin colisión física directa).
        // Al salir del Nivel 3, vaciarGrupoEscenario() invoca disposeObjeto3D() sobre todo grupoEscenario
        // liberando geometrías, materiales y texturas de la GPU; si el jugador cambió de nivel durante la
        // descarga, se libera al instante con liberarEscenaCompletaGPU().
        const tokenDioramaActual = dioramaLoadToken;
        cargarDioramaEscenarioGLB("minas_tirith_diorama").then((res) => {
          if (!res || !res.root) return;
          if (tokenDioramaActual !== dioramaLoadToken || state.activeBiomeType !== "minas_tirith") {
            liberarEscenaCompletaGPU(res.root);
            return;
          }
          if (citadelFallback.parent === grupoEscenario) {
            grupoEscenario.remove(citadelFallback);
            disposeObjeto3D(citadelFallback);
          }
          grupoEscenario.add(res.root);
        });

        // =====================================================================
        // FASE 8A · REDISEÑO PILOTO DE MINAS TIRITH (3 ZONAS CON GIROS EN L Y DESNIVELES REALES)
        // - Zona 1 (Puerta Baja, y=0): patio + terraza lateral elevada Oeste (y=2.4) con escalera lateral
        // - Zona 2 (Escalinata en L, y=0->2.2->4.5): Tramo 1 (-Z) -> Rellano (y=2.2) -> Giro 90° +X -> Pasarela (y=4.5)
        // - Zona 3 (Plaza Superior del Árbol Blanco, y=4.5): combate contra El Rey Brujo de Angmar
        // =====================================================================
        const mtMarbleMat = wallMat;
        const mtTrimMat = trimMat;
        const addStone = (w, h, d, x, y, z, mat = mtMarbleMat) => {
          const m = addBox(grupoEscenario, w, h, d, x, y, z, mat);
          m.castShadow = false;
          m.receiveShadow = true;
          return m;
        };

        // Helper para construir escalinatas visuales de piedra blanca con barandillas/almenas laterales
        const buildStoneStaircase = ({ minX, maxX, minZ, maxZ, yStart, yEnd, axis, steps = 12, wallSides = [-1, 1] }) => {
          const wTotal = maxX - minX, dTotal = maxZ - minZ;
          const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
          for (let i = 0; i < steps; i++) {
            const t = (i + 0.5) / steps;
            const sy = yStart + (yEnd - yStart) * t;
            const hBlock = Math.max(0.25, sy + 0.3);
            if (axis === "z") {
              const stepD = dTotal / steps;
              const sz = minZ + (i + 0.5) * stepD;
              addStone(wTotal, hBlock, stepD + 0.08, cx, sy - hBlock * 0.5, sz, i % 2 === 0 ? mtMarbleMat : mtTrimMat);
            } else {
              const stepW = wTotal / steps;
              const sx = minX + (i + 0.5) * stepW;
              addStone(stepW + 0.08, hBlock, dTotal, sx, sy - hBlock * 0.5, cz, i % 2 === 0 ? mtMarbleMat : mtTrimMat);
            }
          }
          // Barandillas / almenas laterales siguiendo la pendiente
          for (const side of wallSides) {
            for (let k = 0; k < 5; k++) {
              const t = (k + 0.5) / 5;
              const sy = yStart + (yEnd - yStart) * t;
              const hWall = sy + 1.15;
              if (axis === "z") {
                const segD = dTotal / 5;
                const wx = side < 0 ? (minX - 0.45) : (maxX + 0.45);
                const wz = minZ + (k + 0.5) * segD;
                addStone(0.85, hWall, segD + 0.1, wx, hWall * 0.5 - 0.1, wz, mtTrimMat);
              } else {
                const segW = wTotal / 5;
                const wx = minX + (k + 0.5) * segW;
                const wz = side < 0 ? (minZ - 0.45) : (maxZ + 0.45);
                addStone(segW + 0.1, hWall, 0.85, wx, hWall * 0.5 - 0.1, wz, mtTrimMat);
              }
            }
          }
        };

        // ZONA 1: Terraza Lateral Elevada Oeste (y = 2.4) + Escalera Lateral — parapetos no saltables (>= 2.2m + colisionador alto)
        addStone(11.0, 2.55, 14.0, -17.0, 2.4 - 1.34, 47.0, mtMarbleMat);
        addStone(11.4, 0.24, 14.4, -17.0, 2.4 - 0.12, 47.0, mtTrimMat);
        buildStoneStaircase({ minX: -20.0, maxX: -14.0, minZ: 54.0, maxZ: 61.5, yStart: 2.4, yEnd: 0.0, axis: "z", steps: 10 });
        crearMuroSolido(grupoEscenario, 11.4, 2.3, 0.9, -17.0, 2.4 + 1.15, 39.75, mtTrimMat, { h3D: 12.0 });
        crearMuroSolido(grupoEscenario, 0.9, 2.4, 14.6, -22.8, 2.4 + 1.2, 47.0, mtMarbleMat, { h3D: 12.0 });

        // ZONA 2 (Fase 10A + 14A): Pasadizo de la Primera Muralla (abertura amplia hacia la alcoba Este, sin rendija estrecha)
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: 34.5, x2: 0, z2: 49.5, ancho: 8.4, alto: 5.8,
          yBase: 0.0, yFin: 0.0, matMuro: mtMarbleMat, matTecho: mtTrimMat, matViga: mtTrimMat,
          conTecho: true, conAntorchas: true, abrirLado: { side: 1, fromT: 0.16, toT: 0.80 }
        });
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 4.2, z1: 42.0, x2: 17.5, z2: 42.0, ancho: 7.4, alto: 5.4,
          yBase: 0.0, yFin: 0.0, matMuro: mtMarbleMat, matTecho: mtTrimMat, matViga: mtTrimMat,
          conTecho: true, conAntorchas: true
        });
        addStone(1.4, 5.8, 8.8, 18.0, 2.9, 42.0, mtMarbleMat).userData.sinRelieveOrganico = true;
        pushCollider3D(17.2, 37.6, 19.0, 46.4, 6.2);

        // ZONA 3: Gran Escalinata en L de la Ciudad Blanca (y = 0 -> 2.2 -> 4.5)
        // Tramo 1: gran escalinata ancha hacia -Z (wz 24 -> 10, y 0 -> 2.2)
        buildStoneStaircase({ minX: -7.0, maxX: 7.0, minZ: 10.0, maxZ: 24.0, yStart: 2.2, yEnd: 0.0, axis: "z", steps: 12 });
        pushCollider3D(-8.0, 10.0, -7.1, 24.0, 3.8);
        pushCollider3D(7.1, 10.0, 8.0, 24.0, 3.8);

        // Rellano de Combate Central (y = 2.2, wx ∈ [-10.5, 9.5], wz ∈ [-6.0, 10.0]) — sin caras coplanares
        addStone(20.0, 2.35, 16.0, -0.5, 2.2 - 1.24, 2.0, mtMarbleMat);
        addStone(20.4, 0.24, 16.4, -0.5, 2.2 - 0.12, 2.0, mtTrimMat);
        // Almenas en el borde Norte del rellano (bordes Sur y Oeste abiertos para poder saltar abajo)
        addStone(20.4, 1.35, 0.9, -0.5, 2.2 + 0.68, -6.25, mtTrimMat);
        pushCollider3D(-10.8, -6.7, 9.8, -5.7, 4.2);

        // Tramo 2: GIRO 90° hacia la derecha (+X, wx 9.5 -> 23.5, y 2.2 -> 4.5; deja hueco Norte en wx 12.5..19.5 para la rampa del atajo)
        buildStoneStaircase({ minX: 9.5, maxX: 23.5, minZ: -5.0, maxZ: 7.0, yStart: 2.2, yEnd: 4.5, axis: "x", steps: 12, wallSides: [1] });
        pushCollider3D(9.5, 7.1, 23.5, 7.9, 5.8);

        // ZONA 4 (Fase 10A + 13): Galería de los Reyes (pasarela superior techada y=4.5 + rampa/descansillo del atajo sin z-fighting)
        addStone(13.0, 4.65, 35.4, 30.0, 4.5 - 2.40, -8.75, mtMarbleMat);
        addStone(13.4, 0.24, 35.8, 30.0, 4.5 - 0.12, -8.75, mtTrimMat);
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 30.0, z1: -24.0, x2: 30.0, z2: -6.0, ancho: 9.2, alto: 5.8,
          yBase: 4.54, yFin: 4.54, matMuro: mtMarbleMat, matTecho: mtTrimMat, matViga: mtTrimMat,
          conTecho: true, conAntorchas: true, abrirLado: { side: -1, fromT: 0.05, toT: 0.48 }
        });
        // Rampa y descansillo del atajo conectando Galería de los Reyes (y=4.5) con el rellano de la hoguera (y=2.2)
        buildStoneStaircase({ minX: 12.5, maxX: 19.5, minZ: -16.0, maxZ: -5.0, yStart: 4.5, yEnd: 2.55, axis: "z", steps: 10 });
        addStone(11.4, 4.65, 7.9, 18.25, 4.5 - 2.42, -20.0, mtMarbleMat);
        addStone(11.8, 0.24, 8.2, 18.25, 4.5 - 0.14, -20.0, mtTrimMat);
        // Fase 16 · Eliminada la reja falsa de Minas Tirith y sus muros laterales: paso limpio desde la rampa de conexión hasta la Galería de los Reyes
        // Fase 15A · Flanco izquierdo (Oeste) de Sala 2 en Minas Tirith: Columnata de la Ciudad Blanca, muro almenado y puesto de guardia
        crearMuroSolido(grupoEscenario, 1.8, 7.2, 48.0, -25.8, 3.4, 2.0, mtMarbleMat, { h3D: 14.0 });
        for (let cz = -20; cz <= 24; cz += 4.4) {
          addStone(1.9, 1.2, 2.2, -25.8, 7.5, cz, mtTrimMat);
        }
        // Columnata blanca con arcos y dintel continuo en wx = -14.5 (wz -2..22)
        for (const cz of [22.0, 14.0, 6.0, -2.0]) {
          addStone(1.5, 5.8, 1.5, -14.5, 2.9, cz, mtMarbleMat);
          addStone(1.9, 0.4, 1.9, -14.5, 0.2, cz, mtTrimMat);
          pushCollider3D(-15.3, cz - 0.8, -13.7, cz + 0.8, 6.2);
        }
        addStone(1.7, 1.1, 26.5, -14.5, 6.2, 10.0, mtTrimMat);
        // Muretes bajos de cobertura del puesto de guardia Oeste (wx = -19.5, wz = 14.0)
        addStone(4.2, 1.35, 0.9, -19.5, 0.68, 18.8, mtTrimMat);
        pushCollider3D(-21.7, 18.2, -17.3, 19.4, 1.6);
        addStone(4.2, 1.35, 0.9, -19.5, 0.68, 9.2, mtTrimMat);
        pushCollider3D(-21.7, 8.6, -17.3, 9.8, 1.6);
        // Parapeto Sur de la pasarela (borde Oeste abierto para poder saltar al nivel inferior)
        addStone(13.4, 1.35, 0.9, 30.0, 4.5 + 0.68, 9.15, mtTrimMat);
        pushCollider3D(23.3, 8.6, 36.8, 9.6, 6.2);

        // ZONA 5: Plaza Superior del Árbol Blanco (y = 4.5, wx ∈ [-12, 38], wz ∈ [-68, -26]) — desplazada -0.02 en borde Sur para 0 z-fighting
        addStone(50.0, 4.65, 42.0, 13.0, 4.5 - 2.40, -47.06, mtMarbleMat);
        addStone(50.4, 0.26, 42.4, 13.0, 4.5 - 0.13, -47.06, mtTrimMat);
        // Almenas perimetrales altas no saltables de la Plaza Superior (visual + colisión acoplados)
        crearMuroSolido(grupoEscenario, 50.8, 2.4, 1.2, 13.0, 4.5 + 1.2, -68.2, mtTrimMat, { h3D: 16.0 });
        crearMuroSolido(grupoEscenario, 1.2, 2.4, 42.4, -12.2, 4.5 + 1.2, -47.0, mtTrimMat, { h3D: 16.0 });
        crearMuroSolido(grupoEscenario, 1.2, 2.4, 42.4, 38.2, 4.5 + 1.2, -47.0, mtTrimMat, { h3D: 16.0 });

        // Llamas realistas en braseros de la Plaza Superior (0 conos amarillos)
        for (const [bx, bz] of [[24.5, -22.5], [35.5, -22.5], [5.0, -39.0], [21.0, -39.0]]) {
          addCyl(grupoEscenario, 0.55, 0.38, 1.0, bx, 4.5 + 0.5, bz, mtTrimMat, 8).castShadow = false;
          crearLlamaYChispas3D(grupoEscenario, bx, 4.5 + 1.02, bz, 0.95);
        }

        // Anillo central y pilares tácticos en la Plaza Superior del Árbol Blanco (13, -47, y=4.5)
        {
          const arenaCX = 13.0, arenaCZ = -47.0, arenaY = 4.5;
          const ringOuter = new THREE.Mesh(new THREE.RingGeometry(8.6, 13.8, 36), mtTrimMat);
          ringOuter.rotation.x = -Math.PI / 2;
          ringOuter.position.set(arenaCX, arenaY + 0.04, arenaCZ);
          ringOuter.receiveShadow = true;
          ringOuter.castShadow = false;
          grupoEscenario.add(ringOuter);

          const arenaPillars = [
            { x: arenaCX - 9.5, z: arenaCZ + 9.0, h: 4.4, broken: false },
            { x: arenaCX + 9.5, z: arenaCZ + 9.0, h: 3.4, broken: true  },
            { x: arenaCX - 9.5, z: arenaCZ - 9.0, h: 3.6, broken: true  },
            { x: arenaCX + 9.5, z: arenaCZ - 9.0, h: 4.4, broken: false }
          ];
          for (const ap of arenaPillars) {
            addStone(1.9, ap.h, 1.9, ap.x, arenaY + ap.h * 0.5, ap.z, mtMarbleMat);
            addStone(2.2, 0.35, 2.2, ap.x, arenaY + 0.18, ap.z, mtTrimMat);
            pushCollider3D(ap.x - 1.05, ap.z - 1.05, ap.x + 1.05, ap.z + 1.05, ap.h + 5.0);
          }

          // Silueta del Árbol Blanco de Gondor en el extremo Norte de la Plaza Superior
          const treeGrp = new THREE.Group();
          treeGrp.position.set(arenaCX, arenaY, -64.0);
          const treeMat = makeMat(0xe8edf5, 0.35, 0.1, 0xd8e6ff, 0.45);
          addCyl(treeGrp, 0.45, 0.72, 4.2, 0, 2.1, 0, treeMat, 8);
          for (let b = 0; b < 5; b++) {
            const ang = (b / 5) * Math.PI * 2;
            const br = addCyl(treeGrp, 0.12, 0.28, 3.2, Math.cos(ang) * 1.1, 4.4, Math.sin(ang) * 1.1, treeMat, 6);
            br.rotation.z = -Math.cos(ang) * 0.65;
            br.rotation.x = Math.sin(ang) * 0.65;
          }
          grupoEscenario.add(treeGrp);
        }

        // Legacy placeholder block replaced by Fase 8A:
        if (false) {
          const arenaCX = 0, arenaCZ = -51.5;
          const arenaY = getTerrainHeight3D(arenaCX, arenaCZ);

          // 1) Anillo central de losas/mármol más oscuro que enmarca la zona de combate
          const ringOuter = new THREE.Mesh(new THREE.RingGeometry(8.6, 13.8, 36), mtTrimMat);
          ringOuter.rotation.x = -Math.PI / 2;
          ringOuter.position.set(arenaCX, arenaY + 0.035, arenaCZ);
          ringOuter.receiveShadow = true;
          ringOuter.castShadow = false;
          grupoEscenario.add(ringOuter);

          const ringTrim = new THREE.Mesh(new THREE.RingGeometry(8.2, 8.65, 36), trimMat);
          ringTrim.rotation.x = -Math.PI / 2;
          ringTrim.position.set(arenaCX, arenaY + 0.042, arenaCZ);
          ringTrim.castShadow = false;
          grupoEscenario.add(ringTrim);

          const ringInner = new THREE.Mesh(new THREE.RingGeometry(3.4, 4.1, 32), mtTrimMat);
          ringInner.rotation.x = -Math.PI / 2;
          ringInner.position.set(arenaCX, arenaY + 0.038, arenaCZ);
          ringInner.castShadow = false;
          grupoEscenario.add(ringInner);

          // 2) 4 pilares/ruinas tácticos de mármol desgastado en anillo intermedio (cobertura real sin bloquear cámara)
          const arenaPillars = [
            { x: -9.5, z: -42.5, h: 4.4, broken: false },
            { x:  9.5, z: -42.5, h: 3.4, broken: true  },
            { x: -9.5, z: -60.5, h: 3.6, broken: true  },
            { x:  9.5, z: -60.5, h: 4.5, broken: false }
          ];
          for (let i = 0; i < arenaPillars.length; i++) {
            const p = arenaPillars[i];
            const py = getTerrainHeight3D(p.x, p.z);
            const pGrp = new THREE.Group();
            pGrp.position.set(p.x, py, p.z);

            // Basa ancha de piedra oscura + fuste octogonal de mármol desgastado
            addBox(pGrp, 2.35, 0.72, 2.35, 0, 0.36, 0, rampStoneMat).castShadow = false;
            addCyl(pGrp, 0.72, 0.86, p.h, 0, 0.72 + p.h * 0.5, 0, coverWallMat, 8).castShadow = false;
            if (!p.broken) {
              addBox(pGrp, 2.15, 0.48, 2.15, 0, 0.72 + p.h + 0.22, 0, trimMat).castShadow = false;
            } else {
              // Remate quebrado + bloque caído decorativo al pie (sin estorbar movimiento)
              const topBreak = addLowPolyIco(pGrp, 0.76, 0, 0.72 + p.h, 0, coverWallMat, i * 17 + 3, 1, 0.3, 1.0, 0.55, 1.0, false);
              topBreak.castShadow = false;
            }
            grupoEscenario.add(pGrp);
            pushCollider3D(p.x - 1.18, p.z - 1.18, p.x + 1.18, p.z + 1.18, p.h + 1.2);
          }

          // 3) Árbol Blanco de Gondor (silueta low-poly seca con brillo emisivo sutil) al fondo Norte de la arena
          const treeX = 0, treeZ = -69.5;
          const treeY = getTerrainHeight3D(treeX, treeZ);
          const whiteTreeMat = new THREE.MeshStandardMaterial({
            color: 0xeaf0f7,
            emissive: 0xcbe2ff,
            emissiveIntensity: 0.42,
            roughness: 0.55,
            metalness: 0.08,
            flatShading: true
          });
          const treeGrp = new THREE.Group();
          treeGrp.position.set(treeX, treeY, treeZ);

          // Fuente/pedestal circular de la Ciudadela
          addCyl(treeGrp, 3.4, 3.7, 0.55, 0, 0.28, 0, rampStoneMat, 14).castShadow = false;
          addCyl(treeGrp, 2.9, 3.1, 0.35, 0, 0.62, 0, trimMat, 14).castShadow = false;

          // Tronco y ramas ascendentes low-poly
          addCyl(treeGrp, 0.32, 0.58, 3.6, 0, 2.3, 0, whiteTreeMat, 7).castShadow = false;
          const branches = [
            { x: -0.95, y: 4.5, z:  0.15, h: 2.8, r1: 0.08, r2: 0.24, rx:  0.12, rz:  0.58 },
            { x:  0.92, y: 4.6, z: -0.10, h: 2.9, r1: 0.08, r2: 0.24, rx: -0.10, rz: -0.55 },
            { x:  0.10, y: 4.9, z:  0.85, h: 2.5, r1: 0.07, r2: 0.20, rx:  0.52, rz: -0.12 },
            { x: -0.18, y: 4.8, z: -0.82, h: 2.6, r1: 0.07, r2: 0.20, rx: -0.48, rz:  0.16 },
            { x:  0.00, y: 5.5, z:  0.00, h: 2.4, r1: 0.05, r2: 0.16, rx:  0.04, rz:  0.05 },
            { x: -1.75, y: 5.7, z:  0.25, h: 1.7, r1: 0.04, r2: 0.10, rx:  0.15, rz:  0.72 },
            { x:  1.72, y: 5.8, z: -0.20, h: 1.8, r1: 0.04, r2: 0.10, rx: -0.12, rz: -0.68 }
          ];
          for (const b of branches) {
            const br = addCyl(treeGrp, b.r1, b.r2, b.h, b.x, b.y, b.z, whiteTreeMat, 6);
            br.rotation.set(b.rx, 0, b.rz);
            br.castShadow = false;
          }
          grupoEscenario.add(treeGrp);
          pushCollider3D(treeX - 2.6, treeZ - 2.6, treeX + 2.6, treeZ + 2.6, 6.0);

          // 4) Estandartes rasgados de Gondor flanqueando el Árbol Blanco y la entrada de la Arena (0 PointLight)
          for (const [bx, bz, rotY] of [
            [-5.6, -68.2, 0.22], [5.6, -68.2, -0.22],
            [-6.4, -31.8, Math.PI - 0.15], [6.4, -31.8, Math.PI + 0.15]
          ]) {
            addGondorBanner(bx, bz, rotY);
          }

          // 5) Cierre visual de Sala 1/3 (Paso 5) + Arquitectura densa estilo Dark Souls (Bloque B)
          // Calzada continua sin z-fighting desde la Gracia hacia el arco de Sala 2
          {
            const roadGeo = new THREE.PlaneGeometry(7.0, 26.0, 2, 10);
            roadGeo.rotateX(-Math.PI / 2);
            const rPos = roadGeo.attributes.position;
            for (let i = 0; i < rPos.count; i++) {
              const wx = rPos.getX(i);
              const wz = rPos.getZ(i) + 47.0;
              rPos.setY(i, getTerrainHeight3D(wx, wz) + 0.035);
            }
            roadGeo.computeVertexNormals();
            const roadMesh = new THREE.Mesh(roadGeo, rampStoneMat);
            roadMesh.position.set(0, 0, 47.0);
            roadMesh.receiveShadow = true;
            roadMesh.castShadow = false;
            grupoEscenario.add(roadMesh);
          }

          // 3 arcos/pórticos monumentales cruzando la calzada, la Rampa Sur y el Patio Este (sensación de ciudadela cerrada)
          const buildCitadelOverpassArch = (cx, cz, spanW, archH) => {
            const baseY = getTerrainHeight3D(cx, cz);
            const half = spanW * 0.5;
            addStaticStoneBox(1.8, archH + 1.2, 2.2, cx - half, baseY + archH * 0.5, cz, coverWallMat);
            addStaticStoneBox(1.8, archH + 1.2, 2.2, cx + half, baseY + archH * 0.5, cz, coverWallMat);
            addStaticStoneBox(spanW + 2.4, 1.45, 2.4, cx, baseY + archH + 0.7, cz, wallMat);
            addStaticStoneBox(spanW + 2.8, 0.45, 2.6, cx, baseY + archH + 1.6, cz, trimMat);
            for (let m = -half + 1.2; m <= half - 1.2; m += 3.0) {
              addStaticStoneBox(1.3, 0.9, 2.2, cx + m, baseY + archH + 2.2, cz, coverWallMat);
            }
          };
          buildCitadelOverpassArch(0, 47.5, 11.4, 7.6);       // Pórtico sobre calzada de Sala 1
          buildCitadelOverpassArch(-15.2, 21.5, 17.6, 6.8);   // Pórtico enmarcando la Rampa Sur hacia la Terraza Alta
          buildCitadelOverpassArch(12.2, 2.0, 12.6, 7.2);     // Pórtico sobre la ruta baja del Patio Este

          // Contrafuertes / columnas adosadas a los muros laterales + grupos ligeros de cajas de madera y escombros en esquinas
          for (const side of [-1, 1]) {
            for (const bz of [66, 54, 42, 22, 8, -6, -18]) {
              const bx = side * (bz > 32 ? 23.6 : 26.2);
              const by = getTerrainHeight3D(bx, bz);
              addStaticStoneBox(1.5, 7.2, 1.8, bx, by + 3.2, bz, coverWallMat);
              addStaticStoneBox(1.8, 0.5, 2.0, bx, by + 6.9, bz, trimMat);
            }
          }
          const clutterSpots = [
            [-21.2, 68.5], [21.0, 68.0], [-21.5, 36.5], [21.5, 36.5],
            [23.5, 25.0], [23.8, -19.5], [-23.8, 12.5], [-23.5, -10.5]
          ];
          for (let i = 0; i < clutterSpots.length; i++) {
            const [cx, cz] = clutterSpots[i];
            const cy = getTerrainHeight3D(cx, cz);
            addStaticStoneBox(1.25, 1.15, 1.25, cx, cy + 0.56, cz, woodPlankMat);
            addStaticStoneBox(0.95, 0.90, 0.95, cx + (i % 2 === 0 ? 1.15 : -1.15), cy + 0.44, cz + 0.55, woodPlankMat);
            addLowPolyIco(grupoEscenario, 0.78, cx + (i % 2 === 0 ? -0.9 : 0.9), cy + 0.28, cz - 0.8, rampStoneMat, i * 29 + 11, 1, 0.28, 1.3, 0.52, 1.15, false);
          }

          for (const [bx, bz, rotY] of [
            [-5.4, 52.5, 0.18], [5.4, 52.5, -0.18],
            [-5.4, 41.5, 0.12], [5.4, 41.5, -0.12],
            [-21.0, 64.0, 0.65], [21.0, 64.0, -0.65]
          ]) {
            addGondorBanner(bx, bz, rotY);
          }
          // Brasero emisivo + escombros bajos cerrando el antiguo claro lateral derecho (wx = 9.5, wz = 61)
          const r1y = getTerrainHeight3D(9.2, 60.5);
          addCyl(grupoEscenario, 0.58, 0.40, 1.05, 9.2, r1y + 0.52, 60.5, rampStoneMat, 8).castShadow = false;
          addCyl(grupoEscenario, 0.08, 0.42, 0.95, 9.2, r1y + 1.40, 60.5, outerFlameMat, 7).castShadow = false;
          addCyl(grupoEscenario, 0.04, 0.22, 0.65, 9.2, r1y + 1.30, 60.5, innerFlameMat, 6).castShadow = false;
          addLowPolyIco(grupoEscenario, 0.95, 11.4, getTerrainHeight3D(11.4, 62.2) + 0.35, 62.2, coverWallMat, 77, 1, 0.28, 1.35, 0.55, 1.15, false);
        }

        const buildRuinedMarbleArch = (ax, az, rotY = 0, broken = false) => {
          if (overlapsStructure3D(ax, az, 0.9)) return;
          const ay = getTerrainHeight3D(ax, az);
          const aGrp = new THREE.Group();
          aGrp.position.set(ax, ay, az);
          aGrp.rotation.y = rotY;
          addCyl(aGrp, 0.58, 0.68, 5.4, -2.4, 2.6, 0, wallMat, 10).castShadow = false;
          addCyl(aGrp, 0.58, 0.68, broken ? 3.1 : 5.4, 2.4, broken ? 1.45 : 2.6, 0, wallMat, 10).castShadow = false;
          if (!broken) {
            addBox(aGrp, 6.2, 1.15, 1.35, 0, 5.6, 0, trimMat).castShadow = false;
          } else {
            const lintel = addBox(aGrp, 3.4, 1.0, 1.3, -1.3, 5.4, 0, trimMat);
            lintel.rotation.z = -0.18;
            lintel.castShadow = false;
            const fallen = addCyl(aGrp, 0.52, 0.55, 2.5, 3.2, 0.48, 0.7, wallMat, 8);
            fallen.rotation.set(0.2, 0.4, Math.PI / 2 - 0.1);
            fallen.castShadow = false;
          }
          grupoEscenario.add(aGrp);
          pushCollider3D(ax - 3.0, az - 0.85, ax - 1.7, az + 0.85, 5.5);
          pushCollider3D(ax + 1.7, az - 0.85, ax + 3.0, az + 0.85, 4.0);
        };

        // Fase 13 + 14A · Arcos decorativos solo en Puerta Baja (sin bloque junto a las rocas de la Gran Escalinata)
        for (const [ax, az, ry, brk] of [
          [-13.5, 53.0, 0.15, true], [13.5, 50.0, -0.18, false]
        ]) {
          buildRuinedMarbleArch(ax, az, ry, brk);
        }

        // Focos de fuego de asedio (Fase 12 + 14A: 0 conos naranjas/amarillos y fuera de la Gran Escalinata)
        const siegeFires = [
          [-8.5, 47.0], [8.5, 55.0],
          [14.5, 13.0], [-18.5, 2.0], [17.5, -8.5]
        ];
        for (let i = 0; i < siegeFires.length; i++) {
          const [fx, fz] = siegeFires[i];
          const fy = getTerrainHeight3D(fx, fz);
          addLowPolyIco(grupoEscenario, 0.95, fx, fy + 0.3, fz, wallMat, i * 19 + 5, 1, 0.22, 1.3, 0.55, 1.1, false);
          for (let l = 0; l < 3; l++) {
            const beam = addBox(grupoEscenario, 0.24, 0.22, 1.9, fx, fy + 0.45, fz, woodPlankMat);
            beam.rotation.set(0.22, l * 1.05, 0.15);
            beam.castShadow = false;
          }
          addCyl(grupoEscenario, 0.52, 0.38, 0.12, fx, fy + 0.52, fz, lavaGlowMat, 8);
          crearLlamaYChispas3D(grupoEscenario, fx, fy + 0.54, fz, 1.05);
          pushCollider3D(fx - 1.0, fz - 1.0, fx + 1.0, fz + 1.0, 1.8);
        }
      } else if (bioma === "helm") {
        // --- NIVEL 4: ABISMO DE HELM (Noche de tormenta, lluvia ligera, relámpagos y murallas grises con UV equilibrado) ---
        if (wallMat.map) { wallMat.map.repeat.set(2, 2); }
        if (trimMat.map) { trimMat.map.repeat.set(2, 2); }
        const hornburg = new THREE.Group();
        hornburg.position.set(0, 0, -114);
        addBox(hornburg, 68, 22, 10, 0, 11, 0, wallMat);
        for (let m = -30; m <= 30; m += 5) {
          addBox(hornburg, 2.6, 3.2, 3.0, m, 23.4, 3.8, trimMat);
        }
        addCyl(hornburg, 5.2, 6.4, 48, 0, 24, -4, wallMat, 12);
        addCyl(hornburg, 6.0, 5.4, 4.2, 0, 49, -4, trimMat, 12);
        grupoEscenario.add(hornburg);

        for (const side of [-1, 1]) {
          for (let z = -20; z <= 68; z += 6.5) {
            const wy = getTerrainHeight3D(side * 26, z);
            addBox(grupoEscenario, 1.8, 1.9, 2.4, side * (z > 33 ? 23.8 : 27.0), wy + 6.4, z, trimMat);
          }
          for (const lz of [18, -4, -17]) {
            const lx = side * 24.6;
            const ly = getTerrainHeight3D(lx, lz);
            const ladder = new THREE.Group();
            ladder.position.set(lx, ly, lz);
            ladder.rotation.z = side * 0.24;
            addCyl(ladder, 0.09, 0.11, 8.8, 0, 4.2, -0.45, woodPlankMat, 6);
            addCyl(ladder, 0.09, 0.11, 8.8, 0, 4.2, 0.45, woodPlankMat, 6);
            for (let r = 1; r <= 8; r++) {
              addBox(ladder, 0.12, 0.10, 0.96, 0, r * 0.98, 0, woodPlankMat);
            }
            grupoEscenario.add(ladder);
          }
        }

        // Fase 14A · Almenas solo en patios abiertos (sin bloque blanco sobre la Reja de las Cavernas ni el paso al Patio de Cuernavilla)
        for (const [wx, wz, rotY] of [
          [-13.0, 51.0, 0.1], [13.0, 51.0, -0.1],
          [-13.5, 21.0, 0.18], [13.5, 19.0, -0.18],
          [14.0, 2.0, -0.05]
        ]) {
          if (overlapsStructure3D(wx, wz, 0.9)) continue;
          const wy = getTerrainHeight3D(wx, wz);
          const batt = new THREE.Group();
          batt.position.set(wx, wy, wz);
          batt.rotation.y = rotY;
          addBox(batt, 5.2, 2.1, 1.1, 0, 0.9, 0, wallMat);
          addBox(batt, 1.5, 0.9, 1.2, -1.7, 2.35, 0, trimMat);
          addBox(batt, 1.5, 0.9, 1.2, 1.7, 2.35, 0, trimMat);
          grupoEscenario.add(batt);
          pushCollider3D(wx - 2.6, wz - 0.75, wx + 2.6, wz + 0.75, 2.6);
        }

        for (const [tx, tz] of [[-6.5, 62], [6.5, 62], [-6.0, 20], [6.0, 12], [-6.0, -4], [6.0, -15]]) {
          buildStandingTorch3D(tx, tz, tx + tz, 0xff9e44);
        }

        // FASE 10A · ABISMO DE HELM (5 ZONAS CON VERTICALIDAD, TÚNEL DE LA POTERNA, ADARVE ELEVADO Y ATAJO)
        // Zona 2: Túnel de la Poterna (roca húmeda + vigas de madera + desvío lateral Oeste con cofre)
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: 34.5, x2: 0, z2: 49.5, ancho: 8.2, alto: 5.4,
          yBase: 0.25, yFin: 0.25, matMuro: wallMat, matTecho: darkCliffMat, matViga: woodPlankMat,
          conTecho: true, conAntorchas: true, abrirLado: { side: -1, fromT: 0.25, toT: 0.72 }
        });
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: -17.5, z1: 42.0, x2: -4.1, z2: 42.0, ancho: 7.4, alto: 5.0,
          yBase: 0.25, yFin: 0.25, matMuro: wallMat, matTecho: darkCliffMat, matViga: woodPlankMat,
          conTecho: true, conAntorchas: true
        });
        addBox(grupoEscenario, 1.4, 5.6, 8.8, -18.0, 2.8, 42.0, darkCliffMat).userData.sinRelieveOrganico = true;
        pushCollider3D(-19.0, 37.6, -17.2, 46.4, 6.0);

        // Zona 3: Adarve del Muro (torreón/adarve Oeste y=2.4 + pasarela central y=1.6 con rampas Sur y Este)
        addBox(grupoEscenario, 10.5, 2.6, 16.0, -16.25, 2.4 - 1.3, 12.0, wallMat).userData.sinRelieveOrganico = true;
        addBox(grupoEscenario, 17.0, 1.8, 9.0, -2.5, 1.6 - 0.9, 12.5, trimMat).userData.sinRelieveOrganico = true;
        for (let st = 0; st < 8; st++) {
          const sy = 0.25 + (2.15 * (st + 0.5)) / 8;
          const sz = 27.5 - (st + 0.5) * (7.5 / 8);
          addBox(grupoEscenario, 6.5, sy + 0.2, 1.0, -16.25, sy * 0.5, sz, trimMat).userData.sinRelieveOrganico = true;
        }
        for (let st = 0; st < 7; st++) {
          const sy = 1.6 - (1.35 * (st + 0.5)) / 7;
          const sx = 6.0 + (st + 0.5) * (6.5 / 7);
          addBox(grupoEscenario, 1.0, sy + 0.2, 7.0, sx, sy * 0.5, 12.5, trimMat).userData.sinRelieveOrganico = true;
        }

        // Zona 4: Pasaje de las Cavernas Centelleantes (corredor en L + mamparos de cierre dejando el atajo Oeste en wx = -14.8, wz = -14)
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: -24.0, x2: 0, z2: 1.5, ancho: 7.8, alto: 5.4,
          yBase: 0.25, yFin: 0.25, matMuro: wallMat, matTecho: darkCliffMat, matViga: woodPlankMat,
          conTecho: true, conAntorchas: true, abrirLado: { side: 1, fromT: 0.26, toT: 0.68 }
        });
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 3.9, z1: -11.5, x2: 16.5, z2: -11.5, ancho: 7.2, alto: 5.0,
          yBase: 0.25, yFin: 0.25, matMuro: wallMat, matTecho: darkCliffMat, matViga: woodPlankMat,
          conTecho: true, conAntorchas: true
        });
        addBox(grupoEscenario, 1.4, 5.4, 8.8, 17.0, 2.7, -11.5, darkCliffMat).userData.sinRelieveOrganico = true;
        pushCollider3D(16.2, -16.0, 18.0, -7.0, 6.0);
        addBox(grupoEscenario, 9.2, 6.6, 2.2, 22.1, 3.0, -14.0, wallMat).userData.sinRelieveOrganico = true;
        pushCollider3D(17.5, -15.3, 26.8, -12.7, 8.0);
        addBox(grupoEscenario, 9.2, 6.6, 2.2, -22.1, 3.0, -14.0, wallMat).userData.sinRelieveOrganico = true;
        pushCollider3D(-26.8, -15.3, -17.5, -12.7, 8.0);
        addBox(grupoEscenario, 7.5, 6.6, 2.2, -8.35, 3.0, -14.0, wallMat).userData.sinRelieveOrganico = true;
        pushCollider3D(-12.1, -15.3, -4.5, -12.7, 8.0);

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
        // --- NIVEL 5: MORDOR (Suelo volcánico negro, lava brillante, cielo rojo y el Ojo de Sauron sobre Barad-dûr en el horizonte) ---
        state.eyeOfSauronGroup = new THREE.Group();
        state.eyeOfSauronGroup.position.set(0, 0, -132);
        addCyl(state.eyeOfSauronGroup, 14, 22, 34, 0, 17, 0, obsidianMat, 8);
        addCyl(state.eyeOfSauronGroup, 9.5, 13.5, 30, 0, 48, 0, obsidianMat, 8);
        addCyl(state.eyeOfSauronGroup, 5.2, 8.8, 22, 0, 72, 0, obsidianMat, 8);
        const leftHorn = addCyl(state.eyeOfSauronGroup, 0.3, 2.2, 19, -5.4, 89, 0, obsidianMat, 6);
        leftHorn.rotation.z = 0.18;
        const rightHorn = addCyl(state.eyeOfSauronGroup, 0.3, 2.2, 19, 5.4, 89, 0, obsidianMat, 6);
        rightHorn.rotation.z = -0.18;

        const eyePivot = new THREE.Group();
        eyePivot.position.set(0, 92, 1.5);
        const outerEyeGlow = new THREE.Mesh(
          new THREE.SphereGeometry(5.6, 20, 16),
          new THREE.MeshBasicMaterial({ color: 0xff2a00, transparent: true, opacity: 0.45, fog: false })
        );
        outerEyeGlow.scale.set(1.45, 0.78, 0.45);
        eyePivot.add(outerEyeGlow);

        const fieryIris = new THREE.Mesh(
          new THREE.SphereGeometry(3.9, 20, 16),
          new THREE.MeshBasicMaterial({ color: 0xff8800, fog: false })
        );
        fieryIris.scale.set(1.42, 0.72, 0.52);
        eyePivot.add(fieryIris);

        const innerCore = new THREE.Mesh(
          new THREE.SphereGeometry(2.6, 16, 14),
          new THREE.MeshBasicMaterial({ color: 0xffe066, fog: false })
        );
        innerCore.scale.set(1.25, 0.66, 0.58);
        eyePivot.add(innerCore);

        const slitPupil = new THREE.Mesh(
          new THREE.BoxGeometry(0.62, 4.3, 3.6),
          new THREE.MeshBasicMaterial({ color: 0x050202, fog: false })
        );
        eyePivot.add(slitPupil);

        const gazeBeam = new THREE.Mesh(
          new THREE.ConeGeometry(9.5, 95, 16, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0xff3b00,
            transparent: true,
            opacity: 0.14,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthWrite: false,
            fog: false
          })
        );
        gazeBeam.rotation.x = Math.PI / 2 + 0.42;
        gazeBeam.position.set(0, -18, 42);
        eyePivot.add(gazeBeam);

        state.eyeOfSauronGroup.add(eyePivot);
        state.eyeOfSauronGroup.userData = { eyePivot, outerEyeGlow };
        grupoEscenario.add(state.eyeOfSauronGroup);

        let ms = 6311;
        const mrand = () => { ms = (ms * 9301 + 49297) % 233280; return ms / 233280; };
        for (let i = 0; i < 22; i++) {
          const mx = (mrand() - 0.5) * 46, mz = -22 + mrand() * 88;
          if (Math.abs(mx) < 6.8 || (mz > 33 && Math.abs(mx) > 20) || overlapsStructure3D(mx, mz, 1.1)) continue;
          const my = getTerrainHeight3D(mx, mz);
          if (my < WATER_Y + 0.12) continue;
          addLowPolyIco(grupoEscenario, 1.1 + mrand() * 0.85, mx, my + 0.45, mz, obsidianMat, i * 17, 1, 0.28, 0.85, 1.9, 0.85, true);
          if (i % 2 === 0) addLowPolyIco(grupoEscenario, 0.46, mx + 0.55, my + 0.65, mz, lavaGlowMat, i * 29, 0, 0.2, 0.5, 1.8, 0.5);
        }

        for (const [lx, lz, ang, len] of [
          [-8.0, 50, 0.2, 11], [8.0, 44, -0.18, 11],
          [-8.5, 8, -0.15, 13], [8.5, -5, 0.17, 13],
          [-10.0, -16, 0.12, 10], [10.0, -16, -0.12, 10]
        ]) {
          const ly = getTerrainHeight3D(lx, lz);
          const crack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.10, len), lavaGlowMat);
          crack.position.set(lx, ly + 0.04, lz);
          crack.rotation.y = ang;
          grupoEscenario.add(crack);
        }

        for (let i = 0; i < campBonfire3D.length; i++) {
          const bp = campBonfire3D[i], by = getTerrainHeight3D(bp.x, bp.z);
          addCyl(grupoEscenario, 0.75, 0.48, 0.65, bp.x, by + 0.32, bp.z, obsidianMat, 8);
          addCyl(grupoEscenario, 0.60, 0.44, 0.10, bp.x, by + 0.64, bp.z, lavaGlowMat, 8);
          crearLlamaYChispas3D(grupoEscenario, bp.x, by + 0.62, bp.z, 1.15);
        }

        // FASE 10A · MORDOR (5 ZONAS VOLCÁNICAS: DESFILADERO, PUENTE SOBRE LA LAVA, CORREDOR DE BARAD-DÛR Y ATAJO)
        // Zona 2: Desfiladero de Ceniza (basalto/obsidiana + braseros + alcoba lateral Este con cofre)
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: 34.5, x2: 0, z2: 49.5, ancho: 8.4, alto: 5.8,
          yBase: 0.25, yFin: 0.25, matMuro: wallMat, matTecho: obsidianMat, matViga: darkIronMat,
          conTecho: true, conAntorchas: true, abrirLado: { side: 1, fromT: 0.24, toT: 0.72 }
        });
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 4.2, z1: 42.0, x2: 17.5, z2: 42.0, ancho: 7.4, alto: 5.2,
          yBase: 0.25, yFin: 0.25, matMuro: wallMat, matTecho: obsidianMat, matViga: darkIronMat,
          conTecho: true, conAntorchas: true
        });
        addBox(grupoEscenario, 1.4, 5.6, 8.8, 18.0, 2.8, 42.0, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(17.2, 37.6, 19.0, 46.4, 6.0);

        // Zona 3: Puente sobre la Lava (plataforma elevada de obsidiana y=1.9 + rampa Sur + barandillas/colisiones perimetrales anti-lava)
        addBox(grupoEscenario, 15.0, 2.2, 14.0, 0.0, 1.9 - 1.1, 13.0, obsidianMat).userData.sinRelieveOrganico = true;
        // Barandillas de obsidiana y colisionadores firmes en todo el perímetro del puente, rampa Sur y enlace Norte para impedir caminar sobre la lava
        for (const side of [-1, 1]) {
          addBox(grupoEscenario, 0.9, 1.35, 14.4, side * 7.85, 1.9 + 0.65, 13.0, obsidianMat).userData.sinRelieveOrganico = true;
          pushCollider3D(side < 0 ? -9.2 : 7.35, 5.6, side < 0 ? -7.35 : 9.2, 20.4, 8.0);
          addBox(grupoEscenario, 0.8, 1.25, 7.2, side * 4.85, 1.1 + 0.55, 23.5, obsidianMat).userData.sinRelieveOrganico = true;
          pushCollider3D(side < 0 ? -6.2 : 4.45, 19.8, side < 0 ? -4.45 : 6.2, 27.2, 7.0);
          // Cierre Norte del puente enlazando con Corredor de Barad-dûr (wx ±4.5..7.5 en wz = 5.8)
          addBox(grupoEscenario, 3.6, 1.35, 0.9, side * 6.0, 1.9 + 0.65, 5.8, obsidianMat).userData.sinRelieveOrganico = true;
          pushCollider3D(side < 0 ? -8.0 : 4.2, 5.0, side < 0 ? -4.2 : 8.0, 6.6, 8.0);
        }
        for (let st = 0; st < 8; st++) {
          const sy = 0.25 + (1.65 * (st + 0.5)) / 8;
          const sz = 27.0 - (st + 0.5) * (7.0 / 8);
          addBox(grupoEscenario, 9.0, sy + 0.2, 0.95, 0.0, sy * 0.5, sz, wallMat).userData.sinRelieveOrganico = true;
        }

        // Zona 4: Corredor de Barad-dûr (pasadizo ascendente oscuro + mamparos volcánicos con atajo Este en wx = 14.8, wz = -14)
        crearPasadizo3D(grupoEscenario, pushCollider3D, {
          x1: 0, z1: -24.0, x2: 0, z2: 2.0, ancho: 8.0, alto: 6.0,
          yBase: 1.9, yFin: 2.4, matMuro: wallMat, matTecho: obsidianMat, matViga: darkIronMat,
          conTecho: true, conAntorchas: true
        });
        addBox(grupoEscenario, 21.8, 7.0, 2.2, -15.7, 3.2, -14.0, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(-26.8, -15.3, -4.6, -12.7, 8.0);
        addBox(grupoEscenario, 7.5, 7.0, 2.2, 8.35, 3.2, -14.0, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(4.5, -15.3, 12.1, -12.7, 8.0);
        addBox(grupoEscenario, 9.2, 7.0, 2.2, 22.1, 3.2, -14.0, obsidianMat).userData.sinRelieveOrganico = true;
        pushCollider3D(17.5, -15.3, 26.8, -12.7, 8.0);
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

