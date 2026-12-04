// Crea una copia consistente de la base local para trabajar en el puerto 3100.
// Por seguridad se niega a reemplazar una copia de desarrollo existente.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { DatabaseSync, backup } = require("node:sqlite");
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const origen = path.join(raiz, "data", "tallerpro.sqlite");
const dirDestino = path.join(raiz, "data-dev");
const destino = path.join(dirDestino, "tallerpro.sqlite");

if (!fs.existsSync(origen)) throw new Error(`No existe la base local de origen: ${origen}`);
if (fs.existsSync(destino)) {
  throw new Error(`Ya existe la base de desarrollo: ${destino}. No se reemplazó ningún dato.`);
}

fs.mkdirSync(dirDestino, { recursive: true });
const dbOrigen = new DatabaseSync(origen, { readOnly: true });
try {
  await backup(dbOrigen, destino);
} finally {
  dbOrigen.close();
}

// Las sesiones pertenecen al ambiente que las creó; la copia de desarrollo empieza sin sesiones abiertas.
const dbDestino = new DatabaseSync(destino);
try {
  dbDestino.exec("DELETE FROM sesiones; PRAGMA wal_checkpoint(TRUNCATE);");
  const integridad = dbDestino.prepare("PRAGMA integrity_check").get().integrity_check;
  if (integridad !== "ok") throw new Error(`La copia no pasó el control de integridad: ${integridad}`);
} finally {
  dbDestino.close();
}

console.log(`Base de desarrollo creada y verificada en: ${destino}`);
