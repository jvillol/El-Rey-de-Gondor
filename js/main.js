import { state } from "./estado.js";
import { renderer, scene, camera } from "./escena.js";
import { generateDungeon } from "./niveles.js";
import { pollXboxGamepad } from "./controles.js";
import {
  updateAragorn, updateCompanion, updateProjectiles,
  updateOrcs, updateBossHazards, updatePickupsAndFx
} from "./combate.js";
import { actualizarCinematicaMuroHelm } from "./iaEnemigos.js";
import { sync3DScene } from "./render3d.js";
import { rebloquearPunteroCamara } from "./camara.js";
import { drawHUD } from "./hud.js";

// Fase 18A · Estado inicial TITLE (congela IA y combate hasta completar precarga y pulsar COMENZAR AVENTURA)
state.gameState = "TITLE";
state.titleLoadProgress = 0.08;
state.titleReady = false;
state.graphicsQuality = "high";

// Al hacer clic en una carta de mejora, tienda, inicio o pausa (transición menu -> playing), re-bloquea el puntero en el mismo gesto
if (typeof window !== "undefined") {
  let _estadoAntesDelClic = null;
  const capturarEstado = () => { _estadoAntesDelClic = state.gameState; };
  const reactivarSiVolvioAJugar = () => {
    if (
      (_estadoAntesDelClic === "levelup" || _estadoAntesDelClic === "shop" || _estadoAntesDelClic === "TITLE" || _estadoAntesDelClic === "PAUSED") &&
      state.gameState === "playing"
    ) {
      rebloquearPunteroCamara();
    }
    _estadoAntesDelClic = null;
  };
  window.addEventListener("mousedown", capturarEstado, true);
  window.addEventListener("mousedown", reactivarSiVolvioAJugar, false);
  window.addEventListener("click", reactivarSiVolvioAJugar, false);
}

let fpsFrameAcc = 0;
let fpsTimeAcc = 0;

function gameLoop(ts) {
  const rawDt = state.lastTime > 0 ? (ts - state.lastTime) / 1000 : 0.016;
  const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
  state.lastTime = ts;

  if (rawDt > 0 && rawDt < 1.0) {
    fpsFrameAcc += 1;
    fpsTimeAcc += rawDt;
    if (fpsTimeAcc >= 0.35) {
      state.currentFps = Math.round(fpsFrameAcc / fpsTimeAcc);
      fpsFrameAcc = 0;
      fpsTimeAcc = 0;
    }
  }

  // Avance real de barra de precarga en la pantalla de título hasta que generateDungeon() finalice GPU + modelos
  if (state.gameState === "TITLE") {
    if (state.nivelCargandoGPU) {
      state.titleLoadProgress = Math.min(0.92, (state.titleLoadProgress || 0.08) + dt * 0.42);
      state.titleReady = false;
    } else {
      state.titleLoadProgress = 1.0;
      state.titleReady = true;
    }
  }

  const esPausa = state.gameState === "PAUSED";
  const esTitulo = state.gameState === "TITLE";
  if (!esPausa) state.worldTime += dt;

  // Fase 9B · Hitstop (micro-pausa de impacto): congela física y animaciones manteniendo cámara/sacudida y render
  const enHitstop = (state.hitstopTimer || 0) > 0;
  if (enHitstop && !esPausa) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
  }

  const esCinematica = Boolean(state.helmCinematic && state.helmCinematic.active);
  if (!enHitstop) {
    pollXboxGamepad(dt);

    if (esCinematica) {
      actualizarCinematicaMuroHelm(dt);
    } else if (!state.nivelCargandoGPU && state.gameState === "playing") {
      updateAragorn(dt);
      updateCompanion(dt);
      updateProjectiles(dt);
      updateOrcs(dt);
      updateBossHazards(dt);
    }
  }
  if (!enHitstop && !esPausa && !esTitulo && !esCinematica && !state.nivelCargandoGPU) updatePickupsAndFx(dt);

  sync3DScene((enHitstop || esPausa || state.nivelCargandoGPU) ? 0 : dt);
  renderer.render(scene, camera);
  drawHUD();

  requestAnimationFrame(gameLoop);
}

generateDungeon(0);
requestAnimationFrame((ts) => { state.lastTime = ts; gameLoop(ts); });
