// Carga en el servidor los datos de un Respaldo (el texto que da el botón "Respaldo" de TallerPro).
//   npm run importar -- ruta/al/archivo.json --app taller
//   (agregar --forzar para reemplazar datos que ya existen; antes se guarda una copia en el historial)
import fs from "node:fs";
import { parsearArgs } from "./util.js";
import { abrirDb, leerClave, guardarTallerConBitacora, registrarHistorial, auditar } from "../server/db.js";

const { pos, op } = parsearArgs(process.argv.slice(2));
const archivo = pos[0];
const CLAVES = { taller: "panol-taller:data" };
const app = op.app || "taller";

if (!archivo || !Object.hasOwn(CLAVES, app)) {
  console.log('Uso: npm run importar -- <archivo.json> [--app taller] [--forzar]');
  process.exit(1);
}
let texto = fs.readFileSync(archivo, "utf8").replace(/^﻿/, "").trim();
let obj;
try {
  obj = JSON.parse(texto);
} catch (e) {
  console.error("El archivo no es un JSON válido. Copiá el Respaldo completo, desde la primera llave hasta la última.");
  process.exit(1);
}
// Las copias automáticas internas vienen envueltas como { ts, d }
if (obj && typeof obj === "object" && obj.d && obj.ts && typeof obj.d === "object") obj = obj.d;
if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
  console.error("El contenido no parece un respaldo de datos.");
  process.exit(1);
}
const resumen = Object.entries(obj).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k}: ${v.length}`).join(", ");
const clave = CLAVES[app];
const db = abrirDb();
const actual = leerClave(clave);
if (actual && !op.forzar) {
  console.error(`Ya hay datos cargados para "${app}" (versión ${actual.rev}). Para reemplazarlos agregá --forzar (se guarda una copia en el historial).`);
  process.exit(1);
}
if (actual) registrarHistorial(db, clave, actual.valor, "(importación)", Date.now(), true);
const bitacora = Array.isArray(obj.bitacora) ? obj.bitacora : [];
obj = { ...obj, bitacora: [] };
const r = guardarTallerConBitacora(JSON.stringify(obj), "(importación)", actual?.rev ?? null, { agregar: bitacora, reemplazar: true });
auditar("(consola)", "importacion", `${app}: ${resumen}`);
console.log(`Listo. Datos de "${app}" cargados (versión ${r.rev}).\n${resumen}`);
