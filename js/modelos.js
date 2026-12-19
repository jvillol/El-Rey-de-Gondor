import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { AJUSTES_MODELOS } from "./datos.js";
import {
  makeProceduralTexture, makeMat, addBox, addCyl, addSphere,
  makeLeatherMaterial, makeFabricMaterial, makeHairMaterial,
  chainmailMat, andurilBladeMat, aragornVestMat, aragornBracerMat,
  aragornCloakMat, aragornCoatMat, aragornHairMat, horseCoatMat,
  balrogBodyMat, woodCrateTex
} from "./materiales.js";

const ESCALA_ARBOL = AJUSTES_MODELOS.arbol.escala;
const RUTA_MODELO_ARBOL = AJUSTES_MODELOS.arbol.ruta;
const ESCALA_CABALLO = AJUSTES_MODELOS.caballo.escala;
const RUTA_MODELO_CABALLO = AJUSTES_MODELOS.caballo.ruta;

 // Sombra suave de contacto (Ambient Occlusion bajo los pies) para que ningún personaje parezca flotar dentro de zonas de sombra
    export const contactShadowTex = (() => {
      const c = document.createElement("canvas");
      c.width = 64; c.height = 64;
      const g = c.getContext("2d");
      const rad = g.createRadialGradient(32, 32, 3, 32, 32, 30);
      rad.addColorStop(0.0, "rgba(10, 12, 10, 0.58)");
      rad.addColorStop(0.55, "rgba(10, 12, 10, 0.26)");
      rad.addColorStop(1.0, "rgba(10, 12, 10, 0)");
      g.fillStyle = rad;
      g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    export const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });
    export const CONTACT_SHADOW_GEO = new THREE.PlaneGeometry(2, 2);
    export function addContactShadow(parent, radius = 0.85) {
      const disc = new THREE.Mesh(CONTACT_SHADOW_GEO, contactShadowMat);
      disc.userData.keepGeo = true;
      disc.scale.set(radius, radius, 1);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.035;
      disc.renderOrder = 1;
      parent.add(disc);
      return disc;
    }
    // --- MODELO 3D DE BREGO / CORCEL (USA modelos/caballo.glb CON ANIMACIONES REALES + RESPALDO PROCEDURAL) ---
    export const activeHorseContainers = new Set();
    export let modeloCaballoGLTF = null;

    function buildHorseSaddle3D(isDarkSteed = false) {
      const sGrp = new THREE.Group();
      const saddleMat = isDarkSteed
        ? makeMat(0x1a1e26, 0.42, 0.72)
        : makeLeatherMaterial("#4a221b", "#240f0b", "#6b3328", 1, 1, true);
      const trimGold = isDarkSteed ? makeMat(0xb8c6d4, 0.25, 0.92) : makeMat(0xd9b55f, 0.3, 0.85);
      const bagLeather = isDarkSteed
        ? makeMat(0x11141a, 0.6, 0.3)
        : makeLeatherMaterial("#2e1c12", "#170d08", "#472d1e", 1, 1, false);

      addBox(sGrp, 0.92, 0.16, 0.86, 0, 0, 0.04, saddleMat);
      const pommel = addCyl(sGrp, 0.24, 0.32, 0.26, 0, 0.15, 0.38, saddleMat, 10);
      pommel.rotation.x = 0.25;
      addSphere(sGrp, 0.065, -0.17, 0.16, 0.44, trimGold, 8);
      addSphere(sGrp, 0.065, 0.17, 0.16, 0.44, trimGold, 8);
      addCapsule(sGrp, 0.13, 0.32, -0.50, -0.28, -0.24, bagLeather);
      addCapsule(sGrp, 0.13, 0.32, 0.50, -0.28, -0.24, bagLeather);
      return sGrp;
    }

    function aplicarGLBEnContenedorCaballo(container) {
      if (!modeloCaballoGLTF || !container) return;
      const opts = container.userData.horseOpts || {};
      const isDarkSteed = Boolean(opts.isDarkSteed);
      const initialAnim = opts.initialAnim || "Idle";

      // Elimina el cuerpo provisional conservando hijos externos (como el anillo dorado de recogida)
      if (container.userData.bodyRoot) {
        container.remove(container.userData.bodyRoot);
      }

      const bodyRoot = new THREE.Group();
      const clonGLB = SkeletonUtils.clone(modeloCaballoGLTF.scene);
      const darkSteedMat = isDarkSteed ? makeMat(0x12151c, 0.52, 0.42) : null;
      const redEyeMat = isDarkSteed ? makeMat(0xff1e1e, 0.1, 0.1, 0xff0000, 2.2) : null;

      clonGLB.traverse((nodo) => {
        if (nodo.isMesh) {
          nodo.castShadow = true;
          nodo.receiveShadow = true;
          nodo.frustumCulled = false;
          if (isDarkSteed) {
            const matName = (nodo.material && nodo.material.name) || "";
            if (matName.includes("Eye")) {
              nodo.material = redEyeMat;
            } else {
              nodo.material = darkSteedMat;
            }
          } else if (nodo.material && nodo.material.clone) {
            const m = nodo.material.clone();
            m.shadowSide = THREE.FrontSide;
            if (typeof m.roughness === "number") m.roughness = Math.min(0.86, m.roughness);
            nodo.material = m;
          }
        }
      });

      const s = modeloCaballoGLTF.factorBase * AJUSTES_MODELOS.caballo.escala;
      clonGLB.scale.setScalar(s);
      clonGLB.position.set(
        -modeloCaballoGLTF.centerX * s,
        -modeloCaballoGLTF.minY * s,
        -modeloCaballoGLTF.centerZ * s
      );
      bodyRoot.add(clonGLB);

      // Silla de montar de Gondor ajustada al lomo del modelo GLB
      const saddle = buildHorseSaddle3D(isDarkSteed);
      saddle.scale.setScalar(AJUSTES_MODELOS.caballo.escala);
      saddle.position.set(0, modeloCaballoGLTF.backY * AJUSTES_MODELOS.caballo.escala - 0.04, 0.06 * AJUSTES_MODELOS.caballo.escala);
      bodyRoot.add(saddle);

      bodyRoot.position.y = AJUSTES_MODELOS.caballo.alturaY || 0;
      bodyRoot.rotation.set(
        THREE.MathUtils.degToRad(AJUSTES_MODELOS.caballo.rotacion.x || 0),
        THREE.MathUtils.degToRad(AJUSTES_MODELOS.caballo.rotacion.y || 0),
        THREE.MathUtils.degToRad(AJUSTES_MODELOS.caballo.rotacion.z || 0)
      );

      container.add(bodyRoot);
      container.userData.bodyRoot = bodyRoot;
      container.userData.legs = [];

      // Configura AnimationMixer con las animaciones reales incluidas en modelos/caballo.glb
      if (modeloCaballoGLTF.animations && modeloCaballoGLTF.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(clonGLB);
        const actions = {};
        for (const clip of modeloCaballoGLTF.animations) {
          // Guarda tanto el nombre limpio ("Gallop") como el completo por si viene con prefijo ("AnimalArmature|Gallop")
          const cleanName = clip.name.includes("|") ? clip.name.split("|").pop() : clip.name;
          if (!actions[cleanName]) {
            actions[cleanName] = mixer.clipAction(clip);
          }
        }
        let currentName = null;
        const playAnim = (desiredName, timeScale = 1.0) => {
          const fallbackOrder = [desiredName, "Idle", "Walk", Object.keys(actions)[0]];
          let targetName = null;
          for (const candidate of fallbackOrder) {
            if (candidate && actions[candidate]) { targetName = candidate; break; }
          }
          if (!targetName) return;
          const nextAct = actions[targetName];
          nextAct.timeScale = timeScale;
          if (currentName === targetName) return;
          if (currentName && actions[currentName]) {
            nextAct.reset().play();
            actions[currentName].crossFadeTo(nextAct, 0.18, false);
          } else {
            nextAct.reset().play();
          }
          currentName = targetName;
        };
        playAnim(initialAnim, 1.0);
        // Desfase aleatorio sutil cuando está pastando en el prado
        if (initialAnim === "Eating" || initialAnim === "Idle") {
          mixer.update(Math.random() * 1.2);
        }
        container.userData.mixer = mixer;
        container.userData.playAnim = playAnim;
      }
    }

    function createProceduralBregoBody() {
      const g = new THREE.Group();
      const darkManeMat = makeHairMaterial("#17110d", "#0a0705", "#2e221b");
      const hoofMat = makeMat(0x110e0c, 0.45, 0.28);
      const saddleLeather = makeLeatherMaterial("#4a221b", "#240f0b", "#6b3328", 1, 1, true);
      const goldMat = makeMat(0xd9b55f, 0.3, 0.85);
      const darkLeather = makeLeatherMaterial("#2e1c12", "#170d08", "#472d1e", 1, 1, false);

      addCapsule(g, 0.62, 1.35, 0, 1.4, 0, horseCoatMat, Math.PI / 2, 0, 0);
      addSphere(g, 0.67, 0, 1.42, 0.88, horseCoatMat, 16);
      addSphere(g, 0.65, 0, 1.44, -0.88, horseCoatMat, 16);

      addBox(g, 1.32, 0.22, 1.05, 0, 1.92, 0.02, saddleLeather);
      const pommelArch = addCyl(g, 0.34, 0.42, 0.36, 0, 2.12, 0.48, saddleLeather, 12);
      pommelArch.rotation.x = 0.25;
      addSphere(g, 0.09, -0.22, 2.14, 0.56, goldMat, 10);
      addSphere(g, 0.09, 0.22, 2.14, 0.56, goldMat, 10);
      addSphere(g, 0.08, -0.24, 1.96, 0.54, goldMat, 10);
      addSphere(g, 0.08, 0.24, 1.96, 0.54, goldMat, 10);
      addCapsule(g, 0.18, 0.42, -0.72, 1.52, -0.34, darkLeather);
      addCapsule(g, 0.18, 0.42, 0.72, 1.52, -0.34, darkLeather);

      addCapsule(g, 0.36, 0.85, 0, 2.08, 1.08, horseCoatMat, 0.52, 0, 0);
      addCapsule(g, 0.26, 0.48, 0, 2.52, 1.56, horseCoatMat, 1.15, 0, 0);
      addCapsule(g, 0.19, 0.38, 0, 2.38, 2.02, horseCoatMat, 1.22, 0, 0);
      addSphere(g, 0.055, -0.22, 2.56, 1.66, makeMat(0x120d0a, 0.15), 8);
      addSphere(g, 0.055, 0.22, 2.56, 1.66, makeMat(0x120d0a, 0.15), 8);
      for (const sx of [-0.17, 0.17]) {
        addCyl(g, 0.02, 0.08, 0.32, sx, 2.86, 1.36, horseCoatMat, 8);
      }
      for (let m = 0; m < 5; m++) {
        addCapsule(g, 0.11, 0.36, 0, 1.92 + m * 0.17, 0.68 + m * 0.14, darkManeMat, 0.45, 0, 0);
      }
      addCyl(g, 0.21, 0.21, 0.05, 0, 2.36, 2.04, goldMat, 12).rotation.x = 1.22;

      const tail = new THREE.Group();
      tail.position.set(0, 1.62, -1.36);
      addCapsule(tail, 0.14, 0.95, 0, -0.45, -0.18, darkManeMat, -0.34, 0, 0);
      g.add(tail);

      const legs = [];
      for (const [lx, lz] of [[-0.42, 0.82], [0.42, 0.82], [-0.42, -0.82], [0.42, -0.82]]) {
        const leg = new THREE.Group();
        leg.position.set(lx, 1.12, lz);
        addCapsule(leg, 0.14, 0.36, 0, -0.24, 0, horseCoatMat);
        addCyl(leg, 0.11, 0.095, 0.46, 0, -0.68, 0, horseCoatMat, 10);
        addCyl(leg, 0.12, 0.15, 0.2, 0, -0.98, 0.02, hoofMat, 10);
        g.add(leg);
        legs.push(leg);
      }
      g.userData = { legs, tail };
      return g;
    }

    export function createBrego3D(opts = {}) {
      const container = new THREE.Group();
      container.userData = { legs: [], tail: null, bodyRoot: null, horseOpts: opts, mixer: null, playAnim: null };
      if (modeloCaballoGLTF) {
        aplicarGLBEnContenedorCaballo(container);
      } else {
        activeHorseContainers.add(container);
        const fallbackBody = createProceduralBregoBody();
        if (opts.isDarkSteed) {
          fallbackBody.traverse((child) => {
            if (child.isMesh) child.material = makeMat(0x13161d, 0.55, 0.45);
          });
        }
        container.add(fallbackBody);
        container.userData.bodyRoot = fallbackBody;
        container.userData.legs = fallbackBody.userData.legs;
        container.userData.tail = fallbackBody.userData.tail;
      }
      return container;
    }

    // Utilidades de modelado 3D orgánico y realista de alta definición
    export function addCapsule(parent, r, len, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 10, 16), mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    }

    function createFaceMaterial(opts) {
      // Retrato de alta resolución 512x256 con sombreado facial realista, ojos con brillo y barba pelo a pelo
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 256;
      const g = c.getContext("2d");
      const cx = 256;

      g.fillStyle = opts.skin || "#d9a988";
      g.fillRect(0, 0, 512, 256);

      // Sombreado anatómico de pómulos, cuencas oculares y mandíbula
      const jawGrd = g.createLinearGradient(0, 130, 0, 256);
      jawGrd.addColorStop(0, "rgba(60, 35, 25, 0)");
      jawGrd.addColorStop(1, "rgba(45, 25, 18, 0.32)");
      g.fillStyle = jawGrd;
      g.fillRect(0, 130, 512, 126);

      g.fillStyle = "rgba(90, 45, 32, 0.22)";
      g.beginPath(); g.ellipse(cx - 34, 108, 22, 14, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + 34, 108, 22, 14, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx - 46, 142, 20, 14, 0.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(cx + 46, 142, 20, 14, -0.2, 0, Math.PI * 2); g.fill();

      // Cejas arqueadas con trazos de pelo
      g.strokeStyle = opts.brow || "#241a14";
      g.lineWidth = 3.2;
      for (let i = 0; i < 14; i++) {
        g.beginPath(); g.moveTo(cx - 52 + i * 2.5, 96 - Math.sin((i / 14) * Math.PI) * 4); g.lineTo(cx - 49 + i * 2.5, 90); g.stroke();
        g.beginPath(); g.moveTo(cx + 18 + i * 2.5, 90); g.lineTo(cx + 21 + i * 2.5, 96 - Math.sin((i / 14) * Math.PI) * 4); g.stroke();
      }

      // Ojos detallados: esclera, iris coloreado, pupila oscura y destello de luz
      for (const ex of [cx - 34, cx + 34]) {
        g.fillStyle = "#eef3f8";
        g.beginPath(); g.ellipse(ex, 108, 13, 6.5, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = opts.eye || "#35536e";
        g.beginPath(); g.arc(ex, 108, 6.2, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#0e1318";
        g.beginPath(); g.arc(ex, 108, 3.0, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#ffffff";
        g.beginPath(); g.arc(ex - 2, 106, 1.5, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "rgba(35, 20, 15, 0.7)";
        g.lineWidth = 2.0;
        g.beginPath(); g.ellipse(ex, 108, 13.5, 6.5, 0, Math.PI, Math.PI * 2); g.stroke();
      }

      // Puente y fosas nasales sombreadas + labios realistas
      g.fillStyle = "rgba(95, 50, 35, 0.28)";
      g.fillRect(cx - 6, 106, 12, 34);
      g.fillStyle = "rgba(65, 32, 22, 0.55)";
      g.beginPath(); g.arc(cx - 6, 141, 3.2, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 6, 141, 3.2, 0, Math.PI * 2); g.fill();

      g.fillStyle = "#8a4f43";
      g.beginPath(); g.ellipse(cx, 162, 18, 4.5, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#592e25";
      g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(cx - 17, 162); g.lineTo(cx + 17, 162); g.stroke();

      // Barba de montaraz / enano / mago dibujada hebra a hebra (como Viggo Mortensen en la foto)
      if (opts.beard) {
        g.strokeStyle = opts.beard;
        g.lineWidth = 2.0;
        for (let i = 0; i < 260; i++) {
          const ang = ((i / 260) - 0.5) * 2.2;
          const bx = cx + Math.sin(ang) * (16 + (i % 7) * 8);
          const by = 158 + Math.cos(ang * 0.8) * 14 + (i % 9) * 6;
          g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + (bx - cx) * 0.06, by + 11); g.stroke();
        }
        // Bigote partido natural
        g.strokeStyle = opts.mustache || opts.beard;
        g.lineWidth = 2.4;
        for (let m = -22; m <= 22; m += 2.5) {
          if (Math.abs(m) < 2.5) continue;
          g.beginPath(); g.moveTo(cx + m * 0.85, 149); g.lineTo(cx + m * 1.15, 158 + Math.abs(m) * 0.18); g.stroke();
        }
      }

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.66, metalness: 0.03 });
    }

    function addSculptedHead(parent, y, faceOpts, scale = 1) {
      const headGrp = new THREE.Group();
      headGrp.position.set(0, y, 0);
      const skinHex = parseInt((faceOpts.skin || "#d9a887").replace("#", ""), 16);
      const skinMat = makeMat(skinHex, 0.68, 0.03);

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36 * scale, 24, 20), createFaceMaterial(faceOpts));
      head.scale.set(0.91, 1.09, 0.97);
      head.rotation.y = -Math.PI / 2; // Alinea la cara hacia +Z
      head.castShadow = true;
      headGrp.add(head);

      // Relieve 3D real: nariz esculpida, arco superciliar, mentón y orejas (clave al verse de cerca)
      const nose = addCapsule(headGrp, 0.036 * scale, 0.1 * scale, 0, -0.01 * scale, 0.34 * scale, skinMat, -0.22, 0, 0);
      nose.scale.set(0.85, 1, 1.1);
      addBox(headGrp, 0.24 * scale, 0.045 * scale, 0.08 * scale, 0, 0.09 * scale, 0.31 * scale, skinMat); // Ceño 3D
      addSphere(headGrp, 0.14 * scale, 0, -0.21 * scale, 0.18 * scale, skinMat, 12); // Mentón / mandíbula
      addSphere(headGrp, 0.065 * scale, -0.33 * scale, -0.02 * scale, 0, skinMat, 10).scale.set(0.45, 1.1, 0.75);
      addSphere(headGrp, 0.065 * scale, 0.33 * scale, -0.02 * scale, 0, skinMat, 10).scale.set(0.45, 1.1, 0.75);

      parent.add(headGrp);
      return headGrp;
    }

    function addOrganicCloak(parent, topR, botR, height, y, mat) {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(topR, botR, height, 22, 1, true, Math.PI * 0.54, Math.PI * 0.92),
        mat.isMaterial ? mat : new THREE.MeshStandardMaterial({
          color: mat.color,
          map: mat.map || null,
          roughness: 0.9,
          metalness: 0.04,
          side: THREE.DoubleSide
        })
      );
      m.position.set(0, y, -0.06);
      m.castShadow = true;
      parent.add(m);
      return m;
    }

    function addOrganicLeg(parent, x, pantMat, bootMat, scale = 1) {
      const leg = new THREE.Group();
      leg.position.set(x, 1.0 * scale, 0);
      // Muslo, rodillera articulada, bota alta con vuelta de cuero, correas y suela
      addCapsule(leg, 0.155 * scale, 0.34 * scale, 0, -0.23 * scale, 0, pantMat);
      addSphere(leg, 0.148 * scale, 0, -0.45 * scale, 0.03 * scale, bootMat, 12);
      addCyl(leg, 0.168 * scale, 0.155 * scale, 0.12 * scale, 0, -0.5 * scale, 0, bootMat, 14); // Vuelta superior de la bota
      addCyl(leg, 0.152 * scale, 0.132 * scale, 0.44 * scale, 0, -0.72 * scale, 0, bootMat, 14);
      addCapsule(leg, 0.118 * scale, 0.24 * scale, 0, -0.92 * scale, 0.09 * scale, bootMat, Math.PI / 2, 0, 0);
      parent.add(leg);
      return leg;
    }

    // --- MODELO 3D ULTRA DETALLADO DE ARAGORN (FIEL A LA FOTO DEL ABISMO DE HELM + VISTA CERCANA 3ª PERSONA) ---
    export function createAragorn3D() {
      const root = new THREE.Group();
      addContactShadow(root, 0.92);
      const horse = createBrego3D();
      horse.visible = false;
      root.add(horse);

      const rider = new THREE.Group();
      root.add(rider);

      // Grupo de respaldo geométrico (se muestra mientras descarga aragorn.glb o si falla la carga)
      const fallbackBody = new THREE.Group();
      rider.add(fallbackBody);

      // Contenedor para el modelo 3D real modelos/aragorn.glb
      const glbSlot = new THREE.Group();
      glbSlot.visible = false;
      rider.add(glbSlot);

      const pantMat = makeFabricMaterial("#202429", "#121518", "#2f353d", 2, 2);
      const bootMat = makeLeatherMaterial("#281c15", "#140d09", "#3d2c22", 1, 2, false);
      const beltLeather = makeLeatherMaterial("#332015", "#1a0f09", "#4f3322", 1, 1, false);
      const gloveMat = makeLeatherMaterial("#161517", "#09080a", "#2a282c", 1, 1, false);
      const steelMat = makeMat(0xe8f0f8, 0.18, 0.94);
      const silverMat = makeMat(0xf4f9ff, 0.14, 0.95, 0x7cb8eb, 0.22);
      const goldMat = makeMat(0xd6b976, 0.32, 0.82);

      const leftLeg = addOrganicLeg(fallbackBody, -0.21, pantMat, bootMat);
      const rightLeg = addOrganicLeg(fallbackBody, 0.21, pantMat, bootMat);

      // Faldón inferior de cota de malla asomando bajo el chaleco + faldones de abrigo de cuero divididos
      addCyl(fallbackBody, 0.42, 0.47, 0.34, 0, 0.94, 0, chainmailMat, 18);
      addOrganicCloak(fallbackBody, 0.44, 0.58, 0.76, 0.78, aragornCoatMat);
      addBox(fallbackBody, 0.22, 0.62, 0.06, -0.24, 0.78, 0.38, aragornCoatMat).rotation.y = -0.25;
      addBox(fallbackBody, 0.22, 0.62, 0.06, 0.24, 0.78, 0.38, aragornCoatMat).rotation.y = 0.25;

      // Torso anatómico esculpido con perfil LatheGeometry (cintura estrecha, pecho ancho, hombros definidos)
      const torsoPts = [
        new THREE.Vector2(0.39, 1.04),
        new THREE.Vector2(0.38, 1.24),
        new THREE.Vector2(0.45, 1.54),
        new THREE.Vector2(0.49, 1.82),
        new THREE.Vector2(0.34, 2.02)
      ];
      const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 20), aragornVestMat);
      torsoMesh.castShadow = true;
      torsoMesh.receiveShadow = true;
      fallbackBody.add(torsoMesh);

      // Solapas y cordones cruzados del cuello en V del chaleco negro (exactos a la foto)
      addBox(fallbackBody, 0.09, 0.36, 0.08, -0.11, 1.84, 0.41, aragornVestMat).rotation.z = -0.16;
      addBox(fallbackBody, 0.09, 0.36, 0.08, 0.11, 1.84, 0.41, aragornVestMat).rotation.z = 0.16;
      for (let ly = 1.73; ly <= 1.89; ly += 0.08) {
        addBox(fallbackBody, 0.16, 0.018, 0.04, 0, ly, 0.44, beltLeather);
      }
      // Cuello muscular + colgante plateado Evenstar brillando en el escote
      addCyl(fallbackBody, 0.155, 0.18, 0.28, 0, 2.08, 0, makeMat(0xd4a281, 0.68), 14);
      addSphere(fallbackBody, 0.065, 0, 1.93, 0.42, silverMat, 10).scale.set(0.75, 1.35, 0.5);

      // Hombros redondeados cubiertos de cota de malla real con anillas entrelazadas (foto)
      addSphere(fallbackBody, 0.25, -0.48, 1.84, 0, chainmailMat, 16);
      addSphere(fallbackBody, 0.25, 0.48, 1.84, 0, chainmailMat, 16);
      // Reborde del chaleco sobre los hombros
      addCyl(fallbackBody, 0.26, 0.26, 0.08, -0.41, 1.85, 0, aragornVestMat, 14).rotation.z = 1.25;
      addCyl(fallbackBody, 0.26, 0.26, 0.08, 0.41, 1.85, 0, aragornVestMat, 14).rotation.z = -1.25;

      // Tahalí cruzado en pecho y espalda + Cinturón de montaraz con hebilla, bolsas de cuero y daga élfica
      const baldric = addCyl(fallbackBody, 0.48, 0.45, 0.09, 0, 1.48, 0, beltLeather, 18);
      baldric.rotation.z = 0.62;
      addCyl(fallbackBody, 0.425, 0.435, 0.15, 0, 1.08, 0, beltLeather, 18);
      addBox(fallbackBody, 0.17, 0.15, 0.08, 0, 1.08, 0.42, silverMat);
      addBox(fallbackBody, 0.16, 0.2, 0.12, -0.36, 1.04, -0.22, beltLeather); // Bolsa trasera izq
      addBox(fallbackBody, 0.15, 0.18, 0.11, 0.38, 1.04, -0.2, beltLeather);  // Bolsa trasera der
      addCyl(fallbackBody, 0.04, 0.025, 0.48, -0.44, 0.96, 0.1, beltLeather, 8).rotation.x = 0.45; // Daga élfica al cinto

      // Vaina de cuero de Andúril cruzada a la espalda (permanece en rider para verse al usar el Arco)
      const scabbardGrp = new THREE.Group();
      scabbardGrp.position.set(-0.12, 1.42, -0.44);
      scabbardGrp.rotation.z = -0.46;
      addBox(scabbardGrp, 0.16, 1.95, 0.07, 0, 0, 0, beltLeather);
      addBox(scabbardGrp, 0.18, 0.12, 0.09, 0, 0.94, 0, silverMat); // Brocal plateado
      addBox(scabbardGrp, 0.14, 0.2, 0.08, 0, -0.95, 0, silverMat); // Contera plateada
      // Empuñadura guardada (aparece automáticamente cuando Aragorn equipa el Arco con Q)
      const sheathedHilt = new THREE.Group();
      sheathedHilt.visible = false;
      addBox(sheathedHilt, 0.68, 0.05, 0.06, 0, 1.03, 0, steelMat);
      addCyl(sheathedHilt, 0.045, 0.045, 0.42, 0, 1.25, 0, gloveMat, 10);
      addSphere(sheathedHilt, 0.085, 0, 1.49, 0, steelMat, 10).scale.set(0.9, 1.3, 0.9);
      scabbardGrp.add(sheathedHilt);
      rider.add(scabbardGrp);

      // Capucha plegada sobre los hombros + Capa de montaraz tejida con pliegues que ondean atrás
      addSphere(fallbackBody, 0.34, 0, 1.98, -0.24, aragornCloakMat, 14).scale.set(1.25, 0.48, 0.85);
      addSphere(fallbackBody, 0.085, -0.26, 1.94, 0.38, makeMat(0x4e9c68, 0.3, 0.6), 10); // Broche hoja de Lórien
      const cloak = new THREE.Group();
      cloak.position.set(0, 1.96, -0.12);
      addOrganicCloak(cloak, 0.5, 0.8, 1.68, -0.84, aragornCloakMat);
      // Pliegues verticales esculpidos en la espalda de la capa para máximo detalle en 3ª persona
      for (const fx of [-0.26, 0, 0.26]) {
        addCapsule(cloak, 0.075, 1.42, fx, -0.84, -0.56 + Math.abs(fx) * 0.16, aragornCloakMat, 0.13, 0, fx * 0.14);
      }
      fallbackBody.add(cloak);

      // Cabeza realista de Viggo Mortensen + melena oscura húmeda y ondulada en 16 mechones detallados (foto)
      addSculptedHead(fallbackBody, 2.39, {
        skin: "#d6a382",
        brow: "#211712",
        eye: "#3a5a75",
        beard: "rgba(36, 26, 21, 0.58)",
        mustache: "#241914"
      });
      // Casquete craneal con raya al medio
      addSphere(fallbackBody, 0.375, -0.04, 2.49, -0.04, aragornHairMat, 16).scale.set(0.96, 0.96, 1.04);
      addSphere(fallbackBody, 0.375, 0.04, 2.49, -0.04, aragornHairMat, 16).scale.set(0.96, 0.96, 1.04);
      // Mechones laterales ondulados enmarcando la cara (como en la imagen)
      for (const side of [-1, 1]) {
        addCapsule(fallbackBody, 0.085, 0.46, side * 0.33, 2.3, 0.12, aragornHairMat, 0.08, 0, -side * 0.14);
        addCapsule(fallbackBody, 0.095, 0.54, side * 0.36, 2.22, -0.04, aragornHairMat, 0.05, 0, -side * 0.18);
        addCapsule(fallbackBody, 0.08, 0.36, side * 0.26, 2.44, 0.22, aragornHairMat, 0.35, 0, -side * 0.25);
      }
      // Melena trasera escalonada sobre la nuca y los hombros (vista principal en 3ª persona)
      for (let h = -3; h <= 3; h++) {
        const hx = h * 0.095;
        const hz = -0.34 + Math.abs(h) * 0.045;
        addCapsule(fallbackBody, 0.095, 0.56, hx, 2.2, hz, aragornHairMat, 0.16, 0, hx * 0.22);
      }

      // Brazo izquierdo articulado de respaldo
      addCapsule(fallbackBody, 0.155, 0.32, -0.57, 1.62, 0.03, chainmailMat, 0.12, 0, 0.12);
      addCyl(fallbackBody, 0.145, 0.115, 0.4, -0.6, 1.24, 0.11, aragornBracerMat, 14).rotation.x = 0.2;
      addSphere(fallbackBody, 0.115, -0.6, 1.01, 0.16, gloveMat, 12);
      addSphere(fallbackBody, 0.04, -0.63, 0.99, 0.22, silverMat, 8); // Anillo de Barahir

      // Pivote de armas (Andúril y Arco de Montaraz siguen funcionando tanto a pie como sobre Brego)
      const armPivot = new THREE.Group();
      armPivot.position.set(0.57, 1.82, 0.06);
      rider.add(armPivot);
      const armSleeveFallback = new THREE.Group();
      armPivot.add(armSleeveFallback);
      addCapsule(armSleeveFallback, 0.155, 0.3, 0, -0.14, 0.1, chainmailMat, 0.48, 0, 0);
      const rBracer = addCyl(armSleeveFallback, 0.14, 0.112, 0.4, 0, -0.22, 0.35, aragornBracerMat, 14);
      rBracer.rotation.x = Math.PI / 2;
      addSphere(armSleeveFallback, 0.115, 0, -0.22, 0.56, gloveMat, 12);
      for (let f = -1; f <= 2; f++) {
        addCapsule(armSleeveFallback, 0.028, 0.07, -0.05, -0.22 + f * 0.035, 0.6, gloveMat, 0, Math.PI / 2, 0);
      }

      // ANDÚRIL · LLAMA DEL OESTE 3D (fiel al milímetro a la espada de la foto: pomo hueco, empuñadura larga, guarda ancha y hoja acanalada con runas)
      const swordGroup = new THREE.Group();
      swordGroup.position.set(0, -0.22, 0.62);
      armPivot.add(swordGroup);
      // Pomo de lágrima facetado con hueco interior
      addSphere(swordGroup, 0.105, 0, 0, -0.48, steelMat, 12).scale.set(0.95, 0.72, 1.45);
      addSphere(swordGroup, 0.045, 0, 0, -0.49, makeMat(0x1b2026, 0.5, 0.8), 8);
      // Empuñadura a dos manos forrada en cuero negro con anillo central metálico
      addCyl(swordGroup, 0.052, 0.058, 0.48, 0, 0, -0.19, gloveMat, 12).rotation.x = Math.PI / 2;
      addCyl(swordGroup, 0.064, 0.064, 0.04, 0, 0, -0.16, steelMat, 12).rotation.x = Math.PI / 2;
      // Guarda cruzada ancha de Gondor con bloque central y puntas ensanchadas
      addBox(swordGroup, 0.18, 0.09, 0.12, 0, 0, 0.07, steelMat);
      addBox(swordGroup, 0.94, 0.055, 0.075, 0, 0, 0.08, steelMat);
      addBox(swordGroup, 0.1, 0.075, 0.095, -0.47, 0, 0.09, steelMat);
      addBox(swordGroup, 0.1, 0.075, 0.095, 0.47, 0, 0.09, steelMat);
      // Hoja larga biselada de acero forjado con acanaladura oscura y runas élficas
      const blade = addBox(swordGroup, 0.135, 0.042, 2.36, 0, 0, 1.3, andurilBladeMat);
      addBox(swordGroup, 0.048, 0.05, 1.65, 0, 0, 0.98, makeMat(0x52606e, 0.28, 0.9)); // Acanaladura en relieve
      addCyl(swordGroup, 0.008, 0.068, 0.34, 0, 0, 2.64, andurilBladeMat, 6).rotation.x = Math.PI / 2;

      // Arco largo de montaraz orientado hacia delante (+Z), con cuerda elástica y flecha 3D colocada al tensar
      const bowGroup = new THREE.Group();
      bowGroup.position.set(0, -0.18, 0.56);
      bowGroup.rotation.y = -Math.PI / 2; // Orienta la curva del arco hacia +Z (al frente de Aragorn)
      bowGroup.visible = false;
      armPivot.add(bowGroup);
      const bowCurve = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.052, 12, 24, Math.PI), beltLeather);
      bowCurve.rotation.z = -Math.PI / 2;
      bowGroup.add(bowCurve);
      addCyl(bowGroup, 0.064, 0.064, 0.28, 0.82, 0, 0, aragornBracerMat, 10);
      const stringMat = makeMat(0xe6eef7, 0.5, 0.1);
      const bowStringTop = addCyl(bowGroup, 0.01, 0.01, 0.82, 0, 0.41, 0, stringMat, 6);
      const bowStringBot = addCyl(bowGroup, 0.01, 0.01, 0.82, 0, -0.41, 0, stringMat, 6);
      // Flecha apoyada en el arco mientras Aragorn apunta / tensa la cuerda
      const nockedArrow = new THREE.Group();
      addCyl(nockedArrow, 0.016, 0.016, 1.15, 0.48, 0, 0, beltLeather, 6).rotation.z = Math.PI / 2;
      addCyl(nockedArrow, 0.004, 0.042, 0.18, 1.12, 0, 0, steelMat, 6).rotation.z = -Math.PI / 2;
      addBox(nockedArrow, 0.14, 0.075, 0.01, -0.02, 0, 0, makeMat(0xf4f8ff, 0.7));
      bowGroup.add(nockedArrow);

      const blockAura = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 1.12, 28),
        new THREE.MeshBasicMaterial({ color: 0x70cbff, side: THREE.DoubleSide, transparent: true, opacity: 0.7, depthWrite: false })
      );
      blockAura.position.set(0, 1.45, 0.95);
      blockAura.visible = false;
      rider.add(blockAura);

      const slashArc = new THREE.Mesh(
        new THREE.RingGeometry(1.45, 2.75, 28, 1, -1.08, 2.16),
        new THREE.MeshBasicMaterial({ color: 0xe6f4ff, side: THREE.DoubleSide, transparent: true, opacity: 0.84, depthWrite: false })
      );
      slashArc.rotation.x = -Math.PI / 2;
      slashArc.position.set(0, 1.35, 0.2);
      slashArc.visible = false;
      rider.add(slashArc);

      root.userData = {
        horse, rider, fallbackBody, glbSlot, glbInst: null,
        leftLeg, rightLeg, cloak, armPivot, armSleeveFallback, scabbardGrp,
        swordGroup, bowGroup, bowStringTop, bowStringBot, nockedArrow,
        blockAura, slashArc, blade, sheathedHilt
      };

      // Conecta Aragorn_correr.fbx (+ clips de Aragorn_Espada.fbx y Aragorn_arco.fbx) y acopla Espada_Aragorn.glb / Arco.glb a sus manos
      conectarModeloGLBConRespaldo("aragorn", glbSlot, fallbackBody, (inst) => {
        root.userData.glbInst = inst;
        armSleeveFallback.visible = false;
        // Oculta las armas geométricas provisionales porque las reales (.glb) ya van acopladas a los huesos RightHand y LeftHand
        armPivot.visible = false;
        scabbardGrp.visible = false;
      });

      return root;
    }

    // --- MODELOS 3D DE LOS COMPAÑEROS (USA legolas.glb, faramir.glb, gimli.glb, gandalf.glb CON RESPALDO PROCEDURAL) ---
    export function createCompanion3D(id) {
      const g = new THREE.Group();
      addContactShadow(g, 0.82);
      const goldMat = makeMat(0xe0bd63, 0.3, 0.85);
      const steelMat = makeMat(0xe8f2fc, 0.18, 0.94);
      const silverMat = makeMat(0xf5faff, 0.14, 0.95);
      const isDwarf = id === "gimli";

      // Grupo de respaldo geométrico (solo se muestra mientras carga el .glb o si falla la carga)
      const fallbackBody = new THREE.Group();
      if (isDwarf) fallbackBody.scale.set(1.12, 0.8, 1.12);
      g.add(fallbackBody);

      // Contenedor para el modelo 3D real (.glb) del compañero
      const glbSlot = new THREE.Group();
      glbSlot.visible = false;
      g.add(glbSlot);

      let leftLeg, rightLeg;
      const weaponPivot = new THREE.Group();
      weaponPivot.position.set(0.56, isDwarf ? 1.28 : 1.58, 0.14);
      g.add(weaponPivot);

      // Manga/brazo procedural dentro de weaponPivot (se oculta cuando carga el modelo .glb real)
      const fallbackArmSleeve = new THREE.Group();
      weaponPivot.add(fallbackArmSleeve);

      let shieldMesh = null;

      if (id === "legolas") {
        // LEGOLAS: modelos/legolas.glb + arco élfico (con figura procedural de respaldo)
        const oliveFabric = makeFabricMaterial("#525e44", "#38422d", "#6a7859", 3, 3);
        const cloakFabric = makeFabricMaterial("#384236", "#232a22", "#4b5748", 3, 3);
        const darkLeather = makeLeatherMaterial("#211d1a", "#100e0c", "#38322d", 1, 2, true);
        const blondeHair = makeHairMaterial("#f2df9d", "#c7b06b", "#fff6d6");
        const whiteSleeve = makeFabricMaterial("#d8dfe8", "#b5c0cd", "#f0f5fa", 2, 2);

        leftLeg = addOrganicLeg(fallbackBody, -0.2, makeFabricMaterial("#45515e", "#2d3640", "#5b6978", 2, 2), darkLeather);
        rightLeg = addOrganicLeg(fallbackBody, 0.2, makeFabricMaterial("#45515e", "#2d3640", "#5b6978", 2, 2), darkLeather);

        addCyl(fallbackBody, 0.43, 0.36, 0.98, 0, 1.48, 0, oliveFabric, 18);
        addOrganicCloak(fallbackBody, 0.42, 0.56, 0.66, 0.84, oliveFabric);
        addOrganicCloak(fallbackBody, 0.48, 0.74, 1.72, 1.12, cloakFabric);
        addCyl(fallbackBody, 0.4, 0.41, 0.14, 0, 1.08, 0, darkLeather, 16);

        addCapsule(fallbackBody, 0.13, 0.24, -0.48, 1.68, 0.04, oliveFabric, 0.1, 0, 0.15);
        addCapsule(fallbackBody, 0.11, 0.22, -0.52, 1.38, 0.08, whiteSleeve);
        addCyl(fallbackBody, 0.12, 0.1, 0.34, -0.52, 1.16, 0.1, darkLeather, 12);

        addCapsule(fallbackArmSleeve, 0.12, 0.24, 0, -0.1, 0.06, whiteSleeve, 0.4, 0, 0);
        addCyl(fallbackArmSleeve, 0.11, 0.095, 0.34, 0, -0.18, 0.3, darkLeather, 12).rotation.x = Math.PI / 2;

        const quiver = new THREE.Group();
        quiver.position.set(0.26, 1.75, -0.42);
        quiver.rotation.z = -0.32;
        addCyl(quiver, 0.16, 0.12, 0.95, 0, 0, 0, makeLeatherMaterial("#5c3c22", "#382211", "#7a5230", 1, 1, false), 12);
        for (let k = -2; k <= 2; k++) {
          addBox(quiver, 0.055, 0.34, 0.03, k * 0.055, 0.58, (k % 2) * 0.04, makeMat(0xd8ccb8));
        }
        fallbackBody.add(quiver);
        addCyl(fallbackBody, 0.035, 0.03, 0.55, -0.18, 1.75, -0.4, makeMat(0xf5f2e6), 8).rotation.z = 0.42;
        addCyl(fallbackBody, 0.035, 0.03, 0.55, 0.04, 1.75, -0.42, makeMat(0xf5f2e6), 8).rotation.z = -0.42;

        addSculptedHead(fallbackBody, 2.37, { skin: "#ebd0b5", brow: "#a88d58", eye: "#4c7ba0" });
        addSphere(fallbackBody, 0.365, 0, 2.47, -0.05, blondeHair, 16);
        addCapsule(fallbackBody, 0.1, 0.74, -0.31, 2.02, 0.18, blondeHair, -0.08, 0, 0.1);
        addCapsule(fallbackBody, 0.1, 0.74, 0.31, 2.02, 0.18, blondeHair, -0.08, 0, -0.1);
        for (let h = -2; h <= 2; h++) {
          addCapsule(fallbackBody, 0.11, 0.72, h * 0.11, 2.12, -0.3, blondeHair, 0.1, 0, 0);
        }

        const bowCurve = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.048, 12, 24, Math.PI), darkLeather);
        bowCurve.rotation.z = -Math.PI / 2;
        bowCurve.position.set(0, -0.15, 0.56);
        weaponPivot.add(bowCurve);
        addCyl(weaponPivot, 0.065, 0.065, 0.35, 0, -0.15, 1.5, goldMat, 10);
      } else if (id === "gimli") {
        // GIMLI: modelos/gimli.glb (escultura 3D completa con su hacha) + figura procedural de respaldo
        const maroonLeather = makeLeatherMaterial("#5c241c", "#33110c", "#7a342a", 2, 2, true);
        const darkLeather = makeLeatherMaterial("#362218", "#1c100a", "#4f3426", 1, 2, true);
        const redBeard = makeHairMaterial("#a84820", "#6e290d", "#cf6336");
        const helmSteel = makeMat(0x636c75, 0.3, 0.85);

        leftLeg = addOrganicLeg(fallbackBody, -0.24, maroonLeather, darkLeather);
        rightLeg = addOrganicLeg(fallbackBody, 0.24, maroonLeather, darkLeather);

        addCyl(fallbackBody, 0.5, 0.58, 0.56, 0, 0.78, 0, chainmailMat, 18);
        addCyl(fallbackBody, 0.56, 0.5, 1.15, 0, 1.48, 0, maroonLeather, 18);
        addCyl(fallbackBody, 0.565, 0.585, 0.12, 0, 0.94, 0, goldMat, 18);
        addCyl(fallbackBody, 0.565, 0.565, 0.22, 0, 1.18, 0, darkLeather, 18);
        addBox(fallbackBody, 0.38, 0.28, 0.12, 0, 1.18, 0.55, goldMat);
        addCyl(fallbackBody, 0.045, 0.045, 0.95, -0.56, 1.02, -0.1, darkLeather, 8).rotation.x = 0.35;
        addBox(fallbackBody, 0.08, 0.36, 0.28, -0.58, 1.32, -0.22, steelMat);

        addCapsule(fallbackBody, 0.18, 0.32, -0.62, 1.62, 0.04, chainmailMat);
        addCyl(fallbackBody, 0.17, 0.14, 0.42, -0.64, 1.24, 0.1, darkLeather, 12);
        addCapsule(fallbackArmSleeve, 0.18, 0.28, 0, -0.1, 0.1, chainmailMat, 0.4, 0, 0);
        addCyl(fallbackArmSleeve, 0.16, 0.14, 0.38, 0, -0.15, 0.36, darkLeather, 12).rotation.x = Math.PI / 2;

        addSculptedHead(fallbackBody, 2.34, { skin: "#dfae8f", brow: "#943c18", eye: "#3a2e25", beard: "#9e421c" }, 1.05);
        addCapsule(fallbackBody, 0.24, 0.64, 0, 1.82, 0.38, redBeard);
        addCapsule(fallbackBody, 0.12, 0.58, -0.24, 1.82, 0.34, redBeard, 0, 0, 0.12);
        addCapsule(fallbackBody, 0.12, 0.58, 0.24, 1.82, 0.34, redBeard, 0, 0, -0.12);
        addCyl(fallbackBody, 0.13, 0.13, 0.08, -0.24, 1.58, 0.34, goldMat, 10);
        addCyl(fallbackBody, 0.13, 0.13, 0.08, 0.24, 1.58, 0.34, goldMat, 10);

        addSphere(fallbackBody, 0.42, 0, 2.52, 0, helmSteel, 16).scale.set(1, 0.85, 1.05);
        addCyl(fallbackBody, 0.44, 0.44, 0.1, 0, 2.46, 0, goldMat, 16);
        addBox(fallbackBody, 0.08, 0.28, 0.12, 0, 2.56, 0.38, goldMat);
        addBox(fallbackBody, 0.12, 0.36, 0.14, -0.38, 2.28, 0.1, helmSteel);
        addBox(fallbackBody, 0.12, 0.36, 0.14, 0.38, 2.28, 0.1, helmSteel);

        addCyl(weaponPivot, 0.065, 0.065, 2.1, 0, -0.05, 0.72, darkLeather, 10).rotation.x = Math.PI / 2;
        addBox(weaponPivot, 1.18, 0.09, 0.7, 0, -0.05, 1.48, andurilBladeMat);
        addBox(weaponPivot, 0.26, 0.16, 0.34, 0, -0.05, 1.48, goldMat);
      } else if (id === "gandalf") {
        // GANDALF EL GRIS: modelos/gandalf.glb + báculo iluminado de Istari (con figura procedural de respaldo)
        const robeMat = makeFabricMaterial("#5a6066", "#3d4247", "#767d85", 3, 3);
        const hatMat = makeFabricMaterial("#4e555e", "#343940", "#68707a", 2, 2);
        const beardMat = makeHairMaterial("#dcdad4", "#b0ada6", "#f7f6f2");
        const staffWood = makeHairMaterial("#4d3623", "#2b1d12", "#6e4f35");

        leftLeg = addOrganicLeg(fallbackBody, -0.18, robeMat, makeLeatherMaterial("#2a2522", "#141110", "#3d3632", 1, 1, false));
        rightLeg = addOrganicLeg(fallbackBody, 0.18, robeMat, makeLeatherMaterial("#2a2522", "#141110", "#3d3632", 1, 1, false));

        addCyl(fallbackBody, 0.44, 0.74, 2.02, 0, 1.02, 0, robeMat, 18);
        addOrganicCloak(fallbackBody, 0.56, 0.84, 1.85, 1.08, robeMat);
        addCapsule(fallbackBody, 0.24, 0.85, 0, 1.64, 0.26, robeMat, 0.2, 0, 0.78);
        addBox(fallbackBody, 0.12, 1.25, 0.07, -0.48, 1.02, -0.08, makeLeatherMaterial("#28364a", "#151d29", "#3c4f6b", 1, 1, false)).rotation.x = 0.35;

        addSculptedHead(fallbackBody, 2.34, { skin: "#dfb496", brow: "#c8c5be", eye: "#3a4c5e", beard: "#d8d5ce" });
        addCapsule(fallbackBody, 0.25, 0.78, 0, 1.74, 0.34, beardMat);
        addCapsule(fallbackBody, 0.16, 0.54, -0.18, 1.86, 0.24, beardMat, 0, 0, 0.12);
        addCapsule(fallbackBody, 0.16, 0.54, 0.18, 1.86, 0.24, beardMat, 0, 0, -0.12);
        for (let h = -2; h <= 2; h++) {
          addCapsule(fallbackBody, 0.11, 0.62, h * 0.12, 2.15, -0.28, beardMat);
        }

        addCyl(fallbackBody, 0.96, 0.99, 0.07, 0, 2.6, 0, hatMat, 22);
        const crown = addCyl(fallbackBody, 0.14, 0.43, 0.98, 0, 3.08, -0.06, hatMat, 16);
        crown.rotation.x = -0.14;

        addCyl(weaponPivot, 0.08, 0.068, 2.85, 0.06, 0.25, 0.35, staffWood, 12);
        for (const [rx, rz] of [[-0.22, 0.2], [0.22, -0.18], [0.1, 0.24], [-0.14, -0.2]]) {
          const twig = addCyl(weaponPivot, 0.024, 0.055, 0.56, 0.06 + rx * 0.35, 1.78, 0.35 + rz * 0.35, staffWood, 8);
          twig.rotation.set(rz, 0, rx);
        }
        addSphere(weaponPivot, 0.15, 0.06, 1.76, 0.35, makeMat(0xffffff, 0.1, 0.1, 0xbfe6ff, 2.2), 12);
      } else {
        // FARAMIR (Capitán de Ithilien / Gondor, reemplaza a Boromir con sus mismas habilidades de escudo y espada): modelos/faramir.glb
        const rangerLeather = makeLeatherMaterial("#2c251e", "#16120e", "#453a2f", 2, 2, true);
        const ithilienGreen = makeFabricMaterial("#263829", "#162118", "#38523c", 2, 2);
        const darkCloak = makeFabricMaterial("#1d2b22", "#101813", "#2d4235", 3, 3);
        const brownHair = makeHairMaterial("#6e4b2a", "#472f19", "#8c6239");
        const bracerMat = makeLeatherMaterial("#3a281e", "#1c120d", "#573d2e", 1, 2, true);

        leftLeg = addOrganicLeg(fallbackBody, -0.21, makeFabricMaterial("#232826", "#141716", "#343b38", 2, 2), bracerMat);
        rightLeg = addOrganicLeg(fallbackBody, 0.21, makeFabricMaterial("#232826", "#141716", "#343b38", 2, 2), bracerMat);

        addCyl(fallbackBody, 0.47, 0.39, 0.98, 0, 1.5, 0, rangerLeather, 18);
        addOrganicCloak(fallbackBody, 0.45, 0.58, 0.72, 0.82, ithilienGreen);
        addOrganicCloak(fallbackBody, 0.54, 0.82, 1.72, 1.12, darkCloak);
        addSphere(fallbackBody, 0.11, -0.26, 1.88, 0.4, silverMat, 12);
        addSphere(fallbackBody, 0.11, 0.26, 1.88, 0.4, silverMat, 12);
        addSphere(fallbackBody, 0.23, -0.48, 1.84, 0, ithilienGreen, 14);
        addSphere(fallbackBody, 0.23, 0.48, 1.84, 0, ithilienGreen, 14);
        addCapsule(fallbackBody, 0.15, 0.28, -0.56, 1.58, 0.04, chainmailMat);
        addCyl(fallbackBody, 0.15, 0.12, 0.36, -0.58, 1.24, 0.1, bracerMat, 12);
        addCapsule(fallbackArmSleeve, 0.15, 0.26, 0, -0.1, 0.08, chainmailMat, 0.4, 0, 0);
        addCyl(fallbackArmSleeve, 0.14, 0.12, 0.36, 0, -0.18, 0.34, bracerMat, 12).rotation.x = Math.PI / 2;

        addSculptedHead(fallbackBody, 2.38, { skin: "#dca886", brow: "#5e3e22", eye: "#425c70", beard: "#664527" });
        addSphere(fallbackBody, 0.375, 0, 2.48, -0.05, brownHair, 16);
        for (const sx of [-0.32, -0.18, 0, 0.18, 0.32]) {
          addCapsule(fallbackBody, 0.11, 0.54, sx, 2.22, -0.22 + Math.abs(sx) * 0.4, brownHair);
        }

        shieldMesh = new THREE.Group();
        shieldMesh.position.set(-0.60, 1.44, 0.36);
        const sDisk = addCyl(shieldMesh, 0.58, 0.58, 0.09, 0, 0, 0, makeMat(0x1f2d40, 0.35, 0.72), 22);
        sDisk.rotation.x = Math.PI / 2;
        const sRim = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.038, 10, 24), steelMat);
        shieldMesh.add(sRim);
        addBox(shieldMesh, 0.075, 0.48, 0.12, 0, 0, 0.02, silverMat);
        addBox(shieldMesh, 0.36, 0.075, 0.12, 0, 0.08, 0.02, silverMat);
        addBox(shieldMesh, 0.22, 0.055, 0.12, 0, 0.19, 0.02, silverMat);
        g.add(shieldMesh);

        addSphere(weaponPivot, 0.095, 0, -0.15, -0.18, steelMat, 10);
        addBox(weaponPivot, 0.58, 0.08, 0.08, 0, -0.15, 0.22, steelMat);
        addBox(weaponPivot, 0.12, 0.05, 1.82, 0, -0.15, 1.12, andurilBladeMat);
      }

      g.userData = { leftLeg, rightLeg, weaponPivot, shieldMesh, glbInst: null };

      // Conecta el modelo .fbx real del compañero (Gandalf.fbx, Gimli.fbx, Legolas.fbx, Faramir.fbx) y acopla su arma
      const companionGlbKey = ["legolas", "faramir", "gimli", "gandalf"].includes(id) ? id : "faramir";
      const cfgComp = AJUSTES_MODELOS[companionGlbKey];
      const claveArmaComp = cfgComp ? (cfgComp.armaDerecha || cfgComp.armaIzquierda) : null;

      // Si el FBX del compañero no incluye malla (exportado "Without Skin"), acopla igualmente su arma 3D real al pivote de respaldo
      if (claveArmaComp) {
        const manoComp = cfgComp && cfgComp.armaIzquierda ? "izquierda" : "derecha";
        const primitivasPrevias = [...weaponPivot.children].filter((ch) => ch !== fallbackArmSleeve);
        const slotArmaFallback = new THREE.Group();
        slotArmaFallback.position.set(0, -0.14, 0.44);
        slotArmaFallback.rotation.x = Math.PI / 2;
        weaponPivot.add(slotArmaFallback);
        acoplarArma(slotArmaFallback, claveArmaComp, manoComp, () => {
          for (const prim of primitivasPrevias) prim.visible = false;
        });
      }

      conectarModeloGLBConRespaldo(companionGlbKey, glbSlot, fallbackBody, (inst) => {
        g.userData.glbInst = inst;
        fallbackArmSleeve.visible = false;
        // Cuando carga la malla FBX completa, el arma ya va unida directamente al hueso de su mano (RightHand / LeftHand)
        weaponPivot.visible = false;
      });

      return g;
    }

    // Texturas orgánicas con relieve (bumpMap) para enemigos y jefes vistos de cerca
    const wargFurMat = makeHairMaterial("#584f42", "#2d2720", "#786c5b");
    const elephantTex = makeProceduralTexture("#4a4743", "#2b2926", "#635f59", "stone", 5, 5);
    const elephantSkinMat = new THREE.MeshStandardMaterial({ map: elephantTex, bumpMap: elephantTex, bumpScale: 0.065, roughness: 0.9, metalness: 0.04 });
    const fellSkinTex = makeProceduralTexture("#586b75", "#36454e", "#768c99", "stone", 4, 4);
    const fellSkinMat = new THREE.MeshStandardMaterial({ map: fellSkinTex, bumpMap: fellSkinTex, bumpScale: 0.045, roughness: 0.68, metalness: 0.12 });
    const wraithClothMat = makeFabricMaterial("#0d0f14", "#040507", "#1f242e", 3, 3);

    // Añade al modelo 3D de cualquier Boss los efectos visuales de telegrafiado (brillo de arma/aviso), tajo amplio y aura roja/fuego de Fase 2
    function attachBossCombatVisuals3D(bossGroup, orc) {
      // 1. Destello brillante de aviso (telegrafiado antes del Tajo Pesado o Embestida)
      const telegraphBeacon = new THREE.Group();
      const beaconY = (orc.role === "cave_troll" || orc.role === "sauron" || orc.role === "balrog" || orc.role === "mumakil") ? 3.35 : 2.25;
      telegraphBeacon.position.set(0.35, beaconY, 0.45);
      telegraphBeacon.visible = false;
      const coreOrb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.38, 0),
        new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      const haloRing = new THREE.Mesh(
        new THREE.RingGeometry(0.45, 0.76, 20),
        new THREE.MeshBasicMaterial({ color: 0xff922b, side: THREE.DoubleSide, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      telegraphBeacon.add(coreOrb);
      telegraphBeacon.add(haloRing);
      bossGroup.add(telegraphBeacon);

      // 2. Arco visual 3D de barrido amplio para el Tajo Pesado del Boss
      const bossReach3D = (orc.role === "cave_troll" || orc.role === "sauron" || orc.role === "balrog") ? 4.4 : 3.8;
      const bossSlashArc = new THREE.Mesh(
        new THREE.RingGeometry(bossReach3D * 0.45, bossReach3D, 32, 1, -1.35, 2.7),
        new THREE.MeshBasicMaterial({ color: 0xffb347, side: THREE.DoubleSide, transparent: true, opacity: 0.86, depthWrite: false })
      );
      bossSlashArc.rotation.x = -Math.PI / 2;
      bossSlashArc.position.set(0, 1.25, 0.25);
      bossSlashArc.visible = false;
      bossGroup.add(bossSlashArc);

      // 3. Aura ardiente roja / fuego de Fase 2 (sin PointLight dinámica para evitar recompilar shaders al 50% de vida)
      const phaseTwoAura = new THREE.Group();
      phaseTwoAura.visible = false;
      const fireRing = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.76, 28),
        new THREE.MeshBasicMaterial({ color: 0xff3b1f, side: THREE.DoubleSide, transparent: true, opacity: 0.82, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      fireRing.rotation.x = -Math.PI / 2;
      fireRing.position.y = 0.08;
      phaseTwoAura.add(fireRing);

      const embers = [];
      const emberMat = new THREE.MeshBasicMaterial({ color: 0xff7b1a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
      for (let e = 0; e < 6; e++) {
        const flameCone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.72, 6), emberMat);
        const ang = (e / 6) * Math.PI * 2;
        const baseY = 0.9 + (e % 2) * 0.45;
        flameCone.position.set(Math.cos(ang) * 0.95, baseY, Math.sin(ang) * 0.95);
        flameCone.userData = { phase: ang, rad: 0.95, baseY };
        phaseTwoAura.add(flameCone);
        embers.push(flameCone);
      }
      bossGroup.add(phaseTwoAura);

      bossGroup.userData.telegraphBeacon = telegraphBeacon;
      bossGroup.userData.telegraphLight = null;
      bossGroup.userData.coreOrb = coreOrb;
      bossGroup.userData.haloRing = haloRing;
      bossGroup.userData.bossSlashArc = bossSlashArc;
      bossGroup.userData.phaseTwoAura = phaseTwoAura;
      bossGroup.userData.phaseFireRing = fireRing;
      bossGroup.userData.phaseEmbers = embers;
    }
    // --- MODELOS 3D REALISTAS Y ORGÁNICOS DE TODAS LAS CRIATURAS Y JEFES ---
    export function createEnemy3D(orc) {
      const finalizeEnemyGroup = (grp) => {
        if (orc.isBoss) {
          attachBossCombatVisuals3D(grp, orc);
        } else {
          grp.traverse((n) => {
            if (n.isMesh) n.castShadow = false;
          });
        }
        return grp;
      };
      const g = new THREE.Group();
      const role = orc.role;

      if (role === "warg") {
        // HUARGO 3D REALISTA (Foto 5: lobo-hiena gigante de pelaje hirsuto, enorme joroba peluda y fauces con colmillos)
        const darkFur = makeMat(0x28231e, 0.96);
        const eyeMat = makeMat(0xff4422, 0.2, 0.1, 0xff2200, 1.8);

        // Cuerpo musculoso en cápsula + grupa + gran joroba peluda de hiena en los hombros
        addCapsule(g, 0.52, 1.05, 0, 1.02, -0.05, wargFurMat, Math.PI / 2, 0, 0);
        addSphere(g, 0.66, 0, 1.24, 0.56, darkFur, 14);
        // Mechones de pelo erizado a lo largo del lomo
        for (let k = -2; k <= 2; k++) {
          addCapsule(g, 0.18, 0.44, 0, 1.62 - Math.abs(k) * 0.08, 0.25 + k * 0.28, darkFur, -0.45, 0, 0);
        }

        // Cabeza ancha tipo hiena, orejas rasgadas, mandíbula abierta con colmillos blancos y ojos feroces
        addSphere(g, 0.56, 0, 1.24, 1.24, wargFurMat, 14).scale.set(1.12, 0.92, 1.05);
        addCapsule(g, 0.22, 0.34, 0, 1.18, 1.66, makeMat(0x1f1a17), Math.PI / 2, 0, 0); // Hocico superior
        addCapsule(g, 0.18, 0.28, 0, 0.94, 1.62, makeMat(0x2e1717), Math.PI / 2 + 0.2, 0, 0); // Mandíbula abierta
        for (const sx of [-0.14, 0.14]) {
          addCyl(g, 0.01, 0.05, 0.2, sx, 1.04, 1.82, makeMat(0xf4efe6), 6); // Colmillos afilados
          addCyl(g, 0.02, 0.12, 0.38, sx * 2.5, 1.66, 1.08, darkFur, 8).rotation.z = -sx * 2.4; // Orejas
          addSphere(g, 0.08, sx * 1.8, 1.34, 1.68, eyeMat, 8);
        }

        // Cola peluda baja
        addCapsule(g, 0.14, 0.65, 0, 0.92, -1.18, darkFur, -0.75, 0, 0);

        // 4 patas orgánicas en 2 segmentos con zarpas
        const legs = [];
        for (const [lx, lz] of [[-0.4, 0.65], [0.4, 0.65], [-0.4, -0.65], [0.4, -0.65]]) {
          const leg = new THREE.Group();
          leg.position.set(lx, 0.92, lz);
          addCapsule(leg, 0.15, 0.38, 0, -0.25, 0, wargFurMat);
          addCyl(leg, 0.12, 0.1, 0.38, 0, -0.65, 0.06, darkFur, 8);
          addSphere(leg, 0.14, 0, -0.84, 0.12, darkFur, 8);
          g.add(leg);
          legs.push(leg);
        }
        g.userData = { legs };
        return finalizeEnemyGroup(g);
      }

      if (role === "mumakil") {
        // NIVEL 4 (ABISMO DE HELM) · OLIFANTE: modelos/Olifante.glb (si ya está en caché, clona directo sin construir respaldo pesado)
        const mumakKey = orc.glbKey || "olifante";
        const fallbackMumakil = new THREE.Group();
        g.add(fallbackMumakil);
        const glbSlot = new THREE.Group();
        glbSlot.visible = false;
        g.add(glbSlot);

        const legs = [];
        if (!modelosGLBCache[mumakKey]) {
          const redPaint = makeMat(0xb0221c, 0.62);
          const ivory = makeMat(0xebe0c8, 0.4);
          const wood = new THREE.MeshStandardMaterial({ map: woodCrateTex, roughness: 0.85 });
          for (const [lx, lz] of [[-1.35, 1.4], [1.35, 1.4], [-1.35, -1.4], [1.35, -1.4]]) {
            const leg = new THREE.Group();
            leg.position.set(lx, 2.4, lz);
            addCyl(leg, 0.66, 0.56, 1.25, 0, -0.6, 0, elephantSkinMat, 12);
            addCyl(leg, 0.56, 0.72, 1.15, 0, -1.78, 0, elephantSkinMat, 12);
            fallbackMumakil.add(leg);
            legs.push(leg);
          }
          addSphere(fallbackMumakil, 2.0, 0, 3.35, 0.4, elephantSkinMat, 14).scale.set(0.95, 0.88, 1.25);
          addSphere(fallbackMumakil, 1.48, 0, 3.72, 2.35, elephantSkinMat, 14).scale.set(1.0, 1.08, 0.95);
          for (const sx of [-0.88, 0.88]) {
            const t1 = addCyl(fallbackMumakil, 0.14, 0.28, 2.2, sx, 2.95, 3.65, ivory, 10);
            t1.rotation.x = 1.25; t1.rotation.z = -sx * 0.22;
          }
          addBox(fallbackMumakil, 2.8, 1.45, 3.2, 0, 5.05, -0.1, wood);
          addBox(fallbackMumakil, 3.1, 0.24, 3.5, 0, 5.8, -0.1, redPaint);
        }

        g.userData = { legs, glbInst: null, isStaticCharger: true };
        conectarModeloGLBConRespaldo(mumakKey, glbSlot, fallbackMumakil, (inst) => {
          g.userData.glbInst = inst;
        }, 1.0, Boolean(orc.isBoss));
        return finalizeEnemyGroup(g);
      }

      if (role === "fell_beast") {
        // BESTIA ALADA + REY BRUJO 3D REALISTA (Foto 2: pecho musculoso, cuello serpentino en 3 segmentos, cabeza acorazada con dientes, alas con falanges óseas y Rey Brujo con corona de 5 puntas)
        const wingMat = makeMat(0x25333d, 0.86);
        const boneMat = makeMat(0x4a5b68, 0.62);
        const armorHeadMat = makeMat(0x303b44, 0.35, 0.78);
        const crownMat = makeMat(0x8896a6, 0.22, 0.9);
        const flameSword = makeMat(0xff9f43, 0.15, 0.2, 0xff6b1a, 2.0);

        const body = new THREE.Group();
        body.position.y = 2.8;
        g.add(body);
        // Pecho musculoso y torso orgánico (fiel a la foto)
        addSphere(body, 1.12, 0, 0.1, 0.6, fellSkinMat, 16).scale.set(1.0, 0.92, 1.15);
        addCapsule(body, 0.78, 1.8, 0, 0, -0.65, fellSkinMat, Math.PI / 2, 0, 0);
        // Cola larga cónica en 2 segmentos
        addCyl(body, 0.22, 0.48, 2.0, 0, -0.1, -2.4, fellSkinMat, 10).rotation.x = Math.PI / 2;
        addCyl(body, 0.06, 0.22, 2.0, 0, -0.1, -4.3, fellSkinMat, 8).rotation.x = Math.PI / 2;

        // Cuello largo serpentino curvado en 2 segmentos + cresta dorsal
        const n1 = addCapsule(body, 0.44, 1.35, 0, 0.72, 1.45, fellSkinMat, 0.62, 0, 0);
        const n2 = addCapsule(body, 0.34, 1.25, 0, 1.48, 2.32, fellSkinMat, 0.95, 0, 0);
        // Cabeza acorazada con bandas metálicas, ojos fríos y mandíbula con colmillos
        addSphere(body, 0.56, 0, 1.72, 3.05, armorHeadMat, 14).scale.set(0.85, 0.75, 1.45);
        addBox(body, 0.55, 0.14, 0.75, 0, 1.36, 3.32, makeMat(0xebe3c8)); // Hilera de colmillos
        addCyl(body, 0.04, 0.09, 0.38, 0, 2.15, 2.95, armorHeadMat, 6).rotation.x = -0.4; // Cuerno nasal

        // Enormes alas articuladas con huesos alares y membrana
        const makeWing = (side) => {
          const w = new THREE.Group();
          w.position.set(side * 0.85, 0.35, 0.35);
          addBox(w, 4.9, 0.1, 2.55, side * 2.45, 0, -0.3, wingMat);
          addCyl(w, 0.14, 0.18, 4.9, side * 2.45, 0.08, 0.95, boneMat, 8).rotation.z = Math.PI / 2;
          for (const fz of [-0.2, -0.9, -1.5]) {
            const finger = addCyl(w, 0.05, 0.08, 2.6, side * 3.1, 0.06, fz, boneMat, 6);
            finger.rotation.z = Math.PI / 2;
            finger.rotation.y = side * fz * 0.22;
          }
          return w;
        };
        const leftWing = makeWing(-1);
        const rightWing = makeWing(1);
        body.add(leftWing);
        body.add(rightWing);

        // EL REY BRUJO montado sobre la Bestia Alada (usa modelos/rey brujo.glb con respaldo geométrico)
        const riderFallback = new THREE.Group();
        body.add(riderFallback);
        addOrganicCloak(riderFallback, 0.42, 0.76, 1.65, 1.35, wraithClothMat);
        addCyl(riderFallback, 0.36, 0.52, 1.35, 0, 1.35, 0.55, wraithClothMat, 12);
        addSphere(riderFallback, 0.34, 0, 2.25, 0.55, makeMat(0x020305), 12);
        addCyl(riderFallback, 0.03, 0.15, 1.45, 0, 3.05, 0.55, crownMat, 8);
        for (const cx of [-0.26, -0.14, 0.14, 0.26]) {
          addCyl(riderFallback, 0.02, 0.09, 0.85, cx, 2.78, 0.55, crownMat, 6);
        }
        addBox(riderFallback, 0.12, 0.06, 2.35, 0.72, 1.62, 1.45, flameSword);

        const riderGlbSlot = new THREE.Group();
        riderGlbSlot.position.set(0, 0.65, 0.55);
        riderGlbSlot.visible = false;
        body.add(riderGlbSlot);
        g.userData = { body, leftWing, rightWing, glbInst: null };
        conectarModeloGLBConRespaldo("rey_brujo", riderGlbSlot, riderFallback, (inst) => {
          g.userData.glbInst = inst;
        }, 0.76);
        return finalizeEnemyGroup(g);
      }

      if (role === "balrog") {
        // NIVEL 1 BOSS · BALROG DE MORIA: modelos/Ballrog.fbx (sin PointLight dinámica para evitar recompilar shaders al entrar/morir)
        const balrogKey = orc.glbKey || "ballrog";
        const fallbackBalrog = new THREE.Group();
        g.add(fallbackBalrog);
        const glbSlot = new THREE.Group();
        glbSlot.visible = false;
        g.add(glbSlot);

        const legs = [];
        let whip = null, leftWing = null, rightWing = null;
        if (!modelosGLBCache[balrogKey]) {
          const lavaMat = makeMat(0xff6b1a, 0.2, 0.1, 0xff5500, 2.0);
          const flameMat = makeMat(0xffd166, 0.12, 0.0, 0xff8c1a, 2.2);
          const hornMat = makeMat(0x281f1b, 0.6, 0.25);
          const wingMat = makeMat(0x100a0c, 0.96);

          for (const sx of [-0.88, 0.88]) {
            const leg = new THREE.Group();
            leg.position.set(sx, 2.05, 0);
            addCapsule(leg, 0.48, 0.95, 0, -0.55, 0.05, balrogBodyMat);
            addCyl(leg, 0.42, 0.5, 0.95, 0, -1.5, 0.1, balrogBodyMat, 12);
            fallbackBalrog.add(leg);
            legs.push(leg);
          }
          addCyl(fallbackBalrog, 1.45, 0.98, 2.35, 0, 3.15, 0, balrogBodyMat, 14);
          for (const [fx, fy, fz, fh] of [[-0.9, 5.7, -0.4, 2.0], [0, 6.5, -0.5, 2.8], [0.9, 5.7, -0.4, 2.0]]) {
            addCyl(fallbackBalrog, 0.04, 0.52, fh, fx, fy, fz, fx === 0 ? flameMat : lavaMat, 8);
          }
          addSphere(fallbackBalrog, 0.94, 0, 4.75, 0.35, makeMat(0x160f0d, 0.78), 14).scale.set(0.95, 1.05, 1.15);
          for (const sx of [-1, 1]) {
            addCyl(fallbackBalrog, 0.22, 0.34, 1.35, sx * 1.05, 5.2, 0.18, hornMat, 10).rotation.z = -sx * 1.05;
          }
          leftWing = new THREE.Group();
          leftWing.position.set(-1.2, 4.1, -0.8);
          addBox(leftWing, 4.6, 2.9, 0.2, -2.3, 0.2, -0.2, wingMat);
          leftWing.rotation.y = 0.4;
          fallbackBalrog.add(leftWing);
          rightWing = new THREE.Group();
          rightWing.position.set(1.2, 4.1, -0.8);
          addBox(rightWing, 4.6, 2.9, 0.2, 2.3, 0.2, -0.2, wingMat);
          rightWing.rotation.y = -0.4;
          fallbackBalrog.add(rightWing);
          whip = new THREE.Group();
          whip.position.set(1.8, 2.85, 0.95);
          for (let s = 0; s < 4; s++) {
            addCapsule(whip, 0.16 - s * 0.02, 0.72, Math.sin(s * 0.9) * 0.35, 0, 0.4 + s * 0.85, s % 2 === 0 ? lavaMat : flameMat, Math.PI / 2, 0, 0);
          }
          fallbackBalrog.add(whip);
        }

        g.userData = { legs, whip, leftWing, rightWing, glbInst: null };
        conectarModeloGLBConRespaldo(balrogKey, glbSlot, fallbackBalrog, (inst) => {
          g.userData.glbInst = inst;
        }, 1.0, true);
        return finalizeEnemyGroup(g);
      }

      if (role === "sauron") {
        // NIVEL 5 BOSS · SAURON, EL SEÑOR OSCURO: modelos/Sauron.fbx + modelos/Sauron_Maza.glb (sin PointLight dinámica)
        const sauronKey = orc.glbKey || "sauron";
        const sauronRoot = new THREE.Group();
        sauronRoot.scale.set(1.48, 1.48, 1.48);
        g.add(sauronRoot);
        const glbSlot = new THREE.Group();
        glbSlot.visible = false;
        g.add(glbSlot);

        let leftLeg = null, rightLeg = null, weaponPivot = null;
        if (!modelosGLBCache[sauronKey]) {
          const darkIronMat = makeMat(0x14171d, 0.24, 0.92);
          const flutedSteelMat = makeMat(0x252b35, 0.20, 0.94);
          const emberCoreMat = makeMat(0xff5500, 0.15, 0.15, 0xff3b00, 2.2);
          const oneRingMat = makeMat(0xffd700, 0.12, 0.98, 0xff9500, 2.0);

          leftLeg = addOrganicLeg(sauronRoot, -0.24, darkIronMat, flutedSteelMat);
          rightLeg = addOrganicLeg(sauronRoot, 0.24, darkIronMat, flutedSteelMat);
          addCyl(sauronRoot, 0.44, 0.58, 0.52, 0, 0.88, 0, darkIronMat, 12);
          addCyl(sauronRoot, 0.54, 0.40, 1.06, 0, 1.44, 0, flutedSteelMat, 14);
          addBox(sauronRoot, 0.24, 0.58, 0.08, 0, 1.46, 0.44, emberCoreMat);
          addOrganicCloak(sauronRoot, 0.62, 1.05, 1.98, 1.72, wraithClothMat);
          addBox(sauronRoot, 0.30, 0.46, 0.36, 0, 2.24, 0.14, flutedSteelMat);
          addBox(sauronRoot, 0.24, 0.05, 0.08, 0, 2.28, 0.33, emberCoreMat);
          addCyl(sauronRoot, 0.015, 0.11, 1.08, 0, 2.94, 0.14, flutedSteelMat, 6);

          weaponPivot = new THREE.Group();
          weaponPivot.position.set(0.62, 1.66, 0.14);
          sauronRoot.add(weaponPivot);
          const oneRing = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.024, 8, 14), oneRingMat);
          oneRing.position.set(0, -0.10, 0.40);
          weaponPivot.add(oneRing);
          addCyl(weaponPivot, 0.05, 0.06, 2.15, 0, -0.10, 1.05, darkIronMat, 8).rotation.x = Math.PI / 2;
          addSphere(weaponPivot, 0.22, 0, -0.10, 1.88, emberCoreMat, 8);
        }

        g.userData = { leftLeg, rightLeg, weaponPivot, glbInst: null };
        conectarModeloGLBConRespaldo(sauronKey, glbSlot, sauronRoot, (inst) => {
          g.userData.glbInst = inst;
        }, 1.0, true);
        return finalizeEnemyGroup(g);
      }

      if (role === "witch_king" || role === "orthanc_specter" || role === "wraith") {
        // EL REY BRUJO Y EL ESPECTRO DE ORTHANC (sin PointLight dinámica)
        const isOrthancSpecter = role === "orthanc_specter";
        const wraithGlbKey = orc.glbKey || (role === "witch_king" ? "rey_brujo" : "espectro");

        const rider = new THREE.Group();
        if (isOrthancSpecter) {
          rider.position.y = 0.32;
          const darkHalo = new THREE.Mesh(
            new THREE.RingGeometry(0.55, 1.38, 24),
            new THREE.MeshBasicMaterial({ color: 0x2e1a47, side: THREE.DoubleSide, transparent: true, opacity: 0.62, depthWrite: false })
          );
          darkHalo.rotation.x = -Math.PI / 2;
          darkHalo.position.y = 0.08;
          g.add(darkHalo);
        }
        g.add(rider);

        const fallbackWraith = new THREE.Group();
        rider.add(fallbackWraith);
        const glbSlot = new THREE.Group();
        glbSlot.visible = false;
        rider.add(glbSlot);

        let weaponPivot = null;
        if (!modelosGLBCache[wraithGlbKey]) {
          const darkSteel = makeMat(0x3a434d, 0.3, 0.88);
          const morgulBlade = isOrthancSpecter
            ? makeMat(0xc4b5fd, 0.16, 0.88, 0x7c3aed, 1.55)
            : makeMat(0xb8fff0, 0.18, 0.88, 0x40c097, 1.2);
          const crownMat = makeMat(0x9aa8b8, 0.22, 0.92);
          addCyl(fallbackWraith, 0.44, 0.86, 2.05, 0, 1.08, 0, wraithClothMat, 12);
          addOrganicCloak(fallbackWraith, 0.58, 0.94, 1.92, 1.15, wraithClothMat);
          addSphere(fallbackWraith, 0.48, 0, 2.34, -0.05, wraithClothMat, 12).scale.set(0.95, 1.15, 1.15);
          if (role === "witch_king") {
            addCyl(fallbackWraith, 0.03, 0.16, 1.35, 0, 3.05, 0.08, crownMat, 8);
          }
          weaponPivot = new THREE.Group();
          weaponPivot.position.set(0.58, 1.7, 0.15);
          addBox(weaponPivot, 0.12, 0.05, 2.35, 0, -0.1, 1.55, morgulBlade);
          fallbackWraith.add(weaponPivot);
        }

        g.userData = { horse: null, rider, weaponPivot, glbInst: null, isFloatingBoss: true };
        conectarModeloGLBConRespaldo(
          wraithGlbKey,
          glbSlot,
          fallbackWraith,
          (inst) => { g.userData.glbInst = inst; },
          1.0,
          Boolean(orc.isBoss)
        );
        return finalizeEnemyGroup(g);
      }

      // ENEMIGOS Y JEFES FBX (Orco_Moria.fbx, Uruk.fbx, Uruk_Hai.fbx, Lurtz.fbx, Troll.fbx, Orco.fbx, Capitan_Orco.fbx)
      // Si el modelo ya está en caché, clona directamente sin construir las texturas <canvas> de respaldo (0 ms de tirón al abrir Sala 2)
      const isTrollEnemy = role === "troll" || role === "brute" || role === "cave_troll";
      const isLurtzBoss = role === "lurtz";
      const glbEnemyKey = orc.glbKey || (isTrollEnemy ? "troll" : (isLurtzBoss ? "lurtz" : (role === "black_guard" ? "capitan_orco" : "orco")));

      const fallbackOrc = new THREE.Group();
      g.add(fallbackOrc);
      const glbEnemySlot = new THREE.Group();
      glbEnemySlot.visible = false;
      g.add(glbEnemySlot);

      let leftLeg = null, rightLeg = null, weaponPivot = null;
      if (!modelosGLBCache[glbEnemyKey]) {
        const pal = {
          moria:     { skin: 0x4f6148, armor: 0x2a2723, helm: 0x1e221d },
          isengard:  { skin: 0x5c2e26, armor: 0x1a1d22, helm: 0x262c34 },
          siege:     { skin: 0x5a645c, armor: 0x2d353e, helm: 0x45505c },
          helm_uruk: { skin: 0x4f251f, armor: 0x1c2128, helm: 0x2d3540 },
          barad_dur: { skin: 0x383c36, armor: 0x121419, helm: 0x1c1f26 }
        }[orc.faction] || { skin: 0x4f6148, armor: 0x2a2723, helm: 0x1e221d };

        const isUrukBuild = orc.faction === "isengard" || orc.faction === "helm_uruk" || orc.faction === "barad_dur";
        const fbScale = role === "cave_troll" ? 1.95 : (isTrollEnemy ? 1.58 : (isLurtzBoss ? 1.42 : (role === "black_guard" ? 1.22 : (isUrukBuild ? 1.16 : 1.02))));
        fallbackOrc.scale.set(fbScale, fbScale, fbScale);

        const skinMat = makeMat(pal.skin, 0.82);
        const armorMat = makeMat(pal.armor, 0.65, 0.35);
        const helmMat = makeMat(pal.helm, 0.30, 0.82);

        leftLeg = addOrganicLeg(fallbackOrc, -0.22, skinMat, aragornBracerMat);
        rightLeg = addOrganicLeg(fallbackOrc, 0.22, skinMat, aragornBracerMat);
        addCyl(fallbackOrc, 0.49, 0.39, 1.02, 0, 1.38, 0, armorMat, 10);
        addSphere(fallbackOrc, 0.36, 0, 2.18, 0, skinMat, 10);
        addSphere(fallbackOrc, 0.38, 0, 2.26, -0.02, helmMat, 10).scale.set(1.04, 0.75, 1.08);

        weaponPivot = new THREE.Group();
        weaponPivot.position.set(0.56, 1.54, 0.14);
        fallbackOrc.add(weaponPivot);
        addBox(weaponPivot, 0.15, 0.12, 1.65, 0, -0.1, 0.88, makeMat(0x9aa5b1, 0.3, 0.82));
      }

      g.userData = { leftLeg, rightLeg, weaponPivot, glbInst: null };
      conectarModeloGLBConRespaldo(glbEnemyKey, glbEnemySlot, fallbackOrc, (inst) => {
        g.userData.glbInst = inst;
      }, 1.0, Boolean(orc.isBoss));
      return finalizeEnemyGroup(g);
    }

    // =========================================================================
    // GESTOR DE MODELOS 3D (.FBX DE MIXAMO + .GLB) Y ARMAS BAJO DEMANDA POR NIVEL
    // - Importa GLTFLoader, FBXLoader y SkeletonUtils para clonar sin romper esqueletos
    // - Carga únicamente los modelos del nivel actual y libera los anteriores con .dispose()
    // - Acopla armas a los huesos de las manos (RightHand / LeftHand) con acoplarArma()
    // =========================================================================
    const gltfLoader = new GLTFLoader();
    const fbxLoader = new FBXLoader();

    // Lista exacta de modelos y armas requeridos por cada uno de los 5 niveles (carga bajo demanda)
    const MODELOS_POR_NIVEL = {
      1: ["orco_moria", "ballrog", "espada_orco"],
      2: ["uruk", "uruk_hai", "lurtz", "espada_uruk", "arco"],
      3: ["troll", "espectro", "espectro_espada"],
      4: ["olifante", "rey_brujo", "espectro_espada"],
      5: ["orco", "capitan_orco", "sauron", "espada_orco", "sauron_maza"]
    };

    export const modelosGLBCache = {};       // Caché activa de personajes (.fbx / .glb) del nivel actual
    const armas3DCache = {};          // Caché activa de armas (.glb / .fbx) del nivel actual
    const promesasModelos3D = {};     // Evita descargas duplicadas simultáneas
    const promesasArmas3D = {};
    const contenedoresPendientesGLB = {};
    let nivelModelosActivo = 0;

    export function contarMallasVisibles(raiz) {
      if (!raiz) return 0;
      let total = 0;
      raiz.traverse((n) => {
        if (n.isMesh && n.geometry) total++;
      });
      return total;
    }

    export function tieneEsqueletoHumanoide(raiz) {
      if (!raiz) return false;
      let found = false;
      raiz.traverse((n) => {
        if (n.isSkinnedMesh || (n.isBone && /Hips/i.test(n.name))) found = true;
      });
      return found;
    }

    // Evita que animaciones Mixamo con Root Motion desplacen la malla lejos de su colisión física
    export function estabilizarClipMixamoInPlace(clip, nombreForzado = null) {
      if (!clip) return null;
      const clonClip = clip.clone();
      if (nombreForzado) clonClip.name = nombreForzado;
      for (const track of clonClip.tracks) {
        if (/(^|:|_|\/)Hips\.position$/i.test(track.name) || /mixamorig.*Hips\.position$/i.test(track.name)) {
          const vals = track.values;
          if (vals && vals.length >= 3) {
            const x0 = vals[0];
            const z0 = vals[2];
            for (let i = 0; i < vals.length; i += 3) {
              vals[i] = x0;
              vals[i + 2] = z0;
            }
          }
        }
      }
      return clonClip;
    }

    // Configura materiales y sombras: sombras activas SOLO en personajes principales (NO en armas pequeñas)
    export function prepararMallasModelo(escena, esArma = false) {
      let hasSkin = false;
      escena.traverse((nodo) => {
        if (nodo.isSkinnedMesh) hasSkin = true;
        if (nodo.isMesh) {
          nodo.castShadow = !esArma;
          nodo.receiveShadow = !esArma;
          if (!esArma) nodo.frustumCulled = false;
          const mats = Array.isArray(nodo.material) ? nodo.material : [nodo.material];
          for (const m of mats) {
            if (!m) continue;
            m.shadowSide = THREE.FrontSide;
            if (m.map) {
              m.map.colorSpace = THREE.SRGBColorSpace;
              // Algunos FBX de Mixamo exportan DiffuseColor casi negro multiplicando la textura; restauramos blanco puro
              if (m.color && (m.color.r + m.color.g + m.color.b) < 0.08) {
                m.color.setHex(0xffffff);
              }
            }
            if (typeof m.shininess === "number") {
              m.shininess = Math.min(28, m.shininess);
            }
          }
        }
      });
      return hasSkin;
    }

    export function liberarEscenaCompletaGPU(raiz) {
      if (!raiz) return;
      raiz.traverse((n) => {
        if (n.geometry) {
          delete n.geometry.userData?.sharedAsset;
          n.geometry.dispose();
        }
        if (n.material) {
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          for (const m of mats) {
            if (!m) continue;
            delete m.userData?.sharedAsset;
            for (const k of ["map", "bumpMap", "normalMap", "roughnessMap", "metalnessMap", "alphaMap", "emissiveMap"]) {
              if (m[k] && typeof m[k].dispose === "function") {
                delete m[k].userData?.sharedAsset;
                m[k].dispose();
              }
            }
            if (typeof m.dispose === "function") m.dispose();
          }
        }
      });
    }

    function cargarArchivo3DPromesa(ruta, tipo = "fbx", rutaAlternativa = null) {
      return new Promise((resolve, reject) => {
        const intentar = (urlActual, permitirAlternativa) => {
          const encoded = encodeURI(urlActual);
          const onOk = (res) => resolve(tipo === "glb" ? res : { scene: res, animations: res.animations || [] });
          const onErr = (err) => {
            if (permitirAlternativa && rutaAlternativa && rutaAlternativa !== urlActual) {
              console.warn(`[El Rey de Gondor] Probando ruta alternativa "${rutaAlternativa}" para "${urlActual}"...`);
              intentar(rutaAlternativa, false);
              return;
            }
            reject(err);
          };
          if (tipo === "glb") {
            gltfLoader.load(encoded, onOk, undefined, onErr);
          } else {
            fbxLoader.load(encoded, onOk, undefined, onErr);
          }
        };
        intentar(ruta, Boolean(rutaAlternativa));
      });
    }

    function calcularCajaPersonaje(escena, cfg) {
      escena.updateMatrixWorld(true);
      const caja = new THREE.Box3().setFromObject(escena);
      const tamano = new THREE.Vector3();
      const centro = new THREE.Vector3();
      caja.getSize(tamano);
      caja.getCenter(centro);

      let sumX = 0, sumZ = 0, countBase = 0;
      const cortePiesY = caja.min.y + tamano.y * 0.14;
      const vTmp = new THREE.Vector3();
      escena.traverse((nodo) => {
        if (nodo.isMesh && nodo.geometry && nodo.geometry.attributes.position) {
          const pos = nodo.geometry.attributes.position;
          const step = Math.max(1, Math.floor(pos.count / 1200));
          for (let i = 0; i < pos.count; i += step) {
            vTmp.fromBufferAttribute(pos, i).applyMatrix4(nodo.matrixWorld);
            if (vTmp.y <= cortePiesY) {
              sumX += vTmp.x;
              sumZ += vTmp.z;
              countBase++;
            }
          }
        }
      });
      const baseX = countBase > 0 ? sumX / countBase : centro.x;
      const baseZ = countBase > 0 ? sumZ / countBase : centro.z;

      // En Mixamo (.fbx), los personajes miden ~180 cm y usan escala base 0.01 en AJUSTES_MODELOS;
      // normalizamos suavemente a la proporción de nuestro mundo (~2.55 m a escala 0.01) para que encajen con puertas y cámara
      let factorBase = 1.0;
      if (cfg.tipo === "fbx") {
        const alturaNativa = tamano.y > 0.001 ? tamano.y : 180;
        factorBase = (180 / alturaNativa) * 1.42;
      } else {
        const alturaObjetivo = cfg.alturaBase || 2.55;
        factorBase = tamano.y > 0.001 ? alturaObjetivo / tamano.y : 1.0;
      }

      return {
        factorBase,
        minY: Number.isFinite(caja.min.y) ? caja.min.y : 0,
        baseX: Number.isFinite(baseX) ? baseX : 0,
        baseZ: Number.isFinite(baseZ) ? baseZ : 0
      };
    }

    // =========================================================================
    // UNIÓN DE ARMAS A LOS HUESOS DE LAS MANOS (RightHand / LeftHand / mixamorigRightHand)
    // =========================================================================
    function buscarHuesoMano(modeloPersonaje, mano = "derecha") {
      if (!modeloPersonaje) return null;
      const esIzquierda = mano === "izquierda" || mano === "left";
      const regexExacto = esIzquierda
        ? /(^|:|_|mixamorig)LeftHand$/i
        : /(^|:|_|mixamorig)RightHand$/i;
      const regexAlternativo = esIzquierda
        ? /(LeftHand|Hand_L|L_Hand|Bip01_L_Hand)/i
        : /(RightHand|Hand_R|R_Hand|Bip01_R_Hand)/i;
      const regexDedos = /(Thumb|Index|Middle|Ring|Pinky|End|Finger)/i;

      let huesoExacto = null;
      let huesoAlt = null;
      modeloPersonaje.traverse((n) => {
        if (!n.name || regexDedos.test(n.name)) return;
        if ((n.isBone || n.type === "Bone") && regexExacto.test(n.name) && !huesoExacto) {
          huesoExacto = n;
        } else if ((n.isBone || n.type === "Bone") && regexAlternativo.test(n.name) && !huesoAlt) {
          huesoAlt = n;
        }
      });
      if (huesoExacto || huesoAlt) return huesoExacto || huesoAlt;

      // Segunda pasada por si algún exportador FBX convirtió los huesos en nodos Object3D estándar
      modeloPersonaje.traverse((n) => {
        if (!n.name || regexDedos.test(n.name)) return;
        if (regexExacto.test(n.name) && !huesoExacto) huesoExacto = n;
        else if (regexAlternativo.test(n.name) && !huesoAlt) huesoAlt = n;
      });
      return huesoExacto || huesoAlt;
    }

    function asegurarArmaCargada(claveArma) {
      const cfg = AJUSTES_MODELOS[claveArma];
      if (!cfg || !cfg.ruta) return Promise.resolve(null);
      if (armas3DCache[claveArma]) return Promise.resolve(armas3DCache[claveArma]);
      if (promesasArmas3D[claveArma]) return promesasArmas3D[claveArma];

      promesasArmas3D[claveArma] = cargarArchivo3DPromesa(cfg.ruta, cfg.tipo || "glb", cfg.rutaAlternativa || null)
        .then(async (res) => {
          let escenaArma = res.scene;
          // Protección: si un archivo de arma .fbx (ej. Espada.fbx) contiene por error un personaje entero con esqueleto, usa su arma .glb de respaldo
          if (tieneEsqueletoHumanoide(escenaArma) && cfg.rutaRespaldoArma) {
            console.warn(
              `[El Rey de Gondor] Aviso: "${cfg.ruta}" contiene un personaje con esqueleto completo en vez de solo un arma. Usando respaldo "${cfg.rutaRespaldoArma}" para la mano.`
            );
            liberarEscenaCompletaGPU(escenaArma);
            const resResp = await cargarArchivo3DPromesa(cfg.rutaRespaldoArma, "glb");
            escenaArma = resResp.scene;
          }

          prepararMallasModelo(escenaArma, true); // Sombras desactivadas en armas pequeñas para máximo rendimiento
          escenaArma.updateMatrixWorld(true);
          const caja = new THREE.Box3().setFromObject(escenaArma);
          const tam = new THREE.Vector3();
          const cen = new THREE.Vector3();
          caja.getSize(tam);
          caja.getCenter(cen);

          // Alinea automáticamente el eje más largo del arma con +Y y sitúa el agarre en (0,0,0)
          let maxAxis = "y";
          let maxLen = tam.y;
          if (tam.x > maxLen) { maxAxis = "x"; maxLen = tam.x; }
          if (tam.z > maxLen) { maxAxis = "z"; maxLen = tam.z; }
          const largoObjetivo = cfg.largoBase || 1.35;
          const factorLargo = maxLen > 0.0001 ? largoObjetivo / maxLen : 1.0;

          const pivoteNormalizado = new THREE.Group();
          const orientGroup = new THREE.Group();
          escenaArma.scale.setScalar(factorLargo);

          // Para arcos y varas agarra cerca del centro; para espadas, hachas y mazas agarra en la empuñadura (~20% desde la base)
          const fracAgarre = (cfg.esArco || cfg.esVara) ? 0.50 : 0.20;
          let offX = -cen.x * factorLargo;
          let offY = -cen.y * factorLargo;
          let offZ = -cen.z * factorLargo;
          if (maxAxis === "y") {
            offY = -(caja.min.y + tam.y * fracAgarre) * factorLargo;
          } else if (maxAxis === "z") {
            offZ = -(caja.min.z + tam.z * fracAgarre) * factorLargo;
            orientGroup.rotation.x = -Math.PI / 2;
          } else {
            offX = -(caja.min.x + tam.x * fracAgarre) * factorLargo;
            orientGroup.rotation.z = Math.PI / 2;
          }
          escenaArma.position.set(offX, offY, offZ);
          orientGroup.add(escenaArma);
          pivoteNormalizado.add(orientGroup);

          marcarActivoCompartido(pivoteNormalizado);
          const entry = { template: pivoteNormalizado, cfg };
          armas3DCache[claveArma] = entry;
          delete promesasArmas3D[claveArma];
          console.log(`[El Rey de Gondor] Arma 3D "${cfg.ruta}" lista para acoplar.`);
          return entry;
        })
        .catch((err) => {
          delete promesasArmas3D[claveArma];
          console.warn(`[El Rey de Gondor] No se pudo cargar el arma "${cfg.ruta}" (se mantiene respaldo):`, err);
          return null;
        });

      return promesasArmas3D[claveArma];
    }

    function clearGroup(grp) {
      while (grp.children.length > 0) grp.remove(grp.children[0]);
    }

    const _boneWorldScaleTmp = new THREE.Vector3();
    export function acoplarArma(modeloPersonaje, claveArma, mano = "derecha", onAcoplada = null) {
      if (!modeloPersonaje || !claveArma) return null;
      const contenedorArma = new THREE.Group();
      contenedorArma.name = `Arma_${claveArma}_${mano}`;

      const hueso = buscarHuesoMano(modeloPersonaje, mano);
      const destino = hueso || modeloPersonaje;
      destino.add(contenedorArma);

      const montarMallaArma = (datosArma) => {
        if (!datosArma || !contenedorArma.parent) return;
        const cfg = datosArma.cfg;
        const clonArma = datosArma.template.clone(true);
        clonArma.traverse((n) => {
          if (n.isMesh) {
            n.castShadow = false;
            n.receiveShadow = false;
          }
        });

        // Compensa la escala del hueso padre de Mixamo (0.01) para que el arma tenga su tamaño real en metros
        destino.updateWorldMatrix(true, false);
        destino.getWorldScale(_boneWorldScaleTmp);
        const parentScale = Math.max(0.0001, Math.abs(_boneWorldScaleTmp.y) || Math.abs(_boneWorldScaleTmp.x) || 1.0);
        const userScale = cfg.tipo === "fbx" ? ((cfg.escala || 0.01) * 100.0) : (cfg.escala || 1.0);
        const compScale = userScale / parentScale;

        clonArma.scale.setScalar(compScale);
        const px = ((cfg.posicion && cfg.posicion.x) || 0) / parentScale;
        const py = (((cfg.posicion && cfg.posicion.y) || 0) + (cfg.alturaY || 0)) / parentScale;
        const pz = ((cfg.posicion && cfg.posicion.z) || 0) / parentScale;
        clonArma.position.set(px, py, pz);
        clonArma.rotation.set(
          THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.x) || 0),
          THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.y) || 0),
          THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.z) || 0)
        );

        clearGroup(contenedorArma);
        contenedorArma.add(clonArma);
        if (onAcoplada) onAcoplada(contenedorArma, hueso);
      };

      // Si el arma ya está en caché, la acopla de forma síncrona (lista de inmediato para renderer.compile)
      if (armas3DCache[claveArma]) {
        montarMallaArma(armas3DCache[claveArma]);
      } else {
        asegurarArmaCargada(claveArma).then(montarMallaArma);
      }

      return contenedorArma;
    }

    // =========================================================================
    // CARGA DE ARAGORN (3 ANIMACIONES FBX) Y PERSONAJES FBX / GLB BAJO DEMANDA
    // =========================================================================
    export function cargarAragornUnicoFBX() {
      const clave = "aragorn";
      if (modelosGLBCache[clave]) return Promise.resolve(modelosGLBCache[clave]);
      if (promesasModelos3D[clave]) return promesasModelos3D[clave];
      const cfg = AJUSTES_MODELOS.aragorn;

      // Descarga los 3 FBX de Aragorn y sus 2 armas (.glb) en paralelo total (Promise.all) y los guarda en caché permanente
      promesasModelos3D[clave] = Promise.all([
        cargarArchivo3DPromesa(cfg.ruta, "fbx").catch((e) => {
          console.warn(`[El Rey de Gondor] Aviso al cargar "${cfg.ruta}":`, e);
          return null;
        }),
        cargarArchivo3DPromesa(cfg.rutaAnimEspada, "fbx").catch((e) => {
          console.warn(`[El Rey de Gondor] Aviso al cargar "${cfg.rutaAnimEspada}":`, e);
          return null;
        }),
        cargarArchivo3DPromesa(cfg.rutaAnimArco, "fbx").catch((e) => {
          console.warn(`[El Rey de Gondor] Aviso al cargar "${cfg.rutaAnimArco}":`, e);
          return null;
        }),
        asegurarArmaCargada("espada_aragorn"),
        asegurarArmaCargada("arco")
      ]).then(([resCorrer, resEspada, resArco]) => {
        delete promesasModelos3D[clave];
        if (!resCorrer && !resEspada && !resArco) {
          console.warn("[El Rey de Gondor] No se pudieron cargar los FBX de Aragorn; usando figura de respaldo.");
          return null;
        }

        // Extrae únicamente los clips de animación y libera enseguida las mallas sobrantes para ahorrar memoria
        const clips = [];
        const clipCorrer = resCorrer && resCorrer.animations[0] ? estabilizarClipMixamoInPlace(resCorrer.animations[0], "correr") : null;
        const clipEspada = resEspada && resEspada.animations[0] ? estabilizarClipMixamoInPlace(resEspada.animations[0], "espada") : null;
        const clipArco = resArco && resArco.animations[0] ? estabilizarClipMixamoInPlace(resArco.animations[0], "arco") : null;
        if (clipCorrer) clips.push(clipCorrer);
        if (clipEspada) clips.push(clipEspada);
        if (clipArco) clips.push(clipArco);

        // Usa Aragorn_correr.fbx como malla base (o Aragorn_Espada.fbx si Aragorn_correr.fbx fue exportado de Mixamo "Without Skin")
        let fuenteMalla = null;
        if (resCorrer && contarMallasVisibles(resCorrer.scene) > 0) {
          fuenteMalla = resCorrer;
        } else if (resEspada && contarMallasVisibles(resEspada.scene) > 0) {
          console.info('[El Rey de Gondor] "Aragorn_correr.fbx" contiene solo esqueleto/clip; usando malla 3D de "Aragorn_Espada.fbx" + los 3 clips de animación.');
          fuenteMalla = resEspada;
        } else if (resArco && contarMallasVisibles(resArco.scene) > 0) {
          fuenteMalla = resArco;
        }

        for (const cand of [resCorrer, resEspada, resArco]) {
          if (cand && cand !== fuenteMalla && cand.scene) {
            liberarEscenaCompletaGPU(cand.scene);
          }
        }
        if (!fuenteMalla) return null;

        const escena = fuenteMalla.scene;
        const hasSkin = prepararMallasModelo(escena, false);
        const metricas = calcularCajaPersonaje(escena, cfg);
        marcarActivoCompartido(escena);

        modelosGLBCache[clave] = {
          scene: escena,
          animations: clips,
          clipCorrer,
          clipEspada,
          clipArco,
          hasSkin,
          ...metricas
        };

        console.log(`[El Rey de Gondor] Aragorn FBX y armas en caché con ${clips.length} animaciones (correr, espada, arco).`);
        notificarContenedoresPendientes(clave);
        return modelosGLBCache[clave];
      });

      return promesasModelos3D[clave];
    }

    export function asegurarModeloPersonajeCargado(clave) {
      if (clave === "aragorn") return cargarAragornUnicoFBX();
      const cfg = AJUSTES_MODELOS[clave];
      if (!cfg || !cfg.ruta) return Promise.resolve(null);
      if (modelosGLBCache[clave]) return Promise.resolve(modelosGLBCache[clave]);
      if (promesasModelos3D[clave]) return promesasModelos3D[clave];

      // Carga en paralelo el personaje (.fbx/.glb) y sus armas para no esperar en serie
      const promArmas = [];
      if (cfg.armaDerecha) promArmas.push(asegurarArmaCargada(cfg.armaDerecha));
      if (cfg.armaIzquierda) promArmas.push(asegurarArmaCargada(cfg.armaIzquierda));

      promesasModelos3D[clave] = Promise.all([
        cargarArchivo3DPromesa(cfg.ruta, cfg.tipo || "fbx", cfg.rutaAlternativa || null),
        ...promArmas
      ])
        .then(async ([res]) => {
          delete promesasModelos3D[clave];
          let escena = res.scene;
          const animsOriginales = (res.animations || []).map((c) => estabilizarClipMixamoInPlace(c));

          // Si un FBX fue exportado desde Mixamo "Without Skin" (0 mallas visibles):
          if (contarMallasVisibles(escena) === 0) {
            if (cfg.rutaMallaRespaldo) {
              console.warn(
                `[El Rey de Gondor] "${cfg.ruta}" fue exportado sin malla ("Without Skin"); aplicando su animación sobre "${cfg.rutaMallaRespaldo}".`
              );
              liberarEscenaCompletaGPU(escena);
              const resDonante = await cargarArchivo3DPromesa(cfg.rutaMallaRespaldo, "fbx");
              escena = resDonante.scene;
            } else {
              console.warn(
                `[El Rey de Gondor] Aviso: "${cfg.ruta}" no contiene malla 3D (exportado "Without Skin" en Mixamo). Usando figura provisional de respaldo para evitar personaje invisible.`
              );
              liberarEscenaCompletaGPU(escena);
              return null;
            }
          }

          const hasSkin = prepararMallasModelo(escena, false);
          const metricas = calcularCajaPersonaje(escena, cfg);
          marcarActivoCompartido(escena);

          // Se conserva en caché en memoria para no volver a descargar ni parsear modelos/animaciones ya cargados
          modelosGLBCache[clave] = {
            scene: escena,
            animations: animsOriginales,
            hasSkin,
            ...metricas
          };

          console.log(`[El Rey de Gondor] Modelo "${cfg.ruta}" en caché (${animsOriginales.length} clips).`);
          notificarContenedoresPendientes(clave);
          return modelosGLBCache[clave];
        })
        .catch((error) => {
          delete promesasModelos3D[clave];
          console.warn(
            `[El Rey de Gondor] Aviso al cargar "${cfg.ruta}". Se usa la figura provisional de respaldo:`,
            error
          );
          return null;
        });

      return promesasModelos3D[clave];
    }

    function notificarContenedoresPendientes(clave) {
      const setPend = contenedoresPendientesGLB[clave];
      if (!setPend) return;
      for (const entry of setPend) {
        if (entry.slotGroup && entry.slotGroup.parent) {
          aplicarEntradaGLB(clave, entry);
        }
      }
      setPend.clear();
    }

    // Carga en paralelo (Promise.all) todos los modelos y armas del nivel (Sala 1, Sala 2 y Jefe) manteniendo la caché en memoria
    export function gestionarModelosBajoDemandaNivel(nivelId, companionId = null) {
      nivelModelosActivo = nivelId;
      const clavesRequeridas = new Set(["aragorn", ...(MODELOS_POR_NIVEL[nivelId] || [])]);
      const armasRequeridas = new Set(["espada_aragorn", "arco"]);

      for (const c of clavesRequeridas) {
        const cfg = AJUSTES_MODELOS[c];
        if (cfg && cfg.esArma) armasRequeridas.add(c);
        if (cfg && cfg.armaDerecha) armasRequeridas.add(cfg.armaDerecha);
        if (cfg && cfg.armaIzquierda) armasRequeridas.add(cfg.armaIzquierda);
      }
      if (companionId && AJUSTES_MODELOS[companionId]) {
        clavesRequeridas.add(companionId);
        const cComp = AJUSTES_MODELOS[companionId];
        if (cComp.armaDerecha) armasRequeridas.add(cComp.armaDerecha);
        if (cComp.armaIzquierda) armasRequeridas.add(cComp.armaIzquierda);
      }

      const promesas = [cargarAragornUnicoFBX()];
      for (const claveArma of armasRequeridas) {
        promesas.push(asegurarArmaCargada(claveArma));
      }
      for (const claveNivel of clavesRequeridas) {
        if (claveNivel === "aragorn") continue;
        const cfg = AJUSTES_MODELOS[claveNivel];
        if (cfg && cfg.esArma) promesas.push(asegurarArmaCargada(claveNivel));
        else promesas.push(asegurarModeloPersonajeCargado(claveNivel));
      }
      return Promise.all(promesas);
    }

    function crearInstanciaClonadaGLB(clave, extraScale = 1.0, proyectarSombra = false) {
      const datos = modelosGLBCache[clave];
      const cfg = AJUSTES_MODELOS[clave];
      if (!datos || !cfg) return null;

      // Clona con SkeletonUtils.clone() para personajes animados .fbx sin romper esqueletos ni duplicar geometría en GPU
      const clon = datos.hasSkin ? SkeletonUtils.clone(datos.scene) : datos.scene.clone(true);
      const castShadowActivo = Boolean(clave === "aragorn" || proyectarSombra);
      clon.traverse((nodo) => {
        if (nodo.isMesh) {
          nodo.castShadow = castShadowActivo;
          nodo.receiveShadow = true;
          nodo.frustumCulled = false;
        }
      });

      const f = datos.factorBase * (cfg.escala || (cfg.tipo === "fbx" ? 0.01 : 1.0)) * extraScale;
      const normPivot = new THREE.Group();
      clon.scale.setScalar(f);
      clon.position.set(-datos.baseX * f, -datos.minY * f, -datos.baseZ * f);
      normPivot.add(clon);

      const ajustePivot = new THREE.Group();
      ajustePivot.position.y = cfg.alturaY || 0;
      ajustePivot.rotation.set(
        THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.x) || 0),
        THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.y) || 0),
        THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.z) || 0)
      );
      ajustePivot.add(normPivot);

      const animPivot = new THREE.Group();
      animPivot.add(ajustePivot);

      // Acopla desde el inicio ambas armas a los huesos RightHand / LeftHand (para alternar solo .visible sin clonar al vuelo)
      let armaDerechaObj = null;
      let armaIzquierdaObj = null;
      if (cfg.armaDerecha) {
        armaDerechaObj = acoplarArma(clon, cfg.armaDerecha, "derecha");
      }
      if (cfg.armaIzquierda) {
        armaIzquierdaObj = acoplarArma(clon, cfg.armaIzquierda, "izquierda");
        if (clave === "aragorn" && armaIzquierdaObj) {
          armaIzquierdaObj.visible = false; // Aragorn solo muestra el arco en la mano izquierda mientras dispara
        }
      }

      let mixer = null;
      let playClip = null;
      if (datos.animations && datos.animations.length > 0) {
        mixer = new THREE.AnimationMixer(clon);
        const clips = datos.animations;

        if (clave === "aragorn") {
          // Prepara y calienta desde el inicio los 3 AnimationAction (correr, espada, arco) para que cambiar de arma solo haga visible + crossFadeTo
          const actionMap = {
            correr: (datos.clipCorrer || clips[0]) ? mixer.clipAction(datos.clipCorrer || clips[0]) : null,
            espada: (datos.clipEspada || clips[0]) ? mixer.clipAction(datos.clipEspada || clips[0]) : null,
            arco: (datos.clipArco || clips[0]) ? mixer.clipAction(datos.clipArco || clips[0]) : null
          };
          for (const k of ["espada", "arco", "correr"]) {
            const act = actionMap[k];
            if (act) {
              act.play();
              mixer.update(0.001);
              act.stop();
            }
          }

          let activeAction = null;
          let activeKind = null;
          playClip = (kind, timeScale = 1.0) => {
            if (kind === "idle") {
              const idleAct = actionMap.correr;
              if (!idleAct) return;
              if (activeKind !== "idle") {
                if (activeAction && activeAction !== idleAct) {
                  idleAct.enabled = true;
                  idleAct.play();
                  activeAction.crossFadeTo(idleAct, 0.16, false);
                } else if (!activeAction) {
                  idleAct.reset().play();
                }
                activeAction = idleAct;
                activeKind = "idle";
              }
              idleAct.timeScale = 0; // Postura firme sin correr en el sitio cuando Aragorn está quieto
              return;
            }
            const nextAction = actionMap[kind] || actionMap.correr;
            if (!nextAction) return;
            nextAction.timeScale = timeScale;
            if (activeKind === kind) return;
            nextAction.enabled = true;
            nextAction.reset().play();
            if (activeAction && activeAction !== nextAction) {
              activeAction.crossFadeTo(nextAction, 0.14, false);
            }
            activeAction = nextAction;
            activeKind = kind;
          };
          playClip("correr", 1.0);
          mixer.update(0.001);
          playClip("idle", 0);
        } else {
          // Enemigos, Bosses y Compañeros .fbx: reproduce automáticamente animations[0] en bucle con AnimationMixer ya calentado
          const mainClip = clips[0];
          const mainAction = mixer.clipAction(mainClip);
          mainAction.play();
          mixer.update(0.001 + Math.random() * 0.65);
          playClip = (kind, timeScale = 1.0) => {
            mainAction.timeScale = timeScale;
          };
        }
      }

      return {
        root: animPivot,
        ajustePivot,
        clon,
        mixer,
        playClip,
        clave,
        armaDerechaObj,
        armaIzquierdaObj
      };
    }

    export function conectarModeloGLBConRespaldo(clave, slotGroup, fallbackGroup, onApplied = null, extraScale = 1.0, proyectarSombra = false) {
      const entry = { slotGroup, fallbackGroup, onApplied, extraScale, proyectarSombra };
      if (modelosGLBCache[clave]) {
        aplicarEntradaGLB(clave, entry);
      } else {
        if (!contenedoresPendientesGLB[clave]) contenedoresPendientesGLB[clave] = new Set();
        contenedoresPendientesGLB[clave].add(entry);
        asegurarModeloPersonajeCargado(clave);
      }
      return entry;
    }

    function aplicarEntradaGLB(clave, entry) {
      const inst = crearInstanciaClonadaGLB(clave, entry.extraScale || 1.0, Boolean(entry.proyectarSombra));
      if (!inst) return;
      clearGroup(entry.slotGroup);
      entry.slotGroup.add(inst.root);
      entry.slotGroup.visible = true;
      if (entry.fallbackGroup) entry.fallbackGroup.visible = false;
      if (entry.onApplied) entry.onApplied(inst);
    }

    // Caché de texturas procedurales PBR compartidas entre los 5 niveles (no se destruyen al hacer dispose() de un mapa)
    export function marcarTexturasCompartidas(texSet) {
      if (!texSet) return;
      for (const k of ["map", "bumpMap", "roughnessMap", "alphaMap"]) {
        if (texSet[k]) texSet[k].userData = { ...(texSet[k].userData || {}), sharedAsset: true };
      }
    }
    export function marcarActivoCompartido(root) {
      if (!root) return;
      if (root.isMaterial) {
        root.userData = { ...(root.userData || {}), sharedAsset: true };
        for (const k of ["map", "bumpMap", "roughnessMap", "alphaMap", "emissiveMap"]) {
          if (root[k]) root[k].userData = { ...(root[k].userData || {}), sharedAsset: true };
        }
        return;
      }
      if (root.traverse) {
        root.traverse((n) => {
          if (n.geometry) n.geometry.userData = { ...(n.geometry.userData || {}), sharedAsset: true };
          if (n.material) {
            const mats = Array.isArray(n.material) ? n.material : [n.material];
            for (const m of mats) marcarActivoCompartido(m);
          }
        });
      }
    }
    export function disposeObjeto3D(obj, protectedRoots = null) {
      if (!obj || (protectedRoots && protectedRoots.has(obj))) return;
      if (obj.children) {
        for (const ch of obj.children) disposeObjeto3D(ch, protectedRoots);
      }
      if (obj.geometry && !obj.userData?.keepGeo && !obj.geometry.userData?.sharedAsset) {
        obj.geometry.dispose();
      }
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m || m.userData?.sharedAsset) continue;
          for (const k of ["map", "bumpMap", "roughnessMap", "alphaMap", "emissiveMap"]) {
            if (m[k] && !m[k].userData?.sharedAsset && typeof m[k].dispose === "function") {
              m[k].dispose();
            }
          }
          if (typeof m.dispose === "function") m.dispose();
        }
      }
    }
if (contactShadowTex) contactShadowTex.userData = { ...(contactShadowTex.userData || {}), sharedAsset: true };
if (CONTACT_SHADOW_GEO) CONTACT_SHADOW_GEO.userData = { ...(CONTACT_SHADOW_GEO.userData || {}), sharedAsset: true };
for (const mat of [contactShadowMat, wargFurMat, elephantSkinMat, fellSkinMat, wraithClothMat]) {
  marcarActivoCompartido(mat);
}
   
