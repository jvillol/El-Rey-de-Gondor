# Tech Stack

- Vanilla HTML5 + CSS3 + ES Modules (`<script type="module">`), no bundler, no `package.json`, no Node runtime required.
- Three.js `0.160.0` via `<script type="importmap">` pointing to `https://unpkg.com/three@0.160.0/build/three.module.js` and `three/addons/`.
- Loaders: `GLTFLoader`, `FBXLoader`, `SkeletonUtils`.
- Rendering: WebGL2 (`THREE.WebGLRenderer`, `ACESFilmicToneMapping`, `SRGBColorSpace`, `PCFSoftShadowMap`, `pixelRatio <= 1.5`, `1024x1024` directional shadow map) + 2D `<canvas>` HUD overlay (`1280x720`).
- Input: Keyboard + PointerLock mouse + native Xbox `navigator.getGamepads()` polling (`deadzone = 0.25`).
- Hosting: GitHub Pages (`origin/main` -> `https://jvillol.github.io/El-Rey-de-Gondor/`).
