// Servidor de TallerPro. Solo usa módulos incorporados de Node 22+.
import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config, APPS, appDeClave, estadoHttps, diagnosticoEnv, RAIZ } from "./config.js";
import {
  abrirDb, auditar, leerClave, listarClaves, guardarClave, guardarTallerConBitacora, borrarClave, borrarEntradaBitacora, consultarBitacora, migrarBitacoraDesdeKV, migrarModulosTallerDesdeKV, diagnosticoOperativo, ConflictoError, hacerBackup, hayBackupDeHoy, ultimoBackupMs,
} from "./db.js";
import {
  cantidadUsuarios, crearUsuario, usuarioPorLogin, verificarClave, crearSesion, sesionDeToken, cerrarSesion,
  limpiarSesionesVencidas, limpiarIntentosAntiguos, usuariosParaLogin, estaBloqueado, registrarFallo, registrarExito, HASH_FALSO,
} from "./auth.js";
import { aplicarMigraciones } from "./migraciones.js";
import { sha256 } from "./db.js";
import {
  ErrorDev, listarUsuariosDev, listarSesionesDev, cerrarSesionDev, consultarActividad, resumenIps, consultarMovimientos,
  crearUsuarioDev, modificarUsuarioDev, cambiarClaveDev, eliminarUsuarioDev, desbloquearDev, opcionesDev, backupManualDev,
} from "./dev.js";
import {
  ErrorPaquete, disponibilidad, listarPaquetes, recibirPaquete, detallePaquete, verificar, aplicar, deshacer, publicar, descartar, recuperarInterrumpidas,
} from "./actualizaciones.js";
import { CLAVE_TALLER, DatosOperarioError, completarPrevioAjuste, fusionarCambioDeOperario, proyectarDatosParaOperario, validarDocumentoTaller } from "./permisos-taller.js";
import { ErrorPeticion, parsearJSON, validarContentTypeJson, validarEscrituraStorage, validarEscrituraTaller, validarLogin } from "./validacion-http.js";

// La cookie es Secure/__Host- en conexiones HTTPS (o siempre, con COOKIE_SEGURA=1 detrás de un proxy).
const cifrada = (req) => !!req?.socket?.encrypted;
const cookieSegura = (req) => config.cookieSegura || cifrada(req);
const nombreCookie = (req) => (!config.cookieSegura && cifrada(req) ? config.cookieNombreSegura : config.cookieNombre);
// HSTS sólo cuando todo el tráfico va por HTTPS; mientras conviven HTTP y HTTPS no se envía.
const enviarHsts = (req) => config.cookieSegura || (cifrada(req) && config.redirigirHttp);
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".map": "application/json",
};

abrirDb();
aplicarMigraciones();
const estadoMigracionBitacora = migrarBitacoraDesdeKV();
if (estadoMigracionBitacora.migrada) {
  console.log(`[tallerpro] Bitácora migrada: ${estadoMigracionBitacora.registros} registros; SHA-256 ${estadoMigracionBitacora.hash}`);
}
const estadoMigracionModulos = migrarModulosTallerDesdeKV();
if (estadoMigracionModulos.migrada) {
  console.log(`[tallerpro] Módulos de TallerPro migrados: ${estadoMigracionModulos.registros} registros; SHA-256 ${estadoMigracionModulos.hash}`);
}

if (disponibilidad().habilitado) recuperarInterrumpidas();

// Primer administrador desde variables de entorno (si todavía no hay usuarios)
if (cantidadUsuarios() === 0) {
  if (config.adminInicialClave) {
    await crearUsuario({ usuario: config.adminInicialUsuario, nombre: "Administrador", rol: "administrador", clave: config.adminInicialClave });
    console.log(`[tallerpro] Se creó el administrador inicial "${config.adminInicialUsuario}". Cambiá la contraseña con: pnpm run usuarios -- clave ${config.adminInicialUsuario}`);
  } else {
    console.log('[tallerpro] ATENCIÓN: no hay usuarios. Creá el primero con: pnpm run usuarios -- agregar admin --rol administrador');
  }
}

// ---------- Utilidades ----------
const ipDe = (req) => {
  if (config.confiarProxy) {
    const xf = req.headers["x-forwarded-for"];
    if (xf) return String(xf).split(",")[0].trim();
  }
  return (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
};

const cookiesDe = (req) => {
  const out = {};
  for (const par of String(req.headers.cookie || "").split(";")) {
    const i = par.indexOf("=");
    if (i > 0) {
      try { out[par.slice(0, i).trim()] = decodeURIComponent(par.slice(i + 1).trim()); } catch (_) {}
    }
  }
  return out;
};

const CSP_BASE = "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; frame-src 'none'";

const cabecerasBase = (extra = {}, req = null) => ({
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Permitted-Cross-Domain-Policies": "none",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": CSP_BASE,
  ...(enviarHsts(req) ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } : {}),
  "Cache-Control": "no-store",
  ...extra,
});

const responder = (res, estado, cuerpo, extra = {}) => {
  res.writeHead(estado, cabecerasBase(extra, res.req));
  res.end(cuerpo);
};

const json = (res, estado, obj, extra = {}) =>
  responder(res, estado, JSON.stringify(obj), { "Content-Type": "application/json; charset=utf-8", ...extra });

const leerCuerpo = (req, limiteBytes) => leerBytes(req, limiteBytes).then((b) => b.toString("utf8"));

const leerBytes = (req, limiteBytes) =>
  new Promise((resolve, reject) => {
    const declarado = Number(req.headers["content-length"] || 0);
    if (Number.isFinite(declarado) && declarado > limiteBytes) {
      req.resume();
      reject(Object.assign(new Error("Cuerpo demasiado grande"), { estado: 413 }));
      return;
    }
    let tam = 0;
    const partes = [];
    let terminado = false;
    req.on("data", (c) => {
      if (terminado) return;
      tam += c.length;
      if (tam > limiteBytes) {
        terminado = true;
        reject(Object.assign(new Error("Cuerpo demasiado grande"), { estado: 413 }));
        return;
      }
      partes.push(c);
    });
    req.on("end", () => { if (!terminado) resolve(Buffer.concat(partes)); });
    req.on("error", (e) => { if (!terminado) reject(e); });
  });

const origenValido = (req) => {
  const o = req.headers.origin;
  if (!o) return true; // peticiones sin Origin (herramientas, mismo origen en algunos navegadores)
  try {
    const host = (config.confiarProxy && req.headers["x-forwarded-host"]) || req.headers.host;
    return new URL(o).host === host;
  } catch (_) {
    return false;
  }
};

const cookieSesion = (req, token, borrar = false) =>
  `${nombreCookie(req)}=${borrar ? "" : encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${cookieSegura(req) ? "; Secure" : ""}; Max-Age=${borrar ? 0 : config.sesionHoras * 3600}`;

function servirLogin(res) {
  fs.readFile(path.join(config.publicDir, "login.html"), "utf8", (error, html) => {
    if (error) return responder(res, 404, "No encontrado", { "Content-Type": "text/plain; charset=utf-8" });
    const nonce = crypto.randomBytes(18).toString("base64");
    const seguro = html.replace("<script>", `<script nonce="${nonce}">`);
    responder(res, 200, seguro, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": `${CSP_BASE.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`)}`,
    });
  });
}

// ---------- Archivos estáticos ----------
function servirArchivo(res, ruta, esAsset) {
  fs.readFile(ruta, (err, buf) => {
    if (err) return responder(res, 404, "No encontrado", { "Content-Type": "text/plain; charset=utf-8" });
    const ext = path.extname(ruta).toLowerCase();
    responder(res, 200, buf, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": esAsset ? "public, max-age=31536000, immutable" : "no-cache",
    });
  });
}

function resolverEstatico(base, urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath).replace(/\0/g, "").replace(/^[/\\]+/, ""); } catch (_) { return null; }
  let ruta = path.resolve(base, rel);
  const desdeBase = path.relative(base, ruta);
  if (desdeBase.startsWith("..") || path.isAbsolute(desdeBase)) return null;
  try {
    if (fs.statSync(ruta).isDirectory()) ruta = path.join(ruta, "index.html");
  } catch (_) {
    return null;
  }
  return fs.existsSync(ruta) ? ruta : null;
}

// ---------- Servidor ----------
async function manejar(req, res) {
  const url = new URL(req.url, "http://x");
  const ruta = url.pathname;
  const metodo = req.method;
  const ip = ipDe(req);
  const token = cookiesDe(req)[nombreCookie(req)];

  if (!["GET", "HEAD", "POST", "PUT", "DELETE"].includes(metodo)) return json(res, 405, { error: "Método no permitido" }, { Allow: "GET, HEAD, POST, PUT, DELETE" });
  if (metodo !== "GET" && metodo !== "HEAD" && !origenValido(req)) return json(res, 403, { error: "Origen no permitido" });

  // --- públicos ---
  if (ruta === "/api/salud" && (metodo === "GET" || metodo === "HEAD")) {
    try {
      abrirDb().prepare("SELECT 1").get();
      return json(res, 200, { ok: true });
    } catch (e) {
      return json(res, 500, { ok: false });
    }
  }

  if (ruta === "/login" && metodo === "GET") {
    if (sesionDeToken(token)) return responder(res, 302, "", { Location: "/taller/" });
    return servirLogin(res);
  }

  if (ruta === "/api/login-usuarios" && metodo === "GET") {
    if (!config.mostrarUsuariosLogin) return json(res, 200, { mostrar: false, usuarios: [] });
    return json(res, 200, { mostrar: true, usuarios: usuariosParaLogin() });
  }

  if (ruta === "/api/login" && metodo === "POST") {
    let credenciales;
    try {
      validarContentTypeJson(req);
      credenciales = validarLogin(parsearJSON(await leerCuerpo(req, config.limiteLoginBytes)));
    } catch (e) {
      return json(res, e.estado || 400, { error: e.estado === 413 ? "Datos demasiado grandes" : e.message || "Solicitud inválida" });
    }
    const { usuario: login, clave } = credenciales;
    const bloqueo = estaBloqueado(ip, login);
    if (bloqueo) return json(res, 429, { error: `Demasiados intentos. Esperá ${bloqueo} minuto(s) y volvé a intentar.` });
    const u = usuarioPorLogin(login);
    // se verifica siempre una contraseña (aunque el usuario no exista) para no revelar qué usuarios existen
    const coincide = await verificarClave(clave, u && u.activo ? u.clave_hash : HASH_FALSO);
    const ok = !!(u && u.activo && coincide);
    if (!ok) {
      registrarFallo(ip, login);
      auditar(login, "ingreso_fallido", "", ip);
      return json(res, 401, { error: "Usuario o contraseña incorrectos." });
    }
    registrarExito(ip, login);
    const tk = crearSesion(u.id, ip);
    auditar(u.usuario, "ingreso", "", ip);
    return json(res, 200, { ok: true, apps: JSON.parse(u.apps) }, { "Set-Cookie": cookieSesion(req, tk) });
  }

  // --- a partir de acá hace falta sesión ---
  const sesion = sesionDeToken(token);
  const esApi = ruta.startsWith("/api/");
  if (!sesion) {
    if (esApi) return json(res, 401, { error: "Sesión vencida" });
    return responder(res, 302, "", { Location: "/login?next=" + encodeURIComponent(ruta) });
  }

  if (ruta === "/api/logout" && metodo === "POST") {
    cerrarSesion(token);
    auditar(sesion.usuario, "salida", "", ip);
    return json(res, 200, { ok: true }, { "Set-Cookie": cookieSesion(req, "", true) });
  }

  if (ruta === "/api/me" && metodo === "GET") {
    return json(res, 200, {
      usuario: sesion.usuario, nombre: sesion.nombre, rol: sesion.rol, nombreApp: sesion.nombreApp,
      apps: sesion.apps.filter((a) => APPS[a]).map((a) => ({ id: a, nombre: APPS[a].nombre, ruta: APPS[a].ruta })),
    });
  }

  if (ruta === "/api/admin/estado" && metodo === "GET") {
    if (!sesion.apps.includes("taller") || !["administrador", "developer"].includes(sesion.rol)) {
      return json(res, 403, { error: "Sólo administrador o developer puede consultar el estado operativo" });
    }
    const archivoEnv = path.join(RAIZ, ".env");
    let envLegible = false;
    try { fs.accessSync(archivoEnv, fs.constants.R_OK); envLegible = true; } catch (_) {}
    return json(res, 200, {
      ...diagnosticoOperativo(),
      https: { ...estadoHttps, cargado: !!config.tls, puerto: config.puertoHttps, redirigirHttp: config.redirigirHttp },
      env: { existe: fs.existsSync(archivoEnv), legible: envLegible, puertoHttp: config.puerto, ...diagnosticoEnv },
    });
  }

  if (ruta.startsWith("/api/dev/")) return atenderDev(req, res, url, sesion, ip, token);

  if (ruta === "/api/taller/bitacora" && metodo === "GET") {
    if (!sesion.apps.includes("taller") || !["administrador", "developer"].includes(sesion.rol)) {
      return json(res, 403, { error: "Sin acceso a la bitácora" });
    }
    const limiteSolicitado = Number(url.searchParams.get("limite") || 50);
    const desde = Number(url.searchParams.get("desde") || 0);
    const buscar = url.searchParams.get("buscar") || "";
    const usuario = url.searchParams.get("usuario") || "";
    if (!Number.isInteger(limiteSolicitado) || limiteSolicitado < 1 || limiteSolicitado > 200 || !Number.isInteger(desde) || desde < 0 || desde > 10000000 || buscar.length > 200 || usuario.length > 80) {
      return json(res, 400, { error: "Filtros de bitácora inválidos" });
    }
    return json(res, 200, consultarBitacora({ usuario: usuario === "Todos" ? "" : usuario, buscar, limite: limiteSolicitado, desde }));
  }

  if (ruta.startsWith("/api/taller/bitacora/") && metodo === "DELETE") {
    if (!sesion.apps.includes("taller") || !["administrador", "developer"].includes(sesion.rol)) {
      auditar(sesion.usuario, "operacion_rechazada", "DELETE bitácora", ip);
      return json(res, 403, { error: "Sólo administrador o developer puede eliminar entradas de bitácora" });
    }
    const id = ruta.slice("/api/taller/bitacora/".length);
    if (!id || id.length > 200 || /[\\/\u0000-\u001f]/.test(id)) return json(res, 400, { error: "Identificador inválido" });
    const hubo = borrarEntradaBitacora(id);
    auditar(sesion.usuario, "bitacora_borrada", id, ip);
    return json(res, 200, { ok: true, deleted: hubo });
  }

  if (ruta === "/api/taller/documento" && metodo === "PUT") {
    if (!sesion.apps.includes("taller")) return json(res, 403, { error: "Sin acceso a TallerPro" });
    let cuerpo;
    try {
      validarContentTypeJson(req);
      cuerpo = validarEscrituraTaller(parsearJSON(await leerCuerpo(req, config.limiteCuerpoMB * 1024 * 1024)));
    } catch (e) {
      return json(res, e.estado || 400, { error: e.estado === 413 ? "Datos demasiado grandes" : e.message || "Solicitud inválida" });
    }
    if (cuerpo.bitacora.reemplazar === true && !["administrador", "developer"].includes(sesion.rol)) {
      return json(res, 403, { error: "Sólo administrador o developer puede restaurar una bitácora completa" });
    }
    if (sesion.rol === "operario" && ((cuerpo.bitacora.borrar || []).length || cuerpo.bitacora.reemplazar === true)) {
      return json(res, 403, { error: "Los operarios no pueden eliminar ni reemplazar entradas de bitácora" });
    }
    if (sesion.rol === "operario" && !Number.isInteger(cuerpo.baseRev)) return json(res, 400, { error: "Falta la revisión base obligatoria" });
    let documento;
    try {
      documento = completarPrevioAjuste(parsearJSON(cuerpo.value));
      if (!Array.isArray(documento.bitacora) || documento.bitacora.length !== 0) {
        return json(res, 400, { error: "La bitácora se administra por su módulo y no puede viajar dentro del documento de TallerPro." });
      }
      validarDocumentoTaller(documento);
      if (sesion.rol === "operario") {
        const actual = leerClave(CLAVE_TALLER);
        if (!actual) return json(res, 409, { error: "conflicto", revActual: 0 });
        documento = fusionarCambioDeOperario(JSON.parse(actual.valor), documento, sesion.nombreApp);
      }
    } catch (e) {
      if (e instanceof DatosOperarioError || e instanceof ErrorPeticion || e instanceof SyntaxError) {
        const estado = e instanceof SyntaxError ? 400 : (e.estado || 400);
        auditar(sesion.usuario, "operacion_rechazada", `${CLAVE_TALLER}: ${e.message}`, ip);
        return json(res, estado, { error: e instanceof SyntaxError ? "Datos inválidos" : e.message });
      }
      throw e;
    }
    try {
      const resultado = guardarTallerConBitacora(
        JSON.stringify(documento),
        sesion.usuario,
        cuerpo.baseRev,
        cuerpo.bitacora,
        sesion.rol === "operario" ? sesion.nombreApp : null
      );
      // Deja constancia de quién guardó y desde qué IP, con las acciones de bitácora que viajaron en ese guardado.
      const acciones = (cuerpo.bitacora.agregar || []).map((b) => b && b.accion).filter(Boolean);
      const resumen = acciones.length ? `; ${acciones.length} movimiento(s): ${[...new Set(acciones)].slice(0, 8).join(", ")}`.slice(0, 400) : "";
      auditar(sesion.usuario, "guardado_taller", `rev ${resultado.rev}${resumen}`, ip);
      return json(res, 200, { key: CLAVE_TALLER, rev: resultado.rev, bitacoraInsertada: resultado.entradasBitacoraInsertadas });
    } catch (e) {
      if (e instanceof ConflictoError) {
        auditar(sesion.usuario, "conflicto", `${CLAVE_TALLER}: el servidor está en la versión ${e.revActual}`, ip);
        return json(res, 409, { error: "conflicto", revActual: e.revActual });
      }
      if (e instanceof ErrorPeticion || e instanceof DatosOperarioError) return json(res, e.estado || 400, { error: e.message });
      throw e;
    }
  }

  // --- almacenamiento clave/valor ---
  if (ruta === "/api/storage" && metodo === "GET") {
    const prefijo = url.searchParams.get("prefix") || "";
    if (prefijo.length > 200 || /[\u0000-\u001f]/.test(prefijo)) return json(res, 400, { error: "Prefijo inválido" });
    const app = appDeClave(prefijo);
    if (!app || !sesion.apps.includes(app)) return json(res, 403, { error: "Sin acceso" });
    let keys = listarClaves(prefijo).map((f) => f.clave);
    if (sesion.rol === "operario") keys = keys.filter((k) => k === CLAVE_TALLER);
    return json(res, 200, { keys });
  }

  if (ruta.startsWith("/api/storage/")) {
    let clave;
    try { clave = decodeURIComponent(ruta.slice("/api/storage/".length)); } catch (_) { return json(res, 400, { error: "Clave inválida" }); }
    if (!clave || clave.length > 200 || /[\u0000-\u001f]/.test(clave)) return json(res, 400, { error: "Clave inválida" });
    const app = appDeClave(clave);
    if (!app || !sesion.apps.includes(app)) return json(res, 403, { error: "Sin acceso a esta clave" });

    if (metodo === "GET") {
      if (sesion.rol === "operario" && clave !== CLAVE_TALLER) return json(res, 403, { error: "Sin acceso a esta clave" });
      const f = leerClave(clave);
      if (!f) return json(res, 404, { error: "Key not found: " + clave });
      let valor = f.valor;
      if (clave === CLAVE_TALLER) {
        try {
          const documento = JSON.parse(f.valor);
          if (!Array.isArray(documento.bitacora)) documento.bitacora = [];
          else documento.bitacora = [];
          valor = JSON.stringify(documento);
        } catch (_) {
          return json(res, 500, { error: "No se pudo preparar el documento de TallerPro" });
        }
      }
      if (sesion.rol === "operario") {
        try {
          const documento = JSON.parse(f.valor);
          documento.bitacora = [];
          valor = JSON.stringify(proyectarDatosParaOperario(documento));
        } catch (e) {
          console.error("[tallerpro] No se pudo proyectar la vista de operario:", e);
          return json(res, 500, { error: "No se pudieron preparar los datos" });
        }
      }
      return json(res, 200, { key: clave, value: valor, rev: f.rev, updated: f.actualizado, by: f.por });
    }
    if (metodo === "PUT") {
      let cuerpo;
      try {
        validarContentTypeJson(req);
        cuerpo = validarEscrituraStorage(parsearJSON(await leerCuerpo(req, config.limiteCuerpoMB * 1024 * 1024)));
      } catch (e) {
        return json(res, e.estado || 400, { error: e.estado === 413 ? "Datos demasiado grandes" : e.message || "Solicitud inválida" });
      }
      if (sesion.rol === "operario") {
        if (clave !== CLAVE_TALLER) return json(res, 403, { error: "Los operarios no pueden modificar esta clave" });
        if (!Number.isInteger(cuerpo.baseRev)) return json(res, 400, { error: "Falta la revisión base obligatoria" });
        const actual = leerClave(clave);
        if (!actual || actual.rev !== cuerpo.baseRev) {
          return json(res, 409, { error: "conflicto", revActual: actual ? actual.rev : 0 });
        }
        try {
          cuerpo.value = JSON.stringify(fusionarCambioDeOperario(JSON.parse(actual.valor), completarPrevioAjuste(JSON.parse(cuerpo.value)), sesion.nombreApp));
        } catch (e) {
          if (e instanceof DatosOperarioError || e instanceof SyntaxError) {
            auditar(sesion.usuario, "operacion_rechazada", `${clave}: ${e.message}`, ip);
            return json(res, e instanceof SyntaxError ? 400 : e.estado, { error: e instanceof SyntaxError ? "Datos inválidos" : e.message });
          }
          throw e;
        }
      } else {
        try {
          const valor = clave === CLAVE_TALLER ? completarPrevioAjuste(parsearJSON(cuerpo.value)) : parsearJSON(cuerpo.value);
          if (clave === CLAVE_TALLER) {
            validarDocumentoTaller(valor);
            if (valor.bitacora.length) throw new ErrorPeticion("La bitácora se guarda por su módulo. Actualizá el portal para conservar las entradas nuevas.");
          }
          if (/^panol-taller:bk[1-4]$/.test(clave)) {
            if (!valor || typeof valor !== "object" || Array.isArray(valor) || !Number.isFinite(valor.ts) || !valor.d || !Object.keys(valor).every((k) => k === "ts" || k === "d" || k === "bitacora") || ![2, 3].includes(Object.keys(valor).length)) {
              throw new ErrorPeticion("La copia automática tiene un formato inválido.");
            }
            validarDocumentoTaller(completarPrevioAjuste(valor.d));
            if (Object.hasOwn(valor, "bitacora") && (!Array.isArray(valor.bitacora) || valor.bitacora.length > 100000 || valor.bitacora.some((b) => {
              if (!b || typeof b !== "object" || Array.isArray(b)) return true;
              const campos = ["id", "fecha", "hora", "usuario", "accion", "detalle"];
              return Object.keys(b).sort().join("\0") !== [...campos].sort().join("\0") || campos.some((c) => typeof b[c] !== "string");
            }))) throw new ErrorPeticion("La bitácora de la copia tiene un formato inválido.");
          }
          cuerpo.value = JSON.stringify(valor);
        } catch (e) {
          if (e instanceof ErrorPeticion || e instanceof DatosOperarioError) return json(res, 400, { error: e.message });
          throw e;
        }
      }
      try {
        const r = clave === CLAVE_TALLER
          ? guardarTallerConBitacora(cuerpo.value, sesion.usuario, cuerpo.baseRev, { agregar: [] }, sesion.rol === "operario" ? sesion.nombreApp : null)
          : guardarClave(clave, cuerpo.value, sesion.usuario, cuerpo.baseRev);
        return json(res, 200, { key: clave, rev: r.rev });
      } catch (e) {
        if (e instanceof ConflictoError) {
          auditar(sesion.usuario, "conflicto", `${clave}: el servidor está en la versión ${e.revActual}`, ip);
          return json(res, 409, { error: "conflicto", revActual: e.revActual });
        }
        throw e;
      }
    }
    if (metodo === "DELETE") {
      if (sesion.rol === "operario") {
        auditar(sesion.usuario, "operacion_rechazada", `DELETE ${clave}`, ip);
        return json(res, 403, { error: "Los operarios no pueden borrar datos del servidor" });
      }
      const hubo = borrarClave(clave, sesion.usuario);
      auditar(sesion.usuario, "clave_borrada", clave, ip);
      return json(res, 200, { key: clave, deleted: hubo });
    }
    return json(res, 405, { error: "Método no permitido" });
  }

  if (esApi) return json(res, 404, { error: "No existe" });

  // --- páginas ---
  if (ruta === "/" || ruta === "/taller") return responder(res, 302, "", { Location: "/taller/" });
  if (ruta === "/dev" || ruta.startsWith("/dev/")) {
    if (sesion.rol !== "developer") return responder(res, 403, "El apartado Dev es sólo para el rol developer.", { "Content-Type": "text/plain; charset=utf-8" });
    if (ruta === "/dev") return responder(res, 302, "", { Location: "/dev/" });
  }
  for (const [id, a] of Object.entries(APPS)) {
    if (ruta.startsWith(a.ruta) && !sesion.apps.includes(id)) {
      return responder(res, 403, "No tenés acceso a esta aplicación.", { "Content-Type": "text/plain; charset=utf-8" });
    }
  }
  const archivo = resolverEstatico(config.distDir, ruta);
  if (!archivo) return responder(res, 404, "No encontrado", { "Content-Type": "text/plain; charset=utf-8" });
  return servirArchivo(res, archivo, ruta.startsWith("/assets/"));
}

// ---------- Apartado Dev (sólo rol developer) ----------
const segmento = (ruta, prefijo) => {
  try {
    const v = decodeURIComponent(ruta.slice(prefijo.length));
    return v && v.length <= 80 && !/[\\/\u0000-\u001f]/.test(v) ? v : null;
  } catch (_) { return null; }
};

const enteroParam = (url, nombre, def, min, max) => {
  const v = url.searchParams.get(nombre);
  const n = v === null || v === "" ? def : Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

const filtroTexto = (url, nombre) => {
  const v = url.searchParams.get(nombre) || "";
  return v.length <= 200 ? v : null;
};

async function atenderDev(req, res, url, sesion, ip, token) {
  const ruta = url.pathname;
  const metodo = req.method;
  if (sesion.rol !== "developer") {
    auditar(sesion.usuario, "operacion_rechazada", `${metodo} ${ruta}`, ip);
    return json(res, 403, { error: "El apartado Dev es sólo para el rol developer." });
  }
  const quien = { usuario: sesion.usuario, ip, tokenHash: sha256(token) };
  const cuerpo = async () => {
    validarContentTypeJson(req);
    return parsearJSON(await leerCuerpo(req, 64 * 1024));
  };
  try {
    if (ruta === "/api/dev/opciones" && metodo === "GET") return json(res, 200, { ...opcionesDev(), yo: sesion.usuario });
    if (ruta === "/api/dev/usuarios" && metodo === "GET") return json(res, 200, { usuarios: listarUsuariosDev() });
    if (ruta === "/api/dev/usuarios" && metodo === "POST") {
      await crearUsuarioDev(await cuerpo(), quien);
      return json(res, 201, { ok: true });
    }
    if (ruta.startsWith("/api/dev/usuarios/") && ruta.endsWith("/clave") && metodo === "POST") {
      const usuario = segmento(ruta.slice(0, -"/clave".length), "/api/dev/usuarios/");
      if (!usuario) return json(res, 400, { error: "Usuario inválido" });
      await cambiarClaveDev(usuario, await cuerpo(), quien);
      return json(res, 200, { ok: true });
    }
    if (ruta.startsWith("/api/dev/usuarios/") && (metodo === "PUT" || metodo === "DELETE")) {
      const usuario = segmento(ruta, "/api/dev/usuarios/");
      if (!usuario) return json(res, 400, { error: "Usuario inválido" });
      if (metodo === "DELETE") {
        eliminarUsuarioDev(usuario, quien);
        return json(res, 200, { ok: true });
      }
      return json(res, 200, { ok: true, cambiado: modificarUsuarioDev(usuario, await cuerpo(), quien) });
    }
    if (ruta === "/api/dev/sesiones" && metodo === "GET") {
      return json(res, 200, { sesiones: listarSesionesDev(quien.tokenHash) });
    }
    if (ruta.startsWith("/api/dev/sesiones/") && metodo === "DELETE") {
      const id = Number(segmento(ruta, "/api/dev/sesiones/"));
      if (!Number.isInteger(id) || id < 1) return json(res, 400, { error: "Sesión inválida" });
      cerrarSesionDev(id, quien);
      return json(res, 200, { ok: true });
    }
    if (ruta === "/api/dev/desbloquear" && metodo === "POST") {
      desbloquearDev(await cuerpo(), quien);
      return json(res, 200, { ok: true });
    }
    if (ruta === "/api/dev/actividad" && metodo === "GET") {
      const limite = enteroParam(url, "limite", 100, 1, 500);
      const desde = enteroParam(url, "desde", 0, 0, 10000000);
      const filtros = ["usuario", "accion", "ip", "buscar"].map((k) => filtroTexto(url, k));
      if (limite === null || desde === null || filtros.includes(null)) return json(res, 400, { error: "Filtros inválidos" });
      const [usuario, accion, ipFiltro, buscar] = filtros;
      return json(res, 200, consultarActividad({ usuario, accion, ip: ipFiltro, buscar, limite, desde }));
    }
    if (ruta === "/api/dev/ips" && metodo === "GET") return json(res, 200, { ips: resumenIps() });
    if (ruta === "/api/dev/backup" && metodo === "POST") return json(res, 201, await backupManualDev(quien));
    if (ruta === "/api/dev/actualizaciones" || ruta.startsWith("/api/dev/actualizaciones/")) {
      return await atenderActualizaciones(req, res, ruta, metodo, quien, cuerpo);
    }
    if (ruta === "/api/dev/movimientos" && metodo === "GET") {
      const limite = enteroParam(url, "limite", 100, 1, 500);
      const desde = enteroParam(url, "desde", 0, 0, 10000000);
      const usuario = filtroTexto(url, "usuario");
      const buscar = filtroTexto(url, "buscar");
      if (limite === null || desde === null || usuario === null || buscar === null) return json(res, 400, { error: "Filtros inválidos" });
      return json(res, 200, consultarMovimientos({ usuario, buscar, limite, desde }));
    }
    return json(res, 404, { error: "No existe" });
  } catch (e) {
    if (e instanceof ErrorDev || e instanceof ErrorPaquete || e instanceof ErrorPeticion || e instanceof SyntaxError) {
      return json(res, e.estado || 400, { error: e instanceof SyntaxError ? "Datos inválidos" : e.message });
    }
    if (e && e.estado === 413) return json(res, 413, { error: "Datos demasiado grandes" });
    throw e;
  }
}

// Actualizaciones del administrador: sólo developer, sólo desde esta misma PC (compila, commitea y puede publicar).
const esLocal = (ip) => ip === "127.0.0.1" || ip === "::1";

async function atenderActualizaciones(req, res, ruta, metodo, quien, cuerpo) {
  const disp = disponibilidad();
  if (ruta === "/api/dev/actualizaciones" && metodo === "GET") {
    return json(res, 200, { ...disp, local: esLocal(quien.ip), paquetes: disp.habilitado ? listarPaquetes() : [] });
  }
  if (!disp.habilitado) return json(res, 409, { error: `Actualizaciones no disponibles: ${disp.motivo}.` });
  if (!esLocal(quien.ip)) {
    auditar(quien.usuario, "operacion_rechazada", `${metodo} ${ruta} desde otra PC`, quien.ip);
    return json(res, 403, { error: "Las actualizaciones sólo se manejan desde la PC donde corre esta copia (localhost)." });
  }
  if (ruta === "/api/dev/actualizaciones" && metodo === "POST") {
    const tipo = String(req.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
    if (!["application/zip", "application/x-zip-compressed", "application/octet-stream"].includes(tipo)) {
      return json(res, 415, { error: "Se espera un archivo .zip." });
    }
    const nombre = String(req.headers["x-nombre-archivo"] || "").slice(0, 200);
    const est = recibirPaquete(await leerBytes(req, 30 * 1024 * 1024), decodeURIComponent(nombre), quien);
    return json(res, 201, { id: est.id, estado: est.estado });
  }
  const m = /^\/api\/dev\/actualizaciones\/([^/]+)(?:\/(verificar|aplicar|deshacer|publicar))?$/.exec(ruta);
  if (!m) return json(res, 404, { error: "No existe" });
  const [, id, accion] = m;
  if (!accion && metodo === "GET") {
    const d = detallePaquete(id);
    return d ? json(res, 200, d) : json(res, 404, { error: "No existe ese paquete." });
  }
  if (!accion && metodo === "DELETE") {
    descartar(id, quien);
    return json(res, 200, { ok: true });
  }
  if (accion && metodo === "POST") {
    if (accion === "publicar") {
      const c = await cuerpo();
      if (!c || c.confirmacion !== "PRODUCCION") return json(res, 400, { error: 'Para publicar hay que escribir PRODUCCION como confirmación.' });
    }
    const fn = { verificar, aplicar, deshacer, publicar }[accion];
    const est = fn(id, quien);
    return json(res, 202, { id: est.id, estado: est.estado });
  }
  return json(res, 405, { error: "Método no permitido" });
}

const atender = (req, res) => {
  manejar(req, res).catch((e) => {
    console.error("[tallerpro] error:", e);
    if (!res.headersSent) json(res, 500, { error: "Error interno" });
    else res.end();
  });
};

// Con HTTPS activo, el puerto HTTP sólo redirige. /api/salud sigue respondiendo en HTTP porque
// el actualizador del canal la consulta en http://127.0.0.1:PORT tras cada publicación.
function redirigirAHttps(req, res) {
  const url = String(req.url || "/");
  if (url.split("?")[0] === "/api/salud") return atender(req, res);
  let nombre = "";
  try { nombre = new URL(`http://${req.headers.host || ""}`).hostname; } catch (_) {}
  if (!/^(\[[0-9a-f:.]+\]|[a-z0-9.-]+)$/i.test(nombre)) {
    return responder(res, 400, "Host inválido", { "Content-Type": "text/plain; charset=utf-8" });
  }
  const puerto = config.puertoHttps === 443 ? "" : `:${config.puertoHttps}`;
  return responder(res, 308, "", { Location: `https://${nombre}${puerto}${url.startsWith("/") ? url : "/"}` });
}

const ajustarTiempos = (s) => {
  s.requestTimeout = 30000;
  s.headersTimeout = 10000;
  s.keepAliveTimeout = 5000;
  s.maxRequestsPerSocket = 1000;
  return s;
};
const nombreHost = config.host === "0.0.0.0" ? "localhost" : config.host;
const servidores = [];

const soloRedirige = !!config.tls && config.redirigirHttp;
const servidor = ajustarTiempos(http.createServer(soloRedirige ? redirigirAHttps : atender));
servidores.push(servidor);
servidor.listen(config.puerto, config.host, () => {
  const modo = soloRedirige ? `sólo redirige a HTTPS (salvo /api/salud)` : `datos en ${config.dataDir}`;
  console.log(`[tallerpro] Servidor en marcha: http://${nombreHost}:${config.puerto}  (${modo})`);
});

if (config.tls) {
  const servidorTls = ajustarTiempos(https.createServer({ ...config.tls, minVersion: "TLSv1.2" }, atender));
  servidores.push(servidorTls);
  // Un fallo del puerto HTTPS (ocupado, sin permiso) no debe tirar el portal HTTP.
  servidorTls.on("error", (e) => {
    estadoHttps.error = `puerto: ${e.code || e.message}`;
    console.error(`[tallerpro] ERROR: HTTPS no pudo iniciar en el puerto ${config.puertoHttps} (${e.code || e.message}). El portal sigue en HTTP.`);
    servidores.splice(servidores.indexOf(servidorTls), 1);
  });
  servidorTls.listen(config.puertoHttps, config.host, () => {
    estadoHttps.escuchando = true;
    console.log(`[tallerpro] HTTPS en marcha: https://${nombreHost}:${config.puertoHttps}  (datos en ${config.dataDir})`);
  });
}

// ---------- Tareas programadas ----------
async function backupSiCorresponde(forzar = false) {
  try {
    if (!forzar && (new Date().getHours() < config.backupHora || hayBackupDeHoy())) return;
    const dir = await hacerBackup();
    console.log(`[tallerpro] Backup diario guardado en ${dir}`);
    auditar("(sistema)", "backup", dir);
  } catch (e) {
    console.error("[tallerpro] Error al hacer el backup:", e);
    auditar("(sistema)", "backup_error", String(e && e.message));
  }
}
setInterval(() => { limpiarSesionesVencidas(); limpiarIntentosAntiguos(); backupSiCorresponde(); }, 5 * 60 * 1000).unref();
// Al arrancar: si el último backup tiene más de 20 horas (o no hay ninguno), se hace uno enseguida
setTimeout(() => backupSiCorresponde(Date.now() - ultimoBackupMs() > 20 * 3600 * 1000), 30 * 1000).unref();

const cerrar = () => {
  console.log("[tallerpro] Cerrando...");
  let pendientes = servidores.length;
  for (const s of servidores) {
    s.close(() => {
      pendientes -= 1;
      if (pendientes > 0) return;
      try { abrirDb().close(); } catch (_) {}
      process.exit(0);
    });
  }
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on("SIGINT", cerrar);
process.on("SIGTERM", cerrar);
