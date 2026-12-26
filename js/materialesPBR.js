import * as THREE from "three";
import { state, aragorn } from "./estado.js";
import {
  to3DX, to3DZ, getTerrainHeight3D,
  scene, ambientLight, hemiLight, dirLight, fillLight
} from "./escena.js";
import { marcarActivoCompartido } from "./modelosLoader.js";

// =========================================================================
// TEXTURAS PBR (Color + NormalGL + Roughness), ATMÓSFERA ÉPICA Y FUEGO REAL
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

// Relieve orgánico visible en vértices (modo "suelo" = ondulaciones suaves en Y; modo "muro" = salientes/entrantes perpendiculares)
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
    if (state.roomCrateMeshes && state.roomCrateMeshes.includes(n)) return;

    if (geoType === "PlaneGeometry") {
      if (m.vertexColors) {
        // Suelo principal subdividido en TODOS los niveles: material PBR + ondulación orgánica sutil
        n.material = matSuelo;
        if (!n.userData._relieveAplicado) {
          n.userData._relieveAplicado = true;
          aplicarRelieveOrganicoMalla(n, 0.06, 0.34, "suelo");
        }
      } else {
        // Techos de pasadizos, rampas o planos de piedra: UV repeat proporcional a su tamaño real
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
      if (ch >= 1.2 || cr >= 0.55) {
        const repU = Math.max(1, Math.round((cr * Math.PI * 2) / 3.0));
        const repV = Math.max(1, Math.round(ch / 3.0));
        n.material = obtenerMaterialPBRBioma(bioma, "muros", [repU, repV]);
      }
    } else if (geoType === "BoxGeometry" && n.geometry.parameters) {
      const gp = n.geometry.parameters;
      const pw = (gp.width || 0) * Math.abs(n.scale.x || 1);
      const ph = (gp.height || 0) * Math.abs(n.scale.y || 1);
      const pd = (gp.depth || 0) * Math.abs(n.scale.z || 1);
      if (Math.max(pw, pd) >= 0.45 && ph >= 0.10) {
        // UV repeat proporcional al tamaño real de cada muro, techo, viga, escalón o plataforma
        const spanHoriz = Math.max(pw, pd);
        const repU = Math.max(1, Math.round(spanHoriz / 3.2));
        const repV = Math.max(1, Math.round(Math.max(ph, Math.min(pw, pd), 1.0) / 3.0));
        n.material = obtenerMaterialPBRBioma(bioma, "muros", [repU, repV]);
        // Evita z-fighting en tapas/plataformas delgadas superpuestas
        if (ph <= 0.35 && spanHoriz >= 2.0 && !n.userData._zFightFixed) {
          n.userData._zFightFixed = true;
          n.position.y += 0.02;
        }
        // Subdivide realmente los muros exteriores/grandes y aplica salientes/entrantes orgánicos
        if (!n.userData._relieveAplicado && !n.userData.sinRelieveOrganico && ph >= 2.8 && spanHoriz >= 2.2) {
          n.userData._relieveAplicado = true;
          const sx = Math.max(2, Math.min(8, Math.round(pw / 1.6)));
          const sy = Math.max(2, Math.min(8, Math.round(ph / 1.7)));
          const sz = Math.max(2, Math.min(8, Math.round(pd / 1.6)));
          const oldGeo = n.geometry;
          n.geometry = new THREE.BoxGeometry(gp.width, gp.height, gp.depth, sx, sy, sz);
          if (oldGeo && !oldGeo.userData?.sharedAsset) oldGeo.dispose();
          aplicarRelieveOrganicoMalla(n, bioma === "minas_tirith" ? 0.28 : 0.40, 0.56, "muro");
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

// Atmósfera e iluminación épica con mayor legibilidad en Moria (1), Isengard (2), Helm (4) y Mordor (5)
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
