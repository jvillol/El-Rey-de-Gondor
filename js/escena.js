import * as THREE from "three";
import { CONFIG } from "./datos.js";
import {
  makeProceduralTexture, makeGrassTextureSet, makeDirtRoadTextureSet,
  makeRuinStoneTextureSet, woodCrateTex, makeRuinsGroundTextureSet,
  makeMoriaSlabTextureSet, makeWhiteMarbleTextureSet, makeDarkMudTextureSet,
  makeLeatherMaterial, chainmailMat, andurilBladeMat, aragornVestMat,
  aragornBracerMat, aragornCloakMat, aragornCoatMat, aragornHairMat,
  horseCoatMat, balrogBodyMat
} from "./materiales.js";
import {
  contactShadowTex, contactShadowMat, CONTACT_SHADOW_GEO,
  marcarTexturasCompartidas, marcarActivoCompartido
} from "./modelosLoader.js";
import { createAragorn3D } from "./modelosProcedurales.js";
import { state } from "./estado.js";

    export const stage = document.getElementById("gameStage");
    export const glCanvas = document.getElementById("glCanvas");
    export const hudCanvas = document.getElementById("hudCanvas");
    export const ctx = hudCanvas.getContext("2d");

    if (!ctx.roundRect) {
      ctx.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
    }
    import {
     to3DX, to3DZ, to2DX, to2DY, WATER_Y, getTerrainHeight2D, getTerrainHeight3D,
     renderer, scene, camera, camState, entityGroup, aragornMesh
    } from "./escena.js";

    // =========================================================================
    // 2. MOTOR 3D THREE.JS (ESCENA, CÁMARA, LUCES Y FÁBRICA DE MODELOS 3D)
    // =========================================================================
    export const S = CONFIG.worldScale;
    export const to3DX = (x) => (x - CONFIG.worldWidth / 2) * S;
    export const to3DZ = (y) => (y - CONFIG.worldHeight / 2) * S;
    export const to2DX = (wx) => wx / S + CONFIG.worldWidth / 2;
    export const to2DY = (wz) => wz / S + CONFIG.worldHeight / 2;

    // Altura de fluido (lava en Mordor) y relieve 3D adaptado a los 5 niveles (Moria, Isengard, Minas Tirith, Abismo de Helm y Mordor)
    export const WATER_Y = -0.15;
    export function biomeHasFluidPlane(bioma = state.activeBiomeType) {
      return bioma === "mordor";
    }

    export function getTerrainHeight3D(wx, wz) {
      // Nivel 1 - Minas de Moria: suelo subterráneo de grandes losas oscuras en 3 salas conectadas
      if (state.activeBiomeType === "moria") {
        let h = Math.sin(wx * 0.08) * Math.cos(wz * 0.08) * 0.06;
        if (wz < -26) {
          const f = Math.min(1, (-26 - wz) / 4.5);
          h = h * (1 - f) + 0.65 * f;
        } else if (wz > 33) {
          const f = Math.min(1, (wz - 33) / 4.0);
          h = h * (1 - f) + 0.22 * f;
        }
        if (Math.abs(wx) > 29) {
          const c = Math.min(1, (Math.abs(wx) - 29) / 22);
          h += c * c * 3.2;
        }
        return h;
      }

      // Nivel 3 - Minas Tirith y Nivel 4 - Abismo de Helm: patios pavimentados de mármol blanco o piedra gris de fortaleza
      if (state.activeBiomeType === "minas_tirith" || state.activeBiomeType === "helm") {
        let h = 0.22 + Math.sin(wx * 0.05) * Math.cos(wz * 0.05) * 0.14;
        if (Math.abs(wx) < 6.0) {
          const rf = 1 - Math.abs(wx) / 6.0;
          h = h * (1 - rf * 0.75) + 0.25 * (rf * 0.75);
        }
        if (wz > 33) {
          const f = Math.min(1, (wz - 33) / 4.5);
          h = h * (1 - f * 0.85) + 0.28 * (f * 0.85);
        } else if (wz < -26) {
          const f = Math.min(1, (-26 - wz) / 5.0);
          h = h * (1 - f * 0.90) + 0.95 * (f * 0.90);
        }
        if (Math.abs(wx) > 28) {
          const c = Math.min(1, (Math.abs(wx) - 28) / 24);
          h += c * c * 3.8;
        }
        return Math.max(0.08, h);
      }

      // Nivel 2 - Isengard: barro oscuro irregular con depresiones industriales laterales y explanada firme hacia Orthanc
      if (state.activeBiomeType === "isengard") {
        let h = 0.22 + Math.sin(wx * 0.065) * Math.cos(wz * 0.058) * 0.42 + Math.sin(wx * 0.13 + wz * 0.09) * 0.16;
        const roadD = Math.abs(wx - Math.sin(wz * 0.04) * 2.6);
        if (roadD < 5.4) {
          const rf = 1 - roadD / 5.4;
          h = h * (1 - rf * 0.72) + 0.26 * (rf * 0.72);
        }
        if (wz > 32.5) {
          const f = Math.min(1, (wz - 32.5) / 5.0);
          h = Math.max(0.22, h * (1 - f * 0.85) + 0.34 * (f * 0.85));
        } else if (wz < -25.5) {
          const f = Math.min(1, (-25.5 - wz) / 5.0);
          h = Math.max(0.32, h * (1 - f * 0.90) + 0.88 * (f * 0.90));
        }
        if (Math.abs(wx) > 28) {
          const c = Math.min(1, (Math.abs(wx) - 28) / 24);
          h += c * c * 3.9;
        }
        return Math.max(0.04, h);
      }

      // Nivel 5 - Mordor: suelo volcánico negro escarpado con canal de lava incandescente en Zona 2 y explanada de Barad-dûr en Zona 3
      let h = 0.28 + Math.sin(wx * 0.058) * Math.cos(wz * 0.054) * 0.64 + Math.sin(wx * 0.12 + wz * 0.09) * 0.20;
      const lavaCenter = 20.5 + Math.sin(wx * 0.07) * 2.4;
      const distLava = Math.abs(wz - lavaCenter);
      if (distLava < 7.8 && wz < 30.2 && wz > 10.0 && Math.abs(wx) > 4.2) {
        // Ríos laterales de magma brillante dejando un paso de roca volcánica central transitable
        const t = 1 - distLava / 7.8;
        h = h * (1 - t * 0.88) - t * t * 0.45;
      }
      const roadD = Math.abs(wx - Math.sin(wz * 0.04) * 2.8);
      if (roadD < 4.8) {
        const rf = 1 - roadD / 4.8;
        h = h * (1 - rf * 0.68) + 0.30 * (rf * 0.68);
      }
      if (wz > 32.5) {
        const f = Math.min(1, (wz - 32.5) / 5.0);
        h = Math.max(0.24, h * (1 - f * 0.84) + 0.40 * (f * 0.84));
      } else if (wz < -25.5) {
        const f = Math.min(1, (-25.5 - wz) / 5.0);
        h = Math.max(0.36, h * (1 - f * 0.90) + 0.96 * (f * 0.90));
      }
      if (Math.abs(wx) > 28) {
        const c = Math.min(1, (Math.abs(wx) - 28) / 24);
        h += c * c * 4.2;
      }
      return h;
    }
    export function getTerrainHeight2D(x, y) {
      return getTerrainHeight3D(to3DX(x), to3DZ(y));
    }

    export const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true });
    renderer.setSize(CONFIG.width, CONFIG.height, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    export const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xc89e68);
    scene.fog = new THREE.FogExp2(0xc89e68, 0.0052);

    // Cámara en tercera persona de mundo abierto (FOV dinámico al galopar)
    export const camera = new THREE.PerspectiveCamera(54, CONFIG.width / CONFIG.height, 0.4, 460);
    export const camState = {
      yaw: 0,                  // Ángulo horizontal actual (0 = mirando hacia Norte / -Z)
      targetYaw: 0,            // Ángulo deseado por el ratón (se alcanza con suavidad)
      pitch: 0.36,             // Inclinación actual
      targetPitch: 0.36,
      dist: 9.8,               // Distancia cercana en tercera persona
      sensitivity: 1.0,        // Multiplicador ajustable con las teclas - y +
      zSmooth: 0,              // Altura suavizada (para que los saltos no muevan bruscamente la cámara)
      curPos: new THREE.Vector3(0, 6, 12),
      curLook: new THREE.Vector3(0, 2, 0),
      pointerLocked: false
    };
    // Sensibilidad base del ratón (mucho más baja que antes para evitar mareos)
    export const MOUSE_YAW_SENS = 0.0011;
    export const MOUSE_PITCH_SENS = 0.0008;
    camera.position.copy(camState.curPos);
    camera.lookAt(camState.curLook);

    // Iluminación cinematográfica con HemisphereLight reforzada + Luz de relleno suave opuesta (evita espaldas negras a contraluz o en cuevas)
    export const ambientLight = new THREE.AmbientLight(0x8291a1, 0.44);
    scene.add(ambientLight);

    export const hemiLight = new THREE.HemisphereLight(0x7ab4eb, 0x5c7040, 1.15);
    hemiLight.position.set(0, 50, 0);
    scene.add(hemiLight);

    export const dirLight = new THREE.DirectionalLight(0xffbe73, 2.15);
    dirLight.position.set(-28, 40, -34);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1024, 1024);
    dirLight.shadow.camera.left = -34;
    dirLight.shadow.camera.right = 34;
    dirLight.shadow.camera.top = 34;
    dirLight.shadow.camera.bottom = -34;
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 130;
    dirLight.shadow.bias = -0.0006;
    dirLight.shadow.normalBias = 0.045;
    dirLight.shadow.radius = 1.6;
    scene.add(dirLight);
    scene.add(dirLight.target);

    // Luz direccional de relleno suave desde el hemisferio de la cámara (ilumina la espalda de Aragorn y los orcos a contraluz)
    export const fillLight = new THREE.DirectionalLight(0xb8d0eb, 0.88);
    fillLight.position.set(26, 22, 38);
    fillLight.castShadow = false;
    scene.add(fillLight);
    scene.add(fillLight.target);

    // Textura procedural de ondas de agua que se desplaza suavemente con la corriente del río
    export const sharedWaterBumpTex = (() => {
      const c = document.createElement("canvas");
      c.width = 256; c.height = 256;
      const g = c.getContext("2d");
      g.fillStyle = "#808080";
      g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 8) {
        for (let x = 0; x < 256; x += 8) {
          const v = Math.round(128 + Math.sin(x * 0.098 + Math.sin(y * 0.049) * 2.2) * 52 + Math.cos(y * 0.147 - x * 0.049) * 44);
          g.fillStyle = `rgb(${v},${v},${v})`;
          g.fillRect(x, y, 8, 8);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(24, 24);
      return tex;
    })();

    // Luz cálida cercana que acompaña a Aragorn desde el ángulo de cámara (evita siluetas oscuras en niveles nocturnos y cavernas)
    export const heroLight = new THREE.PointLight(0xffd699, 1.05, 24, 1.25);
    heroLight.position.set(0, 3.2, 2.5);
    scene.add(heroLight);

    // Cúpula celeste adaptada a los 5 niveles (1: Moria, 2: Isengard, 3: Minas Tirith, 4: Tormenta en Abismo de Helm, 5: Cielo rojo de Mordor)
    export function createPaintedSkyTexture(levelId) {
      const c = document.createElement("canvas");
      c.width = 1024; c.height = 512;
      const g = c.getContext("2d");
      const pal = {
        1: { mode: "cavern", zenith: "#030305", upper: "#050508", mid: "#08070c", low: "#0b090e", horizon: "#07060a", sun: "#22140c", cloudLit: "rgba(60, 35, 25, 0.06)", cloudShade: "rgba(2, 2, 4, 0.4)" },
        2: { mode: "industrial", zenith: "#14161a", upper: "#232529", mid: "#3b322b", low: "#573d2c", horizon: "#29221c", sun: "#ffb066", cloudLit: "rgba(255, 132, 62, 0.16)", cloudShade: "rgba(18, 16, 16, 0.34)" },
        3: { mode: "siege", zenith: "#1e2736", upper: "#3b4657", mid: "#6e6560", low: "#a6856e", horizon: "#7a6d64", sun: "#ffe8c8", cloudLit: "rgba(255, 210, 165, 0.18)", cloudShade: "rgba(42, 38, 44, 0.24)" },
        4: { mode: "storm", zenith: "#040811", upper: "#0a1322", mid: "#132136", low: "#192940", horizon: "#0f1826", sun: "#cfe4ff", cloudLit: "rgba(130, 175, 235, 0.13)", cloudShade: "rgba(4, 8, 16, 0.38)" },
        5: { mode: "volcanic", zenith: "#120303", upper: "#330806", mid: "#6e170c", low: "#b02f12", horizon: "#360f08", sun: "#ff5e14", cloudLit: "rgba(255, 92, 28, 0.24)", cloudShade: "rgba(16, 4, 4, 0.40)" }
      }[levelId] || { mode: "cavern", zenith: "#030305", upper: "#050508", mid: "#08070c", low: "#0b090e", horizon: "#07060a", sun: "#22140c", cloudLit: "rgba(60, 35, 25, 0.06)", cloudShade: "rgba(2, 2, 4, 0.4)" };

      const grd = g.createLinearGradient(0, 0, 0, 512);
      grd.addColorStop(0.0, pal.zenith);
      grd.addColorStop(0.22, pal.upper);
      grd.addColorStop(0.38, pal.mid);
      grd.addColorStop(0.48, pal.low);
      grd.addColorStop(0.53, pal.horizon);
      grd.addColorStop(1.0, pal.horizon);
      g.fillStyle = grd;
      g.fillRect(0, 0, 1024, 512);

      if (pal.mode === "storm") {
        // Cielo nocturno de tormenta cerrada en el Abismo de Helm con densos nubarrones y resplandor eléctrico
        const moonGlow = g.createRadialGradient(640, 140, 8, 640, 140, 210);
        moonGlow.addColorStop(0.0, "rgba(195, 224, 255, 0.38)");
        moonGlow.addColorStop(0.35, "rgba(110, 155, 215, 0.16)");
        moonGlow.addColorStop(1.0, "rgba(10, 20, 38, 0)");
        g.fillStyle = moonGlow;
        g.fillRect(410, 0, 460, 320);
      } else if (pal.mode === "cavern") {
        // Techo cavernoso subterráneo de roca oscura en Minas de Moria
        g.fillStyle = "#030306";
        for (let i = 0; i < 90; i++) {
          const cx = (i * 119) % 1024;
          const w = 18 + (i % 5) * 12;
          const h = 45 + (i % 7) * 24;
          g.beginPath();
          g.moveTo(cx - w, 0);
          g.lineTo(cx, h);
          g.lineTo(cx + w, 0);
          g.closePath();
          g.fill();
        }
      } else {
        // Resplandor de fraguas (Isengard), fuego de asedio (Minas Tirith) o volcán del Monte del Destino (Mordor)
        const sunU = 512, sunV = pal.mode === "volcanic" ? 210 : 188;
        const sunGlow = g.createRadialGradient(sunU, sunV, 6, sunU, sunV, 280);
        sunGlow.addColorStop(0.0, pal.sun);
        sunGlow.addColorStop(0.18, pal.mode === "volcanic" ? "rgba(255, 88, 22, 0.72)" : "rgba(255, 198, 128, 0.45)");
        sunGlow.addColorStop(0.50, pal.mode === "volcanic" ? "rgba(195, 32, 10, 0.34)" : "rgba(180, 110, 62, 0.18)");
        sunGlow.addColorStop(1.0, "rgba(0, 0, 0, 0)");
        g.fillStyle = sunGlow;
        g.fillRect(0, 0, 1024, 380);
      }

      if (pal.mode !== "cavern") {
        for (let i = 0; i < 64; i++) {
          const cx = (i * 167 + 40) % 1024;
          const cy = 58 + ((i * 73) % 175);
          const rx = 58 + (i % 6) * 26;
          const ry = 10 + (i % 4) * 5;
          g.fillStyle = pal.cloudShade;
          g.beginPath(); g.ellipse(cx, cy - 3, rx, ry, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = pal.cloudLit;
          g.beginPath(); g.ellipse(cx + 4, cy + 3, rx * 0.92, ry * 0.72, 0, 0, Math.PI * 2); g.fill();
        }
        g.fillStyle = pal.mode === "storm" ? "rgba(8, 15, 28, 0.55)" : (pal.mode === "volcanic" ? "rgba(36, 10, 8, 0.50)" : "rgba(54, 46, 44, 0.28)");
        g.beginPath();
        g.moveTo(0, 264);
        for (let x = 0; x <= 1024; x += 16) {
          const mh = Math.sin(x * 0.018) * 14 + Math.cos(x * 0.043) * 8 + Math.sin(x * 0.09) * 3;
          g.lineTo(x, 246 - Math.max(-4, mh));
        }
        g.lineTo(1024, 275);
        g.closePath();
        g.fill();
      }

      // Transición continua hacia la niebla del horizonte
      const mist = g.createLinearGradient(0, 204, 0, 276);
      mist.addColorStop(0, "rgba(0, 0, 0, 0)");
      mist.addColorStop(0.75, pal.horizon);
      mist.addColorStop(1, pal.horizon);
      g.fillStyle = mist;
      g.fillRect(0, 204, 1024, 96);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.userData = { sharedAsset: true };
      paintedSkyTexCache[levelId] = tex;
      return tex;
    }
    export const paintedSkyTexCache = {};

    export const skyGroup = new THREE.Group();
    export const skyDomeMat = new THREE.MeshBasicMaterial({ map: createPaintedSkyTexture(1), side: THREE.BackSide, fog: false, depthWrite: false });
    export const skyDome = new THREE.Mesh(new THREE.SphereGeometry(340, 36, 24), skyDomeMat);
    skyGroup.add(skyDome);
    export const celestialBodyMat = new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false });
    export const celestialBody = new THREE.Mesh(new THREE.SphereGeometry(8.5, 20, 20), celestialBodyMat);
    celestialBody.position.set(-135, 92, -160);
    skyGroup.add(celestialBody);
    export const horizonRingMat = new THREE.MeshBasicMaterial({ color: 0xcba06a, side: THREE.BackSide, transparent: true, opacity: 0.42, fog: false, depthWrite: false });
    export const horizonRing = new THREE.Mesh(new THREE.CylinderGeometry(325, 325, 68, 36, 1, true), horizonRingMat);
    horizonRing.position.y = 12;
    skyGroup.add(horizonRing);
    scene.add(skyGroup);

    // Motas de polvo y polen iluminadas por el sol de atardecer (sprite circular suave con mezcla aditiva)
    export function createSunlitMoteTexture() {
      const c = document.createElement("canvas");
      c.width = 64; c.height = 64;
      const g = c.getContext("2d");
      const rad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      rad.addColorStop(0.0, "rgba(255, 252, 230, 1)");
      rad.addColorStop(0.35, "rgba(255, 228, 155, 0.65)");
      rad.addColorStop(0.75, "rgba(255, 195, 100, 0.16)");
      rad.addColorStop(1.0, "rgba(255, 180, 80, 0)");
      g.fillStyle = rad;
      g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.userData = { sharedAsset: true };
      return tex;
    }

    export const ambCount = 170;
    export const ambPositions = new Float32Array(ambCount * 3);
    export const ambPhases = new Float32Array(ambCount);
    for (let i = 0; i < ambCount; i++) {
      ambPositions[i * 3] = (Math.random() - 0.5) * 58;
      ambPositions[i * 3 + 1] = 0.5 + Math.random() * 13.5;
      ambPositions[i * 3 + 2] = (Math.random() - 0.5) * 58;
      ambPhases[i] = Math.random() * Math.PI * 2;
    }
    export const ambGeo = new THREE.BufferGeometry();
    ambGeo.setAttribute("position", new THREE.BufferAttribute(ambPositions, 3));
    export const ambMat = new THREE.PointsMaterial({
      color: 0xffe6a3,
      map: createSunlitMoteTexture(),
      size: 0.34,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    export const ambParticles = new THREE.Points(ambGeo, ambMat);
    scene.add(ambParticles);

    // Luces puntuales dinámicas del bioma actual (hogueras, antorchas y braseros; viven dentro de grupoEscenario)
    export const torchLights = [];
    export const campBonfire3D = [
      { x: 6.5, z: 14.5 },   // Zona 2: Hoguera de vanguardia junto al vado/camino
      { x: -15.5, z: 1.5 },  // Zona 2: Puesto de emboscada oeste
      { x: 15.5, z: -9.5 }   // Zona 2: Puesto de guardia norte antes de la Puerta de Niebla
    ];
    export const waterRipples = [];

    // Textura procedural animada para la Puerta de Niebla dorada estilo Dark Souls / Elden Ring
    export const sharedFogGateTex = (() => {
      const c = document.createElement("canvas");
      c.width = 256; c.height = 256;
      const g = c.getContext("2d");
      g.fillStyle = "#8c6518";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 160; i++) {
        const x = (i * 53) % 256;
        const y = (i * 97) % 256;
        const rx = 22 + (i % 5) * 14;
        const ry = 14 + (i % 4) * 10;
        const grd = g.createRadialGradient(x, y, 2, x, y, rx);
        grd.addColorStop(0, i % 3 === 0 ? "rgba(255, 248, 200, 0.55)" : "rgba(255, 210, 95, 0.42)");
        grd.addColorStop(1, "rgba(180, 125, 25, 0)");
        g.fillStyle = grd;
        g.beginPath(); g.ellipse(x, y, rx, ry, (i % 6) * 0.4, 0, Math.PI * 2); g.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 2);
      return tex;
    })();

    // Grupo principal del escenario por bioma (grupoEscenario) + grupos de entidades y efectos
    export const grupoEscenario = new THREE.Group();
    grupoEscenario.name = "grupoEscenario";
    export const roomGroup = grupoEscenario;
    export const entityGroup = new THREE.Group();
    export const fxGroup = new THREE.Group();
    scene.add(grupoEscenario);
    scene.add(entityGroup);
    scene.add(fxGroup);

    // Raycaster para apuntar en 360° exacto sobre el suelo 3D
    export const raycaster = new THREE.Raycaster();
    export const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    export const rayHitPoint = new THREE.Vector3();

    // Proyecta un punto 3D del mundo a coordenadas de pantalla 2D (para barras de vida y textos)
    export const projVec = new THREE.Vector3();
    export function project3DToScreen(wx, wy, wz) {
      projVec.set(wx, wy, wz);
      projVec.project(camera);
      return {
        x: (projVec.x * 0.5 + 0.5) * CONFIG.width,
        y: (-projVec.y * 0.5 + 0.5) * CONFIG.height,
        visible: projVec.z >= -1 && projVec.z <= 1
      };
    }

    export function clearGroup(grp) {
      while (grp.children.length > 0) grp.remove(grp.children[0]);
    }

    export const fallbackTrunkMat = new THREE.MeshStandardMaterial({ color: 0x3b281b, roughness: 0.94, metalness: 0.02, flatShading: true });
    export const fallbackLeafMats = [
      new THREE.MeshStandardMaterial({ color: 0x2f5927, roughness: 0.86, metalness: 0.02, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x4a6b28, roughness: 0.86, metalness: 0.02, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0xc29027, roughness: 0.84, metalness: 0.03, flatShading: true })
    ];


 export const sharedGrassTexSet = makeGrassTextureSet(32, 32);
    export const sharedDirtRoadTexSet = makeDirtRoadTextureSet(2, 34);
    export const sharedRuinsGroundTexSet = makeRuinsGroundTexSetSafe();
    function makeRuinsGroundTexSetSafe() { return makeRuinsGroundTextureSet(30, 30); }
    export const sharedMoriaSlabTexSet = makeMoriaSlabTextureSet(30, 30);
    export const sharedWhiteMarbleTexSet = makeWhiteMarbleTextureSet(28, 28);
    export const sharedDarkMudTexSet = makeDarkMudTextureSet(30, 30);
    for (const ts of [sharedGrassTexSet, sharedDirtRoadTexSet, sharedRuinsGroundTexSet, sharedMoriaSlabTexSet, sharedWhiteMarbleTexSet, sharedDarkMudTexSet]) {
      marcarTexturasCompartidas(ts);
    }
    for (const tex of [woodCrateTex, contactShadowTex, sharedWaterBumpTex, sharedFogGateTex]) {
      if (tex) tex.userData = { ...(tex.userData || {}), sharedAsset: true };
    }
    for (const mat of [contactShadowMat, chainmailMat, andurilBladeMat, aragornVestMat, aragornBracerMat, aragornCloakMat, aragornCoatMat, aragornHairMat, horseCoatMat, balrogBodyMat, fallbackTrunkMat, ...fallbackLeafMats]) {
      marcarActivoCompartido(mat);
    }

    const ruinStoneTexCache = {};
    export function getRuinStoneSetForLevel(level) {
      if (!ruinStoneTexCache[level.id]) {
        const hexStr = (h) => "#" + h.toString(16).padStart(6, "0");
        const mortar = level.bioma === "minas_tirith" ? "#8c877d" : "#17171a";
        const setObj = {
          wall: makeRuinStoneTextureSet(hexStr(level.wallHex), mortar, "#4d6130", 5, 2, false),
          block: makeRuinStoneTextureSet(hexStr(level.rockHex), mortar, "#46592c", 3, 2, false)
        };
        marcarTexturasCompartidas(setObj.wall);
        marcarTexturasCompartidas(setObj.block);
        ruinStoneTexCache[level.id] = setObj;
      }
      return ruinStoneTexCache[level.id];
    }


    export const sharedWoodPlankMat = makeLeatherMaterial("#593a20", "#2e1c0e", "#785130", 2, 2, true);
    marcarActivoCompartido(sharedWoodPlankMat);
    export const sharedLavaFloorTex = makeProceduralTexture("#ffffff", "#170d0a", "#ff5912", "lava", 26, 26);
    export const sharedLavaBumpTex = makeProceduralTexture("#808080", "#181818", "#f0f0f0", "lava", 26, 26);
    sharedLavaBumpTex.colorSpace = THREE.NoColorSpace;
    sharedLavaFloorTex.userData = { sharedAsset: true };
    sharedLavaBumpTex.userData = { sharedAsset: true };
    marcarActivoCompartido(CONTACT_SHADOW_GEO);
    export const sharedTorchHaloGeo = new THREE.SphereGeometry(0.66, 8, 8);
    marcarActivoCompartido(sharedTorchHaloGeo);

    // Sustituye PointLight por halo emisivo/aditivo compartido en antorchas y braseros (0 luces dinámicas añadidas/quitadas)
    export function addBiomePointLight(x, y, z, colorHex = 0xff8c29, baseInt = 5.4, distance = 32, phase = 0) {
      const haloMat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const halo = new THREE.Mesh(sharedTorchHaloGeo, haloMat);
      halo.position.set(x, y - 0.22, z);
      halo.castShadow = false;
      halo.receiveShadow = false;
      grupoEscenario.add(halo);
      torchLights.push({ mesh: halo, mat: haloMat, baseOpacity: 0.34, phase });
      return halo;
    }


    export const aragornMesh = createAragorn3D();
    marcarActivoCompartido(aragornMesh);
    entityGroup.add(aragornMesh);
