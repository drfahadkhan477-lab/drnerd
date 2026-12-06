import { WebGLRenderer, Scene, Box3, Vector3, PerspectiveCamera, HemisphereLight, DirectionalLight, Group, GLTFLoader } from './three-gltf.js';

export async function mount(canvas, modelUrl) {
  const renderer = new WebGLRenderer({canvas, alpha: true, antialias: true});
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, .01, 50);
  const heart = new Group();
  const key = new DirectionalLight(0xffffff, 2);
  key.position.set(1, 2, 3);
  scene.add(heart, key, new HemisphereLight(0xffffff, 0xdddddd, 1.8));

  let model;
  try {
    const gltf = await new GLTFLoader().loadAsync(modelUrl);
    model = gltf.scene;
    const bounds = new Box3().setFromObject(model);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const span = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(span) || span <= 0) throw new Error('Invalid heart model bounds');
    model.position.sub(center);
    heart.add(model);
    heart.scale.setScalar(2 / span);
  } catch (error) {
    renderer.dispose();
    throw error;
  }
  function resize() {
    const {clientWidth:w, clientHeight:h} = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.set(0, .12, 4.2 / Math.min(1, camera.aspect));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return () => {
    observer.disconnect();
    model.traverse(node => {
      node.geometry?.dispose();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (!material) continue;
        for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
        material.dispose();
      }
    });
    renderer.dispose();
  };
}
