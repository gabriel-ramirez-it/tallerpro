// Historial de versiones y restauración.
//   npm run restaurar -- listar --app taller            (últimas versiones guardadas)
//   npm run restaurar -- volver 123                     (vuelve a la versión número 123 de la lista)
//   npm run restaurar -- exportar 123 salida.json       (guarda esa versión en un archivo, sin tocar nada)
// Después de restaurar, en el panel hay que apretar "Actualizar" para ver los datos restaurados.
import fs from "node:fs";
import { parsearArgs, fmtFecha } from "./util.js";
import { abrirDb, listarHistorial, leerHistorial, leerClave, guardarClave, guardarTallerConBitacora, registrarHistorial, auditar } from "../server/db.js";

const { pos, op } = parsearArgs(process.argv.slice(2));
const CLAVES = { taller: "panol-taller:data" };
const db = abrirDb();
const [cmd, a, b] = pos;
const resumen = (txt) => {
  try {
    const o = JSON.parse(txt);
    return Object.entries(o).filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${k}:${v.length}`).join(" ");
  } catch (_) { return ""; }
};

if (cmd === "listar") {
  const app = op.app || "taller";
  if (!Object.hasOwn(CLAVES, app)) { console.error(`Aplicación desconocida: ${app}`); process.exit(1); }
  const filas = listarHistorial(CLAVES[app], Number(op.cantidad) || 40);
  if (!filas.length) console.log("Todavía no hay versiones guardadas.");
  for (const f of filas) console.log(`#${String(f.id).padEnd(6)} ${fmtFecha(f.ts).padEnd(22)} por ${String(f.por || "-").padEnd(14)} ${(f.bytes / 1024).toFixed(0)} KB`);
} else if (cmd === "volver" && a) {
  const f = leerHistorial(Number(a));
  if (!f) { console.error("No existe esa versión."); process.exit(1); }
  if (!f.clave.startsWith("panol-taller:")) { console.error(`La versión #${f.id} es de "${f.clave}", que no pertenece a TallerPro.`); process.exit(1); }
  const actual = leerClave(f.clave);
  if (actual) registrarHistorial(db, f.clave, actual.valor, "(antes de restaurar)", Date.now(), true);
  let r;
  if (f.clave === CLAVES.taller) {
    const documento = JSON.parse(f.valor);
    const logsHistoricos = Array.isArray(documento.bitacora) ? documento.bitacora : [];
    r = guardarTallerConBitacora(JSON.stringify({ ...documento, bitacora: [] }), "(restauración)", actual?.rev ?? null,
      logsHistoricos.length ? { agregar: logsHistoricos, reemplazar: true } : { agregar: [] });
  } else {
    r = guardarClave(f.clave, f.valor, "(restauración)");
  }
  auditar("(consola)", "restauracion", `${f.clave} <- #${f.id} (${fmtFecha(f.ts)})`);
  console.log(`Restaurado "${f.clave}" a la versión del ${fmtFecha(f.ts)} (nueva versión ${r.rev}).\n${resumen(f.valor)}\nEn el panel, apretá "Actualizar".`);
} else if (cmd === "exportar" && a && b) {
  const f = leerHistorial(Number(a));
  if (!f) { console.error("No existe esa versión."); process.exit(1); }
  fs.writeFileSync(b, f.valor, "utf8");
  console.log(`Guardado en ${b}`);
} else {
  console.log('Uso:\n  npm run restaurar -- listar [--app taller]\n  npm run restaurar -- volver <número>\n  npm run restaurar -- exportar <número> <archivo.json>');
}
