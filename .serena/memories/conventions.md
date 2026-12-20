# Project Conventions & Invariants

- **Language:** User-facing UI, banners, comments, and `AJUSTES_MODELOS` keys are in Spanish.
- **Shared mutable state:** Never export mutable top-level `let` variables to be reassigned from other modules; store all shared mutable runtime state on `state` in `js/estado.js`.
- **Acyclic ES Module DAG:** Keep imports strictly flowing downward (`datos`/`materiales` → `modelosLoader` → `modelosProcedurales` → `estado` → `escena` → `pools` → `biomas` → `niveles` → `controles` → `combate` → `render3d`/`hud` → `main`).
- **No mid-game shader recompilations:** Never add/remove or toggle `.visible` on `THREE.PointLight` during combat (bosses, doors, projectiles, particles). Use emissive / `AdditiveBlending` meshes instead.
- **Prewarming & caching (`js/modelosLoader.js` + `js/niveles.js`):** Load level `.fbx`/`.glb` & weapons in parallel (`Promise.all`), keep loaded assets cached across levels, pre-instantiate Sala 3 boss hidden, and run `mixer.update(0.001)` + `renderer.initTexture` + `renderer.compile(scene, camera)` before releasing player control.
- **Weapon swap:** Keep both `Espada_Aragorn.glb` (RightHand) and `Arco.glb` (LeftHand) attached and all 3 Mixamo `AnimationAction`s (`correr`, `espada`, `arco`) initialized at startup; toggle only `.visible` and `crossFadeTo`.
- **Combat pools (`js/pools.js`):** Reuse shared geometries/materials and pools (`particleMeshPool`, `waterRipplePool`, `projectileMeshPool`, `arrowMeshPool`, `bossShockwavePool`, `bossAoEPool`); avoid `new THREE.*` in combat/update loops.
- **Shared assets protection:** Mark persistent textures/materials/geometries with `userData.sharedAsset = true` (or `keepGeo = true`) so `disposeObjeto3D()` only frees per-level scenery.
- **Do not alter `AJUSTES_MODELOS` heights/scales or `biomeAtmos` lighting** unless explicitly requested.
