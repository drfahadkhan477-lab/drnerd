# Three.js GLB viewer

`three-gltf.js` bundles the required exports from Three.js 0.179.1 and its GLTFLoader using esbuild 0.25.12. The MIT license travels with the bundle. The app loads this module on demand for a configured hero GLB.

```js
export { WebGLRenderer, Scene, Box3, Vector3, PerspectiveCamera, HemisphereLight, DirectionalLight, Group } from 'three';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
```

Bundle the entry with `esbuild --bundle --minify --format=esm --target=es2020 --legal-comments=eof`.
