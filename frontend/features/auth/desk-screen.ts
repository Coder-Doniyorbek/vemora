/** What the monitor on the login desk shows: a code editor about VEMORA's work, then the sign-in result. Plain 2D canvas. */
export const SCREEN_W = 1280, SCREEN_H = 730;

export type AuthResult = "ok" | "fail";
export type ScreenText = {
  files: string[]; imports: string; list: string; services: string[]; fn: string; client: string; problem: string; listen: string; expert: string; solve: string;
  terminal: string; output: string; ports: string; errors: string; done: string; log: string[]; typing: string; welcome: string; fail: string;
};
/** `typed` fades 1 → 0 after a keystroke; `dots` is only how many characters there are, never what they are. */
export type ScreenState = { typed: number; dots: number; result: AuthResult | null; since: number };

type Token = [text: string, colour: string];
const W = SCREEN_W, H = SCREEN_H;
const WHITE = "#d7dae0", PURPLE = "#c792ea", BLUE = "#82aaff", GREEN = "#c3e88d", ORANGE = "#f78c6c", YELLOW = "#ffcb6b", CYAN = "#89ddff";

function code(x: ScreenText): Token[][] {
  return [
    [["import", PURPLE], [" { ", CYAN], [x.imports, WHITE], [" } ", CYAN], ["from ", PURPLE], ['"vemora"', GREEN]], [],
    [["const ", PURPLE], [x.list, YELLOW], [" = [", CYAN]],
    ...x.services.map((s): Token[] => [[`  "${s}"`, GREEN], [",", CYAN]]),
    [["];", CYAN]], [],
    [["export async function ", PURPLE], [x.fn, BLUE], ["(", CYAN], [x.client, ORANGE], [") {", CYAN]],
    [["  const ", PURPLE], [x.problem, WHITE], [" = ", CYAN], ["await ", PURPLE], [`${x.client}.`, WHITE], [x.listen, BLUE], ["();", CYAN]],
    [["  return ", PURPLE], [`${x.expert}.`, WHITE], [x.solve, BLUE], [`(${x.problem});`, CYAN]],
    [["}", CYAN]],
  ];
}

export function paintScreen(g: CanvasRenderingContext2D, t: number, x: ScreenText, s: ScreenState) {
  const rect = (c: string, a: number, b: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
  const font = (size: number, weight = 500) => { g.font = `${weight} ${size}px Consolas, Menlo, "DejaVu Sans Mono", monospace`; };
  const write = (c: string, v: string, a: number, b: number) => { g.fillStyle = c; g.fillText(v, a, b); };
  g.textBaseline = "middle"; g.textAlign = "left"; g.globalAlpha = 1;
  rect("#12131c", 0, 0, W, H); rect("#0c0d14", 0, 0, 56, H); rect("#161824", 56, 0, 224, H); rect("#0e0f17", 280, 0, W, 44); rect("#1d2030", 280, 0, 210, 44); rect("#ff8a3d", 280, 0, 210, 3);

  // tabs, side icons, file tree
  font(19); write("#e8eaf2", `${x.fn}.ts`, 306, 24); write("#6b7080", `${x.list}.ts`, 520, 24); write("#6b7080", "login.tsx", 690, 24);
  g.lineWidth = 3; for (let i = 0; i < 6; i++) { g.strokeStyle = i ? "#4d5266" : "#ff9d5c"; g.strokeRect(18, 24 + i * 58, 20, 20); }
  font(16, 700); write("#8a90a5", "VEMORA", 76, 26); font(18);
  x.files.forEach((f, i) => { const open = i === 7; if (open) rect("#262a3d", 56, 54 + i * 34, 224, 32); write(open ? "#ffffff" : f.startsWith("▾") ? "#c9cddb" : "#9aa0b4", f, 72, 70 + i * 34); });

  // code that writes itself, waits, then starts over
  const lines = code(x), total = lines.reduce((n, l) => n + 1 + l.reduce((a, [v]) => a + v.length, 0), 0);
  let left = Math.floor((t * 26) % (total + 150));
  font(22);
  for (const [i, line] of lines.entries()) {
    const y = 78 + i * 33; let at = 342;
    write("#3f4458", String(i + 1).padStart(2), 296, y);
    for (const [v, c] of line) { const part = v.slice(0, Math.max(0, left)); write(c, part, at, y); at += g.measureText(part).width; left -= v.length; }
    if (--left < 0) { if (t % 1 < 0.55) rect("#ffb27a", at + 2, y - 13, 11, 26); break; }
  }

  // terminal
  rect("#0b0c13", 280, 494, W, 204); rect("#2a2e42", 280, 494, W, 2);
  font(16, 700); let tab = 304; for (const [i, v] of [x.terminal, x.output, x.ports].entries()) { write(i ? "#5b6075" : "#e8eaf2", v, tab, 518); tab += g.measureText(v).width + 34; }
  font(20); const first = Math.floor(t * 0.9), tag = `[${x.done}]`, gap = 380 + g.measureText(tag).width + 16;
  for (let i = 0; i < 5; i++) { const j = first + i, y = 550 + i * 30; write("#5b6075", `14:${String(10 + (j % 50)).padStart(2, "0")}`, 304, y); write("#4ade80", tag, 380, y); write("#c9cddb", x.log[j % x.log.length] ?? "", gap, y); }
  rect("#b8602a", 0, 700, W, 30); font(16, 700); write("#ffffff", `main    ✓ ${x.errors}`, 18, 716); write("#ffffff", "UTF-8    TypeScript    VEMORA", 970, 716);

  if (s.typed > 0.02) {
    g.globalAlpha = Math.min(1, s.typed * 3); rect("#1d2030", 860, 70, 380, 104); rect("#ff8a3d", 860, 70, 5, 104);
    font(20, 700); write("#ffffff", x.typing, 888, 102); write("#ffb27a", "• ".repeat(Math.min(15, s.dots)), 888, 144); g.globalAlpha = 1;
  }
  if (s.result) {
    const ok = s.result === "ok";
    g.globalAlpha = Math.min(1, Math.max(0, t - s.since) * 4); rect(ok ? "#0d0f18f2" : "#1c0a0df2", 0, 0, W, H); g.textAlign = "center";
    font(120, 700); write(ok ? "#4ade80" : "#ff6b5e", ok ? "✓" : "✕", W / 2, 260);
    g.font = "700 84px Georgia, serif"; g.fillStyle = "#ffffff"; g.fillText(ok ? x.welcome : x.fail, W / 2, 420, W - 80);
    g.textAlign = "left"; g.globalAlpha = 1;
  }
}
