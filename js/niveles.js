import * as THREE from "three";
import { CONFIG, NIVELES, LEVELS, SHOP_COMPANIONS } from "./datos.js";
import {
  modelosGLBCache, gestionarModelosBajoDemandaNivel,
  cargarAragornUnicoFBX, asegurarModeloPersonajeCargado,
  addContactShadow, disposeObjeto3D,
  asegurarPropsCargados, clonarProp3D
} from "./modelosLoader.js";
import { createCompanion3D, createEnemy3D } from "./modelosProcedurales.js";
import {
  state, aragorn, arrows, enemyArrows, allyProjectiles,
  bossHazards, bossShockwaves, particles, effects,
  getCurrentLevel, getCurrentRoom, showBanner, resolveObstacles
} from "./estado.js";
import {
  to3DX, to3DZ, to2DX, to2DY, WATER_Y, getTerrainHeight3D, getTerrainHeight2D,
  stage, renderer, scene, camera, camState, grupoEscenario, entityGroup, fxGroup, aragornMesh
} from "./escena.js";
import {
  limpiarEntidadesYEfectosConDispose, createPickup3D,
  acquireParticleMesh, releaseParticleMesh, acquireRippleMesh, releaseRippleMesh,
  acquireProjectileMesh, releaseProjectileMesh, acquireArrow3DMesh, releaseArrow3DMesh,
  acquireShockwaveEntry, releaseShockwaveEntry, acquireBossAoEEntry, releaseBossAoEEntry
} from "./pools.js";
import { cargarBioma, buildRoom3D, actualizarVisualPuertaSala3 } from "./biomas.js";
import {
  aplicarMaterialesPBRAlEscenario, aplicarAtmosferaEpicaNivel,
  crearLlamaYChispas3D, limpiarFuegosActivos,
  crearRocaPBR, crearFranjaCaminoGravilla
} from "./render3d.js";
import { obtenerAlturaSuelo } from "./colisiones.js";

    // =========================================================================
    // FASE 8A · SUPERFICIES CAMINABLES DE MINAS TIRITH (giros en L y desniveles reales)
    // =========================================================================
    function construirSuperficiesMoria() {
      return [
        // Zona 3 (Sala de los Pilares): estrado elevado central (y = 1.6) + rampa Sur (wz 25 -> 19) + galería descendente (wz 2 -> -24)
        { type: "ramp",     minX: -3.5, maxX: 3.5, minZ: 19.0, maxZ: 25.0, yStart: 1.6, yEnd: 0.25, axis: "z" },
        { type: "platform", minX: -6.0, maxX: 6.0, minZ: 7.0,  maxZ: 19.0, y: 1.6 },
        { type: "ramp",     minX: -4.0, maxX: 4.0, minZ: -24.0, maxZ: 7.0, yStart: 0.65, yEnd: 1.6, axis: "z" }
      ];
    }

    function construirSuperficiesIsengard() {
      return [
        // Zona 3 (Foso de Guerra): terraza elevada Oeste para arqueros Uruk-hai (y = 2.2) + rampa Sur (wz 27 -> 20)
        { type: "ramp",     minX: -19.2, maxX: -13.2, minZ: 20.0, maxZ: 27.0, yStart: 2.2, yEnd: 0.3, axis: "z" },
        { type: "platform", minX: -21.0, maxX: -11.4, minZ: 6.0,  maxZ: 20.0, y: 2.2 }
      ];
    }

    function construirSuperficiesMinasTirith() {
      return [
        // Zona 1 (Puerta Baja): terraza lateral elevada Oeste (y = 2.4) + escalera lateral (wz 61.5 -> 54.0)
        { type: "platform", minX: -22.5, maxX: -11.5, minZ: 40.0, maxZ: 54.0, y: 2.4 },
        { type: "ramp",     minX: -20.0, maxX: -14.0, minZ: 54.0, maxZ: 61.5, yStart: 2.4, yEnd: 0.0, axis: "z" },
        // Zona 3 (Gran Escalinata en L): Tramo 1 (-Z, 0 -> 2.2) + Rellano (y = 2.2) + Giro 90° +X (2.2 -> 4.5)
        { type: "ramp",     minX: -7.0,  maxX: 7.0,   minZ: 10.0, maxZ: 24.0, yStart: 2.2, yEnd: 0.0, axis: "z" },
        { type: "platform", minX: -10.5, maxX: 9.5,   minZ: -6.0, maxZ: 10.0, y: 2.2 },
        { type: "ramp",     minX: 9.5,   maxX: 23.5,  minZ: -5.0, maxZ: 7.0,  yStart: 2.2, yEnd: 4.5, axis: "x" },
        // Zona 4 (Galería de los Reyes, y = 4.5) + rampa/descansillo del atajo conectando con la hoguera de Zona 3
        { type: "platform", minX: 23.5,  maxX: 36.5,  minZ: -26.5, maxZ: 9.0, y: 4.5 },
        { type: "ramp",     minX: 12.5,  maxX: 19.5,  minZ: -16.0, maxZ: -5.0, yStart: 4.5, yEnd: 2.55, axis: "z" },
        { type: "platform", minX: 12.5,  maxX: 24.0,  minZ: -24.0, maxZ: -16.0, y: 4.5 },
        // Zona 5 (Plaza del Árbol Blanco, y = 4.5): combate contra El Rey Brujo de Angmar
        { type: "platform", minX: -12.0, maxX: 38.0,  minZ: -68.0, maxZ: -26.0, y: 4.5 }
      ];
    }

    function construirSuperficiesHelm() {
      return [
        // Zona 3 (Adarve del Muro): rampa Sur + torreón/adarve Oeste (y = 2.4) + pasarela central (y = 1.6) + rampa Este
        { type: "ramp",     minX: -19.5, maxX: -13.0, minZ: 20.0, maxZ: 27.5, yStart: 2.4, yEnd: 0.25, axis: "z" },
        { type: "platform", minX: -21.5, maxX: -11.0, minZ: 4.0,  maxZ: 20.0, y: 2.4 },
        { type: "platform", minX: -11.0, maxX: 6.0,   minZ: 8.0,  maxZ: 17.0, y: 1.6 },
        { type: "ramp",     minX: 6.0,   maxX: 12.5,  minZ: 9.0,  maxZ: 16.0, yStart: 1.6, yEnd: 0.25, axis: "x" }
      ];
    }

    function construirSuperficiesMordor() {
      return [
        // Zona 3 (Puente sobre la Lava): rampa Sur (0.25 -> 1.9) + puente central de obsidiana (y = 1.9)
        { type: "ramp",     minX: -4.5, maxX: 4.5, minZ: 20.0, maxZ: 27.0, yStart: 1.9, yEnd: 0.25, axis: "z" },
        { type: "platform", minX: -7.5, maxX: 7.5, minZ: 6.0,  maxZ: 20.0, y: 1.9 },
        // Zona 4 (Corredor de Barad-dûr): pasadizo ascendente hacia el umbral volcánico (1.9 -> 3.1 -> bajada suave a Arena)
        { type: "ramp",     minX: -4.2, maxX: 4.2, minZ: -16.0, maxZ: 6.0,  yStart: 3.1, yEnd: 1.9, axis: "z" },
        { type: "ramp",     minX: -4.2, maxX: 4.2, minZ: -25.0, maxZ: -16.0, yStart: 0.4, yEnd: 3.1, axis: "z" }
      ];
    }

    // =========================================================================
    // FASE 3 · DECORACIÓN MODULAR 3D POR NIVEL (PROPS FBX + LLAMAS REALES + COLISIONES SIMPLES)
    // =========================================================================
    function decorarNivelConProps3D(room, levelData, tokenCarga) {
      const bioma = levelData.bioma || "moria";
      const esMinas = bioma === "minas_tirith";
        const propsRequeridos = esMinas
        ? ["Arch", "Arch_bars", "Column", "Column2", "Wall_Modular", "Decorative_Wall", "Torch", "Woodfire",
           "Banner", "Banner_wall", "Statue_Horse", "Pedestal", "Sword_WallMount",
           "Barrel", "Crate", "Chest", "Fence_Straight_Modular", "Spikes", "Skull"]
        : ["Arch_bars", "Column", "Wall_Modular", "Torch", "Woodfire", "Barrel", "Crate", "Chest", "Fence_Straight_Modular", "Spikes", "Skull"];

      asegurarPropsCargados(propsRequeridos).then(() => {
        if (tokenCarga !== state.tokenCargaNivel) return;
        const propGroup = new THREE.Group();
        propGroup.name = "PropsModulares3D";

        const getPropY = (wx, wz) => obtenerAlturaSuelo(wx, wz, 6.0, room);

        const addArchPillarColliders = (wx, wz, rotY = 0, escala = 1.0) => {
          if (!room || !room.biomeColliders) return;
          const wy = getPropY(wx, wz);
          const halfSpan = 3.25 * escala; // Deja libre el vano central (~4.4m) y bloquea ambos pilares laterales
          const pRadX = 1.05 * escala;
          const pRadZ = 1.15 * escala;
          const cosR = Math.cos(rotY), sinR = Math.sin(rotY);
          for (const side of [-1, 1]) {
            const px = wx + side * halfSpan * cosR;
            const pz = wz - side * halfSpan * sinR;
            const x1 = to2DX(px - pRadX), x2 = to2DX(px + pRadX);
            const y1 = to2DY(pz - pRadZ), y2 = to2DY(pz + pRadZ);
            room.biomeColliders.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, h3D: 7.5 * escala, baseY: wy - 0.5 });
          }
        };

        const put = (nombre, wx, wz, rotY = 0, escala = 1.0, { yOff = 0, colRad = 0, colH = 3.5 } = {}) => {
          const wy = getPropY(wx, wz) + yOff;
          const m = clonarProp3D(nombre, { x: wx, y: wy, z: wz, rotY, escala });
          if (m) propGroup.add(m);
          if (nombre === "Arch" || nombre === "Arch_bars") {
            addArchPillarColliders(wx, wz, rotY, escala);
          } else if (colRad > 0 && room && room.biomeColliders) {
            const x1 = to2DX(wx - colRad), x2 = to2DX(wx + colRad);
            const y1 = to2DY(wz - colRad), y2 = to2DY(wz + colRad);
            room.biomeColliders.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, h3D: colH, baseY: wy });
          }
          return m;
        };

        // Hoguera real en el punto de Gracia inicial + Hoguera/Checkpoint intermedio a mitad del nivel
        put("Woodfire", 0, 58.5, 0, 1.05);
        crearLlamaYChispas3D(propGroup, 0, getPropY(0, 58.5) + 0.25, 58.5, 1.05);

        if (room && room.midGracePos) {
          const mgx = to3DX(room.midGracePos.x), mgz = to3DZ(room.midGracePos.y);
          const mgy = getPropY(mgx, mgz);
          put("Woodfire", mgx, mgz, 0.3, 1.12);
          crearLlamaYChispas3D(propGroup, mgx, mgy + 0.26, mgz, 1.12);
          const cpRing = new THREE.Mesh(
            new THREE.RingGeometry(1.15, 1.55, 28),
            new THREE.MeshBasicMaterial({ color: 0xffe07d, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
          );
          cpRing.rotation.x = -Math.PI / 2;
          cpRing.position.set(mgx, mgy + 0.06, mgz);
          cpRing.renderOrder = 3;
          propGroup.add(cpRing);
          room.midGraceRingMesh = cpRing;
        }

        // Antorchas reales con llamas/chispas flanqueando las entradas de Sala 2 y Puerta de Niebla
        const torchPairs = esMinas
          ? [[-5.8, 35.0], [5.8, 35.0], [25.0, -23.0], [35.0, -23.0]]
          : [[-5.8, 35.0], [5.8, 35.0], [-5.4, -22.8], [5.4, -22.8]];
        for (const [tx, tz] of torchPairs) {
          put("Torch", tx, tz, 0, 1.0);
          crearLlamaYChispas3D(propGroup, tx, getPropY(tx, tz) + 1.85, tz, 0.72);
        }

        // Fase 7B: sustituye la rejilla primitiva de la barrera Sala 1 -> Sala 2 por Arch_bars medieval con brillo rojizo sutil en barrotes
        if (state.roomGate1Mesh) {
          const archBars = clonarProp3D("Arch_bars", { x: 0, y: 0, z: 0, rotY: 0, escala: 1.24 });
          if (archBars) {
            archBars.traverse((n) => {
              if (!n.isMesh || !n.material) return;
              const tintBar = (m) => {
                if (!m || !m.emissive) return m;
                const c = m.clone();
                c.userData = {};
                c.emissive.setHex(0x6b1410);
                c.emissiveIntensity = 0.55;
                return c;
              };
              n.material = Array.isArray(n.material) ? n.material.map(tintBar) : tintBar(n.material);
            });
            for (const ch of state.roomGate1Mesh.children) {
              if (ch.name === "PortcullisFallback") ch.visible = false;
            }
            state.roomGate1Mesh.add(archBars);
          }
          addArchPillarColliders(0, 32.0, 0, 1.24);
        } else {
          put("Arch_bars", 0, 32.0, 0, 1.15);
        }
        // Sustituye también la rejilla primitiva de la puerta del Jefe por Arch_bars cuando está sellada (niebla translúcida al abrir)
        if (state.roomFogGateMesh && state.roomFogGateMesh.userData && state.roomFogGateMesh.userData.portcullis) {
          const bossArchBars = clonarProp3D("Arch_bars", { x: 0, y: 0, z: 0, rotY: 0, escala: 1.18 });
          if (bossArchBars) {
            const pRef = state.roomFogGateMesh.userData.portcullis;
            for (const ch of pRef.children) ch.visible = false;
            pRef.add(bossArchBars);
          }
        }
        // Asegura colisión física sólida cubriendo todo el vano de la reja Sala 1 -> Sala 2 mientras haya enemigos vivos
        if (room && !room.room1Cleared && room.biomeColliders) {
          const yaExiste = room.biomeColliders.some((c) => c && c.isRoom1Barrier);
          if (!yaExiste) {
            const x1 = to2DX(-6.0), x2 = to2DX(6.0);
            const y1 = to2DY(30.8), y2 = to2DY(33.2);
            room.biomeColliders.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, h3D: 16, baseY: -2.0, isRoom1Barrier: true });
          } else {
            for (const c of room.biomeColliders) {
              if (c && c.isRoom1Barrier) {
                const x1 = to2DX(-6.0), x2 = to2DX(6.0);
                const y1 = to2DY(30.8), y2 = to2DY(33.2);
                c.x = x1; c.y = y1; c.w = x2 - x1; c.h = y2 - y1; c.h3D = 16;
              }
            }
          }
        }

        if (esMinas) {
          // --- NIVEL 3 (MINAS TIRITH · FASE 13): GIROS EN L, DESNIVELES REALES Y ACCESO LIMPIO A PLAZA SUPERIOR ---
          // Arcos monumentales en Zona 1 (calzada baja) y Zona 4 (sin pilares redundantes sobre la Puerta de Niebla)
          put("Arch", 0, 52.5, 0, 1.25);
          put("Arch", 30.0, -13.0, 0, 1.20);

          // Estatuas ecuestres de Gondor sobre pedestales nobles (Puerta Baja y Plaza Superior del Árbol Blanco)
          for (const [sx, sz, ry] of [[-10.5, 60.5, 0.35], [10.5, 60.5, -0.35], [4.0, -32.0, 0.4], [22.0, -32.0, -0.4]]) {
            put("Pedestal", sx, sz, ry, 1.15, { colRad: 1.35, colH: 5.5 });
            put("Statue_Horse", sx, sz, ry, 0.85, { yOff: 1.55 });
          }

          // Columnas clásicas en Puerta Baja, Rellano Central (y=2.2) y Plaza Superior (y=4.5)
          for (const [cx, cz, tipo] of [
            [-9.5, 48.0, "Column"], [9.5, 48.0, "Column"],
            [-8.5, 8.2, "Column2"], [8.0, 8.2, "Column2"],
            [25.2, -3.5, "Column"], [35.0, -3.5, "Column"],
            [2.0, -40.0, "Column2"], [24.0, -40.0, "Column2"],
            [2.0, -54.0, "Column2"], [24.0, -54.0, "Column2"]
          ]) {
            put(tipo, cx, cz, 0, 1.1, { colRad: 0.95, colH: 5.8 });
          }

          // Estandartes de Gondor en Puerta Baja y flanqueando el Árbol Blanco
          for (const [bx, bz, ry] of [[-6.4, 54.0, 0.15], [6.4, 54.0, -0.15], [7.0, -61.5, 0.2], [19.0, -61.5, -0.2]]) {
            put("Banner", bx, bz, ry, 1.15);
          }

          // Focos de fuego con Woodfire + llamas/chispas en Terraza Lateral, Rellano, Pasarela y Plaza Superior
          for (const [fx, fz, sc] of [[-14.5, 44.0, 0.9], [5.5, -2.5, 0.95], [30.0, -5.0, 0.95], [3.5, -47.0, 1.0], [22.5, -47.0, 1.0]]) {
            put("Woodfire", fx, fz, 0, sc);
            crearLlamaYChispas3D(propGroup, fx, getPropY(fx, fz) + 0.25, fz, sc);
          }

          // Barricadas en Puerta Baja (y=0) y coberturas en el Rellano Central (y=2.2)
          for (const [bx, bz] of [[-5.5, 51.5], [6.5, 45.5], [12.5, 49.0], [1.5, 5.5], [27.5, -18.0]]) {
            put("Barrel", bx, bz, 0.4, 1.05, { colRad: 0.7, colH: 1.5 });
            put("Crate", bx + 1.25, bz - 0.5, 0.2, 1.05, { colRad: 0.75, colH: 1.5 });
          }

          // Cofre opcional en la Terraza Lateral Elevada (y = 2.4) de Zona 1 + Puesto de guardia Oeste de Sala 2 (estandartes, barriles y cofre)
          put("Chest", -18.5, 44.5, Math.PI / 2, 1.2, { colRad: 0.75, colH: 1.2 });
          put("Pedestal", -20.2, 44.5, Math.PI / 2, 0.85);
          put("Banner", -17.5, 18.0, 0.25, 1.18);
          put("Banner", -17.5, 10.0, -0.25, 1.18);
          put("Chest", -21.5, 14.0, Math.PI / 2, 1.18, { colRad: 0.75, colH: 1.2 });
          put("Barrel", -18.2, 16.5, 0.4, 1.05, { colRad: 0.65, colH: 1.4 });
          put("Crate", -18.2, 11.5, 0.2, 1.05, { colRad: 0.7, colH: 1.4 });
          for (const [fx, fz, ry] of [[15.5, 44.5, -0.25], [-8.5, 56.0, 0.2], [10.5, 56.0, -0.2]]) {
            put("Fence_Straight_Modular", fx, fz, ry, 1.05, { colRad: 1.1, colH: 1.9 });
            put("Spikes", fx + (fx > 0 ? -1.4 : 1.4), fz + 1.1, ry, 0.95);
          }
          for (const [kx, kz, ry] of [[3.5, 46.0, 0.5], [-4.0, 5.0, -0.7], [28.0, -9.0, 1.2], [8.5, -45.0, 0.8], [17.5, -55.0, -1.1]]) {
            put("Skull", kx, kz, ry, 1.1);
          }
        } else {
          // Expansión táctica progresiva para Moria, Isengard, Helm y Mordor (evitando bloques sueltos en Cavernas de Helm y props sobre la lava de Mordor)
          const esMordorP = bioma === "mordor";
          const esHelmP = bioma === "helm";
          for (const side of [-1, 1]) {
            if (!esHelmP && !esMordorP) {
              put("Wall_Modular", side * 8.6, -13.5, Math.PI / 2, 1.05, { colRad: 1.3, colH: 4.2 });
            }
            if (!esMordorP) {
              put("Column", side * 11.0, 12.0, 0, 1.05, { colRad: 0.9, colH: 5.2 });
              put("Fence_Straight_Modular", side * 14.5, 4.5, side * 0.25, 1.0, { colRad: 1.0, colH: 1.8 });
            }
          }
          if (room && room.optionalChestPos) {
            put("Chest", to3DX(room.optionalChestPos.x), to3DZ(room.optionalChestPos.y), Math.PI / 2, 1.18, { colRad: 0.75, colH: 1.2 });
          }
          const propSpots = esMordorP
            ? [[-14.0, 53.0], [14.0, 53.0], [-4.5, 16.5], [4.5, 10.5]]
            : [[-18.0, 48.0], [18.0, 48.0], [-15.5, 9.0], [15.5, -7.5]];
          for (const [bx, bz] of propSpots) {
            if (esMordorP && getTerrainHeight3D(bx, bz) < WATER_Y + 0.15 && Math.abs(bx) > 6.5) continue;
            put("Barrel", bx, bz, 0.3, 1.0, { colRad: 0.65, colH: 1.4 });
            put("Crate", bx + 1.2, bz + 0.4, 0.5, 1.0, { colRad: 0.7, colH: 1.4 });
            if (!esMordorP) put("Spikes", bx - 1.3, bz - 0.8, 0.2, 0.9);
            put("Skull", bx + 0.5, bz - 1.2, 0.8, 1.0);
          }
        }

        // Fase 6: rompe las líneas rectas y esquinas cuadradas en todos los niveles con peñascos PBR, escombros y caminos de gravilla
        const esquinasRocosas = [
          // Esquinas y bordes irregulares de Sala 1
          [-22.5, 69.5, 2.4, 1.4, 1.3, 1.2, true], [22.5, 69.5, 2.5, 1.3, 1.4, 1.1, true],
          [-22.8, 35.5, 2.2, 1.2, 1.2, 1.3, true], [22.8, 35.5, 2.3, 1.3, 1.1, 1.2, true],
          // Bordes rocosos laterales y esquinas de Sala 2
          [-25.4, 27.5, 2.6, 1.3, 1.5, 1.2, true], [25.4, 27.5, 2.5, 1.4, 1.3, 1.2, true],
          [-25.8, -22.5, 2.5, 1.3, 1.4, 1.3, true], [25.8, -22.5, 2.6, 1.4, 1.5, 1.2, true],
          [25.2, 10.0, 2.0, 1.2, 1.0, 1.4, false], [25.0, -7.5, 2.1, 1.1, 1.1, 1.3, false],
          // Afloramientos en bordes de Sala 3 (Arena del Jefe) sin invadir la zona de combate
          [-19.5, -34.5, 2.1, 1.2, 1.1, 1.2, false], [19.5, -34.5, 2.1, 1.2, 1.2, 1.1, false],
          [-19.0, -67.5, 2.3, 1.3, 1.2, 1.2, false], [19.0, -67.5, 2.3, 1.2, 1.3, 1.2, false]
        ];
        const addRockCollider = (rx, rz, rad, sx, sy, sz, ry) => {
          if (!room || !room.biomeColliders) return;
          const cRadX = rad * sx * 0.78;
          const cRadZ = rad * sz * 0.78;
          const x1 = to2DX(rx - cRadX), x2 = to2DX(rx + cRadX);
          const y1 = to2DY(rz - cRadZ), y2 = to2DY(rz + cRadZ);
          room.biomeColliders.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, h3D: rad * sy + 1.4, baseY: ry });
        };

        for (let i = 0; i < esquinasRocosas.length; i++) {
          const [rx, rz, rad, sx, sy, sz] = esquinasRocosas[i];
          const ry = getTerrainHeight3D(rx, rz);
          propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * sy * 0.32, z: rz, radio: rad, sx, sy, sz, rotY: i * 0.95, semilla: i * 13 + 5 }));
          // Montoncito de escombros menores junto a la base de cada afloramiento
          propGroup.add(crearRocaPBR(bioma, { x: rx + (rx > 0 ? -1.8 : 1.8), y: ry + 0.35, z: rz + (i % 2 === 0 ? 1.4 : -1.4), radio: 0.72, sx: 1.3, sy: 0.55, sz: 1.1, rotY: i * 1.4, semilla: i * 7 + 3 }));
          addRockCollider(rx, rz, rad, sx, sy, sz, ry);
        }

        // Hileras densas de peñascos/rocas PBR pegadas a la base de TODOS los muros largos y bordes de arena (con colisión sólida)
        let rockSeed = 101;
        const pasoSala1 = esMinas ? 5.4 : 3.6;
        const pasoSala2 = esMinas ? 5.8 : 3.8;
        for (const side of [-1, 1]) {
          // Base de muros laterales de Sala 1 (wz = 36..69)
          for (let rz = 36.5; rz <= 68.5; rz += pasoSala1) {
            const rx = side * (esMinas ? 23.3 : 22.8);
            const ry = getTerrainHeight3D(rx, rz);
            const rad = (esMinas ? 0.85 : 1.35) + ((rockSeed * 17) % 10) * 0.08;
            const syR = esMinas ? 0.72 : 1.15;
            propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * 0.42, z: rz, radio: rad, sx: 1.35, sy: syR, sz: 1.55, rotY: rockSeed * 0.7, semilla: rockSeed++ }));
            if (rad >= 0.95) addRockCollider(rx, rz, rad, 1.35, syR, 1.55, ry);
          }
          // Base de muros laterales de Sala 2 (wz = -21..26)
          for (let rz = -21.0; rz <= 26.0; rz += pasoSala2) {
            const rx = side * (esMinas ? 26.1 : 25.5);
            const ry = getTerrainHeight3D(rx, rz);
            const rad = (esMinas ? 0.92 : 1.48) + ((rockSeed * 13) % 10) * 0.09;
            const syR = esMinas ? 0.78 : 1.25;
            propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * 0.44, z: rz, radio: rad, sx: 1.32, sy: syR, sz: 1.6, rotY: rockSeed * 0.9, semilla: rockSeed++ }));
            if (rad >= 0.95) addRockCollider(rx, rz, rad, 1.32, syR, 1.6, ry);
          }
          // Peñascos rocosos flanqueando el perímetro de Sala 3 (Arena del Jefe) en niveles 1, 2, 4 y 5
          if (!esMinas) {
            for (let rz = -72.0; rz <= -32.0; rz += 6.2) {
              const rx = side * 22.4;
              const ry = getTerrainHeight3D(rx, rz);
              const rad = 1.4 + ((rockSeed * 19) % 10) * 0.08;
              propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * 0.45, z: rz, radio: rad, sx: 1.35, sy: 1.2, sz: 1.5, rotY: rockSeed * 0.8, semilla: rockSeed++ }));
              addRockCollider(rx, rz, rad, 1.35, 1.2, 1.5, ry);
            }
          }
        }
        // Base del muro Sur de Sala 1 (wx = -20..20) y muro Norte de Arena en niveles 1, 2, 4 y 5
        for (let rx = -20.0; rx <= 20.0; rx += (esMinas ? 5.4 : 3.8)) {
          const ry = getTerrainHeight3D(rx, 71.5);
          const rad = (esMinas ? 0.88 : 1.32) + ((rockSeed * 11) % 10) * 0.07;
          const syR = esMinas ? 0.7 : 1.1;
          propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * 0.40, z: 71.5, radio: rad, sx: 1.5, sy: syR, sz: 1.2, rotY: rockSeed * 0.6, semilla: rockSeed++ }));
          if (rad >= 0.95) addRockCollider(rx, 71.5, rad, 1.5, syR, 1.2, ry);
          if (!esMinas) {
            const ryN = getTerrainHeight3D(rx, -74.5);
            propGroup.add(crearRocaPBR(bioma, { x: rx, y: ryN + rad * 0.45, z: -74.5, radio: rad * 1.1, sx: 1.55, sy: 1.2, sz: 1.25, rotY: rockSeed * 1.1, semilla: rockSeed++ }));
            addRockCollider(rx, -74.5, rad * 1.1, 1.55, 1.2, 1.25, ryN);
          }
        }

        // Franjas diferenciadas de camino/gravilla guiando por el eje central y la ruta lateral
        propGroup.add(crearFranjaCaminoGravilla(bioma, 0.0, 5.8, -24.0, 29.5, 16));
        if (esMinas) {
          propGroup.add(crearFranjaCaminoGravilla(bioma, 11.5, 5.0, -18.0, 24.0, 14));
        }

        grupoEscenario.add(propGroup);
      });
    }

    export function createOpenWorldStructures() {
      // Coberturas tácticas, terrazas, rocas y plataformas escalables dentro de la Zona 2 (Camino / Emboscada: wx ∈ [-24, 24], wz ∈ [-22, 26])
      const mkPlat = (wx, wz, w, h, h3D, style) => {
        const x = Math.round(to2DX(wx) - w / 2);
        const y = Math.round(to2DY(wz) - h / 2);
        return { x, y, w, h, h3D, style, baseY: getTerrainHeight3D(wx, wz) };
      };
      const platforms = [
        // Vanguardia sur junto al vado / entrada de Zona 2
        mkPlat(11.0, 17.5, 124, 86, 1.35, "terrace"),
        mkPlat(11.0, 21.0, 66, 58, 0.68, "step"),
        mkPlat(-8.5, 16.0, 88, 70, 0.88, "rock"),

        // Flanco oeste de emboscada (-16, 2)
        mkPlat(-14.5, 5.5, 68, 62, 0.74, "step"),
        mkPlat(-17.5, 1.5, 132, 92, 1.45, "terrace"),

        // Flanco este de emboscada (16, -7)
        mkPlat(14.0, -3.5, 68, 62, 0.75, "step"),
        mkPlat(17.5, -7.5, 132, 96, 1.48, "wood"),

        // Baluartes previos a la Puerta de Niebla (wz ~ -16)
        mkPlat(-9.5, -15.5, 110, 78, 1.25, "terrace"),
        mkPlat(-9.5, -12.0, 62, 56, 0.65, "step"),
        mkPlat(9.5, -15.5, 110, 78, 1.25, "terrace"),
        mkPlat(9.5, -12.0, 62, 56, 0.65, "step")
      ];

      const mkObs = (wx, wz, w, h, h3D = 1.7) => ({
        x: Math.round(to2DX(wx) - w / 2),
        y: Math.round(to2DY(wz) - h / 2),
        w, h, h3D, baseY: getTerrainHeight3D(wx, wz)
      });
      // Muretes / bloques de piedra en Zona 2 para cubrirse de las flechas orcas
      const obstacles = [
        mkObs(-5.5, 22.5, 58, 46, 1.60),
        mkObs(5.8, 8.5, 60, 48, 1.65),
        mkObs(-6.2, -3.5, 60, 48, 1.70),
        mkObs(0.0, -11.0, 64, 44, 1.55)
      ];

      const mkCrate = (wx, wz) => ({
        x: Math.round(to2DX(wx) - 18),
        y: Math.round(to2DY(wz) - 18),
        w: 36, h: 36, h3D: 1.25, hp: 1, mesh: null,
        baseY: getTerrainHeight3D(wx, wz)
      });
      const crates = [
        mkCrate(7.5, 15.5), mkCrate(-11.5, 18.5),
        mkCrate(-19.5, -2.0), mkCrate(-14.0, -2.5),
        mkCrate(19.5, -11.0), mkCrate(13.5, -11.5),
        mkCrate(-12.5, -18.5)
      ];

      return { platforms, obstacles, crates };
    }

    export function createOrcEntity(x, y, levelData, role = "warrior", customHp = null, customName = null, campId = 0, glbKey = null) {
      const isBoss = ["balrog", "cave_troll", "lurtz", "orthanc_specter", "witch_king", "sauron"].includes(role);
      const isWarg = role === "warg";
      const isMumakil = role === "mumakil";
      const isWraithEnemy = role === "wraith";
      const isTroll = role === "troll" || role === "brute" || role === "cave_troll";
      const isBerserker = role === "berserker";
      const isBlackGuard = role === "black_guard";
      const isArcher = role === "archer";

      let hp = levelData.orcHp;
      if (isBoss) hp = customHp || levelData.bossHp;
      else if (isMumakil) hp = Math.round(levelData.orcHp * 1.45);
      else if (isTroll) hp = Math.round(levelData.orcHp * 1.36);
      else if (isBlackGuard) hp = Math.round(levelData.orcHp * 1.38);
      else if (isWraithEnemy) hp = Math.round(levelData.orcHp * 1.35);
      else if (isBerserker) hp = Math.round(levelData.orcHp * 1.22);
      else if (isWarg) hp = Math.round(levelData.orcHp * 1.15);
      else if (isArcher) hp = Math.round(levelData.orcHp * 0.86);

      let speed = levelData.orcSpeed * (0.96 + Math.random() * 0.20);
      if (isWarg) speed = levelData.orcSpeed * 3.96;
      else if (isMumakil) speed = levelData.orcSpeed * 0.94;
      else if (isBerserker) speed = levelData.orcSpeed * 1.38;
      else if (isBlackGuard) speed = levelData.orcSpeed * 1.08;
      else if (role === "balrog") speed = levelData.orcSpeed * 1.04;
      else if (role === "lurtz") speed = levelData.orcSpeed * 1.18;
      else if (role === "orthanc_specter") speed = levelData.orcSpeed * 1.20;
      else if (role === "witch_king") speed = levelData.orcSpeed * 1.15;
      else if (role === "sauron") speed = levelData.orcSpeed * 1.06;
      else if (role === "cave_troll") speed = levelData.orcSpeed * 0.98;
      else if (isWraithEnemy) speed = levelData.orcSpeed * 1.16;
      else if (isTroll) speed = levelData.orcSpeed * 0.88;

      const radius = role === "balrog" ? 32 : isMumakil ? 40 : role === "sauron" ? 31 : role === "cave_troll" ? 30 : isTroll ? 25 : (role === "witch_king" || role === "lurtz" || role === "orthanc_specter") ? 23 : (isWraithEnemy || isWarg) ? 21 : (isBlackGuard || isBerserker) ? 19 : 17;
      const damage = role === "sauron" ? Math.round(levelData.orcDamage * 1.72) : role === "balrog" ? Math.round(levelData.orcDamage * 1.56) : role === "cave_troll" ? Math.round(levelData.orcDamage * 1.52) : (role === "witch_king" || role === "lurtz" || role === "orthanc_specter") ? Math.round(levelData.orcDamage * 1.46) : isMumakil ? Math.round(levelData.orcDamage * 1.35) : isTroll ? Math.round(levelData.orcDamage * 1.32) : isBlackGuard ? Math.round(levelData.orcDamage * 1.34) : isBerserker ? Math.round(levelData.orcDamage * 1.30) : (isWarg || isWraithEnemy) ? Math.round(levelData.orcDamage * 1.24) : levelData.orcDamage;

      const resolvedGlbKey = glbKey || (
        role === "balrog" ? "ballrog"
        : role === "sauron" ? "sauron"
        : role === "witch_king" ? "rey_brujo"
        : (role === "orthanc_specter" || isWraithEnemy) ? "espectro"
        : role === "lurtz" ? "lurtz"
        : isMumakil ? "olifante"
        : isTroll ? "troll"
        : isBlackGuard ? "capitan_orco"
        : "orco"
      );

      const basePoise = role === "sauron" ? 165 : isBoss ? 135 : (isMumakil ? 82 : (isTroll ? 70 : (isBlackGuard ? 58 : 42)));

      return {
        x, y, homeX: x, homeY: y, campId, aggroed: false, roomStage: 1,
        glbKey: resolvedGlbKey,
        animPhase: Math.random() * Math.PI * 2,
        radius, vx: 0, vy: 0, knockbackVx: 0, knockbackVy: 0,
        speed, baseBossSpeed: speed, facing: -1, walkCycle: Math.random() * 6,
        faction: levelData.faction, role, isBoss,
        name: customName || levelData.bossName,
        hp, maxHp: hp, damage,
        poise: basePoise,
        maxPoise: basePoise,
        staggerTimer: 0,
        state: "walk", stateTimer: 0,
        // Máquina de estados estilo Elden Ring para Jefes ("chase", "prepare", "attack", "recover", "phase_transition")
        bossState: "chase",
        bossTimer: 0,
        bossAttackType: "heavy_slash", // "heavy_slash", "jump_shockwave", "rush_charge"
        lastBossAttack: "",
        bossAttackAngle: Math.PI / 2,
        chargeDirX: 0,
        chargeDirY: 1,
        jumpStartX: x,
        jumpStartY: y,
        jumpTargetX: x,
        jumpTargetY: y,
        bossJumpZ: 0,
        bossComboLeft: 0,
        chaseDuration: 0,
        phaseTwoTriggered: false,
        phaseTwoActive: false,
        shootCooldown: 0.8 + Math.random(),
        specialCooldown: 2.0 + Math.random(),
        hasDealtDamage: false, hitFlashTimer: 0,
        lastHitSwingId: -1, chargeHitCooldown: 0,
        mesh: null
      };
    }


    export function instanciarEnemigo3D(orc) {
      orc.mesh = createEnemy3D(orc);
      addContactShadow(
        orc.mesh,
        orc.role === "mumakil" ? 2.2 : (orc.role === "balrog" || orc.role === "sauron") ? 1.65 : (orc.role === "troll" || orc.role === "brute" || orc.role === "cave_troll") ? 1.45 : orc.isBoss ? 1.25 : 0.82
      );
      const oy = orc.z !== undefined ? orc.z : obtenerAlturaSuelo(to3DX(orc.x), to3DZ(orc.y), 6.0);
      orc.mesh.position.set(to3DX(orc.x), oy, to3DZ(orc.y));
      entityGroup.add(orc.mesh);
    }


    export function syncRoomEntities3D() {
      limpiarEntidadesYEfectosConDispose();

      const room = getCurrentRoom();
      for (const orc of room.orcs) {
        instanciarEnemigo3D(orc);
      }
      for (const item of room.pickups) {
        item.mesh = createPickup3D(item);
        const iy = Math.max(WATER_Y, getTerrainHeight2D(item.x, item.y));
        item.mesh.position.set(to3DX(item.x), iy + 0.45, to3DZ(item.y));
        entityGroup.add(item.mesh);
      }
    }


    export function spawnEnemyInRoomStage(room, levelData, stageNum, wx, wz, role, hp = null, name = null, campId = 1, glbKey = null, spawnMeshNow = false) {
      const o = createOrcEntity(to2DX(wx), to2DY(wz), levelData, role, hp, name, campId, glbKey);
      o.roomStage = stageNum;
      o.z = obtenerAlturaSuelo(wx, wz, 6.0, room);
      resolveObstacles(o, room);
      o.z = obtenerAlturaSuelo(to3DX(o.x), to3DZ(o.y), o.z, room);
      room.orcs.push(o);
      if (spawnMeshNow) {
        instanciarEnemigo3D(o);
      }
      return o;
    }

    export function spawnSala1Enemies(room, levelData) {
      // SALA 1 (Vanguardia: wz entre 33 y 72) — Clona los modelos exactos del nivel actual
      const add1 = (wx, wz, role, name = null, glbKey = null) =>
        spawnEnemyInRoomStage(room, levelData, 1, wx, wz, role, null, name, 1, glbKey, false);

      if (levelData.bioma === "moria") {
        // Nivel 1 (Moria · 5 Zonas): Zona 1 Vestíbulo + Zona 2 Pasadizo en L con alcoba lateral de emboscada
        const g1 = add1(-3.2, 48.0, "warrior", "Trasgo de Moria", "orco_moria"); g1.arquetipo = null;
        const g2 = add1(2.8, 39.5, "warrior", "Trasgo de Moria", "orco_moria");  g2.arquetipo = null;
        const g3 = add1(-12.5, 43.0, "warrior", "Emboscador de la Alcoba", "orco_moria"); g3.arquetipo = null;
        const g4 = add1(0.0, 36.2, "archer", "Arquero de Moria", "orco_moria");  g4.arquetipo = "arquero";
      } else if (levelData.bioma === "isengard") {
        // Nivel 2 (Isengard · 5 Zonas): Zona 1 Anillo Exterior + Zona 2 Pasadizo de las Forjas (giro izq.)
        const u1 = add1(-4.2, 52.0, "warrior", "Uruk-hai de Isengard", "uruk_hai"); u1.arquetipo = null;
        const u2 = add1(3.8, 45.0, "warrior", "Uruk de Isengard", "uruk");          u2.arquetipo = null;
        const u3 = add1(-12.5, 42.0, "warrior", "Uruk de la Forja", "uruk_hai");    u3.arquetipo = null;
        const u4 = add1(0.0, 36.5, "archer", "Arquero Uruk-hai", "uruk");           u4.arquetipo = "arquero";
      } else if (levelData.bioma === "minas_tirith") {
        // Nivel 3 (Minas Tirith · 5 Zonas): Zona 1 Puerta Baja + Zona 2 Pasadizo Primera Muralla (alcoba Este despejada) + arquero en terraza y=2.4
        const e1 = add1(-2.4, 51.0, "warrior", "Escudero de Asedio", "orco");    e1.arquetipo = "escudero";
        const e2 = add1(0.0, 40.0, "warrior", "Lancero de la Muralla", "orco");  e2.arquetipo = "lancero";
        const e3 = add1(10.5, 42.0, "warrior", "Emboscador del Pasadizo", "orco"); e3.arquetipo = "escudero";
        const e4 = add1(-16.0, 47.0, "archer", "Arquero de la Terraza", "orco"); e4.arquetipo = "arquero";
      } else if (levelData.bioma === "helm") {
        // Nivel 4 (Abismo de Helm · 5 Zonas): Zona 1 Calzada + Zona 2 Túnel de la Poterna (desvío Oeste)
        const h1 = add1(-3.2, 52.0, "warrior", "Uruk-hai de Asalto", "uruk_hai"); h1.arquetipo = null;
        const h2 = add1(2.8, 41.0, "warrior", "Uruk de la Poterna", "uruk");      h2.arquetipo = null;
        const h3 = add1(-12.5, 42.0, "warrior", "Emboscador Uruk-hai", "uruk_hai"); h3.arquetipo = null;
        const h4 = add1(0.0, 36.2, "archer", "Ballestero Uruk-hai", "uruk");      h4.arquetipo = "arquero";
      } else {
        // Nivel 5 (Mordor · 5 Zonas): Zona 1 Puerta Negra + Zona 2 Desfiladero de Ceniza (alcoba Este)
        const d1 = add1(-3.2, 51.5, "warrior", "Escudero de Morannon", "orco");    d1.arquetipo = "escudero";
        const d2 = add1(2.8, 39.5, "warrior", "Lancero del Desfiladero", "orco");  d2.arquetipo = "lancero";
        const d3 = add1(12.0, 42.0, "archer", "Arquero de Barad-dûr", "orco");     d3.arquetipo = "arquero";
        add1(0.0, 36.8, "black_guard", "Capitán de la Puerta Negra", "capitan_orco");
      }
    }

    export function spawnSala2Enemies(room, levelData) {
      // SALA 2 (Emboscada: wz entre -25 y +31) — Se genera SOLO al abrirse la barrera de la Sala 1
      if (room.room2Spawned) return;
      room.room2Spawned = true;
      const add2 = (wx, wz, role, name = null, campId = 2, glbKey = null) =>
        spawnEnemyInRoomStage(room, levelData, 2, wx, wz, role, null, name, campId, glbKey, true);

      if (levelData.bioma === "moria") {
        // Nivel 1 (Moria · 5 Zonas): Zona 3 Sala de los Pilares (desnivel + Troll) + Zona 4 Galería Estrecha (arqueros al fondo)
        const m1 = add2(-7.5, 16.5, "warrior", "Trasgo de Moria", 2, "orco_moria");     m1.arquetipo = null;
        const m2 = add2(7.5, 15.0, "warrior", "Trasgo de Moria", 2, "orco_moria");      m2.arquetipo = null;
        const m3 = add2(0.0, 13.0, "troll", "Troll de las Cavernas", 2, "troll");       m3.arquetipo = "bruto";
        const m4 = add2(-1.8, -12.5, "archer", "Arquero de la Galería", 3, "orco_moria"); m4.arquetipo = "arquero";
        const m5 = add2(1.8, -19.0, "archer", "Arquero de la Galería", 3, "orco_moria");  m5.arquetipo = "arquero";
      } else if (levelData.bioma === "isengard") {
        // Nivel 2 (Isengard · 5 Zonas): Zona 3 Foso de Guerra (espada abajo + arqueros en terraza y=2.2) + Zona 4 Trinchera (emboscada lateral)
        const i1 = add2(-3.0, 17.0, "warrior", "Uruk-hai de Isengard", 2, "uruk_hai");   i1.arquetipo = null;
        const i2 = add2(6.5, 14.5, "warrior", "Uruk-hai de Isengard", 2, "uruk");        i2.arquetipo = null;
        const i3 = add2(-16.0, 12.5, "archer", "Arquero de la Terraza", 2, "uruk");      i3.arquetipo = "arquero";
        const i4 = add2(11.5, -11.5, "warrior", "Emboscador Uruk-hai", 3, "uruk_hai");   i4.arquetipo = null;
        const i5 = add2(0.0, -18.5, "archer", "Arquero de Orthanc", 3, "uruk");          i5.arquetipo = "arquero";
      } else if (levelData.bioma === "minas_tirith") {
        // Nivel 3 (Minas Tirith · 5 Zonas):
        // - Flanco Oeste (Columnata y puesto de guardia): 1 Escudero + 1 Arquero
        // - Rellano Central (y=2.2): Escudero, Lancero y Arquero
        // - Pasarela Superior (y=4.5): Escudero, Lancero y Bruto antes de la Plaza del Árbol Blanco
        const w1 = add2(-19.5, 15.5, "warrior", "Escudero de la Columnata", 2, "orco"); w1.arquetipo = "escudero";
        const w2 = add2(-20.0, 11.0, "archer", "Arquero del Flanco Oeste", 2, "orco");  w2.arquetipo = "arquero";
        const s1 = add2(-3.5, 3.5, "warrior", "Escudero del Rellano", 2, "orco"); s1.arquetipo = "escudero";
        const l1 = add2(4.5, 1.5, "warrior", "Lancero del Rellano", 2, "orco");   l1.arquetipo = "lancero";
        const a1 = add2(-6.5, -2.5, "archer", "Arquero de la Ciudadela", 2, "orco"); a1.arquetipo = "arquero";
        const s2 = add2(28.0, -8.5, "warrior", "Escudero Superior", 3, "orco");   s2.arquetipo = "escudero";
        const l2 = add2(31.5, -15.5, "warrior", "Lancero Superior", 3, "orco");   l2.arquetipo = "lancero";
        const b1 = add2(29.5, -21.0, "troll", "Bruto de la Puerta", 3, "troll");  b1.arquetipo = "bruto";
      } else if (levelData.bioma === "helm") {
        // Nivel 4 (Abismo de Helm · 5 Zonas): Zona 3 Adarve del Muro (arquero en torreón y=2.4 + Uruk en pasarela) + Zona 4 Cavernas Centelleantes
        const h3 = add2(-4.5, 13.5, "warrior", "Uruk-hai del Adarve", 2, "uruk_hai"); h3.arquetipo = null;
        const h4 = add2(4.5, 14.0, "warrior", "Piquero Uruk-hai", 2, "uruk");         h4.arquetipo = "lancero";
        const h5 = add2(-16.0, 12.0, "archer", "Arquero del Torreón", 2, "uruk");     h5.arquetipo = "arquero";
        const h6 = add2(11.0, -11.5, "warrior", "Uruk de las Cavernas", 3, "uruk_hai"); h6.arquetipo = null;
        add2(0.0, -18.5, "troll", "Bruto de Cuernavilla", 3, "troll");
      } else {
        // Nivel 5 (Mordor · 5 Zonas): Zona 3 Puente sobre la Lava (y=1.9, élites/escuderos) + Zona 4 Corredor de Barad-dûr
        const m1 = add2(-3.5, 16.5, "warrior", "Escudero del Puente", 2, "orco");   m1.arquetipo = "escudero";
        const m2 = add2(3.5, 15.0, "warrior", "Lancero de Gorgoroth", 2, "orco");   m2.arquetipo = "lancero";
        const m3 = add2(0.0, 9.5, "black_guard", "Guardia Negro de Barad-dûr", 2, "capitan_orco");
        const m4 = add2(-1.8, -11.5, "archer", "Arquero de Barad-dûr", 3, "orco");  m4.arquetipo = "arquero";
        const m5 = add2(1.8, -19.5, "troll", "Troll de Olog-hai", 3, "troll");      m5.arquetipo = "bruto";
      }
    }

    export function obtenerConfigBossNivel(levelData) {
      if (levelData.bossType === "lurtz") return { bossRole: "lurtz", bossGlb: "lurtz" };
      if (levelData.bossType === "orthanc_specter") return { bossRole: "orthanc_specter", bossGlb: "espectro" };
      if (levelData.bossType === "witch_king") return { bossRole: "witch_king", bossGlb: "rey_brujo" };
      if (levelData.bossType === "sauron") return { bossRole: "sauron", bossGlb: "sauron" };
      return { bossRole: "balrog", bossGlb: "ballrog" };
    }

    // Pre-instancia al Jefe de la Sala 3 oculto en la escena para calentar su esqueleto, texturas y shaders antes del primer frame jugable
    export function prepararBossSala3Precalentado(room, levelData) {
      if (!room || room.bossSpawned) return null;
      if (room.prewarmedBoss && room.prewarmedBoss.mesh) return room.prewarmedBoss;
      const { bossRole, bossGlb } = obtenerConfigBossNivel(levelData);
      const bx = room.bossMarkerPos ? room.bossMarkerPos.x : to2DX(0);
      const by = room.bossMarkerPos ? room.bossMarkerPos.y : to2DY(-51.5);
      const boss = createOrcEntity(bx, by, levelData, bossRole, levelData.bossHp, levelData.bossName, 99, bossGlb);
      boss.roomStage = 3;
      boss.z = obtenerAlturaSuelo(to3DX(bx), to3DZ(by), 6.0, room);
      resolveObstacles(boss, room);
      instanciarEnemigo3D(boss);
      if (boss.mesh) boss.mesh.visible = false;
      room.prewarmedBoss = boss;
      return boss;
    }

    export function spawnSala3Boss(room, levelData) {
      // SALA 3 (Arena del Jefe: wz < -27) — Reutiliza la instancia ya compilada en GPU (0 ms de tirón al cruzar la niebla)
      if (room.bossSpawned) return null;
      room.bossSpawned = true;
      if (room.prewarmedBoss && room.prewarmedBoss.mesh) {
        const boss = room.prewarmedBoss;
        room.prewarmedBoss = null;
        boss.mesh.visible = true;
        boss.aggroed = true;
        if (!room.orcs.includes(boss)) room.orcs.push(boss);
        return boss;
      }
      const { bossRole, bossGlb } = obtenerConfigBossNivel(levelData);
      const bwx = room.bossMarkerPos ? to3DX(room.bossMarkerPos.x) : 0;
      const bwz = room.bossMarkerPos ? to3DZ(room.bossMarkerPos.y) : -51.5;
      const boss = spawnEnemyInRoomStage(room, levelData, 3, bwx, bwz, bossRole, levelData.bossHp, levelData.bossName, 99, bossGlb, true);
      boss.aggroed = true;
      return boss;
    }


    // Pre-sube texturas a VRAM, avanza 0.001s todos los AnimationMixer y compila todos los shaders (armas, jefe y efectos) antes de jugar
    export function calentarEscenaYShadersGPU(room, levelData) {
      if (!room) return;
      const preBoss = prepararBossSala3Precalentado(room, levelData);

      // 1) Calienta esqueletos con mixer.update(0.001) en Aragorn, compañero, enemigos y jefe
      const u = aragornMesh.userData;
      if (u && u.glbInst && u.glbInst.mixer) u.glbInst.mixer.update(0.001);
      if (u && u.horse && u.horse.userData && u.horse.userData.mixer) u.horse.userData.mixer.update(0.001);
      if (state.companionMesh && state.companionMesh.userData?.glbInst?.mixer) state.companionMesh.userData.glbInst.mixer.update(0.001);
      for (const o of room.orcs) {
        if (o.mesh && o.mesh.userData?.glbInst?.mixer) o.mesh.userData.glbInst.mixer.update(0.001);
      }
      if (preBoss && preBoss.mesh && preBoss.mesh.userData?.glbInst?.mixer) {
        preBoss.mesh.userData.glbInst.mixer.update(0.001);
      }

      // 2) Muestra temporalmente armas ocultas (Arco.glb / Espada_Aragorn.glb), efectos del jefe y pools para que renderer.compile compile todo
      const visBackups = [];
      const forceVis = (obj) => {
        if (!obj) return;
        visBackups.push([obj, obj.visible]);
        obj.visible = true;
      };
      if (u) {
        forceVis(aragornMesh);
        forceVis(u.swordGroup);
        forceVis(u.bowGroup);
        forceVis(u.slashArc);
        forceVis(u.blockAura);
        if (u.glbInst) {
          forceVis(u.glbInst.armaDerechaObj);
          forceVis(u.glbInst.armaIzquierdaObj);
        }
      }
      forceVis(state.roomPortalMesh);
      if (preBoss && preBoss.mesh) {
        forceVis(preBoss.mesh);
        const bu = preBoss.mesh.userData;
        if (bu) {
          forceVis(bu.telegraphBeacon);
          forceVis(bu.bossSlashArc);
          forceVis(bu.phaseTwoAura);
        }
      }

      const dPart = acquireParticleMesh(0xffd166, 0.9, 1.0);
      const dRip = acquireRippleMesh(0xffe07d);
      const dProj = acquireProjectileMesh(0xff7b29, 1.0);
      const dArrN = acquireArrow3DMesh(false);
      const dArrC = acquireArrow3DMesh(true);
      const dSw = acquireShockwaveEntry(0xff3b1a, false);
      const dAoe = acquireBossAoEEntry(0xff3b2f, 2.0);
      for (const fxDummy of [dPart, dRip, dProj, dArrN, dArrC, dSw.group, dAoe.group]) {
        fxGroup.add(fxDummy);
      }

      // 3) Pre-sube todas las texturas a GPU para evitar micro-tirones al enfocar por primera vez un arma o al jefe
      if (typeof renderer.initTexture === "function") {
        const seenTex = new Set();
        scene.traverse((n) => {
          if (!n.isMesh || !n.material) return;
          const mats = Array.isArray(n.material) ? n.material : [n.material];
          for (const m of mats) {
            if (!m) continue;
            for (const tk of ["map", "bumpMap", "normalMap", "roughnessMap", "metalnessMap", "alphaMap", "emissiveMap"]) {
              const tx = m[tk];
              if (tx && tx.image && !seenTex.has(tx)) {
                seenTex.add(tx);
                try { renderer.initTexture(tx); } catch (_) {}
              }
            }
          }
        });
      }

      try {
        renderer.compile(scene, camera);
      } catch (_) {}

      releaseParticleMesh(dPart);
      releaseRippleMesh(dRip);
      releaseProjectileMesh(dProj);
      releaseArrow3DMesh(dArrN);
      releaseArrow3DMesh(dArrC);
      releaseShockwaveEntry(dSw);
      releaseBossAoEEntry(dAoe);
      for (let i = visBackups.length - 1; i >= 0; i--) {
        visBackups[i][0].visible = visBackups[i][1];
      }
    }

    export function generateDungeon(levelIndex) {
      state.currentLevelIndex = levelIndex;
      const levelData = NIVELES[levelIndex];
      state.activeBiomeType = levelData.bioma || "moria";
      // Fase 11A · Limpia inmediatamente todos los banners activos al cambiar de nivel y restaura vida/estamina/frascos al 100%
      state.finalVictoryTimer = 0;
      state.victoryBannerTimer = 0;
      state.victoryBannerText = "";
      state.bannerTimer = 0;
      state.zoneBannerTimer = 0;
      state.bonfireBannerTimer = 0;
      state.bonfireFlashTimer = 0;
      state.companionDialogue = null;
      aragorn.hp = aragorn.maxHp;
      aragorn.stamina = aragorn.maxStamina;
      aragorn.flasks = aragorn.maxFlasks;
      const miTokenCarga = ++state.tokenCargaNivel;
      state.nivelCargandoGPU = true;

      // Carga en paralelo (Promise.all) los modelos y armas de este nivel (y precarga el jefe real asignado por lore)
      const { bossGlb } = obtenerConfigBossNivel(levelData);
      const promesaModelos = Promise.all([
        gestionarModelosBajoDemandaNivel(levelData.id, state.companion ? state.companion.id : null),
        asegurarModeloPersonajeCargado(bossGlb)
      ]);
      const esMinasTirith = levelData.bioma === "minas_tirith";
      const esMoria = levelData.bioma === "moria";
      const esIsengard = levelData.bioma === "isengard";
      const esHelm = levelData.bioma === "helm";
      const esMordor = levelData.bioma === "mordor";
      const { platforms, obstacles, crates } = { platforms: [], obstacles: [], crates: [] };

      const walkableSurfaces = esMinasTirith
        ? construirSuperficiesMinasTirith()
        : (esMoria ? construirSuperficiesMoria()
          : (esIsengard ? construirSuperficiesIsengard()
            : (esHelm ? construirSuperficiesHelm()
              : (esMordor ? construirSuperficiesMordor() : []))));

      const room = {
        key: "0,0", gx: 0, gy: 0, type: "openworld",
        visited: true, cleared: false,
        doors: { N: false, S: false, E: false, W: false },
        platforms, obstacles, crates, decorations: [],
        walkableSurfaces,
        // Fase 9C + 10A · Barriles de pólvora / pebeteros volcables interactivos en las 5 zonas de todos los niveles
        explosives: [
          { x: to2DX(esMinasTirith ? 2.5 : -2.5), y: to2DY(esHelm || esMordor ? 53.0 : 41.5), y3D: 0, exploded: false, mesh: null },
          { x: to2DX(esMinasTirith ? 2.0 : 4.2), y: to2DY(esMinasTirith ? 4.0 : 15.0), y3D: esMinasTirith ? 2.2 : (esHelm ? 1.6 : (esMordor ? 1.9 : undefined)), exploded: false, mesh: null },
          { x: to2DX(esMinasTirith ? 29.0 : -1.5), y: to2DY(esMinasTirith ? -12.0 : -13.0), y3D: esMinasTirith ? 4.5 : (esMordor ? 2.8 : undefined), exploded: false, mesh: null }
        ],
        // Fase 9D + 10A · Zonas visitadas (cartel cinematográfico) y atajos desbloqueables en los 5 niveles
        visitedZones: {},
        shortcuts: esMoria ? [
          {
            id: "moria_atajo_galeria", label: "Reja de la Galería",
            wx: 14.8, wz: -14.0, x: to2DX(14.8), y: to2DY(-14.0),
            width: 5.4, height: 5.8, unlockSide: "north",
            opened: false, openProgress: 0, colliderTag: "shortcut_moria_1",
            gateMesh: null, leverMesh: null
          }
        ] : (esIsengard ? [
          {
            id: "isengard_atajo_trinchera", label: "Portón de la Trinchera",
            wx: -14.8, wz: -14.0, x: to2DX(-14.8), y: to2DY(-14.0),
            width: 5.4, height: 5.6, unlockSide: "north",
            opened: false, openProgress: 0, colliderTag: "shortcut_isengard_1",
            gateMesh: null, leverMesh: null
          }
        ] : (esMinasTirith ? [
          {
            id: "minas_atajo_galeria", label: "Reja de los Reyes",
            wx: 16.0, wz: -16.0, y3D: 4.5, x: to2DX(16.0), y: to2DY(-16.0),
            width: 5.4, height: 5.6, unlockSide: "north",
            opened: false, openProgress: 0, colliderTag: "shortcut_minas_1",
            gateMesh: null, leverMesh: null
          }
        ] : (esHelm ? [
          {
            id: "helm_atajo_cavernas", label: "Reja de las Cavernas",
            wx: -14.8, wz: -14.0, x: to2DX(-14.8), y: to2DY(-14.0),
            width: 5.4, height: 5.6, unlockSide: "north",
            opened: false, openProgress: 0, colliderTag: "shortcut_helm_1",
            gateMesh: null, leverMesh: null
          }
        ] : [
          {
            id: "mordor_atajo_barad", label: "Reja de Barad-dûr",
            wx: 14.8, wz: -14.0, x: to2DX(14.8), y: to2DY(-14.0),
            width: 5.4, height: 5.8, unlockSide: "north",
            opened: false, openProgress: 0, colliderTag: "shortcut_mordor_1",
            gateMesh: null, leverMesh: null
          }
        ]))),
        orcs: [], pickups: [],
        // Progresión por salas cerradas (5 zonas conectadas en los 5 niveles)
        currentStage: 1,
        room1Cleared: false,
        room2Spawned: false,
        room2Cleared: false,
        shortcutOpened: false,
        bossSpawned: false,
        // Sala 1: Punto de Gracia inicial al sur (0, 58.5) + Hoguera intermedia en Zona 3 + Cofre opcional en alcoba de Zona 2
        shrinePos: { x: to2DX(0), y: to2DY(58.5) },
        shrineUsed: false,
        midGracePos: { x: to2DX(esMinasTirith ? -5.0 : 0.0), y: to2DY(esMinasTirith ? 2.0 : (esMoria || esMordor ? 13.0 : 12.5)) },
        midGraceActivated: false,
        optionalChestPos: {
          x: to2DX(esMinasTirith ? 15.0 : (esMoria ? -15.5 : (esIsengard ? 14.0 : (esHelm ? -15.5 : 15.5)))),
          y: to2DY(esMinasTirith ? 42.0 : (esMoria ? 43.0 : (esIsengard ? -11.5 : 42.0)))
        },
        optionalChestOpened: false,
        // Puerta de Niebla del Jefe (en Minas Tirith al final del giro +X en (30, -26, y=4.5))
        fogGatePos: { x: to2DX(esMinasTirith ? 30.0 : 0.0), y: to2DY(-26.0) },
        fogGateCrossed: false,
        fogGateLocked: false,
        bossDefeated: false,
        bossMarkerPos: { x: to2DX(esMinasTirith ? 13.0 : 0.0), y: to2DY(esMinasTirith ? -47.0 : -51.5) },
        // Nueva Gracia / Portal dorado en el suelo de la Arena al derrotar al Jefe
        portalPos: { x: to2DX(esMinasTirith ? 13.0 : 0.0), y: to2DY(esMinasTirith ? -60.5 : -58.5) },
        portalActive: false, portalDelay: 0,
        campCenters: [
          { x: to2DX(0.0), y: to2DY(41.0), label: "Sala 1 · Puerta Baja" },
          { x: to2DX(0.0), y: to2DY(3.0), label: "Sala 2 · Escalinata en L" },
          { x: to2DX(esMinasTirith ? 13.0 : 0.0), y: to2DY(esMinasTirith ? -47.0 : -51.5), label: "Sala 3 · Plaza Superior" }
        ]
      };
      // Rendimiento óptimo: al iniciar el nivel solo se generan los 3-4 enemigos de la Sala 1
      spawnSala1Enemies(room, levelData);
      for (const o of room.orcs) resolveObstacles(o, room);

      state.dungeon = { "0,0": room };
      state.currentRoomKey = "0,0";

      // Comienza en la Sala 1 junto al Punto de Gracia inicial mirando hacia el Norte (-Z)
      aragorn.x = to2DX(0);
      aragorn.y = to2DY(66.0);
      const startH = obtenerAlturaSuelo(0, 66.0, 0, room);
      state.lockedTarget = null;
      camState.yaw = 0;
      camState.targetYaw = 0;
      camState.pitch = 0.30;
      camState.targetPitch = 0.30;
      camState.zSmooth = startH;
      aragorn.z = startH;
      aragorn.vz = 0;
      aragorn.grounded = true;
      aragorn.groundZ = startH;
      aragorn.jumpsLeft = 1;
      aragorn.turnLean = 0;
      aragorn.aimAngle = -Math.PI / 2; // Mirando hacia el Norte (-Z)
      camState.curPos.set(to3DX(aragorn.x), startH + 4.4, to3DZ(aragorn.y) + 9.2);
      camState.curLook.set(to3DX(aragorn.x), startH + 2.0, to3DZ(aragorn.y) - 6.0);
      if (state.companion) { state.companion.x = aragorn.x - 45; state.companion.y = aragorn.y + 24; }
      state.bossUiLastBossRef = null;
      state.bossUiComboDmg = 0;
      state.bossUiComboTimer = 0;
      effects.length = 0;

      limpiarFuegosActivos();
      cargarBioma(levelData);
      aplicarMaterialesPBRAlEscenario(levelData.bioma, grupoEscenario);
      aplicarAtmosferaEpicaNivel(levelData.bioma);
      decorarNivelConProps3D(room, levelData, miTokenCarga);
      for (const o of room.orcs) resolveObstacles(o, room);
      syncRoomEntities3D();

      // Antes de soltar el control al jugador, espera la carga paralela, pre-instancia el jefe y ejecuta mixer.update(0.001) + renderer.compile
      const timeoutSeguridad = new Promise((resolve) => setTimeout(resolve, 4500));
      Promise.race([promesaModelos, timeoutSeguridad]).finally(() => {
        if (miTokenCarga !== state.tokenCargaNivel) return;
        calentarEscenaYShadersGPU(room, levelData);
        state.nivelCargandoGPU = false;
        state.lastTime = 0;
        showBanner(
          `Nivel ${levelData.id}: ${levelData.name}`,
          `Sala 1/3 · Derrota a los ${room.orcs.length} enemigos de vanguardia para abrir la barrera`,
          3.6
        );
      });
    }

    export function setCompanion(id) {
      if (state.companionMesh) {
        entityGroup.remove(state.companionMesh);
        disposeObjeto3D(state.companionMesh);
        state.companionMesh = null;
      }
      if (!id) { state.companion = null; return; }
      const data = SHOP_COMPANIONS.find((c) => c.id === id);
      state.companion = {
        id, name: data.name, x: aragorn.x - 36, y: aragorn.y + 24,
        radius: 15, vx: 0, vy: 0, facing: 1, walkCycle: 0,
        hp: data.maxHp, maxHp: data.maxHp, invulnTimer: 0,
        attackCooldown: 0.5, swingTimer: 0, healTimer: 7.5,
        dodgeTimer: 0, dodgeCooldown: 0, dodgeDirX: 0, dodgeDirY: 0,
        isBlocking: false, strafeDir: 1, strafeTimer: 1.2, levelsRemaining: 1
      };
      // Carga bajo demanda el compañero comprado (Gandalf.fbx, Gimli.fbx, Legolas.fbx o Faramir.fbx) y hot-swap inmediato al terminar
      state.companionMesh = createCompanion3D(id);
      entityGroup.add(state.companionMesh);
      asegurarModeloPersonajeCargado(id).then(() => {
        if (!state.companion || state.companion.id !== id) return;
        if (state.companionMesh && state.companionMesh.userData && state.companionMesh.userData.glbInst) return;
        if (state.companionMesh) {
          entityGroup.remove(state.companionMesh);
          disposeObjeto3D(state.companionMesh);
        }
        state.companionMesh = createCompanion3D(id);
        entityGroup.add(state.companionMesh);
      });
    }

    export function enterNextDungeonLevel() {
      state.gameState = "playing";
      state.roomTransitionAlpha = 0.85;
      generateDungeon(state.currentLevelIndex);
    }

    export function advanceToNextLevel() {
      if (state.currentLevelIndex + 1 >= LEVELS.length) { state.gameState = "victory"; return; }
      if (state.companion) {
        state.companion.levelsRemaining -= 1;
        if (state.companion.levelsRemaining <= 0) setCompanion(null);
      }
      aragorn.hasMinimap = false; // El mapa comprado dura 1 nivel
      state.currentLevelIndex += 1;
      state.checkpoint = null;
      state.victoryBannerTimer = 0;
      state.victoryBannerText = "";
      state.bannerTimer = 0;
      state.zoneBannerTimer = 0;
      state.bonfireBannerTimer = 0;
      aragorn.hp = aragorn.maxHp;
      aragorn.flasks = aragorn.maxFlasks;
      aragorn.stamina = aragorn.maxStamina;
      state.lockedTarget = null;
      if (document.pointerLockElement === stage) document.exitPointerLock();
      aragorn.arrows += 4;

      if (state.currentLevelIndex >= 2 && aragorn.coins >= 35 && Math.random() < 0.6) {
        state.gameState = "shop";
        state.shopMessage = "Recluta un aliado (1 nivel) o compra mejoras para Aragorn";
        state.shopMessageTimer = 5;
        aragorn.isBlocking = false;
        aragorn.isChargingBow = false;
        aragorn.isAimingBow = false;
        aragorn.bowCharge = 0;
        return;
      }
      enterNextDungeonLevel();
    }

    // Atajos de prueba (teclas 1 al 5) con limpieza completa de memoria WebGL (dispose())
    export function irANivelDePrueba(targetIdx) {
      if (targetIdx < 0 || targetIdx >= NIVELES.length) return;
      limpiarEntidadesYEfectosConDispose();
      state.currentLevelIndex = targetIdx;
      state.checkpoint = null;
      state.gameState = "playing";
      state.finalVictoryTimer = 0;
      state.victoryBannerTimer = 0;
      state.pendingLevelUps = 0;
      state.levelUpChoices = [];
      aragorn.isBlocking = false;
      aragorn.isChargingBow = false;
      aragorn.isAimingBow = false;
      aragorn.bowCharge = 0;
      aragorn.hp = aragorn.maxHp;
      aragorn.stamina = aragorn.maxStamina;
      aragorn.flasks = aragorn.maxFlasks;
      aragorn.arrows = Math.max(aragorn.arrows, CONFIG.startingArrows);
      state.roomTransitionAlpha = 0.65;
      generateDungeon(targetIdx);
    }

    // Fase 4: reaparición en el Punto de Gracia intermedio activado del nivel actual (sin perder el progreso del nivel)
    export function respawnAtCheckpoint() {
      const cp = state.checkpoint;
      const room = getCurrentRoom();
      if (!cp || cp.levelIndex !== state.currentLevelIndex || !room) {
        resetGame();
        return;
      }
      state.gameState = "playing";
      state.lockedTarget = null;
      state.bossUiLastBossRef = null;
      state.bossUiComboDmg = 0;
      state.bossUiComboTimer = 0;

      // Restaura a Aragorn sobre la Hoguera/Punto de Gracia activado con vida, estamina y Athelas al máximo
      aragorn.hp = aragorn.maxHp;
      aragorn.stamina = aragorn.maxStamina;
      aragorn.flasks = aragorn.maxFlasks;
      aragorn.arrows = Math.max(aragorn.arrows, CONFIG.startingArrows);
      aragorn.invulnTimer = 1.2;
      aragorn.isBlocking = false;
      aragorn.isChargingBow = false;
      aragorn.isAimingBow = false;
      aragorn.bowCharge = 0;
      aragorn.dashTimer = 0;
      aragorn.swordTimer = 0;
      aragorn.x = cp.x;
      aragorn.y = cp.y;
      const cpH = obtenerAlturaSuelo(to3DX(cp.x), to3DZ(cp.y), 6.0, room);
      aragorn.z = cpH;
      aragorn.groundZ = cpH;
      aragorn.vz = 0;
      aragorn.vx = 0;
      aragorn.vy = 0;
      aragorn.grounded = true;
      aragorn.jumpsLeft = 1;
      aragorn.aimAngle = -Math.PI / 2;
      camState.yaw = 0;
      camState.targetYaw = 0;
      camState.zSmooth = cpH;
      camState.curPos.set(to3DX(aragorn.x), cpH + 4.4, to3DZ(aragorn.y) + 9.2);
      camState.curLook.set(to3DX(aragorn.x), cpH + 2.0, to3DZ(aragorn.y) - 6.0);

      // Si murió dentro de la Arena del Jefe, reabre la Puerta de Niebla y restaura la vida del Jefe para reintentarlo
      if (room.fogGateCrossed && !room.bossDefeated) {
        room.fogGateCrossed = false;
        room.fogGateLocked = false;
        room.currentStage = 2;
        actualizarVisualPuertaSala3(room);
        for (const o of room.orcs) {
          if (o.isBoss && o.hp > 0) {
            o.hp = o.maxHp;
            o.phaseTwoActive = false;
            o.phaseTwoTriggered = false;
            o.aggroed = false;
            o.bossState = "chase";
          }
        }
      }
      if (state.companion) {
        state.companion.hp = state.companion.maxHp;
        state.companion.x = aragorn.x - 35;
        state.companion.y = aragorn.y + 20;
      }
      state.roomTransitionAlpha = 0.65;
      showBanner("RENACIDO EN LA GRACIA", "Reapareces en tu último Punto de Gracia con Vida y Athelas al máximo", 2.8);
    }

    // Fase 9D · Riesgo Dark Souls al descansar en hoguera: revive enemigos menores de salas no-jefe
    // manteniendo intactos los jefes ya caídos y los atajos ya desbloqueados.
    export function revivirEnemigosMenoresNivel(room = getCurrentRoom()) {
      if (!room) return 0;
      const levelData = getCurrentLevel();
      const yaEstabaSala2 = Boolean(room.room2Spawned);

      // Elimina los enemigos menores restantes (no-jefe) para reponer limpiamente las patrullas completas
      for (let i = room.orcs.length - 1; i >= 0; i--) {
        const o = room.orcs[i];
        if (!o.isBoss && o.roomStage !== 3) {
          if (state.lockedTarget === o) state.lockedTarget = null;
          if (o.mesh) {
            entityGroup.remove(o.mesh);
            disposeObjeto3D(o.mesh);
          }
          room.orcs.splice(i, 1);
        }
      }

      const antes = room.orcs.length;
      spawnSala1Enemies(room, levelData);
      for (const o of room.orcs) {
        if (!o.mesh && !o.isBoss) {
          resolveObstacles(o, room);
          instanciarEnemigo3D(o);
        }
      }
      if (yaEstabaSala2) {
        room.room2Spawned = false;
        spawnSala2Enemies(room, levelData);
      }
      return Math.max(0, room.orcs.length - antes);
    }

    export function resetGame() {
      state.gameState = "playing";
      state.currentLevelIndex = 0;
      state.checkpoint = null;
      state.finalVictoryTimer = 0;
      state.victoryBannerTimer = 0;
      state.orcsDefeated = 0;
      state.pendingLevelUps = 0;
      state.levelUpChoices = [];
      limpiarEntidadesYEfectosConDispose();
      setCompanion(null);

      aragorn.hp = CONFIG.baseMaxHp;
      aragorn.maxHp = CONFIG.baseMaxHp;
      aragorn.stamina = 100;
      aragorn.maxStamina = 100;
      aragorn.staminaDelay = 0;
      aragorn.flasks = 3;
      aragorn.maxFlasks = 3;
      aragorn.invulnTimer = 0;
      aragorn.xp = 0;
      aragorn.xpToNext = 100;
      aragorn.level = 1;
      aragorn.coins = 0;
      aragorn.hasMinimap = false;
      aragorn.weapon = "sword";
      aragorn.isBlocking = false;
      aragorn.parryWindowTimer = 0;
      aragorn.swordTimer = 0;
      aragorn.swordCooldownTimer = 0;
      aragorn.swordSwingId = 0;
      aragorn.comboStep = 0;
      aragorn.comboResetTimer = 0;
      aragorn.isHeavyAttack = false;
      aragorn.arrows = CONFIG.startingArrows;
      aragorn.isChargingBow = false;
      aragorn.isAimingBow = false;
      aragorn.bowCharge = 0;
      aragorn.dashTimer = 0;
      aragorn.z = 0; aragorn.vz = 0; aragorn.grounded = true; aragorn.groundZ = 0;
      aragorn.dashCooldownTimer = 0;
      aragorn.upgrades = { speed: 0, attack: 0, defense: 0, bowCharge: 0, swordSpeed: 0, vitality: 0 };
      state.lockedTarget = null;
      camState.yaw = 0;
      camState.targetYaw = 0;
      camState.pitch = 0.36;

      generateDungeon(0);
    }


    export function enterRoom(dir) {
      const room = getCurrentRoom();
      const off = { N: { dx: 0, dy: -1 }, S: { dx: 0, dy: 1 }, E: { dx: 1, dy: 0 }, W: { dx: -1, dy: 0 } }[dir];
      const nextKey = `${room.gx + off.dx},${room.gy + off.dy}`;
      if (!state.dungeon[nextKey]) return;
      state.currentRoomKey = nextKey;
      const next = getCurrentRoom();
      next.visited = true;
      state.lockedTarget = null;

      const margin = CONFIG.wallThickness + 42;
      if (dir === "N") { aragorn.x = CONFIG.width / 2; aragorn.y = CONFIG.height - margin; }
      else if (dir === "S") { aragorn.x = CONFIG.width / 2; aragorn.y = margin; }
      else if (dir === "E") { aragorn.x = margin; aragorn.y = CONFIG.height / 2; }
      else { aragorn.x = CONFIG.width - margin; aragorn.y = CONFIG.height / 2; }

      aragorn.z = 0; aragorn.vz = 0; aragorn.grounded = true; aragorn.groundZ = 0;
      camState.zSmooth = 0;
      const fwdX = Math.sin(camState.yaw), fwdZ = -Math.cos(camState.yaw);
      camState.curPos.set(to3DX(aragorn.x) - fwdX * camState.dist, 5.2, to3DZ(aragorn.y) - fwdZ * camState.dist);
      camState.curLook.set(to3DX(aragorn.x) + fwdX * 3.8, 2.0, to3DZ(aragorn.y) + fwdZ * 3.8);

      if (state.companion) { state.companion.x = aragorn.x - 28; state.companion.y = aragorn.y + 18; }
      arrows.length = 0;
      enemyArrows.length = 0;
      allyProjectiles.length = 0;
      bossHazards.length = 0;
      bossShockwaves.length = 0;
      state.bossUiLastBossRef = null;
      state.bossUiComboDmg = 0;
      state.bossUiComboTimer = 0;
      particles.length = 0;
      state.roomTransitionAlpha = 0.5;

      cargarBioma(getCurrentLevel());
      for (const o of room.orcs) resolveObstacles(o, room);
      syncRoomEntities3D();
      if (next.type === "shrine" && !next.shrineUsed) showBanner("Sitio de Gracia · Athelas", "Acércate a la luz dorada para curarte y recargar tus Frascos", 2.6);
      else if (next.type === "boss" && !next.cleared) showBanner(getCurrentLevel().bossName, "¡Fija objetivo con F/Tab y derrota al Jefe!", 2.8);
    }

