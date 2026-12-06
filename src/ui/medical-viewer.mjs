import { WebGLRenderer, Scene, Box3, Vector3, PerspectiveCamera, HemisphereLight, DirectionalLight, Group, GLTFLoader } from './three-gltf.js';

function releaseModel(model) {
  const geometries = new Set(), materials = new Set(), textures = new Set(), bitmaps = new Set();
  model.traverse(node => {
    if (node.geometry) geometries.add(node.geometry);
    if (node.material) {
      for (const material of [].concat(node.material)) materials.add(material);
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
    material.dispose();
  }
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) {
    if (texture.image?.close) bitmaps.add(texture.image);
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
}

export async function mount(canvas, modelUrl, { signal, onVent, onError } = {}) {
  const aborted = () => new DOMException('Heart viewer closed', 'AbortError');
  if (signal?.aborted) throw aborted();
  const renderer = new WebGLRenderer({canvas, alpha: true, antialias: true, powerPreference: 'low-power'});
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, .01, 50);
  const heart = new Group();
  // Face the arch, pressure gauge and brass gears toward the reader.
  heart.rotation.y = -85 * Math.PI / 180;
  // Brass exhaust lip in centered model coordinates, normalized to a height of two.
  const vent = new Vector3(.023, .925, .217).applyQuaternion(heart.quaternion);
  const key = new DirectionalLight(0xffffff, 2);
  key.position.set(1, 2, 3);
  scene.add(heart, key, new HemisphereLight(0xffffff, 0xdddddd, 1.8));

  let model, observer, disposed = false;
  let width = 0, height = 0, pixelRatio = 0;
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    signal?.removeEventListener('abort', dispose);
    canvas.removeEventListener('webglcontextlost', contextLost);
    if (model) releaseModel(model);
    renderer.dispose();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
  }
  function contextLost() {
    if (disposed) return;
    dispose();
    onError?.();
  }
  function resize() {
    if (disposed) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5, 640 / Math.max(w, h));
    if (width === w && height === h && pixelRatio === dpr) return;
    width = w;
    height = h;
    pixelRatio = dpr;
    renderer.setDrawingBufferSize(w, h, dpr);
    camera.aspect = w / h;
    camera.position.set(0, .38, 4.15 * Math.max(1, .78 / camera.aspect));
    camera.lookAt(0, .13, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const p = vent.clone().project(camera);
    onVent?.({x: (p.x + 1) / 2, y: (1 - p.y) / 2});
  }
  canvas.addEventListener('webglcontextlost', contextLost);
  signal?.addEventListener('abort', dispose, {once: true});
  try {
    const url = new URL(modelUrl, document.baseURI);
    const response = await fetch(url, {signal});
    if (!response.ok) throw new Error('Heart model returned HTTP ' + response.status);
    const data = await response.arrayBuffer();
    if (disposed) throw aborted();
    const gltf = await new GLTFLoader().parseAsync(data, new URL('.', url).href);
    if (disposed) {
      releaseModel(gltf.scene);
      throw aborted();
    }
    model = gltf.scene;
    const bounds = new Box3().setFromObject(model);
    const size = bounds.getSize(new Vector3());
    const span = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(span) || span <= 0) throw new Error('Invalid heart model bounds');
    model.position.sub(bounds.getCenter(new Vector3()));
    heart.add(model);
    heart.scale.setScalar(2 / span);
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
