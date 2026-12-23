/** What the retro computer on the login page shows: a glowing terminal about VEMORA's work, then the sign-in result. Plain 2D canvas. */
export const SCREEN_W = 1080, SCREEN_H = 904;

export type AuthResult = "ok" | "fail";
export type ScreenText = { services: string[]; done: string; prompt: string; typing: string; welcome: string; fail: string };
/** `typed` fades 1 → 0 after a keystroke; `dots` is only how many characters there are, never what they are. */
export type ScreenState = { typed: number; dots: number; result: AuthResult | null; since: number };

export const PHOSPHOR = { idle: "#ff9a3c", ok: "#4dff9a", fail: "#ff4a3d" } as const;

/** 5×7 dot-matrix letters, one string per row. */
const GLYPHS: Record<string, string[]> = {
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
};

function logo(g: CanvasRenderingContext2D, word: string, x: number, y: number, dot: number, shown: number) {
  [...word].forEach((ch, n) => GLYPHS[ch]?.forEach((row, j) => [...row].forEach((on, i) => {
    if (on === "1" && n * 6 + i < shown) g.fillRect(x + (n * 6 + i) * dot, y + j * dot, dot - 3, dot - 3);
  })));
}

const LOOP = 16; // seconds until the terminal starts over

export function paintScreen(g: CanvasRenderingContext2D, t: number, x: ScreenText, s: ScreenState) {
  const W = SCREEN_W, H = SCREEN_H, colour = PHOSPHOR[s.result ?? "idle"];
  const font = (size: number) => { g.font = `700 ${size}px Consolas, Menlo, "DejaVu Sans Mono", monospace`; };
  g.globalAlpha = 1; g.textBaseline = "middle"; g.textAlign = "left";
  g.fillStyle = s.result === "ok" ? "#03150b" : s.result === "fail" ? "#190504" : "#160a03"; g.fillRect(0, 0, W, H);
  g.fillStyle = colour; g.strokeStyle = colour; g.shadowColor = colour; g.shadowBlur = 8;

  if (s.result) {
    const ok = s.result === "ok", since = Math.max(0, t - s.since);
    g.globalAlpha = Math.min(1, since * 4); g.textAlign = "center"; g.lineWidth = 26; g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath();
    if (ok) { g.moveTo(W / 2 - 110, 330); g.lineTo(W / 2 - 30, 415); g.lineTo(W / 2 + 120, 225); }
    else { g.moveTo(W / 2 - 90, 230); g.lineTo(W / 2 + 90, 410); g.moveTo(W / 2 + 90, 230); g.lineTo(W / 2 - 90, 410); }
    g.stroke(); font(104); g.fillText(ok ? x.welcome : x.fail, W / 2, 590, W - 190);
  } else {
    const at = t % LOOP;
    logo(g, "VEMORA", 104, 110, 24, at * 40);
    g.globalAlpha = 0.7; g.fillRect(104, 318, Math.min(1, Math.max(0, at - 0.8) * 2) * 870, 5); g.globalAlpha = 1;
    // each service types itself in, then gets its tick
    font(52);
    x.services.forEach((v, i) => {
      const age = at - 1.4 - i * 1.3; if (age < 0) return;
      const y = 404 + i * 80; g.fillText(`> ${v}`.slice(0, Math.floor(age * 32)), 104, y);
      if (age > 0.9) { g.textAlign = "right"; g.fillText(`[${x.done}]`, 974, y); g.textAlign = "left"; }
    });
    const y = 404 + x.services.length * 80 + 36, busy = s.typed > 0.02, line = busy ? `${x.typing} ` : `${x.prompt} `;
    if (at > 1.4 + x.services.length * 1.3 || busy) {
      font(52); g.fillText(line, 104, y);
      const end = 104 + g.measureText(line).width, dots = busy ? "•".repeat(Math.min(12, s.dots)) : ""; g.fillText(dots, end, y);
      if (busy || t % 1 < 0.55) g.fillRect(end + g.measureText(dots).width + 4, y - 28, 27, 54);
    }
  }
  // tube: scan lines, a slow bright band, darker corners
  g.shadowBlur = 0; g.globalAlpha = 1;
  g.fillStyle = "rgba(0,0,0,.26)"; for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
  const band = ((t * 0.16) % 1.3) * H, glow = g.createLinearGradient(0, band - 130, 0, band);
  glow.addColorStop(0, "rgba(255,200,150,0)"); glow.addColorStop(1, "rgba(255,200,150,.07)"); g.fillStyle = glow; g.fillRect(0, band - 130, W, 130);
  const edge = g.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.82);
  edge.addColorStop(0, "rgba(0,0,0,0)"); edge.addColorStop(1, "rgba(0,0,0,.75)"); g.fillStyle = edge; g.fillRect(0, 0, W, H);
}
