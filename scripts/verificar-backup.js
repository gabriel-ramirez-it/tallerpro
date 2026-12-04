import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { config } from "../server/config.js";

const require = createRequire(import.meta.url);
const { DatabaseSync } = require("node:sqlite");
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const entrada = process.argv[2];
const base = path.join(config.dataDir, "backups");
const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter((n) => /^\d{4}-\d{2}-\d{2}/.test(n)).sort() : [];
const dir = path.resolve(entrada || (dirs.length ? path.join(base, dirs.at(-1)) : ""));
if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`No existe el directorio de backup: ${dir}`);

const archivoDb = path.join(dir, "tallerpro.sqlite");
if (!fs.existsSync(archivoDb)) throw new Error("El backup no contiene tallerpro.sqlite.");
const db = new DatabaseSync(archivoDb, { readOnly: true });
let integridad;
try { integridad = db.prepare("PRAGMA integrity_check").get()?.integrity_check; }
finally { db.close(); }
if (integridad !== "ok") throw new Error(`SQLite no pasó integrity_check: ${integridad || "sin resultado"}`);

const manifiestoPath = path.join(dir, "backup-manifest.json");
let archivosVerificados = 0;
if (fs.existsSync(manifiestoPath)) {
  const manifiesto = JSON.parse(fs.readFileSync(manifiestoPath, "utf8"));
  if (manifiesto.formato !== 1 || manifiesto.integridadSQLite !== "ok" || !manifiesto.archivos || typeof manifiesto.archivos !== "object") {
    throw new Error("El manifiesto del backup no tiene un formato válido.");
  }
  for (const [nombre, esperado] of Object.entries(manifiesto.archivos)) {
    if (path.basename(nombre) !== nombre || !esperado || !Number.isInteger(esperado.bytes) || !/^[a-f0-9]{64}$/.test(esperado.sha256 || "")) {
      throw new Error("El manifiesto contiene una entrada inválida.");
    }
    const archivo = path.join(dir, nombre);
    if (!fs.existsSync(archivo)) throw new Error(`Falta el archivo ${nombre}.`);
    const bytes = fs.readFileSync(archivo);
    const hash = crypto.createHash("sha256").update(bytes).digest("hex");
    if (bytes.length !== esperado.bytes || hash !== esperado.sha256) throw new Error(`No coincide el tamaño o SHA-256 de ${nombre}.`);
    archivosVerificados += 1;
  }
  if (!Object.hasOwn(manifiesto.archivos, "tallerpro.sqlite")) throw new Error("El manifiesto no incluye el archivo SQLite.");
}

console.log(JSON.stringify({ ok: true, directorio: path.relative(raiz, dir), integridadSQLite: integridad, manifiesto: fs.existsSync(manifiestoPath), archivosVerificados }, null, 2));
