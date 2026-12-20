# El Rey de Gondor — Core Map

- 3D third-person action RPG web game (no build step; served statically / GitHub Pages).
- Entrypoint: `index.html` (39 lines — importmap to Three.js `0.160.0`, dual canvas `#glCanvas` + `#hudCanvas`, loads `./js/main.js`).
- Styling: `styles.css`.
- Modules in `js/` (strict acyclic DAG, from lowest to highest layer):
  - `js/datos.js` — `AJUSTES_MODELOS` (scales, Y offsets, rotations, weapon bindings), `CONFIG`, `NIVELES` / `LEVELS` (5 levels: Moria, Isengard, Minas Tirith, Helm's Deep, Mordor), `SHOP_COMPANIONS`, `SHOP_SUPPLIES`, `UPGRADE_POOL`.
  - `js/materiales.js` — procedural `<canvas>` PBR texture sets, `makeMat`, `addBox`/`addCyl`/`addSphere`, shared character/biome materials.
  - `js/modelosLoader.js` — `GLTFLoader`/`FBXLoader`/`SkeletonUtils` asset manager, per-level parallel preload + persistent cache, `acoplarArma`, `cargarAragornUnicoFBX`, `gestionarModelosBajoDemandaNivel`, `conectarModeloGLBConRespaldo`, `contactShadow*`, `disposeObjeto3D`.
  - `js/modelosProcedurales.js` — procedural fallback 3D rigs (`createAragorn3D`, `createCompanion3D`, `createEnemy3D`, `createBrego3D`, `modeloCaballoGLTF`, `activeHorseContainers`).
  - `js/estado.js` — centralized mutable `state` object, `aragorn`, `mouse`, `keys`, `gpState`, entity/FX arrays, stat getters, `applyUpgrade`, `openLevelUpMenu`, `chooseLevelUp`, `circleRectCollision`, `resolveObstacles`.
  - `js/escena.js` — `renderer`, `scene`, `camera`, `camState`, lights, sky dome, ambient motes, terrain height math (`getTerrainHeight3D`/`2D`), `grupoEscenario`/`entityGroup`/`fxGroup`, `aragornMesh`, `project3DToScreen`, shared ground textures.
  - `js/pools.js` — reusable object pools (particles, ripples, projectiles, arrows, shockwaves, boss AoEs), pickups, floating text, `limpiarEntidadesYEfectosConDispose`, Souls victory chord.
  - `js/biomas.js` — `cargarBioma`, `buildRoom3D`, `vaciarGrupoEscenario`, `actualizarVisualPuertaSala3` (5 biomes × 3 locked rooms).
  - `js/niveles.js` — `generateDungeon`, `spawnSala1Enemies`, `spawnSala2Enemies`, `prepararBossSala3Precalentado`, `spawnSala3Boss`, `calentarEscenaYShadersGPU`, `setCompanion`, `advanceToNextLevel`, `irANivelDePrueba`, `resetGame`, `enterRoom`.
  - `js/controles.js` — keyboard/mouse/Xbox Gamepad (`pollXboxGamepad`), camera aim & bow aiming (`computeBowAim3D`, `fireArrow`), `trySwordAttack`, `restAtGrace`, `crossFogGate`, `handleShopClick`, DOM event listeners.
  - `js/combate.js` — `updateAragorn`, `updateCompanion`, `updateProjectiles`, `updateOrcs`, `updateEldenBossAI`, `updateBossHazards`, `updateBossShockwaves`, `updatePickupsAndFx`, `damageOrc`/`damageAragorn`/`damageCompanion`, `grantXp`.
  - `js/render3d.js` — `sync3DScene` (3D mesh transforms, animation mixers, camera follow/lock-on, weather/torches).
  - `js/hud.js` — `drawHUD`, `drawMinimap`, `drawLevelUpScreen`, `drawShop`, `drawEndScreen`.
  - `js/main.js` — `gameLoop`, FPS counter, initial `generateDungeon(0)`.
- Assets: `modelos/` holds `.fbx` (Mixamo animated characters/clips) and `.glb` (weapons, `Olifante.glb`, `Brego.glb`, `arbol.glb`).

## Related Memories
- Stack, Three.js importmap & asset formats: `mem:tech_stack`
- Windows PowerShell & Git commands for this repo: `mem:suggested_commands`
- Project invariants (lighting, Mixamo scale/root motion, shader prewarm, object pools): `mem:conventions`
- Verification & GitHub Pages push checklist: `mem:task_completion`
