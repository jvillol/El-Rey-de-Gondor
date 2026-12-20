# El Rey de Gondor — Core Map

- 3D third-person action RPG web game (no build step; served statically / GitHub Pages).
- Entrypoint & game loop: `index.html` (`<script type="module">` with importmap to Three.js `0.160.0`, dual canvas `#glCanvas` + `#hudCanvas`, 3-room-per-level progression, combat, bosses, Xbox Gamepad API, HUD).
- Styling: `styles.css`.
- Modules in `js/`:
  - `js/datos.js` — `AJUSTES_MODELOS` (scales, Y offsets, rotations, weapon bindings), `CONFIG`, `NIVELES` / `LEVELS` (5 levels: Moria, Isengard, Minas Tirith, Helm's Deep, Mordor).
  - `js/materiales.js` — procedural `<canvas>` PBR texture sets, `makeMat`, `addBox`/`addCyl`/`addSphere`, shared character/biome materials.
  - `js/modelos.js` — `GLTFLoader`/`FBXLoader`/`SkeletonUtils` asset manager, per-level parallel preload + persistent cache, `createAragorn3D`, `createCompanion3D`, `createEnemy3D`, `createBrego3D`, `acoplarArma`, `disposeObjeto3D`.
- Assets: `modelos/` holds `.fbx` (Mixamo animated characters/clips) and `.glb` (weapons, `Olifante.glb`, `caballo.glb`/`Brego.glb`, `arbol.glb`).

## Related Memories
- Stack, Three.js importmap & asset formats: `mem:tech_stack`
- Windows PowerShell & Git commands for this repo: `mem:suggested_commands`
- Project invariants (lighting, Mixamo scale/root motion, shader prewarm, object pools): `mem:conventions`
- Verification & GitHub Pages push checklist: `mem:task_completion`
