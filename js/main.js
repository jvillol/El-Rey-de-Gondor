import { state } from "./estado.js";
import { renderer, scene, camera } from "./escena.js";
import { generateDungeon } from "./niveles.js";
import { pollXboxGamepad } from "./controles.js";
import {
  updateAragorn, updateCompanion, updateProjectiles,
  updateOrcs, updateBossHazards, updatePickupsAndFx
} from "./combate.js";
import { sync3DScene } from "./render3d.js";
import { rebloquearPunteroCamara } from "./camara.js";
import { drawHUD } from "./hud.js";

// Al hacer clic en una carta de mejora o cerrar la tienda (transición menu -> playing), re-bloquea el puntero en el mismo gesto
if (typeof window !== "undefined") {
  let _estadoAntesDelClic = null;
  const capturarEstado = () => { _estadoAntesDelClic = state.gameState; };
  const reactivarSiVolvioAJugar = () => {
    if ((_estadoAntesDelClic === "levelup" || _estadoAntesDelClic === "shop") && state.gameState === "playing") {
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
  state.worldTime += dt;

  if (rawDt > 0 && rawDt < 1.0) {
    fpsFrameAcc += 1;
    fpsTimeAcc += rawDt;
    if (fpsTimeAcc >= 0.35) {
      state.currentFps = Math.round(fpsFrameAcc / fpsTimeAcc);
      fpsFrameAcc = 0;
      fpsTimeAcc = 0;
    }
  }

  if (!state.nivelCargandoGPU) {
    pollXboxGamepad(dt);

    if (state.gameState === "playing") {
      updateAragorn(dt);
      updateCompanion(dt);
      updateProjectiles(dt);
      updateOrcs(dt);
      updateBossHazards(dt);
    }
  }
  updatePickupsAndFx(dt);

  sync3DScene(dt);
  renderer.render(scene, camera);
  drawHUD();

  requestAnimationFrame(gameLoop);
}

generateDungeon(0);
requestAnimationFrame((ts) => { state.lastTime = ts; gameLoop(ts); });
