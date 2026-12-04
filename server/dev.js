// Apartado Dev (/dev/): sólo para el rol "developer". Administración de usuarios, sesiones abiertas,
// auditoría del portal (ingresos con IP, cambios de usuarios, guardados) y movimientos de la bitácora.
import path from "node:path";
import { abrirDb, auditar, consultarBitacora, hacerBackup, fechaLocal } from "./db.js";
import { config, ROLES, APPS } from "./config.js";
import {
  crearUsuario, actualizarUsuario, cambiarClave, eliminarUsuario, usuarioPorLogin, desbloquearLogin,
} from "./auth.js";

export class ErrorDev extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}

const texto = (v, max) => (typeof v === "string" && v.length <= max ? v : "");

export function listarUsuariosDev() {
  const d = abrirDb();
  const ahora = Date.now();
  const corteInactividad = ahora - config.sesionInactividadMinutos * 60 * 1000;
  const sesiones = d.prepare(`SELECT usuario_id, COUNT(*) AS n, MAX(COALESCE(ultima_actividad, creada)) AS ultima FROM sesiones
    WHERE expira > ? AND COALESCE(ultima_actividad, creada) > ? GROUP BY usuario_id`).all(ahora, corteInactividad);
  const porUsuario = new Map(sesiones.map((s) => [s.usuario_id, s]));
  const ultimaIp = d.prepare("SELECT ip, ts FROM auditoria WHERE usuario = ? AND accion = 'ingreso' ORDER BY id DESC LIMIT 1");
  const ips = d.prepare("SELECT COUNT(DISTINCT ip) AS n FROM auditoria WHERE usuario = ? AND accion = 'ingreso' AND ip <> ''");
  const fallidos = d.prepare("SELECT COUNT(*) AS n FROM auditoria WHERE usuario = ? AND accion = 'ingreso_fallido' AND ts > ?");
  return d.prepare("SELECT * FROM usuarios ORDER BY CASE rol WHEN 'developer' THEN 0 WHEN 'administrador' THEN 1 ELSE 2 END, nombre").all().map((u) => {
    const s = porUsuario.get(u.id);
    const ingreso = ultimaIp.get(u.usuario);
    return {
      usuario: u.usuario,
      nombre: u.nombre,
      rol: u.rol,
      apps: JSON.parse(u.apps),
      activo: !!u.activo,
      creado: u.creado,
      ultimoIngreso: u.ultimo_ingreso || null,
      ultimaIp: ingreso ? ingreso.ip : "",
      ipsDistintas: Number(ips.get(u.usuario).n),
      fallidos24h: Number(fallidos.get(u.usuario, ahora - 24 * 3600 * 1000).n),
      sesionesAbiertas: s ? Number(s.n) : 0,
      ultimaActividad: s ? s.ultima : null,
    };
  });
}

export function listarSesionesDev(tokenHashPropio) {
  const ahora = Date.now();
  return abrirDb().prepare(`SELECT s.rowid AS id, s.token_hash, u.usuario, u.nombre, u.rol, s.ip, s.creada, s.expira, COALESCE(s.ultima_actividad, s.creada) AS ultima
    FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.expira > ? AND COALESCE(s.ultima_actividad, s.creada) > ? ORDER BY ultima DESC`)
    .all(ahora, ahora - config.sesionInactividadMinutos * 60 * 1000)
    .map(({ token_hash: h, ...s }) => ({ ...s, id: Number(s.id), propia: h === tokenHashPropio }));
}

export function cerrarSesionDev(id, quien) {
  const d = abrirDb();
  const s = d.prepare("SELECT s.rowid AS id, s.token_hash, s.ip, u.usuario FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.rowid = ?").get(id);
  if (!s) throw new ErrorDev("Esa sesión ya no existe.", 404);
  if (s.token_hash === quien.tokenHash) throw new ErrorDev("Para cerrar tu propia sesión usá Salir.");
  d.prepare("DELETE FROM sesiones WHERE rowid = ?").run(id);
  auditar(quien.usuario, "sesion_cerrada", `${s.usuario} (${s.ip || "sin IP"})`, quien.ip);
}

export function consultarActividad({ usuario = "", accion = "", ip = "", buscar = "", limite = 100, desde = 0 } = {}) {
  const d = abrirDb();
  const filtros = [];
  const valores = [];
  if (usuario) { filtros.push("usuario = ?"); valores.push(usuario); }
  if (accion) { filtros.push("accion = ?"); valores.push(accion); }
  if (ip) { filtros.push("ip = ?"); valores.push(ip); }
  if (buscar) { filtros.push("instr(lower(COALESCE(detalle,'')), lower(?)) > 0"); valores.push(buscar); }
  const where = filtros.length ? ` WHERE ${filtros.join(" AND ")}` : "";
  return {
    registros: d.prepare(`SELECT id, ts, usuario, accion, detalle, ip FROM auditoria${where} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...valores, limite, desde).map((r) => ({ ...r, id: Number(r.id) })),
    total: Number(d.prepare(`SELECT COUNT(*) AS n FROM auditoria${where}`).get(...valores).n),
    usuarios: d.prepare("SELECT DISTINCT usuario FROM auditoria WHERE usuario IS NOT NULL AND usuario <> '' ORDER BY usuario").all().map((r) => r.usuario),
    acciones: d.prepare("SELECT DISTINCT accion FROM auditoria ORDER BY accion").all().map((r) => r.accion),
    ips: d.prepare("SELECT DISTINCT ip FROM auditoria WHERE ip IS NOT NULL AND ip <> '' ORDER BY ip").all().map((r) => r.ip),
  };
}

// Por cada IP: qué usuarios entraron desde ahí, cuántas veces y cuándo fue la última.
export function resumenIps() {
  return abrirDb().prepare(`SELECT ip, usuario, COUNT(*) AS ingresos, MAX(ts) AS ultimo FROM auditoria
    WHERE accion = 'ingreso' AND ip <> '' GROUP BY ip, usuario ORDER BY ultimo DESC LIMIT 500`).all()
    .map((r) => ({ ...r, ingresos: Number(r.ingresos) }));
}

export function consultarMovimientos(filtros) {
  return consultarBitacora(filtros);
}

// ---------- Cambios sobre usuarios, con resguardos para no dejar el portal sin developer ----------
const developersActivos = (excepto) => abrirDb()
  .prepare("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'developer' AND activo = 1 AND usuario <> ?").get(excepto).n;

const validarCuerpoUsuario = (c, nuevo) => {
  if (!c || typeof c !== "object" || Array.isArray(c)) throw new ErrorDev("Datos inválidos.");
  const permitidos = nuevo ? ["usuario", "nombre", "rol", "apps", "clave"] : ["nombre", "rol", "apps", "activo"];
  for (const k of Object.keys(c)) if (!permitidos.includes(k)) throw new ErrorDev(`Campo no permitido: ${k}`);
  if (c.rol !== undefined && !ROLES.includes(c.rol)) throw new ErrorDev(`El rol debe ser: ${ROLES.join(", ")}.`);
  if (c.apps !== undefined && (!Array.isArray(c.apps) || c.apps.some((a) => !APPS[a]))) throw new ErrorDev("Aplicaciones inválidas.");
  if (c.nombre !== undefined && typeof c.nombre !== "string") throw new ErrorDev("Nombre inválido.");
  if (c.activo !== undefined && typeof c.activo !== "boolean") throw new ErrorDev("Estado inválido.");
  return c;
};

const comoErrorDev = (e) => (e instanceof ErrorDev ? e : new ErrorDev(e.message || "No se pudo completar la operación."));

export async function crearUsuarioDev(cuerpo, quien) {
  const c = validarCuerpoUsuario(cuerpo, true);
  try {
    await crearUsuario({ usuario: c.usuario, nombre: c.nombre, rol: c.rol, apps: c.apps, clave: c.clave }, quien);
  } catch (e) { throw comoErrorDev(e); }
}

export function modificarUsuarioDev(usuario, cuerpo, quien) {
  const c = validarCuerpoUsuario(cuerpo, false);
  const u = usuarioPorLogin(usuario);
  if (!u) throw new ErrorDev("No existe ese usuario.", 404);
  if (u.usuario === quien.usuario && ((c.rol !== undefined && c.rol !== "developer") || c.activo === false)) {
    throw new ErrorDev("No podés quitarte el rol developer ni desactivarte a vos mismo.");
  }
  if (u.rol === "developer" && ((c.rol !== undefined && c.rol !== "developer") || c.activo === false) && !developersActivos(u.usuario)) {
    throw new ErrorDev("Tiene que quedar al menos un developer activo.");
  }
  try { return actualizarUsuario(u.usuario, c, quien); } catch (e) { throw comoErrorDev(e); }
}

export async function cambiarClaveDev(usuario, cuerpo, quien) {
  if (!cuerpo || typeof cuerpo.clave !== "string") throw new ErrorDev("Falta la contraseña nueva.");
  if (!usuarioPorLogin(usuario)) throw new ErrorDev("No existe ese usuario.", 404);
  try { await cambiarClave(usuario, cuerpo.clave, quien); } catch (e) { throw comoErrorDev(e); }
}

export function eliminarUsuarioDev(usuario, quien) {
  const u = usuarioPorLogin(usuario);
  if (!u) throw new ErrorDev("No existe ese usuario.", 404);
  if (u.usuario === quien.usuario) throw new ErrorDev("No podés eliminar tu propio usuario.");
  if (u.rol === "developer" && u.activo && !developersActivos(u.usuario)) throw new ErrorDev("Tiene que quedar al menos un developer activo.");
  eliminarUsuario(u.usuario, quien);
}

export function desbloquearDev(cuerpo, quien) {
  const usuario = texto(cuerpo?.usuario, 80).trim();
  const ip = texto(cuerpo?.ip, 80).trim();
  try { desbloquearLogin({ usuario, ip }, quien); } catch (e) { throw comoErrorDev(e); }
}

// Backup completo a pedido (misma copia consistente que el backup diario: SQLite + JSON + manifiesto).
// Queda en data/backups/AAAA-MM-DD-manual-HHMMSS y cuenta dentro de los BACKUP_DIAS que se conservan.
let backupEnCurso = false;
export async function backupManualDev(quien) {
  if (backupEnCurso) throw new ErrorDev("Ya hay un backup en curso.", 409);
  backupEnCurso = true;
  try {
    const ahora = new Date();
    const hora = [ahora.getHours(), ahora.getMinutes(), ahora.getSeconds()].map((n) => String(n).padStart(2, "0")).join("");
    const dir = await hacerBackup(`${fechaLocal(ahora)}-manual-${hora}`);
    auditar(quien.usuario, "backup_manual", dir, quien.ip);
    return { carpeta: path.basename(dir), ruta: dir };
  } finally {
    backupEnCurso = false;
  }
}

export const opcionesDev = () => ({
  roles: ROLES,
  apps: Object.entries(APPS).map(([id, a]) => ({ id, nombre: a.nombre })),
  minClave: config.minClave,
});
