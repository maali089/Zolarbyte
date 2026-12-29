/**
 * Energiehaus – Geometrie und Projektion.
 *
 * Das Haus ist in echten Metern modelliert (x = Traufseite nach rechts, y = Höhe,
 * z = Tiefe nach hinten) und wird mit einer festen Perspektivkamera in ein SVG
 * projiziert. Das läuft beim Build bzw. auf dem Server – im Browser kommt nur
 * fertiges SVG an. Reines TypeScript ohne React, damit es auch im Vorschau-Skript
 * (scripts/render-house.ts) und in Tests direkt läuft.
 */

type V = [number, number, number];
export type Pt = { x: number; y: number };

/* ---------- Kamera ---------- */

const CAM: V = [23, 8.6, -21.5];
const TARGET: V = [6.4, 2.9, 3.2];

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

const FWD = norm(sub(TARGET, CAM));
const RIGHT = norm(cross([0, 1, 0], FWD));
const UP = cross(FWD, RIGHT);

function raw(p: V): [number, number] {
  const d = sub(p, CAM);
  const zc = dot(d, FWD);
  return [dot(d, RIGHT) / zc, -dot(d, UP) / zc];
}

/* Bildausschnitt (Gesamtansicht): Haus, Anbau, Garage mit Stellplatz, Wärmepumpe */
const FRAME: V[] = [
  [-1.6, 0, -2.4],
  [-1.6, 9.3, 4.25],
  [16.8, 0, -3.4],
  [22.9, 0, -0.6],
  [22.9, 1.6, 5.2],
  [19.4, 3.1, 6.6],
  [-2.8, 6.5, 6],
  [11.4, 9.2, 4.25],
];

export const VIEW_W = 1000;
const PAD = 26;
const bounds = FRAME.map(raw).reduce(
  (b, [x, y]) => ({ x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), y0: Math.min(b.y0, y), y1: Math.max(b.y1, y) }),
  { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity },
);
const SCALE = (VIEW_W - 2 * PAD) / (bounds.x1 - bounds.x0);
export const VIEW_H = Math.round((bounds.y1 - bounds.y0) * SCALE + 2 * PAD);

const r1 = (n: number) => Math.round(n * 10) / 10;

export function P(p: V): Pt {
  const [x, y] = raw(p);
  return { x: r1((x - bounds.x0) * SCALE + PAD), y: r1((y - bounds.y0) * SCALE + PAD) };
}

/** Horizont: Projektion eines sehr fernen Punkts auf Augenhöhe */
const HORIZON_Y = P([CAM[0], CAM[1], 4000]).y;

export const poly = (pts: V[]) => pts.map((p, i) => `${i ? "L" : "M"}${P(p).x} ${P(p).y}`).join("") + "Z";
export const line = (pts: V[]) => pts.map((p, i) => `${i ? "L" : "M"}${P(p).x} ${P(p).y}`).join("");

/** Prozentuale Lage eines Punkts – für HTML-Beschriftungen über dem SVG */
export function pct(p: V) {
  const q = P(p);
  return { left: r1((q.x / VIEW_W) * 1000) / 10, top: r1((q.y / VIEW_H) * 1000) / 10 };
}

/** Lokales, affines Koordinatensystem einer kleinen Fläche (für drehende Teile) */
function frameMatrix(origin: V, ex: V, ey: V) {
  const o = raw(origin);
  const a = raw([origin[0] + ex[0], origin[1] + ex[1], origin[2] + ex[2]]);
  const b = raw([origin[0] + ey[0], origin[1] + ey[1], origin[2] + ey[2]]);
  const m = [(a[0] - o[0]) * SCALE, (a[1] - o[1]) * SCALE, (b[0] - o[0]) * SCALE, (b[1] - o[1]) * SCALE];
  const O = P(origin);
  return `matrix(${m.map((n) => n.toFixed(2)).join(" ")} ${O.x} ${O.y})`;
}

/* ---------- Licht und Material ---------- */

const LIGHT = norm([-0.55, 0.85, -0.7]);

function hex(c: string) {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lit(color: string, normal: V, amb = 0.62) {
  const k = amb + (1 - amb) * Math.max(0, dot(norm(normal), LIGHT));
  const [r, g, b] = hex(color).map((c) => Math.round(Math.min(255, c * k)));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const N = {
  front: [0, 0, -1] as V,
  right: [1, 0, 0] as V,
  top: [0, 1, 0] as V,
  roof: norm([0, Math.cos((35 * Math.PI) / 180), -Math.sin((35 * Math.PI) / 180)]),
};

const M = {
  plaster: "#efede8",
  plinth: "#5d5f65",
  roof: "#3a3c42",
  fascia: "#2a2b30",
  frame: "#2c2e34",
  wood: "#9a7656",
  woodDark: "#7d5f45",
  inner: "#dcd8d0",
  floor: "#b8b1a5",
  cut: "#1e1e23",
  device: "#f1f1ef",
  cabinet: "#c9ccd1",
  battery: "#3a3d45",
  hp: "#e6e8ea",
  pave: "#8c8a85",
  pad: "#a3a19b",
};

/* ---------- Bausteine ---------- */

type Part = string;

const path = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}"${extra ? ` ${extra}` : ""}/>`;

/** Quader: sichtbar sind Vorderseite (z0), rechte Seite (x1) und Oberseite (y1) */
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: string, cls = "") {
  const c = cls ? ` class="${cls}"` : "";
  return `<g${c}>${[
    path(poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]), lit(color, N.top)),
    path(poly([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]]), lit(color, N.right)),
    path(poly([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]), lit(color, N.front)),
  ].join("")}</g>`;
}

/** Fenster in der Vorderfassade (z = Fassadenebene) */
function windowFront(x0: number, x1: number, y0: number, y1: number, z: number, mullions: number[] = [], id = "") {
  const f = 0.07;
  const zf = z - 0.012;
  const parts = [
    path(poly([[x0, y0, zf], [x1, y0, zf], [x1, y1, zf], [x0, y1, zf]]), M.frame),
    path(poly([[x0 + f, y0 + f, zf], [x1 - f, y0 + f, zf], [x1 - f, y1 - f, zf], [x0 + f, y1 - f, zf]]), `url(#${id}glassF)`),
    ...mullions.map((m) =>
      path(poly([[m - 0.035, y0, zf], [m + 0.035, y0, zf], [m + 0.035, y1, zf], [m - 0.035, y1, zf]]), M.frame),
    ),
  ];
  return parts.join("");
}

function windowSide(z0: number, z1: number, y0: number, y1: number, x: number, id = "") {
  const f = 0.07;
  const xf = x + 0.012;
  return [
    path(poly([[xf, y0, z0], [xf, y0, z1], [xf, y1, z1], [xf, y1, z0]]), M.frame),
    path(poly([[xf, y0 + f, z0 + f], [xf, y0 + f, z1 - f], [xf, y1 - f, z1 - f], [xf, y1 - f, z0 + f]]), `url(#${id}glassS)`),
  ].join("");
}

/** Warmes Innenlicht für den Abendzustand */
function glowFront(x0: number, x1: number, y0: number, y1: number, z: number) {
  const f = 0.08;
  const zf = z - 0.015;
  return poly([[x0 + f, y0 + f, zf], [x1 - f, y0 + f, zf], [x1 - f, y1 - f, zf], [x0 + f, y1 - f, zf]]);
}

function glowSide(z0: number, z1: number, y0: number, y1: number, x: number) {
  const f = 0.08;
  const xf = x + 0.015;
  return poly([[xf, y0 + f, z0 + f], [xf, y0 + f, z1 - f], [xf, y1 - f, z1 - f], [xf, y1 - f, z0 + f]]);
}

/** Ziergras: Halme als Kurven, Größe folgt der Perspektive */
function tuft(x: number, z: number, h: number, seed: number, color = "#6d7a5c") {
  const base = P([x, 0, z]);
  const top = P([x, h, z]);
  const px = base.y - top.y;
  const blades: string[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * 2 - 1;
    const jitter = Math.sin(seed * 12.9 + i * 7.3) * 0.18;
    const lean = (t + jitter) * px * 0.55;
    const hh = px * (0.72 + 0.28 * Math.cos(t * 1.4 + seed));
    const bx = base.x + t * px * 0.12;
    blades.push(
      `M${r1(bx)} ${base.y}Q${r1(bx + lean * 0.25)} ${r1(base.y - hh * 0.6)} ${r1(bx + lean)} ${r1(base.y - hh)}`,
    );
  }
  return `<path d="${blades.join("")}" fill="none" stroke="${color}" stroke-width="${r1(Math.max(1, px * 0.05))}" stroke-linecap="round"/>`;
}

/** Strauch: weiche, überlappende Formen */
function shrub(x: number, z: number, r: number, seed: number) {
  const c = P([x, r * 0.8, z]);
  const e = P([x + r, r * 0.8, z]);
  const rp = Math.abs(e.x - c.x) * 1.15;
  const blobs = [
    [0, 0, 1, "#2c3829"],
    [-0.45, 0.18, 0.7, "#27322a"],
    [0.5, 0.15, 0.72, "#313f2e"],
    [0.12, -0.32, 0.62, "#3b4a35"],
  ] as const;
  return blobs
    .map(
      ([dx, dy, s, col], i) =>
        `<ellipse cx="${r1(c.x + dx * rp + Math.sin(seed + i) * 2)}" cy="${r1(c.y + dy * rp)}" rx="${r1(rp * s)}" ry="${r1(rp * s * 0.78)}" fill="${col}"/>`,
    )
    .join("");
}

/** Laubbaum: Stamm mit Ästen und weicher Krone */
function tree(x: number, z: number, height: number, tone = 0) {
  const base = P([x, 0, z]);
  const top = P([x, height, z]);
  const h = base.y - top.y;
  const out: string[] = [];
  out.push(
    `<path d="M${base.x} ${base.y}L${r1(base.x + h * 0.02)} ${r1(base.y - h * 0.55)}M${r1(base.x + h * 0.01)} ${r1(base.y - h * 0.3)}L${r1(base.x - h * 0.12)} ${r1(base.y - h * 0.62)}M${r1(base.x + h * 0.015)} ${r1(base.y - h * 0.4)}L${r1(base.x + h * 0.14)} ${r1(base.y - h * 0.66)}" stroke="#3b342c" stroke-width="${r1(h * 0.025)}" stroke-linecap="round" fill="none"/>`,
  );
  const shades = tone ? ["#1c271f", "#18221b", "#202d23", "#253327"] : ["#223024", "#1d291f", "#26352a", "#2b3b2d"];
  const crowns = [
    [0, 0.72, 0.3],
    [-0.15, 0.66, 0.22],
    [0.16, 0.64, 0.22],
    [0.03, 0.86, 0.2],
  ] as const;
  crowns.forEach(([dx, dy, r], i) => {
    out.push(`<circle cx="${r1(base.x + dx * h)}" cy="${r1(base.y - dy * h)}" r="${r1(r * h)}" fill="${shades[i]}"/>`);
  });
  return out.join("");
}

/** Hecke als Quader mit weicher Oberkante */
function hedge(x0: number, x1: number, z0: number, z1: number, h: number) {
  const bumps: string[] = [];
  const n = Math.max(2, Math.round((x1 - x0) / 0.9));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const c = P([x, h, z0]);
    const e = P([x + 0.5, h, z0]);
    const r = Math.max(1.5, Math.abs(e.x - c.x));
    bumps.push(`<ellipse cx="${c.x}" cy="${c.y}" rx="${r1(r)}" ry="${r1(r * 0.42)}" fill="#2a3826"/>`);
  }
  return box(x0, x1, 0, h, z0, z1, "#2c3a29") + bumps.join("");
}

/* ---------- Maße des Hauses ---------- */

const T35 = Math.tan((35 * Math.PI) / 180);
const S35 = Math.sin((35 * Math.PI) / 180);
const C35 = Math.cos((35 * Math.PI) / 180);
const HW = 11; // Hausbreite (Traufseite)
const HD = 8.5; // Haustiefe
const RZ = HD / 2; // First
const OV = 0.4; // Dachüberstand Traufe
const GV = 0.35; // Dachüberstand Ortgang
const WALL_TOP = 6 - OV * T35 + 0.06; // Wand endet unter der Dachfläche
const EAVE_Y = 6 - OV * T35;
const RIDGE_Y = 6 + RZ * T35;
const TH = 0.24;
const ROOF_LEN = (RZ + OV) / C35;

/** Punkt auf der vorderen Dachfläche: s entlang der Traufe, t hangaufwärts */
const roofPt = (s: number, t: number, lift = 0.03): V => [s, EAVE_Y + t * S35 + lift * C35, -OV + t * C35 - lift * S35];

/* Anbau mit Technikraum (Schnitt an der Vorderseite) */
const AX0 = HW;
const AX1 = 15.6;
const AWALL = 0.3;
const AZ_BACK = 2.2; // Rückwand des Technikraums
const AFLOOR = 0.12;
const ACEIL = 2.78;
const ATOP = 3.05;

/* Wärmepumpe vor der Fassade */
const HP = { x0: 0.75, x1: 1.95, y0: 0.18, y1: 1.08, z0: -1.45, z1: -1.0 };

/* Garage rechts neben dem Anbau, Stellplatz mit Wallbox daneben */
const G = { x0: 15.75, x1: 19.15, z0: 0, z1: 6.4, wall: 2.7, top: 2.95 };
const DOOR = { x0: 16.2, x1: 18.7, y1: 2.15 };
/** Wallbox an der Garagen-Seitenwand, Gehäusemitte ca. 1,2 m über Boden */
const WB = { x0: G.x1, x1: G.x1 + 0.14, y0: 0.97, y1: 1.45, z0: 0.5, z1: 0.86 };
/** Auto auf dem Stellplatz: gerade und mittig eingeparkt, Heck zur Straße, Ladeanschluss hinten links */
const CAR_POSE = { x: 20.03, z: 0.45, yaw: 0, width: 1.9, length: 4.75 };
/**
 * Limousinen-Proportion: Die Karosserie ist als hohes Crossover-Heck modelliert
 * (Dach bei 1,64 m). Oberhalb des Stoßfängers wird sie auf Limousinenhöhe
 * (Dach ca. 1,44 m) gestaucht – Glas, Heckklappe und Leuchten wandern mit.
 */
const SEDAN = { from: 0.55, k: (1.44 - 0.55) / (1.64 - 0.55) };
/** Punkt in Wagenkoordinaten: u quer (0 = links), y Höhe, d vom Heck nach vorn */
function carPt(u: number, y: number, d: number): V {
  const c = Math.cos(CAR_POSE.yaw);
  const s = Math.sin(CAR_POSE.yaw);
  const yy = y > SEDAN.from ? SEDAN.from + (y - SEDAN.from) * SEDAN.k : y;
  return [CAR_POSE.x + u * c + d * s, yy, CAR_POSE.z - u * s + d * c];
}
function carDir(du: number, dd: number): V {
  const c = Math.cos(CAR_POSE.yaw);
  const s = Math.sin(CAR_POSE.yaw);
  return [du * c + dd * s, 0, -du * s + dd * c];
}
const CAR = (() => {
  const pts = [carPt(0, 0, 0), carPt(CAR_POSE.width, 0, 0), carPt(0, 0, CAR_POSE.length), carPt(CAR_POSE.width, 0, CAR_POSE.length)];
  return {
    x0: Math.min(...pts.map((p) => p[0])),
    x1: Math.max(...pts.map((p) => p[0])),
    z0: Math.min(...pts.map((p) => p[2])),
    z1: Math.max(...pts.map((p) => p[2])),
  };
})();
/**
 * Tiefe der gewölbten Heckfläche (vom Heck nach vorn) je Querposition u und Höhe y:
 * Stoßfänger unten eingezogen, Heckklappe oben nach vorn geneigt, Ecken rund (stärker zur Schulter hin).
 */
function carRearD(u: number, y: number) {
  const t = Math.abs((2 * u) / CAR_POSE.width - 1);
  const top = Math.max(0, Math.min(1, (y - 0.92) / 0.3));
  const plan = (0.23 + 0.05 * top) * Math.pow(t, 4);
  const base = 0.025 + 0.12 * Math.pow(Math.max(0, (0.65 - y) / 0.35), 2) + 0.13 * top * top;
  return base + plan;
}
/** Die Karosserie zieht sich am unteren Stoßfänger und oberhalb der Schulter ein. */
function carRearPt(u: number, y: number, lift = 0.006): V {
  const inset = 0.1 * Math.pow(Math.max(0, (0.65 - y) / 0.35), 2) + 0.1 * Math.pow(Math.max(0, (y - 0.85) / 0.37), 2);
  return carPt(inset + (u / CAR_POSE.width) * (CAR_POSE.width - 2 * inset), y, carRearD(u, y) - lift);
}
const PORT: V = carRearPt(0.09, 1.025, 0.025);

/* PV-Feld: 2 Reihen × 7 Module hochkant */
const MOD_W = 1.134;
const MOD_H = 1.722;
const GAP = 0.025;
const COLS = 7;
const ROWS = 2;
const PV_S0 = (HW - (COLS * MOD_W + (COLS - 1) * GAP)) / 2;
const PV_T0 = 0.95;

/* ---------- Energiefluss-Pfade (3D) ---------- */

const PV_SR = PV_S0 + COLS * (MOD_W + GAP) - GAP; // rechte Kante des Feldes
const rowMid = (r: number) => PV_T0 + r * (MOD_H + GAP) + MOD_H / 2;

/**
 * Solarstrom als Schlange über alle Module: obere Reihe von rechts nach links,
 * Wendung im linken Modul, untere Reihe von links nach rechts, dann hinunter
 * zum Wechselrichter. Schematisch, kein Verdrahtungsplan.
 */
function pvString(): V[] {
  const pts: V[] = [];
  const turn = 0.32; // Wendepunkte liegen innerhalb des äußeren Moduls
  for (let r = ROWS - 1, dir = -1; r >= 0; r--, dir = -dir) {
    const a = dir < 0 ? PV_SR - turn : PV_S0 + turn;
    const b = dir < 0 ? PV_S0 + turn : PV_SR - turn;
    pts.push(roofPt(a, rowMid(r), 0.06), roofPt(b, rowMid(r), 0.06));
  }
  return pts;
}

export const FLOW_POINTS = {
  /** PV-Feld → Wechselrichter */
  pv: [
    ...pvString(),
    roofPt(10.75, rowMid(0), 0.05),
    roofPt(10.75, 0.05, 0.05),
    [10.75, 2.62, -0.06],
    [11.02, 2.62, 0.0],
    [11.02, 2.62, 2.14],
    [12.9, 2.62, 2.14],
    [12.9, 2.08, 2.0],
  ] as V[],
  /** Wechselrichter → Zählerschrank / Verteilung */
  inv: [
    [12.6, 1.62, 1.98],
    [12.27, 1.62, 1.98],
  ] as V[],
  /** Verteilung → Haushalt (Hausinstallation) */
  house: [
    [11.35, 1.95, 2.08],
    [11.02, 1.95, 2.08],
    [11.02, 1.95, 0.0],
    [11.0, 2.9, -0.03],
    [5.9, 2.9, -0.03],
  ] as V[],
  /** Verteilung ↔ Speicher */
  bat: [
    [12.27, 0.62, 1.98],
    [13.5, 0.62, 1.98],
  ] as V[],
  /** Verteilung → Wärmepumpe */
  hp: [
    [11.35, 0.55, 2.08],
    [11.02, 0.55, 2.08],
    [11.02, 0.55, 0.0],
    [10.95, 0.3, -0.04],
    [2.45, 0.3, -0.04],
    [2.45, 0.3, -1.22],
    [HP.x1 + 0.01, 0.5, -1.22],
  ] as V[],
  /** Verteilung ↔ Netz (Hausanschluss von der Straße) */
  grid: [
    [11.75, 0.42, 1.94],
    [11.75, AFLOOR + 0.01, 1.94],
    [11.75, AFLOOR + 0.01, 0.0],
    [11.75, 0.03, -0.12],
    [11.75, 0.03, -3.3],
  ] as V[],
  /** Verteilung → Wallbox an der Garage */
  wb: [
    [12.2, 0.42, 1.94],
    [12.2, AFLOOR + 0.01, 1.94],
    [12.2, AFLOOR + 0.01, 0.0],
    [12.2, 0.03, -0.14],
    [G.x1 + 0.04, 0.03, -0.14],
    [G.x1 + 0.04, 0.03, 0.68],
    [G.x1 + 0.04, WB.y0, 0.68],
  ] as V[],
  /** Wärmepumpe → Heizung/Warmwasser (Wärme, nicht Strom) */
  heat: [
    [1.75, 0.82, HP.z1],
    [1.75, 0.82, -0.04],
    [3.05, 0.82, -0.04],
  ] as V[],
};

/** Umweltwärme aus der Außenluft: kurze Wellen, die in das Gerät ziehen */
function envWaves() {
  const lines: string[] = [];
  for (let i = 0; i < 3; i++) {
    const y = 0.42 + i * 0.25;
    const pts: V[] = [];
    for (let k = 0; k <= 12; k++) {
      const x = -1.25 + k * 0.16;
      pts.push([x, y + Math.sin(k * 1.15 + i) * 0.06, -1.25]);
    }
    lines.push(line(pts));
  }
  return lines;
}

/* ---------- Anker für Beschriftungen und Auswahlpunkte ---------- */

export const ANCHORS = {
  pv: pct(roofPt(HW / 2, PV_T0 + MOD_H * 1.05)),
  inverter: pct([12.9, 1.7, 1.98]),
  dist: pct([11.8, 1.4, 1.95]),
  battery: pct([13.92, 1.15, 1.75]),
  hp: pct([1.35, 0.7, -1.45]),
  house: pct([7.4, 3.9, -0.02]),
  grid: pct([11.75, 0.03, -3.3]),
  wallbox: pct([WB.x1, (WB.y0 + WB.y1) / 2, (WB.z0 + WB.z1) / 2]),
  env: pct([-0.9, 0.95, -1.25]),
};

/* ---------- Szene ---------- */

export function buildHouseSvg(id: string, opts: { backdrop?: boolean } = {}) {
  const o: Part[] = [];

  /* Verläufe */
  const g = (p: V) => P(p);
  const groundC = g([5, 0, 1]);
  o.push(`<defs>
<radialGradient id="${id}ground" cx="${groundC.x}" cy="${groundC.y}" r="${r1(VIEW_W * 0.9)}" gradientUnits="userSpaceOnUse" gradientTransform="translate(${groundC.x} ${groundC.y}) scale(1 0.42) translate(${-groundC.x} ${-groundC.y})">
<stop offset="0" stop-color="#2c3823"/><stop offset="0.6" stop-color="#1a2116"/><stop offset="1" stop-color="#0b0d0b" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}glassF" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5d6a78"/><stop offset="0.45" stop-color="#2a323d"/><stop offset="0.5" stop-color="#3b4553"/><stop offset="1" stop-color="#161b22"/></linearGradient>
<linearGradient id="${id}glassS" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#46505c"/><stop offset="0.5" stop-color="#20262e"/><stop offset="1" stop-color="#12161c"/></linearGradient>
<linearGradient id="${id}pv" x1="0" y1="1" x2="0.4" y2="0"><stop offset="0" stop-color="#151b2c"/><stop offset="0.6" stop-color="#1d2640"/><stop offset="1" stop-color="#2a3557"/></linearGradient>
<linearGradient id="${id}sheen" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="${id}night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05060c"/><stop offset="1" stop-color="#05060c" stop-opacity="0.7"/></linearGradient>
<linearGradient id="${id}eave" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.32"/></linearGradient>
<radialGradient id="${id}warm"><stop offset="0" stop-color="#ffd7a1"/><stop offset="1" stop-color="#f3a35c"/></radialGradient>
<radialGradient id="${id}lamp"><stop offset="0" stop-color="#ffd9a6" stop-opacity="0.5"/><stop offset="1" stop-color="#ffd9a6" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}sky" x1="0" y1="${r1(HORIZON_Y - 700)}" x2="0" y2="${r1(HORIZON_Y + 4)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#050506"/><stop offset="0.62" stop-color="#0d0710"/><stop offset="0.9" stop-color="#1d0b19"/><stop offset="1" stop-color="#2c1126"/></linearGradient>
<linearGradient id="${id}far" x1="0" y1="${r1(HORIZON_Y)}" x2="0" y2="${r1(HORIZON_Y + 260)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#17121a"/><stop offset="1" stop-color="#0b0d0b"/></linearGradient>
<linearGradient id="${id}carbody" x1="0" y1="0" x2="0.25" y2="1"><stop offset="0" stop-color="#f3f4f4"/><stop offset="0.42" stop-color="#dce0e3"/><stop offset="0.7" stop-color="#bec4ca"/><stop offset="1" stop-color="#858e98"/></linearGradient>
<linearGradient id="${id}carrear" x1="0.25" y1="0" x2="0.65" y2="1"><stop offset="0" stop-color="#fafbf9"/><stop offset="0.24" stop-color="#e8ebec"/><stop offset="0.46" stop-color="#cbd0d5"/><stop offset="0.64" stop-color="#e7e9e9"/><stop offset="1" stop-color="#a9b0b8"/></linearGradient>
<linearGradient id="${id}carglass" x1="0" y1="0" x2="0.65" y2="1"><stop offset="0" stop-color="#38424d"/><stop offset="0.3" stop-color="#1c252e"/><stop offset="1" stop-color="#0c1118"/></linearGradient>
<linearGradient id="${id}cartrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#373b40"/><stop offset="0.5" stop-color="#191d22"/><stop offset="1" stop-color="#2c3238"/></linearGradient>
</defs>`);

  /* Hintergrund (nur Einstieg): Abendhimmel, ferne Baumreihe, Wiese bis zum Horizont */
  if (opts.backdrop) {
    o.push(`<g class="h-backdrop">`);
    o.push(`<rect x="-4000" y="${r1(HORIZON_Y - 3000)}" width="9000" height="3002" fill="url(#${id}sky)"/>`);
    o.push(`<rect x="-4000" y="${r1(HORIZON_Y)}" width="9000" height="3000" fill="url(#${id}far)"/>`);
    const far: string[] = [];
    for (let i = 0; i < 60; i++) {
      const x = -90 + i * 3.6 + Math.sin(i * 2.7) * 1.2;
      const z = 70 + Math.sin(i * 1.9) * 8;
      const h = 8 + Math.abs(Math.sin(i * 0.83)) * 7;
      const b = P([x, 0, z]);
      const t = P([x, h, z]);
      const r = (b.y - t.y) * 0.42;
      far.push(`<circle cx="${b.x}" cy="${r1(t.y + r * 0.8)}" r="${r1(r)}"/>`);
      far.push(`<rect x="${r1(b.x - r * 0.08)}" y="${r1(t.y + r)}" width="${r1(Math.max(1, r * 0.16))}" height="${r1(b.y - t.y - r)}"/>`);
    }
    o.push(`<g fill="#0c0b0e">${far.join("")}</g>`);
    o.push(`</g>`);
  }

  /* Boden */
  o.push(`<g class="h-env-ground">`);
  o.push(path(poly([[-40, 0, -16], [60, 0, -16], [60, 0, 60], [-40, 0, 60]]), `url(#${id}ground)`));
  // Gehweg an der Grundstücksgrenze
  o.push(path(poly([[-24, 0.015, -6.4], [40, 0.015, -6.4], [40, 0.015, -4.9], [-24, 0.015, -4.9]]), "#2b2a28"));
  o.push(`<path d="${line([[-24, 0.02, -4.9], [40, 0.02, -4.9]])}" stroke="#3d3c38" stroke-width="1.2"/>`);
  // Terrasse
  o.push(path(poly([[5.6, 0.02, -2.7], [10.6, 0.02, -2.7], [10.6, 0.02, 0], [5.6, 0.02, 0]]), "#45433f"));
  for (let i = 1; i < 6; i++) {
    const x = 5.6 + i * 0.83;
    o.push(`<path d="${line([[x, 0.025, -2.7], [x, 0.025, 0]])}" stroke="#46443f" stroke-width="1"/>`);
  }
  // Weg zur Haustür
  o.push(path(poly([[3.25, 0.02, -4.9], [4.55, 0.02, -4.9], [4.55, 0.02, 0], [3.25, 0.02, 0]]), "#3a3936"));
  // Zufahrt vor Anbau und Garage, Stellplatz neben der Garage
  {
    const drive: V[] = [[11, 0.02, -4.9], [22.6, 0.02, -4.9], [22.6, 0.02, 5.5], [G.x1 + 0.25, 0.02, 5.5], [G.x1 + 0.25, 0.02, 0], [11, 0.02, 0]];
    o.push(path(poly(drive), "#34332f"));
    const joints: string[] = [];
    for (let z = -4.4; z < 5.5; z += 0.5) {
      const xa = z < 0 ? 11 : G.x1 + 0.25;
      joints.push(line([[xa, 0.025, z], [22.6, 0.025, z]]));
    }
    o.push(`<path d="${joints.join("")}" stroke="#3b3a35" stroke-width="0.8"/>`);
    // Stellplatz-Markierung
    o.push(`<path d="${line([[G.x1 + 0.3, 0.03, -0.4], [G.x1 + 0.3, 0.03, 5.3]])}${line([[22.5, 0.03, -0.4], [22.5, 0.03, 5.3]])}" stroke="#77756e" stroke-width="1.4" opacity="0.6"/>`);
  }
  // Kontaktschatten
  o.push(path(poly([[-0.4, 0.01, -0.35], [15.9, 0.01, -0.35], [15.9, 0.01, 8.9], [-0.4, 0.01, 8.9]]), "#000", 'opacity="0.35"'));
  o.push(`</g>`);

  /* Hintergrund: Hecke an der Grundstücksgrenze, Bäume hinter Haus und Garage */
  o.push(`<g class="h-plant">`);
  o.push(hedge(-9, 25, 11.2, 12, 1.5));
  o.push(tree(-6.8, 8.8, 5.2, 1));
  o.push(tree(-3.4, 3.4, 6.2));
  o.push(tree(20.8, 13.5, 6.4, 1));
  o.push(`</g>`);

  /* Haus: Giebelseite (x = 11) */
  o.push(`<g class="h-house">`);
  o.push(
    path(
      poly([[HW, 0, 0], [HW, 0, HD], [HW, WALL_TOP, HD], [HW, RIDGE_Y - TH, RZ], [HW, WALL_TOP, 0]]),
      lit(M.plaster, N.right),
    ),
  );
  o.push(windowSide(1.4, 2.7, 3.35, 5.0, HW, id));
  o.push(windowSide(5.2, 7.2, 3.35, 5.0, HW, id));
  o.push(windowSide(3.65, 4.85, 6.15, 7.75, HW, id));

  /* Haus: Vorderseite (z = 0) */
  o.push(path(poly([[0, 0, 0], [HW, 0, 0], [HW, WALL_TOP, 0], [0, WALL_TOP, 0]]), lit(M.plaster, N.front)));
  o.push(path(poly([[0, 0, -0.005], [HW, 0, -0.005], [HW, 0.32, -0.005], [0, 0.32, -0.005]]), lit(M.plinth, N.front)));
  // Holzverkleidung Obergeschoss rechts
  o.push(path(poly([[6.6, 2.95, -0.01], [HW, 2.95, -0.01], [HW, WALL_TOP, -0.01], [6.6, WALL_TOP, -0.01]]), lit(M.wood, N.front)));
  {
    const boards: string[] = [];
    for (let x = 6.78; x < HW; x += 0.19) boards.push(line([[x, 2.95, -0.012], [x, WALL_TOP, -0.012]]));
    o.push(`<path d="${boards.join("")}" stroke="${lit(M.woodDark, N.front)}" stroke-width="0.8" opacity="0.7"/>`);
  }
  o.push(windowFront(0.5, 1.5, 1.15, 2.35, 0, [], id));
  // Haustür mit Seitenteil
  o.push(path(poly([[3.3, 0.12, -0.012], [4.4, 0.12, -0.012], [4.4, 2.35, -0.012], [3.3, 2.35, -0.012]]), "#24252a"));
  o.push(path(poly([[4.18, 1.0, -0.016], [4.23, 1.0, -0.016], [4.23, 1.65, -0.016], [4.18, 1.65, -0.016]]), "#b9b9bd"));
  o.push(windowFront(4.45, 4.9, 0.12, 2.35, 0, [], id));
  o.push(windowFront(5.8, 10.4, 0.12, 2.45, 0, [7.33, 8.87], id));
  o.push(windowFront(0.9, 2.5, 3.35, 5.0, 0, [], id));
  o.push(windowFront(3.6, 5.2, 3.35, 5.0, 0, [], id));
  o.push(windowFront(7.4, 10.3, 3.35, 5.0, 0, [8.85], id));
  // Schatten unter Traufe und Ortgang
  o.push(path(poly([[0, WALL_TOP - 0.55, -0.02], [HW, WALL_TOP - 0.55, -0.02], [HW, WALL_TOP, -0.02], [0, WALL_TOP, -0.02]]), `url(#${id}eave)`));
  o.push(`</g>`);

  /* Abendlicht in den Fenstern (Zustand „Abend“) */
  const glows = [
    glowFront(0.5, 1.5, 1.15, 2.35, 0),
    glowFront(4.45, 4.9, 0.12, 2.35, 0),
    glowFront(5.8, 10.4, 0.12, 2.45, 0),
    glowFront(3.6, 5.2, 3.35, 5.0, 0),
    glowFront(7.4, 10.3, 3.35, 5.0, 0),
    glowSide(5.2, 7.2, 3.35, 5.0, HW),
  ];
  const glowMarkup = `<path class="h-glow" d="${glows.join("")}" fill="url(#${id}warm)"/>`;

  /* Dach */
  o.push(`<g class="h-roof">`);
  o.push(
    path(
      poly([[-GV, EAVE_Y, -OV], [HW + GV, EAVE_Y, -OV], [HW + GV, RIDGE_Y, RZ], [-GV, RIDGE_Y, RZ]]),
      lit(M.roof, N.roof),
    ),
  );
  {
    const rows: string[] = [];
    for (let t = 0.33; t < ROOF_LEN; t += 0.33) rows.push(line([roofPt(-GV, t, 0.005), roofPt(HW + GV, t, 0.005)]));
    o.push(`<path d="${rows.join("")}" stroke="#2c2e33" stroke-width="0.7" opacity="0.8"/>`);
  }
  // Traufe (Stirnbrett) und Ortgang
  o.push(path(poly([[-GV, EAVE_Y, -OV], [HW + GV, EAVE_Y, -OV], [HW + GV, EAVE_Y - TH, -OV], [-GV, EAVE_Y - TH, -OV]]), lit(M.fascia, N.front)));
  o.push(
    path(
      poly([[HW + GV, EAVE_Y, -OV], [HW + GV, RIDGE_Y, RZ], [HW + GV, EAVE_Y, HD + OV], [HW + GV, EAVE_Y - TH, HD + OV], [HW + GV, RIDGE_Y - TH, RZ], [HW + GV, EAVE_Y - TH, -OV]]),
      lit(M.fascia, N.right),
    ),
  );
  o.push(`<path d="${line([[-GV, RIDGE_Y + 0.04, RZ], [HW + GV, RIDGE_Y + 0.04, RZ]])}" stroke="#55575d" stroke-width="2.2" stroke-linecap="round"/>`);
  o.push(`</g>`);

  /* PV-Module */
  const modules: string[] = [];
  const cells: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const s0 = PV_S0 + c * (MOD_W + GAP);
      const t0 = PV_T0 + r * (MOD_H + GAP);
      modules.push(poly([roofPt(s0, t0), roofPt(s0 + MOD_W, t0), roofPt(s0 + MOD_W, t0 + MOD_H), roofPt(s0, t0 + MOD_H)]));
      for (let k = 1; k < 6; k++) {
        const s = s0 + (MOD_W * k) / 6;
        cells.push(line([roofPt(s, t0 + 0.03, 0.035), roofPt(s, t0 + MOD_H - 0.03, 0.035)]));
      }
      cells.push(line([roofPt(s0 + 0.03, t0 + MOD_H / 2, 0.035), roofPt(s0 + MOD_W - 0.03, t0 + MOD_H / 2, 0.035)]));
    }
  }
  const pvArea = poly([
    roofPt(PV_S0 - 0.03, PV_T0 - 0.03),
    roofPt(PV_S0 + COLS * (MOD_W + GAP) - GAP + 0.03, PV_T0 - 0.03),
    roofPt(PV_S0 + COLS * (MOD_W + GAP) - GAP + 0.03, PV_T0 + ROWS * (MOD_H + GAP) - GAP + 0.03),
    roofPt(PV_S0 - 0.03, PV_T0 + ROWS * (MOD_H + GAP) - GAP + 0.03),
  ]);
  const pvBox = (() => {
    const a = P(roofPt(PV_S0, PV_T0));
    const b = P(roofPt(PV_S0 + COLS * (MOD_W + GAP), PV_T0 + ROWS * (MOD_H + GAP)));
    const c = P(roofPt(PV_S0, PV_T0 + ROWS * (MOD_H + GAP)));
    const d = P(roofPt(PV_S0 + COLS * (MOD_W + GAP), PV_T0));
    return { x0: Math.min(a.x, c.x), x1: Math.max(b.x, d.x), y0: Math.min(c.y, b.y), y1: Math.max(a.y, d.y) };
  })();
  o.push(`<clipPath id="${id}pvclip"><path d="${modules.join("")}"/></clipPath>`);
  o.push(`<g class="h-pv">`);
  o.push(path(pvArea, "#0d0f15"));
  o.push(path(modules.join(""), `url(#${id}pv)`));
  o.push(`<path d="${cells.join("")}" stroke="#0e1220" stroke-width="0.8" opacity="0.85"/>`);
  o.push(
    `<g clip-path="url(#${id}pvclip)"><rect class="h-sheen" x="${r1(pvBox.x0 - 160)}" y="${r1(pvBox.y0 - 20)}" width="120" height="${r1(pvBox.y1 - pvBox.y0 + 40)}" fill="url(#${id}sheen)" transform="skewX(-28)" style="--sweep:${r1(pvBox.x1 - pvBox.x0 + 380)}px"/></g>`,
  );
  o.push(`</g>`);

  /* Anbau: rechte Außenwand (Holz) */
  o.push(`<g class="h-annex">`);
  o.push(path(poly([[AX1, 0, 0], [AX1, 0, 6], [AX1, ACEIL, 6], [AX1, ACEIL, 0]]), lit(M.wood, N.right)));
  {
    const boards: string[] = [];
    for (let z = 0.2; z < 6; z += 0.19) boards.push(line([[AX1 + 0.005, 0, z], [AX1 + 0.005, ACEIL, z]]));
    o.push(`<path d="${boards.join("")}" stroke="${lit(M.woodDark, N.right)}" stroke-width="0.7" opacity="0.75"/>`);
  }
  // Innenraum (Technikraum im Schnitt)
  o.push(path(poly([[AX0, AFLOOR, 0], [AX1 - AWALL, AFLOOR, 0], [AX1 - AWALL, AFLOOR, AZ_BACK], [AX0, AFLOOR, AZ_BACK]]), lit(M.floor, N.top)));
  o.push(path(poly([[AX0, AFLOOR, 0], [AX0, AFLOOR, AZ_BACK], [AX0, ACEIL, AZ_BACK], [AX0, ACEIL, 0]]), lit(M.inner, N.right, 0.55)));
  o.push(path(poly([[AX0, AFLOOR, AZ_BACK], [AX1 - AWALL, AFLOOR, AZ_BACK], [AX1 - AWALL, ACEIL, AZ_BACK], [AX0, ACEIL, AZ_BACK]]), lit(M.inner, N.front, 0.7)));
  o.push(`</g>`);

  /* Zählerschrank / Verteilung */
  o.push(`<g class="h-dist">`);
  o.push(box(11.35, 12.27, 0.42, 2.35, 1.95, AZ_BACK, M.cabinet));
  o.push(`<path d="${line([[11.81, 0.5, 1.945], [11.81, 2.27, 1.945]])}" stroke="#9a9ea5" stroke-width="1"/>`);
  o.push(path(poly([[11.45, 1.55, 1.944], [11.74, 1.55, 1.944], [11.74, 2.05, 1.944], [11.45, 2.05, 1.944]]), "#8d929a"));
  o.push(path(poly([[11.88, 1.55, 1.944], [12.17, 1.55, 1.944], [12.17, 2.05, 1.944], [11.88, 2.05, 1.944]]), "#8d929a"));
  o.push(`</g>`);

  /* Wechselrichter */
  o.push(`<g class="h-inv">`);
  o.push(box(12.6, 13.22, 1.3, 2.08, 2.0, AZ_BACK, M.device));
  o.push(path(poly([[12.74, 1.78, 1.995], [13.06, 1.78, 1.995], [13.06, 1.94, 1.995], [12.74, 1.94, 1.995]]), "#23262c"));
  {
    const led = P([13.11, 1.5, 1.995]);
    o.push(`<circle class="h-inv-led" cx="${led.x}" cy="${led.y}" r="2.4" fill="#c71c84"/>`);
  }
  o.push(`</g>`);

  /* Stromspeicher: vier Module übereinander, Ladeanzeige */
  o.push(`<g class="h-bat">`);
  o.push(box(13.55, 14.28, AFLOOR, 1.98, 1.75, AZ_BACK, M.battery));
  {
    const seams: string[] = [];
    for (let i = 1; i < 4; i++) {
      const y = AFLOOR + ((1.98 - AFLOOR) * i) / 4;
      seams.push(line([[13.55, y, 1.745], [14.28, y, 1.745], [14.28, y, AZ_BACK]]));
    }
    o.push(`<path d="${seams.join("")}" stroke="#23252b" stroke-width="1" fill="none"/>`);
    o.push(path(poly([[13.62, 1.88, 1.744], [14.21, 1.88, 1.744], [14.21, 1.93, 1.744], [13.62, 1.93, 1.744]]), "#2a2c33"));
    // Ladeanzeige: fünf Segmente
    for (let i = 0; i < 5; i++) {
      const y0 = 0.62 + i * 0.2;
      o.push(
        `<path class="h-bat-seg s${i + 1}" d="${poly([[13.86, y0, 1.743], [13.97, y0, 1.743], [13.97, y0 + 0.14, 1.743], [13.86, y0 + 0.14, 1.743]])}" fill="#c71c84"/>`,
      );
    }
  }
  o.push(`</g>`);

  /* Anbau: Dachplatte und Schnittkanten */
  o.push(`<g class="h-annex-top">`);
  o.push(path(poly([[AX0, ATOP, -0.15], [AX1 + 0.15, ATOP, -0.15], [AX1 + 0.15, ATOP, 6.15], [AX0, ATOP, 6.15]]), lit("#4a4c52", N.top)));
  o.push(path(poly([[AX1 + 0.15, ACEIL, -0.15], [AX1 + 0.15, ACEIL, 6.15], [AX1 + 0.15, ATOP, 6.15], [AX1 + 0.15, ATOP, -0.15]]), lit(M.fascia, N.right)));
  const cutFaces = [
    poly([[AX0, ACEIL, -0.15], [AX1 + 0.15, ACEIL, -0.15], [AX1 + 0.15, ATOP, -0.15], [AX0, ATOP, -0.15]]),
    poly([[AX1 - AWALL, 0, 0], [AX1, 0, 0], [AX1, ACEIL, 0], [AX1 - AWALL, ACEIL, 0]]),
    poly([[AX0, -0.05, 0], [AX1, -0.05, 0], [AX1, AFLOOR, 0], [AX0, AFLOOR, 0]]),
  ];
  o.push(path(cutFaces.join(""), M.cut));
  o.push(`<path class="h-cutline" d="${cutFaces.join("")}" fill="none" stroke="#c71c84" stroke-width="1.1" opacity="0.6"/>`);
  o.push(`</g>`);

  /* Garage */
  o.push(`<g class="h-garage">`);
  o.push(path(poly([[G.x1, 0, G.z0], [G.x1, 0, G.z1], [G.x1, G.wall, G.z1], [G.x1, G.wall, G.z0]]), lit(M.plaster, N.right)));
  o.push(path(poly([[G.x0, 0, G.z0], [G.x1, 0, G.z0], [G.x1, G.wall, G.z0], [G.x0, G.wall, G.z0]]), lit(M.plaster, N.front)));
  o.push(path(poly([[G.x0, 0, -0.005], [G.x1, 0, -0.005], [G.x1, 0.25, -0.005], [G.x0, 0.25, -0.005]]), lit(M.plinth, N.front)));
  o.push(path(poly([[G.x1 + 0.005, 0, 0], [G.x1 + 0.005, 0, G.z1], [G.x1 + 0.005, 0.25, G.z1], [G.x1 + 0.005, 0.25, 0]]), lit(M.plinth, N.right)));
  // Sektionaltor
  o.push(path(poly([[DOOR.x0 - 0.06, 0, -0.008], [DOOR.x1 + 0.06, 0, -0.008], [DOOR.x1 + 0.06, DOOR.y1 + 0.06, -0.008], [DOOR.x0 - 0.06, DOOR.y1 + 0.06, -0.008]]), M.frame));
  o.push(path(poly([[DOOR.x0, 0, -0.012], [DOOR.x1, 0, -0.012], [DOOR.x1, DOOR.y1, -0.012], [DOOR.x0, DOOR.y1, -0.012]]), lit("#4b4e55", N.front)));
  {
    const grooves: string[] = [];
    for (let y = 0.53; y < DOOR.y1; y += 0.53) grooves.push(line([[DOOR.x0, y, -0.014], [DOOR.x1, y, -0.014]]));
    o.push(`<path d="${grooves.join("")}" stroke="#30333a" stroke-width="1.1"/>`);
  }
  // Flachdach mit Attika
  o.push(box(G.x0, G.x1 + 0.12, G.wall, G.top, -0.12, G.z1 + 0.12, "#3e4046"));
  // Außenleuchte neben dem Tor
  {
    const l = P([18.93, 2.3, -0.02]);
    o.push(path(poly([[18.86, 2.22, -0.03], [19.0, 2.22, -0.03], [19.0, 2.4, -0.03], [18.86, 2.4, -0.03]]), "#1f2025"));
    o.push(`<ellipse class="h-lamp" cx="${l.x}" cy="${r1(l.y + 30)}" rx="30" ry="44" fill="url(#${id}lamp)"/>`);
  }
  o.push(`</g>`);

  /* Wallbox an der Garagen-Seitenwand */
  o.push(`<g class="h-wb">`);
  o.push(box(WB.x0, WB.x1, WB.y0, WB.y1, WB.z0, WB.z1, "#f1f1ef"));
  o.push(
    path(
      poly([[WB.x1 + 0.003, WB.y0 + 0.07, WB.z0 + 0.06], [WB.x1 + 0.003, WB.y0 + 0.07, WB.z1 - 0.06], [WB.x1 + 0.003, WB.y1 - 0.07, WB.z1 - 0.06], [WB.x1 + 0.003, WB.y1 - 0.07, WB.z0 + 0.06]]),
      "#26282e",
    ),
  );
  o.push(
    `<path class="h-wb-led" d="${line([[WB.x1 + 0.006, WB.y1 - 0.13, WB.z0 + 0.1], [WB.x1 + 0.006, WB.y1 - 0.13, WB.z1 - 0.1]])}" stroke="#ff5cb8" stroke-width="2.4" stroke-linecap="round"/>`,
  );
  o.push(`</g>`);

  /* Weißer Elektro-Crossover nach der Heckansicht der Fotovorlage, ohne Marken oder Kennzeichen. */
  o.push(`<g class="h-car">`);
  {
    const W = CAR_POSE.width;
    const LEN = CAR_POSE.length;
    const BASE = 0.3;
    const WHEELS = [0.98, 3.86];
    const R_ARCH = 0.41;
    const R_TIRE = 0.37;
    const C = carPt;
    const right = carDir(1, 0);
    const WHITE = "#eceef1";
    const DARK = "#1c1e22";

    /** Fläche mit Lichtschattierung nach ihrer Ausrichtung (nach außen gerichtet) */
    const facet = (pts: V[], color: string, outward: V) => {
      let n = cross(sub(pts[1], pts[0]), sub(pts[pts.length - 1], pts[0]));
      if (dot(n, outward) < 0) n = [-n[0], -n[1], -n[2]];
      const c = lit(color, n, 0.58);
      // gleichfarbige Kontur schließt Haarfugen zwischen den Facetten
      return path(poly(pts), c, `stroke="${c}" stroke-width="0.8" stroke-linejoin="round"`);
    };
    /** Punkt auf der gewölbten Heckfläche (leicht davor, für Aufsätze) */
    const SP = carRearPt;
    /** Glatte Konturen durch projizierte 3D-Punkte; keine eckigen Fenster oder Leuchten. */
    const curve = (points: V[], closed = false) => {
      const pts = points.map(P);
      const at = (i: number) => closed ? pts[(i + pts.length) % pts.length] : pts[Math.max(0, Math.min(pts.length - 1, i))];
      let d = `M${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
        const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        d += `C${r1(b.x + (c.x - a.x) / 6)} ${r1(b.y + (c.y - a.y) / 6)} ${r1(c.x - (e.x - b.x) / 6)} ${r1(c.y - (e.y - b.y) / 6)} ${c.x} ${c.y}`;
      }
      return d + (closed ? "Z" : "");
    };
    // Kabine wird nach oben schmaler (Tumblehome)
    const inset = (y: number) => 0.045 + 0.22 * Math.max(0, Math.min(1, (y - 1.1) / 0.54));

    // Schatten
    o.push(path(poly([C(-0.1, 0.01, 0.05), C(W + 0.22, 0.01, 0.05), C(W + 0.22, 0.01, LEN + 0.05), C(-0.1, 0.01, LEN + 0.05)]), "#000", 'opacity="0.55"'));
    // Reifen der abgewandten Seite bleiben unter dem Stoßfänger sichtbar.
    for (const d of WHEELS) {
      o.push(`<g transform="${frameMatrix(C(0.13, R_TIRE, d), carDir(0, 1), [0, -1, 0])}"><circle r="${R_TIRE}" fill="#15171a"/></g>`);
    }

    /* Motorhaube (vorn, hinter der Kabine) */
    const hood: Array<[number, number]> = [[3.52, 1.04], [3.95, 0.98], [4.32, 0.9], [4.58, 0.78]];
    for (let i = 0; i < hood.length - 1; i++) {
      const [da, ya] = hood[i];
      const [db, yb] = hood[i + 1];
      o.push(facet([C(0.1, ya, da), C(W - 0.1, ya, da), C(W - 0.1, yb, db), C(0.1, yb, db)], WHITE, [0, 1, 0]));
    }

    /* Hoher, nach hinten abfallender Dachbogen wie in der Fotovorlage. */
    const roofY = (d: number) => 1.64 - 0.16 * Math.pow((d - 1.95) / 1.1, 2);
    const roofD = Array.from({ length: 25 }, (_, i) => 1.08 + (1.92 * i) / 24);
    // Frontscheibe schließt die Kabine an die niedrige Motorhaube an.
    o.push(path(poly([C(inset(roofY(3)), roofY(3), 3), C(W - inset(roofY(3)), roofY(3), 3), C(W - 0.07, 1.04, 3.52), C(0.07, 1.04, 3.52)]), `url(#${id}glassF)`));
    const roofEdge = (d: number, side: number) => C(side ? W - inset(roofY(d)) : inset(roofY(d)), roofY(d), d);
    o.push(path(poly([...roofD.map((d) => roofEdge(d, 0)), ...roofD.toReversed().map((d) => roofEdge(d, 1))]), `url(#${id}carglass)`));
    // Durchgehende Holme über dem Glas vermeiden sichtbare Facettennähte.
    for (const side of [0, 1]) {
      const edge = (d: number, inner: number) => {
        const y = roofY(d);
        return C(side ? W - inset(y) - inner : inset(y) + inner, y + 0.004, d);
      };
      o.push(path(poly([...roofD.map((d) => edge(d, 0)), ...roofD.toReversed().map((d) => edge(d, 0.055))]), WHITE));
    }
    o.push(`<path d="${line(roofD.slice(3, 21).map((d) => C(0.43, roofY(d) + 0.008, d)))}" fill="none" stroke="#b2bdc7" stroke-width="0.65" opacity="0.24" stroke-linecap="round"/>`);

    /* Heckscheibe: breit, flach, obere Ecken gerundet */
    const gBot = 1.265;
    const gTop = roofY(1.08);
    const gAt = (u: number, y: number) => {
      const k = (y - gBot) / (gTop - gBot);
      return C(u, y, 0.43 + k * (1.08 - 0.43));
    };
    /* Hüften / C-Säulen: von der Schulter zur Dachkante (vor der Scheibe gezeichnet) */
    for (const side of [-1, 1] as const) {
      const uo = side > 0 ? W - 0.01 : 0.01;
      const ug = side > 0 ? W - 0.21 : 0.21;
      const ur = side > 0 ? W - inset(gTop) : inset(gTop);
      // linke Säule nur neben der Scheibe (die ferne Seite ist sonst verzerrt sichtbar)
      const pts: V[] =
        side > 0
          ? [SP(uo, 1.2, 0), gAt(ug, gBot), C(ur, gTop, 1.08), C(ur, roofY(1.55), 1.55), C(W - 0.02, 1.1, 1.3)]
          : [SP(uo, 1.2, 0), gAt(ug, gBot), gAt(ug + 0.04, gTop - 0.08), C(ur, gTop, 1.08)];
      o.push(path(curve(pts, true), side > 0 ? `url(#${id}carbody)` : WHITE));
    }

    const glassPts = [gAt(0.29, gBot), gAt(W / 2, gBot - 0.008), gAt(W - 0.29, gBot), gAt(W - 0.245, gBot + 0.045), gAt(W - 0.285, gTop - 0.025), gAt(W - 0.35, gTop), gAt(W / 2, gTop + 0.008), gAt(0.35, gTop), gAt(0.285, gTop - 0.025), gAt(0.245, gBot + 0.045)];
    o.push(path(curve(glassPts, true), `url(#${id}carglass)`, 'stroke="#11161b" stroke-width="0.65"'));
    // Schmale Spiegelung am Glasrand statt aufgemalter heller Balken.
    o.push(`<path d="${curve([gAt(0.32, gTop - 0.025), gAt(W / 2, gTop - 0.005), gAt(W - 0.32, gTop - 0.025)])}" stroke="#b2bbc4" stroke-width="0.55" opacity="0.4" fill="none"/>`);
    // Lackierte Fläche zwischen Heckscheibe und integrierter Abrisskante.
    o.push(path(curve([SP(0.08, 1.22), gAt(0.24, gBot - 0.015), gAt(W / 2, gBot - 0.02), gAt(W - 0.24, gBot - 0.015), SP(W - 0.08, 1.22), SP(W / 2, 1.22)], true), "#eef0ee"));

    /* Gewölbtes Heck mit kontinuierlicher Lackschattierung statt sichtbarem Facettenraster. */
    const rows = [0.3, 0.36, 0.46, 0.6, 0.78, 0.94, 1.08, 1.16, 1.22];
    const across = Array.from({ length: 17 }, (_, i) => (W * i) / 16);
    const rearOutline = [...rows.map((y) => SP(0, y, 0)), ...across.slice(1).map((u) => SP(u, 1.22, 0)), ...rows.toReversed().slice(1).map((y) => SP(W, y, 0)), ...across.toReversed().slice(1, -1).map((u) => SP(u, 0.3, 0))];
    o.push(path(curve(rearOutline, true), `url(#${id}carrear)`));
    // Breite, integrierte Spoilerkante mit einer feinen Schattenfuge.
    o.push(`<path d="${curve(across.map((u) => SP(u, 1.195)))}" stroke="#a7afb6" stroke-width="0.55" fill="none"/>`);
    o.push(`<path d="${curve(across.slice(1, -1).map((u) => SP(u, 1.218)))}" stroke="#fff" stroke-width="1.1" opacity="0.8" fill="none"/>`);
    // Die Heckklappe reicht wie auf dem Foto fast bis an die Leuchten und den Stoßfänger.
    const hatch = [SP(0.29, 1.16), SP(0.3, 1.0), SP(0.32, 0.78), SP(0.36, 0.665), SP(0.48, 0.635), SP(W / 2, 0.63), SP(W - 0.48, 0.635), SP(W - 0.36, 0.665), SP(W - 0.32, 0.78), SP(W - 0.3, 1.0), SP(W - 0.29, 1.16)];
    o.push(`<path d="${curve(hatch)}" stroke="#929ba5" stroke-width="0.42" fill="none"/>`);
    o.push(`<path d="${curve([SP(0.39, 0.62), SP(W / 2, 0.61), SP(W - 0.39, 0.62)])}" stroke="#fff" stroke-width="0.7" opacity="0.6" fill="none"/>`);

    /* Hohe C-förmige LED-Rückleuchten: dunkle Kammern, umlaufender roter Lichtleiter. */
    const lamp = (m: (u: number) => number) => {
      const onLamp = (u: number, y: number) => SP(m(u), y, 0.015);
      const shell = [[0.055, 0.985], [0.045, 1.035], [0.085, 1.115], [0.15, 1.135], [0.36, 1.13], [0.43, 1.095], [0.475, 1.0], [0.36, 1.005], [0.14, 0.985]];
      o.push(path(curve(shell.map(([u, y]) => onLamp(u, y)), true), "#270e14", 'stroke="#6e1820" stroke-width="0.45"'));
      const led = [[0.43, 1.015], [0.395, 1.082], [0.34, 1.105], [0.14, 1.11], [0.105, 1.095], [0.08, 1.025], [0.105, 1.012], [0.285, 1.015]];
      o.push(`<path d="${curve(led.map(([u, y]) => onLamp(u, y)))}" fill="none" stroke="#f33434" stroke-width="1.65" stroke-linecap="round"/>`);
      o.push(`<path d="${curve(led.map(([u, y]) => onLamp(u, y)))}" fill="none" stroke="#ffb08a" stroke-width="0.55" stroke-linecap="round"/>`);
      o.push(`<path d="${curve([onLamp(0.14, 1.055), onLamp(0.27, 1.057), onLamp(0.35, 1.048)])}" fill="none" stroke="#68717b" stroke-width="0.65" opacity="0.7"/>`);
      // Trennfuge zwischen Kotflügel-Leuchte und dem Teil auf der Heckklappe.
      o.push(`<path d="${line([onLamp(0.3, 0.995), onLamp(0.3, 1.13)])}" stroke="#161a20" stroke-width="0.5"/>`);
    };
    lamp((u) => u);
    lamp((u) => W - u);
    // Schwarzer Diffusor mit nach oben gerundeten Schultern; die äußeren Stoßfängerecken bleiben weiß.
    const diffuser = [[0.16, 0.31], [0.2, 0.4], [0.27, 0.52], [0.4, 0.555], [W / 2, 0.55], [W - 0.4, 0.555], [W - 0.27, 0.52], [W - 0.2, 0.4], [W - 0.16, 0.31], [W / 2, 0.285]];
    o.push(path(curve(diffuser.map(([u, y]) => SP(u, y, 0.013)), true), `url(#${id}cartrim)`));
    o.push(`<path d="${curve([SP(0.27, 0.51, 0.019), SP(0.42, 0.535, 0.019), SP(W / 2, 0.53, 0.019), SP(W - 0.42, 0.535, 0.019), SP(W - 0.27, 0.51, 0.019)])}" fill="none" stroke="#545a60" stroke-width="0.65"/>`);
    // Dezente Rückstrahler im unteren Stoßfänger.
    for (const m of [(u: number) => u, (u: number) => W - u]) {
      o.push(`<path d="${line([SP(m(0.31), 0.485, 0.02), SP(m(0.46), 0.485, 0.02)])}" stroke="#9b2330" stroke-width="0.95" stroke-linecap="round"/>`);
    }

    /* Rechte Seite */
    const arch = (c: number) => {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= 14; i++) {
        const t = (i / 14) * Math.PI;
        pts.push([c + R_ARCH * Math.cos(t), BASE + 0.02 + R_ARCH * Math.sin(t)]);
      }
      return pts;
    };
    const outline: Array<[number, number]> = [
      [0.85, 1.17], [1.2, 1.12], [2.4, 1.09], [3.52, 1.04], [3.95, 0.98], [4.32, 0.9], [4.58, 0.78], [4.68, 0.6], [4.66, 0.42], [4.56, BASE],
      [WHEELS[1] + R_ARCH, BASE], ...arch(WHEELS[1]), [WHEELS[1] - R_ARCH, BASE],
      [WHEELS[0] + R_ARCH, BASE], ...arch(WHEELS[0]), [WHEELS[0] - R_ARCH, BASE],
    ];
    o.push(path(poly([...rows.map((y) => SP(W, y, 0)), ...outline.map(([d, y]) => C(W, y, d))]), `url(#${id}carbody)`));
    // Schulter: Lichtkante und Schatten darunter (Wölbung)
    o.push(`<path d="${curve([C(W + 0.002, 1.08, 0.65), C(W + 0.002, 1.06, 2.4), C(W + 0.002, 0.95, 4.3)])}" stroke="#ffffff" stroke-width="0.65" opacity="0.5" fill="none"/>`);
    o.push(path(poly([C(W + 0.002, 0.62, WHEELS[0] + R_ARCH), C(W + 0.002, 0.62, WHEELS[1] - R_ARCH), C(W + 0.002, BASE + 0.1, WHEELS[1] - R_ARCH), C(W + 0.002, BASE + 0.1, WHEELS[0] + R_ARCH)]), "#000", 'opacity="0.12"'));
    // Seitenschweller und Radläufe
    o.push(path(poly([C(W + 0.003, BASE, WHEELS[0] + R_ARCH), C(W + 0.003, BASE, WHEELS[1] - R_ARCH), C(W + 0.003, BASE + 0.08, WHEELS[1] - R_ARCH), C(W + 0.003, BASE + 0.08, WHEELS[0] + R_ARCH)]), DARK));
    for (const c of WHEELS) {
      o.push(`<path d="${line(arch(c).map(([d, y]) => C(W + 0.004, y, d)))}" stroke="${DARK}" stroke-width="1.25" fill="none"/>`);
    }
    // Rückleuchte zieht in die Seite
    o.push(path(curve([SP(W - 0.075, 0.995, 0.016), SP(W - 0.075, 1.115, 0.016), C(W - 0.012, 1.1, 0.39), C(W - 0.008, 1.06, 0.44), C(W - 0.004, 1.015, 0.39)], true), "#391019"));
    o.push(`<path d="${curve([SP(W - 0.075, 1.095, 0.02), C(W - 0.01, 1.08, 0.385), C(W - 0.006, 1.055, 0.415)])}" stroke="#f94a40" stroke-width="1.1" fill="none" stroke-linecap="round"/>`);
    // Türfugen und bündige Griffe
    o.push(
      `<path d="${curve([C(W + 0.004, 1.09, 2.33), C(W + 0.004, 0.68, 2.32), C(W + 0.004, BASE + 0.1, 2.31)])}${curve([C(W + 0.004, 1.03, 3.46), C(W + 0.004, 0.55, 3.38), C(W + 0.004, BASE + 0.12, WHEELS[1] - R_ARCH - 0.03)])}${curve([C(W + 0.004, 1.12, 1.3), C(W + 0.004, 0.72, 1.42), C(W + 0.004, BASE + 0.12, WHEELS[0] + R_ARCH + 0.03)])}" stroke="#8d97a2" stroke-width="0.45" fill="none"/>`,
    );
    for (const d of [2.0, 3.12]) {
      o.push(`<path d="${line([C(W + 0.005, 0.96, d), C(W + 0.005, 0.96, d + 0.23)])}" stroke="#30343b" stroke-width="1.5" stroke-linecap="round"/>`);
    }

    /* Lackierte Säulen schließen die Seitenscheiben an Dach und Schulter an. */
    const cabin: V[] = [C(W, 1.16, 0.9), ...roofD.map((d) => C(W - inset(roofY(d)), roofY(d), d)), C(W, 1.04, 3.56)];
    o.push(path(poly(cabin), `url(#${id}carbody)`));

    /* Durchgehender Fensterbogen, breite hintere Säule und schlanke schwarze B-Säule. */
    const ghR = (y: number) => W - inset(y);
    const gh: Array<[number, number]> = [[1.29, 1.16], [1.47, 1.43], [1.72, 1.575], [2.1, 1.605], [2.45, 1.58], [2.75, 1.52], [2.96, 1.46], [3.4, 1.11], [2.3, 1.125]];
    o.push(path(curve(gh.map(([d, y]) => C(ghR(y), y, d)), true), `url(#${id}carglass)`));
    o.push(`<path d="${curve(gh.map(([d, y]) => C(ghR(y), y, d)), true)}" fill="none" stroke="#171d23" stroke-width="0.9" stroke-linejoin="round"/>`);
    o.push(path(poly([C(ghR(1.125), 1.125, 2.28), C(ghR(1.125), 1.125, 2.38), C(ghR(1.59), 1.59, 2.36), C(ghR(1.59), 1.59, 2.27)]), "#11161c"));
    o.push(path(poly([C(ghR(1.15), 1.15, 1.52), C(ghR(1.15), 1.15, 1.565), C(ghR(1.575), 1.575, 1.79), C(ghR(1.575), 1.575, 1.75)]), "#11161c"));

    // Schmale, um den vorderen Kotflügel gezogene LED-Leuchte.
    o.push(path(poly([C(W + 0.006, 0.84, 4.25), C(W + 0.006, 0.87, 4.28), C(W + 0.006, 0.78, 4.57), C(W + 0.006, 0.74, 4.59)]), "#d8e6ee"));

    /* Außenspiegel (Wagenfarbe) */
    o.push(facet([C(W, 1.08, 3.42), C(W + 0.15, 1.1, 3.46), C(W + 0.15, 1.19, 3.5), C(W, 1.2, 3.58)], WHITE, right));

    /* Räder: große, dunkle Aero-Felgen */
    const along = carDir(0, 1);
    for (const c of WHEELS) {
      const spokes = [0, 1, 2, 3, 4]
        .map((k) => {
          const a = (k * 2 * Math.PI) / 5 - Math.PI / 2;
          const p = (r: number, da: number) => `${(r * Math.cos(a + da)).toFixed(3)} ${(r * Math.sin(a + da)).toFixed(3)}`;
          return `M${p(0.065, -0.3)}L${p(0.25, -0.42)}L${p(0.25, 0.13)}L${p(0.13, 0.28)}Z`;
        })
        .join("");
      o.push(
        `<g transform="${frameMatrix(C(W + 0.008, R_TIRE, c), along, [0, -1, 0])}"><circle r="${R_TIRE}" fill="#0e0f11"/><circle r="0.27" fill="#2c2f35"/><path d="${spokes}" fill="#5d626b"/><circle r="0.27" fill="none" stroke="#454950" stroke-width="0.02"/><circle r="0.06" fill="#3a3e45"/></g>`,
      );
    }

    // Ladeanschluss hinten links mit grüner Ladeanzeige
    o.push(path(curve([SP(0.015, 0.985, 0.028), SP(0.12, 0.985, 0.028), SP(0.14, 1.07, 0.028), SP(0.035, 1.08, 0.028)], true), "#191d22"));
    const led = P(SP(0.06, 1.065, 0.03));
    o.push(`<circle cx="${led.x}" cy="${led.y}" r="0.8" fill="#3fd17a"/>`);
  }
  o.push(`</g>`);

  /* Ladekabel: hängt vom Gerät durch, liegt kurz auf dem Boden, führt zum Anschluss */
  {
    const a: V = [WB.x1 - 0.02, WB.y0 + 0.02, (WB.z0 + WB.z1) / 2];
    // Ladestecker steckt im Anschluss und zeigt schräg nach hinten zur Wallbox
    const plugEnd: V = [PORT[0] - 0.07, PORT[1] - 0.03, PORT[2] - 0.13];
    const b: V = plugEnd;
    const pts: V[] = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[2] + (b[2] - a[2]) * t;
      const y = Math.max(0.035, a[1] + (b[1] - a[1]) * t - 3.9 * t * (1 - t));
      pts.push([x, y, z]);
    }
    o.push(`<path class="h-cable" d="${line(pts)}" fill="none" stroke="#18191d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`);
    // Stecker (Griff) und grün leuchtender Ladering am Anschluss
    o.push(`<path d="${line([PORT, plugEnd])}" stroke="#2c3037" stroke-width="6.5" stroke-linecap="round"/>`);
    o.push(`<path d="${line([PORT, plugEnd])}" stroke="#4a4f57" stroke-width="2" stroke-linecap="round" opacity="0.8"/>`);
    const port = P(PORT);
    o.push(`<circle class="h-charge" cx="${port.x}" cy="${port.y}" r="4.2" fill="#3fd17a" opacity="0.28"/>`);
    o.push(`<circle class="h-charge" cx="${port.x}" cy="${port.y}" r="1.8" fill="#6ff0a0"/>`);
  }

  /* Wärmepumpe (Außeneinheit) */
  o.push(`<g class="h-hp">`);
  o.push(box(HP.x0 - 0.1, HP.x1 + 0.1, 0, HP.y0, HP.z0 - 0.1, HP.z1 + 0.08, M.pad));
  // Leitungen zur Wand
  o.push(`<path d="${line([[1.35, 0.5, HP.z1], [1.35, 0.5, -0.02]])}${line([[1.55, 0.5, HP.z1], [1.55, 0.5, -0.02]])}" stroke="#202227" stroke-width="3.2" stroke-linecap="round"/>`);
  o.push(box(HP.x0, HP.x1, HP.y0, HP.y1, HP.z0, HP.z1, M.hp));
  // Lüftergitter
  {
    const c: V = [1.2, 0.635, HP.z0 - 0.005];
    const m = frameMatrix(c, [1, 0, 0], [0, 1, 0]);
    o.push(`<g transform="${m}">`);
    o.push(`<circle r="0.355" fill="#2b2e33"/>`);
    o.push(`<circle r="0.355" fill="none" stroke="#c8cbcf" stroke-width="0.03"/>`);
    o.push(
      `<g class="h-fan"><circle r="0.3" fill="none"/><path d="${[0, 1, 2, 3].map((k) => {
        const a = (k * Math.PI) / 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const pt = (r: number, d: number) => `${(r * Math.cos(a + d)).toFixed(3)} ${(r * Math.sin(a + d)).toFixed(3)}`;
        return `M${(0.05 * ca).toFixed(3)} ${(0.05 * sa).toFixed(3)}Q${pt(0.22, 0.55)} ${pt(0.3, 0.25)}L${pt(0.28, -0.18)}Q${pt(0.14, -0.05)} ${pt(0.05, 0.4)}Z`;
      }).join("")}" fill="#6a6e75"/><circle r="0.06" fill="#4a4d53"/></g>`,
    );
    o.push(
      `<path d="M-0.355 0H0.355M0 -0.355V0.355" stroke="#9a9ea4" stroke-width="0.012"/><circle r="0.24" fill="none" stroke="#9a9ea4" stroke-width="0.012"/><circle r="0.13" fill="none" stroke="#9a9ea4" stroke-width="0.012"/>`,
    );
    o.push(`</g>`);
  }
  // Seitliche Abdeckung
  o.push(path(poly([[1.66, 0.3, HP.z0 - 0.006], [1.86, 0.3, HP.z0 - 0.006], [1.86, 0.98, HP.z0 - 0.006], [1.66, 0.98, HP.z0 - 0.006]]), lit("#d3d6d9", N.front)));
  o.push(`</g>`);

  /* Pflanzen vorn */
  o.push(`<g class="h-plant">`);
  o.push(shrub(-1.1, 0.1, 0.55, 1));
  o.push(shrub(-1.2, 1.6, 0.7, 2));
  o.push(tuft(2.75, -1.15, 0.75, 1));
  o.push(tuft(5.25, -1.0, 0.65, 2, "#77845f"));
  o.push(tuft(10.85, -0.8, 0.6, 3));
  o.push(tuft(-0.35, -2.0, 0.55, 4, "#77845f"));
  o.push(shrub(-3.2, -1.6, 0.6, 3));
  o.push(tuft(-2.2, -3.6, 0.6, 5));
  o.push(tuft(10.7, -3.9, 0.55, 6, "#77845f"));
  o.push(shrub(22.9, 6.2, 0.75, 4));
  o.push(`</g>`);

  /* Abendzustand: Szene abdunkeln, Fenster leuchten */
  o.push(`<rect class="h-night" x="-4000" y="-4000" width="9000" height="9000" fill="#05060c"/>`);
  o.push(glowMarkup);

  /* Energieflüsse */
  const flow = (key: keyof typeof FLOW_POINTS, cls: string) => {
    const d = line(FLOW_POINTS[key]);
    return `<g class="flow ${cls}"><path class="flow__base" d="${d}" pathLength="100"/><path class="flow__pulse" d="${d}" pathLength="100"/></g>`;
  };
  o.push(`<g class="flows" fill="none" stroke-linecap="round" stroke-linejoin="round">`);
  o.push(flow("grid", "f-grid"));
  o.push(flow("wb", "f-wb"));
  o.push(flow("hp", "f-hp"));
  o.push(flow("house", "f-house"));
  o.push(flow("bat", "f-bat"));
  o.push(flow("inv", "f-inv"));
  o.push(flow("pv", "f-pv"));
  // Wärme: andere Linienart (punktiert, warm), eigene Bewegung
  o.push(`<g class="heat"><path class="heat__line" d="${line(FLOW_POINTS.heat)}" pathLength="100"/>`);
  o.push(`<path class="heat__env" d="${envWaves().join("")}"/></g>`);
  o.push(`</g>`);

  /* Hervorhebungen (Umrisse) */
  const hl = (cls: string, d: string) => `<path class="hl ${cls}" d="${d}"/>`;
  o.push(`<g class="hls" fill="none">`);
  o.push(hl("hl-pv", pvArea));
  o.push(
    hl(
      "hl-bat",
      poly([[13.5, AFLOOR - 0.04, 1.7], [14.33, AFLOOR - 0.04, 1.7], [14.33, 2.03, 1.7], [13.5, 2.03, 1.7]]),
    ),
  );
  o.push(hl("hl-inv", poly([[12.55, 1.25, 1.96], [13.27, 1.25, 1.96], [13.27, 2.13, 1.96], [12.55, 2.13, 1.96]])));
  o.push(hl("hl-dist", poly([[11.3, 0.37, 1.9], [12.32, 0.37, 1.9], [12.32, 2.4, 1.9], [11.3, 2.4, 1.9]])));
  o.push(
    hl("hl-hp", poly([[HP.x0 - 0.06, HP.y0 - 0.04, HP.z0 - 0.06], [HP.x1 + 0.06, HP.y0 - 0.04, HP.z0 - 0.06], [HP.x1 + 0.06, HP.y1 + 0.06, HP.z0 - 0.06], [HP.x0 - 0.06, HP.y1 + 0.06, HP.z0 - 0.06]])),
  );
  o.push(hl("hl-wb", poly([[WB.x1 + 0.02, WB.y0 - 0.06, WB.z0 - 0.06], [WB.x1 + 0.02, WB.y0 - 0.06, WB.z1 + 0.06], [WB.x1 + 0.02, WB.y1 + 0.06, WB.z1 + 0.06], [WB.x1 + 0.02, WB.y1 + 0.06, WB.z0 - 0.06]])));
  o.push(`</g>`);

  return o.join("");
}

/* ---------- Einstieg: breiter Ausschnitt mit Himmel und Umgebung ---------- */

/** Seitenverhältnis des Einstiegsbildes (Breite / Höhe) */
const HERO_RATIO = 2.05;
const heroRight = VIEW_W + 6;
const heroW = 1360;
const heroBottom = P([12, 0, -5.4]).y;
const heroH = Math.round(heroW / HERO_RATIO);

export const HERO = {
  viewBox: `${heroRight - heroW} ${r1(heroBottom - heroH)} ${heroW} ${heroH}`,
  ratio: `${heroW} / ${heroH}`,
  /** Anteil des Bildes links vom Haus – für den mobilen Ausschnitt */
  houseStart: r1(((P([-2.2, 0, -1.5]).x - (heroRight - heroW)) / heroW) * 1000) / 1000,
  pct(p: V) {
    const q = P(p);
    return { left: r1(((q.x - (heroRight - heroW)) / heroW) * 1000) / 10, top: r1(((q.y - (heroBottom - heroH)) / heroH) * 1000) / 10 };
  },
};

export const HERO_ANCHORS = {
  pv: HERO.pct(roofPt(HW / 2, PV_T0 + MOD_H * 1.05)),
  battery: HERO.pct([13.92, 1.15, 1.75]),
  hp: HERO.pct([1.35, 0.7, -1.45]),
  wallbox: HERO.pct([WB.x1, (WB.y0 + WB.y1) / 2, (WB.z0 + WB.z1) / 2]),
};

/* ---------- Bildausschnitte für Detailansichten ---------- */

function cropAround(pts: V[], pad: number, aspect: number) {
  const ps = pts.map(P);
  let x0 = Math.min(...ps.map((p) => p.x)) - pad;
  let x1 = Math.max(...ps.map((p) => p.x)) + pad;
  let y0 = Math.min(...ps.map((p) => p.y)) - pad;
  let y1 = Math.max(...ps.map((p) => p.y)) + pad;
  // auf gewünschtes Seitenverhältnis erweitern
  const w = x1 - x0;
  const h = y1 - y0;
  if (w / h < aspect) {
    const nw = h * aspect;
    x0 -= (nw - w) / 2;
    x1 += (nw - w) / 2;
  } else {
    const nh = w / aspect;
    y0 -= (nh - h) / 2;
    y1 += (nh - h) / 2;
  }
  return `${r1(x0)} ${r1(y0)} ${r1(x1 - x0)} ${r1(y1 - y0)}`;
}

export const CROPS = {
  photovoltaik: cropAround([roofPt(PV_S0, PV_T0), roofPt(PV_S0 + 8.1, PV_T0 + 3.5), roofPt(PV_S0, PV_T0 + 3.5), roofPt(PV_S0 + 8.1, PV_T0)], 30, 4 / 3),
  waermepumpe: cropAround([[HP.x0 - 1.4, 0, HP.z0 - 0.6], [HP.x1 + 1.6, 2.4, 0], [HP.x0 - 1.2, 2.4, 0]], 20, 4 / 3),
  stromspeicher: cropAround([[AX0, 0, 0], [AX1, ATOP, 0], [AX0, ATOP, AZ_BACK], [AX1, 0, -0.2]], 20, 4 / 3),
};

/* ---------- Energiehaus (interaktiv): Kamerafahrten zwischen gleich großen Ausschnitten ---------- */

const VIEW_ASPECT = 3 / 2;

function fullView(aspect: number) {
  const h = VIEW_W / aspect;
  const y0 = (VIEW_H - h) / 2;
  return `0 ${r1(y0)} ${VIEW_W} ${r1(h)}`;
}

export const VIEWS = {
  all: fullView(VIEW_ASPECT),
  pv: cropAround(
    [roofPt(PV_S0 - 0.4, PV_T0 - 0.5), roofPt(PV_SR + 0.9, PV_T0 - 0.5), roofPt(PV_S0 - 0.4, PV_T0 + 3.6), roofPt(PV_SR + 0.9, PV_T0 + 3.6)],
    18,
    VIEW_ASPECT,
  ),
  storage: cropAround([[AX0 - 0.3, 0, 0], [AX1 + 0.2, ATOP, 0], [AX0, ATOP, AZ_BACK], [AX1, 0, -0.4]], 16, VIEW_ASPECT),
  heat: cropAround([[HP.x0 - 1.5, 0, HP.z0 - 0.7], [HP.x1 + 1.7, 2.5, 0], [HP.x0 - 1.3, 2.5, 0]], 18, VIEW_ASPECT),
  wb: cropAround([[G.x1 - 1.4, 0, -0.6], [CAR.x1 + 0.4, 0, CAR.z0 - 0.4], [G.x1 - 1.2, G.top, 0], [CAR.x1 + 0.2, 1.6, CAR.z1]], 18, VIEW_ASPECT),
};

/** Lage eines Punkts in % innerhalb der Gesamtansicht (für Markierungen) */
function pctAll(p: V) {
  const [, y0, w, h] = VIEWS.all.split(" ").map(Number);
  const q = P(p);
  return { left: r1((q.x / w) * 1000) / 10, top: r1(((q.y - y0) / h) * 1000) / 10 };
}

export const VIEW_MARKERS = {
  pv: pctAll(roofPt(HW / 2 - 1.5, PV_T0 + MOD_H)),
  storage: pctAll([13.92, 1.15, 1.75]),
  heat: pctAll([1.35, 0.9, -1.45]),
  wb: pctAll([WB.x1, WB.y1 + 0.1, (WB.z0 + WB.z1) / 2]),
};
