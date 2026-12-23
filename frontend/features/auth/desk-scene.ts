import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { paintScreen, SCREEN_H, SCREEN_W, type AuthResult, type ScreenState, type ScreenText } from "./desk-screen";

/**
 * The login page's 3D gaming desk: monitor, tower with spinning fans, RGB keyboard, speakers and mouse,
 * all modelled here (no downloaded model). Loaded on demand, so the form never waits for it.
 * No post-processing: glows are additive planes, which keeps it smooth on integrated graphics.
 */
type V3 = [number, number, number];
type Glow = { uniforms?: Record<string, { value: unknown }>; declare?: string; side?: T.Side; see?: boolean; add?: boolean };

export type Desk = {
  /** The visitor typed: light runs through the keyboard and the screen shows this many dots (never the text). */
  typing: (dots: number) => void;
  result: (r: AuthResult) => void;
  dispose: () => void;
};
export type DeskOptions = {
  /** Element that receives the canvas and sets its size. */
  host: HTMLElement;
  /** Area the desk is centred in and scaled to. */
  stage: HTMLElement;
  text: ScreenText;
  /** Reduced motion: one still picture, redrawn only when something changes. */
  still: boolean;
  onReady: () => void;
};

const TINT: Record<AuthResult, string> = { ok: "#1fd873", fail: "#ff1e1e" };
const DIST = 14.66, AIM = 1.45;

/** Throws when the browser has no WebGL. */
export function createDesk({ host, stage, text, still, onReady }: DeskOptions): Desk {
  const r = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }), canvas = r.domElement;
  r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.1; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
  const S = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 80), rig = new T.Group(); S.add(rig);
  S.background = new T.Color("#07060c");
  cam.position.set(0, 5.1, 14.2); cam.lookAt(0, AIM, 0); cam.updateMatrixWorld();
  const uV = { value: cam.matrixWorldInverse.clone() }; // the backdrop stays put while the camera orbits
  const uT = { value: 0 }, uE = { value: 0 }, uC = { value: new T.Vector4(0, 0, 0, 0) };
  // ---- environment: soft boxes in a dark studio
  { const e = new T.Scene(); e.add(new T.Mesh(new T.SphereGeometry(20, 48, 32), new T.ShaderMaterial({ side: T.BackSide, vertexShader: "varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: `varying vec3 d;float L(vec3 l,float k){return exp(k*(dot(normalize(d),normalize(l))-1.));}void main(){vec3 c=mix(vec3(.012,.012,.02),vec3(.11,.11,.15),smoothstep(-.3,1.,d.y));c+=vec3(1.,.95,.9)*3.6*L(vec3(-.3,1.,.5),16.);c+=vec3(.55,.35,1.)*1.6*L(vec3(-1.,.35,.1),14.);c+=vec3(.3,.6,1.)*1.2*L(vec3(1.,.4,.5),18.);c+=vec3(1.)*.8*L(vec3(.2,.35,1.),30.);gl_FragColor=vec4(c,1.);}` })));
    const p = new T.PMREMGenerator(r); S.environment = p.fromScene(e, .02).texture; p.dispose(); }
  const std = (color: string, roughness = .5, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const M = { black: std("#101116", .42, .3), matte: std("#0c0d11", .72), dark: std("#1a1b22", .35, .6), metal: std("#33353f", .3, .9), rubber: std("#08080b", .85), red: std("#c4121c", .28, .35) };
  const add = (g: T.BufferGeometry, m: T.Material | T.Material[], p: V3 = [0, 0, 0], q: T.Object3D = rig, rot?: V3) => { const o = new T.Mesh(g, m); o.position.set(...p); if (rot) o.rotation.set(...rot); o.castShadow = o.receiveShadow = true; q.add(o); return o; };
  const box = (w: number, h: number, d: number, rad = .04, s = 3) => new RoundedBoxGeometry(w, h, d, s, rad);
  // rainbow by hue; uC tints it green after a granted sign-in and red after a refused one
  const RB = `uniform vec4 uC;vec3 rb(float h){vec3 c=clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.);return mix(mix(c*c*(3.-2.*c),vec3(1.),.06),uC.rgb,uC.a);}`;
  const glow = (body: string, x: Glow = {}) => new T.ShaderMaterial({ uniforms: { uT, uE, uC, ...x.uniforms }, transparent: !!x.see, side: x.side ?? T.FrontSide, depthWrite: !x.see, vertexShader: "varying vec2 v;varying vec3 P;varying vec3 N;void main(){v=uv;P=position;N=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: `uniform float uT,uE;${x.declare ?? ""}varying vec2 v;varying vec3 P;varying vec3 N;${RB}void main(){${body}
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`, ...(x.add ? { blending: T.AdditiveBlending } : {}) });
  const tex = (w: number, h: number, f: (g: CanvasRenderingContext2D, w: number, h: number) => void) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d")!; f(g, w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  // ---- desk
  const wood = tex(1024, 512, (g, w, h) => { g.fillStyle = "#4a4a50"; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { const k = rnd(); g.fillStyle = `rgba(${k > .5 ? "255,255,255" : "0,0,0"},${rnd() * .055})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 60, 1 + rnd() * 1.5); } for (let i = 0; i < 60; i++) { const x = rnd() * w, y = rnd() * h, R = 40 + rnd() * 120, q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, `rgba(${rnd() > .5 ? "120,120,130" : "15,15,20"},.13)`); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(x - R, y - R, 2 * R, 2 * R); } });
  add(box(10.4, .26, 4.5, .05), new T.MeshStandardMaterial({ map: wood, roughness: .58, metalness: .15 }), [0, -.13, .25]);
  add(new T.BoxGeometry(10.2, .025, .02), glow("gl_FragColor=vec4(rb(v.x*.5+.58-uT*.04)*(1.3+uE),1.);"), [0, -.275, 2.42]).castShadow = false;

  // ---- monitor
  const mon = new T.Group(); mon.position.set(-.95, 2.28, -.65); mon.rotation.x = -.03; rig.add(mon);
  add(box(5.1, 2.98, .14, .05), M.black, [0, 0, 0], mon); add(box(4.2, 2.1, .22, .1), M.matte, [0, 0, -.14], mon);
  const screenCanvas = document.createElement("canvas"); screenCanvas.width = SCREEN_W; screenCanvas.height = SCREEN_H;
  const ink = screenCanvas.getContext("2d")!, screenTex = new T.CanvasTexture(screenCanvas); screenTex.colorSpace = T.SRGBColorSpace; screenTex.anisotropy = 8;
  const face2d = add(new T.PlaneGeometry(4.96, 2.8), new T.MeshBasicMaterial({ map: screenTex, toneMapped: false }), [0, .035, .0725], mon); face2d.castShadow = face2d.receiveShadow = false;
  add(box(.62, 1.5, .16, .05), M.dark, [-.95, 1.0, -.86]); add(box(.8, .07, .9, .03), M.dark, [-.95, .05, -.75]);
  for (const s of [-1, 1]) add(box(1.75, .07, .3, .03), M.dark, [-.95 + s * .82, .05, -.28], rig, [0, -s * .5, 0]);

  // ---- keyboard: light plate below, dark caps above, glowing legends
  const kb = new T.Group(); kb.position.set(-1.35, .07, 1.35); kb.rotation.set(.045, .05, 0); rig.add(kb);
  add(box(3.75, .13, 1.36, .05), M.black, [0, 0, 0], kb);
  const wave = "float h=P.x*.2+P.y*.1-uT*.13;";
  add(new T.PlaneGeometry(3.62, 1.23), glow(wave + "float rp=exp(-pow((length(P.xy)-(1.-min(uE,1.))*2.6)*3.,2.))*min(uE*3.,1.);gl_FragColor=vec4(rb(h)*(.85+uE*.5)+rp*.9,1.);"), [0, .069, 0], kb, [-Math.PI / 2, 0, 0]).castShadow = false;
  const rows: number[][] = [Array(15).fill(1), [...Array(13).fill(1), 2], [1.5, ...Array(12).fill(1), 1.5], [1.75, ...Array(11).fill(1), 2.25], [2.25, ...Array(10).fill(1), 1.75, 1], [1.25, 1.25, 1.25, 6.25, 1, 1, 1, 1, 1]];
  const names: string[][] = ["Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Prt Del", "` 1 2 3 4 5 6 7 8 9 0 - = ←", "Tab Q W E R T Y U I O P [ ] \\", "Caps A S D F G H J K L ; ' ↵", "Shift Z X C V B N M , . / Shift ↑", "Ctrl ⊞ Alt V·E·M·O·R·A Alt Fn ← ↓ →"].map((x) => x.split(" "));
  const U = 3.56 / 15, RZ = 1.18 / 6, kc = document.createElement("canvas"); kc.width = 1424; kc.height = 472; const kg = kc.getContext("2d")!; kg.fillStyle = "#fff"; kg.textAlign = "center"; kg.textBaseline = "middle";
  const capM = std("#15161c", .5, .1);
  rows.forEach((row, j) => { let x = 0; row.forEach((w, i) => { const cx = (x + w / 2) * U - 1.78, cz = (j + .5) * RZ - .59; add(box(w * U - .034, .1, RZ - .034, .022, 2), capM, [cx, .135, cz], kb); const s = names[j]?.[i] ?? ""; kg.font = `700 ${s.length > 6 ? 30 : s.length > 1 ? 21 : 34}px Arial`; kg.fillText(s, (x + w / 2) * 1424 / 15, (j + .5) * 472 / 6); x += w; }); });
  const kt = new T.CanvasTexture(kc); kt.anisotropy = 8;
  add(new T.PlaneGeometry(3.56, 1.18), glow(wave + "float a=texture2D(m,v).a;gl_FragColor=vec4(mix(rb(h),vec3(1.),.25)*1.5,a);", { see: true, uniforms: { m: { value: kt } }, declare: "uniform sampler2D m;" }), [0, .187, 0], kb, [-Math.PI / 2, 0, 0]).castShadow = false;

  const spill = (w: number, d: number, z: number, col: string, y: number, p: [number, number], ry: number) => { add(new T.PlaneGeometry(w + z * 2, d + z * 2), glow(`vec2 q=abs(P.xy)-vec2(${(w / 2).toFixed(3)},${(d / 2).toFixed(3)});float o=length(max(q,0.));float f=pow(max(0.,1.-o/${z.toFixed(3)}),2.6);gl_FragColor=vec4((${col})*f,f);`, { see: true, add: true }), [p[0], y, p[1]], rig, [-Math.PI / 2, 0, ry]).castShadow = false; };
  spill(3.7, 1.3, .62, "rb(P.x*.2+P.y*.1-uT*.13)*(.34+uE*.5)", .006, [-1.35, 1.36], .05);
  // ---- pad and mouse
  const pad = tex(1024, 640, (g, w, h) => { g.fillStyle = "#0d0716"; g.fillRect(0, 0, w, h); const C = 9, R = 6, P: [number, number][] = []; for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) P.push([(i + (i % C ? rnd() - .5 : 0) * .85) * w / C, (j + (j % R ? rnd() - .5 : 0) * .85) * h / R]); const tri = (a: number, b: number, c: number) => { g.beginPath(); [a, b, c].forEach((k, i) => (i ? g.lineTo(...P[k]!) : g.moveTo(...P[k]!))); g.closePath(); const q = rnd(); g.fillStyle = q > .72 ? "#4c1d95" : q > .45 ? "#2a1158" : "#140a26"; g.fill(); g.strokeStyle = "#9d5cff"; g.lineWidth = q > .6 ? 5 : 2; g.stroke(); }; for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) { const a = j * (C + 1) + i; tri(a, a + 1, a + C + 1); tri(a + 1, a + C + 1, a + C + 2); } });
  const rr = (w: number, h: number, q: number) => { const s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + q, y); s.lineTo(x + w - q, y); s.quadraticCurveTo(x + w, y, x + w, y + q); s.lineTo(x + w, y + h - q); s.quadraticCurveTo(x + w, y + h, x + w - q, y + h); s.lineTo(x + q, y + h); s.quadraticCurveTo(x, y + h, x, y + h - q); s.lineTo(x, y + q); s.quadraticCurveTo(x, y, x + q, y); return s; };
  pad.repeat.set(1 / 2.5, 1 / 1.55); pad.offset.set(.5, .5); add(new T.ExtrudeGeometry(rr(2.5, 1.55, .12), { depth: .025, bevelEnabled: false }), [new T.MeshStandardMaterial({ map: pad, roughness: .8, emissiveMap: pad, emissive: "#fff", emissiveIntensity: .35 }), M.rubber], [2.0, .003, 1.42], rig, [-Math.PI / 2, 0, -.05]);
  const ms = new T.Group(); ms.position.set(2.05, .03, 1.4); ms.rotation.y = .18; rig.add(ms);
  const mg = new T.SphereGeometry(1, 48, 32); { const p = mg.getAttribute("position"); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = 1 - .16 * Math.exp(-z * z * 7), sq = (a: number) => Math.sign(a) * Math.pow(Math.abs(a), .82); p.setXYZ(i, sq(x) * .205 * f, Math.max(y, -.05) * (.2 + .035 * z), sq(z) * .36); } mg.computeVertexNormals(); }
  add(mg, M.red, [0, .04, 0], ms); add(box(.012, .02, .3, .004, 1), M.rubber, [0, .222, -.19], ms, [.28, 0, 0]); add(new T.CylinderGeometry(.045, .045, .035, 20), M.rubber, [0, .2, -.2], ms, [0, 0, Math.PI / 2]);
  add(new T.TorusGeometry(.2, .012, 8, 40), glow("gl_FragColor=vec4(vec3(1.,.18,.12)*1.8,1.);"), [0, .035, .03], ms, [Math.PI / 2, 0, 0]).scale.y = 1.72;

  spill(.3, .55, .32, "vec3(1.,.12,.08)*.5", .034, [2.05, 1.42], .18);
  // ---- rings and fans
  const ringG = (R: number, w: number) => new T.TorusGeometry(R, w, 12, 64), ringM = glow("float a=atan(P.y,P.x)/6.2832;gl_FragColor=vec4(rb(a+uT*.22)*(1.35+uE),1.);");
  const bladeM = glow("float a=atan(P.y,P.x)/6.2832,q=length(P.xy);float l=.35+.65*abs(normalize(N).z);gl_FragColor=vec4(mix(rb(a+uT*.1),vec3(.9,.93,1.),.35)*l*(.25+.95*q),1.);", { side: T.DoubleSide });
  const bladeG = (() => { const s = new T.Shape(); s.moveTo(.2, -.07); s.quadraticCurveTo(.6, -.3, .9, -.06); s.quadraticCurveTo(.93, .12, .86, .27); s.quadraticCurveTo(.55, .1, .2, .1); return new T.ExtrudeGeometry(s, { depth: .03, bevelEnabled: false, curveSegments: 10 }); })(), spin: T.Object3D[] = [];
  const bladesG = mergeGeometries(Array.from({ length: 9 }, (_, i) => bladeG.clone().rotateX(.38).rotateZ(i * 6.2832 / 9)));
  const halos = new Map<string, T.Material>(); function halo(R: number, p: V3, q: T.Object3D, k = .55) { const m = halos.get(R + "," + k) ?? glow(`float d=length(P.xy)/${R.toFixed(3)};float a=atan(P.y,P.x)/6.2832;float f=exp(-abs(d-1.)*(d<1.?7.:4.2))*smoothstep(2.4,1.5,d);gl_FragColor=vec4(rb(a+uT*.22)*f*${k.toFixed(2)}*(1.+uE),f);`, { see: true, add: true }); halos.set(R + "," + k, m); add(new T.PlaneGeometry(R * 4.8, R * 4.8), m, p, q).castShadow = false; }
  function fan(R: number, p: V3, q: T.Object3D, rot?: V3) { const f = new T.Group(); f.position.set(...p); if (rot) f.rotation.set(...rot); q.add(f); add(new T.CircleGeometry(R * 1.06, 40), M.rubber, [0, 0, -.05], f); const b = new T.Group(); b.add(new T.Mesh(bladesG, bladeM)); b.scale.setScalar(R); f.add(b); spin.push(b); add(new T.CylinderGeometry(R * .27, R * .27, .07, 32), M.dark, [0, 0, .035], f, [Math.PI / 2, 0, 0]); add(ringG(R, R * .055), ringM, [0, 0, .02], f).castShadow = false; add(ringG(R * .24, R * .03), ringM, [0, 0, .075], f).castShadow = false; halo(R, [0, 0, .09], f); }

  // ---- speakers
  const cone = std("#17181f", .6, .2);
  for (const [x, ry] of [[-4.1, .22], [2.28, -.12]] as const) { const s = new T.Group(); s.position.set(x, .8, -.35); s.rotation.y = ry; rig.add(s); add(box(.74, 1.6, .7, .06), M.black, [0, 0, 0], s); for (const [y, R] of [[-.28, .25], [.36, .14]] as const) { add(ringG(R, .022), ringM, [0, y, .355], s).castShadow = false; halo(R, [0, y, .37], s, .5); add(new T.CylinderGeometry(R * .93, R * .4, .1, 40, 1, true), new T.MeshStandardMaterial({ color: "#1b1c24", roughness: .5, side: T.BackSide }), [0, y, .31], s, [Math.PI / 2, 0, 0]); add(new T.CircleGeometry(R * .97, 40), cone, [0, y, .352], s); add(new T.SphereGeometry(R * .42, 24, 16), M.dark, [0, y, .335], s).scale.z = .6; } }

  // ---- PC tower (front faces the viewer, glass on its left side)
  const pc = new T.Group(); pc.position.set(3.95, 1.92, -.25); pc.rotation.y = .1; rig.add(pc); const W = 1.66, H = 3.72, D = 3.1;
  add(box(W, .1, D, .03), M.dark, [0, H / 2, 0], pc); add(box(W, .12, D, .03), M.dark, [0, -H / 2, 0], pc); add(box(.06, H, D, .02), M.black, [W / 2, 0, 0], pc); add(box(W, H, .06, .02), M.black, [0, 0, -D / 2], pc);
  for (const z of [-D / 2 + .05, D / 2 - .06]) add(box(.1, H, .11, .02), M.dark, [-W / 2 + .05, 0, z], pc);
  add(box(W, H, .1, .03), M.black, [0, 0, D / 2 - .02], pc);
  for (const y of [1.12, -.04]) fan(.52, [.06, y, D / 2 + .06], pc);
  add(box(1.2, .62, .05, .04), M.matte, [.06, -1.22, D / 2 + .04], pc);
  const logo = tex(256, 128, (g) => { g.fillStyle = "#000"; g.fillRect(0, 0, 256, 128); g.fillStyle = "#fff"; g.font = "700 92px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("V", 128, 70); });
  add(new T.PlaneGeometry(1.0, .5), glow("float a=texture2D(m,v).r;gl_FragColor=vec4(vec3(1.,.55,.2)*1.7*a,a);", { see: true, uniforms: { m: { value: logo } }, declare: "uniform sampler2D m;" }), [.06, -1.22, D / 2 + .068], pc).castShadow = false;
  for (let i = 0; i < 3; i++) add(ringG(.045, .011), glow("gl_FragColor=vec4(vec3(1.,.6,.15)*1.6,1.);"), [-.7, 1.2 - i * .26, D / 2 + .035], pc);
  add(new T.PlaneGeometry(1.5, 1.1), glow("float d=length(P.xy*vec2(1.,1.35));float f=exp(-d*5.)*smoothstep(.7,.3,d);gl_FragColor=vec4(vec3(1.,.42,.12)*f*.6,f);", { see: true, add: true }), [.06, -1.22, D / 2 + .075], pc).castShadow = false;
  { // inside
    const g = new T.Group(); pc.add(g);
    add(new T.BoxGeometry(.04, 2.7, 2.3), std("#14161f", .5, .3), [.5, .4, -.2], g);
    for (let i = 0; i < 16; i++) add(box(.09, .08 + rnd() * .3, .08 + rnd() * .4, .015, 1), rnd() > .5 ? M.metal : M.dark, [.44, -.75 + rnd() * 2.2, -1.1 + rnd() * 1.8], g);
    for (let i = 0; i < 4; i++) { add(box(.28, .95, .055, .015, 1), M.dark, [.34, 1.0, .32 + i * .12], g); add(new T.BoxGeometry(.03, .95, .06), glow("gl_FragColor=vec4(rb(v.y*.6-uT*.25)*1.7,1.);"), [.19, 1.0, .32 + i * .12], g); }
    fan(.36, [.2, 1.0, -.35], g, [0, -Math.PI / 2, 0]); fan(.42, [.1, 1.1, -D / 2 + .1], g);
    add(box(.75, .34, 2.15, .05), M.black, [.05, -.3, -.15], g); add(box(.05, .24, 1.9, .02), M.red, [-.34, -.3, -.15], g); add(box(.04, .05, 1.7, .015), glow("gl_FragColor=vec4(vec3(1.,.12,.08)*2.,1.);"), [-.37, -.18, -.15], g);
    for (const z of [-.75, .3]) fan(.3, [.02, -.49, z], g, [Math.PI / 2, 0, 0]);
    add(box(1.45, .72, D - .2, .03), M.matte, [0, -1.42, -.05], g);
    const L = new T.PointLight("#c9bcff", 15, 4.6, 1.6); L.position.set(-.35, .9, .5); pc.add(L);
    const gl = add(new T.BoxGeometry(.02, H - .1, D - .16), new T.MeshPhysicalMaterial({ color: "#1b1c2a", roughness: .04, metalness: 0, transparent: true, opacity: .16, envMapIntensity: 1.6, depthWrite: false }), [-W / 2, 0, 0], pc); gl.castShadow = false;
    for (const x of [-1, 1]) for (const z of [-1, 1]) add(box(.22, .1, .3, .02), M.rubber, [x * .62, -H / 2 - .06, z * 1.2], pc);
  }

  // ---- cables
  const cable = (pts: V3[], w = .022) => { add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), 60, w, 8), M.rubber); };
  cable([[-1.6, .06, .7], [-1.7, .03, .35], [-2.6, .03, .2], [-3.2, .03, -.2], [-2.5, .03, -1.2], [-1.5, .03, -1.9]]); cable([[2.0, .05, 1.05], [1.75, .04, .6], [1.2, .03, .35], [1.35, .03, -.3], [.9, .03, -1.2], [.5, .03, -1.9]], .018);
  cable([[-3.95, .15, -.7], [-3.6, .03, -1.2], [-2.6, .03, -1.4], [-1.6, .03, -1.7]]); cable([[2.2, .15, -.7], [1.7, .03, -1.2], [1.1, .03, -1.5]]); cable([[-.95, 1.2, -1.0], [-.7, .4, -1.3], [.4, .04, -1.5], [2.6, .04, -1.7]], .03);

  // ---- backdrop: thin flowing lines
  { const g: number[] = [], N = 26; for (let i = 0; i < N; i++) for (let k = 0; k < 110; k++) for (const q of [k, k + 1]) g.push(q / 110, i / N, 0); const b = new T.BufferGeometry(); b.setAttribute("position", new T.Float32BufferAttribute(g, 3));
    const l = new T.LineSegments(b, new T.ShaderMaterial({ uniforms: { uT, uV }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: "uniform float uT;uniform mat4 uV;varying float a;void main(){float x=position.x,i=position.y;vec3 p=vec3((x-.5)*30.,sin(x*5.+i*2.4+uT*.12)*(1.6+i*2.2)+cos(x*9.-i*3.+uT*.09)*.7+i*4.+1.,-7.-i*2.);a=smoothstep(0.,.2,x)*smoothstep(1.,.7,x)*(.10+.25*i);gl_Position=projectionMatrix*uV*vec4(p,1.);}", fragmentShader: "varying float a;void main(){gl_FragColor=vec4(vec3(.50,.30,1.)*a,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" })); l.frustumCulled = false; S.add(l); }

  // soft violet glow behind the desk
  { const b = new T.Mesh(new T.PlaneGeometry(80, 50), new T.ShaderMaterial({ uniforms: { uV }, depthWrite: false, vertexShader: "uniform mat4 uV;varying vec2 v;void main(){v=position.xy;gl_Position=projectionMatrix*uV*vec4(position.x-1.,position.y+1.,-12.,1.);}", fragmentShader: "varying vec2 v;void main(){float d=length(v*vec2(.075,.12));vec3 c=mix(vec3(.040,.020,.095),vec3(.0045,.004,.0085),smoothstep(0.,1.,d));c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)*.002;gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" })); b.frustumCulled = false; b.renderOrder = -2; S.add(b); }
  // ---- merge everything that never moves on its own: far fewer draw calls
  rig.updateMatrixWorld(true);
  const groups = new Map<T.Material, T.Mesh[]>();
  rig.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const m = o.material as T.Material | T.Material[];
    if (Array.isArray(m) || !(m instanceof T.MeshStandardMaterial) || m.transparent || m.map) return;
    groups.set(m, [...(groups.get(m) ?? []), o]);
  });
  for (const [m, list] of groups) {
    add(mergeGeometries(list.map((o) => {
      const src = o.geometry as T.BufferGeometry, g = src.index ? src.toNonIndexed() : src.clone();
      for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal") g.deleteAttribute(k);
      return g.applyMatrix4(o.matrixWorld);
    })), m);
    list.forEach((o) => { o.removeFromParent(); o.geometry.dispose(); });
  }
  // ---- light
  S.add(new T.HemisphereLight("#a9a6d8", "#15121f", .95)); const key = new T.SpotLight("#fff0e0", 430, 30, .55, .7, 2); key.position.set(-3.5, 9.5, 6.5); key.target.position.set(0, .4, 0); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.radius = 5; key.shadow.camera.near = 4; key.shadow.camera.far = 20; rig.add(key, key.target);
  const face = new T.PointLight("#8fb0ff", 9, 6, 1.7); face.position.set(-.95, 1.9, .7); rig.add(face); const rim = new T.DirectionalLight("#8a5cff", 2.4); rim.position.set(-6, 4, -5); S.add(rim);
  r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true;

  // ---- size
  let quality = 1;
  function size() {
    const box = host.getBoundingClientRect(), at = stage.getBoundingClientRect(), w = Math.max(1, box.width), h = Math.max(1, box.height), narrow = at.width >= w - 4;
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.75) * quality); r.setSize(w, h);
    cam.aspect = w / h; cam.fov = T.MathUtils.radToDeg(2 * Math.atan(h / (2 * 15.5 * (at.width / (narrow ? 11.3 : 11.9)))));
    cam.setViewOffset(w, h, w / 2 - (at.left - box.left + at.width / 2 - (narrow ? 8 : 6)), h / 2 - (at.top - box.top + at.height * .5), w, h);
  }

  // ---- interaction
  const state: ScreenState = { typed: 0, dots: 0, result: null, since: 0 };
  let tx = 0, ty = 0, mx = 0, my = 0, drag: number | null = null, yaw = 0, energy = 0, painted = -1, now = 0;
  const onMove = (e: PointerEvent) => { tx = e.clientX / window.innerWidth * 2 - 1; ty = e.clientY / window.innerHeight * 2 - 1; if (drag !== null) { yaw = T.MathUtils.clamp(yaw + (e.clientX - drag) * .006, -1.1, 1.1); drag = e.clientX; if (still) draw(); } };
  const onDown = (e: PointerEvent) => { drag = e.clientX; canvas.style.cursor = "grabbing"; };
  const onUp = () => { drag = null; canvas.style.cursor = "grab"; };
  canvas.style.touchAction = "pan-y"; canvas.style.cursor = "grab"; // a finger still scrolls the page up and down
  canvas.addEventListener("pointerdown", onDown); window.addEventListener("pointermove", onMove); window.addEventListener("pointerup", onUp); window.addEventListener("pointercancel", onUp);

  function tick(t: number, dt: number) {
    now = t; uT.value = t; uE.value = energy;
    energy *= Math.exp(-dt * 1.8); state.typed *= Math.exp(-dt * .9);
    if (state.result === "fail" && t - state.since > 2.4) state.result = null;
    uC.value.w += ((state.result ? .85 : 0) - uC.value.w) * (still ? 1 : Math.min(1, dt * 5));
    mx += (tx - mx) * .05; my += (ty - my) * .05;
    if (drag === null && !still) yaw *= Math.exp(-dt * .7);
    const turn = still ? .1 + yaw : .1 + Math.sin(t * .35) * .07 + mx * .16 + yaw, tilt = still ? .2612 : .2612 - my * .05;
    cam.position.set(-Math.sin(turn) * Math.cos(tilt) * DIST, AIM + Math.sin(tilt) * DIST, Math.cos(turn) * Math.cos(tilt) * DIST); cam.lookAt(0, AIM, 0);
    for (const b of spin) b.rotation.z = -t * 5;
    if (still || painted < 0 || t - painted > .15) { paintScreen(ink, t, text, state); screenTex.needsUpdate = true; painted = t; }
  }
  /** Reduced motion: a fixed moment, late enough for the code on the screen to be written out. */
  function draw() { if (!compiled) return; tick(14, 0); r.render(S, cam); }

  // ---- loop: stops while scrolled out of view, and lowers the resolution a little if the device cannot keep up
  let frame = 0, last = 0, count = 0, slow = 0, from = 0, visible = true, ready = false, compiled = false, gone = false;
  function loop(ms: number) {
    frame = visible ? requestAnimationFrame(loop) : 0;
    const t = ms / 1000; tick(t, Math.min(.05, Math.max(0, t - last))); last = t; r.render(S, cam);
    if (!ready) { ready = true; onReady(); from = ms + 2500; }
    if (ms < from) count = 0;
    else if (ms - from > 1200) {
      slow = count / (ms - from) * 1000 < 40 && document.visibilityState === "visible" ? slow + 1 : 0;
      if (slow > 1 && quality > .8) { quality -= .1; slow = 0; size(); }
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
    typing(dots) { energy = Math.min(1, energy + .4); state.typed = 1; state.dots = dots; if (still) draw(); },
    result(kind) {
      energy = 1.6; state.result = kind; state.typed = 0; state.since = still ? 13 : now;
      const c = new T.Color(TINT[kind]); uC.value.set(c.r, c.g, c.b, uC.value.w);
      if (still) { draw(); window.clearTimeout(settle); if (kind === "fail") settle = window.setTimeout(() => { state.result = null; draw(); }, 2400); }
    },
    dispose() {
      gone = true; cancelAnimationFrame(frame); visible = false; window.clearTimeout(settle); seen.disconnect(); resized.disconnect();
      window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); window.removeEventListener("pointercancel", onUp);
      S.traverse((o) => {
        if (!(o instanceof T.Mesh || o instanceof T.LineSegments)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as T.Material[]) { if (m instanceof T.MeshStandardMaterial || m instanceof T.MeshBasicMaterial) m.map?.dispose(); m.dispose(); }
      });
      S.environment?.dispose(); key.shadow.map?.dispose(); r.dispose(); r.forceContextLoss(); canvas.remove();
    },
  };
}
