/**
 * Baut die statische Fassung für den Webspace (Apache + PHP) nach ./out.
 * Aufruf: npm run build:static
 *
 * - Next.js-Export ohne Server, Vorschau-Hinweise aus, Suchmaschinen erlaubt
 * - Serverteile der Vercel-Fassung werden für den Build kurz ausgelagert:
 *   /api/contact (Formular sendet stattdessen an /anfrage.php),
 *   robots.ts und sitemap.ts (werden hier als feste Dateien geschrieben)
 * - deploy/static (.htaccess, anfrage.php) wird ins Ergebnis kopiert
 */
import { cpSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { join } from "node:path";

const SITE = "https://zolarbyte.de";
const PAGES = ["", "/photovoltaik", "/waermepumpe", "/stromspeicher", "/foerderrechner", "/meisterbetrieb", "/elektrotechnik", "/kontakt", "/impressum", "/datenschutz"];

const root = process.cwd();
const parked = join(root, ".static-parked");
const PARK = ["src/app/api", "src/app/robots.ts", "src/app/sitemap.ts"];

if (existsSync(parked)) throw new Error(".static-parked existiert noch – vorherigen Abbruch prüfen und Dateien zurücklegen.");
rmSync(join(root, "out"), { recursive: true, force: true });
rmSync(join(root, ".next-static"), { recursive: true, force: true });
mkdirSync(parked);

const moved = [];
try {
  for (const rel of PARK) {
    const target = join(parked, rel.replaceAll("/", "__"));
    renameSync(join(root, rel), target);
    moved.push([rel, target]);
  }
  execSync("npx next build", {
    stdio: "inherit",
    env: {
      ...process.env,
      STATIC_EXPORT: "1",
      NEXT_PUBLIC_SITE_MODE: "production",
      NEXT_PUBLIC_FORM_ENDPOINT: "/anfrage.php",
    },
  });
} finally {
  for (const [rel, target] of moved.reverse()) renameSync(target, join(root, rel));
  rmSync(parked, { recursive: true, force: true });
}

// Export landet in distDir (.next-static) → nach ./out verschieben
const out = join(root, "out");
renameSync(join(root, ".next-static"), out);
cpSync(join(root, "deploy/static"), out, { recursive: true });
writeFileSync(join(out, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
writeFileSync(
  join(out, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${SITE}${p}/</loc></url>`).join("\n")}\n</urlset>\n`,
);
console.log("\nStatische Fassung fertig: ./out");
