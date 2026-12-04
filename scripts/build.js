// Compila TallerPro (React + Tailwind) a la carpeta dist/:
//   pnpm run build
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(RAIZ, "package.json"));
const esbuild = await import("esbuild");
const { compile } = await import("tailwindcss");

const DIST = path.join(RAIZ, "dist");
const ASSETS = path.join(DIST, "assets");
fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(ASSETS, { recursive: true });

const PAGINAS = [
  { id: "taller", entrada: "src/taller/main.jsx", salida: "taller/index.html", titulo: "TallerPro" },
  { id: "dev", entrada: "src/dev/main.jsx", salida: "dev/index.html", titulo: "TallerPro · Dev" },
];

// ---- JavaScript ----
const r = await esbuild.build({
  absWorkingDir: RAIZ,
  entryPoints: Object.fromEntries(PAGINAS.map((p) => [p.id, p.entrada])),
  bundle: true,
  splitting: true,
  format: "esm",
  outdir: ASSETS,
  entryNames: "[name]-[hash]",
  chunkNames: "chunk-[hash]",
  minify: true,
  sourcemap: false,
  target: ["es2020", "chrome100", "edge100", "firefox100"],
  jsx: "automatic",
  loader: { ".js": "jsx", ".jsx": "jsx" },
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "lucide-react": path.join(RAIZ, "src/vendor/lucide.js") },
  metafile: true,
  logLevel: "warning",
});
const salidaDe = {};
for (const [archivo, info] of Object.entries(r.metafile.outputs)) {
  if (info.entryPoint) {
    const id = PAGINAS.find((p) => info.entryPoint.endsWith(p.entrada));
    if (id) salidaDe[id.id] = path.basename(archivo);
  }
}

// ---- Estilos (Tailwind) ----
const archivos = [];
const recorrer = (d) => {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) recorrer(p);
    else if (/\.(jsx?|html)$/.test(f.name)) archivos.push(p);
  }
};
recorrer(path.join(RAIZ, "src"));
recorrer(path.join(RAIZ, "web"));
const candidatos = new Set();
for (const a of archivos) for (const t of fs.readFileSync(a, "utf8").split(/[\s"'`<>{}=,;]+/)) if (t) candidatos.add(t);

const dirTailwind = path.dirname(require.resolve("tailwindcss/package.json"));
const cargarHoja = async (id, base) => {
  let p;
  if (id === "tailwindcss") p = path.join(dirTailwind, "index.css");
  else if (id.startsWith("tailwindcss/")) p = path.join(dirTailwind, id.slice("tailwindcss/".length));
  else p = path.resolve(base, id);
  return { path: p, base: path.dirname(p), content: fs.readFileSync(p, "utf8") };
};
const compilador = await compile(fs.readFileSync(path.join(RAIZ, "src/estilos.css"), "utf8"), { base: RAIZ, loadStylesheet: cargarHoja });
let css = compilador.build([...candidatos]) + "\n" + fs.readFileSync(path.join(RAIZ, "src/compat.css"), "utf8");
css = (await esbuild.transform(css, { loader: "css", minify: true, target: ["chrome100", "edge100", "firefox100"] })).code;
const nombreCss = "app-" + crypto.createHash("sha1").update(css).digest("hex").slice(0, 10) + ".css";
fs.writeFileSync(path.join(ASSETS, nombreCss), css);

// ---- HTML ----
const plantilla = fs.readFileSync(path.join(RAIZ, "web/pagina.html"), "utf8");
for (const p of PAGINAS) {
  const html = plantilla.replace("{{TITULO}}", p.titulo).replace("{{CSS}}", nombreCss).replace("{{JS}}", salidaDe[p.id]);
  const destino = path.join(DIST, p.salida);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, html);
}
// El servidor redirige / a /taller/, pero el canal de despliegue también valida
// que exista una entrada raíz completa y autocontenida.
fs.writeFileSync(
  path.join(DIST, "index.html"),
  '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0;url=/taller/"><title>TallerPro</title></head><body><a href="/taller/">Abrir TallerPro</a></body></html>\n',
  "utf8",
);
const kb = (f) => (fs.statSync(path.join(ASSETS, f)).size / 1024).toFixed(0) + " KB";
console.log("Compilado en dist/:");
for (const f of fs.readdirSync(ASSETS).sort()) console.log("  " + f.padEnd(34) + kb(f));
