// Usuarios, contraseñas (scrypt asíncrono), sesiones y límite persistente de intentos.
import crypto from "node:crypto";
import { abrirDb, sha256, auditar } from "./db.js";
import { config, ROLES, APPS, APPS_POR_DEFECTO } from "./config.js";

// ---------- Contraseñas ----------
const SCRYPT_N = 16384;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;
export const HASH_FALSO = "scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

const scrypt = (clave, sal, largo, opciones) =>
  new Promise((resolve, reject) => {
    crypto.scrypt(clave, sal, largo, opciones, (error, resultado) => (error ? reject(error) : resolve(resultado)));
  });

function validarClaveNueva(clave) {
  if (typeof clave !== "string" || clave.length < config.minClave) {
    throw new Error(`La contraseña debe tener al menos ${config.minClave} caracteres.`);
  }
  if (clave.length > 1024) throw new Error("La contraseña es demasiado larga.");
}

export async function hashClave(clave) {
  validarClaveNueva(clave);
  const sal = crypto.randomBytes(16);
  const h = await scrypt(clave, sal, 32, { N: SCRYPT_N, r: 8, p: 1, maxmem: SCRYPT_MAXMEM });
  return `scrypt$${SCRYPT_N}$${sal.toString("base64")}$${h.toString("base64")}`;
}

export async function verificarClave(clave, guardado) {
  try {
    const [alg, N, sal, hash] = guardado.split("$");
    if (alg !== "scrypt") return false;
    const costo = Number(N);
    if (!Number.isInteger(costo) || costo < 16384 || costo > 1048576 || (costo & (costo - 1)) !== 0) return false;
    const bufferSal = Buffer.from(sal, "base64");
    const esperado = Buffer.from(hash, "base64");
    if (bufferSal.length < 16 || esperado.length < 16 || esperado.length > 64) return false;
    const h = await scrypt(String(clave), bufferSal, esperado.length, { N: costo, r: 8, p: 1, maxmem: Math.max(SCRYPT_MAXMEM, 128 * costo * 8 + 1024 * 1024) });
    return crypto.timingSafeEqual(h, esperado);
  } catch (_) {
    return false;
  }
}

// ---------- Usuarios ----------
const filaPublica = (u) => ({
  id: u.id,
  usuario: u.usuario,
  nombre: u.nombre,
  rol: u.rol,
  apps: JSON.parse(u.apps),
  activo: !!u.activo,
  ultimoIngreso: u.ultimo_ingreso || null,
});

const validarNombre = (nombre, usuario) => {
  nombre = String(nombre || "").trim() || usuario;
  if (nombre.length > 100) throw new Error("El nombre no puede superar 100 caracteres.");
  return nombre;
};

const validarApps = (apps, rol) => {
  const lista = [...new Set((Array.isArray(apps) && apps.length ? apps : APPS_POR_DEFECTO[rol]).map((a) => String(a).trim()))];
  for (const a of lista) if (!APPS[a]) throw new Error(`Aplicación desconocida: ${a} (válidas: ${Object.keys(APPS).join(", ")}).`);
  return lista;
};

// `quien` identifica en la auditoría al que hizo el cambio: "(consola)" o el usuario del apartado Dev con su IP.
export async function crearUsuario({ usuario, nombre, rol, apps, clave }, quien = { usuario: "(consola)", ip: "" }) {
  usuario = String(usuario || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,40}$/.test(usuario)) throw new Error("El usuario debe tener 2 a 40 caracteres: letras, números, punto, guion o guion bajo.");
  if (!ROLES.includes(rol)) throw new Error(`El rol debe ser: ${ROLES.join(" o ")}.`);
  validarClaveNueva(clave);
  nombre = validarNombre(nombre, usuario);
  const lista = validarApps(apps, rol);
  if (usuarioPorLogin(usuario)) throw new Error("Ya existe un usuario con ese nombre de ingreso.");
  const claveHash = await hashClave(clave);
  abrirDb()
    .prepare("INSERT INTO usuarios (usuario, nombre, rol, apps, clave_hash, activo, creado) VALUES (?,?,?,?,?,1,?)")
    .run(usuario, nombre, rol, JSON.stringify(lista), claveHash, Date.now());
  auditar(quien.usuario, "usuario_creado", `${usuario} (${rol}; ${lista.join(",")})`, quien.ip);
}

// Cambia nombre, rol, aplicaciones y/o estado. Si cambia el rol, las apps o se desactiva, se cierran sus sesiones
// para que el nuevo permiso rija desde el próximo ingreso.
export function actualizarUsuario(usuario, cambios, quien) {
  const u = usuarioPorLogin(usuario);
  if (!u) throw new Error("No existe ese usuario.");
  const rol = cambios.rol ?? u.rol;
  if (!ROLES.includes(rol)) throw new Error(`El rol debe ser: ${ROLES.join(" o ")}.`);
  const nombre = cambios.nombre === undefined ? u.nombre : validarNombre(cambios.nombre, u.usuario);
  const apps = cambios.apps === undefined ? JSON.parse(u.apps) : validarApps(cambios.apps, rol);
  const activo = cambios.activo === undefined ? !!u.activo : !!cambios.activo;
  const detalle = [];
  if (nombre !== u.nombre) detalle.push(`nombre: ${u.nombre} → ${nombre}`);
  if (rol !== u.rol) detalle.push(`rol: ${u.rol} → ${rol}`);
  if (JSON.stringify(apps) !== u.apps) detalle.push(`apps: ${JSON.parse(u.apps).join(",")} → ${apps.join(",")}`);
  if (activo !== !!u.activo) detalle.push(activo ? "activado" : "desactivado");
  if (!detalle.length) return false;
  abrirDb().prepare("UPDATE usuarios SET nombre = ?, rol = ?, apps = ?, activo = ? WHERE id = ?")
    .run(nombre, rol, JSON.stringify(apps), activo ? 1 : 0, u.id);
  if (rol !== u.rol || JSON.stringify(apps) !== u.apps || !activo) abrirDb().prepare("DELETE FROM sesiones WHERE usuario_id = ?").run(u.id);
  auditar(quien.usuario, "usuario_modificado", `${u.usuario}: ${detalle.join("; ")}`, quien.ip);
  return true;
}

export function listarUsuarios() {
  return abrirDb().prepare("SELECT * FROM usuarios ORDER BY rol, nombre").all().map(filaPublica);
}

export function usuarioPorLogin(usuario) {
  return abrirDb().prepare("SELECT * FROM usuarios WHERE usuario = ?").get(String(usuario || "").trim().toLowerCase()) || null;
}

const CONSOLA = { usuario: "(consola)", ip: "" };

export async function cambiarClave(usuario, clave, quien = CONSOLA) {
  validarClaveNueva(clave);
  const u = usuarioPorLogin(usuario);
  if (!u) throw new Error("No existe ese usuario.");
  const claveHash = await hashClave(clave);
  abrirDb().prepare("UPDATE usuarios SET clave_hash = ? WHERE id = ?").run(claveHash, u.id);
  abrirDb().prepare("DELETE FROM sesiones WHERE usuario_id = ?").run(u.id);
  auditar(quien.usuario, "clave_cambiada", u.usuario, quien.ip);
}

export function activarUsuario(usuario, activo, quien = CONSOLA) {
  const u = usuarioPorLogin(usuario);
  if (!u) throw new Error("No existe ese usuario.");
  abrirDb().prepare("UPDATE usuarios SET activo = ? WHERE id = ?").run(activo ? 1 : 0, u.id);
  if (!activo) abrirDb().prepare("DELETE FROM sesiones WHERE usuario_id = ?").run(u.id);
  auditar(quien.usuario, activo ? "usuario_activado" : "usuario_desactivado", u.usuario, quien.ip);
}

export function eliminarUsuario(usuario, quien = CONSOLA) {
  const u = usuarioPorLogin(usuario);
  if (!u) throw new Error("No existe ese usuario.");
  abrirDb().prepare("DELETE FROM sesiones WHERE usuario_id = ?").run(u.id);
  abrirDb().prepare("DELETE FROM usuarios WHERE id = ?").run(u.id);
  auditar(quien.usuario, "usuario_eliminado", `${u.usuario} (${u.nombre}; ${u.rol})`, quien.ip);
}

export function cantidadUsuarios() {
  return abrirDb().prepare("SELECT COUNT(*) AS n FROM usuarios").get().n;
}

export function usuariosParaLogin() {
  return abrirDb()
    .prepare("SELECT usuario, nombre, rol FROM usuarios WHERE activo = 1 ORDER BY CASE rol WHEN 'operario' THEN 0 ELSE 1 END, nombre")
    .all();
}

// ---------- Sesiones ----------
export function crearSesion(usuarioId, ip) {
  const token = crypto.randomBytes(32).toString("base64url");
  const ahora = Date.now();
  abrirDb().prepare("INSERT INTO sesiones (token_hash, usuario_id, creada, expira, ip, ultima_actividad) VALUES (?,?,?,?,?,?)")
    .run(sha256(token), usuarioId, ahora, ahora + config.sesionHoras * 3600 * 1000, ip || "", ahora);
  abrirDb().prepare("UPDATE usuarios SET ultimo_ingreso = ? WHERE id = ?").run(ahora, usuarioId);
  return token;
}

export function sesionDeToken(token) {
  if (!token) return null;
  const d = abrirDb();
  const h = sha256(token);
  const s = d.prepare("SELECT s.creada, s.expira, s.ultima_actividad, s.ip AS sesion_ip, u.* FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ?").get(h);
  if (!s) return null;
  const ahora = Date.now();
  const ultimaActividad = s.ultima_actividad || s.creada;
  const inactiva = ahora - ultimaActividad > config.sesionInactividadMinutos * 60 * 1000;
  if (s.expira <= ahora || inactiva || !s.activo) {
    d.prepare("DELETE FROM sesiones WHERE token_hash = ?").run(h);
    return null;
  }
  // La actividad se registra con baja frecuencia; la expiración absoluta nunca se renueva.
  if (ahora - ultimaActividad >= 60 * 1000) d.prepare("UPDATE sesiones SET ultima_actividad = ? WHERE token_hash = ?").run(ahora, h);
  return {
    id: s.id,
    usuario: s.usuario,
    nombre: s.nombre,
    rol: s.rol,
    apps: JSON.parse(s.apps),
    // En TallerPro el administrador figura siempre como "Administrador"; los operarios con su nombre
    nombreApp: s.rol === "administrador" ? "Administrador" : s.nombre,
  };
}

export function cerrarSesion(token) {
  if (token) abrirDb().prepare("DELETE FROM sesiones WHERE token_hash = ?").run(sha256(token));
}

export function limpiarSesionesVencidas() {
  const ahora = Date.now();
  abrirDb().prepare("DELETE FROM sesiones WHERE expira <= ? OR COALESCE(ultima_actividad, creada) <= ?")
    .run(ahora, ahora - config.sesionInactividadMinutos * 60 * 1000);
}

// ---------- Límite de intentos de ingreso ----------
const ventana = () => config.bloqueoMinutos * 60 * 1000;
const claveIntento = (tipo, valor) => `${tipo}:${sha256(String(valor || "").trim().toLowerCase())}`;

function registrarEnClave(clave, maximo, ahora) {
  const d = abrirDb();
  const anterior = d.prepare("SELECT cantidad, ultimo, bloqueado_hasta FROM intentos_login WHERE clave = ?").get(clave);
  const bloqueoTerminado = anterior && anterior.bloqueado_hasta > 0 && anterior.bloqueado_hasta <= ahora;
  const vencido = !anterior || bloqueoTerminado || ahora - anterior.ultimo > ventana();
  const cantidad = (vencido ? 0 : anterior.cantidad) + 1;
  const bloqueadoHasta = cantidad >= maximo ? ahora + ventana() : vencido ? 0 : anterior.bloqueado_hasta;
  d.prepare(`INSERT INTO intentos_login (clave, cantidad, ultimo, bloqueado_hasta) VALUES (?,?,?,?)
    ON CONFLICT(clave) DO UPDATE SET cantidad=excluded.cantidad, ultimo=excluded.ultimo, bloqueado_hasta=excluded.bloqueado_hasta`)
    .run(clave, cantidad, ahora, bloqueadoHasta);
}

export function estaBloqueado(ip, usuario) {
  const ahora = Date.now();
  for (const clave of [claveIntento("usuario", usuario), claveIntento("ip", ip)]) {
    const r = abrirDb().prepare("SELECT bloqueado_hasta FROM intentos_login WHERE clave = ?").get(clave);
    if (r && r.bloqueado_hasta > ahora) return Math.ceil((r.bloqueado_hasta - ahora) / 60000);
  }
  return 0;
}

export function registrarFallo(ip, usuario) {
  const ahora = Date.now();
  registrarEnClave(claveIntento("usuario", usuario), config.maxIntentos, ahora);
  registrarEnClave(claveIntento("ip", ip), config.maxIntentos * 6, ahora);
}

export function registrarExito(ip, usuario) {
  abrirDb().prepare("DELETE FROM intentos_login WHERE clave IN (?,?)")
    .run(claveIntento("usuario", usuario), claveIntento("ip", ip));
}

export function limpiarIntentosAntiguos() {
  const ahora = Date.now();
  abrirDb().prepare("DELETE FROM intentos_login WHERE bloqueado_hasta <= ? AND ultimo <= ?")
    .run(ahora, ahora - ventana() * 2);
}

export function desbloquearLogin({ usuario, ip }, quien = CONSOLA) {
  const claves = [];
  if (usuario) claves.push(claveIntento("usuario", usuario));
  if (ip) claves.push(claveIntento("ip", ip));
  if (!claves.length) throw new Error("Indicá un usuario o una IP para desbloquear.");
  const d = abrirDb();
  for (const clave of claves) d.prepare("DELETE FROM intentos_login WHERE clave = ?").run(clave);
  auditar(quien.usuario, "login_desbloqueado", [usuario && `usuario=${usuario}`, ip && `ip=${ip}`].filter(Boolean).join(" "), quien.ip);
}
