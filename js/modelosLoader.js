import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { AJUSTES_MODELOS, ARQUETIPOS } from "./datos.js";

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

    // =========================================================================
    // GESTOR DE MODELOS 3D (.FBX DE MIXAMO + .GLB) Y ARMAS BAJO DEMANDA POR NIVEL
    // - Importa GLTFLoader, FBXLoader y SkeletonUtils para clonar sin romper esqueletos
    // - Carga únicamente los modelos del nivel actual y libera los anteriores con .dispose()
    // - Acopla armas a los huesos de las manos (RightHand / LeftHand) con acoplarArma()
    // =========================================================================
    const gltfLoader = new GLTFLoader();
    const fbxLoader = new FBXLoader();

    // Lista exacta de modelos y armas requeridos por cada uno de los 5 niveles (carga bajo demanda fiel por facción)
    const MODELOS_POR_NIVEL = {
      1: ["orco_moria", "troll", "ballrog", "espada_orco", "arco"],
      2: ["uruk", "uruk_hai", "espectro", "espada_uruk", "espectro_espada", "arco"],
      3: ["orco", "troll", "rey_brujo", "espada_orco", "espectro_espada", "arco"],
      4: ["uruk", "uruk_hai", "olifante", "lurtz", "espada_uruk", "arco"],
      5: ["orco", "capitan_orco", "troll", "sauron", "espada_orco", "sauron_maza", "arco"]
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

    // Evita que animaciones Mixamo con Root Motion desplacen la malla lejos de su colisión física o la hundan bajo el suelo
    export function estabilizarClipMixamoInPlace(clip, nombreForzado = null, eliminarPosRaiz = false) {
      if (!clip) return null;
      const clonClip = clip.clone();
      if (nombreForzado) clonClip.name = nombreForzado;
      const esTrackPosRaiz = (name) =>
        /(^|:|_|\/)(Hips|Pelvis|Root|RootNode|Armature)\.position$/i.test(name) ||
        /mixamorig.*Hips\.position$/i.test(name);

      if (eliminarPosRaiz) {
        // Elimina todos los tracks .position para evitar cualquier offset vertical incompatible con la malla base
        clonClip.tracks = clonClip.tracks.filter((track) => !/\.position$/i.test(track.name));
        return clonClip;
      }

      // Fix definitivo anti-hundimiento: elimina las pistas .position del hueso raíz (Hips/Pelvis/Root)
      // en TODOS los clips animados de Aragorn, enemigos y compañeros para que ninguna animación arrastre el cuerpo bajo tierra.
      clonClip.tracks = clonClip.tracks.filter((track) => !esTrackPosRaiz(track.name));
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

          // Pivote de empuñadura: espadas/lanzas al ~17% desde la base; arco en el centro del mango (50%); escudo en su cara trasera
          const fracAgarre = (typeof cfg.fracAgarre === "number") ? cfg.fracAgarre : ((cfg.esArco || cfg.esVara) ? 0.50 : 0.17);
          let offX = -cen.x * factorLargo;
          let offY = -cen.y * factorLargo;
          let offZ = -cen.z * factorLargo;
          if (cfg.esEscudo) {
            // Normaliza el escudo orientando su cara plana (eje más delgado) hacia +Z y su alto hacia +Y,
            // y desplaza el origen (0,0,0) a la cara trasera donde apoya el antebrazo.
            const dims = [
              { axis: "x", len: tam.x },
              { axis: "y", len: tam.y },
              { axis: "z", len: tam.z }
            ].sort((a, b) => a.len - b.len);
            const thinAxis = dims[0].axis; // Normal de la cara frontal del escudo
            const tallAxis = dims[2].axis; // Alto principal del escudo
            if (thinAxis === "x" && tallAxis === "y") orientGroup.rotation.y = Math.PI / 2;
            else if (thinAxis === "x" && tallAxis === "z") { orientGroup.rotation.y = Math.PI / 2; orientGroup.rotation.z = Math.PI / 2; }
            else if (thinAxis === "y" && tallAxis === "z") orientGroup.rotation.x = Math.PI / 2;
            else if (thinAxis === "y" && tallAxis === "x") { orientGroup.rotation.x = Math.PI / 2; orientGroup.rotation.z = Math.PI / 2; }
            else if (thinAxis === "z" && tallAxis === "x") orientGroup.rotation.z = Math.PI / 2;
            orientGroup.position.z = dims[0].len * factorLargo * 0.5;
          } else if (maxAxis === "y") {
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
    function buscarHuesoAntebrazoIzq(modeloPersonaje) {
      let hueso = null;
      modeloPersonaje.traverse((n) => {
        if (!hueso && n.isBone && /LeftForeArm|ForeArm_L|L_ForeArm|LowerArm_L/i.test(n.name)) hueso = n;
      });
      return hueso;
    }
    export function acoplarArma(modeloPersonaje, claveArma, mano = "derecha", onAcoplada = null) {
      if (!modeloPersonaje || !claveArma) return null;
      const contenedorArma = new THREE.Group();
      contenedorArma.name = `Arma_${claveArma}_${mano}`;

      const cfgArma = AJUSTES_MODELOS[claveArma];
      const hueso = (cfgArma && cfgArma.huesoPreferido === "antebrazo_izq")
        ? (buscarHuesoAntebrazoIzq(modeloPersonaje) || buscarHuesoMano(modeloPersonaje, "izquierda"))
        : buscarHuesoMano(modeloPersonaje, mano);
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
        registrarArmaParaCalibrador(claveArma, clonArma, parentScale, contenedorArma);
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
    // CALIBRADOR VISUAL LIGERO DE ARMAS EN MANO (tecla F8)
    // - F8: activa/desactiva | Tab: cicla arma | J/L (X), I/K (Y), U/O (Z) | 1/2 (rotX), 3/4 (rotY), 5/6 (rotZ) | P: console.log
    // =========================================================================
    const CALIBRADOR_CLAVES = ["espada_uruk", "escudo_orco", "lanza_orco", "arco"];
    const instanciasArmasAcopladas = new Set();
    let calibradorActivo = false;
    let calibradorIdx = 0;
    let calibradorHudEl = null;
    let calibradorAvisoCopia = "";

    function registrarArmaParaCalibrador(claveArma, clonArma, parentScale, contenedorArma) {
      for (const it of instanciasArmasAcopladas) {
        if (!it.contenedorArma || !it.contenedorArma.parent) instanciasArmasAcopladas.delete(it);
      }
      instanciasArmasAcopladas.add({ claveArma, clonArma, parentScale, contenedorArma });
    }

    function aplicarCalibracionEnVivo(clave) {
      const cfg = AJUSTES_MODELOS[clave];
      if (!cfg) return 0;
      const p = cfg.posicion || (cfg.posicion = { x: 0, y: 0, z: 0 });
      const r = cfg.rotacion || (cfg.rotacion = { x: 0, y: 0, z: 0 });
      let count = 0;
      for (const it of instanciasArmasAcopladas) {
        if (!it.contenedorArma || !it.contenedorArma.parent) {
          instanciasArmasAcopladas.delete(it);
          continue;
        }
        if (it.claveArma !== clave) continue;
        const ps = it.parentScale || 1.0;
        it.clonArma.position.set(p.x / ps, (p.y + (cfg.alturaY || 0)) / ps, p.z / ps);
        it.clonArma.rotation.set(
          THREE.MathUtils.degToRad(r.x || 0),
          THREE.MathUtils.degToRad(r.y || 0),
          THREE.MathUtils.degToRad(r.z || 0)
        );
        count++;
      }
      return count;
    }

    function actualizarHudCalibrador() {
      if (!calibradorActivo) {
        if (calibradorHudEl) calibradorHudEl.style.display = "none";
        return;
      }
      if (!calibradorHudEl && typeof document !== "undefined") {
        const el = document.createElement("div");
        el.id = "armaCalibradorHUD";
        el.style.cssText =
          "position:fixed;left:12px;bottom:12px;z-index:9999;pointer-events:none;" +
          "background:rgba(12,14,18,0.86);color:#f1e8d6;border:1px solid rgba(212,175,55,0.55);" +
          "border-radius:6px;padding:8px 10px;font:12px/1.45 Consolas,monospace;min-width:255px;";
        document.body.appendChild(el);
        calibradorHudEl = el;
      }
      if (!calibradorHudEl) return;
      const clave = CALIBRADOR_CLAVES[calibradorIdx];
      const cfg = AJUSTES_MODELOS[clave] || {};
      const p = cfg.posicion || { x: 0, y: 0, z: 0 };
      const r = cfg.rotacion || { x: 0, y: 0, z: 0 };
      const activas = aplicarCalibracionEnVivo(clave);
      calibradorHudEl.style.display = "block";
      calibradorHudEl.innerHTML =
        `<div style="color:#ffd966;font-weight:bold;">[F8] Calibrador · ${clave} (${activas} activas)</div>` +
        `<div>pos: x=${p.x.toFixed(3)} y=${p.y.toFixed(3)} z=${p.z.toFixed(3)}</div>` +
        `<div>rot: x=${Math.round(r.x)}° y=${Math.round(r.y)}° z=${Math.round(r.z)}°</div>` +
        `<div style="color:#a9b4c2;font-size:11px;">Tab: arma · J/L I/K U/O: pos · 1-6: rot · Shift: fino · P: log</div>` +
        (calibradorAvisoCopia ? `<div style="color:#8ce99a;font-size:11px;">${calibradorAvisoCopia}</div>` : "");
    }

    if (typeof window !== "undefined") {
      window.addEventListener("keydown", (e) => {
        if (e.code === "F8") {
          e.preventDefault();
          calibradorActivo = !calibradorActivo;
          calibradorAvisoCopia = "";
          if (calibradorActivo) {
            // Prioriza la primera arma visible actualmente en escena
            const idxVisible = CALIBRADOR_CLAVES.findIndex((cl) => {
              for (const it of instanciasArmasAcopladas) {
                if (it.claveArma === cl && it.contenedorArma && it.contenedorArma.parent && it.contenedorArma.visible) return true;
              }
              return false;
            });
            if (idxVisible >= 0) calibradorIdx = idxVisible;
          }
          actualizarHudCalibrador();
          return;
        }
        if (!calibradorActivo) return;

        const clave = CALIBRADOR_CLAVES[calibradorIdx];
        const cfg = AJUSTES_MODELOS[clave];
        if (!cfg) return;
        if (!cfg.posicion) cfg.posicion = { x: 0, y: 0, z: 0 };
        if (!cfg.rotacion) cfg.rotacion = { x: 0, y: 0, z: 0 };

        const stepPos = e.shiftKey ? 0.005 : 0.02;
        const stepRot = e.shiftKey ? 1 : 5;
        let handled = true;
        calibradorAvisoCopia = "";

        if (e.code === "Tab") {
          calibradorIdx = (calibradorIdx + 1) % CALIBRADOR_CLAVES.length;
        } else if (e.code === "KeyJ") cfg.posicion.x = +(cfg.posicion.x - stepPos).toFixed(4);
        else if (e.code === "KeyL") cfg.posicion.x = +(cfg.posicion.x + stepPos).toFixed(4);
        else if (e.code === "KeyI") cfg.posicion.y = +(cfg.posicion.y + stepPos).toFixed(4);
        else if (e.code === "KeyK") cfg.posicion.y = +(cfg.posicion.y - stepPos).toFixed(4);
        else if (e.code === "KeyU") cfg.posicion.z = +(cfg.posicion.z - stepPos).toFixed(4);
        else if (e.code === "KeyO") cfg.posicion.z = +(cfg.posicion.z + stepPos).toFixed(4);
        else if (e.code === "Digit1") cfg.rotacion.x = Math.round(cfg.rotacion.x - stepRot);
        else if (e.code === "Digit2") cfg.rotacion.x = Math.round(cfg.rotacion.x + stepRot);
        else if (e.code === "Digit3") cfg.rotacion.y = Math.round(cfg.rotacion.y - stepRot);
        else if (e.code === "Digit4") cfg.rotacion.y = Math.round(cfg.rotacion.y + stepRot);
        else if (e.code === "Digit5") cfg.rotacion.z = Math.round(cfg.rotacion.z - stepRot);
        else if (e.code === "Digit6") cfg.rotacion.z = Math.round(cfg.rotacion.z + stepRot);
        else if (e.code === "KeyP") {
          const out =
            `${clave}: {\n` +
            `  posicion: { x: ${Number(cfg.posicion.x.toFixed(3))}, y: ${Number(cfg.posicion.y.toFixed(3))}, z: ${Number(cfg.posicion.z.toFixed(3))} },\n` +
            `  rotacion: { x: ${Math.round(cfg.rotacion.x)}, y: ${Math.round(cfg.rotacion.y)}, z: ${Math.round(cfg.rotacion.z)} }\n` +
            `}`;
          console.log(`[Calibrador Armas] Pegar en AJUSTES_MODELOS (js/datos.js):\n${out}`);
          calibradorAvisoCopia = "Impreso en consola (F12)";
        } else {
          handled = false;
        }

        if (handled) {
          e.preventDefault();
          e.stopImmediatePropagation();
          actualizarHudCalibrador();
        }
      }, true);
    }

    // =========================================================================
    // CLIPS EXTRA ("Without Skin" de Mixamo): salto, voltereta, muerte e impacto
    // - Se descargan UNA sola vez, se guardan en caché y se reutilizan para Aragorn y todos los enemigos
    // - Solo se conserva el AnimationClip (la malla sobrante se libera al instante)
    // - Cada instancia adapta el track de caderas (Hips.position) a su propio esqueleto (unidades cm/m distintas)
    // =========================================================================
    export const clipsExtraCache = {};
    const RUTAS_CLIPS_EXTRA = {
      salto: "modelos/Salto.fbx",
      voltereta: "modelos/Voltereta.fbx",
      morir: "modelos/Morir.fbx",           // Muerte de Aragorn
      morirOrco: "modelos/Morir_Orco.fbx",   // Muerte de orcos / enemigos
      golpe: "modelos/Golpe.fbx",            // Reacción de impacto de enemigos
      arcoIdle: { ruta: "modelos/Arquero_Idle.fbx", alt: "modelos/Arquero_Guardia.fbx" },
      arcoTensar: "modelos/Arquero_Tensar.fbx",
      arcoDisparo: "modelos/Arquero_Disparo.fbx",
      escudo: "modelos/Escudo.fbx",                // Guardia del Escudero (Fase 2A)
      escudoAtaque: "modelos/Escudo_Ataque.fbx",  // Golpe de escudo / contraataque del Escudero
      lanza: "modelos/Lanza.fbx",                 // Estocada / embestida del Lancero
      correr: "modelos/Aragorn_correr.fbx"        // Fase 6: clip Mixamo de carrera retargeteable a enemigos y compañeros
    };
    const promesasClipsExtra = {};
    const RE_HIPS_POS = /Hips\.position$/i;

    export function asegurarClipsExtra(claves) {
      return Promise.all(claves.map((k) => {
        if (clipsExtraCache[k]) return Promise.resolve(clipsExtraCache[k]);
        if (promesasClipsExtra[k]) return promesasClipsExtra[k];
        const entry = RUTAS_CLIPS_EXTRA[k];
        const ruta = typeof entry === "string" ? entry : (entry && entry.ruta);
        const rutaAlt = typeof entry === "object" && entry ? (entry.alt || null) : null;
        if (!ruta) return Promise.resolve(null);
        promesasClipsExtra[k] = cargarArchivo3DPromesa(ruta, "fbx", rutaAlt)
          .then((res) => {
            delete promesasClipsExtra[k];
            const base = res.animations && res.animations[0] ? res.animations[0] : null;
            if (res.scene) liberarEscenaCompletaGPU(res.scene);
            if (!base) {
              console.warn(`[El Rey de Gondor] "${ruta}" no contiene ningún clip de animación.`);
              return null;
            }
            const clip = base.clone();
            clip.name = k;
            clipsExtraCache[k] = clip;
            console.log(`[El Rey de Gondor] Clip "${ruta}" en caché (${clip.duration.toFixed(2)}s).`);
            return clip;
          })
          .catch((e) => {
            delete promesasClipsExtra[k];
            console.warn(`[El Rey de Gondor] No se pudo cargar el clip "${ruta}":`, e);
            return null;
          });
        return promesasClipsExtra[k];
      }));
    }

    function encontrarHuesoCaderas(raiz) {
      let hueso = null;
      raiz.traverse((n) => {
        if (!hueso && n.isBone && /Hips$/i.test(n.name)) hueso = n;
      });
      return hueso;
    }

    // Posición "de referencia" de las caderas: prioriza clipPrimario (misma escala y altura que el suelo del personaje)
    function obtenerRefCaderas(clipPrimario, hipsRest) {
      const t = clipPrimario && clipPrimario.tracks.find((tr) => RE_HIPS_POS.test(tr.name));
      if (t && t.values.length >= 3) return { x: t.values[0], y: t.values[1], z: t.values[2] };
      if (hipsRest && Math.abs(hipsRest.y) > 1e-4) {
        return { x: hipsRest.x, y: hipsRest.y, z: hipsRest.z };
      }
      return null;
    }

    // Fase 6 Fix: retargetea un clip Mixamo conservando ÚNICAMENTE pistas .quaternion (elimina .position y .scale)
    // Así el esqueleto de cada enemigo/compañero mantiene intacta su altura base y jamás se hunde al correr.
    function retargetearClipMixamo(clip, raizDestino) {
      if (!clip || !raizDestino) return clip;
      const mapaHuesos = new Map();
      raizDestino.traverse((n) => {
        if (n.isBone && n.name) {
          const limpio = n.name.replace(/^.*(?:mixamorig\d*:?|[:|\/])/i, "").toLowerCase();
          if (limpio && !mapaHuesos.has(limpio)) mapaHuesos.set(limpio, n.name);
        }
      });
      const tracksMapeados = [];
      for (const tr of clip.tracks) {
        if (!/\.quaternion$/i.test(tr.name)) continue; // Descarta TODAS las pistas .position (incl. Hips.position) y .scale
        const dotIdx = tr.name.lastIndexOf(".");
        const huesoSrc = tr.name.slice(0, dotIdx);
        const prop = tr.name.slice(dotIdx);
        const limpio = huesoSrc.replace(/^.*(?:mixamorig\d*:?|[:|\/])/i, "").toLowerCase();
        const huesoDst = mapaHuesos.get(limpio);
        if (huesoDst && huesoDst !== huesoSrc) {
          const clonTr = tr.clone();
          clonTr.name = huesoDst + prop;
          tracksMapeados.push(clonTr);
        } else if (huesoDst) {
          tracksMapeados.push(tr);
        }
      }
      return new THREE.AnimationClip(clip.name, clip.duration, tracksMapeados);
    }

    // Devuelve un clip con el track de caderas adaptado:
    // - En clips vivos (modo "fijo"), elimina Hips.position por completo para que las caderas jamás bajen de su altura base.
    // - En clips de caída/muerte (modo "escalaY"), acota el descenso vertical de forma segura sin hundir bajo el suelo.
    function adaptarClipACaderas(clip, ref, restY, modo = "fijo") {
      if (!clip) return clip;
      const t = clip.tracks.find((tr) => RE_HIPS_POS.test(tr.name));
      if (!t || t.values.length < 3) return clip;
      if (modo !== "escalaY" || !ref) {
        return new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.filter((tr) => !RE_HIPS_POS.test(tr.name)));
      }
      const v = t.values;
      const y0 = v[1];
      const baseY = Math.abs(ref.y) > 1e-4 ? Math.abs(ref.y) : Math.abs(restY || 1);
      const ratio = (baseY > 1e-4 && Math.abs(y0) > 1e-4) ? (baseY / Math.abs(y0)) : 1;
      const factor = (ratio > 10 || ratio < 0.1) ? ratio : 1;
      const minY = baseY * 0.22;
      const maxY = baseY * 1.35;
      const nv = new Float32Array(v.length);
      for (let i = 0; i < v.length; i += 3) {
        nv[i] = ref.x;
        const yCalc = ref.y + (v[i + 1] - y0) * factor;
        nv[i + 1] = Math.min(maxY, Math.max(minY, yCalc));
        nv[i + 2] = ref.z;
      }
      const nuevoTrack = new THREE.VectorKeyframeTrack(t.name, t.times, nv);
      return new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.map((tr) => (tr === t ? nuevoTrack : tr)));
    }

    // Mide en tiempo real la altura de los huesos de los pies (LeftToeBase/RightToeBase o LeftFoot/RightFoot, o Box3)
    // y ajusta ajustePivot.position.y para que la suela quede SIEMPRE exactamente en y = groundY (nunca hundida).
    const _footWorldPos = new THREE.Vector3();
    const _tmpFootBox = new THREE.Box3();
    export function clavarPiesEnSuelo(gi, groundY = 0) {
      if (!gi || !gi.root || !gi.ajustePivot) return;
      gi.root.updateMatrixWorld(true);
      let minSoleY = Infinity;
      if (gi.footBones && gi.footBones.length > 0) {
        const soleOff = gi.footSoleOffset || 0.04;
        for (let i = 0; i < gi.footBones.length; i++) {
          gi.footBones[i].getWorldPosition(_footWorldPos);
          const soleY = _footWorldPos.y - soleOff;
          if (soleY < minSoleY) minSoleY = soleY;
        }
      } else if (gi.clon) {
        _tmpFootBox.setFromObject(gi.clon);
        if (isFinite(_tmpFootBox.min.y)) minSoleY = _tmpFootBox.min.y;
      }
      if (!isFinite(minSoleY)) return;
      const targetY = groundY + 0.04; // +4cm sobre la cara superior del suelo/relieve orgánico
      const delta = targetY - minSoleY;
      if (Math.abs(delta) > 0.002) {
        gi.ajustePivot.position.y = Math.max(-2.5, Math.min(4.0, gi.ajustePivot.position.y + delta));
      }
    }

    // --- Muerte de enemigos: reproduce Morir_Orco una sola vez y se queda clavada en el último fotograma ---
    export function iniciarMuerteEnemigo(gi) {
      if (!gi || !gi.mixer || !gi.hipsRest) return null;
      const base = clipsExtraCache.morirOrco;
      if (!base) return null;
      const clip = adaptarClipACaderas(base, gi.hipsRef, gi.hipsRest.y, "escalaY");
      if (gi.stopRunAction) gi.stopRunAction(true);
      gi.mixer.stopAllAction();
      gi.mixer.timeScale = 1; // por si estaba "dormido" fuera de su radio de activación
      gi.impactoActivo = false;
      gi.accionExtraActiva = null;
      if (gi.root) gi.root.rotation.y = 0;
      establecerDestelloArma(gi, 0);
      const action = gi.mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.enabled = true;
      action.timeScale = 1.0;
      action.setEffectiveWeight(1);
      action.reset().play();
      return { action, duracion: clip.duration };
    }

    // --- Impacto de enemigos: mezcla Golpe.fbx sobre su animación normal mientras dura la reacción ---
    export function activarImpactoEnemigo(gi, reiniciar = false) {
      if (!gi || !gi.mixer || !gi.mainAction) return false;
      if (!gi.hitAction) {
        const base = clipsExtraCache.golpe;
        if (!base || !gi.hipsRest) return false;
        const clip = adaptarClipACaderas(base, gi.hipsRef, gi.hipsRest.y, "escalaY");
        gi.hitAction = gi.mixer.clipAction(clip);
        gi.hitAction.setLoop(THREE.LoopOnce, 1);
        gi.hitAction.clampWhenFinished = true;
      }
      if (!gi.impactoActivo || reiniciar) {
        gi.mixer.timeScale = 1;
        if (gi.transicionarAccion) {
          gi.transicionarAccion(gi.hitAction, 0.08, true, 1.7);
        } else {
          if (gi.stopRunAction) gi.stopRunAction(true);
          if (gi.accionExtraActiva) gi.accionExtraActiva.setEffectiveWeight(0);
          gi.mainAction.setEffectiveWeight(0);
          gi.hitAction.enabled = true;
          gi.hitAction.reset();
          gi.hitAction.timeScale = 1.7;
          gi.hitAction.setEffectiveWeight(1);
          gi.hitAction.play();
        }
        gi.impactoActivo = true;
      }
      return true;
    }

    export function desactivarImpactoEnemigo(gi) {
      if (!gi || !gi.impactoActivo) return;
      gi.impactoActivo = false;
      if (gi.accionExtraActiva) {
        if (gi.transicionarAccion) gi.transicionarAccion(gi.accionExtraActiva, 0.12, false, gi.accionExtraActiva.timeScale || 1.0);
        else {
          if (gi.hitAction) gi.hitAction.fadeOut(0.12);
          gi.accionExtraActiva.enabled = true;
          gi.accionExtraActiva.setEffectiveWeight(1);
          gi.accionExtraActiva.play();
        }
      } else if (gi.mainAction) {
        if (gi.hitAction) gi.hitAction.fadeOut(0.12);
        if (gi.resetLocoEstado) gi.resetLocoEstado();
      }
    }

    // =========================================================================
    // FASE 2A · ARQUETIPOS: equipamiento, animaciones propias y activación por radio
    // =========================================================================
    // Acopla al enemigo las armas de su arquetipo (Escudo_Orco.glb / Lanza_Orco.glb) una sola vez.
    // Devuelve true cuando el modelo 3D ya existe (equipado o sin nada que equipar).
    export function equiparArquetipoEnemigo(orc) {
      const gi = orc && orc.mesh && orc.mesh.userData && orc.mesh.userData.glbInst;
      if (!gi || !gi.clon) return false;
      if (gi.arquetipoEquipado) return true;
      gi.arquetipoEquipado = true;
      const arq = ARQUETIPOS[orc.arquetipo];
      const ocultarEspadasOriginales = () => {
        if (gi.armaDerechaObj) gi.armaDerechaObj.visible = false;
        gi.clon.traverse((n) => {
          if (n.name && /^Arma_espada/i.test(n.name)) n.visible = false;
        });
      };

      if (!arq) {
        // Cuerpo a cuerpo sin arquetipo de arco ni lanza: mantiene visible únicamente su espada original
        if (gi.armaDerechaObj) gi.armaDerechaObj.visible = true;
        return true;
      }

      if (orc.arquetipo === "arquero" || orc.role === "archer") {
        // Arquero: oculta cualquier espada original para llevar únicamente el arco en mano izquierda
        ocultarEspadasOriginales();
        if (!gi.armaIzquierdaObj) {
          gi.armaIzquierdaObj = acoplarArma(gi.clon, "arco", "izquierda");
        }
        if (gi.armaIzquierdaObj) {
          gi.armaIzquierdaObj.visible = true;
          gi.armaIzquierdaObj.rotation.set(0.16, Math.PI + 0.25, -0.14);
        }
        return true;
      }
      if (orc.arquetipo === "bruto") {
        // El Bruto/Troll mantiene intacta su escala y animaciones pesadas
        return true;
      }

      if (arq.armaIzquierda && arq.armaIzquierda !== "arco") {
        gi.armaEscudoObj = acoplarArma(gi.clon, arq.armaIzquierda, "izquierda");
      }
      if (arq.armaDerecha) {
        // Lancero: oculta cualquier espada original antes de acoplar la lanza
        ocultarEspadasOriginales();
        gi.armaLanzaMats = [];
        gi.armaLanzaObj = acoplarArma(gi.clon, arq.armaDerecha, "derecha", (contenedor) => {
          // Materiales propios de ESTA lanza para poder hacer el destello de aviso sin afectar a otros lanceros
          contenedor.traverse((n) => {
            if (!n.isMesh || !n.material) return;
            const clonar = (m) => {
              if (!m || !m.emissive) return m;
              const c = m.clone();
              c.userData = {};
              gi.armaLanzaMats.push(c);
              return c;
            };
            n.material = Array.isArray(n.material) ? n.material.map(clonar) : clonar(n.material);
          });
        });
      }
      return true;
    }

    // Destello emisivo (aviso de embestida) sobre la lanza de este enemigo; intensidad 0 lo apaga
    export function establecerDestelloArma(gi, intensidad) {
      if (!gi || !gi.armaLanzaMats) return;
      for (const m of gi.armaLanzaMats) {
        m.emissive.setHex(intensidad > 0 ? 0xff3b1a : 0x000000);
        m.emissiveIntensity = intensidad;
      }
    }

    // IA y animaciones solo dentro del radio de activación: fuera, el AnimationMixer queda congelado (timeScale 0)
    export function establecerActivacionEnemigo(orc, activa) {
      if (orc._iaActiva === activa) return;
      orc._iaActiva = activa;
      const gi = orc.mesh && orc.mesh.userData && orc.mesh.userData.glbInst;
      if (gi && gi.mixer) gi.mixer.timeScale = activa ? 1 : 0;
    }

    // Reproduce un clip propio del arquetipo (escudo, escudoAtaque, lanza, arcoIdle, arcoTensar, arcoDisparo)
    export function reproducirClipEnemigo(gi, clave, escala = 1.0, enBucle = false) {
      if (!gi || !gi.mixer || !gi.mainAction || !gi.hipsRest) return null;
      const base = clipsExtraCache[clave];
      if (!base) return null;
      if (!gi.accionesExtra) gi.accionesExtra = {};
      let act = gi.accionesExtra[clave];
      if (!act) {
        const clip = adaptarClipACaderas(base, gi.hipsRef, gi.hipsRest.y, "fijo");
        act = gi.mixer.clipAction(clip);
        act.setLoop(enBucle ? THREE.LoopRepeat : THREE.LoopOnce, enBucle ? Infinity : 1);
        act.clampWhenFinished = !enBucle;
        gi.accionesExtra[clave] = act;
      }
      gi.mixer.timeScale = 1;
      if (enBucle && gi.accionExtraActiva === act && act.isRunning()) {
        act.enabled = true;
        act.setEffectiveWeight(1);
        act.timeScale = escala;
        return { action: act, duracion: act.getClip().duration / Math.max(0.01, escala) };
      }
      if (gi.transicionarAccion) {
        gi.transicionarAccion(act, 0.13, true, escala);
      } else {
        if (gi.stopRunAction) gi.stopRunAction(true);
        if (gi.accionExtraActiva && gi.accionExtraActiva !== act) gi.accionExtraActiva.stop();
        gi.mainAction.setEffectiveWeight(0);
        act.enabled = true;
        act.reset();
        act.timeScale = escala;
        act.setEffectiveWeight(1);
        act.play();
      }
      gi.accionExtraActiva = act;
      return { action: act, duracion: act.getClip().duration / Math.max(0.01, escala) };
    }

    // =========================================================================
    // FASE 2B · CACHÉ Y CLONADO DE modelos/Flecha.glb (Aragorn + Arqueros Orcos)
    // =========================================================================
    let flechaGLBTemplate = null;
    let promesaFlechaGLB = null;
    const FLECHA_TRAIL_GEO = new THREE.CylinderGeometry(0.012, 0.045, 0.95, 6);
    FLECHA_TRAIL_GEO.rotateX(Math.PI / 2);
    const FLECHA_TRAIL_MAT_HERO = new THREE.MeshBasicMaterial({
      color: 0xffe89e, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const FLECHA_TRAIL_MAT_ORC = new THREE.MeshBasicMaterial({
      color: 0xff4d3b, transparent: true, opacity: 0.52, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const FLECHA_GLOW_GEO = new THREE.SphereGeometry(0.06, 6, 6);
    const FLECHA_GLOW_MAT_HERO = new THREE.MeshBasicMaterial({
      color: 0xfff5cc, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false
    });
    const FLECHA_GLOW_MAT_ORC = new THREE.MeshBasicMaterial({
      color: 0xff6b4a, transparent: true, opacity: 0.80, blending: THREE.AdditiveBlending, depthWrite: false
    });

    export function asegurarFlechaGLBCargada() {
      if (flechaGLBTemplate) return Promise.resolve(flechaGLBTemplate);
      if (promesaFlechaGLB) return promesaFlechaGLB;
      promesaFlechaGLB = cargarArchivo3DPromesa("modelos/Flecha.glb", "glb")
        .then((gltf) => {
          promesaFlechaGLB = null;
          if (!gltf || !gltf.scene) return null;
          const raw = gltf.scene;
          prepararMallasModelo(raw, true);
          raw.updateMatrixWorld(true);
          const caja = new THREE.Box3().setFromObject(raw);
          const tam = new THREE.Vector3();
          const cen = new THREE.Vector3();
          caja.getSize(tam);
          caja.getCenter(cen);

          // Normaliza el eje más largo de la flecha hacia +Z (punta exactamente alineada con el vector de vuelo para lookAt)
          let maxAxis = "z", maxLen = tam.z;
          if (tam.x > maxLen) { maxAxis = "x"; maxLen = tam.x; }
          if (tam.y > maxLen) { maxAxis = "y"; maxLen = tam.y; }
          const escala = maxLen > 0.0001 ? (1.32 / maxLen) : 1.0;

          const pivote = new THREE.Group();
          const orient = new THREE.Group();
          raw.scale.setScalar(escala);
          raw.position.set(-cen.x * escala, -cen.y * escala, -cen.z * escala);
          if (maxAxis === "y") orient.rotation.x = Math.PI / 2;
          else if (maxAxis === "x") orient.rotation.y = Math.PI / 2;
          orient.add(raw);
          pivote.add(orient);
          marcarActivoCompartido(pivote);

          flechaGLBTemplate = pivote;
          console.log('[El Rey de Gondor] Proyectil "modelos/Flecha.glb" en caché.');
          return flechaGLBTemplate;
        })
        .catch((err) => {
          promesaFlechaGLB = null;
          console.warn('[El Rey de Gondor] No se pudo cargar "modelos/Flecha.glb" (se mantiene flecha geométrica):', err);
          return null;
        });
      return promesaFlechaGLB;
    }

    // Clona Flecha.glb orientada en +Z con una estela/brillo sutil (dorado-blanco para Aragorn, rojizo para orcos)
    export function clonarFlechaGLB(esEnemigo = false) {
      if (!flechaGLBTemplate) return null;
      const grp = new THREE.Group();
      grp.name = "FlechaGLB_Inst";
      grp.add(flechaGLBTemplate.clone(true));
      const trail = new THREE.Mesh(FLECHA_TRAIL_GEO, esEnemigo ? FLECHA_TRAIL_MAT_ORC : FLECHA_TRAIL_MAT_HERO);
      trail.position.z = -0.55;
      grp.add(trail);
      const glow = new THREE.Mesh(FLECHA_GLOW_GEO, esEnemigo ? FLECHA_GLOW_MAT_ORC : FLECHA_GLOW_MAT_HERO);
      glow.position.z = 0.56;
      grp.add(glow);
      return grp;
    }

    // Sustituye visualmente un mesh/grupo de proyectil por Flecha.glb (reversible al devolver al pool)
    export function aplicarFlechaGLBEnProyectil(meshProyectil, esEnemigo = false) {
      if (!meshProyectil || !flechaGLBTemplate) return false;
      if (meshProyectil.userData._flechaGLBNode) return true;
      const clon = clonarFlechaGLB(esEnemigo);
      if (!clon) return false;
      if (meshProyectil.isMesh) {
        // Proyectil simple (BoxGeometry de enemyArrows): oculta la geometría base con opacidad 0 y monta la flecha hija
        meshProyectil.userData._prevMatVis = meshProyectil.material ? meshProyectil.material.visible : true;
        if (meshProyectil.material) meshProyectil.material.visible = false;
        const sz = (meshProyectil.scale && meshProyectil.scale.z) ? meshProyectil.scale.z : 1;
        clon.scale.set(1, 1, 1 / Math.max(0.1, sz));
      } else {
        // Grupo de flecha geométrica de Aragorn: oculta las piezas procedurales
        for (const ch of meshProyectil.children) ch.visible = false;
      }
      meshProyectil.add(clon);
      meshProyectil.userData._flechaGLBNode = clon;
      return true;
    }

    export function limpiarFlechaGLBEnProyectil(meshProyectil) {
      if (!meshProyectil || !meshProyectil.userData || !meshProyectil.userData._flechaGLBNode) return;
      const node = meshProyectil.userData._flechaGLBNode;
      meshProyectil.remove(node);
      delete meshProyectil.userData._flechaGLBNode;
      if (meshProyectil.isMesh) {
        if (meshProyectil.material) meshProyectil.material.visible = meshProyectil.userData._prevMatVis !== false;
      } else {
        for (const ch of meshProyectil.children) ch.visible = true;
      }
    }

    // =========================================================================
    // FASE 3 · SISTEMA DE CACHÉ Y CLONADO DE PROPS MODULARES 3D (texturas/ y modelos/props/)
    // - Carga cada prop (.fbx/.glb) una sola vez, lo normaliza en altura con base en y = 0 y lo marca sharedAsset
    // - Busca primero en texturas/<Nombre>.fbx (ubicación actual) con alternativa modelos/props/<Nombre>.fbx
    // =========================================================================
    const PROPS_CATALOGO = {
      Arch:                   { alto: 7.2 },
      Arch_bars:              { alto: 7.2 },
      Column:                 { alto: 5.6 },
      Column2:                { alto: 5.6 },
      Wall_Modular:           { alto: 4.4 },
      Decorative_Wall:        { alto: 4.4 },
      Stairs_Modular:         { alto: 2.6 },
      Torch:                  { alto: 2.0 },
      Woodfire:               { alto: 1.15 },
      Banner:                 { alto: 3.3 },
      Banner_wall:            { alto: 2.6 },
      Statue_Horse:           { alto: 4.4 },
      Pedestal:               { alto: 1.55 },
      Sword_WallMount:        { alto: 1.75 },
      Barrel:                 { alto: 1.05 },
      Crate:                  { alto: 1.15 },
      Chest:                  { alto: 0.92 },
      Fence_Straight_Modular: { alto: 1.75 },
      Spikes:                 { alto: 1.35 },
      Skull:                  { alto: 0.42 }
    };
    const props3DCache = {};
    const promesasProps3D = {};

    function cargarPropIndividual(nombre) {
      if (props3DCache[nombre]) return Promise.resolve(props3DCache[nombre]);
      if (promesasProps3D[nombre]) return promesasProps3D[nombre];
      const cfg = PROPS_CATALOGO[nombre] || { alto: 2.0 };
      const rutaPrincipal = `texturas/${nombre}.fbx`;
      const rutaAlt = `modelos/props/${nombre}.fbx`;

      promesasProps3D[nombre] = cargarArchivo3DPromesa(rutaPrincipal, "fbx", rutaAlt)
        .then((res) => {
          delete promesasProps3D[nombre];
          if (!res || !res.scene) return null;
          const raw = res.scene;
          raw.traverse((n) => {
            if (n.isMesh) {
              n.castShadow = false;
              n.receiveShadow = true;
              n.frustumCulled = true;
              const mats = Array.isArray(n.material) ? n.material : [n.material];
              for (const m of mats) {
                if (!m) continue;
                m.fog = true;
                if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
                if (typeof m.roughness === "number") m.roughness = Math.max(0.55, m.roughness);
              }
            }
          });

          raw.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(raw);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);

          const refDim = Math.max(size.y, 0.001);
          const escala = cfg.alto / refDim;

          const pivote = new THREE.Group();
          pivote.name = `Prop_${nombre}`;
          raw.scale.setScalar(escala);
          raw.position.set(-center.x * escala, -box.min.y * escala, -center.z * escala);
          pivote.add(raw);
          marcarActivoCompartido(pivote);

          props3DCache[nombre] = pivote;
          return pivote;
        })
        .catch((err) => {
          delete promesasProps3D[nombre];
          console.warn(`[Props 3D] No se pudo cargar "${nombre}" desde ${rutaPrincipal} ni ${rutaAlt}:`, err);
          return null;
        });

      return promesasProps3D[nombre];
    }

    export function asegurarPropsCargados(nombres = []) {
      const unicos = Array.from(new Set(nombres.filter((n) => Boolean(PROPS_CATALOGO[n]))));
      return Promise.all(unicos.map(cargarPropIndividual));
    }

    // Clona un prop cacheado, aplica posición/rotación/escala/material opcional y congela sus matrices (0 coste por frame)
    export function clonarProp3D(nombre, { x = 0, y = 0, z = 0, rotY = 0, rotX = 0, escala = 1.0, materialOverride = null } = {}) {
      const tpl = props3DCache[nombre];
      if (!tpl) return null;
      const inst = tpl.clone(true);
      inst.position.set(x, y, z);
      inst.rotation.set(rotX, rotY, 0);
      inst.scale.setScalar(escala);
      inst.traverse((n) => {
        if (n.isMesh) {
          n.castShadow = false;
          n.receiveShadow = true;
          n.frustumCulled = true;
          if (materialOverride) n.material = materialOverride;
        }
      });
      inst.updateMatrixWorld(true);
      inst.traverse((n) => {
        n.matrixAutoUpdate = false;
        n.updateMatrix();
      });
      return inst;
    }

    export function finalizarClipEnemigo(gi) {
      if (!gi || !gi.accionExtraActiva) return;
      const prev = gi.accionExtraActiva;
      gi.accionExtraActiva = null;
      prev.fadeOut(0.14);
      if (gi.resetLocoEstado) gi.resetLocoEstado();
    }

    // Libera el AnimationMixer de una instancia (cadáveres que desaparecen, cambio de nivel)
    export function liberarInstanciaAnimada(gi) {
      if (!gi || !gi.mixer) return;
      gi.mixer.stopAllAction();
      if (gi.clon) gi.mixer.uncacheRoot(gi.clon);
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
        asegurarArmaCargada("arco"),
        asegurarClipsExtra(["salto", "voltereta", "morir", "arcoIdle", "arcoTensar", "arcoDisparo"])
      ]).then(([resCorrer, resEspada, resArco]) => {
        delete promesasModelos3D[clave];
        if (!resCorrer && !resEspada && !resArco) {
          console.warn("[El Rey de Gondor] No se pudieron cargar los FBX de Aragorn; usando figura de respaldo.");
          return null;
        }

        // Extrae únicamente los clips de animación y libera enseguida las mallas sobrantes para ahorrar memoria
        const clips = [];
        const clipCorrer = resCorrer && resCorrer.animations[0] ? estabilizarClipMixamoInPlace(resCorrer.animations[0], "correr", false) : null;
        const clipEspada = resEspada && resEspada.animations[0] ? estabilizarClipMixamoInPlace(resEspada.animations[0], "espada", false) : null;
        // Elimina .position del hueso raíz (Hips/Armature) en el clip de arco para que Aragorn nunca suba ni desaparezca en el eje Y
        const clipArco = resArco && resArco.animations[0] ? estabilizarClipMixamoInPlace(resArco.animations[0], "arco", true) : null;
        if (clipCorrer) {
          clips.push(clipCorrer);
          if (!clipsExtraCache.correr) clipsExtraCache.correr = clipCorrer; // Reutilizado por enemigos y compañeros sin doble descarga
        }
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

      const promesas = [cargarAragornUnicoFBX(), asegurarClipsExtra(["morirOrco", "golpe", "correr"]), asegurarFlechaGLBCargada()];
      // Niveles con arquetipos (Moria, Isengard, Minas Tirith, Mordor): armas y animaciones de Escudero, Lancero y Arquero
      if (nivelId === 1 || nivelId === 2 || nivelId === 3 || nivelId === 5) {
        promesas.push(
          asegurarClipsExtra(["escudo", "escudoAtaque", "lanza", "arcoIdle", "arcoTensar", "arcoDisparo"]),
          asegurarArmaCargada("escudo_orco"),
          asegurarArmaCargada("lanza_orco")
        );
      }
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

    function crearInstanciaClonadaGLB(clave, extraScale = 1.0, proyectarSombra = false, opciones = null) {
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

      // Fase 5: calcula el Box3 real en reposo para clavar la base de los pies exactamente en y = 0
      normPivot.updateMatrixWorld(true);
      const boxReposo = new THREE.Box3().setFromObject(normPivot);
      if (isFinite(boxReposo.min.y)) {
        normPivot.position.y -= boxReposo.min.y;
      }

      const ajustePivot = new THREE.Group();
      ajustePivot.position.y = Math.max(0, cfg.alturaY || 0);
      ajustePivot.rotation.set(
        THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.x) || 0),
        THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.y) || 0),
        THREE.MathUtils.degToRad((cfg.rotacion && cfg.rotacion.z) || 0)
      );
      ajustePivot.add(normPivot);

      const animPivot = new THREE.Group();
      animPivot.add(ajustePivot);

      // Acopla desde el inicio las armas a los huesos RightHand / LeftHand.
      // Los enemigos arqueros llevan modelos/Arco.glb en mano izquierda en lugar de espada de orco.
      const esArquero = Boolean(opciones && opciones.esArquero);
      let armaDerechaObj = null;
      let armaIzquierdaObj = null;
      if (esArquero) {
        armaIzquierdaObj = acoplarArma(clon, "arco", "izquierda");
      } else {
        if (cfg.armaDerecha) {
          armaDerechaObj = acoplarArma(clon, cfg.armaDerecha, "derecha");
        }
        if (cfg.armaIzquierda) {
          armaIzquierdaObj = acoplarArma(clon, cfg.armaIzquierda, "izquierda");
          if (clave === "aragorn" && armaIzquierdaObj) {
            armaIzquierdaObj.visible = false; // Aragorn solo muestra el arco al equiparlo
            // Agarre natural en mano izquierda: curva hacia delante y cuerda hacia Aragorn
            armaIzquierdaObj.rotation.set(0.14, Math.PI + 0.18, -0.10);
          }
        }
      }

      let mixer = null;
      let playClip = null;
      let mainAction = null;
      let mainClipDuration = 0;
      let tieneClip = () => false;
      let clipDuracion = {};

      // Posición de reposo de las caderas y huesos de los pies del esqueleto clonado (para clavarPiesEnSuelo)
      const hipsBone = encontrarHuesoCaderas(clon);
      const hipsRest = hipsBone ? { x: hipsBone.position.x, y: hipsBone.position.y, z: hipsBone.position.z } : null;
      let hipsRef = null;
      const toeBones = [];
      const ankleBones = [];
      clon.traverse((n) => {
        if (!n.isBone || !n.name) return;
        if (/ToeBase|Toe_End|Toe$/i.test(n.name)) toeBones.push(n);
        else if (/Foot$/i.test(n.name)) ankleBones.push(n);
      });
      const footBones = toeBones.length > 0 ? toeBones : ankleBones;
      const footSoleOffset = toeBones.length > 0 ? 0.03 : 0.085;

      if (datos.animations && datos.animations.length > 0) {
        mixer = new THREE.AnimationMixer(clon);
        const clips = datos.animations;

        if (clave === "aragorn") {
          // Normaliza TODOS los clips de Aragorn (correr, espada, arco, salto, voltereta, muerte) a la misma altura de caderas
          // que usa la animación de correr, para que al cambiar de clip nunca suba, baje ni se hunda en el eje Y.
          const clipPrimario = datos.clipCorrer || clips[0];
          hipsRef = obtenerRefCaderas(clipPrimario, hipsRest);
          const restY = hipsRest ? hipsRest.y : 0;
          const norm = (c, modo = "fijo") => (c ? adaptarClipACaderas(c, hipsRef, restY, modo) : null);
          const crearAccion = (c, unaVez = false) => {
            if (!c) return null;
            const a = mixer.clipAction(c);
            if (unaVez) {
              a.setLoop(THREE.LoopOnce, 1);
              a.clampWhenFinished = true;
            }
            return a;
          };
          // Prepara y calienta desde el inicio todos los AnimationAction para que cambiar de arma/estado solo haga visible + crossFadeTo
          const actionMap = {
            correr: crearAccion(norm(clipPrimario)),
            espada: crearAccion(norm(datos.clipEspada || clips[0])),
            arco: crearAccion(norm(datos.clipArco || clips[0])),
            arcoIdle: crearAccion(norm(clipsExtraCache.arcoIdle, "fijo")),
            arcoTensar: crearAccion(norm(clipsExtraCache.arcoTensar, "fijo"), true),
            arcoDisparo: crearAccion(norm(clipsExtraCache.arcoDisparo, "fijo"), true),
            salto: crearAccion(norm(clipsExtraCache.salto, "fijo"), true),
            voltereta: crearAccion(norm(clipsExtraCache.voltereta, "fijo"), true),
            morir: crearAccion(norm(clipsExtraCache.morir, "escalaY"), true)
          };
          tieneClip = (k) => Boolean(actionMap[k]);
          for (const k of Object.keys(actionMap)) {
            if (actionMap[k]) clipDuracion[k] = actionMap[k].getClip().duration;
          }
          for (const k of ["espada", "arco", "arcoIdle", "arcoTensar", "arcoDisparo", "salto", "voltereta", "morir", "correr"]) {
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
          // Enemigos, Bosses y Compañeros .fbx: mainAction (ataque/idle) + runAction retargeteada (Fase 6) con fadeIn/fadeOut suave
          const mainClip = clips[0];
          hipsRef = obtenerRefCaderas(mainClip, hipsRest);
          mainClipDuration = mainClip ? (mainClip.duration || 0.9) : 0.9;
          mainAction = mixer.clipAction(mainClip);
          mainAction.play();
          mixer.update(0.001 + Math.random() * 0.65);

          let runAction = null;
          let locoEstado = "action";
          let accionActiva = mainAction;
          const asegurarRunAction = () => {
            if (runAction) return runAction;
            const baseRun = clipsExtraCache.correr;
            if (!baseRun) return null;
            // retargetearClipMixamo (solo .quaternion) se aplica ÚNICAMENTE al clip correr importado de Aragorn
            const clipRun = retargetearClipMixamo(baseRun, clon);
            runAction = mixer.clipAction(clipRun);
            runAction.setLoop(THREE.LoopRepeat, Infinity);
            return runAction;
          };

          // Fase 7A: transición única con crossFadeTo (0.12-0.18s) sin peleas de peso ni poses congeladas
          const transicionarAccion = (destino, durFade = 0.15, reiniciar = false, vel = 1.0) => {
            if (!destino) return;
            const prev = accionActiva;
            // Apaga cualquier acción residual distinta de prev y destino para evitar conflictos de peso
            if (runAction && runAction !== destino && runAction !== prev) {
              runAction.stop();
              runAction.setEffectiveWeight(0);
            }
            if (mainAction && mainAction !== destino && mainAction !== prev) {
              mainAction.setEffectiveWeight(0);
            }
            destino.enabled = true;
            destino.setEffectiveWeight(1);
            destino.timeScale = vel;
            if (reiniciar) destino.reset();
            destino.play();
            if (prev && prev !== destino) {
              prev.crossFadeTo(destino, durFade, false);
            }
            accionActiva = destino;
            if (destino !== runAction && destino !== mainAction) {
              locoEstado = "external";
            }
          };

          const stopRunAction = (inmediato = false) => {
            if (runAction) {
              if (inmediato) {
                runAction.stop();
                runAction.setEffectiveWeight(0);
              } else {
                runAction.fadeOut(0.14);
              }
            }
            locoEstado = "external";
          };

          const resetLocoEstado = () => {
            locoEstado = "external";
          };

          const setLocomotion = (estado, vel = 1.0) => {
            if (estado === locoEstado) {
              if (estado === "run" && runAction) runAction.timeScale = vel;
              else if (estado === "action") mainAction.timeScale = vel;
              return;
            }
            const rAct = asegurarRunAction();
            if (estado === "run" && rAct) {
              transicionarAccion(rAct, 0.16, true, vel);
              locoEstado = "run";
            } else if (estado === "idle") {
              transicionarAccion(mainAction, 0.16, false, 0);
              locoEstado = "idle";
            } else {
              transicionarAccion(mainAction, 0.13, false, vel);
              locoEstado = "action";
            }
          };

          playClip = (kind, timeScale = 1.0) => {
            if (kind === "run") setLocomotion("run", timeScale);
            else if (kind === "idle") setLocomotion("idle", 0);
            else setLocomotion("action", timeScale);
          };
          animPivot.userData._setLocomotion = setLocomotion;
          animPivot.userData._stopRunAction = stopRunAction;
          animPivot.userData._resetLocoEstado = resetLocoEstado;
          animPivot.userData._transicionarAccion = transicionarAccion;
        }
      }

      const instFinal = {
        root: animPivot,
        ajustePivot,
        clon,
        mixer,
        mainAction,
        mainClipDuration,
        playClip,
        setLocomotion: animPivot.userData._setLocomotion || null,
        stopRunAction: animPivot.userData._stopRunAction || null,
        resetLocoEstado: animPivot.userData._resetLocoEstado || null,
        transicionarAccion: animPivot.userData._transicionarAccion || null,
        tieneClip,
        clipDuracion,
        hipsRest,
        hipsRef,
        footBones,
        footSoleOffset,
        hitAction: null,
        impactoActivo: false,
        clave,
        esArquero,
        armaDerechaObj,
        armaIzquierdaObj
      };
      clavarPiesEnSuelo(instFinal, 0);
      return instFinal;
    }

    export function conectarModeloGLBConRespaldo(clave, slotGroup, fallbackGroup, onApplied = null, extraScale = 1.0, proyectarSombra = false, opciones = null) {
      const entry = { slotGroup, fallbackGroup, onApplied, extraScale, proyectarSombra, opciones };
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
      const inst = crearInstanciaClonadaGLB(clave, entry.extraScale || 1.0, Boolean(entry.proyectarSombra), entry.opciones || null);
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
          for (const k of ["map", "normalMap", "bumpMap", "roughnessMap", "metalnessMap", "aoMap", "lightMap", "alphaMap", "emissiveMap"]) {
            if (m[k] && !m[k].userData?.sharedAsset && typeof m[k].dispose === "function") {
              m[k].dispose();
            }
          }
          if (typeof m.dispose === "function") m.dispose();
        }
      }
    }

    // =========================================================================
    // CARGA BAJO DEMANDA DE DIORAMAS / ENTORNOS VISUALES PESADOS (.GLB)
    // - No se marca como sharedAsset: vaciarGrupoEscenario() / disposeObjeto3D()
    //   libera geometrías, materiales y texturas de GPU al salir del nivel.
    // - Desactiva sombras pesadas y fija matrixAutoUpdate = false para mantener
    //   FPS altos incluso con mallas de +130k triángulos.
    // =========================================================================
    export function cargarDioramaEscenarioGLB(clave) {
      const cfg = AJUSTES_MODELOS[clave];
      if (!cfg || !cfg.ruta) return Promise.resolve(null);

      return new Promise((resolve) => {
        gltfLoader.load(
          cfg.ruta,
          (gltf) => {
            if (!gltf || !gltf.scene) {
              console.warn(`[Diorama] '${clave}' cargado vacío desde ${cfg.ruta}`);
              resolve(null);
              return;
            }
            const modelo = gltf.scene;
            let meshCount = 0;
            let triCount = 0;

            modelo.traverse((nodo) => {
              if (nodo.isMesh) {
                meshCount++;
                if (nodo.geometry) {
                  const idx = nodo.geometry.index;
                  const pos = nodo.geometry.attributes && nodo.geometry.attributes.position;
                  if (idx) triCount += Math.floor(idx.count / 3);
                  else if (pos) triCount += Math.floor(pos.count / 3);
                }
                // Optimización crítica para +130k triángulos: sin sombras pesadas, frustum culling activo
                // y conversión de PBR pesado (MeshStandardMaterial) a MeshLambertMaterial ligero para el fondo
                nodo.castShadow = false;
                nodo.receiveShadow = false;
                nodo.frustumCulled = true;
                if (nodo.material) {
                  const toLiteBackdropMat = (m) => {
                    if (!m) return m;
                    if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
                      const lite = new THREE.MeshLambertMaterial({
                        color: m.color ? m.color.clone() : 0xffffff,
                        map: m.map || null,
                        emissive: m.emissive ? m.emissive.clone() : 0x000000,
                        emissiveIntensity: m.emissiveIntensity ?? 1.0,
                        transparent: Boolean(m.transparent),
                        opacity: m.opacity ?? 1.0,
                        alphaTest: m.alphaTest || 0,
                        side: m.side,
                        fog: true
                      });
                      // Libera mapas PBR costosos que no se usan en el diorama lejano
                      for (const k of ["normalMap", "bumpMap", "roughnessMap", "metalnessMap", "aoMap", "lightMap"]) {
                        if (m[k] && typeof m[k].dispose === "function") m[k].dispose();
                      }
                      m.dispose();
                      return lite;
                    }
                    m.fog = true;
                    return m;
                  };
                  nodo.material = Array.isArray(nodo.material)
                    ? nodo.material.map(toLiteBackdropMat)
                    : toLiteBackdropMat(nodo.material);
                }
              }
            });

            // Auto-centrado en X/Z y base en Y=0 con escala proporcional segura
            modelo.updateMatrixWorld(true);
            const rawBox = new THREE.Box3().setFromObject(modelo);
            const rawSize = new THREE.Vector3();
            const rawCenter = new THREE.Vector3();
            rawBox.getSize(rawSize);
            rawBox.getCenter(rawCenter);

            const maxHoriz = Math.max(rawSize.x, rawSize.z, 0.001);
            const factorBase = cfg.anchoObjetivo ? (cfg.anchoObjetivo / maxHoriz) : 1.0;
            const escalaFinal = factorBase * (cfg.escala ?? 1.0);

            modelo.scale.setScalar(escalaFinal);
            modelo.position.set(
              -rawCenter.x * escalaFinal,
              -rawBox.min.y * escalaFinal,
              -rawCenter.z * escalaFinal
            );

            const root = new THREE.Group();
            root.name = `diorama_${clave}`;
            root.userData.isVisualBackdropOnly = true; // Sin colisión física directa (Paso 1)
            root.add(modelo);

            const pos = cfg.posicion || { x: 0, y: 0, z: 0 };
            const rot = cfg.rotacion || { x: 0, y: 0, z: 0 };
            root.position.set(pos.x || 0, (pos.y || 0) + (cfg.alturaY || 0), pos.z || 0);
            root.rotation.set(
              THREE.MathUtils.degToRad(rot.x || 0),
              THREE.MathUtils.degToRad(rot.y || 0),
              THREE.MathUtils.degToRad(rot.z || 0)
            );

            // Congela matrices estáticas para evitar recalcular jerarquía cada frame
            root.updateMatrixWorld(true);
            root.traverse((n) => {
              n.matrixAutoUpdate = false;
              n.updateMatrix();
            });

            console.info(
              `[Minas Tirith] Diorama '${clave}' listo (${meshCount} mallas, ~${triCount.toLocaleString()} triángulos, escala=${escalaFinal.toFixed(3)})`
            );
            resolve({ root, meshCount, triCount });
          },
          undefined,
          (err) => {
            console.warn(`[Minas Tirith] No se pudo cargar '${cfg.ruta}'. Se mantiene el respaldo geométrico.`, err);
            resolve(null);
          }
        );
      });
    }

    if (contactShadowTex) contactShadowTex.userData = { ...(contactShadowTex.userData || {}), sharedAsset: true };
    if (CONTACT_SHADOW_GEO) CONTACT_SHADOW_GEO.userData = { ...(CONTACT_SHADOW_GEO.userData || {}), sharedAsset: true };
    marcarActivoCompartido(contactShadowMat);
   
