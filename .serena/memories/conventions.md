# Project Conventions & Invariants

- **Language:** User-facing UI, banners, comments, and `AJUSTES_MODELOS` keys are in Spanish.
- **No mid-game shader recompilations:** Never add/remove or toggle `.visible` on `THREE.PointLight` during combat (bosses, doors, projectiles, particles). Use emissive / `AdditiveBlending` meshes instead.
- **Prewarming & caching (`js/modelos.js` + `index.html`):** Load level `.fbx`/`.glb` & weapons in parallel (`Promise.all`), keep loaded assets cached across levels, pre-instantiate Sala 3 boss hidden, and run `mixer.update(0.001)` + `renderer.initTexture` + `renderer.compile(scene, camera)` before releasing player control.
- **Weapon swap:** Keep both `Espada_Aragorn.glb` (RightHand) and `Arco.glb` (LeftHand) attached and all 3 Mixamo `AnimationAction`s (`correr`, `espada`, `arco`) initialized at startup; toggle only `.visible` and `crossFadeTo`.
- **Combat pools:** Reuse shared geometries/materials and pools (`particleMeshPool`, `waterRipplePool`, `projectileMeshPool`, `arrowMeshPool`, `bossShockwavePool`, `bossAoEPool`); avoid `new THREE.*` in combat/update loops.
- **Shared assets protection:** Mark persistent textures/materials/geometries with `userData.sharedAsset = true` (or `keepGeo = true`) so `disposeObjeto3D()` only frees per-level scenery.
- **Do not alter `AJUSTES_MODELOS` heights/scales or `biomeAtmos` lighting** unless explicitly requested.
