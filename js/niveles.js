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
import { cargarBioma, buildRoom3D, actualizarVisualPuertaSala3, activarBarrerasMuroDelBajo } from "./biomas.js";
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
      // Fase 22A · Cruz Subterránea de Moria (Descenso y=0->2.5, Puente de Khazad-dûm 11m x 34m y=2.5, Abismo de Udûn 44m x 44m y=2.5)
      return [
        // Zona 3 (Descenso a las Profundidades): rampa maciza 14m ancho (y=0->2.5) + rellano de hoguera intermedia 18m x 6m (y=2.5)
        { type: "ramp",     minX: -7.0,  maxX: 7.0,  minZ: 14.0,  maxZ: 22.0,  yStart: 2.5, yEnd: 0.0, axis: "z" },
        { type: "platform", minX: -9.0,  maxX: 9.0,  minZ: 8.0,   maxZ: 14.0,  y: 2.5 },
        // Zona 4 (Puente de Khazad-dûm): pasarela monumental 11m ancho x 34m largo (y = 2.5)
        { type: "platform", minX: -5.5,  maxX: 5.5,  minZ: -26.0, maxZ: 8.0,   y: 2.5 },
        // Zona 5 (Abismo de la Llama de Udûn, 44m x 44m, y = 2.5): Arena del Balrog (cubre umbral sin hueco)
        { type: "platform", minX: -22.5, maxX: 22.5, minZ: -70.5, maxZ: -25.0, y: 2.5 }
      ];
    }

    function construirSuperficiesIsengard() {
      // Fase 22B · Semicírculo Industrial en L de Isengard:
      // - Zona 3 (Fosas de Fundición, y = -2.2) con rampa ancha 12m de madera oscura
      // - Zona 4 (Dique de la Presa, y = +2.4) con rampa Sur desde Explanada y rampa Oeste hacia Calzada
      return [
        // Rampa descenso Este hacia Fosas de Fundición (wx 40->48, wz 48..60, y=0 -> -2.2)
        { type: "ramp",     minX: 40.0, maxX: 48.0, minZ: 48.0,  maxZ: 60.0, yStart: 0.0,  yEnd: -2.2, axis: "x" },
        // Fosas de Fundición (26m x 26m, y = -2.2)
        { type: "platform", minX: 48.0, maxX: 74.0, minZ: 40.0,  maxZ: 66.0, y: -2.2 },
        // Rampa subida Sur al Dique de la Presa (wx 22..36, wz 28..36, y=2.4 en z=28 -> y=0 en z=36)
        { type: "ramp",     minX: 22.0, maxX: 36.0, minZ: 28.0,  maxZ: 36.0, yStart: 2.4,  yEnd: 0.0,  axis: "z" },
        // Dique de la Presa elevado (14m x 40m, y = +2.4)
        { type: "platform", minX: 22.0, maxX: 36.0, minZ: -12.0, maxZ: 28.0, y: 2.4 },
        // Rampa bajada Oeste del Dique hacia Calzada de los Barracones (wx 14..22, wz -8..4, y=0 en x=14 -> y=2.4 en x=22)
        { type: "ramp",     minX: 14.0, maxX: 22.0, minZ: -8.0,  maxZ: 4.0,  yStart: 0.0,  yEnd: 2.4,  axis: "x" }
      ];
    }

    function construirSuperficiesMinasTirith() {
      // Fase 18B · Gran Distrito Abierto de 7 Zonas Interconectadas (Atalaya Oeste y=2.6, Gran Avenida y=0->4.5, Ciudadela 48x48 y=4.5)
      return [
        // Zona 5 (Atalaya del Baluarte): rampa ancha sólida hacia el Oeste (y=0->2.6) + mirador elevado 24m x 22m (y=2.6)
        { type: "ramp",     minX: -31.0, maxX: -22.0, minZ: 11.0,  maxZ: 19.0,  yStart: 2.6, yEnd: 0.0, axis: "x" },
        { type: "platform", minX: -55.0, maxX: -31.0, minZ: 4.0,   maxZ: 26.0,  y: 2.6 },
        // Zona 6 (Gran Avenida Escalonada): subida maciza 16m (y=0->2.2) + descansillo 22m x 10m (y=2.2) + subida superior 16m (y=2.2->4.5)
        { type: "ramp",     minX: -8.0,  maxX: 8.0,   minZ: -8.0,  maxZ: 2.0,   yStart: 2.2, yEnd: 0.0, axis: "z" },
        { type: "platform", minX: -11.0, maxX: 11.0,  minZ: -18.0, maxZ: -8.0,  y: 2.2 },
        { type: "ramp",     minX: -8.0,  maxX: 8.0,   minZ: -26.0, maxZ: -18.0, yStart: 4.5, yEnd: 2.2, axis: "z" },
        // Zona 7 (Plaza de la Ciudadela y el Árbol Blanco, 48m x 48m, y = 4.5): Arena del Rey Brujo de Angmar (cubre todo el umbral sin hueco)
        { type: "platform", minX: -24.5, maxX: 24.5,  minZ: -74.5, maxZ: -25.0, y: 4.5 }
      ];
    }

    function construirSuperficiesHelm() {
      // Fase 22C · Frente Horizontal Oeste↔Este + Repliegue Escalonado del Abismo de Helm (8 zonas):
      // - Rampa Oeste -> Adarve del Muro del Bajo (y=0->2.5), Adarve Oeste+Brecha (y=2.5), 2 bajadas a Patio y Brecha (y=2.5->0)
      // - Rampa y Baluarte de Cuernavilla (16m ancho, y=0->1.75->3.5, descansillo 24m x 18m) -> Plaza del Cuerno (48m x 48m, y=3.5)
      return [
        // Rampa de subida al Adarve Oeste (wx -38 -> -30, wz 62..76, y=0 -> 2.5)
        { type: "ramp",     minX: -38.0, maxX: -30.0, minZ: 62.0,  maxZ: 76.0,  yStart: 0.0,  yEnd: 2.5,  axis: "x" },
        // Adarve del Muro del Bajo: Tramo Oeste + Sector de la Brecha (86m continuo x 14m ancho, y = 2.5)
        { type: "platform", minX: -30.0, maxX: 56.0,  minZ: 62.0,  maxZ: 76.0,  y: 2.5 },
        // Bajada maciza A desde Adarve hacia Patio Interior (wx 18..30, wz 54..62, y=0 en z=54 -> 2.5 en z=62)
        { type: "ramp",     minX: 18.0,  maxX: 30.0,  minZ: 54.0,  maxZ: 62.0,  yStart: 0.0,  yEnd: 2.5,  axis: "z" },
        // Bajada maciza B desde Adarve hacia La Brecha y la Alcantarilla (wx 42..54, wz 54..62, y=0 en z=54 -> 2.5 en z=62)
        { type: "ramp",     minX: 42.0,  maxX: 54.0,  minZ: 54.0,  maxZ: 62.0,  yStart: 0.0,  yEnd: 2.5,  axis: "z" },
        // Zona 7 (Rampa y Baluarte de Cuernavilla): rampa inferior (y=0->1.75) + descansillo 24m x 18m (y=1.75) + rampa superior (y=1.75->3.5)
        { type: "ramp",     minX: -8.0,  maxX: 8.0,   minZ: 4.0,   maxZ: 16.0,  yStart: 1.75, yEnd: 0.0,  axis: "z" },
        { type: "platform", minX: -12.0, maxX: 12.0,  minZ: -14.0, maxZ: 4.0,   y: 1.75 },
        { type: "ramp",     minX: -8.0,  maxX: 8.0,   minZ: -26.0, maxZ: -14.0, yStart: 3.5,  yEnd: 1.75, axis: "z" },
        // Zona 8 (Plaza del Cuerno de Cuernavilla, 48m x 48m, y = 3.5): Arena de Lurtz (cubre umbral sin hueco)
        { type: "platform", minX: -24.5, maxX: 24.5,  minZ: -74.5, maxZ: -25.0, y: 3.5 }
      ];
    }

    function construirSuperficiesMordor() {
      // Fase 22D · Tridente Volcánico sobre Islas de Basalto (9 zonas):
      // - Brazo Oeste: rampa al Bastión de Cirith (y=0->2.4) + Bastión (26m x 30m, y=2.4)
      // - Eje Central: Escalera de Barad-dûr (16m, y=0->2.25->4.5, descansillo 26m x 12m) -> Meseta de Sauron (54m x 54m, y=4.5)
      return [
        // Rampa hacia Bastión de Cirith (wx -48..-42, wz 37.5..48.5, y=2.4 en x=-48 -> y=0 en x=-42)
        { type: "ramp",     minX: -48.0, maxX: -42.0, minZ: 37.5,  maxZ: 48.5,  yStart: 2.4,  yEnd: 0.0,  axis: "x" },
        // Bastión de Cirith (26m x 30m, y = +2.4)
        { type: "platform", minX: -74.0, maxX: -48.0, minZ: 28.0,  maxZ: 58.0,  y: 2.4 },
        // Zona 8 (Escalera de Barad-dûr): rampa inferior (y=0->2.25) + descansillo 26m x 12m (y=2.25) + rampa superior (y=2.25->4.5)
        { type: "ramp",     minX: -8.0,  maxX: 8.0,   minZ: -6.0,  maxZ: 2.0,   yStart: 2.25, yEnd: 0.0,  axis: "z" },
        { type: "platform", minX: -13.0, maxX: 13.0,  minZ: -18.0, maxZ: -6.0,  y: 2.25 },
        { type: "ramp",     minX: -8.0,  maxX: 8.0,   minZ: -26.0, maxZ: -18.0, yStart: 4.5,  yEnd: 2.25, axis: "z" },
        // Zona 9 (Meseta del Ojo de Sauron, 54m x 54m, y = 4.5): Arena de Sauron (cubre umbral sin hueco)
        { type: "platform", minX: -27.5, maxX: 27.5,  minZ: -80.5, maxZ: -25.0, y: 4.5 }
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

        const propsPequenosSinSombra = new Set(["Barrel", "Crate", "Chest", "Torch", "Woodfire", "Skull", "Spikes", "Banner", "Banner_wall", "Sword_WallMount"]);
        const put = (nombre, wx, wz, rotY = 0, escala = 1.0, { yOff = 0, colRad = 0, colH = 3.5 } = {}) => {
          const wy = getPropY(wx, wz) + yOff;
          const m = clonarProp3D(nombre, { x: wx, y: wy, z: wz, rotY, escala });
          if (m) {
            if (propsPequenosSinSombra.has(nombre)) {
              m.traverse((n) => { if (n.isMesh) n.castShadow = false; });
            }
            propGroup.add(m);
          }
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
        const startGraceX = room && room.shrinePos ? to3DX(room.shrinePos.x) : 0;
        const startGraceZ = room && room.shrinePos ? to3DZ(room.shrinePos.y) : 58.5;
        put("Woodfire", startGraceX, startGraceZ, 0, 1.05);
        crearLlamaYChispas3D(propGroup, startGraceX, getPropY(startGraceX, startGraceZ) + 0.25, startGraceZ, 1.05);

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

        // Antorchas reales con llamas/chispas flanqueando accesos clave y la Puerta de Niebla
        const esMoriaProps = bioma === "moria";
        const esIsengardProps = bioma === "isengard";
        const esHelmProps = bioma === "helm";
        const torchPairs = esMinas
          ? [[-14.5, 57.0], [14.5, 57.0], [-14.5, 29.0], [14.5, 29.0], [-6.8, 3.0], [6.8, 3.0], [-5.4, -24.5], [5.4, -24.5]]
          : (esMoriaProps
            ? [[-29.5, 38.0], [-29.5, 50.0], [-6.0, 22.5], [6.0, 22.5], [-4.8, 7.5], [4.8, 7.5], [-4.8, -24.2], [4.8, -24.2]]
            : (esIsengardProps
              ? [[-9.5, 55.0], [-9.5, 70.0], [23.0, 35.0], [35.0, 35.0], [-5.2, -24.2], [5.2, -24.2]]
              : (esHelmProps
                ? [[-39.0, 63.0], [-39.0, 75.0], [-15.5, 27.0], [-15.5, 39.0], [-6.8, 17.0], [6.8, 17.0], [-5.2, -24.2], [5.2, -24.2]]
                : [[-7.0, 58.5], [7.0, 58.5], [-6.2, 27.5], [6.2, 27.5], [-6.2, 14.5], [6.2, 14.5], [-5.2, -24.2], [5.2, -24.2]])));
        for (const [tx, tz] of torchPairs) {
          put("Torch", tx, tz, 0, 1.0);
          crearLlamaYChispas3D(propGroup, tx, getPropY(tx, tz) + 1.85, tz, 0.72);
        }

        // Fase 18B · Sin reja intermedia bloqueando el paso entre zonas (solo se mantiene la Puerta de Niebla translúcida del Jefe)
        if (state.roomGate1Mesh) {
          state.roomGate1Mesh.visible = false;
        }

        if (esMinas) {
          // --- NIVEL 3 (MINAS TIRITH · FASE 18B): 7 ZONAS ABIERTAS E INTERCONECTADAS ---
          // Estatuas ecuestres de Gondor flanqueando la Plaza Baja, la Gran Avenida y la Plaza de la Ciudadela
          for (const [sx, sz, ry] of [
            [-15.5, 72.0, 0.35], [15.5, 72.0, -0.35],
            [-11.0, 4.5, 0.25],  [11.0, 4.5, -0.25],
            [-11.5, -32.0, 0.35], [11.5, -32.0, -0.35]
          ]) {
            put("Pedestal", sx, sz, ry, 1.15, { colRad: 1.35, colH: 5.5 });
            put("Statue_Horse", sx, sz, ry, 0.85, { yOff: 1.55 });
          }

          // Estandartes de Gondor distribuidos por las 7 zonas
          for (const [bx, bz, ry] of [
            [-10.5, 62.0, 0.12], [10.5, 62.0, -0.12],
            [-10.0, 46.0, 0.10], [-20.0, 36.0, -0.10],
            [10.0, 46.0, -0.10], [21.0, 36.0, 0.10],
            [-15.0, 22.0, 0.12], [15.0, 22.0, -0.12],
            [-35.0, 10.0, 0.15], [-35.0, 20.0, -0.15],
            [-9.5, -13.0, 0.15], [9.5, -13.0, -0.15],
            [-8.5, -62.0, 0.18], [8.5, -62.0, -0.18]
          ]) {
            put("Banner", bx, bz, ry, 1.22);
          }

          // Barricadas espaciadas, puestos de artesanos, suministros de cuarteles y coberturas en la Avenida
          for (const [bx, bz] of [
            [-11.5, 64.0], [11.5, 64.0],
            [-19.5, 51.0], [-10.5, 34.0],
            [11.0, 50.0],  [19.5, 34.0],
            [-16.0, 6.5],  [16.0, 6.5],
            [7.5, -11.0],  [-7.5, -15.0]
          ]) {
            put("Barrel", bx, bz, 0.4, 1.05, { colRad: 0.7, colH: 1.5 });
            put("Crate", bx + 1.3, bz - 0.4, 0.2, 1.05, { colRad: 0.75, colH: 1.5 });
          }

          // Dos Cofres de Gondor opcionales: 1) Plazoleta lateral de Callejuela de los Artesanos, 2) Mirador de la Atalaya del Baluarte
          put("Chest", -31.0, 43.0, Math.PI / 2, 1.18, { colRad: 0.75, colH: 1.2 });
          put("Chest", -49.0, 15.0, Math.PI / 2, 1.32, { colRad: 0.85, colH: 1.3 });

          // Braseros de fuego con Woodfire + llamas/chispas 3D en las 7 zonas
          for (const [fx, fz, sc] of [
            [-14.0, 60.0, 0.95], [14.0, 60.0, 0.95],
            [-14.5, 43.0, 0.85], [15.0, 43.0, 0.85],
            [-12.0, 18.0, 0.95], [12.0, 18.0, 0.95],
            [-38.0, 7.0, 0.95],  [-38.0, 23.0, 0.95],
            [-9.0, -13.0, 0.95], [9.0, -13.0, 0.95],
            [-14.0, -50.0, 1.05], [14.0, -50.0, 1.05]
          ]) {
            put("Woodfire", fx, fz, 0, sc);
            crearLlamaYChispas3D(propGroup, fx, getPropY(fx, fz) + 0.25, fz, sc);
          }
        } else if (esMoriaProps) {
          // --- NIVEL 1 (MINAS DE MORIA · FASE 22A): CRUZ SUBTERRÁNEA LIMPIA ---
          // Dos cofres opcionales: 1) Cámara de Mazarbul (-38, 13), 2) Forja Abandonada de Khazad (40, 49)
          put("Chest", -38.0, 13.0, Math.PI / 2, 1.18, { colRad: 0.75, colH: 1.2 });
          put("Chest", 40.0,  49.0, -Math.PI / 2, 1.28, { colRad: 0.85, colH: 1.3 });
          // Suministros y restos de batalla en Mazarbul, Dwarrowdelf y la Forja Abandonada
          for (const [bx, bz] of [[-21.5, 19.0], [-36.0, 7.0], [23.0, 41.0], [34.0, 56.0], [-20.0, 59.0], [10.0, 59.0]]) {
            put("Barrel", bx, bz, 0.4, 1.0, { colRad: 0.65, colH: 1.4 });
            put("Crate", bx + 1.2, bz - 0.3, 0.2, 1.0, { colRad: 0.7, colH: 1.4 });
            put("Skull", bx - 0.9, bz + 0.8, 0.6, 1.0);
          }
          // Braseros de fuego en Vestíbulo, Dwarrowdelf, Forja y Abismo de Udûn
          for (const [fx, fz, sc] of [
            [-36.0, 36.0, 0.95], [-36.0, 52.0, 0.95],
            [-14.0, 32.0, 1.0],  [4.0, 32.0, 1.0],
            [-14.0, 56.0, 1.0],  [4.0, 56.0, 1.0],
            [32.0, 43.0, 0.95],  [32.0, 55.0, 0.95],
            [-13.5, -36.0, 1.05], [13.5, -36.0, 1.05],
            [-13.5, -58.0, 1.05], [13.5, -58.0, 1.05]
          ]) {
            put("Woodfire", fx, fz, 0, sc);
            crearLlamaYChispas3D(propGroup, fx, getPropY(fx, fz) + 0.25, fz, sc);
          }
        } else if (esIsengardProps) {
          // --- NIVEL 2 (ISENGARD · FASE 22B): SEMICÍRCULO INDUSTRIAL EN L ---
          // Cofre de Isengard en Fosas de Fundición (70, 53, y=-2.2) + Cofre de suministros en Calzada Oeste (-20, 4, y=0)
          put("Chest", 70.0,  53.0, -Math.PI / 2, 1.28, { colRad: 0.85, colH: 1.3 });
          put("Chest", -20.0, 4.0,  Math.PI / 2,  1.18, { colRad: 0.75, colH: 1.2 });
          // Suministros, herrería y barricadas industriales
          for (const [bx, bz] of [[-38.0, 58.0], [12.0, 66.0], [32.0, 42.0], [54.0, 44.0], [-18.0, -14.0], [9.0, -16.0]]) {
            put("Barrel", bx, bz, 0.4, 1.05, { colRad: 0.7, colH: 1.4 });
            put("Crate", bx + 1.3, bz - 0.3, 0.2, 1.05, { colRad: 0.75, colH: 1.4 });
            put("Spikes", bx - 1.2, bz + 0.9, 0.2, 0.9);
          }
          // Braseros de hierro/fuego con base sólida en las 6 zonas
          for (const [fx, fz, sc] of [
            [-14.0, 56.0, 0.95], [-14.0, 70.0, 0.95],
            [6.0,   54.0, 1.0],  [26.0,  54.0, 1.0],
            [56.0,  46.0, 0.95], [56.0,  60.0, 0.95],
            [29.0,  16.0, 0.90], [29.0,  -4.0, 0.90],
            [-14.0, -18.0, 1.0], [8.0,   -18.0, 1.0],
            [-15.0, -36.0, 1.05], [15.0, -36.0, 1.05],
            [-15.0, -60.0, 1.05], [15.0, -60.0, 1.05]
          ]) {
            put("Woodfire", fx, fz, 0, sc);
            crearLlamaYChispas3D(propGroup, fx, getPropY(fx, fz) + 0.25, fz, sc);
          }
        } else if (esHelmProps) {
          // --- NIVEL 4 (ABISMO DE HELM · FASE 22C): FRENTE HORIZONTAL OESTE↔ESTE + REPLIEGUE ESCALONADO ---
          // Dos cofres opcionales: 1) Cofre Grande de Rohan en La Brecha (67, 40), 2) Cofre de Aglarond en Cavernas (-42, 33)
          put("Chest", 67.0,  40.0, -Math.PI / 2, 1.32, { colRad: 0.85, colH: 1.3 });
          put("Chest", -42.0, 33.0, Math.PI / 2,  1.18, { colRad: 0.75, colH: 1.2 });
          // Suministros, barriles y defensas en Calzada, Patio Interior, Brecha y Baluarte
          for (const [bx, bz] of [[-52.0, 60.0], [2.0, 48.0], [24.0, 32.0], [52.0, 32.0], [-36.0, 25.0], [-8.5, -5.0], [8.5, -5.0]]) {
            put("Barrel", bx, bz, 0.35, 1.05, { colRad: 0.7, colH: 1.4 });
            put("Crate", bx + 1.3, bz - 0.3, 0.2, 1.05, { colRad: 0.75, colH: 1.4 });
            put("Spikes", bx - 1.2, bz + 0.9, 0.2, 0.9);
          }
          // Braseros de hierro/fuego con base sólida a lo largo del Adarve, Patio Interior, Baluarte y Plaza del Cuerno
          for (const [fx, fz, sc] of [
            [-18.0, 69.0, 0.95], [6.0,  69.0, 0.95], [34.0, 69.0, 0.95],
            [-4.0,  36.0, 1.0],  [26.0, 36.0, 1.0],
            [56.0,  40.0, 0.95],
            [-9.5,  -8.0, 0.95], [9.5,  -8.0, 0.95],
            [-16.0, -36.0, 1.05], [16.0, -36.0, 1.05],
            [-16.0, -62.0, 1.05], [16.0, -62.0, 1.05]
          ]) {
            put("Woodfire", fx, fz, 0, sc);
            crearLlamaYChispas3D(propGroup, fx, getPropY(fx, fz) + 0.25, fz, sc);
          }
        } else {
          // --- NIVEL 5 (MORDOR · FASE 22D): TRIDENTE VOLCÁNICO SOBRE ISLAS DE BASALTO (0 PROPS SOBRE LAVA) ---
          // Dos cofres opcionales: 1) Cofre Legendario en Bastión de Cirith (-69, 43, y=2.4), 2) Cofre Grande en Fraguas (69, 43, y=0)
          put("Chest", -69.0, 43.0, Math.PI / 2,  1.34, { colRad: 0.85, colH: 1.3 });
          put("Chest", 69.0,  43.0, -Math.PI / 2, 1.30, { colRad: 0.85, colH: 1.3 });
          // Suministros de hierro/madera SOLO sobre islas y puentes sólidos (jamás sobre el mar de lava)
          for (const [bx, bz] of [[-14.0, 68.0], [14.0, 68.0], [-14.0, 34.0], [14.0, 34.0], [-56.0, 34.0], [56.0, 34.0], [-9.0, -12.0], [9.0, -12.0]]) {
            put("Barrel", bx, bz, 0.4, 1.05, { colRad: 0.7, colH: 1.4 });
            put("Crate", bx + 1.3, bz - 0.3, 0.2, 1.05, { colRad: 0.75, colH: 1.4 });
            put("Skull", bx - 1.0, bz + 0.8, 0.7, 1.0);
          }
          // Braseros con base de hierro macizo sobre las islas, puentes y Meseta del Ojo de Sauron
          for (const [fx, fz, sc] of [
            [-12.0, 62.0, 0.95], [12.0, 62.0, 0.95],
            [-16.0, 50.0, 1.0],  [16.0, 50.0, 1.0],
            [-60.0, 52.0, 0.95], [60.0, 52.0, 0.95],
            [-5.5,  21.0, 0.95], [5.5,  21.0, 0.95],
            [-10.0, -15.0, 1.0], [10.0, -15.0, 1.0],
            [-18.0, -36.0, 1.1], [18.0, -36.0, 1.1],
            [-18.0, -68.0, 1.1], [18.0, -68.0, 1.1]
          ]) {
            put("Woodfire", fx, fz, 0, sc);
            crearLlamaYChispas3D(propGroup, fx, getPropY(fx, fz) + 0.25, fz, sc);
          }
        }

        // Todos los niveles reconstruidos desde cero (1..5) omiten las rocas perimetrales sueltas heredadas
        const esArquitecturaLimpia = true;
        const esquinasRocosas = esArquitecturaLimpia ? [] : [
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
          const cRadX = rad * sx * 0.92;
          const cRadZ = rad * sz * 0.92;
          const x1 = to2DX(rx - cRadX), x2 = to2DX(rx + cRadX);
          const y1 = to2DY(rz - cRadZ), y2 = to2DY(rz + cRadZ);
          room.biomeColliders.push({ x: x1, y: y1, w: x2 - x1, h: y2 - y1, h3D: rad * sy + 3.5, baseY: ry - 0.5 });
        };

        for (let i = 0; i < esquinasRocosas.length; i++) {
          const [rx, rz, rad, sx, sy, sz] = esquinasRocosas[i];
          const ry = getTerrainHeight3D(rx, rz);
          propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * sy * 0.32, z: rz, radio: rad, sx, sy, sz, rotY: i * 0.95, semilla: i * 13 + 5 }));
          // Montoncito de escombros menores junto a la base de cada afloramiento
          propGroup.add(crearRocaPBR(bioma, { x: rx + (rx > 0 ? -1.8 : 1.8), y: ry + 0.35, z: rz + (i % 2 === 0 ? 1.4 : -1.4), radio: 0.72, sx: 1.3, sy: 0.55, sz: 1.1, rotY: i * 1.4, semilla: i * 7 + 3 }));
          addRockCollider(rx, rz, rad, sx, sy, sz, ry);
        }

        // En Minas Tirith y Moria se omiten las hileras de rocas PBR perimetrales heredadas
        if (!esArquitecturaLimpia) {
        let rockSeed = 101;
        const pasoSala1 = 3.6;
        const pasoSala2 = 3.8;
        for (const side of [-1, 1]) {
          // Base de muros laterales de Sala 1 (wz = 36..69)
          for (let rz = 36.5; rz <= 68.5; rz += pasoSala1) {
            const rx = side * 22.8;
            const ry = getTerrainHeight3D(rx, rz);
            const rad = 1.35 + ((rockSeed * 17) % 10) * 0.08;
            const syR = 1.15;
            propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * 0.42, z: rz, radio: rad, sx: 1.35, sy: syR, sz: 1.55, rotY: rockSeed * 0.7, semilla: rockSeed++ }));
            addRockCollider(rx, rz, rad, 1.35, syR, 1.55, ry);
          }
          for (let rz = -21.0; rz <= 26.0; rz += pasoSala2) {
            const rx = side * 25.5;
            const ry = getTerrainHeight3D(rx, rz);
            const rad = 1.48 + ((rockSeed * 13) % 10) * 0.09;
            const syR = 1.25;
            propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * 0.44, z: rz, radio: rad, sx: 1.32, sy: syR, sz: 1.6, rotY: rockSeed * 0.9, semilla: rockSeed++ }));
            addRockCollider(rx, rz, rad, 1.32, syR, 1.6, ry);
          }
          for (let rz = -72.0; rz <= -32.0; rz += 6.2) {
            const rx = side * 22.4;
            const ry = getTerrainHeight3D(rx, rz);
            const rad = 1.4 + ((rockSeed * 19) % 10) * 0.08;
            propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * 0.45, z: rz, radio: rad, sx: 1.35, sy: 1.2, sz: 1.5, rotY: rockSeed * 0.8, semilla: rockSeed++ }));
            addRockCollider(rx, rz, rad, 1.35, 1.2, 1.5, ry);
          }
        }
        for (let rx = -20.0; rx <= 20.0; rx += 3.8) {
          const ry = getTerrainHeight3D(rx, 71.5);
          const rad = 1.32 + ((rockSeed * 11) % 10) * 0.07;
          const syR = 1.1;
          propGroup.add(crearRocaPBR(bioma, { x: rx, y: ry + rad * 0.40, z: 71.5, radio: rad, sx: 1.5, sy: syR, sz: 1.2, rotY: rockSeed * 0.6, semilla: rockSeed++ }));
          if (rad >= 0.95) addRockCollider(rx, 71.5, rad, 1.5, syR, 1.2, ry);
          const ryN = getTerrainHeight3D(rx, -74.5);
          propGroup.add(crearRocaPBR(bioma, { x: rx, y: ryN + rad * 0.45, z: -74.5, radio: rad * 1.1, sx: 1.55, sy: 1.2, sz: 1.25, rotY: rockSeed * 1.1, semilla: rockSeed++ }));
          addRockCollider(rx, -74.5, rad * 1.1, 1.55, 1.2, 1.25, ryN);
        }

        // Franjas diferenciadas de camino/gravilla guiando por el eje central
        propGroup.add(crearFranjaCaminoGravilla(bioma, 0.0, 5.8, -24.0, 29.5, 16));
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
      const isWraithEnemy = role === "wraith";
      const isTroll = role === "troll" || role === "brute" || role === "cave_troll";
      const isBerserker = role === "berserker";
      const isBlackGuard = role === "black_guard";
      const isArcher = role === "archer";

      let hp = levelData.orcHp;
      if (isBoss) hp = customHp || levelData.bossHp;
      else if (isTroll) hp = Math.round(levelData.orcHp * 1.36);
      else if (isBlackGuard) hp = Math.round(levelData.orcHp * 1.38);
      else if (isWraithEnemy) hp = Math.round(levelData.orcHp * 1.35);
      else if (isBerserker) hp = Math.round(levelData.orcHp * 1.22);
      else if (isWarg) hp = Math.round(levelData.orcHp * 1.15);
      else if (isArcher) hp = Math.round(levelData.orcHp * 0.86);

      let speed = levelData.orcSpeed * (0.96 + Math.random() * 0.20);
      if (isWarg) speed = levelData.orcSpeed * 3.96;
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

      const radius = role === "balrog" ? 32 : role === "sauron" ? 31 : role === "cave_troll" ? 30 : isTroll ? 25 : (role === "witch_king" || role === "lurtz" || role === "orthanc_specter") ? 23 : (isWraithEnemy || isWarg) ? 21 : (isBlackGuard || isBerserker) ? 19 : 17;
      const damage = role === "sauron" ? Math.round(levelData.orcDamage * 1.72) : role === "balrog" ? Math.round(levelData.orcDamage * 1.56) : role === "cave_troll" ? Math.round(levelData.orcDamage * 1.52) : (role === "witch_king" || role === "lurtz" || role === "orthanc_specter") ? Math.round(levelData.orcDamage * 1.46) : isTroll ? Math.round(levelData.orcDamage * 1.32) : isBlackGuard ? Math.round(levelData.orcDamage * 1.34) : isBerserker ? Math.round(levelData.orcDamage * 1.30) : (isWarg || isWraithEnemy) ? Math.round(levelData.orcDamage * 1.24) : levelData.orcDamage;

      const resolvedGlbKey = glbKey || (
        role === "balrog" ? "ballrog"
        : role === "sauron" ? "sauron"
        : role === "witch_king" ? "rey_brujo"
        : (role === "orthanc_specter" || isWraithEnemy) ? "espectro"
        : role === "lurtz" ? "lurtz"
        : isTroll ? "troll"
        : isBlackGuard ? "capitan_orco"
        : "orco"
      );

      const basePoise = role === "sauron" ? 165 : isBoss ? 135 : (isTroll ? 70 : (isBlackGuard ? 58 : 42));

      return {
        x, y, homeX: x, homeY: y, spawnX: to3DX(x), spawnZ: to3DZ(y), campId, aggroed: false, roomStage: 1,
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
        (orc.role === "balrog" || orc.role === "sauron") ? 1.65 : (orc.role === "troll" || orc.role === "brute" || orc.role === "cave_troll") ? 1.45 : orc.isBoss ? 1.25 : 0.82
      );
      const oy = orc.z !== undefined ? orc.z : obtenerAlturaSuelo(to3DX(orc.x), to3DZ(orc.y), 6.0);
      orc.mesh.position.set(to3DX(orc.x), oy, to3DZ(orc.y));
      entityGroup.add(orc.mesh);
    }


    // Fase 23B · Cuenta TODOS los enemigos regulares vivos del nivel (sin depender de visibilidad por distancia) + pendientes de horda en Helm
    export function contarEnemigosRestantesNivel(room = getCurrentRoom()) {
      if (!room) return 0;
      let vivos = 0;
      if (room.orcs) {
        for (let i = 0; i < room.orcs.length; i++) {
          const o = room.orcs[i];
          if (o && !o.isBoss && o.hp > 0) vivos++;
        }
      }
      if (room.helmSiege && !room.helmSiege.completed) {
        vivos += Math.max(0, room.helmSiege.pendingCount || 0);
      }
      return vivos;
    }

    // Fase 23B · Invoca un Uruk-hai de las oleadas del Muro del Bajo junto al parapeto exterior sobre walkableSurface válida (y=2.5)
    export function spawnUrukOleadaMuro(room, wx, wz, role = "warrior", name = "Uruk-hai Asaltante", glbKey = "uruk_hai", arquetipo = null) {
      if (!room) return null;
      const levelData = getCurrentLevel();
      const safeX = Math.max(-20.5, Math.min(14.5, wx));
      const safeZ = Math.max(64.0, Math.min(73.6, wz));
      const o = spawnEnemyInRoomStage(room, levelData, 1, safeX, safeZ, role, null, name, 40, glbKey, true);
      o.arquetipo = arquetipo;
      o.z = 2.85;
      o.vz = 5.4;
      o.grounded = false;
      o.aggroed = true;
      o._revealed = true;
      o._fromHelmSiege = true;
      o.spawnX = safeX;
      o.spawnZ = 69.0;
      return o;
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
        // Fase 22A · Minas de Moria (Cruz Subterránea: solo enemigos de Moria, >=18m de la hoguera en -49, 44)
        const addM = (wx, wz, role, name, glbKey, arq, camp = 1) => {
          const o = spawnEnemyInRoomStage(room, levelData, 1, wx, wz, role, null, name, camp, glbKey, false);
          o.arquetipo = arq;
          return o;
        };
        // Acceso Este del Vestíbulo hacia Dwarrowdelf (>= 23m de la hoguera inicial)
        addM(-25.5, 41.0, "warrior", "Trasgo de Moria", "orco_moria", null, 1);
        addM(-25.5, 47.0, "warrior", "Trasgo de Moria", "orco_moria", null, 1);
        addM(-20.5, 44.0, "archer",  "Arquero de Moria", "orco_moria", "arquero", 1);
        // Zona 2: Gran Sala de Dwarrowdelf (corazón abierto en cruz)
        addM(-9.0, 38.0, "warrior", "Trasgo de Dwarrowdelf", "orco_moria", null, 2);
        addM(-3.0, 45.0, "warrior", "Escudero de Moria", "orco_moria", "escudero", 2);
        addM(5.0,  49.0, "warrior", "Trasgo de Dwarrowdelf", "orco_moria", null, 2);
        addM(6.0,  36.0, "archer",  "Arquero de Moria", "orco_moria", "arquero", 2);
        // Ala Norte-Oeste: Cámara de Mazarbul (Tumba de Balin, emboscada opcional + Cofre)
        addM(-26.5, 17.0, "warrior", "Escudero de Mazarbul", "orco_moria", "escudero", 3);
        addM(-33.5, 9.5,  "warrior", "Trasgo de Mazarbul", "orco_moria", null, 3);
        addM(-25.5, 9.5,  "warrior", "Trasgo de Mazarbul", "orco_moria", null, 3);
        // Ala Sur-Este: Forja Abandonada de Khazad (Troll de las Cavernas élite opcional + Cofre)
        addM(31.5, 49.0, "troll",   "Troll de las Cavernas", "troll", "bruto", 4);
        addM(25.5, 44.0, "warrior", "Trasgo de la Forja", "orco_moria", null, 4);
        addM(25.5, 54.0, "warrior", "Trasgo de la Forja", "orco_moria", null, 4);
        // Zona 4: Puente de Khazad-dûm (y = 2.5, arqueros al extremo Norte)
        addM(0.0,  -10.0, "warrior", "Escudero del Puente", "orco_moria", "escudero", 5);
        addM(-2.8, -18.5, "archer",  "Arquero de Khazad-dûm", "orco_moria", "arquero", 5);
        addM(2.8,  -18.5, "archer",  "Arquero de Khazad-dûm", "orco_moria", "arquero", 5);
      } else if (levelData.bioma === "isengard") {
        // Fase 22B · Isengard (Semicírculo Industrial en L: solo Uruk-hai / Uruk / Berserker, >=18m de hoguera en -27, 70)
        const addI = (wx, wz, role, name, glbKey, arq, camp = 1) => {
          const o = spawnEnemyInRoomStage(room, levelData, 1, wx, wz, role, null, name, camp, glbKey, false);
          o.arquetipo = arq;
          return o;
        };
        // Zona 1/2 umbral Este de Brecha (>= 21m de la hoguera en -27, 70)
        addI(-6.0, 64.0, "warrior", "Uruk-hai de Vanguardia", "uruk_hai", null, 1);
        addI(-5.0, 58.0, "warrior", "Uruk de Isengard", "uruk", null, 1);
        addI(-1.0, 61.0, "archer",  "Arquero Uruk-hai", "uruk", "arquero", 1);
        // Zona 2: Explanada de las Forjas de Guerra
        addI(10.0, 58.0, "warrior", "Escudero Uruk-hai", "uruk_hai", "escudero", 2);
        addI(18.0, 48.0, "warrior", "Uruk-hai de las Forjas", "uruk_hai", null, 2);
        addI(28.0, 62.0, "warrior", "Uruk de las Forjas", "uruk", null, 2);
        addI(20.0, 40.0, "archer",  "Arquero de la Mano Blanca", "uruk", "arquero", 2);
        // Zona 3: Fosas de Fundición (y = -2.2, opcional) — Berserker Élite + escoltas
        addI(61.0, 53.0, "berserker", "Berserker de las Fosas", "uruk_hai", null, 3);
        addI(55.0, 48.0, "warrior",   "Uruk de Fundición", "uruk", null, 3);
        addI(55.0, 58.0, "warrior",   "Escudero de Fundición", "uruk_hai", "escudero", 3);
        // Zona 4: Dique de la Presa (y = +2.4, ruta elevada táctica)
        addI(29.0, 20.0, "archer",  "Arquero del Dique", "uruk", "arquero", 4);
        addI(28.5, 8.0,  "warrior", "Escudero del Dique", "uruk_hai", "escudero", 4);
        addI(29.0, -4.0, "archer",  "Arquero de la Presa", "uruk", "arquero", 4);
        // Zona 5: Calzada de los Barracones y Maquinaria (y = 0)
        addI(2.0,   18.0, "warrior", "Uruk-hai de Barracones", "uruk_hai", null, 5);
        addI(-10.0, -14.0, "warrior", "Escudero de Orthanc", "uruk_hai", "escudero", 5);
        addI(4.0,   -14.0, "warrior", "Uruk-hai de Orthanc", "uruk_hai", null, 5);
      } else if (levelData.bioma === "minas_tirith") {
        // Fase 20B · Minas Tirith: zona segura >=18m alrededor de la hoguera inicial (0, 71) y spawns 100% despejados de muros/fuente
        const addMT = (wx, wz, role, name, glbKey, arq, camp = 1) => {
          const o = spawnEnemyInRoomStage(room, levelData, 1, wx, wz, role, null, name, camp, glbKey, false);
          o.arquetipo = arq;
          return o;
        };
        // Zona 1/2 entrada Oeste (>= 19.5m de la hoguera inicial) y entrada Este (>= 20m de la hoguera inicial)
        addMT(-14.5, 57.5, "warrior", "Escudero del Asedio", "orco", "escudero", 1);
        addMT(15.0,  57.5, "warrior", "Lancero del Asedio", "orco", "lancero", 1);
        addMT(15.5,  52.0, "archer",  "Arquero de Mordor", "orco", "arquero", 1);
        // Zona 2: Callejuela de los Artesanos (Ruta Oeste despejada de fachadas y barricadas + Plazoleta lateral con Cofre)
        addMT(-14.8, 47.0, "warrior", "Escudero de la Callejuela", "orco", "escudero", 2);
        addMT(-15.0, 35.5, "warrior", "Emboscador de Mordor", "orco", null, 2);
        addMT(-26.5, 43.0, "warrior", "Lancero de la Plazoleta", "orco", "lancero", 2);
        // Zona 3: Adarve de la Muralla Exterior (Ruta Este panorámica, despejada del trebuchet en x=18..21.6, z=41.8..46.2)
        addMT(14.5, 48.0, "archer",  "Arquero del Adarve", "orco", "arquero", 3);
        addMT(13.5, 39.5, "warrior", "Escudero de la Muralla", "orco", "escudero", 3);
        addMT(15.0, 32.5, "archer",  "Arquero de la Muralla", "orco", "arquero", 3);
        // Zona 4: Plaza de la Fuente y los Cuarteles (despejados de la fuente [-4.3..4.3, 13.7..22.3] y de la hoguera en 0, 9.5)
        addMT(-11.5, 20.5, "warrior", "Escudero de los Cuarteles", "orco", "escudero", 4);
        addMT(11.5,  21.0, "warrior", "Lancero de los Cuarteles", "orco", "lancero", 4);
        addMT(11.0,  14.5, "black_guard", "Capitán de Asedio", "capitan_orco", null, 4);
        // Zona 5: Atalaya del Baluarte (Mirador elevado opcional y=2.6) — Troll élite + Capitán
        addMT(-42.0, 15.0, "troll", "Troll de la Atalaya", "troll", "bruto", 5);
        addMT(-45.5, 19.0, "black_guard", "Capitán del Baluarte", "capitan_orco", null, 5);
        // Zona 6: Gran Avenida Escalonada (Descansillo intermedio y=2.2)
        addMT(-4.5, -12.0, "warrior", "Escudero de la Avenida", "orco", "escudero", 6);
        addMT(4.5,  -13.5, "warrior", "Lancero de la Avenida", "orco", "lancero", 6);
        addMT(0.0,  -16.0, "archer",  "Arquero de la Ciudadela", "orco", "arquero", 6);
      } else if (levelData.bioma === "helm") {
        // Fase 22C · Abismo de Helm (8 zonas: solo Uruk-hai asaltantes, arqueros, escuderos y Berserker en la Brecha; >=18m de ambas hogueras)
        const addH = (wx, wz, role, name, glbKey, arq, camp = 1) => {
          const o = spawnEnemyInRoomStage(room, levelData, 1, wx, wz, role, null, name, camp, glbKey, false);
          o.arquetipo = arq;
          return o;
        };
        // Zona 2: Adarve del Muro del Bajo: Tramo Oeste (y = 2.5, >= 28m de hoguera inicial en -58, 69)
        addH(-22.0, 68.0, "warrior", "Uruk-hai Asaltante", "uruk_hai", null, 1);
        addH(-10.0, 70.0, "warrior", "Escudero Uruk-hai", "uruk_hai", "escudero", 1);
        addH(2.0,   68.0, "archer",  "Arquero del Muro", "uruk", "arquero", 1);
        addH(10.0,  71.0, "warrior", "Uruk-hai del Muro", "uruk", null, 1);
        // Zona 3: Adarve del Muro del Bajo: Sector de la Brecha (y = 2.5)
        addH(26.0, 68.5, "warrior", "Escudero de la Brecha", "uruk_hai", "escudero", 2);
        addH(38.0, 70.0, "warrior", "Uruk-hai de Asalto", "uruk_hai", null, 2);
        addH(48.0, 68.5, "archer",  "Ballestero Uruk-hai", "uruk", "arquero", 2);
        // Zona 4: La Brecha y la Alcantarilla (y = 0, ala opcional de alto riesgo — Berserker Élite + 2 escuderos)
        addH(58.0, 40.0, "berserker", "Berserker de la Brecha", "uruk_hai", null, 3);
        addH(52.0, 44.0, "warrior",   "Escudero de la Brecha", "uruk_hai", "escudero", 3);
        addH(52.0, 35.0, "warrior",   "Escudero de la Alcantarilla", "uruk_hai", "escudero", 3);
        // Zona 5: Patio Interior del Abismo (y = 0, >= 22m de hoguera de Cavernas en -32, 33)
        addH(8.0,  42.0, "warrior", "Uruk-hai del Patio", "uruk_hai", null, 4);
        addH(18.0, 34.0, "warrior", "Escudero del Patio", "uruk_hai", "escudero", 4);
        addH(28.0, 26.0, "warrior", "Uruk-hai de Asalto", "uruk", null, 4);
        addH(12.0, 24.0, "archer",  "Arquero del Patio", "uruk", "arquero", 4);
        // Zona 7: Rampa y Baluarte de Cuernavilla (descansillo y = 1.75 — muro de escudos + arqueros en altura)
        addH(-4.5, -3.0,  "warrior", "Escudero de Cuernavilla", "uruk_hai", "escudero", 5);
        addH(4.5,  -3.0,  "warrior", "Escudero de Cuernavilla", "uruk_hai", "escudero", 5);
        addH(0.0,  -10.0, "archer",  "Arquero de Cuernavilla", "uruk", "arquero", 5);
        addH(-5.0, -11.0, "warrior", "Uruk-hai de Cuernavilla", "uruk_hai", null, 5);
      } else {
        // Fase 22D · Nivel 5: Mordor (Tridente Volcánico de 9 zonas — Orcos, Arqueros Negros, Escuderos, Capitanes Orcos de Mordor y Olog-hai; >=18m de ambas hogueras)
        const addMD = (wx, wz, role, name, glbKey, arq, camp = 1) => {
          const o = spawnEnemyInRoomStage(room, levelData, 1, wx, wz, role, null, name, camp, glbKey, false);
          o.arquetipo = arq;
          return o;
        };
        // Zona 2: Isla Central de Gorgoroth (>= 22m de hoguera inicial en 0, 71 y >= 26m de Baluarte en 0, 8)
        addMD(-9.0, 49.0, "warrior", "Escudero de Gorgoroth", "orco", "escudero", 1);
        addMD(9.0,  49.0, "warrior", "Lancero de Gorgoroth", "orco", "lancero", 1);
        addMD(0.0,  43.0, "black_guard", "Capitán de Gorgoroth", "capitan_orco", null, 1);
        addMD(-10.0, 36.0, "archer", "Arquero Negro de Mordor", "orco", "arquero", 1);
        // Zona 3: Puente de las Cadenas (Brazo Oeste)
        addMD(-30.0, 43.0, "warrior", "Escudero de las Cadenas", "orco", "escudero", 2);
        addMD(-37.0, 43.0, "archer",  "Arquero de las Cadenas", "orco", "arquero", 2);
        // Zona 4: Bastión de Cirith (Ala Oeste elevada y = 2.4 — Capitán Orco + 2 Escuderos Pesados)
        addMD(-60.0, 43.0, "black_guard", "Capitán Orco de Cirith", "capitan_orco", null, 3);
        addMD(-55.0, 38.0, "warrior",     "Guardia Escudero de Cirith", "orco", "escudero", 3);
        addMD(-55.0, 48.0, "warrior",     "Guardia Escudero de Cirith", "orco", "escudero", 3);
        // Zona 5: Pasarela de la Escoria (Brazo Este)
        addMD(32.0, 43.0, "warrior", "Escudero de la Escoria", "orco", "escudero", 4);
        addMD(40.0, 43.0, "archer",  "Arquero de la Escoria", "orco", "arquero", 4);
        // Zona 6: Fraguas y Armería de Barad-dûr (Ala Este — Olog-hai Élite + 2 guardias)
        addMD(60.0, 43.0, "troll",   "Olog-hai de Barad-dûr", "troll", "bruto", 5);
        addMD(54.0, 37.0, "warrior", "Orco de las Fraguas", "orco", "lancero", 5);
        addMD(54.0, 49.0, "warrior", "Escudero de las Fraguas", "orco", "escudero", 5);
        // Zona 8: Escalera de Barad-dûr (descansillo y = 2.25 — Guardia Negra + Capitán Orco, >= 20m de hoguera Baluarte en 0, 8)
        addMD(-5.0, -10.5, "warrior",     "Escudero de la Guardia Negra", "orco", "escudero", 6);
        addMD(5.0,  -10.5, "warrior",     "Escudero de la Guardia Negra", "orco", "escudero", 6);
        addMD(0.0,  -14.5, "black_guard", "Capitán de la Guardia Negra", "capitan_orco", null, 6);
        addMD(0.0,  -17.0, "archer",      "Arquero de Barad-dûr", "orco", "arquero", 6);
      }
    }

    export function spawnSala2Enemies(room, levelData, spawnMeshNow = true) {
      // Patrullas de las zonas avanzadas del distrito (se generan abiertas desde el inicio y duermen >32m)
      if (room.room2Spawned) return;
      room.room2Spawned = true;
      if (levelData.bioma === "minas_tirith" || levelData.bioma === "moria" || levelData.bioma === "isengard" || levelData.bioma === "helm" || levelData.bioma === "mordor") return; // Todos los niveles generan sus zonas en spawnSala1Enemies
      const add2 = (wx, wz, role, name = null, campId = 2, glbKey = null) =>
        spawnEnemyInRoomStage(room, levelData, 2, wx, wz, role, null, name, campId, glbKey, spawnMeshNow);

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
      state.bossPhase2Subtitle = "";
      state.bossPhase2SubTimer = 0;
      aragorn.hp = aragorn.maxHp;
      aragorn.stamina = aragorn.maxStamina;
      aragorn.flasks = aragorn.maxFlasks;
      const miTokenCarga = ++state.tokenCargaNivel;
      state.nivelCargandoGPU = true;

      // Carga en paralelo (Promise.all) TODOS los modelos de enemigos/armas/jefe del nivel actual para que NINGÚN enemigo caiga en primitivas
      const { bossGlb } = obtenerConfigBossNivel(levelData);
      const extrasNivel = levelData.bioma === "minas_tirith"
        ? ["orco", "capitan_orco", "troll"]
        : (levelData.bioma === "moria" ? ["orco_moria", "troll"]
          : (levelData.bioma === "isengard" ? ["uruk", "uruk_hai"]
            : (levelData.bioma === "helm" ? ["uruk", "uruk_hai", "troll"]
              : ["orco", "capitan_orco", "troll"])));
      const promesaModelos = Promise.all([
        gestionarModelosBajoDemandaNivel(levelData.id, state.companion ? state.companion.id : null),
        asegurarModeloPersonajeCargado(bossGlb),
        ...extrasNivel.map((k) => asegurarModeloPersonajeCargado(k))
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
        // Fase 9C + 18B + 22A + 22B + 22C · Barriles explosivos en zonas despejadas
        explosives: esMinasTirith ? [
          { x: to2DX(-7.0),  y: to2DY(66.0),  y3D: 0,   exploded: false, mesh: null },
          { x: to2DX(-14.5), y: to2DY(42.0),  y3D: 0,   exploded: false, mesh: null },
          { x: to2DX(15.0),  y: to2DY(44.0),  y3D: 0,   exploded: false, mesh: null },
          { x: to2DX(4.5),   y: to2DY(-13.0), y3D: 2.2, exploded: false, mesh: null }
        ] : (esMoria ? [
          { x: to2DX(-6.0), y: to2DY(49.5),  y3D: 0,   exploded: false, mesh: null },
          { x: to2DX(28.0), y: to2DY(49.0),  y3D: 0,   exploded: false, mesh: null },
          { x: to2DX(0.0),  y: to2DY(-14.0), y3D: 2.5, exploded: false, mesh: null }
        ] : (esIsengard ? [
          { x: to2DX(14.0), y: to2DY(52.0),  y3D: 0,    exploded: false, mesh: null },
          { x: to2DX(58.0), y: to2DY(53.0),  y3D: -2.2, exploded: false, mesh: null },
          { x: to2DX(-2.0), y: to2DY(-12.0), y3D: 0,    exploded: false, mesh: null }
        ] : (esHelm ? [
          { x: to2DX(32.0), y: to2DY(69.0),  y3D: 2.5,  exploded: false, mesh: null },
          { x: to2DX(56.0), y: to2DY(45.0),  y3D: 0,    exploded: false, mesh: null },
          { x: to2DX(16.0), y: to2DY(38.0),  y3D: 0,    exploded: false, mesh: null },
          { x: to2DX(0.0),  y: to2DY(-5.0),  y3D: 1.75, exploded: false, mesh: null }
        ] : [
          { x: to2DX(0.0),   y: to2DY(49.0),  y3D: 0,    exploded: false, mesh: null },
          { x: to2DX(35.0),  y: to2DY(43.0),  y3D: 0,    exploded: false, mesh: null },
          { x: to2DX(58.0),  y: to2DY(48.0),  y3D: 0,    exploded: false, mesh: null },
          { x: to2DX(0.0),   y: to2DY(-12.5), y3D: 2.25, exploded: false, mesh: null }
        ]))),
        visitedZones: {},
        visitedZones3D: {},
        // Fase 22D · Cero rejas/atajos bloqueados en todos los niveles (solo Puerta de Niebla del Jefe)
        shortcuts: [],
        orcs: [], pickups: [],
        // Fase 18B + 22A-22D + 23D · Progresión abierta 100% ida y vuelta (room1Cleared=false evita activar la antigua barrera trasera en wz=30.4)
        currentStage: 2,
        room1Cleared: false,
        room2RearLocked: false,
        room2Spawned: false,
        shortcutOpened: false,
        bossSpawned: false,
        // Hoguera inicial + Hoguera intermedia (Baluarte de Ceniza en Mordor) + Cofres opcionales
        shrinePos: { x: to2DX(esMoria ? -49.0 : (esIsengard ? -27.0 : (esHelm ? -58.0 : 0))), y: to2DY(esMoria ? 44.0 : (esIsengard ? 70.0 : (esHelm ? 69.0 : 71.0))) },
        shrineUsed: false,
        midGracePos: { x: to2DX(esIsengard ? -8.0 : (esHelm ? -32.0 : 0.0)), y: to2DY(esMoria ? 11.0 : (esIsengard ? -4.0 : (esHelm ? 33.0 : (esMinasTirith ? 9.5 : 8.0)))) },
        midGraceActivated: false,
        extraChests: esMinasTirith ? [
          { x: to2DX(-31.0), y: to2DY(43.0), opened: false, tier: "normal" },
          { x: to2DX(-49.0), y: to2DY(15.0), opened: false, tier: "grande" }
        ] : (esMoria ? [
          { x: to2DX(-38.0), y: to2DY(13.0), opened: false, tier: "normal" },
          { x: to2DX(40.0),  y: to2DY(49.0), opened: false, tier: "grande" }
        ] : (esIsengard ? [
          { x: to2DX(70.0),  y: to2DY(53.0), opened: false, tier: "grande" },
          { x: to2DX(-20.0), y: to2DY(4.0),  opened: false, tier: "normal" }
        ] : (esHelm ? [
          { x: to2DX(67.0),  y: to2DY(40.0), opened: false, tier: "grande" },
          { x: to2DX(-42.0), y: to2DY(33.0), opened: false, tier: "normal" }
        ] : [
          { x: to2DX(-69.0), y: to2DY(43.0), opened: false, tier: "legendario" },
          { x: to2DX(69.0),  y: to2DY(43.0), opened: false, tier: "grande" }
        ]))),
        optionalChestPos: {
          x: to2DX(esMinasTirith ? -31.0 : (esMoria ? -38.0 : (esIsengard ? 70.0 : (esHelm ? 67.0 : -69.0)))),
          y: to2DY(esMinasTirith ? 43.0 : (esMoria ? 13.0 : (esIsengard ? 53.0 : (esHelm ? 40.0 : 43.0))))
        },
        optionalChestOpened: false,
        // Puerta de Niebla del Jefe centrada en eje Z (0, -26) en todos los niveles
        fogGatePos: { x: to2DX(0.0), y: to2DY(-26.0) },
        fogGateCrossed: false,
        fogGateLocked: false,
        room2Cleared: false,
        fogSealOpened: false,
        bossDefeated: false,
        // Fase 23B · Estado del evento cinematográfico de horda en el Muro del Bajo (Nivel 4 - Abismo de Helm)
        helmSiege: esHelm ? {
          phase: "idle", // "idle" | "intro_cine" | "combat" | "outro_cine" | "done"
          wave: 0,
          spawnQueue: [],
          spawnTimer: 0,
          pendingCount: 16, // Oleada 1 (4) + Oleada 2 (5+1) + Oleada 3 (5+1)
          completed: false
        } : null,
        bossMarkerPos: { x: to2DX(0.0), y: to2DY(esMoria ? -48.0 : (esIsengard ? -49.0 : (esMordor ? -53.0 : -50.0))) },
        // Nueva Gracia / Portal dorado en el suelo de la Arena al derrotar al Jefe
        portalPos: { x: to2DX(0.0), y: to2DY(esMoria ? -58.0 : (esIsengard ? -59.0 : (esMordor ? -64.0 : -60.0))) },
        portalActive: false, portalDelay: 0,
        campCenters: [
          { x: to2DX(esMoria ? -45.0 : (esIsengard ? -27.0 : (esHelm ? -58.0 : 0.0))), y: to2DY(esMoria ? 44.0 : (esIsengard ? 66.0 : (esHelm ? 69.0 : 68.0))), label: esMordor ? "Umbral de la Puerta Negra" : (esHelm ? "Calzada de Cuernavilla" : (esMoria ? "Vestíbulo de Durin" : (esIsengard ? "Brecha de la Muralla" : "Puerta del Primer Círculo"))) },
          { x: to2DX(esIsengard ? 16.0 : (esHelm ? 12.0 : 0.0)), y: to2DY(esMoria ? 44.0 : (esIsengard ? 54.0 : (esHelm ? 36.0 : (esMordor ? 43.0 : 16.0)))), label: esMordor ? "Isla Central de Gorgoroth" : (esHelm ? "Patio Interior del Abismo" : (esMoria ? "Gran Sala de Dwarrowdelf" : (esIsengard ? "Explanada de las Forjas" : "Plaza de la Fuente"))) },
          { x: to2DX(0.0), y: to2DY(esMoria ? -48.0 : (esIsengard ? -49.0 : (esMordor ? -53.0 : -50.0))), label: esMordor ? "Meseta del Ojo de Sauron" : (esHelm ? "Plaza del Cuerno" : (esMoria ? "Abismo de Udûn" : (esIsengard ? "Anillo de Orthanc" : "Plaza de la Ciudadela"))) }
        ]
      };
      // Genera todas las patrullas del distrito abierto (duermen automáticamente a >32m para mantener 60 FPS)
      spawnSala1Enemies(room, levelData);
      spawnSala2Enemies(room, levelData, false);
      for (const o of room.orcs) resolveObstacles(o, room);

      state.dungeon = { "0,0": room };
      state.currentRoomKey = "0,0";

      // Comienza junto al Punto de Gracia inicial con la cámara alineada limpiamente tras la espalda de Aragorn hacia el recorrido
      const startWX = esMoria ? -55.0 : (esIsengard ? -27.0 : (esHelm ? -64.0 : 0));
      const startWZ = esMoria ? 44.0 : (esIsengard ? 75.5 : (esHelm ? 69.0 : 76.0));
      aragorn.x = to2DX(startWX);
      aragorn.y = to2DY(startWZ);
      const startH = obtenerAlturaSuelo(startWX, startWZ, 0, room);
      state.lockedTarget = null;
      const startYaw = (esMoria || esHelm) ? (Math.PI / 2) : (esIsengard ? (Math.PI * 0.42) : 0);
      camState.yaw = startYaw;
      camState.targetYaw = startYaw;
      camState.pitch = 0.28;
      camState.targetPitch = 0.28;
      camState.zSmooth = startH;
      aragorn.z = startH;
      aragorn.vz = 0;
      aragorn.grounded = true;
      aragorn.groundZ = startH;
      aragorn.jumpsLeft = 1;
      aragorn.turnLean = 0;
      aragorn.aimAngle = startYaw - Math.PI / 2;
      const initFwdX = Math.sin(startYaw), initFwdZ = -Math.cos(startYaw);
      camState.curPos.set(startWX - initFwdX * 9.2, startH + 4.4, startWZ - initFwdZ * 9.2);
      camState.curLook.set(startWX + initFwdX * 6.0, startH + 2.0, startWZ + initFwdZ * 6.0);
      if (state.companion) { state.companion.x = aragorn.x - 45; state.companion.y = aragorn.y + 24; }
      state.bossUiLastBossRef = null;
      state.bossUiComboDmg = 0;
      state.bossUiComboTimer = 0;
      state.bossPhase2Subtitle = "";
      state.bossPhase2SubTimer = 0;
      state.helmCinematic = null;
      effects.length = 0;

      limpiarFuegosActivos();
      cargarBioma(levelData);
      aplicarMaterialesPBRAlEscenario(levelData.bioma, grupoEscenario);
      aplicarAtmosferaEpicaNivel(levelData.bioma);
      decorarNivelConProps3D(room, levelData, miTokenCarga);
      // Fase 20B · Valida que ningún enemigo spawnee dentro o a <1.5m de un biomeCollider ni a <18m de la hoguera inicial en Minas Tirith
      {
        const margin2D = 37.5; // 1.5m (25u = 1m)
        const bCols = room.biomeColliders || [];
        for (const o of room.orcs) {
          if (o.isBoss) continue;
          if (room.shrinePos) {
            const dS = Math.hypot(o.x - room.shrinePos.x, o.y - room.shrinePos.y);
            if (dS < 450) { // < 18m de la Hoguera Inicial
              const ang = Math.atan2(o.y - room.shrinePos.y, o.x - room.shrinePos.x);
              o.x = room.shrinePos.x + Math.cos(ang) * 465;
              o.y = room.shrinePos.y + Math.sin(ang) * 465;
            }
          }
          if ((esHelm || esMordor) && room.midGracePos) {
            const dM = Math.hypot(o.x - room.midGracePos.x, o.y - room.midGracePos.y);
            if (dM < 450) { // < 18m de la hoguera intermedia segura (Cavernas Centelleantes / Baluarte de Ceniza)
              const ang = Math.atan2(o.y - room.midGracePos.y, o.x - room.midGracePos.x);
              o.x = room.midGracePos.x + Math.cos(ang) * 465;
              o.y = room.midGracePos.y + Math.sin(ang) * 465;
            }
          }
          for (let pass = 0; pass < 4; pass++) {
            for (let ci = 0; ci < bCols.length; ci++) {
              const c = bCols[ci];
              if (!c || c.disabled) continue;
              const topY = (c.baseY || 0) + (c.h3D !== undefined ? c.h3D : 6.0);
              if ((o.z || 0) >= topY - 0.3) continue;
              const minX = Math.min(c.x, c.x + c.w), maxX = Math.max(c.x, c.x + c.w);
              const minY = Math.min(c.y, c.y + c.h), maxY = Math.max(c.y, c.y + c.h);
              const cx = Math.max(minX, Math.min(o.x, maxX));
              const cy = Math.max(minY, Math.min(o.y, maxY));
              const dx = o.x - cx, dy = o.y - cy;
              const d = Math.hypot(dx, dy);
              if (d < margin2D) {
                if (d > 1e-4) {
                  o.x += (dx / d) * (margin2D - d + 2);
                  o.y += (dy / d) * (margin2D - d + 2);
                } else {
                  const dL = Math.abs(o.x - minX), dR = Math.abs(maxX - o.x);
                  const dT = Math.abs(o.y - minY), dB = Math.abs(maxY - o.y);
                  const m = Math.min(dL, dR, dT, dB);
                  if (m === dL) o.x = minX - margin2D - 2;
                  else if (m === dR) o.x = maxX + margin2D + 2;
                  else if (m === dT) o.y = minY - margin2D - 2;
                  else o.y = maxY + margin2D + 2;
                }
              }
            }
          }
          resolveObstacles(o, room);
          o.z = obtenerAlturaSuelo(to3DX(o.x), to3DZ(o.y), o.z || 6.0, room);
          o.homeX = o.x;
          o.homeY = o.y;
          o.spawnX = to3DX(o.x);
          o.spawnZ = to3DZ(o.y);
        }
      }
      syncRoomEntities3D();

      // Fase 25A · Precarga obligatoria en TODOS los niveles: espera a que TODAS las skins/modelos de enemigos, compañero y jefe estén listos antes de devolver el control
      const timeoutSeguridad = new Promise((resolve) => setTimeout(resolve, 16000));
      Promise.race([promesaModelos, timeoutSeguridad]).finally(() => {
        if (miTokenCarga !== state.tokenCargaNivel) return;
        syncRoomEntities3D();
        calentarEscenaYShadersGPU(room, levelData);
        state.nivelCargandoGPU = false;
        state.lastTime = 0;
        showBanner(
          `Nivel ${levelData.id}: ${levelData.name}`,
          `Explora el distrito y ábrete paso hasta la Puerta de Niebla`,
          3.2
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
      state.bossPhase2Subtitle = "";
      state.bossPhase2SubTimer = 0;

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
      const cpYaw = (state.activeBiomeType === "moria" || state.activeBiomeType === "helm") && to3DZ(cp.y) > 40 ? (Math.PI / 2) : 0;
      aragorn.aimAngle = cpYaw - Math.PI / 2;
      camState.yaw = cpYaw;
      camState.targetYaw = cpYaw;
      camState.pitch = 0.28;
      camState.targetPitch = 0.28;
      camState.zSmooth = cpH;
      const cpFwdX = Math.sin(cpYaw), cpFwdZ = -Math.cos(cpYaw);
      camState.curPos.set(to3DX(aragorn.x) - cpFwdX * 9.2, cpH + 4.4, to3DZ(aragorn.y) - cpFwdZ * 9.2);
      camState.curLook.set(to3DX(aragorn.x) + cpFwdX * 6.0, cpH + 2.0, to3DZ(aragorn.y) + cpFwdZ * 6.0);

      // Fase 23B · Si muere antes de completar el Asalto al Muro del Bajo, reinicia limpiamente el evento y quita barreras
      if (room.helmSiege && !room.helmSiege.completed) {
        room.helmSiege.phase = "idle";
        room.helmSiege.wave = 0;
        room.helmSiege.spawnQueue = [];
        room.helmSiege.spawnTimer = 0;
        room.helmSiege.pendingCount = 16;
        state.helmCinematic = null;
        activarBarrerasMuroDelBajo(room, false);
        for (let i = room.orcs.length - 1; i >= 0; i--) {
          if (room.orcs[i]._fromHelmSiege) {
            if (room.orcs[i].mesh) {
              entityGroup.remove(room.orcs[i].mesh);
              disposeObjeto3D(room.orcs[i].mesh);
            }
            room.orcs.splice(i, 1);
          }
        }
      }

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
      room.room2Cleared = false;
      room.fogSealOpened = false;
      actualizarVisualPuertaSala3(room);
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
      state.bossPhase2Subtitle = "";
      state.bossPhase2SubTimer = 0;
      particles.length = 0;
      state.roomTransitionAlpha = 0.5;

      cargarBioma(getCurrentLevel());
      for (const o of room.orcs) resolveObstacles(o, room);
      syncRoomEntities3D();
      if (next.type === "shrine" && !next.shrineUsed) showBanner("Sitio de Gracia · Athelas", "Acércate a la luz dorada para curarte y recargar tus Frascos", 2.6);
      else if (next.type === "boss" && !next.cleared) showBanner(getCurrentLevel().bossName, "¡Fija objetivo con F/Tab y derrota al Jefe!", 2.8);
    }

