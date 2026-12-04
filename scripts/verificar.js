import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function ejecutar(args, nombre) {
  console.log(`\n[verificar] ${nombre}`);
  const r = spawnSync(process.execPath, args, { cwd: raiz, stdio: "inherit", windowsHide: true });
  if (r.status !== 0) process.exit(r.status || 1);
}

ejecutar(["scripts/build.js"], "Compilación reproducible");

for (const archivo of ["dist/index.html", "dist/taller/index.html"]) {
  if (!fs.existsSync(path.join(raiz, archivo))) throw new Error(`La compilación no generó ${archivo}`);
}
const html = fs.readFileSync(path.join(raiz, "dist", "taller", "index.html"), "utf8");
for (const ref of [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((x) => x.startsWith("/assets/"))) {
  if (!fs.existsSync(path.join(raiz, "dist", ref.replace(/^\//, "")))) throw new Error(`Falta el asset compilado ${ref}`);
}

ejecutar(["--test", "--test-concurrency=1", "tests/backend.test.js", "tests/portal.test.js"], "Pruebas de backend y navegador");
console.log("\n[verificar] TODO CORRECTO: compilación y pruebas superadas.");
