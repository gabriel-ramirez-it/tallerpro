// Configuración del servidor. Todo se puede cambiar con variables de entorno (ver .env.example).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const num = (v, def) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== undefined && v !== "" ? n : def;
};

const entero = (v, def, min, max) => Math.min(max, Math.max(min, Math.trunc(num(v, def))));

export const diagnosticoEnv = { codificacion: "", variablesGenerales: false, httpsDesdeRespaldo: 0, reparacion: "" };

// Reparación única (2026-11-04): un cambio de permisos dejó .env sin ACL legible y Node arrancó
// sin leerlo. El servicio corre como SYSTEM: si .env existe pero no se puede abrir, se pasa la
// propiedad a Administradores, se restablecen los permisos heredados de la carpeta y se carga.
function repararAccesoEnv(archivo = path.join(RAIZ, ".env")) {
  if (process.platform !== "win32" || !fs.existsSync(archivo)) return;
  try { fs.closeSync(fs.openSync(archivo, "r")); return; } catch (e) {
    if (!["EPERM", "EACCES"].includes(e.code)) return;
  }
  const opciones = { windowsHide: true, encoding: "utf8", timeout: 15000 };
  const propiedad = spawnSync("takeown.exe", ["/F", archivo, "/A"], opciones);
  const permisos = spawnSync("icacls.exe", [archivo, "/reset"], opciones);
  try {
    fs.closeSync(fs.openSync(archivo, "r"));
    process.loadEnvFile(archivo);
    diagnosticoEnv.reparacion = "permisos restablecidos y .env cargado";
    console.log("[tallerpro] Se restablecieron los permisos de .env y se cargó su configuración.");
  } catch (e) {
    diagnosticoEnv.reparacion = `fallo (${e.code || e.message}; takeown ${propiedad.status}; icacls ${permisos.status})`;
    console.error(`[tallerpro] ERROR: .env sigue sin poder leerse: ${diagnosticoEnv.reparacion}`);
  }
}
repararAccesoEnv();
diagnosticoEnv.variablesGenerales = process.env.HISTORIAL_DIAS_DIARIAS !== undefined;

// Node sólo interpreta .env en UTF-8. Si el archivo quedó en UTF-16 (PowerShell 5.1), se completan
// las variables HTTPS_* que falten leyéndolo de forma tolerante. Sólo HTTPS_*: el resto de la
// configuración (por ejemplo DATA_DIR) no se toma por esta vía para no cambiar la base que usa el servidor.
export function completarHttpsDesdeEnv(archivo = path.join(RAIZ, ".env")) {
  let bytes;
  try { bytes = fs.readFileSync(archivo); } catch (_) { return; }
  diagnosticoEnv.codificacion = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf16le-bom"
    : bytes[0] === 0xef && bytes[1] === 0xbb ? "utf8-bom" : bytes.includes(0) ? "con-bytes-nulos" : "utf8";
  const texto = Buffer.from(bytes.filter((b) => b !== 0)).toString("utf8").replace(/^﻿/, "").replace(/�/g, "");
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^\s*(HTTPS_[A-Z_]+)\s*=\s*(.*?)\s*$/.exec(linea);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
    diagnosticoEnv.httpsDesdeRespaldo += 1;
  }
}
completarHttpsDesdeEnv();

// HTTPS nativo: con HTTPS_PFX (o HTTPS_CERT + HTTPS_KEY en PEM) el servidor atiende HTTPS en
// HTTPS_PUERTO. El puerto HTTP (PORT) redirige a HTTPS, salvo /api/salud para el canal de despliegue,
// o sigue sirviendo el portal completo si HTTPS_REDIRIGIR_HTTP=0.
// Si el certificado no se puede leer, se informa y el portal sigue en HTTP para no quedar fuera de servicio.
function cargarTls() {
  const pfx = process.env.HTTPS_PFX;
  const cert = process.env.HTTPS_CERT;
  const key = process.env.HTTPS_KEY;
  if (!pfx && !cert && !key) return null;
  try {
    if (pfx) return { pfx: fs.readFileSync(path.resolve(pfx)), passphrase: process.env.HTTPS_PFX_CLAVE || undefined };
    if (!cert || !key) throw new Error("HTTPS_CERT y HTTPS_KEY deben definirse juntos");
    return { cert: fs.readFileSync(path.resolve(cert)), key: fs.readFileSync(path.resolve(key)) };
  } catch (error) {
    estadoHttps.error = `certificado: ${error.code || error.message}`;
    console.error(`[tallerpro] ERROR: no se pudo cargar el certificado HTTPS (${error.message}). El portal sigue sólo en HTTP.`);
    return null;
  }
}
// Estado visible en /api/admin/estado (sólo administrador/developer); nunca incluye claves.
export const estadoHttps = { configurado: !!(process.env.HTTPS_PFX || process.env.HTTPS_CERT), escuchando: false, error: "" };
const tls = cargarTls();
// COOKIE_SEGURA=1 fuerza cookie Secure en todas las peticiones (HTTPS en un proxy delante).
// Con HTTPS nativo la cookie es Secure/__Host- en las conexiones cifradas y normal en HTTP.
const cookieSegura = process.env.COOKIE_SEGURA === "1";
const cookiePedida = process.env.COOKIE_NOMBRE || "tp_sess";
const cookieBase = cookiePedida.replace(/^__Host-/, "");
const cookieNombre = cookieSegura ? `__Host-${cookieBase}` : cookiePedida;

export const config = {
  puerto: num(process.env.PORT, 3000),
  host: process.env.HOST || "127.0.0.1",
  tls,
  puertoHttps: entero(process.env.HTTPS_PUERTO, 3443, 1, 65535),
  // 0 = con HTTPS activo, PORT sigue sirviendo el portal completo por HTTP (convivencia temporal).
  // 1 (por defecto) = PORT sólo redirige a HTTPS, salvo /api/salud.
  redirigirHttp: process.env.HTTPS_REDIRIGIR_HTTP !== "0",
  cookieNombreSegura: `__Host-${cookieBase}`,
  dataDir: path.resolve(process.env.DATA_DIR || path.join(RAIZ, "data")),
  distDir: path.join(RAIZ, "dist"),
  publicDir: path.join(RAIZ, "public"),
  // Nombre distinto por ambiente para que localhost:3000 y localhost:3100 no compartan sesión.
  cookieNombre,
  // 1 = las cookies solo viajan por HTTPS (automático con HTTPS nativo; poner en 1 si hay HTTPS en un proxy delante)
  cookieSegura,
  // 1 = el servidor está detrás de un proxy inverso (IIS, nginx...) y debe confiar en X-Forwarded-*
  confiarProxy: process.env.CONFIAR_PROXY === "1",
  sesionHoras: entero(process.env.SESION_HORAS, 12, 1, 168),
  sesionInactividadMinutos: entero(process.env.SESION_INACTIVIDAD_MINUTOS, 15, 1, 1440),
  minClave: entero(process.env.MIN_CLAVE, 12, 8, 128),
  // 1 = muestra los nombres como botones. Por defecto se exige escribir usuario y contraseña.
  mostrarUsuariosLogin: process.env.LOGIN_MOSTRAR_USUARIOS === "1",
  maxIntentos: entero(process.env.MAX_INTENTOS, 5, 2, 100),
  bloqueoMinutos: entero(process.env.BLOQUEO_MINUTOS, 10, 1, 1440),
  // Historial: se guarda una versión comprimida como mucho cada N minutos, y se conservan las últimas N + una por día
  historialMinutos: num(process.env.HISTORIAL_MINUTOS, 5),
  historialMaxVersiones: num(process.env.HISTORIAL_MAX_VERSIONES, 300),
  historialDiasDiarias: num(process.env.HISTORIAL_DIAS_DIARIAS, 120),
  // Backup diario (hora local del servidor, 0-23) y cuántos días se conservan
  backupHora: num(process.env.BACKUP_HORA, 23),
  backupDias: num(process.env.BACKUP_DIAS, 30),
  // Para crear el primer administrador sin usar la consola (útil en Docker)
  adminInicialUsuario: process.env.ADMIN_USUARIO || "admin",
  adminInicialClave: process.env.ADMIN_CLAVE || "",
  limiteCuerpoMB: entero(process.env.LIMITE_CUERPO_MB, 8, 1, 32),
  limiteLoginBytes: entero(process.env.LIMITE_LOGIN_KB, 16, 4, 64) * 1024,
};

// Qué aplicaciones existen y qué claves de almacenamiento le corresponden a cada una.
export const APPS = {
  taller: { nombre: "TallerPro", ruta: "/taller/", prefijo: "panol-taller:" },
};

export const ROLES = ["administrador", "developer", "operario"];

// Aplicaciones por defecto según el rol.
export const APPS_POR_DEFECTO = {
  administrador: ["taller"],
  developer: ["taller"],
  operario: ["taller"],
};

export function appDeClave(clave) {
  for (const [id, a] of Object.entries(APPS)) if (clave.startsWith(a.prefijo)) return id;
  return null;
}
