/* ═════════════════════════════════════════════
   echobody3d.js — the patient of Echo Studio's simulator on the screen: a body on a couch, the probe held on it, and, when
   asked, the ribs and the beating heart through the skin with the slice being scanned standing in them.

   The skin and the ribs are src/core/echobody.js's and the heart src/core/echovolume.js's, the same solids that are
   scanned, so where the slice cuts the heart here is what the scan shows. This only draws them, in WebGL.

     create(env)            { canvas, show(o), pick(x, y), turn(dx, dy), look(name), size(), draw(), ok, free() }
       env                  { doc, win, skin, film }: film is the scan's own canvas, laid on the slice
       show(o)              any of: axes (EchoBody.aim's), solid (EchoVolume.solid's), depth, inside, goal (a view's target,
                            or null). Nothing is drawn until draw()
       pick(x, y)           [x, y] on the front of the body under a point of the canvas, or null off it
       turn(dx, dy)         the camera round the body, in pixels of drag
       look(name)           'front' or 'side'
       ok                   false where WebGL cannot be had: the simulator then says so and works from its controls

   It draws when it is told to and keeps no clock. WebGL 1; ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const RAD = Math.PI / 180, TAU = Math.PI * 2;
const VERT = 'attribute vec3 p;attribute vec3 n;attribute vec2 t;uniform mat4 m;varying vec3 P;varying vec3 N;varying vec2 T;void main(){P=p;N=n;T=t;gl_Position=m*vec4(p,1.);}';
/* kind: 0 a plain solid, 1 skin, 2 cloth, 3 the couch, 4 the slice, 5 flat colour */
const FRAG = `precision highp float;varying vec3 P;varying vec3 N;varying vec2 T;uniform vec3 eye,ink,spot;uniform vec4 cut;uniform float alpha,gloss,see;uniform int kind;uniform sampler2D film;
float h(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
void main(){
 if(dot(P,cut.xyz)>cut.w)discard;
 if(kind==5){gl_FragColor=vec4(ink,alpha);return;}
 if(kind==4){vec4 c=texture2D(film,T);float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(mix(vec3(.10,.32,.42),c.rgb*1.15,.35+.65*l),alpha*(.74+.26*l));return;}
 vec3 n=normalize(N),v=normalize(eye-P);if(dot(n,v)<0.)n=-n;vec3 base=ink;float g=gloss,edge=1.-max(0.,dot(n,v));
 if(kind==1){
  float a=noise(P*.45),b=noise(P*2.1),c=noise(P*9.);
  n=normalize(n+(vec3(noise(P*7.),noise(P*7.+9.),noise(P*7.+19.))-.5)*.05);
  base=mix(vec3(.74,.50,.38),vec3(.84,.61,.48),a*.7+b*.3)*(.97+.06*c);
  base=mix(base,vec3(.70,.38,.31),.20*smoothstep(.45,.8,noise(P*.8+4.)));
  float r=min(length((P.xy-vec2(11.2,45.8))*vec2(1.,1.12)),length((P.xy-vec2(-11.2,45.8))*vec2(1.,1.12)));
  if(P.z>8.)base=mix(base,vec3(.50,.27,.22),.72*(1.-smoothstep(1.15,1.65,r+.3*(b-.5))));
  float s=length(P-spot);base*=1.-.45*(1.-smoothstep(1.2,4.2,s));g+=.5*(1.-smoothstep(1.6,3.1,s));
 }
 if(kind==2){n=normalize(n+(vec3(noise(P*14.),noise(P*14.+5.),0.)-.5)*.10);base*=.93+.1*noise(P*22.);}
 if(kind==3){n=normalize(n+(vec3(noise(P*3.),noise(P*3.+5.),0.)-.5)*.16);}
 vec3 L=normalize(vec3(-.45,.55,.85)),F=normalize(vec3(.9,-.1,.45));float d=dot(n,L),w=kind==1?.28:.12;
 float k=max(0.,(d+w)/(1.+w)),f=max(0.,dot(n,F));vec3 warm=kind==1?mix(vec3(.80,.30,.20),vec3(1.),smoothstep(-.05,.55,k)):vec3(1.);
 vec3 c=base*(vec3(1.06,1.0,.93)*k*warm*.92+vec3(.30,.38,.50)*f*.34+vec3(.17,.18,.215));
 vec3 H=normalize(L+v);c+=vec3(1.,.97,.92)*g*(pow(max(0.,dot(n,H)),34.)*.32+pow(max(0.,dot(n,H)),7.)*.09);c+=vec3(.35,.45,.6)*pow(edge,3.5)*.20;
 float dark=1.;if(kind==1)dark=(1.-smoothstep(63.,71.,P.y))*.97+.03;if(kind==3)dark=1.-.45*smoothstep(14.,40.,length(P.xy-vec2(0.,46.)));
 float o=alpha;if(kind==1&&see>0.)o=mix(1.,.05+.60*pow(edge,1.6),see);
 gl_FragColor=vec4(pow(c*dark,vec3(.92)),o);}`;

/* ── shapes ── each { p, n, i }, with t where it wears a picture */
const grid = (nu, nv, at) => {                                    // a sheet of nu by nv points, its normals from its own neighbours
  const p = [], i = [];
  for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) p.push.apply(p, at(u / (nu - 1), v / (nv - 1)));
  for (let v = 0; v < nv - 1; v++) for (let u = 0; u < nu - 1; u++) { const a = v * nu + u; i.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu); }
  return normals({ p, i }, nu);
};
function normals(g, wrap) {
  const n = new Float32Array(g.p.length), p = g.p;
  for (let k = 0; k < g.i.length; k += 3) {
    const a = g.i[k] * 3, b = g.i[k + 1] * 3, c = g.i[k + 2] * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], X = p[c] - p[a], Y = p[c + 1] - p[a + 1], Z = p[c + 2] - p[a + 2], q = [y * Z - z * Y, z * X - x * Z, x * Y - y * X];
    [a, b, c].forEach(s => { n[s] += q[0]; n[s + 1] += q[1]; n[s + 2] += q[2]; });
  }
  if (g.round) for (let r = 0; r + wrap <= p.length / 3; r += wrap) for (let k = 0; k < 3; k++) { const a = r * 3 + k, b = (r + wrap - 1) * 3 + k, s = n[a] + n[b]; n[a] = n[b] = s; }   // a tube's seam
  g.n = n; return g;
}
function pipe(P, W, round) {                                      // a tube along points, as wide as W says
  const V = root.EchoBody.vec, m = round || 12, p = [], i = [], N = P.length; let side = null;
  for (let k = 0; k < N; k++) {
    const d = V.unit(V.add(P[Math.min(N - 1, k + 1)], P[Math.max(0, k - 1)], -1)); side = V.square(side || (Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), d); const up = V.cross(d, side), w = typeof W === 'number' ? W : W[k];
    for (let j = 0; j <= m; j++) { const a = j / m * TAU, q = V.add(V.add(P[k], side, Math.cos(a) * w), up, Math.sin(a) * w); p.push(q[0], q[1], q[2]); }
  }
  for (let k = 0; k < N - 1; k++) for (let j = 0; j < m; j++) { const a = k * (m + 1) + j; i.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); }
  return normals({ p, i, round: true }, m + 1);
}
const bend = (P, n) => { const out = [], g = i => P[Math.max(0, Math.min(P.length - 1, i))]; for (let s = 0; s < P.length - 1; s++) for (let j = 0; j < n; j++) { const t = j / n, a = g(s - 1), b = g(s), c = g(s + 1), d = g(s + 2); out.push([0, 1, 2].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t))); } out.push(P[P.length - 1]); return out; };
/* A phased-array probe, face down at the origin, its long side along x and its body up z: rings of [height, half its width,
   half its depth, how square]. */
const BODY = [[0, 0.01, 0.01, 3], [0, 0.98, 0.62, 3.4], [0.22, 1.16, 0.80, 3.4], [0.9, 1.30, 0.98, 3.2], [1.8, 1.42, 1.12, 3], [2.5, 1.40, 1.14, 2.8], [3.4, 1.18, 1.02, 2.6], [4.8, 1.06, 0.96, 2.4], [6.6, 1.10, 0.98, 2.3], [8.0, 1.02, 0.90, 2.2], [8.9, 0.76, 0.70, 2], [9.4, 0.46, 0.46, 2], [9.4, 0.36, 0.36, 2], [11.2, 0.28, 0.28, 2]];
function probe(from, to) {
  const m = 36, p = [], i = [], R = BODY.slice(from, to);
  R.forEach(r => { for (let j = 0; j <= m; j++) { const a = j / m * TAU, c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.pow(Math.abs(c), r[3]) + Math.pow(Math.abs(s), r[3]), -1 / r[3]); p.push(c * k * r[1], s * k * r[2], r[0]); } });
  for (let k = 0; k < R.length - 1; k++) for (let j = 0; j < m; j++) { const a = k * (m + 1) + j; i.push(a, a + 1, a + m + 1, a + 1, a + m + 2, a + m + 1); }
  return normals({ p, i, round: true }, m + 1);
}
const ball = (c, ax, r) => { const g = grid(25, 15, (u, v) => { const a = u * TAU, b = v * Math.PI, k = [Math.sin(b) * Math.cos(a) * r[0], Math.sin(b) * Math.sin(a) * r[1], Math.cos(b) * r[2]]; return [0, 1, 2].map(q => c[q] + ax[0][q] * k[0] + ax[1][q] * k[1] + ax[2][q] * k[2]); }); g.round = true; return normals(g, 25); };

const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3]; return o; };

function create(env) {
  const doc = env.doc, win = env.win, skin = env.skin, V = root.EchoBody.vec, canvas = doc.createElement('canvas');
  canvas.className = 'sim-body';
  let gl = null; try { gl = canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: false }); } catch (_) { gl = null; }
  const now = { axes: null, solid: null, depth: 16, inside: false, goal: null }, cam = { yaw: 9, pitch: -7, far: 1 };
  const own = { canvas, ok: !!gl, show(o) { Object.assign(now, o); }, pick, turn, look, size, draw, free, zoom(k) { cam.far = Math.max(0.6, Math.min(1.35, cam.far * k)); }, camera: () => Object.assign({}, cam) };
  let U = null, A = null, fixed = null, live = null, tex = null, box = { w: 1, h: 1 }, eye = [0, 0, 0], rays = null;

  function setup() {
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const g = gl.createProgram(); gl.attachShader(g, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(g, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(g); gl.useProgram(g);
    A = {}; ['p', 'n', 't'].forEach(k => { A[k] = gl.getAttribLocation(g, k); }); U = {}; ['m', 'eye', 'ink', 'spot', 'alpha', 'gloss', 'see', 'kind', 'film', 'cut'].forEach(k => { U[k] = gl.getUniformLocation(g, k); });
    gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0.020, 0.034, 0.055, 1);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(q => gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]));
    const on = (x, y, up) => { const o = skin.out(x, y), z = skin.z(x, y); return [x + o[0] * up, y + o[1] * up, z + o[2] * up]; };
    fixed = { skin: load({ p: skin.pos, n: skin.normal, i: skin.index }) };
    fixed.couch = load(grid(2, 2, (u, v) => [-160 + 320 * u, -80 + 260 * v, -8.6]));
    /* A sheet over the hips: it lies on the body, and falls to the couch either side. */
    const lie = (x, y) => { const k = Math.abs(x) / 21, over = -8.2 + 22.6 * Math.pow(Math.max(0, 1 - Math.pow(k, 3.4)), 0.42); return Math.max(over, Math.abs(x) < 13 ? skin.z(x, Math.max(28, y)) : -99) + 0.4; }, top = x => 33.4 + 0.22 * Math.sin(x * 0.42) + 0.12 * Math.sin(x * 1.1 + 1);
    fixed.sheet = load(grid(120, 34, (u, v) => { const x = (u * 2 - 1) * 34, y = top(x) - v * 30; return [x, y, lie(x, y) + (0.26 * Math.sin(x * 0.8 + y * 0.35) + 0.2 * Math.sin(x * 0.33 - y * 0.7)) * Math.min(1, v * 9)]; }));
    fixed.hem = load(pipe(Array.from({ length: 121 }, (_, k) => { const x = (k / 120 * 2 - 1) * 34; return [x, top(x) - 0.2, lie(x, top(x)) + 0.05]; }), 0.34, 10));
    /* The three leads of the ECG: right arm white, left arm black, left leg red (AHA). */
    fixed.leads = [[-11.2, 57.6, [0.86, 0.88, 0.9], [-40, 74, 0]], [11.2, 57.6, [0.10, 0.11, 0.13], [40, 74, 0]], [11.4, 35.8, [0.74, 0.10, 0.12], [40, 30, -4]]].map(l => {
      const o = skin.out(l[0], l[1]), a = V.square([1, 0, 0], o), b = V.cross(o, a), c = on(l[0], l[1], 0.02), away = V.unit(V.square(V.add(l[3], c, -1), o));
      const p = (r, up) => (u, v) => { const t = u * TAU, k = v * r; return [0, 1, 2].map(q => c[q] + (a[q] * Math.cos(t) + b[q] * Math.sin(t)) * k + o[q] * up * Math.sqrt(1 - v * v * 0.98)); };
      return { ink: l[2], pad: load(grid(29, 5, p(1.75, 0.26))), stud: load(grid(21, 6, p(0.68, 0.95))), wire: load(pipe(bend([V.add(c, o, 0.55), V.add(V.add(c, o, 0.8), away, 3), V.add(V.add(c, o, -1.2), away, 10), l[3]], 10), 0.17, 8)) };
    });
    fixed.ribs = root.EchoBody.RIBS.reduce((all, r) => all.concat([-1, 1].map(s => { const P = []; for (let k = 0; k <= 26; k++) { const x = 1.5 + k / 26 * 12.3; P.push(on(s * x, root.EchoBody.ribY(r, x), -1.35)); } return load(pipe(P, P.map((_, k) => 0.52 + 0.06 * Math.min(1, k / 8)), 10)); })), []);
    fixed.sternum = load(pipe([60, 57, 52, 47, 43, 41.4].map(y => on(0, y, -1.3)), [1.5, 1.35, 1.1, 1.3, 1.0, 0.35], 14));
    fixed.probe = [load(probe(2, 11)), load(probe(0, 3)), load(probe(10, 14)), load(ball([1.42, 0, 2.0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0.2, 0.3, 0.72]))];
    fixed.ring = load(grid(49, 2, (u, v) => { const t = u * TAU, r = 1.9 + 0.32 * v; return [Math.cos(t) * r, Math.sin(t) * r, 0.12]; }));
    live = {};
  }
  function load(g, into) {
    const b = into || { p: gl.createBuffer(), n: gl.createBuffer(), i: gl.createBuffer(), t: g.t ? gl.createBuffer() : null }, use = into ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW, F = x => x instanceof Float32Array ? x : new Float32Array(x);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.p); gl.bufferData(gl.ARRAY_BUFFER, F(g.p), use); gl.bindBuffer(gl.ARRAY_BUFFER, b.n); gl.bufferData(gl.ARRAY_BUFFER, F(g.n), use);
    if (g.t) { gl.bindBuffer(gl.ARRAY_BUFFER, b.t); gl.bufferData(gl.ARRAY_BUFFER, F(g.t), use); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.i instanceof Uint16Array ? g.i : new Uint16Array(g.i), use); b.count = g.i.length; return b;
  }
  const again = (name, g) => { live[name] = load(g, live[name] || { p: gl.createBuffer(), n: gl.createBuffer(), i: gl.createBuffer(), t: g.t ? gl.createBuffer() : null }); return live[name]; };

  function lens() {
    const mid = [now.inside ? 2 : 1, 46.6, 6], y = cam.yaw * RAD, p = cam.pitch * RAD, wide = box.w / box.h, fov = 25 * RAD, D = cam.far * Math.max(20 / Math.tan(fov / 2), 19 / Math.tan(fov / 2) / wide) * 0.94;
    const back = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]; eye = V.add(mid, back, D);
    const right = V.unit(V.cross([0, 1, 0], back)), up = V.cross(back, right), f = 1 / Math.tan(fov / 2), n = 10, q = 260;
    rays = { back, right, up, f, wide };
    const look = new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -V.dot(right, eye), -V.dot(up, eye), -V.dot(back, eye), 1]);
    return mul(new Float32Array([f / wide, 0, 0, 0, 0, f, 0, 0, 0, 0, (q + n) / (n - q), -1, 0, 0, 2 * q * n / (n - q), 0]), look);
  }
  function pick(px, py) {
    lens(); const x = (px / canvas.clientWidth * 2 - 1) * rays.wide / rays.f, y = (1 - py / canvas.clientHeight * 2) / rays.f, d = V.unit(V.add(V.add(V.add([0, 0, 0], rays.right, x), rays.up, y), rays.back, -1));
    let t = (eye[2] - 17) / -d[2];
    for (let k = 0; k < 260; k++, t += 0.12) { const q = V.add(eye, d, t); if (q[2] < 2) return null; if (Math.abs(q[0]) < 14 && q[1] > 34.4 && q[1] < 63 && q[2] <= skin.z(q[0], q[1])) return [q[0], q[1]]; }
    return null;
  }
  function turn(dx, dy) { cam.yaw = Math.max(-75, Math.min(75, cam.yaw - dx * 0.35)); cam.pitch = Math.max(-55, Math.min(45, cam.pitch + dy * 0.3)); }
  function look(name) { cam.yaw = name === 'side' ? 58 : 9; cam.pitch = name === 'side' ? -14 : -7; cam.far = 1; }
  function size() { const w = canvas.clientWidth, h = canvas.clientHeight, r = Math.min(win.devicePixelRatio || 1, 2); if (!w || !h) return false; box = { w: Math.round(w * r), h: Math.round(h * r) }; if (canvas.width !== box.w || canvas.height !== box.h) { canvas.width = box.w; canvas.height = box.h; } return true; }

  /* The probe's own axes as a matrix: x along the index, z back up its body. */
  const stand = (a, up) => { const z = [-a.beam[0], -a.beam[1], -a.beam[2]], y = V.cross(z, a.index), at = V.add(a.at, z, up || 0); return new Float32Array([a.index[0], a.index[1], a.index[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, at[0], at[1], at[2], 1]); };
  const local = (M, q) => { const o = [M[12], M[13], M[14]], d = V.add(q, o, -1); return [0, 4, 8].map(k => d[0] * M[k] + d[1] * M[k + 1] + d[2] * M[k + 2]); };

  function draw() {
    if (!gl || gl.isContextLost() || !now.axes || !size()) return;
    if (!U) setup();
    const cameraM = lens(), a = now.axes; gl.viewport(0, 0, box.w, box.h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const put = (b, kind, ink, o) => {
      o = o || {}; gl.uniformMatrix4fv(U.m, false, o.at ? mul(cameraM, o.at) : cameraM); const e = o.at ? local(o.at, eye) : eye; gl.uniform3f(U.eye, e[0], e[1], e[2]);
      gl.uniform1i(U.kind, kind); gl.uniform3f(U.ink, ink[0], ink[1], ink[2]); gl.uniform1f(U.alpha, o.alpha === undefined ? 1 : o.alpha); gl.uniform1f(U.gloss, o.gloss || 0); gl.uniform1f(U.see, o.see || 0);
      if (o.alpha !== undefined || o.see) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
      [['p', 3], ['n', 3], ['t', 2]].forEach(q => { const l = A[q[0]]; if (l < 0) return; if (b[q[0]]) { gl.bindBuffer(gl.ARRAY_BUFFER, b[q[0]]); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, q[1], gl.FLOAT, false, 0, 0); } else { gl.disableVertexAttribArray(l); gl.vertexAttrib2f(l, 0, 0); } });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.i); gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_SHORT, 0);
    };
    gl.uniform4f(U.cut, 0, 0, 0, 1); gl.uniform3f(U.spot, a.at[0], a.at[1], a.at[2]);
    put(fixed.couch, 3, [0.075, 0.135, 0.22], { gloss: 0.35 });
    if (now.inside && now.solid) {
      /* The heart is cut away on the near side of the slice, so the slice is seen standing in what it cuts. */
      const face = V.dot(V.add(eye, a.at, -1), a.side) > 0 ? 1 : -1, w = V.dot(a.at, a.side) * face;
      gl.uniform4f(U.cut, a.side[0] * face, a.side[1] * face, a.side[2] * face, w); heart(put); gl.uniform4f(U.cut, 0, 0, 0, 1); slice(put, a);
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); fixed.ribs.concat(fixed.sternum).forEach(b => put(b, 0, [0.90, 0.86, 0.76], { gloss: 0.25, alpha: 0.34 })); gl.cullFace(gl.BACK); gl.depthMask(false); put(fixed.skin, 1, [1, 1, 1], { gloss: 0.5, see: 1 }); gl.depthMask(true); gl.disable(gl.CULL_FACE);
    } else put(fixed.skin, 1, [1, 1, 1], { gloss: 0.55 });
    put(fixed.sheet, 2, [0.60, 0.72, 0.80]); put(fixed.hem, 2, [0.66, 0.77, 0.84]);
    fixed.leads.forEach(l => { put(l.pad, 0, [0.93, 0.93, 0.90], { gloss: 0.1 }); put(l.stud, 0, l.ink, { gloss: 0.7 }); put(l.wire, 0, l.ink, { gloss: 0.4 }); });
    if (now.goal) {
      const g = now.goal, axes = { at: [g.x, g.y, skin.z(g.x, g.y)], beam: g.beam, index: g.index }, out = skin.out(g.x, g.y), flat = { at: axes.at, beam: out.map(q => -q), index: V.square(g.index, out) };
      gl.depthMask(false); gl.disable(gl.DEPTH_TEST); put(fixed.ring, 5, [0.37, 0.92, 0.83], { at: stand(flat), alpha: 0.95 }); gl.enable(gl.DEPTH_TEST);
      if (Math.hypot(a.at[0] - g.x, a.at[1] - g.y) + 6 * (1 - V.dot(a.side, g.side)) > 1.2) fixed.probe.forEach((b, k) => put(b, 0, k === 3 ? [0.4, 0.8, 1] : [0.37, 0.92, 0.83], { at: stand(axes), alpha: 0.26 }));
      gl.depthMask(true);
    }
    const M = stand(a); put(fixed.probe[0], 0, [0.88, 0.90, 0.91], { at: M, gloss: 0.8 }); put(fixed.probe[1], 0, [0.16, 0.18, 0.21], { at: M, gloss: 0.5 }); put(fixed.probe[2], 0, [0.24, 0.27, 0.31], { at: M, gloss: 0.3 }); put(fixed.probe[3], 0, [0.05, 0.52, 0.86], { at: M, gloss: 0.9 });
    const tail = V.add(a.at, a.beam, -11), out = V.add(tail, a.beam, -5.5);
    put(again('cable', pipe(bend([tail, out, [27, out[1] + 2, 9], [48, out[1] - 6, 0]], 14), 0.27, 10)), 0, [0.22, 0.25, 0.29], { gloss: 0.35 });
  }
  /* The slice, wearing the picture that is on the machine: the picture's own layout is EchoScan's, the probe at the middle
     of its top edge. */
  function slice(put, a) {
    const D = now.depth, half = root.EchoScan.HALF, W = env.film.width, HT = env.film.height, px = Math.min(HT / (D + 0.12), W / (2 * D * Math.sin(half) + 0.05)), p = [], t = [], i = [], m = 28;
    [0.2, D].forEach(r => { for (let k = 0; k <= m; k++) { const th = (k / m * 2 - 1) * half, x = Math.sin(th) * r, y = Math.cos(th) * r, q = V.add(V.add(a.at, a.index, x), a.beam, y); p.push(q[0], q[1], q[2]); t.push((W / 2 + x * px) / W, (0.06 * px + y * px) / HT); } });
    for (let k = 0; k < m; k++) i.push(k, k + 1, k + m + 1, k + 1, k + m + 2, k + m + 1);
    gl.bindTexture(gl.TEXTURE_2D, tex); try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, env.film); } catch (_) { return; }
    gl.uniform1i(U.film, 0); put(again('slice', { p, n: p, t, i }), 4, [1, 1, 1], { alpha: 0.93 });
    const rim = [[0.2, -half]].concat(Array.from({ length: 21 }, (_, k) => [D, (k / 20 * 2 - 1) * half]), [[0.2, half]]).map(q => V.add(V.add(a.at, a.index, Math.sin(q[1]) * q[0]), a.beam, Math.cos(q[1]) * q[0]));
    put(again('rim', pipe(rim, 0.07, 6)), 5, [0.49, 0.83, 0.99], { alpha: 0.9 });
  }
  function heart(put) {
    const v = now.solid, F = root.EchoVolume.frame, turned = (b, h, r, c) => { const s = b * TAU; return V.add(V.add(V.add(F.BASE, F.AX, h), F.UP, r * Math.cos(s) + (c ? c[0] : 0)), F.OVER, r * Math.sin(s) + (c ? c[1] : 0)); };
    const red = [0.70, 0.22, 0.20], blue = [0.30, 0.40, 0.66];
    const lv = grid(33, 18, (u, w) => { const s = 1 - Math.pow(1 - w, 1.6); return turned(u, v.pull + s * (v.L + 0.85), (v.R + v.p.tP) * F.profile(s)); }); lv.round = true; put(again('lv', normals(lv, 33)), 0, red, { gloss: 0.5 });
    const su = V.dot(F.SEPT, F.UP), sw = V.dot(F.SEPT, F.OVER);
    const rv = grid(33, 16, (u, w) => { const g = Math.pow(Math.max(0, 1 - Math.pow(w, 2.2)), 0.7), wide = v.rw * g * (0.86 + 0.14 * Math.min(1, w * 5)) + 0.3, long = v.wide * 0.98 * Math.max(0.15, g) + 0.8, half = wide / 2 + 1.1, h = v.hT + w * (v.rTip - v.hT), c = (v.R + v.p.tS) * F.profile((h - v.pull) / (v.L + 0.85)) + wide - half, a = Math.cos(u * TAU) * half + c, b = Math.sin(u * TAU) * long; return V.add(V.add(V.add(F.BASE, F.AX, h), F.UP, a * su - b * sw), F.OVER, a * sw + b * su); }); rv.round = true; put(again('rv', normals(rv, 33)), 0, blue, { gloss: 0.5 });
    const axes = [F.AX, F.UP, F.OVER]; put(again('la', ball(v.laAt, axes, v.laR.map(r => r + 0.2))), 0, [0.76, 0.33, 0.29], { gloss: 0.5 }); put(again('ra', ball(v.raAt, axes, [v.raR[0], v.raR[1], v.raR[1]].map(r => r + 0.2))), 0, [0.36, 0.46, 0.70], { gloss: 0.5 });
    const vessel = (name, T, ink) => put(again(name, pipe(bend(T.P, 6), bend(T.W.map(w => [w + 0.12, 0, 0]), 6).map(q => q[0]), 18)), 0, ink, { gloss: 0.5 });
    vessel('ao', v.aorta, [0.80, 0.30, 0.26]); vessel('pa', { P: v.outlet.P.concat(v.lung.P.slice(1)), W: v.outlet.W.concat(v.lung.W.slice(1)) }, blue); vessel('rpa', v.right, blue); vessel('lpa', v.left, blue); vessel('ivc', v.cava, blue); vessel('svc', v.upper, blue);
  }
  function free() { if (!gl) return; const x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); });
  canvas.addEventListener('webglcontextrestored', () => { U = null; if (env.restored) env.restored(); });
  return own;
}

root.EchoBody3D = { create };
})(typeof window !== 'undefined' ? window : module.exports);
