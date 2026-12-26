import * as THREE from "three";
import { state, aragorn } from "./estado.js";
import {
  to3DX, to3DZ, getTerrainHeight3D,
  renderer, scene, ambientLight, hemiLight, dirLight, fillLight
} from "./escena.js";
import { marcarActivoCompartido } from "./modelosLoader.js";

// =========================================================================
// FASE 19 + 20A · ENTORNO IBL PROCEDURAL (PMREMGenerator con mallas visibles) + NORMALIZACIÓN DE PERSONAJES
// =========================================================================
let _envMapIBL = null;
export function inicializarEntornoIBL(renderer) {
  if (_envMapIBL || !renderer) return _envMapIBL;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();

    // Cúpula de cielo luminosa con MeshBasicMaterial (PMREM solo renderiza mallas visibles, no luces aisladas):
    // hemisferio superior claro #d8e4f5, banda horizonte cálida #fff0d4 y suelo rebote #5a5248
    const cSky = document.createElement("canvas");
    cSky.width = 64; cSky.height = 256;
    const gSky = cSky.getContext("2d");
    const grad = gSky.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.00, "#d8e4f5");
    grad.addColorStop(0.38, "#e8effa");
    grad.addColorStop(0.50, "#fff0d4");
    grad.addColorStop(0.62, "#8f8476");
    grad.addColorStop(1.00, "#5a5248");
    gSky.fillStyle = grad;
    gSky.fillRect(0, 0, 64, 256);
    const skyTex = new THREE.CanvasTexture(cSky);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const domeGeo = new THREE.SphereGeometry(28, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(domeGeo, domeMat));

    // 4 paneles emisivos suaves alrededor para reflejos metálicos realistas en armaduras y espadas
    const panelGeo = new THREE.PlaneGeometry(12, 10);
    const panels = [
      { pos: [14, 6, 10],   rot: [0, -Math.PI / 3, 0],  col: 0xfff3dc },
      { pos: [-14, 5, 8],   rot: [0, Math.PI / 3, 0],   col: 0xd8e8ff },
      { pos: [0, 12, -12],  rot: [Math.PI / 4, 0, 0],   col: 0xffe8c2 },
      { pos: [0, 8, 14],    rot: [-Math.PI / 5, Math.PI, 0], col: 0xe6effc }
    ];
    for (const p of panels) {
      const m = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: p.col, side: THREE.DoubleSide }));
      m.position.set(p.pos[0], p.pos[1], p.pos[2]);
      m.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      envScene.add(m);
    }

    const rt = pmrem.fromScene(envScene, 0.04);
    _envMapIBL = rt.texture;
    scene.environment = _envMapIBL;
    if ("environmentIntensity" in scene) scene.environmentIntensity = 0.85;
    pmrem.dispose();
    domeGeo.dispose();
    domeMat.dispose();
    skyTex.dispose();
    panelGeo.dispose();
  } catch (e) {
    console.warn("[El Rey de Gondor] No se pudo generar IBL procedural:", e);
  }
  return _envMapIBL;
}

// Fase 20A · Normaliza TODOS los materiales de modelos GLB y FBX (MeshStandard, MeshPhysical, MeshPhong, MeshLambert)
// para evitar siluetas negras por metalness alto, vertexColors sin atributo o diffuse oscuro.
export function normalizarMaterialesModelo3D(root) {
  if (!root) return;
  const sig = root.children ? root.children.length : 0;
  if (root.userData && root.userData._matIBLNormalizadoSig === sig && root.userData._matIBLNormalizado) return;
  if (!root.userData) root.userData = {};
  root.userData._matIBLNormalizado = true;
  root.userData._matIBLNormalizadoSig = sig;
  root.traverse((n) => {
    if (!n.isMesh || !n.material) return;
    const hasVertCol = Boolean(n.geometry && n.geometry.attributes && n.geometry.attributes.color);
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    for (const m of mats) {
      if (!m || m.isMeshBasicMaterial) continue;
      if (!hasVertCol && m.vertexColors) m.vertexColors = false;
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      if (m.metalness !== undefined) m.metalness = Math.min(m.metalness ?? 0, 0.35);
      if (m.roughness !== undefined) m.roughness = Math.max(m.roughness ?? 0.5, 0.45);
      if (m.envMapIntensity !== undefined) m.envMapIntensity = 1.4;
      if (m.isMeshPhongMaterial || m.isMeshLambertMaterial) {
        if (_envMapIBL && !m.envMap) m.envMap = _envMapIBL;
        if (m.reflectivity !== undefined) m.reflectivity = Math.min(m.reflectivity, 0.35);
        if (m.shininess !== undefined) m.shininess = Math.min(m.shininess, 24);
      }
      if (m.color) {
        const lum = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114;
        if (m.map && lum < 0.22) {
          m.color.setHex(0xffffff);
        } else if (!m.map && lum < 0.12) {
          m.color.setRGB(
            Math.max(0.32, m.color.r + 0.28),
            Math.max(0.32, m.color.g + 0.28),
            Math.max(0.34, m.color.b + 0.30)
          );
        }
      }
      m.needsUpdate = true;
    }
  });
}

// =========================================================================
// TEXTURAS PBR (Color + NormalGL + Roughness), ATMÓSFERA ÉPICA Y FUEGO REAL
// =========================================================================
const pbrTexLoader = new THREE.TextureLoader();
const pbrMaterialCache = {};
const PBR_BIOMA_RUTAS = {
  moria: {
    suelo:    { base: "texturas/Moria/suelo/Rock030_1K-JPG", rep: [28, 28], tint: 0xd0d6e3, rough: 0.88, norm: 3.15 },
    muros:    { base: "texturas/Moria/muros/Rock022_1K-JPG", rep: [4, 3],   tint: 0x9aa2b2, rough: 0.92, norm: 3.30 },
    gravilla: { base: "texturas/Moria/suelo/Rock030_1K-JPG", rep: [16, 20], tint: 0x7c8494, rough: 0.97, norm: 3.10 },
    roca:     { base: "texturas/Moria/muros/Rock022_1K-JPG", rep: [2, 2],   tint: 0x8a92a3, rough: 0.94, norm: 3.35 }
  },
  isengard: {
    suelo:    { base: "texturas/Isengard/suelo/Ground042_1K-JPG", rep: [28, 28], tint: 0xd6c8ba, rough: 0.90, norm: 3.10 },
    muros:    { base: "texturas/Isengard/muros/Rock031_1K-JPG",   rep: [4, 3],   tint: 0x96929c, rough: 0.92, norm: 3.25 },
    gravilla: { base: "texturas/Isengard/suelo/Ground042_1K-JPG", rep: [16, 20], tint: 0x87786c, rough: 0.97, norm: 3.10 },
    roca:     { base: "texturas/Isengard/muros/Rock031_1K-JPG",   rep: [2, 2],   tint: 0x85818a, rough: 0.94, norm: 3.30 }
  },
  minas_tirith: {
    suelo:    { base: "texturas/Minas/suelo/Tiles141_1K-JPG",        rep: [28, 28], tint: 0xbcc0c9, rough: 0.82, norm: 2.95 },
    muros:    { base: "texturas/Minas/muros/PavingStones046_1K-JPG", rep: [4, 2],   tint: 0xa2a6b0, rough: 0.88, norm: 3.10 },
    gravilla: { base: "texturas/Minas/muros/PavingStones046_1K-JPG", rep: [10, 16], tint: 0x7c818c, rough: 0.96, norm: 3.05 },
    roca:     { base: "texturas/Minas/muros/PavingStones046_1K-JPG", rep: [2, 2],   tint: 0x878c96, rough: 0.94, norm: 3.20 }
  },
  helm: {
    suelo:    { base: "texturas/Abismo/suelo/Rock012_1K-JPG", rep: [28, 28], tint: 0xc8d4e6, rough: 0.72, norm: 3.10 },
    muros:    { base: "texturas/Abismo/muros/Tiles086_1K-JPG", rep: [4, 2],  tint: 0xa4b0c2, rough: 0.78, norm: 3.15 },
    gravilla: { base: "texturas/Abismo/suelo/Rock012_1K-JPG", rep: [16, 20], tint: 0x7d8a9e, rough: 0.92, norm: 3.10 },
    roca:     { base: "texturas/Abismo/suelo/Rock012_1K-JPG", rep: [2, 2],   tint: 0x8896ab, rough: 0.90, norm: 3.30 }
  },
  mordor: {
    suelo:    { base: "texturas/Mordor/suelo/Lava001_1K-JPG",   rep: [24, 24], tint: 0xd98a6e, rough: 0.88, norm: 3.15 },
    muros:    { base: "texturas/Mordor/muros/Bricks075B_1K-JPG", rep: [4, 3],  tint: 0x997066, rough: 0.93, norm: 3.25 },
    gravilla: { base: "texturas/Mordor/muros/Bricks075B_1K-JPG", rep: [14, 18], tint: 0x735249, rough: 0.97, norm: 3.15 },
    roca:     { base: "texturas/Mordor/muros/Bricks075B_1K-JPG", rep: [2, 2],   tint: 0x6b473e, rough: 0.95, norm: 3.35 }
  }
};

// Relieve orgánico seguro en vértices + variación sutil de tono por vértice:
// - Respeta UVs intactas, llama siempre a computeVertexNormals(), no desplaza bordes compartidos de suelos/rampas
// - Limita la amplitud al grosor mínimo de la malla para que jamás haya caras invertidas ni grietas.
export function aplicarRelieveOrganicoMalla(mesh, amplitud = 0.16, freq = 0.58, modo = "muro", conTonoVertice = false) {
  if (!mesh || !mesh.geometry || !mesh.geometry.attributes || !mesh.geometry.attributes.position) return mesh;
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const sizeX = bb ? (bb.max.x - bb.min.x) : 2;
  const sizeY = bb ? (bb.max.y - bb.min.y) : 2;
  const sizeZ = bb ? (bb.max.z - bb.min.z) : 2;
  const minDim = Math.min(sizeX, sizeY, sizeZ);
  // Evita auto-intersección y caras invertidas en losas o muros delgados
  const ampSegura = Math.min(amplitud, Math.max(0.015, minDim * 0.14));

  const ox = mesh.position ? mesh.position.x : 0;
  const oz = mesh.position ? mesh.position.z : 0;
  const hadColor = Boolean(geo.attributes.color);
  const colAttr = conTonoVertice ? (geo.attributes.color || new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3)) : null;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const wx = x + ox, wz = z + oz;
    const n1 = Math.sin(wx * freq + wz * freq * 1.15 + y * 0.85) * Math.cos(wz * freq * 0.85 - wx * 0.45);
    const n2 = Math.sin(wx * freq * 2.1 - y * 1.4 + wz * 1.3) * 0.45;
    let d = (n1 + n2) * ampSegura;

    // En suelos/rampas/escaleras, atenúa a 0 el desplazamiento en los bordes exteriores para evitar grietas o z-fighting entre módulos
    if (modo === "suelo" && bb) {
      const edgeX = Math.min(Math.abs(x - bb.min.x), Math.abs(bb.max.x - x));
      const edgeZ = Math.min(Math.abs(z - bb.min.z), Math.abs(bb.max.z - z));
      const borderFade = Math.min(1, Math.min(edgeX, edgeZ) / 0.35);
      pos.setY(i, y + d * borderFade);
    } else if (bb) {
      // En muros/techos: desplaza suavemente sin romper esquinas ni invertir caras
      const edgeY = Math.min(Math.abs(y - bb.min.y), Math.abs(bb.max.y - y));
      const yFade = sizeY > 1.2 ? Math.min(1, edgeY / 0.25) : 0.4;
      pos.setXYZ(i, x + d * 0.85 * yFade, y, z + d * 0.85 * yFade);
    }

    if (colAttr) {
      const shade = Math.max(0.84, Math.min(1.08, 0.96 + (n1 * 0.08 + n2 * 0.06)));
      if (hadColor) {
        colAttr.setXYZ(i, colAttr.getX(i) * shade, colAttr.getY(i) * shade, colAttr.getZ(i) * shade);
      } else {
        colAttr.setXYZ(i, shade, shade, shade);
      }
    }
  }
  pos.needsUpdate = true;
  if (colAttr) {
    if (!hadColor) geo.setAttribute("color", colAttr);
    colAttr.needsUpdate = true;
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  mesh.frustumCulled = false;
  return mesh;
}

// Roca/peñasco low-poly deformado con material PBR de roca (castShadow = false, matrixAutoUpdate = false -> 60 FPS)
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

// Franja orgánica de camino/gravilla que sigue getTerrainHeight3D con bordes ondulados y material PBR "gravilla"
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

// Fase 11B + 14B · Textura procedural continua de barro apisonado, tierra húmeda y grava fina para Isengard (0 manchas ovaladas repetitivas)
let _isengardMudTexCache = null;
function obtenerTexturasSueloIsengard(rx, ry) {
  if (!_isengardMudTexCache) {
    const size = 512;
    const cCol = document.createElement("canvas");
    cCol.width = size; cCol.height = size;
    const g = cCol.getContext("2d");
    // Base continua de tierra húmeda y barro oscuro apisonado
    g.fillStyle = "#3a332c";
    g.fillRect(0, 0, size, size);

    let seed = 4099;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    // Variación tonal suave de humedad sin manchas oscuras redondeadas ni bloques repetitivos
    for (let i = 0; i < 160; i++) {
      const x = rnd() * size, y = rnd() * size;
      const w = 18 + rnd() * 54, h = 6 + rnd() * 18;
      const v = Math.floor(46 + rnd() * 20);
      g.fillStyle = `rgba(${v + 6}, ${v + 2}, ${v - 3}, 0.14)`;
      g.fillRect(x, y, w, h);
    }
    // Grano fino denso de piedra triturada, ceniza y grava oscura
    for (let i = 0; i < 11000; i++) {
      const x = rnd() * size, y = rnd() * size;
      const r = 0.6 + rnd() * 1.6;
      const v = Math.floor(34 + rnd() * 46);
      g.fillStyle = `rgba(${v + 5}, ${v + 1}, ${v - 3}, ${0.18 + rnd() * 0.28})`;
      g.fillRect(x, y, r, r);
    }

    const cBump = document.createElement("canvas");
    cBump.width = size; cBump.height = size;
    const gb = cBump.getContext("2d");
    gb.fillStyle = "#808080";
    gb.fillRect(0, 0, size, size);
    for (let i = 0; i < 8500; i++) {
      const x = rnd() * size, y = rnd() * size;
      const v = Math.floor(72 + rnd() * 116);
      gb.fillStyle = `rgb(${v},${v},${v})`;
      gb.fillRect(x, y, 1 + rnd() * 1.8, 1 + rnd() * 1.8);
    }
    _isengardMudTexCache = { cCol, cBump };
  }
  const repX = Math.max(4, Math.min(10, Math.round(rx * 0.35)));
  const repY = Math.max(4, Math.min(10, Math.round(ry * 0.35)));
  const map = new THREE.CanvasTexture(_isengardMudTexCache.cCol);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repX, repY);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.userData = { sharedAsset: true };

  const bumpMap = new THREE.CanvasTexture(_isengardMudTexCache.cBump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repX, repY);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.userData = { sharedAsset: true };
  return { map, bumpMap };
}

// Fase 14B · Textura procedural de niebla/humo translúcido estilo Dark Souls para la Puerta de Niebla
let _dsFogTexCache = null;
export function crearTexturaNieblaDarkSouls() {
  if (_dsFogTexCache) return _dsFogTexCache;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const g = c.getContext("2d");
  g.clearRect(0, 0, size, size);

  let seed = 8191;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  // Capas suaves de bruma gris-plateada con matiz marfil muy sutil (sin amarillo chillón)
  for (let i = 0; i < 75; i++) {
    const cx = rnd() * size, cy = rnd() * size;
    const rad = 28 + rnd() * 58;
    const grad = g.createRadialGradient(cx, cy, 2, cx, cy, rad);
    const warm = i % 4 === 0;
    grad.addColorStop(0.0, warm ? "rgba(232, 224, 206, 0.22)" : "rgba(210, 218, 228, 0.24)");
    grad.addColorStop(0.55, "rgba(182, 190, 202, 0.10)");
    grad.addColorStop(1.0, "rgba(160, 168, 180, 0.0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, rad, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { sharedAsset: true };
  _dsFogTexCache = tex;
  return tex;
}

// Fase 19 · Texturas procedurales 512x512 de piedra con sillares variados, juntas oscuras marcadas, grano mineral, desgaste y bumpMap/roughnessMap
const _stoneProcCache = {};
function obtenerTexturasPiedraProcedural(estilo, rx, ry) {
  if (!_stoneProcCache[estilo]) {
    const size = 512;
    const cCol = document.createElement("canvas");
    cCol.width = size; cCol.height = size;
    const g = cCol.getContext("2d");

    const cBump = document.createElement("canvas");
    cBump.width = size; cBump.height = size;
    const gb = cBump.getContext("2d");

    const cRough = document.createElement("canvas");
    cRough.width = size; cRough.height = size;
    const gr = cRough.getContext("2d");

    const pal = estilo === "moria"
      ? { mortar: "#16181f", base: [74, 78, 90], varShade: 28, stain: "rgba(18,20,26,", rows: 7, seed: 3119 }
      : estilo === "helm"
        ? { mortar: "#1c222b", base: [92, 102, 118], varShade: 30, stain: "rgba(24,32,44,", rows: 8, seed: 5227 }
        : { mortar: "#2e2b27", base: [188, 184, 175], varShade: 34, stain: "rgba(62,58,52,", rows: 8, seed: 7331 };

    g.fillStyle = pal.mortar;
    g.fillRect(0, 0, size, size);
    gb.fillStyle = "#1c1c1c";
    gb.fillRect(0, 0, size, size);
    gr.fillStyle = "#f0f0f0";
    gr.fillRect(0, 0, size, size);

    let seed = pal.seed;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

    const rowH = size / pal.rows;
    for (let r = 0; r < pal.rows; r++) {
      const y = r * rowH;
      const offset = ((r % 2) * 44) + Math.floor(rnd() * 14);
      let x = -offset;
      while (x < size) {
        const w = 68 + Math.floor(rnd() * 54);
        const delta = Math.floor((rnd() - 0.45) * pal.varShade);
        const cr = Math.max(20, Math.min(235, pal.base[0] + delta + Math.floor(rnd() * 7 - 3)));
        const cg = Math.max(20, Math.min(235, pal.base[1] + delta));
        const cb = Math.max(20, Math.min(235, pal.base[2] + delta - Math.floor(rnd() * 6)));
        g.fillStyle = `rgb(${cr},${cg},${cb})`;
        g.fillRect(x + 3, y + 3, w - 6, rowH - 6);

        // Bisel superior claro e inferior oscuro para profundidad de sillar
        g.fillStyle = "rgba(255,255,255,0.12)";
        g.fillRect(x + 3, y + 3, w - 6, 3);
        g.fillStyle = "rgba(0,0,0,0.18)";
        g.fillRect(x + 3, y + rowH - 6, w - 6, 3);

        // Relieve alto del sillar + rugosidad variada
        const bv = Math.floor(170 + rnd() * 52);
        gb.fillStyle = `rgb(${bv},${bv},${bv})`;
        gb.fillRect(x + 3, y + 3, w - 6, rowH - 6);
        const rv = Math.floor(155 + rnd() * 65);
        gr.fillStyle = `rgb(${rv},${rv},${rv})`;
        gr.fillRect(x + 3, y + 3, w - 6, rowH - 6);

        // Suciedad / desgaste / humedad en la parte inferior del bloque
        if (rnd() < 0.58) {
          g.fillStyle = `${pal.stain}${0.12 + rnd() * 0.14})`;
          g.fillRect(x + 4, y + rowH * (0.45 + rnd() * 0.25), w - 8, rowH * 0.35);
        }
        // Grieta mineral ocasional
        if (rnd() < 0.25) {
          g.strokeStyle = `${pal.stain}0.35)`;
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(x + 12 + rnd() * (w - 24), y + 5);
          g.lineTo(x + 12 + rnd() * (w - 24), y + rowH - 6);
          g.stroke();
        }
        x += w;
      }
    }
    // Grano mineral denso en color y bump
    for (let i = 0; i < 9000; i++) {
      const px = rnd() * size, py = rnd() * size;
      const a = 0.05 + rnd() * 0.11;
      g.fillStyle = rnd() < 0.55 ? `rgba(24,22,20,${a})` : `rgba(248,245,238,${a * 0.8})`;
      g.fillRect(px, py, 1.5, 1.5);
      const bNoise = Math.floor(110 + rnd() * 90);
      gb.fillStyle = `rgba(${bNoise},${bNoise},${bNoise},0.22)`;
      gb.fillRect(px, py, 1.5, 1.5);
    }
    _stoneProcCache[estilo] = { cCol, cBump, cRough };
  }
  const src = _stoneProcCache[estilo];
  const mkTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(Math.max(1, rx), Math.max(1, ry));
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    t.userData = { sharedAsset: true };
    return t;
  };
  return { map: mkTex(src.cCol, true), bumpMap: mkTex(src.cBump, false), roughnessMap: mkTex(src.cRough, false) };
}

// Fase 19 · Tablones de madera oscura envejecida con veta PBR para pasarelas y rampas de Isengard (adiós rampas amarillo brillante)
let _isengardWoodCache = null;
function obtenerTexturasMaderaOscuraIsengard(rx, ry) {
  if (!_isengardWoodCache) {
    const size = 512;
    const cCol = document.createElement("canvas");
    cCol.width = size; cCol.height = size;
    const g = cCol.getContext("2d");
    const cBump = document.createElement("canvas");
    cBump.width = size; cBump.height = size;
    const gb = cBump.getContext("2d");

    g.fillStyle = "#1b140f";
    g.fillRect(0, 0, size, size);
    gb.fillStyle = "#202020";
    gb.fillRect(0, 0, size, size);

    let seed = 6143;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const planks = 8;
    const ph = size / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      const baseR = Math.floor(54 + rnd() * 20);
      const baseG = Math.floor(40 + rnd() * 14);
      const baseB = Math.floor(29 + rnd() * 10);
      g.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      g.fillRect(0, y + 2, size, ph - 4);
      const bv = Math.floor(165 + rnd() * 40);
      gb.fillStyle = `rgb(${bv},${bv},${bv})`;
      gb.fillRect(0, y + 2, size, ph - 4);
      // Vetas horizontales de madera envejecida
      for (let v = 0; v < 28; v++) {
        const vy = y + 4 + rnd() * (ph - 8);
        g.fillStyle = rnd() < 0.5 ? "rgba(18,12,8,0.22)" : "rgba(102,78,56,0.14)";
        g.fillRect(0, vy, size, 1.2 + rnd() * 1.4);
        gb.fillStyle = "rgba(80,80,80,0.3)";
        gb.fillRect(0, vy, size, 1.3);
      }
      // Clavos de hierro y juntas transversales
      const seamX = Math.floor(rnd() * size);
      g.fillStyle = "#140e0a";
      g.fillRect(seamX, y + 2, 3, ph - 4);
      gb.fillStyle = "#181818";
      gb.fillRect(seamX, y + 2, 3, ph - 4);
    }
    _isengardWoodCache = { cCol, cBump };
  }
  const map = new THREE.CanvasTexture(_isengardWoodCache.cCol);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(Math.max(1, rx), Math.max(1, ry));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.userData = { sharedAsset: true };

  const bumpMap = new THREE.CanvasTexture(_isengardWoodCache.cBump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(Math.max(1, rx), Math.max(1, ry));
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.userData = { sharedAsset: true };
  return { map, bumpMap };
}

// Fase 20A · Material PBR compartido de sillería de piedra de Gondor + mapeo UV en metros reales (ancho/4, alto/4) por cara
let _gondorAshlarMat = null;
let _gondorTrimMat = null;
export function obtenerMaterialSilleriaGondor(esTrim = false) {
  if (esTrim && _gondorTrimMat) return _gondorTrimMat;
  if (!esTrim && _gondorAshlarMat) return _gondorAshlarMat;
  const { map, bumpMap, roughnessMap } = obtenerTexturasPiedraProcedural("minas_tirith", 1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: esTrim ? 0xcac6bc : 0xe4e0d8,
    map,
    bumpMap,
    bumpScale: 0.25,
    roughnessMap,
    roughness: 0.84,
    metalness: 0.05,
    envMapIntensity: 1.0
  });
  marcarActivoCompartido(mat);
  if (esTrim) _gondorTrimMat = mat;
  else _gondorAshlarMat = mat;
  return mat;
}

// Fase 22A · Material PBR compartido de piedra tallada oscura enana de Moria (para usar con aplicarUVMundoCaja)
let _moriaStoneMat = null;
let _moriaTrimMat = null;
export function obtenerMaterialPiedraMoria(esTrim = false) {
  if (esTrim && _moriaTrimMat) return _moriaTrimMat;
  if (!esTrim && _moriaStoneMat) return _moriaStoneMat;
  const { map, bumpMap, roughnessMap } = obtenerTexturasPiedraProcedural("moria", 1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: esTrim ? 0x8690a6 : 0x6d7487,
    map,
    bumpMap,
    bumpScale: 0.25,
    roughnessMap,
    roughness: 0.86,
    metalness: 0.08,
    envMapIntensity: 0.9
  });
  marcarActivoCompartido(mat);
  if (esTrim) _moriaTrimMat = mat;
  else _moriaStoneMat = mat;
  return mat;
}

// Fase 22B · Materiales PBR compartidos de Isengard (piedra volcánica oscura, madera carbonizada y barro apisonado sin manchas ovaladas)
let _isengardStoneMat = null;
let _isengardTrimMat = null;
let _isengardWoodSharedMat = null;
let _isengardMudSharedMat = null;

export function obtenerMaterialPiedraIsengard(esTrim = false) {
  if (esTrim && _isengardTrimMat) return _isengardTrimMat;
  if (!esTrim && _isengardStoneMat) return _isengardStoneMat;
  const { map, bumpMap, roughnessMap } = obtenerTexturasPiedraProcedural("moria", 1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: esTrim ? 0x625e5c : 0x454347,
    map,
    bumpMap,
    bumpScale: 0.25,
    roughnessMap,
    roughness: 0.84,
    metalness: 0.14,
    envMapIntensity: 0.95
  });
  marcarActivoCompartido(mat);
  if (esTrim) _isengardTrimMat = mat;
  else _isengardStoneMat = mat;
  return mat;
}

export function obtenerMaterialMaderaIsengard() {
  if (_isengardWoodSharedMat) return _isengardWoodSharedMat;
  const { map, bumpMap } = obtenerTexturasMaderaOscuraIsengard(1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x8f7a66,
    map,
    bumpMap,
    bumpScale: 0.22,
    roughnessMap: bumpMap,
    roughness: 0.88,
    metalness: 0.06,
    envMapIntensity: 0.8
  });
  marcarActivoCompartido(mat);
  _isengardWoodSharedMat = mat;
  return mat;
}

export function obtenerMaterialBarroIsengard() {
  if (_isengardMudSharedMat) return _isengardMudSharedMat;
  const { map, bumpMap } = obtenerTexturasSueloIsengard(4, 4);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x9c9186,
    map,
    bumpMap,
    bumpScale: 0.20,
    roughnessMap: bumpMap,
    roughness: 0.92,
    metalness: 0.05,
    vertexColors: false
  });
  marcarActivoCompartido(mat);
  _isengardMudSharedMat = mat;
  return mat;
}

// Fase 22C · Materiales PBR compartidos del Abismo de Helm (piedra caliza oscura húmeda de Rohan + madera mojada)
let _helmStoneMat = null;
let _helmTrimMat = null;
export function obtenerMaterialPiedraHelm(esTrim = false) {
  if (esTrim && _helmTrimMat) return _helmTrimMat;
  if (!esTrim && _helmStoneMat) return _helmStoneMat;
  const { map, bumpMap, roughnessMap } = obtenerTexturasPiedraProcedural("helm", 1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: esTrim ? 0x8f9db3 : 0x707e94,
    map,
    bumpMap,
    bumpScale: 0.25,
    roughnessMap,
    roughness: 0.62,
    metalness: 0.14,
    envMapIntensity: 1.05
  });
  marcarActivoCompartido(mat);
  if (esTrim) _helmTrimMat = mat;
  else _helmStoneMat = mat;
  return mat;
}

// Fase 22D · Materiales PBR compartidos de Mordor (basalto volcánico negro/ceniza y piedra quemada oscura con UV mundo 4m)
let _mordorBasaltMat = null;
let _mordorTrimMat = null;
export function obtenerMaterialBasaltoMordor(esTrim = false) {
  if (esTrim && _mordorTrimMat) return _mordorTrimMat;
  if (!esTrim && _mordorBasaltMat) return _mordorBasaltMat;
  const { map, bumpMap, roughnessMap } = obtenerTexturasPiedraProcedural("moria", 1, 1);
  const mat = new THREE.MeshStandardMaterial({
    color: esTrim ? 0x543c36 : 0x382825,
    map,
    bumpMap,
    bumpScale: 0.26,
    roughnessMap,
    roughness: 0.88,
    metalness: 0.16,
    envMapIntensity: 0.9
  });
  marcarActivoCompartido(mat);
  if (esTrim) _mordorTrimMat = mat;
  else _mordorBasaltMat = mat;
  return mat;
}

// Calcula UVs por cara de cualquier BoxGeometry en escala real (tileSize = 4m) para que muros largos, escaleras y suelos nunca se estiren
export function aplicarUVMundoCaja(mesh, tileSize = 4.0) {
  if (!mesh || !mesh.geometry) return mesh;
  const geo = mesh.geometry;
  const pos = geo.attributes && geo.attributes.position;
  const norm = geo.attributes && geo.attributes.normal;
  const uv = geo.attributes && geo.attributes.uv;
  if (!pos || !norm || !uv) return mesh;
  const sx = Math.abs(mesh.scale ? mesh.scale.x : 1);
  const sy = Math.abs(mesh.scale ? mesh.scale.y : 1);
  const sz = Math.abs(mesh.scale ? mesh.scale.z : 1);
  const inv = 1.0 / Math.max(0.5, tileSize);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * sx, y = pos.getY(i) * sy, z = pos.getZ(i) * sz;
    const nx = Math.abs(norm.getX(i)), ny = Math.abs(norm.getY(i)), nz = Math.abs(norm.getZ(i));
    if (ny >= nx && ny >= nz) {
      uv.setXY(i, x * inv, z * inv);
    } else if (nx >= nz) {
      uv.setXY(i, z * inv, y * inv);
    } else {
      uv.setXY(i, x * inv, y * inv);
    }
  }
  uv.needsUpdate = true;
  if (!mesh.userData) mesh.userData = {};
  mesh.userData.uvMundoAplicado = true;
  return mesh;
}

// Fase 20A · Agua semitransparente reflectante con textura de ondas suaves para la Fuente de Minas Tirith
let _fountainWaterMatCache = null;
export function crearMaterialAguaFuente() {
  if (_fountainWaterMatCache) return _fountainWaterMatCache;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  const g = c.getContext("2d");
  g.fillStyle = "#808080";
  g.fillRect(0, 0, size, size);
  for (let r = 12; r < 126; r += 11) {
    g.strokeStyle = r % 22 === 12 ? "rgba(235,235,235,0.65)" : "rgba(45,45,45,0.55)";
    g.lineWidth = 3.2;
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
    g.stroke();
  }
  const rippleTex = new THREE.CanvasTexture(c);
  rippleTex.wrapS = rippleTex.wrapT = THREE.RepeatWrapping;
  rippleTex.userData = { sharedAsset: true };

  const mat = new THREE.MeshStandardMaterial({
    color: 0x3b84a8,
    bumpMap: rippleTex,
    bumpScale: 0.14,
    roughness: 0.12,
    metalness: 0.28,
    envMapIntensity: 1.6,
    transparent: true,
    opacity: 0.78
  });
  marcarActivoCompartido(mat);
  _fountainWaterMatCache = mat;
  return mat;
}

export function obtenerMaterialPBRBioma(bioma, tipo = "suelo", repOverride = null, usarVertexColors = null) {
  const cfgBioma = PBR_BIOMA_RUTAS[bioma] || PBR_BIOMA_RUTAS.minas_tirith;
  const cfg = cfgBioma[tipo] || cfgBioma.suelo;
  const rx = repOverride ? repOverride[0] : cfg.rep[0];
  const ry = repOverride ? repOverride[1] : cfg.rep[1];
  const vc = usarVertexColors !== null ? Boolean(usarVertexColors) : (tipo === "suelo");
  const cacheKey = `${bioma}_${tipo}_${rx}x${ry}_${vc ? "vc" : "std"}`;
  if (pbrMaterialCache[cacheKey]) return pbrMaterialCache[cacheKey];

  // Fase 19 · Tablones de madera oscura envejecida para pasarelas/rampas de Isengard
  if (bioma === "isengard" && tipo === "madera") {
    const { map, bumpMap } = obtenerTexturasMaderaOscuraIsengard(rx, ry);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xa8947e,
      map,
      bumpMap,
      bumpScale: 0.20,
      roughnessMap: bumpMap,
      roughness: 0.88,
      metalness: 0.06,
      vertexColors: false
    });
    marcarActivoCompartido(mat);
    pbrMaterialCache[cacheKey] = mat;
    return mat;
  }

  // Fase 19 · Piedra PBR procedural 512x512 con contraste, juntas oscuras, grano y relieve (Minas Tirith, Moria y Helm)
  if ((bioma === "minas_tirith" || bioma === "moria" || bioma === "helm") && tipo === "muros") {
    const { map, bumpMap, roughnessMap } = obtenerTexturasPiedraProcedural(bioma, rx, ry);
    const mat = new THREE.MeshStandardMaterial({
      color: bioma === "minas_tirith" ? 0xdad6ce : (bioma === "helm" ? 0xaebad0 : 0x9aa4b8),
      map,
      bumpMap,
      bumpScale: bioma === "minas_tirith" ? 0.20 : 0.22,
      roughnessMap,
      roughness: bioma === "helm" ? 0.78 : 0.86,
      metalness: bioma === "helm" ? 0.10 : 0.05,
      vertexColors: false
    });
    marcarActivoCompartido(mat);
    pbrMaterialCache[cacheKey] = mat;
    return mat;
  }

  // Fase 11B + 15A + 19 · Suelo/gravilla de Isengard sin manchas ovaladas (tierra húmeda y grava continua)
  if (bioma === "isengard" && (tipo === "suelo" || tipo === "gravilla")) {
    const { map, bumpMap } = obtenerTexturasSueloIsengard(Math.max(4, Math.round(rx * 0.65)), Math.max(4, Math.round(ry * 0.65)));
    const mat = new THREE.MeshStandardMaterial({
      color: tipo === "gravilla" ? 0x8a7f74 : 0xb2a69a,
      map,
      bumpMap,
      bumpScale: 0.20,
      roughnessMap: bumpMap,
      roughness: tipo === "gravilla" ? 0.96 : 0.90,
      metalness: 0.05,
      vertexColors: false
    });
    marcarActivoCompartido(mat);
    pbrMaterialCache[cacheKey] = mat;
    return mat;
  }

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
    bumpScale: 0.19,
    roughness: cfg.rough,
    metalness: bioma === "helm" ? 0.12 : 0.05,
    vertexColors: vc
  });
  marcarActivoCompartido(mat);
  pbrMaterialCache[cacheKey] = mat;
  return mat;
}

// Pool fijo de 5 PointLight cálidas parpadeantes en los 5 braseros/hogueras más cercanos al jugador (60 FPS estables)
const MAX_ACTIVE_FIRE_LIGHTS = 5;
const firePointLightPool = [];
for (let i = 0; i < MAX_ACTIVE_FIRE_LIGHTS; i++) {
  const pl = new THREE.PointLight(0xff8a2b, 0, 18, 1.6);
  pl.castShadow = false;
  pl.position.set(0, -50, 0);
  scene.add(pl);
  firePointLightPool.push({ light: pl, phase: i * 1.9 });
}

// Textura procedural orgánica de llama suave (CERO ConeGeometry: planos cruzados difuminados + chispas ascendentes)
function crearTexturaLlamaOrganica(esNucleo = false) {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 96;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 68, 2, 32, 48, esNucleo ? 22 : 34);
  if (esNucleo) {
    grad.addColorStop(0.0, "rgba(255, 252, 224, 1.0)");
    grad.addColorStop(0.42, "rgba(255, 214, 102, 0.85)");
    grad.addColorStop(0.75, "rgba(255, 132, 32, 0.30)");
    grad.addColorStop(1.0, "rgba(255, 80, 0, 0.0)");
  } else {
    grad.addColorStop(0.0, "rgba(255, 196, 84, 0.92)");
    grad.addColorStop(0.38, "rgba(255, 108, 22, 0.72)");
    grad.addColorStop(0.72, "rgba(204, 42, 8, 0.28)");
    grad.addColorStop(1.0, "rgba(120, 12, 0, 0.0)");
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { sharedAsset: true };
  return tex;
}

// Textura radial circular suave 64x64 para chispas de braseros y partículas (elimina cuadrados planos)
export function crearTexturaParticulaCircularSuave() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.35, "rgba(255, 255, 255, 0.78)");
  grad.addColorStop(0.70, "rgba(255, 255, 255, 0.24)");
  grad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { sharedAsset: true };
  return tex;
}

const SOFT_SPARK_TEX = crearTexturaParticulaCircularSuave();
const FLAME_OUTER_GEO = new THREE.PlaneGeometry(0.82, 1.18);
const FLAME_INNER_GEO = new THREE.PlaneGeometry(0.46, 0.76);
const SPARK_GEO = new THREE.PlaneGeometry(0.11, 0.11);
const FLAME_OUTER_MAT = new THREE.MeshBasicMaterial({
  map: crearTexturaLlamaOrganica(false), transparent: true, opacity: 0.90,
  blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
});
const FLAME_INNER_MAT = new THREE.MeshBasicMaterial({
  map: crearTexturaLlamaOrganica(true), transparent: true, opacity: 0.96,
  blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
});
const SPARK_MAT = new THREE.MeshBasicMaterial({
  color: 0xffcc55, map: SOFT_SPARK_TEX, transparent: true, opacity: 0.90,
  alphaTest: 0.02, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
});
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

const BRAZIER_IRON_MAT = new THREE.MeshStandardMaterial({ color: 0x26282e, roughness: 0.62, metalness: 0.45 });
const BRAZIER_COAL_MAT = new THREE.MeshStandardMaterial({ color: 0x3a1408, emissive: 0xff4500, emissiveIntensity: 1.4, roughness: 0.85 });
const BRAZIER_BASE_GEO = new THREE.CylinderGeometry(0.58, 0.36, 0.42, 8);
const BRAZIER_COAL_GEO = new THREE.CylinderGeometry(0.46, 0.36, 0.10, 8);
for (const a of [BRAZIER_IRON_MAT, BRAZIER_COAL_MAT, BRAZIER_BASE_GEO, BRAZIER_COAL_GEO]) {
  a.userData = { sharedAsset: true };
}

export function crearLlamaYChispas3D(parent, x, y, z, escala = 1.0) {
  const grp = new THREE.Group();
  grp.position.set(x, y, z);

  // Fase 20A · Todo fuego cerca del suelo incluye cuenco de brasero en hierro/brasas (cero llamas sueltas clavadas en piedra)
  if (escala >= 0.75 && (y % 1) < 0.75) {
    const bowl = new THREE.Mesh(BRAZIER_BASE_GEO, BRAZIER_IRON_MAT);
    bowl.position.y = -0.05;
    bowl.scale.setScalar(escala * 0.85);
    bowl.userData.skipPBR = true;
    const coals = new THREE.Mesh(BRAZIER_COAL_GEO, BRAZIER_COAL_MAT);
    coals.position.y = 0.14 * escala;
    coals.scale.setScalar(escala * 0.85);
    coals.userData.skipPBR = true;
    grp.add(bowl, coals);
  }

  // Planos cruzados orgánicos (visibles desde cualquier ángulo, 0 conos amarillos)
  const outer = new THREE.Group();
  outer.position.y = 0.46 * escala;
  const o1 = new THREE.Mesh(FLAME_OUTER_GEO, FLAME_OUTER_MAT);
  const o2 = new THREE.Mesh(FLAME_OUTER_GEO, FLAME_OUTER_MAT);
  o2.rotation.y = Math.PI / 2;
  outer.add(o1, o2);
  outer.scale.setScalar(escala);
  grp.add(outer);

  const inner = new THREE.Group();
  inner.position.y = 0.34 * escala;
  const i1 = new THREE.Mesh(FLAME_INNER_GEO, FLAME_INNER_MAT);
  const i2 = new THREE.Mesh(FLAME_INNER_GEO, FLAME_INNER_MAT);
  i2.rotation.y = Math.PI / 2;
  inner.add(i1, i2);
  inner.scale.setScalar(escala);
  grp.add(inner);

  const sparks = [];
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(SPARK_GEO, SPARK_MAT);
    sp.userData = { phase: i * 1.25 + Math.random() * 2.0, rad: (0.14 + Math.random() * 0.24) * escala, hMax: (1.35 + Math.random() * 0.7) * escala };
    grp.add(sp);
    sparks.push(sp);
  }
  parent.add(grp);
  activeFireEmitters.push({ x, y: y + 0.55 * escala, z, outer, inner, sparks, escala, phase: Math.random() * 6.28 });
  return grp;
}

// Anima las llamas/chispas reales y recoloca el pool fijo de 4 PointLight en los 4 fuegos más cercanos a Aragorn
export function actualizarFuegosActivos() {
  if (activeFireEmitters.length === 0) return;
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

// Fase 8B: aplica materiales PBR reales a TODA geometría estructural (muros, suelos, techos de pasadizos,
// escaleras, rampas, pilares y plataformas) con UV repeat proporcional al tamaño real y sin z-fighting.
export function aplicarMaterialesPBRAlEscenario(bioma, grupoEsc) {
  if (!grupoEsc || !PBR_BIOMA_RUTAS[bioma]) return;
  const matSuelo = obtenerMaterialPBRBioma(bioma, "suelo");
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

    // Detecta cualquier cono o cilindro cónico amarillo/naranja primitivo de braseros/antorchas y lo sustituye por llama/chispas 3D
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
    if (n.userData && (n.userData.skipPBR || n.userData.uvMundoAplicado)) return;
    if (state.roomCrateMeshes && state.roomCrateMeshes.includes(n)) return;

    if (geoType === "PlaneGeometry") {
      n.frustumCulled = false;
      if (m.vertexColors) {
        // Suelo principal subdividido: en todos los niveles reconstruidos permanece 100% plano (sin montículos)
        n.material = matSuelo;
        if (bioma !== "minas_tirith" && bioma !== "moria" && bioma !== "isengard" && bioma !== "helm" && bioma !== "mordor" && !n.userData._relieveAplicado) {
          n.userData._relieveAplicado = true;
          aplicarRelieveOrganicoMalla(n, 0.05, 0.34, "suelo", true);
        }
      } else {
        // Techos de pasadizos, rampas o planos de piedra: UV repeat proporcional + relieve sutil
        const gp = n.geometry.parameters || {};
        const pw = (gp.width || 8) * Math.abs(n.scale.x || 1);
        const ph = (gp.height || 8) * Math.abs(n.scale.y || 1);
        const repU = Math.max(1, Math.round(pw / 3.4));
        const repV = Math.max(1, Math.round(ph / 3.4));
        n.material = obtenerMaterialPBRBioma(bioma, "muros", [repU, repV]);
      }
    } else if (geoType === "IcosahedronGeometry" || geoType === "DodecahedronGeometry") {
      // Peñascos y muros rocosos low-poly con material PBR rocoso
      n.material = matRoca;
    } else if (geoType === "CylinderGeometry" && n.geometry.parameters) {
      const gp = n.geometry.parameters;
      const ch = (gp.height || 1) * Math.abs(n.scale.y || 1);
      const cr = Math.max(gp.radiusTop || 0.2, gp.radiusBottom || 0.2) * Math.abs(n.scale.x || 1);
      if (ch >= 0.45 || cr >= 0.38) {
        n.frustumCulled = false;
        const repU = Math.max(1, Math.round((cr * Math.PI * 2) / 3.0));
        const repV = Math.max(1, Math.round(Math.max(ch, 1.0) / 3.0));
        n.material = obtenerMaterialPBRBioma(bioma, "muros", [repU, repV]);
      }
    } else if (geoType === "BoxGeometry" && n.geometry.parameters) {
      n.frustumCulled = false;
      const gp = n.geometry.parameters;
      const pw = (gp.width || 0) * Math.abs(n.scale.x || 1);
      const ph = (gp.height || 0) * Math.abs(n.scale.y || 1);
      const pd = (gp.depth || 0) * Math.abs(n.scale.z || 1);
      if (Math.max(pw, pd) >= 0.18 && ph >= 0.06) {
        const spanHoriz = Math.max(pw, pd);
        const repU = Math.max(1, Math.round(spanHoriz / 3.0));
        const repV = Math.max(1, Math.round(Math.max(ph, Math.min(pw, pd), 1.0) / 3.0));
        const esSueloOEscalon = ph < 2.4 && !n.userData.esTechoPasadizo;
        // Subdivide y aplica relieve orgánico + variación tonal segura (solo si la geometría tiene atributo color válido)
        if (!n.userData._relieveAplicado && !n.userData.sinRelieveOrganico && spanHoriz >= 1.6) {
          n.userData._relieveAplicado = true;
          const sx = Math.max(2, Math.min(6, Math.round(pw / 2.0)));
          const sy = Math.max(1, Math.min(6, Math.round(ph / 2.0)));
          const sz = Math.max(2, Math.min(6, Math.round(pd / 2.0)));
          const oldGeo = n.geometry;
          n.geometry = new THREE.BoxGeometry(gp.width, gp.height, gp.depth, sx, sy, sz);
          if (oldGeo && !oldGeo.userData?.sharedAsset) oldGeo.dispose();
          const amp = esSueloOEscalon ? 0.04 : (n.userData.esPasadizo ? 0.12 : (bioma === "minas_tirith" ? 0.14 : 0.20));
          aplicarRelieveOrganicoMalla(n, amp, 0.56, esSueloOEscalon ? "suelo" : "muro", true);
        }
        // Fase 19 · Rampas/pasarelas de Isengard usan tablones de madera oscura PBR; Mordor grava mate; resto piedra PBR con UV proporcional
        const tipoPBR = esSueloOEscalon && bioma === "isengard"
          ? "madera"
          : (esSueloOEscalon && bioma === "mordor" ? "gravilla" : "muros");
        n.material = obtenerMaterialPBRBioma(bioma, tipoPBR, [repU, repV], Boolean(n.geometry.attributes.color));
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

// Fase 21 · Perfil de brillo e iluminación por bioma (Minas Tirith diurno intacto; Moria/Isengard/Helm/Mordor dramáticos y oscuros)
export function aplicarAtmosferaEpicaNivel(bioma) {
  const presets = {
    moria:        { exp: 0.68, envInt: 0.32, fog: 0x090c14, dens: 0.0085, bg: 0x080b12, sky: 0x455878, gnd: 0x161210, hInt: 0.52, dCol: 0x7a96c4, dInt: 0.85, aInt: 0.16, fCol: 0x5c7aa8, fInt: 0.32 },
    isengard:     { exp: 0.72, envInt: 0.38, fog: 0x211b17, dens: 0.0082, bg: 0x1c1714, sky: 0x627080, gnd: 0x201812, hInt: 0.60, dCol: 0xc29874, dInt: 1.05, aInt: 0.18, fCol: 0x9c6038, fInt: 0.35 },
    minas_tirith: { exp: 1.05, envInt: 0.85, fog: 0x3a404f, dens: 0.0056, bg: 0x343b4a, sky: 0xdce8ff, gnd: 0x6e665c, hInt: 1.05, dCol: 0xffd29e, dInt: 2.35, aInt: 0.36, fCol: 0x8da6cf, fInt: 0.45 },
    helm:         { exp: 0.64, envInt: 0.30, fog: 0x0b1320, dens: 0.0076, bg: 0x08101c, sky: 0x4a6994, gnd: 0x141a24, hInt: 0.48, dCol: 0x88b0e0, dInt: 0.82, aInt: 0.15, fCol: 0x5278a8, fInt: 0.30 },
    mordor:       { exp: 0.74, envInt: 0.36, fog: 0x290c06, dens: 0.0074, bg: 0x210905, sky: 0x783424, gnd: 0x2e1008, hInt: 0.56, dCol: 0xd96b38, dInt: 1.15, aInt: 0.18, fCol: 0xc7481c, fInt: 0.38 }
  };
  const p = presets[bioma] || presets.minas_tirith;
  if (renderer) renderer.toneMappingExposure = p.exp;
  if ("environmentIntensity" in scene) scene.environmentIntensity = p.envInt;
  state.currentBiomeExposure = p.exp;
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
  // Sincroniza los valores base para relámpagos de Helm y contraste pasadizo/plaza (Fase 10B)
  state.currentBiomeBaseDirInt = p.dInt;
  state.currentBiomeBaseAmbInt = p.aInt;
  state.currentBiomeBaseHemiInt = p.hInt;
  state.currentBiomeBaseFogHex = p.fog;
  state.currentBiomeBaseFogDens = p.dens;
}
