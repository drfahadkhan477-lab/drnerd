import { WebGLRenderer, Scene, Box3, Vector3, PerspectiveCamera, HemisphereLight, DirectionalLight, Group,
  PMREMGenerator, ACESFilmicToneMapping, CanvasTexture, GLTFLoader, RoomEnvironment } from './three-gltf.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - b) / (a - b))); return t * t * (3 - 2 * t); };

/* The scan carries one baked colour texture and no metal or gloss, so every
   surface shades like matte clay. Read the brass, copper and steel back out of
   that texture by hue, and give those pixels metalness and polish (blue and
   green of a glTF metal-roughness map). 1024 pixels is enough for gloss, which
   is soft by nature, and keeps the extra texture at a quarter of the colour's. */
function finishFromColour(image) {
  const size = 1024, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx || !image) return null;
  ctx.drawImage(image, 0, 0, size, size);
  const pixels = ctx.getImageData(0, 0, size, size), d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), chroma = max - min;
    const sat = max ? chroma / max : 0;
    let hue = 0;
    if (chroma) hue = max === r ? 60 * (((g - b) / chroma + 6) % 6) : max === g ? 60 * ((b - r) / chroma + 2) : 60 * ((r - g) / chroma + 4);
    // Brass and copper: orange to yellow, saturated, not in shadow.
    const brass = smooth(14, 24, hue) * (1 - smooth(58, 70, hue)) * smooth(.22, .45, sat) * smooth(.16, .4, max);
    // Steel and pewter: grey and bright.
    const steel = (1 - smooth(.08, .2, sat)) * smooth(.45, .7, max);
    const metal = Math.max(brass, .7 * steel);
    d[i] = 255;
    d[i + 1] = Math.round(255 * (.66 - .34 * metal - .12 * max));
    d[i + 2] = Math.round(255 * metal);
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}

/* Three hands a GLB's embedded image to fetch() as a blob: URL of its own making. WebKit on a file:// page (the single
   file, origin null) refuses that fetch "due to access control checks" (CI: verify-stage2 and verify-resume in WebKit),
   and the heart came up untextured. This plugin decodes each embedded image straight from its bytes, with the options
   three's ImageBitmapLoader uses, so no URL is made or fetched in either build; an image by URI is left to three. */
const WRAP = {33071: 1001, 33648: 1002, 10497: 1000};
const FILTER = {9728: 1003, 9729: 1006, 9984: 1004, 9985: 1007, 9986: 1005, 9987: 1008};
function embeddedImages(parser) {
  return {
    name: 'SYSTOLE_embedded_images',
    loadTexture(index) {
      const def = parser.json.textures[index], image = def && parser.json.images[def.source];
      if (!image || image.bufferView === undefined) return null;
      return parser.getDependency('bufferView', image.bufferView).then(bytes =>
        createImageBitmap(new Blob([bytes], {type: image.mimeType}), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'})
      ).then(bitmap => {
        const texture = new CanvasTexture(bitmap), sampler = (parser.json.samplers || {})[def.sampler] || {};
        texture.flipY = false;
        texture.name = def.name || image.name || '';
        texture.magFilter = FILTER[sampler.magFilter] || 1006;
        texture.minFilter = FILTER[sampler.minFilter] || 1008;
        texture.wrapS = WRAP[sampler.wrapS] || 1000;
        texture.wrapT = WRAP[sampler.wrapT] || 1000;
        texture.needsUpdate = true;
        parser.associations.set(texture, {textures: index});
        return texture;
      });
    }
  };
}

function polish(model, renderer) {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const finishes = new Map();
  model.traverse(node => {
    for (const material of node.material ? [].concat(node.material) : []) {
      const map = material.map;
      if (map) {
        map.anisotropy = anisotropy;
        if (!finishes.has(map)) finishes.set(map, finishFromColour(map.image));
        const finish = finishes.get(map);
        if (finish) {
          finish.anisotropy = anisotropy;
          material.metalnessMap = material.roughnessMap = finish;
          material.metalness = 1;
          material.roughness = 1;
        }
        // The colour's own light and dark carry the rivets and seams as relief.
        material.bumpMap = map;
        material.bumpScale = .9;
      }
      // A thin lacquer over the chambers, and the ordinary sheen of a dielectric.
      if ('specularIntensity' in material) material.specularIntensity = .55;
      if ('clearcoat' in material) { material.clearcoat = .35; material.clearcoatRoughness = .32; }
      material.envMapIntensity = 1;
      material.needsUpdate = true;
    }
  });
}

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

/* The parts Inspect the engine names, in centred model coordinates (dispose.orbit): the gauge's dial, the exhaust's lip,
   the large gear on the right atrium, and the aortic arch. */
const PARTS = {gauge: [.205, .08, -.347], exhaust: [.023, .925, .217], gears: [.38, .13, .505], vessels: [.256, .535, -.03]};

export async function mount(canvas, modelUrl, { signal, onVent, onError, lights } = {}) {
  const aborted = () => new DOMException('Heart viewer closed', 'AbortError');
  if (signal?.aborted) throw aborted();
  // Ask for the context here: with none, three logs an error before it throws, and the page's fallback is quiet.
  const context = canvas.getContext('webgl2', {alpha: true, antialias: true, powerPreference: 'low-power'});
  if (!context) throw new Error('WebGL 2 is unavailable');
  const renderer = new WebGLRenderer({canvas, context, alpha: true, antialias: true, powerPreference: 'low-power'});
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new Scene();
  // A studio of soft boxes for the brass to reflect; drawn once, then the generator goes.
  const pmrem = new PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .035).texture;
  room.traverse(node => { node.geometry?.dispose(); node.material?.dispose(); });
  pmrem.dispose();
  scene.environment = environment;
  scene.environmentIntensity = .85;
  const camera = new PerspectiveCamera(34, 1, .01, 50);
  const heart = new Group();
  // Face the arch, pressure gauge and brass gears toward the reader.
  heart.rotation.y = -85 * Math.PI / 180;
  // Brass exhaust lip in centered model coordinates, normalized to a height of two.
  const vent = new Vector3(.023, .925, .217).applyQuaternion(heart.quaternion);
  // The apex, where the stage's shadow falls.
  const base = new Vector3(0, -1, 0);
  /* The pressure gauge's dial, in the same centred model coordinates: found by casting a ray through the dial's centre in
     a render, against the GLB itself (docs/DESIGN-PLAN.md, B3). Its face looks out along the normal; right and up span
     the face, so three projected points give the ellipse the needle is drawn on. */
  const dial = new Vector3(.205, .08, -.347).applyQuaternion(heart.quaternion);
  const dialNormal = new Vector3(.98, .017, -.198).normalize().applyQuaternion(heart.quaternion);
  const dialRight = new Vector3(0, 1, 0).cross(dialNormal).normalize(), dialUp = dialNormal.clone().cross(dialRight).normalize();
  const DIAL_R = .0727;
  // Warm key from the upper left, a cool rim behind to lift the silhouette off the card.
  const key = new DirectionalLight(0xffe4c2, 2.6);
  key.position.set(-1.6, 2.4, 3);
  const rim = new DirectionalLight(0xbcd6ff, 2.2);
  rim.position.set(2.4, 1.2, -2.6);
  const fill = new DirectionalLight(0xffd9b0, .6);
  fill.position.set(2, -.6, 2.4);
  scene.add(heart, key, rim, fill, new HemisphereLight(0xfff3e4, 0x3b2a1e, .55));
  /* The theme's light (app/css/tokens.css, the stage tokens; docs/DESIGN-PLAN.md, C2): the key, rim and fill colours and
     the exposure. What a theme leaves unset, or sets to something that is not a colour, keeps the studio's own above. */
  const studio = {key: key.color.getHex(), rim: rim.color.getHex(), fill: fill.color.getHex(), exposure: renderer.toneMappingExposure};
  function light(l) {
    for (const [name, lamp] of [['key', key], ['rim', rim], ['fill', fill]]) {
      lamp.color.setHex(studio[name]);
      if (l && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\))$/i.test(l[name] || '')) lamp.color.setStyle(l[name]);
    }
    const exposure = l && parseFloat(l.exposure);
    renderer.toneMappingExposure = Number.isFinite(exposure) && exposure > 0 ? exposure : studio.exposure;
  }
  light(lights);

  let model, observer, disposed = false, corners = [];
  let width = 0, height = 0, pixelRatio = 0;
  function dispose() {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    signal?.removeEventListener('abort', dispose);
    canvas.removeEventListener('webglcontextlost', contextLost);
    if (model) releaseModel(model);
    environment.dispose();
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
    // One draw per size, so it can be a sharp one: full device pixels up to 1600 on the long side.
    const dpr = Math.min(window.devicePixelRatio || 1, 2, 1600 / Math.max(w, h));
    if (width === w && height === h && pixelRatio === dpr) return;
    width = w;
    height = h;
    pixelRatio = dpr;
    renderer.setDrawingBufferSize(w, h, dpr);
    camera.aspect = w / h;
    // A narrow stage pulls the camera back only as far as the heart's width needs, with room for a beat.
    camera.position.set(0, .38, 4.15 * Math.max(1, .68 / camera.aspect));
    camera.lookAt(0, .13, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    const p = vent.clone().project(camera), b = base.clone().project(camera);
    /* Where the model is drawn, as a share of the canvas: its box's eight corners, projected. The canvas is wider than
       the heart, so text beside the heart is tested against this, not the canvas (docs/DESIGN-PLAN.md, A1). */
    let left = 1, top = 1, right = 0, bottom = 0;
    for (const corner of corners) {
      const q = corner.clone().project(camera), x = (q.x + 1) / 2, y = (1 - q.y) / 2;
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const at = v => { const q = v.clone().project(camera); return [(q.x + 1) / 2, (1 - q.y) / 2]; };
    const [dx, dy] = at(dial), [rx, ry] = at(dial.clone().addScaledVector(dialRight, DIAL_R)), [ux, uy] = at(dial.clone().addScaledVector(dialUp, DIAL_R));
    onVent?.({x: (p.x + 1) / 2, y: (1 - p.y) / 2, base: (1 - b.y) / 2, box: {left, top, right, bottom},
      dial: {x: dx, y: dy, rx: rx - dx, ry: ry - dy, ux: ux - dx, uy: uy - dy}});
  }
  canvas.addEventListener('webglcontextlost', contextLost);
  signal?.addEventListener('abort', dispose, {once: true});
  try {
    // The split build names a file; the single file hands over the model's bytes (src/ui/medicalheart.js).
    let data, folder = '';
    if (typeof modelUrl === 'string') {
      const url = new URL(modelUrl, document.baseURI);
      const response = await fetch(url, {signal});
      if (!response.ok) throw new Error('Heart model returned HTTP ' + response.status);
      data = await response.arrayBuffer();
      folder = new URL('.', url).href;
    } else {
      data = modelUrl.buffer.slice(modelUrl.byteOffset, modelUrl.byteOffset + modelUrl.byteLength);
    }
    if (disposed) throw aborted();
    const loader = new GLTFLoader().register(parser => embeddedImages(parser));
    const gltf = await loader.parseAsync(data, folder);
    if (disposed) {
      releaseModel(gltf.scene);
      throw aborted();
    }
    model = gltf.scene;
    polish(model, renderer);
    const bounds = new Box3().setFromObject(model);
    const size = bounds.getSize(new Vector3());
    const span = Math.max(size.x, size.y, size.z);
    if (!Number.isFinite(span) || span <= 0) throw new Error('Invalid heart model bounds');
    model.position.sub(bounds.getCenter(new Vector3()));
    heart.add(model);
    heart.scale.setScalar(2 / span);
    heart.updateMatrixWorld(true);
    const drawn = new Box3().setFromObject(heart);
    for (const x of [drawn.min.x, drawn.max.x]) for (const y of [drawn.min.y, drawn.max.y]) for (const z of [drawn.min.z, drawn.max.z])
      corners.push(new Vector3(x, y, z));
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
    // A theme changed: light the heart again, one draw, at the size it already has.
    dispose.relight = l => {
      if (disposed) return;
      light(l);
      renderer.render(scene, camera);
    };
    /* Inspect the engine (docs/DESIGN-PLAN.md, B5): the heart turned (yaw, pitch, in radians) and the camera drawn in
       (zoom, 1 to 2.5), one draw, and where each part the inspector names stands now, as a share of the canvas, and
       whether it faces the reader. The parts are points on the scan, in the dial's centred model coordinates, found as
       the dial was: the front-most vertex under a pixel of a render (the gauge came out within .007 of B3's dial). */
    const turn = heart.rotation.y;
    dispose.orbit = ({yaw = 0, pitch = 0, zoom = 1} = {}) => {
      if (disposed) return null;
      heart.rotation.set(Math.max(-.6, Math.min(.6, pitch)), turn + yaw, 0);
      heart.updateMatrixWorld(true);
      const z = Math.max(1, Math.min(2.5, zoom));
      camera.position.set(0, .38, 4.15 * Math.max(1, .68 / camera.aspect) / z);
      camera.lookAt(0, .13, 0);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const parts = {};
      for (const [name, [x, y, w]] of Object.entries(PARTS)) {
        const at = new Vector3(x, y, w).applyEuler(heart.rotation), out = new Vector3(x, 0, w).applyEuler(heart.rotation);
        const q = at.clone().project(camera);
        parts[name] = {x: (q.x + 1) / 2, y: (1 - q.y) / 2, front: out.dot(camera.position.clone().sub(at)) > 0};
      }
      return parts;
    };
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
