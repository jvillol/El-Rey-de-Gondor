import * as THREE from "three";
import { CONFIG } from "./datos.js";
import { state, aragorn, S, getCurrentRoom, getBowMaxCharge } from "./estado.js";
import {
  to3DX, to3DZ, WATER_Y, getTerrainHeight3D, getTerrainHeight2D,
  scene, camera, camState, ambientLight, hemiLight, dirLight, fillLight, heroLight,
  skyGroup, ambCount, ambPositions, ambPhases, ambGeo, ambParticles,
  sharedWaterBumpTex, sharedFogGateTex, torchLights, campBonfire3D, aragornMesh, grupoEscenario
} from "./escena.js";
import { isSprintHeld } from "./controles.js";
import { activarImpactoEnemigo, desactivarImpactoEnemigo, marcarActivoCompartido, clavarPiesEnSuelo } from "./modelosLoader.js";

const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
// Fase 7A: Raycaster anti-clipping de cámara con caché ligera de mallas oclusoras (muros, columnas, props grandes)
const _camRaycaster = new THREE.Raycaster();
const _camRayOrigin = new THREE.Vector3();
const _camRayDir = new THREE.Vector3();
const _camOccluderBox = new THREE.Box3();
let _camOccluderMeshes = [];
let _camOccluderToken = -1;
let _camOccluderChildCount = -1;

function obtenerMallasOclusorasCamara() {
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
    _camOccluderBox.setFromObject(n);
    const h = _camOccluderBox.max.y - _camOccluderBox.min.y;
    if (h >= 1.75) lista.push(n);
  });
  _camOccluderMeshes = lista;
  return _camOccluderMeshes;
}

// =========================================================================
// FASE 3 · TEXTURAS PBR (Color + NormalGL + Roughness), ATMÓSFERA ÉPICA Y FUEGO REAL
// =========================================================================
const pbrTexLoader = new THREE.TextureLoader();
const pbrMaterialCache = {};
const PBR_BIOMA_RUTAS = {
  moria: {
    suelo:    { base: "texturas/Moria/suelo/Rock030_1K-JPG", rep: [28, 28], tint: 0xd0d6e3, rough: 0.86, norm: 2.65 },
    muros:    { base: "texturas/Moria/muros/Rock022_1K-JPG", rep: [4, 3],   tint: 0x9aa2b2, rough: 0.90, norm: 2.85 },
    gravilla: { base: "texturas/Moria/suelo/Rock030_1K-JPG", rep: [16, 20], tint: 0x7c8494, rough: 0.96, norm: 2.75 },
    roca:     { base: "texturas/Moria/muros/Rock022_1K-JPG", rep: [2, 2],   tint: 0x8a92a3, rough: 0.92, norm: 2.95 }
  },
  isengard: {
    suelo:    { base: "texturas/Isengard/suelo/Ground042_1K-JPG", rep: [28, 28], tint: 0xd6c8ba, rough: 0.88, norm: 2.65 },
    muros:    { base: "texturas/Isengard/muros/Rock031_1K-JPG",   rep: [4, 3],   tint: 0x96929c, rough: 0.90, norm: 2.85 },
    gravilla: { base: "texturas/Isengard/suelo/Ground042_1K-JPG", rep: [16, 20], tint: 0x87786c, rough: 0.96, norm: 2.75 },
    roca:     { base: "texturas/Isengard/muros/Rock031_1K-JPG",   rep: [2, 2],   tint: 0x85818a, rough: 0.92, norm: 2.95 }
  },
  minas_tirith: {
    suelo:    { base: "texturas/Minas/suelo/Tiles141_1K-JPG",        rep: [28, 28], tint: 0xbcc0c9, rough: 0.78, norm: 2.35 },
    muros:    { base: "texturas/Minas/muros/PavingStones046_1K-JPG", rep: [4, 2],   tint: 0xa2a6b0, rough: 0.85, norm: 2.55 },
    gravilla: { base: "texturas/Minas/muros/PavingStones046_1K-JPG", rep: [10, 16], tint: 0x7c818c, rough: 0.95, norm: 2.65 },
    roca:     { base: "texturas/Minas/muros/PavingStones046_1K-JPG", rep: [2, 2],   tint: 0x878c96, rough: 0.92, norm: 2.80 }
  },
  helm: {
    suelo:    { base: "texturas/Abismo/suelo/Rock012_1K-JPG", rep: [28, 28], tint: 0xc8d4e6, rough: 0.68, norm: 2.65 },
    muros:    { base: "texturas/Abismo/muros/Tiles086_1K-JPG", rep: [4, 2],  tint: 0xa4b0c2, rough: 0.72, norm: 2.75 },
    gravilla: { base: "texturas/Abismo/suelo/Rock012_1K-JPG", rep: [16, 20], tint: 0x7d8a9e, rough: 0.90, norm: 2.75 },
    roca:     { base: "texturas/Abismo/suelo/Rock012_1K-JPG", rep: [2, 2],   tint: 0x8896ab, rough: 0.88, norm: 2.95 }
  },
  mordor: {
    suelo:    { base: "texturas/Mordor/suelo/Lava001_1K-JPG",   rep: [24, 24], tint: 0xd98a6e, rough: 0.86, norm: 2.70 },
    muros:    { base: "texturas/Mordor/muros/Bricks075B_1K-JPG", rep: [4, 3],  tint: 0x997066, rough: 0.91, norm: 2.85 },
    gravilla: { base: "texturas/Mordor/muros/Bricks075B_1K-JPG", rep: [14, 18], tint: 0x735249, rough: 0.96, norm: 2.75 },
    roca:     { base: "texturas/Mordor/muros/Bricks075B_1K-JPG", rep: [2, 2],   tint: 0x6b473e, rough: 0.93, norm: 2.95 }
  }
};

// Fase 6 Fix: relieve orgánico visible en vértices (modo "suelo" = ondulaciones suaves en Y; modo "muro" = salientes/entrantes perpendiculares)
export function aplicarRelieveOrganicoMalla(mesh, amplitud = 0.30, freq = 0.58, modo = "muro") {
  if (!mesh || !mesh.geometry || !mesh.geometry.attributes || !mesh.geometry.attributes.position) return mesh;
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const ox = mesh.position ? mesh.position.x : 0;
  const oz = mesh.position ? mesh.position.z : 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const wx = x + ox, wz = z + oz;
    const n1 = Math.sin(wx * freq + wz * freq * 1.15 + y * 0.85) * Math.cos(wz * freq * 0.85 - wx * 0.45);
    const n2 = Math.sin(wx * freq * 2.1 - y * 1.4 + wz * 1.3) * 0.45;
    const d = (n1 + n2) * amplitud;
    if (modo === "suelo") {
      pos.setY(i, y + d);
    } else {
      pos.setXYZ(i, x + d, y, z + d * 0.92);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return mesh;
}

// Fase 6: roca/peñasco low-poly deformado con material PBR de roca (castShadow = false, matrixAutoUpdate = false -> 60 FPS)
export function crearRocaPBR(bioma, { x = 0, y = 0, z = 0, radio = 1.6, sx = 1.2, sy = 0.85, sz = 1.1, rotY = 0, semilla = 1 } = {}) {
  const geo = new THREE.DodecahedronGeometry(radio, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const disp = 1.0 + 0.22 * Math.sin(vx * 1.7 + semilla) * Math.cos(vy * 2.1 - semilla * 0.7) + 0.12 * Math.sin(vz * 2.3 + semilla * 1.4);
    pos.setXYZ(i, vx * disp * sx, vy * disp * sy, vz * disp * sz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const mat = obtenerMaterialPBRBioma(bioma, "roca");
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  m.castShadow = false;
  m.receiveShadow = true;
  m.frustumCulled = true;
  m.updateMatrixWorld(true);
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  return m;
}

// Fase 6: franja orgánica de camino/gravilla que sigue getTerrainHeight3D con bordes ondulados y material PBR "gravilla"
export function crearFranjaCaminoGravilla(bioma, xCenter, width, zMin, zMax, segsZ = 14) {
  const len = zMax - zMin;
  const zMid = (zMin + zMax) * 0.5;
  const geo = new THREE.PlaneGeometry(width, len, 4, segsZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    const wz = lz + zMid;
    const edgeWave = Math.sin(wz * 0.28 + xCenter) * 0.55;
    const wx = lx + xCenter + edgeWave;
    pos.setXYZ(i, lx + edgeWave, getTerrainHeight3D(wx, wz) + 0.032, lz);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  const mat = obtenerMaterialPBRBioma(bioma, "gravilla").clone();
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -1;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(xCenter, 0, zMid);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = true;
  mesh.updateMatrixWorld(true);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

function cargarMapaPBR(url, rx, ry, esColor) {
  const tex = pbrTexLoader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = esColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.userData = { sharedAsset: true };
  return tex;
}

export function obtenerMaterialPBRBioma(bioma, tipo = "suelo", repOverride = null) {
  const cfgBioma = PBR_BIOMA_RUTAS[bioma] || PBR_BIOMA_RUTAS.minas_tirith;
  const cfg = cfgBioma[tipo] || cfgBioma.suelo;
  const rx = repOverride ? repOverride[0] : cfg.rep[0];
  const ry = repOverride ? repOverride[1] : cfg.rep[1];
  const cacheKey = `${bioma}_${tipo}_${rx}x${ry}`;
  if (pbrMaterialCache[cacheKey]) return pbrMaterialCache[cacheKey];

  const map = cargarMapaPBR(`${cfg.base}_Color.jpg`, rx, ry, true);
  const normalMap = cargarMapaPBR(`${cfg.base}_NormalGL.jpg`, rx, ry, false);
  const roughnessMap = cargarMapaPBR(`${cfg.base}_Roughness.jpg`, rx, ry, false);

  const mat = new THREE.MeshStandardMaterial({
    color: cfg.tint,
    map,
    normalMap,
    normalScale: new THREE.Vector2(cfg.norm, cfg.norm),
    roughnessMap,
    bumpMap: roughnessMap, // Micro-relieve adicional de respaldo sobre el roughnessMap lineal
    bumpScale: 0.12,
    roughness: cfg.rough,
    metalness: bioma === "helm" ? 0.12 : 0.06,
    vertexColors: tipo === "suelo"
  });
  marcarActivoCompartido(mat);
  pbrMaterialCache[cacheKey] = mat;
  return mat;
}

// Aplica materiales PBR reales (Color + NormalGL + Roughness), subdivisiones reales en muros, relieve orgánico
// y sustituye cualquier cono amarillo primitivo de braseros/antorchas por llamas/chispas 3D en TODOS los niveles.
export function aplicarMaterialesPBRAlEscenario(bioma, grupoEsc) {
  if (!grupoEsc || !PBR_BIOMA_RUTAS[bioma]) return;
  const matSuelo = obtenerMaterialPBRBioma(bioma, "suelo");
  const matColumna = obtenerMaterialPBRBioma(bioma, "muros", [2, 3]);
  const matRampa = obtenerMaterialPBRBioma(bioma, "muros", [4, 4]);
  const matRoca = obtenerMaterialPBRBioma(bioma, "roca", [2, 2]);
  const conosLlamaAReemplazar = [];
  const _wPos = new THREE.Vector3();

  grupoEsc.updateMatrixWorld(true);
  grupoEsc.traverse((n) => {
    if (!n.isMesh || !n.material) return;
    let p = n;
    while (p) {
      if (p.userData && p.userData.isVisualBackdropOnly) return;
      p = p.parent;
    }
    const m = n.material;
    const geoType = n.geometry ? n.geometry.type : "";

    // Fase 7B: detecta cualquier cono o cilindro cónico amarillo/naranja primitivo de braseros/antorchas y lo sustituye por llama/chispas 3D
    const esCilindroConico = geoType === "CylinderGeometry" && n.geometry.parameters &&
      (n.geometry.parameters.radiusTop || 0) < (n.geometry.parameters.radiusBottom || 0) * 0.45 &&
      (n.geometry.parameters.height || 0) <= 2.4;
    if ((geoType === "ConeGeometry" || esCilindroConico) && n.geometry !== FLAME_OUTER_GEO && n.geometry !== FLAME_INNER_GEO) {
      const col = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.25 ? m.emissive : m.color;
      if (col && col.r > 0.65 && col.g > 0.28 && col.b < 0.45) {
        n.getWorldPosition(_wPos);
        const hCono = (n.geometry.parameters && n.geometry.parameters.height) || 0.9;
        conosLlamaAReemplazar.push({ mesh: n, x: _wPos.x, y: _wPos.y - hCono * 0.42, z: _wPos.z, sc: Math.max(0.65, Math.min(1.25, hCono * 0.85)) });
        return;
      }
    }

    if (m.transparent || m.isMeshBasicMaterial) return;
    if (m.emissiveIntensity && m.emissiveIntensity > 0.6) return;

    if (geoType === "PlaneGeometry" && m.vertexColors) {
      // Suelo principal subdividido en TODOS los niveles: material PBR + ondulación orgánica sutil
      n.material = matSuelo;
      if (!n.userData._relieveAplicado) {
        n.userData._relieveAplicado = true;
        aplicarRelieveOrganicoMalla(n, 0.06, 0.34, "suelo");
      }
    } else if (geoType === "PlaneGeometry" && m.polygonOffset) {
      n.material = matRampa;
    } else if (geoType === "IcosahedronGeometry" || geoType === "DodecahedronGeometry") {
      // Peñascos y muros rocosos low-poly (Isengard, Mordor, rocas de todos los biomas) con material PBR rocoso
      n.material = matRoca;
    } else if (geoType === "CylinderGeometry" && n.geometry.parameters && n.geometry.parameters.height >= 2.0) {
      n.material = matColumna;
    } else if (geoType === "BoxGeometry" && n.geometry.parameters && n.geometry.parameters.height >= 0.15) {
      // Excluye cajas rompibles (roomCrateMeshes) para conservar su textura de madera
      if (state.roomCrateMeshes && state.roomCrateMeshes.includes(n)) return;
      const gp = n.geometry.parameters;
      const pw = gp.width || 0, ph = gp.height || 0, pd = gp.depth || 0;
      if (pw >= 0.6 || pd >= 0.6) {
        const repU = Math.max(1, Math.round(Math.max(pw, pd) / 3.2));
        const repV = Math.max(1, Math.round(Math.max(ph, 0.8) / 3.0));
        // Plataformas, escalones y rampas (ej. Nivel 2 Isengard) reciben el material PBR de piedra del bioma
        n.material = obtenerMaterialPBRBioma(bioma, "muros", [repU, repV]);
        // Subdivide realmente los muros exteriores/grandes y aplica salientes/entrantes orgánicos
        if (!n.userData._relieveAplicado && ph >= 2.8 && Math.max(pw, pd) >= 2.2) {
          n.userData._relieveAplicado = true;
          const sx = Math.max(2, Math.min(8, Math.round(pw / 1.6)));
          const sy = Math.max(2, Math.min(8, Math.round(ph / 1.7)));
          const sz = Math.max(2, Math.min(8, Math.round(pd / 1.6)));
          const oldGeo = n.geometry;
          n.geometry = new THREE.BoxGeometry(pw, ph, pd, sx, sy, sz);
          if (oldGeo && !oldGeo.userData?.sharedAsset) oldGeo.dispose();
          aplicarRelieveOrganicoMalla(n, bioma === "minas_tirith" ? 0.28 : 0.42, 0.56, "muro");
        }
      }
    }
  });

  // Oculta los conos amarillos primitivos y coloca un único emisor de llama/chispas 3D por brasero/antorcha
  const focosCreados = [];
  for (const c of conosLlamaAReemplazar) {
    c.mesh.visible = false;
    const duplicado = focosCreados.some((f) => Math.hypot(f.x - c.x, f.z - c.z) < 0.75);
    if (!duplicado) {
      focosCreados.push(c);
      crearLlamaYChispas3D(grupoEsc, c.x, c.y, c.z, c.sc);
    }
  }
}

// Fase 7B: atmósfera e iluminación épica con mayor legibilidad en Moria (1), Isengard (2), Helm (4) y Mordor (5)
export function aplicarAtmosferaEpicaNivel(bioma) {
  const presets = {
    moria:        { fog: 0x151b2b, dens: 0.0072, bg: 0x121726, sky: 0x7a92bd, gnd: 0x453b34, hInt: 1.32, dCol: 0xffc082, dInt: 1.95, aInt: 0.72, fCol: 0x8aa7d6, fInt: 0.72 },
    isengard:     { fog: 0x342c26, dens: 0.0062, bg: 0x2c2520, sky: 0x9aa8ba, gnd: 0x574030, hInt: 1.35, dCol: 0xffbf7d, dInt: 2.15, aInt: 0.74, fCol: 0xeb8440, fInt: 0.76 },
    minas_tirith: { fog: 0x32333d, dens: 0.0072, bg: 0x2c2f3a, sky: 0x768eb3, gnd: 0x463e3a, hInt: 0.94, dCol: 0xffbc78, dInt: 1.85, aInt: 0.52, fCol: 0x94a9cc, fInt: 0.48 },
    helm:         { fog: 0x1e2f4a, dens: 0.0060, bg: 0x19273d, sky: 0x86aed9, gnd: 0x425066, hInt: 1.38, dCol: 0xc2defc, dInt: 2.10, aInt: 0.76, fCol: 0x8db5e6, fInt: 0.74 },
    mordor:       { fog: 0x451a10, dens: 0.0060, bg: 0x3b150c, sky: 0xc96547, gnd: 0x6b2a19, hInt: 1.36, dCol: 0xff9857, dInt: 2.30, aInt: 0.74, fCol: 0xff6e30, fInt: 0.80 }
  };
  const p = presets[bioma] || presets.minas_tirith;
  scene.background = new THREE.Color(p.bg);
  scene.fog = new THREE.FogExp2(p.fog, p.dens);
  hemiLight.color.setHex(p.sky);
  hemiLight.groundColor.setHex(p.gnd);
  hemiLight.intensity = p.hInt;
  dirLight.color.setHex(p.dCol);
  dirLight.intensity = p.dInt;
  ambientLight.intensity = p.aInt;
  fillLight.color.setHex(p.fCol);
  fillLight.intensity = p.fInt;
  // Sincroniza los valores base para que los relámpagos de Helm no bajen la iluminación
  state.currentBiomeBaseDirInt = p.dInt;
  state.currentBiomeBaseAmbInt = p.aInt;
  state.currentBiomeBaseFogHex = p.fog;
}

// Pool fijo de 4 PointLight cálidas parpadeantes (0 luces creadas/destruidas en combate -> 60 FPS)
const MAX_ACTIVE_FIRE_LIGHTS = 4;
const firePointLightPool = [];
for (let i = 0; i < MAX_ACTIVE_FIRE_LIGHTS; i++) {
  const pl = new THREE.PointLight(0xff8a2b, 0, 18, 1.6);
  pl.castShadow = false;
  pl.position.set(0, -50, 0);
  scene.add(pl);
  firePointLightPool.push({ light: pl, phase: i * 1.9 });
}

// Geometrías/materiales compartidos para llamas multicapa y chispas ascendentes
const FLAME_OUTER_GEO = new THREE.ConeGeometry(0.32, 0.95, 7);
const FLAME_INNER_GEO = new THREE.ConeGeometry(0.16, 0.62, 6);
const SPARK_GEO = new THREE.BoxGeometry(0.06, 0.06, 0.06);
const FLAME_OUTER_MAT = new THREE.MeshBasicMaterial({ color: 0xff6a14, transparent: true, opacity: 0.84, blending: THREE.AdditiveBlending, depthWrite: false });
const FLAME_INNER_MAT = new THREE.MeshBasicMaterial({ color: 0xfff0a6, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
const SPARK_MAT = new THREE.MeshBasicMaterial({ color: 0xffcc55, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
for (const a of [FLAME_OUTER_GEO, FLAME_INNER_GEO, SPARK_GEO, FLAME_OUTER_MAT, FLAME_INNER_MAT, SPARK_MAT]) {
  a.userData = { sharedAsset: true };
}

export const activeFireEmitters = [];

export function limpiarFuegosActivos() {
  activeFireEmitters.length = 0;
  for (const fp of firePointLightPool) {
    fp.light.intensity = 0;
    fp.light.position.set(0, -50, 0);
  }
}

export function crearLlamaYChispas3D(parent, x, y, z, escala = 1.0) {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);

  const outer = new THREE.Mesh(FLAME_OUTER_GEO, FLAME_OUTER_MAT);
  outer.position.y = 0.45 * escala;
  outer.scale.setScalar(escala);
  grp.add(outer);

  const inner = new THREE.Mesh(FLAME_INNER_GEO, FLAME_INNER_MAT);
  inner.position.y = 0.34 * escala;
  inner.scale.setScalar(escala);
  grp.add(inner);

  const sparks = [];
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(SPARK_GEO, SPARK_MAT);
    sp.userData = { phase: i * 1.57 + Math.random() * 2.0, rad: (0.14 + Math.random() * 0.22) * escala, hMax: (1.25 + Math.random() * 0.65) * escala };
    grp.add(sp);
    sparks.push(sp);
  }
  parent.add(grp);
  activeFireEmitters.push({ x, y: y + 0.55 * escala, z, outer, inner, sparks, escala, phase: Math.random() * 6.28 });
  return grp;
}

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
      if (activeFireEmitters.length > 0) {
        const axF = to3DX(aragorn.x), azF = to3DZ(aragorn.y);
        const tNow = state.worldTime;
        const ranked = [];
        for (let i = 0; i < activeFireEmitters.length; i++) {
          const em = activeFireEmitters[i];
          const flick = 0.88 + Math.sin(tNow * 14.5 + em.phase) * 0.14 + Math.cos(tNow * 23.0 + em.phase * 1.7) * 0.08;
          em.outer.scale.set(em.escala * (0.94 + flick * 0.1), em.escala * flick * 1.12, em.escala * (0.94 + flick * 0.1));
          em.outer.rotation.y = tNow * 2.2 + em.phase;
          em.inner.scale.set(em.escala * 0.95, em.escala * (0.9 + flick * 0.18), em.escala * 0.95);
          for (let s = 0; s < em.sparks.length; s++) {
            const sp = em.sparks[s];
            const prog = ((tNow * 0.85 + sp.userData.phase) % 1.0);
            const ang = tNow * 2.8 + sp.userData.phase * 4.0;
            sp.position.set(Math.cos(ang) * sp.userData.rad * (0.5 + prog), prog * sp.userData.hMax, Math.sin(ang) * sp.userData.rad * (0.5 + prog));
            const scSp = Math.max(0.01, (1 - prog) * em.escala);
            sp.scale.setScalar(scSp);
          }
          const dSq = (em.x - axF) * (em.x - axF) + (em.z - azF) * (em.z - azF);
          if (dSq < 1100) ranked.push({ em, dSq });
        }
        ranked.sort((a, b) => a.dSq - b.dSq);
        for (let i = 0; i < firePointLightPool.length; i++) {
          const fp = firePointLightPool[i];
          if (i < ranked.length) {
            const em = ranked[i].em;
            fp.light.position.set(em.x, em.y + 0.45, em.z);
            fp.light.intensity = (2.6 + Math.sin(tNow * 12.5 + fp.phase) * 0.45 + Math.cos(tNow * 21.0 + fp.phase) * 0.25) * em.escala;
          } else {
            fp.light.intensity = 0;
          }
        }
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
      // Animación de neblina dorada en la Puerta de Niebla, pulso del Punto de Gracia y runas en el suelo de la Arena del Jefe
      sharedFogGateTex.offset.x = (sharedFogGateTex.offset.x + dt * 0.09) % 1;
      sharedFogGateTex.offset.y = (sharedFogGateTex.offset.y + dt * 0.045) % 1;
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
      const posAttr = ambGeo.attributes.position;
      for (let i = 0; i < ambCount; i++) {
        const ph = ambPhases[i];
        let px = posAttr.getX(i) + Math.sin(state.worldTime * 0.7 + ph) * dt * 0.38 + dt * 0.16;
        let py = posAttr.getY(i) + (0.18 + Math.sin(state.worldTime * 1.1 + ph * 1.7) * 0.22) * dt;
        let pz = posAttr.getZ(i) + Math.cos(state.worldTime * 0.6 + ph * 1.3) * dt * 0.34;
        if (px > 29) px = -29;
        if (px < -29) px = 29;
        if (py > 14) py = 0.5;
        if (py < 0.35) py = 13.5;
        if (pz > 29) pz = -29;
        if (pz < -29) pz = 29;
        posAttr.setXYZ(i, px, py, pz);
      }
      posAttr.needsUpdate = true;

      // Corriente suave del agua y posición estabilizada de la cámara de sombras (evita el parpadeo/shimmering al caminar o saltar)
      sharedWaterBumpTex.offset.x = (sharedWaterBumpTex.offset.x + dt * 0.022) % 1;
      sharedWaterBumpTex.offset.y = (sharedWaterBumpTex.offset.y + dt * 0.015) % 1;

      const ax = to3DX(aragorn.x), az = to3DZ(aragorn.y);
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

      camState.zSmooth += (aragorn.z - camState.zSmooth) * Math.min(1, dt * 6.5);

      // Si hay objetivo fijado (F/Tab), orienta suavemente la cámara hacia el enemigo
      if (state.lockedTarget && state.lockedTarget.hp > 0) {
        const desiredYaw = Math.atan2(state.lockedTarget.x - aragorn.x, -(state.lockedTarget.y - aragorn.y));
        let diff = desiredYaw - camState.targetYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        camState.targetYaw += diff * Math.min(1, dt * 3.0);
      }

      // Interpolación suave de cámara con ratón de baja sensibilidad
      let yawDiff = camState.targetYaw - camState.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      camState.yaw += yawDiff * Math.min(1, dt * 10.0);
      camState.pitch += (camState.targetPitch - camState.pitch) * Math.min(1, dt * 10.0);

      const isMovingNow = Math.hypot(aragorn.vx, aragorn.vy) > 30;
      const isBowAim = aragorn.weapon === "bow" && (aragorn.isChargingBow || aragorn.isAimingBow);
      // FOV dinámico: zoom cómodo al apuntar con el arco, amplitud al correr
      const targetFov = isBowAim ? 43.5 : (isSprintHeld() && isMovingNow ? 57.5 : 54);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 6.5);
        camera.updateProjectionMatrix();
      }

      const fwdX = Math.sin(camState.yaw), fwdZ = -Math.cos(camState.yaw);
      const rgtX = Math.cos(camState.yaw), rgtZ = Math.sin(camState.yaw);
      const targetDist = isBowAim ? 6.4 : camState.dist;
      const horizDist = targetDist * Math.cos(camState.pitch);
      const camY = 2.32 + camState.zSmooth * 0.92 + targetDist * Math.sin(camState.pitch);
      const shoulderOffset = isBowAim ? 1.05 : 0.36;

      _camDesiredPos.set(
        ax - fwdX * horizDist + rgtX * shoulderOffset,
        camY,
        az - fwdZ * horizDist + rgtZ * shoulderOffset
      );
      const limX = CONFIG.worldWidth * S * 0.49;
      const limZ = CONFIG.worldHeight * S * 0.49;
      _camDesiredPos.x = Math.max(-limX, Math.min(limX, _camDesiredPos.x));
      _camDesiredPos.z = Math.max(-limZ, Math.min(limZ, _camDesiredPos.z));
      // Colisión de cámara contra los muros/colisionadores de la sala: acerca la cámara a Aragorn en vez de atravesar paredes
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
            if (!c || (c.h3D !== undefined && c.h3D < 2.3)) continue;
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
        // Raycaster corto desde hombro/cabeza de Aragorn hacia la cámara contra muros, columnas y props grandes
        const rayDist = Math.hypot(dirX, dirY, dirZ);
        if (rayDist > 0.5) {
          const oclusoras = obtenerMallasOclusorasCamara();
          if (oclusoras.length > 0) {
            _camRayOrigin.set(pivotX, pivotY, pivotZ);
            _camRayDir.set(dirX / rayDist, dirY / rayDist, dirZ / rayDist);
            _camRaycaster.set(_camRayOrigin, _camRayDir);
            _camRaycaster.near = 0.25;
            _camRaycaster.far = rayDist;
            const hits = _camRaycaster.intersectObjects(oclusoras, false);
            if (hits.length > 0) {
              const distSegura = Math.max(1.55, hits[0].distance - 0.55);
              const tRay = distSegura / rayDist;
              if (tRay < bestT) bestT = tRay;
            }
          }
        }

        if (bestT < 1.0) {
          const safeT = Math.max(0.22, bestT - 0.04);
          _camDesiredPos.set(pivotX + dirX * safeT, pivotY + dirY * safeT, pivotZ + dirZ * safeT);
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
        const tx = to3DX(state.lockedTarget.x), tz = to3DZ(state.lockedTarget.y);
        const ty = Math.max(WATER_Y, getTerrainHeight3D(tx, tz));
        lookX = ax * 0.38 + tx * 0.62;
        lookZ = az * 0.38 + tz * 0.62;
        lookY = ty + (state.lockedTarget.role === "mumakil" || state.lockedTarget.role === "balrog" ? 3.2 : 2.0);
      }

      const smooth = Math.min(1, dt * 9.5);
      camState.curPos.lerp(_camDesiredPos, smooth);
      camState.curLook.lerp(_camDesiredLook.set(lookX, lookY, lookZ), smooth);
      camera.position.copy(camState.curPos);
      camera.lookAt(camState.curLook);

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
        u.blockAura.material.color.setHex(aragorn.parryWindowTimer > 0 ? 0xffd966 : 0x70cbff);
      }
      u.slashArc.visible = aragorn.swordTimer > 0;
      if (u.slashArc.visible) {
        u.slashArc.material.color.setHex(aragorn.isHeavyAttack ? 0xffd966 : (aragorn.comboStep === 3 ? 0x9ed8ff : 0xe6f4ff));
        const sc = aragorn.isHeavyAttack ? 1.38 : (aragorn.comboStep === 3 ? 1.18 : 1.0);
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
            gi.playClip("espada", aragorn.isHeavyAttack ? 1.45 : 1.75);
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
      }

      // Acompañante 3D sobre terreno continuo (con soporte completo para legolas.glb, faramir.glb, gimli.glb y gandalf.glb)
      if (state.companion && state.companionMesh) {
        const cu = state.companionMesh.userData;
        const cy = Math.max(WATER_Y - 0.14, getTerrainHeight2D(state.companion.x, state.companion.y));
        state.companionMesh.position.set(to3DX(state.companion.x), cy, to3DZ(state.companion.y));
        const compSpd = Math.hypot(state.companion.vx, state.companion.vy);
        const compMoving = compSpd > 8;
        const ang = compSpd > 5 ? Math.atan2(state.companion.vx, state.companion.vy) : (state.companion.facing > 0 ? Math.PI / 2 : -Math.PI / 2);
        state.companionMesh.rotation.y = ang;
        state.companionMesh.visible = !(state.companion.invulnTimer > 0 && Math.floor(state.companion.invulnTimer * 18) % 2 === 0);
        const cs = compMoving ? Math.sin(state.companion.walkCycle) * 0.6 : 0;
        if (cu.leftLeg) { cu.leftLeg.rotation.x = cs; cu.rightLeg.rotation.x = -cs; }
        if (cu.weaponPivot) cu.weaponPivot.rotation.x = state.companion.swingTimer > 0 ? 1.0 : 0;
        if (cu.shieldMesh) cu.shieldMesh.position.z = state.companion.isBlocking ? 0.62 : 0.36;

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

      // Enemigos y Jefes 3D sobre terreno continuo (actualiza AnimationMixer y renderiza solo los vivos de la sala actual)
      const room = getCurrentRoom();
      const heroStageActiva = (room && room.fogGateCrossed) || az < -26.2 ? 3 : (az > 32.0 ? 1 : 2);
      for (const orc of room.orcs) {
        if (!orc.mesh) continue;
        const enSalaActiva = (orc.roomStage || heroStageActiva) === heroStageActiva;
        orc.mesh.visible = orc.hp > 0 && enSalaActiva;
        if (!orc.mesh.visible) continue;
        const oy = Math.max(WATER_Y - 0.14, getTerrainHeight2D(orc.x, orc.y));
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
          if (ou.telegraphBeacon) {
            const showBeacon = orc.staggerTimer <= 0 && (orc.bossState === "prepare" || orc.bossState === "phase_transition");
            ou.telegraphBeacon.visible = showBeacon;
            if (showBeacon) {
              const pulse = 1 + Math.sin(state.worldTime * 26) * 0.28;
              ou.telegraphBeacon.scale.set(pulse, pulse, pulse);
              if (ou.haloRing) ou.haloRing.rotation.z = state.worldTime * 7.5;
              const colHex = orc.bossState === "phase_transition"
                ? 0xff2a00
                : (orc.bossAttackType === "heavy_slash" ? (orc.phaseTwoActive ? 0xff4d1a : 0xffe066) : (orc.bossAttackType === "jump_shockwave" ? 0xff3b1a : 0xff9500));
              if (ou.coreOrb) ou.coreOrb.material.color.setHex(0xffffff);
              if (ou.haloRing) ou.haloRing.material.color.setHex(colHex);
              if (ou.telegraphLight) {
                ou.telegraphLight.color.setHex(colHex);
                ou.telegraphLight.intensity = 4.2 + Math.sin(state.worldTime * 28) * 1.4;
              }
            }
          }
          if (ou.bossSlashArc) {
            const showArc = orc.staggerTimer <= 0 && orc.bossState === "attack" && orc.bossAttackType === "heavy_slash";
            ou.bossSlashArc.visible = showArc;
            if (showArc) {
              const p = 1 - Math.max(0, orc.bossTimer) / Math.max(0.05, orc.bossMaxTimer || 0.3);
              ou.bossSlashArc.material.color.setHex(orc.phaseTwoActive ? 0xff4518 : 0xffd97d);
              ou.bossSlashArc.material.opacity = Math.max(0.2, Math.sin(p * Math.PI) * 0.92);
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
              const flashHex = orc.phaseTwoActive || orc.bossState === "phase_transition" ? 0xff4518 : 0x70cbff;
              const pulse = 1.35 + Math.sin(state.worldTime * 34) * 0.55;
              for (const entry of ou._mtTelegraphMats) {
                entry.mat.emissive.setHex(flashHex);
                entry.mat.emissiveIntensity = pulse;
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

        // Animación de modelos .FBX (AnimationMixer con animations[0]) y movimiento de embestida/avance para Olifante.glb estático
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
            const isOlifante = gi.clave === "olifante" || orc.role === "mumakil";
            const isChargingOlifante = Boolean(isOlifante && orc.mumakChargeTimer && orc.mumakChargeTimer > 0);
            let bobY = 0, tiltX = 0, twistY = 0, swayZ = 0;

            if (isOlifante) {
              // Movimiento pesado de avance y embestida para modelos/Olifante.glb (modelo estático .glb sin esqueleto)
              if (orcMoving) {
                bobY = Math.abs(Math.sin(orc.walkCycle)) * (isChargingOlifante ? 0.19 : 0.12);
                swayZ = Math.sin(orc.walkCycle) * (isChargingOlifante ? 0.08 : 0.05);
                tiltX = isChargingOlifante ? 0.18 : 0.06;
              } else {
                bobY = Math.sin(state.worldTime * 1.8 + ph) * 0.025;
              }
              if (orc.state === "windup") tiltX = -0.14;
              else if (orc.state === "attack") tiltX = 0.24;
            } else {
              if (orcMoving) {
                bobY = Math.abs(Math.sin(orc.walkCycle)) * 0.07;
                swayZ = Math.sin(orc.walkCycle) * 0.055;
                twistY = Math.sin(orc.walkCycle) * 0.05;
                tiltX = 0.05;
              } else {
                bobY = Math.sin(state.worldTime * 2.2 + ph) * 0.018;
              }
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

