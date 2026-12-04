// Incorpora una versión nueva de TallerPro (el archivo .jsx que se trabaja en el chat),
// le aplica los cambios necesarios para correr en el servidor y vuelve a compilar.
//   npm run actualizar-app -- --taller ruta/tablero-panol-taller.jsx
//   Después, reiniciar el servicio.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parsearArgs } from "./util.js";
import { parchearTaller } from "./parches.js";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { op } = parsearArgs(process.argv.slice(2));
if (!op.taller) {
  console.log("Uso: npm run actualizar-app -- --taller <archivo.jsx>");
  process.exit(1);
}
const leer = (p) => fs.readFileSync(p, "utf8");
const destino = path.join(RAIZ, "src/taller/TallerPro.jsx");
const { codigo, avisos } = parchearTaller(leer(op.taller));
if (fs.existsSync(destino)) fs.copyFileSync(destino, destino + ".anterior");
fs.writeFileSync(destino, codigo);
console.log("TallerPro incorporado." + (avisos.length ? "\n  " + avisos.join("\n  ") : ""));
const r = spawnSync(process.execPath, [path.join(RAIZ, "scripts/build.js")], { stdio: "inherit" });
if (r.status !== 0) {
  console.error("La compilación falló. Se conservó la copia anterior (*.anterior).");
  process.exit(1);
}
console.log("Listo. Reiniciá el servicio para que tome los cambios.");
