// Migraciones de datos pequeñas e idempotentes que acompañan las versiones del portal.
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { abrirDb } from "./db.js";

const ID_ACCESOS_TALLER = "2026-10-28-solo-taller-y-usuarios";
const ID_RETIRAR_CITACION = "2026-11-04-retirar-datos-citacion";
const PREFIJO_CITACION = "citacion-panel:";

const yaAplicada = (db, id) => !!db.prepare("SELECT 1 FROM migraciones WHERE id = ?").get(id);

function enTransaccion(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    fn();
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch (_) {}
    throw error;
  }
}

function accesosSoloTaller(db) {
  enTransaccion(db, () => {
    const ahora = Date.now();
    // Las credenciales nunca se distribuyen en el código. En instalaciones nuevas se crean
    // con scripts/usuarios.js o, sólo para el primer arranque, con ADMIN_USUARIO/ADMIN_CLAVE.
    db.prepare("UPDATE usuarios SET apps = ?").run(JSON.stringify(["taller"]));
    db.prepare("UPDATE usuarios SET activo = 0 WHERE usuario = 'admin'").run();
    db.prepare("DELETE FROM sesiones").run();
    db.prepare("INSERT INTO migraciones (id, aplicada) VALUES (?,?)").run(ID_ACCESOS_TALLER, ahora);
    db.prepare("INSERT INTO auditoria (ts, usuario, accion, detalle, ip) VALUES (?,?,?,?,?)")
      .run(ahora, "(migración)", "accesos_taller_actualizados", "TallerPro como única aplicación", "");
  });
}

// El Panel de Citación se retiró del portal. Sus claves y versiones del historial se
// eliminan de la base; antes se exporta el contenido vigente a data/retirados/ para que
// la eliminación sea recuperable. Los backups diarios anteriores no se modifican.
function retirarCitacion(db) {
  const patron = PREFIJO_CITACION.replace(/[%_]/g, "\\$&") + "%";
  const claves = db.prepare("SELECT clave, valor, rev, actualizado, por FROM kv WHERE clave LIKE ? ESCAPE '\\'").all(patron);
  const versiones = db.prepare("SELECT COUNT(*) AS n FROM historial WHERE clave LIKE ? ESCAPE '\\'").get(patron).n;
  const ahora = Date.now();
  let exportado = "";
  if (claves.length) {
    const dir = path.join(config.dataDir, "retirados");
    fs.mkdirSync(dir, { recursive: true });
    exportado = path.join(dir, `citacion-${new Date(ahora).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}.json`);
    fs.writeFileSync(exportado, JSON.stringify({ exportado: new Date(ahora).toISOString(), claves }, null, 2), { encoding: "utf8", flag: "wx" });
  }
  enTransaccion(db, () => {
    db.prepare("DELETE FROM kv WHERE clave LIKE ? ESCAPE '\\'").run(patron);
    db.prepare("DELETE FROM historial WHERE clave LIKE ? ESCAPE '\\'").run(patron);
    db.prepare("INSERT INTO migraciones (id, aplicada) VALUES (?,?)").run(ID_RETIRAR_CITACION, ahora);
    db.prepare("INSERT INTO auditoria (ts, usuario, accion, detalle, ip) VALUES (?,?,?,?,?)")
      .run(ahora, "(migración)", "citacion_retirada",
        `${claves.length} claves y ${versiones} versiones de historial eliminadas${exportado ? `; exportadas en ${exportado}` : ""}`, "");
  });
  if (claves.length || versiones) {
    console.log(`[tallerpro] Datos de Citación retirados: ${claves.length} claves, ${versiones} versiones de historial${exportado ? ` (copia en ${exportado})` : ""}`);
  }
}

export function aplicarMigraciones() {
  const db = abrirDb();
  db.exec("CREATE TABLE IF NOT EXISTS migraciones (id TEXT PRIMARY KEY, aplicada INTEGER NOT NULL)");
  if (!yaAplicada(db, ID_ACCESOS_TALLER)) accesosSoloTaller(db);
  if (!yaAplicada(db, ID_RETIRAR_CITACION)) retirarCitacion(db);
}
