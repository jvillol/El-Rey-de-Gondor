# Task Completion Checklist

1. Verify all `import` / `export` symbols match across `index.html`, `js/datos.js`, `js/materiales.js`, and `js/modelos.js`.
2. Run PowerShell brace/paren/bracket balance check on `js/datos.js`, `js/materiales.js`, `js/modelos.js`, and `<script type="module">` in `index.html`.
3. Verify no dynamic `THREE.PointLight` or per-hit `new THREE.Geometry`/`Material` allocations were introduced in combat loops.
4. Commit and push changes immediately to `origin main` (`git push origin main`) so GitHub Pages updates.
