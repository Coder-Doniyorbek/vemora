import * as T from "three";
import { paintScreen, PHOSPHOR, SCREEN_H, SCREEN_W, type AuthResult, type ScreenState, type ScreenText } from "./retro-screen";

/**
 * The login page's 3D retro computer, standing on a mirror floor in front of a striped sun.
 * Model: "Retro computer" by Urpo (Sketchfab), CC BY 4.0, repacked for the web: see public/models/retro/LICENSE.txt.
 * Loaded on demand, so the form never waits for it. No post-processing, to stay smooth on integrated graphics.
 */
export type LoginStage = {
  /** The visitor typed: the terminal shows this many dots (never the text). */
  typing: (dots: number) => void;
  result: (r: AuthResult) => void;
  dispose: () => void;
};
export type StageOptions = {
  /** Element that receives the canvas and sets its size. */
  host: HTMLElement;
  /** Area the computer is centred in and scaled to. */
  stage: HTMLElement;
  text: ScreenText;
  /** Reduced motion: one still picture, redrawn only when something changes. */
  still: boolean;
  onReady: () => void;
};

const BASE = "/models/retro/";
const DIST = 9, AIM = 0.93, TURN = 0.42, TILT = 0.2;
/** The screen glass is a 1080×904 patch, lying on its side, in the front part's 2048 px texture sheet. */
const PATCH = { x: 36, y: 46, w: 1024, h: 1152, sheet: 2048 };
/** The screen is painted at a fraction of the sheet: it is never shown larger, and painting is what costs on slow machines. */
const SHARP = 0.5;

/** retro.bin: vertex and index counts of the two parts, the scale, then positions, normals, uvs and indices of each. */
export function unpack(buf: ArrayBuffer): [front: T.BufferGeometry, body: T.BufferGeometry] {
  const head = new Uint32Array(buf, 0, 4), scale = new Float32Array(buf, 16, 1)[0]!;
  let at = 32;
  const part = (n: number, m: number) => {
    const g = new T.BufferGeometry(), raw = new Int16Array(buf, at, n * 4), pos = new Float32Array(n * 3); at += n * 8;
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = raw[i * 4 + k]! / 32767 * scale;
    g.setAttribute("position", new T.BufferAttribute(pos, 3));
    g.setAttribute("normal", new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Int8Array(buf, at, n * 4), 4), 3, 0, true)); at += n * 4;
    g.setAttribute("uv", new T.BufferAttribute(new Uint16Array(buf, at, n * 2), 2, true)); at += n * 4;
    g.setIndex(new T.BufferAttribute(new Uint16Array(buf, at, m), 1)); at += m * 2 + (m % 2) * 2;
    return g;
  };
  return [part(head[0]!, head[1]!), part(head[2]!, head[3]!)];
}

/** Rejects when the browser has no WebGL or a file does not arrive. */
export async function createStage({ host, stage, text, still, onReady }: StageOptions): Promise<LoginStage> {
  const r = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }), canvas = r.domElement;
  const loader = new T.TextureLoader();
  const map = async (name: string, colour = false) => {
    const m = await loader.loadAsync(`${BASE}${name}.webp`);
    m.flipY = false; m.anisotropy = 4; if (colour) m.colorSpace = T.SRGBColorSpace;
    return m;
  };
  const files = Promise.all([
    fetch(`${BASE}retro.bin`).then((x) => { if (!x.ok) throw new Error(`model: ${x.status}`); return x.arrayBuffer(); }),
    map("front-color", true), map("front-orm"), map("front-normal"), map("case-color", true), map("case-orm"), map("case-normal"),
  ]);
  const [bin, frontColour, frontOrm, frontNormal, caseColour, caseOrm, caseNormal] = await files.catch((e: unknown) => { r.dispose(); r.forceContextLoss(); throw e; });

  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
  const S = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.1, 60); S.add(cam);
  const uT = { value: 0 }, uC = { value: new T.Color(PHOSPHOR.idle) }, uE = { value: 0 };
  const OUT = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
  const UV = "varying vec2 v;varying vec3 P;void main(){v=uv;P=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";

  // ---- soft boxes in a dark room, for the plastic and the glass to reflect
  {
    const room = new T.Scene();
    room.add(new T.Mesh(new T.SphereGeometry(20, 48, 32), new T.ShaderMaterial({
      side: T.BackSide, vertexShader: "varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 d;float L(vec3 l,float k){return exp(k*(dot(normalize(d),normalize(l))-1.));}
void main(){vec3 c=mix(vec3(.03,.018,.014),vec3(.16,.12,.10),smoothstep(-.3,1.,d.y));
c+=vec3(1.,.93,.84)*3.2*L(vec3(-.5,.9,.7),14.);c+=vec3(1.,.42,.16)*3.*L(vec3(.2,.15,-1.),4.);c+=vec3(1.,.55,.3)*1.4*L(vec3(1.,.2,.2),9.);c+=vec3(.45,.4,1.)*.5*L(vec3(-1.,.1,.1),9.);gl_FragColor=vec4(c,1.);}`,
    })));
    const p = new T.PMREMGenerator(r); S.environment = p.fromScene(room, 0.02).texture; S.environmentIntensity = 0.75; p.dispose();
  }

  // ---- backdrop: night sky with the striped sun; it hangs on the camera, so it stays put while the computer turns
  const sky = new T.Mesh(new T.PlaneGeometry(60, 40), new T.ShaderMaterial({
    uniforms: { uT, uC, uE }, depthTest: false, depthWrite: false, vertexShader: UV,
    fragmentShader: `uniform float uT,uE;uniform vec3 uC;varying vec2 v;varying vec3 P;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 p=P.xy-vec2(0.,1.35);float R=2.35,d=length(p);
  vec3 c=mix(vec3(.030,.013,.010),vec3(.0055,.0035,.0045),smoothstep(0.,11.,d));
  c+=uC*uC*(.30+.2*uE)*exp(-max(d-R,0.)*1.15);
  float y=(p.y+R)/(2.*R);
  float gap=fract(y*9.-uT*.10),cut=mix(.60,.0,smoothstep(.12,.80,y));
  float bars=smoothstep(cut-.03,cut+.03,gap);
  vec3 low=mix(uC*vec3(1.,.18,.35),uC,.25),high=uC*vec3(1.15,1.05,.9);
  float disc=smoothstep(R,R-.035,d);
  c=mix(c,mix(low,high,smoothstep(.1,.95,y))*(.78+.25*uE),disc*mix(.06,1.,bars));
  vec2 g=floor(P.xy*7.),f=fract(P.xy*7.)-.5;float n=h(g);
  c+=vec3(1.,.85,.7)*step(.988,n)*smoothstep(.16,.0,length(f))*(.35+.35*sin(uT*1.4+n*900.))*(1.-disc)*smoothstep(-1.,2.5,p.y);
  c+=(h(gl_FragCoord.xy)-.5)*.0022;
  gl_FragColor=vec4(c,1.);${OUT}}`,
  }));
  sky.position.z = -16; sky.renderOrder = -5; sky.frustumCulled = false; cam.add(sky);

  // ---- the computer, its reflection and the floor
  const screenCanvas = document.createElement("canvas"); screenCanvas.width = PATCH.w * SHARP; screenCanvas.height = PATCH.h * SHARP;
  const ink = screenCanvas.getContext("2d")!, screenTex = new T.CanvasTexture(screenCanvas);
  screenTex.flipY = false; screenTex.colorSpace = T.SRGBColorSpace; screenTex.anisotropy = 4; screenTex.repeat.set(PATCH.sheet / PATCH.w, PATCH.sheet / PATCH.h);
  const [frontG, caseG] = unpack(bin);
  const plastic = (m: T.Texture, orm: T.Texture, normalMap: T.Texture, more: T.MeshStandardMaterialParameters = {}) =>
    new T.MeshStandardMaterial({ map: m, aoMap: orm, roughnessMap: orm, metalnessMap: orm, metalness: 1, roughness: 1, normalMap, ...more });
  const frontM = plastic(frontColour, frontOrm, frontNormal, { emissiveMap: screenTex, emissive: "#ffffff", emissiveIntensity: 1.9 });
  const caseM = plastic(caseColour, caseOrm, caseNormal);
  const pc = new T.Group(); pc.rotation.y = -Math.PI / 2; S.add(pc);
  for (const [g, m] of [[frontG, frontM], [caseG, caseM]] as const) { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; pc.add(o); }
  const mirror = new T.Group(); mirror.scale.y = -1; S.add(mirror);
  { const m = new T.Group(); m.rotation.copy(pc.rotation); // a dim reflection needs no fine shading
    const dull = (g: T.BufferGeometry, m1: T.Texture, more: T.MeshLambertMaterialParameters = {}) => new T.Mesh(g, new T.MeshLambertMaterial({ map: m1, ...more }));
    m.add(dull(frontG, frontColour, { emissiveMap: screenTex, emissive: "#ffffff", emissiveIntensity: 1.9 }), dull(caseG, caseColour)); mirror.add(m); }

  const flat = (size: number, m: T.Material, y: number, order: number) => { const o = new T.Mesh(new T.PlaneGeometry(size, size), m); o.rotation.x = -Math.PI / 2; o.position.y = y; o.renderOrder = order; S.add(o); return o; };
  flat(40, new T.ShaderMaterial({
    uniforms: { uT, uC, uE }, transparent: true, depthWrite: false, vertexShader: UV,
    fragmentShader: `uniform float uT,uE;uniform vec3 uC;varying vec2 v;varying vec3 P;
void main(){
  float d=length(P.xy);vec2 q=vec2(P.x,P.y-uT*.12)/.62;vec2 w=fwidth(q);
  vec2 l=abs(fract(q-.5)-.5)/w;float line=1.-min(min(l.x,l.y),1.);line*=clamp(1.-max(w.x,w.y)*1.6,0.,1.);
  float halo=1.-min(min(l.x,l.y)/9.,1.);
  float under=exp(-dot(P.xy/vec2(1.05,1.45),P.xy/vec2(1.05,1.45))*1.1);
  float fade=smoothstep(10.,1.5,d);
  vec3 c=vec3(.010,.006,.006)+uC*uC*(line*.62+halo*halo*.06)*(1.+uE)*fade*(1.-.75*under);
  c+=uC*uC*.05*exp(-d*.45);
  float a=mix(.0,mix(.80,.93,smoothstep(.6,2.6,d)),smoothstep(11.,6.,d));
  gl_FragColor=vec4(c,max(a,line*fade*.8));${OUT}}`,
  }), 0, 1);
  const shade = flat(8, new T.ShadowMaterial({ color: "#000000", opacity: 0.55 }), 0.002, 2); shade.receiveShadow = true;

  // ---- sparks drifting up around it
  const N = 70, spots = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const a = i * 2.39996, q = 1.5 + ((i * 7919) % 97) / 97 * 2.4; spots.set([Math.cos(a) * q, ((i * 104729) % 89) / 89 * 3.2, Math.sin(a) * q], i * 3); }
  const dots = new T.BufferGeometry(); dots.setAttribute("position", new T.BufferAttribute(spots, 3));
  const uP = { value: 1 };
  const sparks = new T.Points(dots, new T.ShaderMaterial({
    uniforms: { uT, uC, uE, uP }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: "uniform float uT,uP;varying float a;void main(){vec3 p=position;float k=fract(p.y*3.17);p.y=mod(p.y+uT*(.05+.09*k),3.2);p.x+=sin(uT*.5+k*20.)*.12;a=smoothstep(0.,.5,p.y)*smoothstep(3.2,2.2,p.y)*(.35+.65*k);vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=uP*(2.+5.*k)*9./-m.z;}",
    fragmentShader: `uniform vec3 uC;uniform float uE;varying float a;void main(){float d=length(gl_PointCoord-.5);float f=smoothstep(.5,0.,d);gl_FragColor=vec4(mix(uC,vec3(1.),.3)*f*f*a*(1.+uE),1.);${OUT}}`,
  }));
  sparks.frustumCulled = false; S.add(sparks);

  // ---- light: warm key from the left, the sun behind as a rim
  S.add(new T.HemisphereLight("#ffe2c8", "#1a0f0c", 0.5));
  const key = new T.SpotLight("#fff0dd", 135, 20, 0.42, 0.8, 2); key.position.set(-3.4, 5.2, 4.6); key.target.position.set(0, 0.8, 0);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; key.shadow.radius = 6; key.shadow.camera.near = 3; key.shadow.camera.far = 12; S.add(key, key.target);
  const rim = new T.DirectionalLight(PHOSPHOR.idle, 3.2); rim.position.set(3.5, 2.2, -3.5); S.add(rim);
  r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;

  // ---- size
  let quality = 1;
  function size() {
    const box = host.getBoundingClientRect(), at = stage.getBoundingClientRect(), w = Math.max(1, box.width), h = Math.max(1, box.height), narrow = at.width >= w - 4;
    const unit = Math.min(at.width / 3.55, at.height / (narrow ? 2.6 : 3.1)); // px per world unit at the computer
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75) * quality); r.setSize(w, h);
    cam.aspect = w / h; cam.fov = T.MathUtils.radToDeg(2 * Math.atan(h / (2 * DIST * unit)));
    cam.setViewOffset(w, h, w / 2 - (at.left - box.left + at.width / 2), h / 2 - (at.top - box.top + at.height * (narrow ? 0.54 : 0.47)), w, h);
    uP.value = r.getPixelRatio() * Math.min(1, unit / 160);
  }

  // ---- interaction
  const state: ScreenState = { typed: 0, dots: 0, result: null, since: 0 };
  const goal = new T.Color(PHOSPHOR.idle);
  let tx = 0, ty = 0, mx = 0, my = 0, drag: number | null = null, yaw = 0, energy = 0, painted = -1, now = 0;
  const onMove = (e: PointerEvent) => { tx = e.clientX / window.innerWidth * 2 - 1; ty = e.clientY / window.innerHeight * 2 - 1; if (drag !== null) { yaw = T.MathUtils.clamp(yaw + (e.clientX - drag) * 0.007, -2.4, 2.4); drag = e.clientX; if (still) draw(); } };
  const onDown = (e: PointerEvent) => { drag = e.clientX; canvas.style.cursor = "grabbing"; };
  const onUp = () => { drag = null; canvas.style.cursor = "grab"; };
  canvas.style.touchAction = "pan-y"; canvas.style.cursor = "grab"; // a finger still scrolls the page up and down
  canvas.addEventListener("pointerdown", onDown); window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", onUp); window.addEventListener("pointercancel", onUp);

  function tick(t: number, dt: number) {
    now = t; uT.value = t; uE.value = energy;
    energy *= Math.exp(-dt * 1.8); state.typed *= Math.exp(-dt * 0.9);
    if (state.result === "fail" && t - state.since > 2.4) { state.result = null; goal.set(PHOSPHOR.idle); }
    uC.value.lerp(goal, still ? 1 : Math.min(1, dt * 5));
    rim.color.copy(uC.value);
    mx += (tx - mx) * 0.05; my += (ty - my) * 0.05;
    if (drag === null && !still) yaw *= Math.exp(-dt * 0.6);
    const turn = TURN + yaw + (still ? 0 : Math.sin(t * 0.4) * 0.09 + mx * 0.2), tilt = TILT + (still ? 0 : my * 0.06);
    cam.position.set(-Math.sin(turn) * Math.cos(tilt) * DIST, AIM + Math.sin(tilt) * DIST, Math.cos(turn) * Math.cos(tilt) * DIST); cam.lookAt(0, AIM, 0);
    if (still || painted < 0 || t - painted > 0.12) {
      ink.setTransform(1, 0, 0, 1, 0, 0); ink.fillStyle = "#000000"; ink.shadowBlur = 0; ink.globalAlpha = 1; ink.fillRect(0, 0, screenCanvas.width, screenCanvas.height);
      ink.save(); ink.scale(SHARP, SHARP); ink.beginPath(); ink.roundRect(PATCH.x, PATCH.y, SCREEN_H, SCREEN_W, 150); ink.clip();
      ink.transform(0, 1, 1, 0, PATCH.x, PATCH.y); // across the screen runs down the sheet
      paintScreen(ink, t, text, state); ink.restore();
      screenTex.needsUpdate = true; painted = t;
    }
  }
  /** Reduced motion: a fixed moment, late enough for the terminal to be written out. */
  function draw() { if (!compiled) return; tick(10.2, 0); r.render(S, cam); }

  // ---- loop: stops while scrolled out of view, and lowers the resolution a little if the device cannot keep up
  let frame = 0, last = 0, count = 0, slow = 0, from = 0, start = 0, visible = true, ready = false, compiled = false, gone = false;
  function loop(ms: number) {
    frame = visible ? requestAnimationFrame(loop) : 0;
    start ||= ms;
    const t = (ms - start) / 1000; tick(t, Math.min(0.05, Math.max(0, t - last))); last = t; r.render(S, cam);
    if (!ready) { ready = true; onReady(); from = ms + 2500; }
    if (ms < from) count = 0;
    else if (ms - from > 1200) {
      slow = count / (ms - from) * 1000 < 40 && document.visibilityState === "visible" ? slow + 1 : 0;
      if (slow > 1 && quality > 0.8) { quality -= 0.1; slow = 0; size(); }
      from = ms; count = 0;
    }
    count++;
  }
  const seen = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; if (visible && !frame && compiled && !still) { from = performance.now() + 1000; frame = requestAnimationFrame(loop); } });
  const resized = new ResizeObserver(() => { size(); if (!compiled) return; if (still) draw(); else r.render(S, cam); });
  host.appendChild(canvas); size(); resized.observe(host); resized.observe(stage);
  if (!still) seen.observe(host);
  // shaders compile in the background: doing it on the first draw would freeze the form for seconds on slow machines
  void r.compileAsync(S, cam).then(() => {
    if (gone) return;
    compiled = true;
    if (still) { draw(); onReady(); } else if (visible) frame = requestAnimationFrame(loop);
  });

  let settle: number | undefined;
  return {
    typing(count) { energy = Math.min(1, energy + 0.35); state.typed = 1; state.dots = count; if (still) draw(); },
    result(kind) {
      energy = 1.4; state.result = kind; state.typed = 0; state.since = still ? 9 : now; goal.set(PHOSPHOR[kind]); painted = -1;
      if (still) { draw(); window.clearTimeout(settle); if (kind === "fail") settle = window.setTimeout(() => { state.result = null; goal.set(PHOSPHOR.idle); draw(); }, 2400); }
    },
    dispose() {
      gone = true; cancelAnimationFrame(frame); visible = false; window.clearTimeout(settle); seen.disconnect(); resized.disconnect();
      window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onUp);
      S.traverse((o) => { if (o instanceof T.Mesh || o instanceof T.Points) { (o.geometry as T.BufferGeometry).dispose(); (o.material as T.Material).dispose(); } });
      for (const m of [frontColour, frontOrm, frontNormal, caseColour, caseOrm, caseNormal, screenTex]) m.dispose();
      S.environment?.dispose(); key.shadow.map?.dispose(); r.dispose(); r.forceContextLoss(); canvas.remove();
    },
  };
}
