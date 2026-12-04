// Pestaña "Actualizaciones" del apartado Dev: recibe paquetes de fix del administrador
// (formato docs/FORMATO-PAQUETE-FIX.md), los fusiona sobre el código de IT, compila y prueba en una
// copia aparte, los aplica en el repo local con commit y, a pedido, los publica por el canal firmado.
// Sólo funciona en la copia de desarrollo (con node_modules y .git); en producción queda deshabilitada.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { config, RAIZ } from "./config.js";
import { auditar } from "./db.js";
import { leerZip, fusionar3, lineas, diffUnificado, ErrorPaquete } from "./fusion.js";

export { ErrorPaquete };

const DIR = () => path.join(config.dataDir, "actualizaciones");
const VERIFICACION = path.join(RAIZ, ".verificacion");
const CANAL = path.resolve(process.env.CANAL_DEPLOY_DIR || path.join(RAIZ, "..", "canal-deploy"));
const RUTA_PERMITIDA = /^src\/taller\/[A-Za-z0-9_-][A-Za-z0-9._-]*\.(jsx|js)$/;
const SHA = /^[0-9a-f]{64}$/;
const ID = /^\d{8}T\d{6}Z-[a-z0-9-]{1,40}$/;
const sha256 = (b) => crypto.createHash("sha256").update(b).digest("hex");
const RAIZ_CODEX = path.join(process.env.USERPROFILE || "", ".cache", "codex-runtimes", "codex-primary-runtime", "dependencies");

// ---------- Herramientas del equipo ----------
function buscar(nombres, extras = []) {
  const dirs = [...String(process.env.PATH || "").split(path.delimiter), ...extras].filter(Boolean);
  for (const d of dirs) for (const n of nombres) {
    const p = path.join(d, n);
    try { if (fs.statSync(p).isFile()) return p; } catch (_) {}
  }
  return "";
}
const gitExe = () => process.env.TALLERPRO_GIT || buscar(["git.exe", "git"], [path.join(RAIZ_CODEX, "native", "git", "cmd"), "C:\\Program Files\\Git\\cmd"]);
const pnpmExe = () => process.env.TALLERPRO_PNPM || buscar(["pnpm.cmd", "pnpm.exe", "pnpm"], [path.join(RAIZ_CODEX, "bin", "fallback")]);

function git(args) {
  const exe = gitExe();
  if (!exe) return { ok: false, salida: "git no disponible" };
  const r = spawnSync(exe, args, { cwd: RAIZ, encoding: "utf8", windowsHide: true, timeout: 60000 });
  return { ok: r.status === 0, salida: `${r.stdout || ""}${r.stderr || ""}`.trim() };
}

export function disponibilidad() {
  const forzado = process.env.ACTUALIZACIONES;
  const faltas = [];
  if (forzado === "0") faltas.push("deshabilitadas con ACTUALIZACIONES=0");
  else if (forzado !== "1") {
    if (!fs.existsSync(path.join(RAIZ, "node_modules", "esbuild"))) faltas.push("esta instalación no tiene herramientas de compilación (node_modules)");
    if (!fs.existsSync(path.join(RAIZ, ".git"))) faltas.push("no es el repositorio de desarrollo (.git)");
  }
  return {
    habilitado: !faltas.length,
    motivo: faltas.join("; "),
    git: !!gitExe(),
    pnpm: !!pnpmExe(),
    canal: fs.existsSync(path.join(CANAL, "publicar.ps1")),
  };
}

// ---------- Estado de cada paquete ----------
const dirPaquete = (id) => {
  if (!ID.test(id)) throw new ErrorPaquete("Paquete inválido.");
  return path.join(DIR(), id);
};
const leerEstado = (id) => {
  try { return JSON.parse(fs.readFileSync(path.join(dirPaquete(id), "estado.json"), "utf8")); } catch (_) { return null; }
};
const guardarEstado = (e) => {
  const tmp = path.join(dirPaquete(e.id), "estado.json.tmp");
  fs.writeFileSync(tmp, JSON.stringify(e, null, 2), "utf8");
  fs.renameSync(tmp, path.join(dirPaquete(e.id), "estado.json"));
};
const evento = (e, quien, accion, detalle = "") => {
  e.historial.push({ ts: Date.now(), usuario: quien.usuario, accion, detalle });
  auditar(quien.usuario, `actualizacion_${accion}`, `${e.id}${detalle ? ": " + detalle : ""}`, quien.ip);
};
const archivoNuestro = (ruta) => path.join(RAIZ, ...ruta.split("/"));
const leerNuestro = (ruta) => { try { return fs.readFileSync(archivoNuestro(ruta)); } catch (_) { return null; } };
const enPaquete = (id, ...partes) => path.join(dirPaquete(id), ...partes.flatMap((p) => p.split("/")));

let enCurso = null; // { id, accion, desde }

export function listarPaquetes() {
  if (!fs.existsSync(DIR())) return [];
  return fs.readdirSync(DIR()).filter((n) => ID.test(n)).sort().reverse().map(leerEstado).filter(Boolean).map(resumen);
}
const resumen = (e) => ({
  id: e.id, titulo: e.manifest.titulo, fecha: e.manifest.fecha, tipo: e.manifest.tipo, estado: e.estado, recibido: e.recibido,
  conflictos: e.archivos.reduce((s, a) => s + a.conflictos.length, 0),
  advertencias: e.archivos.reduce((s, a) => s + a.advertencias.length, 0) + e.alertas.length,
});

// ---------- Recepción y validación ----------
const textoValido = (buf) => !buf.includes(0) && Buffer.from(buf.toString("utf8"), "utf8").equals(buf);

function validarManifest(m) {
  const err = (t) => { throw new ErrorPaquete(`manifest.json: ${t}`); };
  if (!m || typeof m !== "object" || Array.isArray(m)) err("no es un objeto.");
  if (m.formato !== "tallerpro-fix/1") err('"formato" debe ser "tallerpro-fix/1".');
  if (typeof m.titulo !== "string" || !m.titulo.trim() || m.titulo.length > 200) err('"titulo" inválido.');
  if (typeof m.fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(m.fecha)) err('"fecha" debe ser AAAA-MM-DD.');
  if (!["fix", "mejora"].includes(m.tipo)) err('"tipo" debe ser "fix" o "mejora".');
  if (m.descripcion !== undefined && (typeof m.descripcion !== "string" || m.descripcion.length > 5000)) err('"descripcion" inválida.');
  if (m.comoProbar !== undefined && (!Array.isArray(m.comoProbar) || m.comoProbar.length > 30 || m.comoProbar.some((x) => typeof x !== "string" || x.length > 500))) err('"comoProbar" debe ser una lista de textos.');
  if (!Array.isArray(m.archivos) || !m.archivos.length || m.archivos.length > 10) err('"archivos" debe tener entre 1 y 10 elementos.');
  const vistos = new Set();
  for (const a of m.archivos) {
    if (!a || typeof a.ruta !== "string" || !RUTA_PERMITIDA.test(a.ruta)) err(`ruta no permitida: ${a && a.ruta}. Sólo se aceptan archivos .js/.jsx de src/taller/.`);
    if (vistos.has(a.ruta)) err(`ruta repetida: ${a.ruta}`);
    vistos.add(a.ruta);
    if (!SHA.test(String(a.despuesSha256 || ""))) err(`despuesSha256 inválido en ${a.ruta}.`);
    if (a.antesSha256 !== null && !SHA.test(String(a.antesSha256 || ""))) err(`antesSha256 inválido en ${a.ruta} (usar null si el archivo es nuevo).`);
  }
  return {
    formato: m.formato, titulo: m.titulo.trim(), fecha: m.fecha, tipo: m.tipo, descripcion: m.descripcion || "",
    comoProbar: m.comoProbar || [], archivos: m.archivos.map((a) => ({ ruta: a.ruta, antesSha256: a.antesSha256, despuesSha256: a.despuesSha256 })),
  };
}

export function recibirPaquete(zip, nombreZip, quien) {
  if (enCurso) throw new ErrorPaquete(`Hay una operación en curso (${enCurso.accion} de ${enCurso.id}). Esperá a que termine.`);
  const entradas = leerZip(zip);
  const porNombre = new Map(entradas.map((e) => [e.nombre, e.datos]));
  if (porNombre.size !== entradas.length) throw new ErrorPaquete("El zip tiene archivos repetidos.");
  const mBuf = porNombre.get("manifest.json");
  if (!mBuf) throw new ErrorPaquete("Falta manifest.json. El paquete tiene que seguir docs/FORMATO-PAQUETE-FIX.md (no se aceptan los zips viejos con dist/).");
  let manifest;
  try { manifest = validarManifest(JSON.parse(mBuf.toString("utf8").replace(/^\uFEFF/, ""))); } catch (e) {
    throw e instanceof ErrorPaquete ? e : new ErrorPaquete("manifest.json no es JSON válido.");
  }
  const permitidos = new Set(["manifest.json", "CAMBIOS.txt"]);
  for (const a of manifest.archivos) {
    permitidos.add(`despues/${a.ruta}`);
    if (a.antesSha256) permitidos.add(`antes/${a.ruta}`);
  }
  const sobrantes = entradas.map((e) => e.nombre).filter((n) => !permitidos.has(n));
  if (sobrantes.length) throw new ErrorPaquete(`El paquete trae archivos no permitidos: ${sobrantes.slice(0, 8).join(", ")}${sobrantes.length > 8 ? "…" : ""}. Sólo manifest.json, CAMBIOS.txt, antes/ y despues/ de los archivos declarados.`);
  for (const a of manifest.archivos) {
    const despues = porNombre.get(`despues/${a.ruta}`);
    if (!despues) throw new ErrorPaquete(`Falta despues/${a.ruta}.`);
    if (sha256(despues) !== a.despuesSha256) throw new ErrorPaquete(`El SHA-256 de despues/${a.ruta} no coincide con el manifiesto (archivo alterado o incompleto).`);
    if (!textoValido(despues)) throw new ErrorPaquete(`despues/${a.ruta} no es texto UTF-8.`);
    if (a.antesSha256) {
      const antes = porNombre.get(`antes/${a.ruta}`);
      if (!antes) throw new ErrorPaquete(`Falta antes/${a.ruta}.`);
      if (sha256(antes) !== a.antesSha256) throw new ErrorPaquete(`El SHA-256 de antes/${a.ruta} no coincide con el manifiesto.`);
      if (!textoValido(antes)) throw new ErrorPaquete(`antes/${a.ruta} no es texto UTF-8.`);
    } else if (leerNuestro(a.ruta)) {
      throw new ErrorPaquete(`${a.ruta} figura como archivo nuevo pero ya existe en la versión de IT.`);
    }
  }
  const cambios = porNombre.get("CAMBIOS.txt");
  if (cambios && !textoValido(cambios)) throw new ErrorPaquete("CAMBIOS.txt no es texto UTF-8.");

  const ts = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const slug = manifest.titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "paquete";
  let id = `${ts}-${slug}`;
  for (let n = 2; fs.existsSync(path.join(DIR(), id)); n += 1) id = `${ts}-${slug.slice(0, 36)}-${n}`;
  fs.mkdirSync(dirPaquete(id), { recursive: true });
  fs.writeFileSync(enPaquete(id, "paquete.zip"), zip);
  for (const e of entradas) {
    if (e.nombre === "manifest.json") continue;
    const destino = enPaquete(id, "contenido", e.nombre);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, e.datos);
  }
  const alertas = [];
  if (/\bDATOS\b/.test(manifest.descripcion)) alertas.push("El administrador marcó que el cambio toca el formato de los DATOS guardados: hay que integrarlo a mano (el servidor de IT valida los campos).");
  const est = {
    id, recibido: Date.now(), nombreZip: String(nombreZip || "").slice(0, 200), manifest,
    cambiosTxt: cambios ? cambios.toString("utf8").slice(0, 20000) : "",
    estado: "recibido", alertas, archivos: [], historial: [], verificacion: null, aplicado: null, publicado: null,
  };
  evento(est, quien, "recibida", manifest.titulo);
  fusionarPaquete(est);
  guardarEstado(est);
  return est;
}

// Fusiona cada archivo del paquete con la versión actual de IT y guarda el resultado.
function fusionarPaquete(est) {
  est.archivos = est.manifest.archivos.map((a) => {
    const despues = fs.readFileSync(enPaquete(est.id, "contenido", "despues", a.ruta), "utf8");
    const nuestroBuf = leerNuestro(a.ruta);
    let r;
    if (!a.antesSha256) r = { texto: despues.replace(/\r\n?/g, "\n"), conflictos: [], advertencias: [], aplicados: 1, yaPresentes: 0, cambiosAdmin: 1 };
    else r = fusionar3(fs.readFileSync(enPaquete(est.id, "contenido", "antes", a.ruta), "utf8"), nuestroBuf ? nuestroBuf.toString("utf8") : "", despues);
    const destino = enPaquete(est.id, "resultado", a.ruta);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, r.texto, "utf8");
    return {
      ruta: a.ruta, nuevo: !a.antesSha256, nuestroSha: nuestroBuf ? sha256(nuestroBuf) : null, resultadoSha: sha256(Buffer.from(r.texto, "utf8")),
      conflictos: r.conflictos, advertencias: r.advertencias, aplicados: r.aplicados, yaPresentes: r.yaPresentes, cambiosAdmin: r.cambiosAdmin,
      sinCambios: nuestroBuf ? nuestroBuf.toString("utf8").replace(/\r\n?/g, "\n") === r.texto : false,
    };
  });
  const conflictos = est.archivos.some((a) => a.conflictos.length);
  est.estado = conflictos || est.alertas.length ? "requiere_revision" : est.archivos.every((a) => a.sinCambios) ? "ya_integrado" : "fusionado";
  est.verificacion = null;
}

// Si el código de IT cambió desde la última fusión, se vuelve a fusionar (y hay que verificar de nuevo).
function refrescar(est) {
  if (!["recibido", "fusionado", "verificado", "fallo_verificacion", "requiere_revision", "ya_integrado"].includes(est.estado)) return false;
  const cambio = est.archivos.some((a) => { const b = leerNuestro(a.ruta); return (b ? sha256(b) : null) !== a.nuestroSha; });
  if (!cambio) return false;
  fusionarPaquete(est);
  est.historial.push({ ts: Date.now(), usuario: "(sistema)", accion: "refusionado", detalle: "el código de IT cambió desde la fusión anterior" });
  guardarEstado(est);
  return true;
}

const cola = (archivo, max = 40000) => {
  try {
    const b = fs.readFileSync(archivo, "utf8");
    return b.length > max ? "…\n" + b.slice(-max) : b;
  } catch (_) { return ""; }
};
const recortar = (t, max = 300000) => (t.length > max ? t.slice(0, max) + "\n… (recortado)" : t);

export function detallePaquete(id) {
  const est = leerEstado(id);
  if (!est) return null;
  refrescar(est);
  const archivos = est.archivos.map((a) => {
    const despues = lineas(fs.readFileSync(enPaquete(id, "contenido", "despues", a.ruta), "utf8"));
    const antes = a.nuevo ? [] : lineas(fs.readFileSync(enPaquete(id, "contenido", "antes", a.ruta), "utf8"));
    const nuestro = lineas((leerNuestro(a.ruta) || Buffer.alloc(0)).toString("utf8"));
    const resultado = lineas(fs.readFileSync(enPaquete(id, "resultado", a.ruta), "utf8"));
    return { ...a, diffAdmin: recortar(diffUnificado(antes, despues)), diffResultado: recortar(diffUnificado(nuestro, resultado)) };
  });
  return {
    ...est, archivos,
    log: cola(enPaquete(id, "operacion.log")),
    enCurso: enCurso && enCurso.id === id ? enCurso : null,
  };
}

// ---------- Ejecución de comandos ----------
const ENTORNO_EXCLUIDO = /^(PORT|HOST|DATA_DIR|HTTPS_|COOKIE_|CONFIAR_PROXY|LOGIN_|SESION_|MAX_INTENTOS|BLOQUEO_|LIMITE_|HISTORIAL_|BACKUP_|ADMIN_|MIN_CLAVE|ACTUALIZACIONES|NODE_OPTIONS)/;
function entornoLimpio() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!ENTORNO_EXCLUIDO.test(k)) env[k] = v;
  const extras = [path.dirname(process.execPath), path.dirname(pnpmExe() || "."), path.dirname(gitExe() || "."), path.join(RAIZ_CODEX, "node", "bin")];
  const clavePath = Object.keys(env).find((k) => k.toUpperCase() === "PATH") || "PATH";
  env[clavePath] = [...extras, env[clavePath] || ""].join(path.delimiter);
  return env;
}

function correr(log, exe, args, { cwd = RAIZ, timeoutMs = 15 * 60 * 1000, shell = false } = {}) {
  return new Promise((resolve) => {
    fs.appendFileSync(log, `\n$ ${path.basename(exe)} ${args.join(" ")}\n`);
    let hijo;
    try { hijo = spawn(exe, args, { cwd, env: entornoLimpio(), windowsHide: true, shell }); } catch (e) {
      fs.appendFileSync(log, `No se pudo iniciar: ${e.message}\n`);
      resolve(1);
      return;
    }
    const escribir = (c) => { try { fs.appendFileSync(log, c); } catch (_) {} };
    hijo.stdout.on("data", escribir);
    hijo.stderr.on("data", escribir);
    const t = setTimeout(() => { escribir(`\n[tiempo agotado: ${Math.round(timeoutMs / 60000)} min]\n`); hijo.kill(); }, timeoutMs);
    hijo.on("error", (e) => escribir(`\n[error: ${e.message}]\n`));
    hijo.on("close", (codigo) => { clearTimeout(t); escribir(`[código de salida ${codigo}]\n`); resolve(codigo ?? 1); });
  });
}

function enSegundoPlano(est, accion, quien, trabajo) {
  if (enCurso) throw new ErrorPaquete(`Hay una operación en curso (${enCurso.accion} de ${enCurso.id}). Esperá a que termine.`);
  enCurso = { id: est.id, accion, desde: Date.now() };
  const log = enPaquete(est.id, "operacion.log");
  fs.appendFileSync(log, `\n===== ${accion} — ${new Date().toLocaleString("es-AR")} — ${quien.usuario} =====\n`);
  Promise.resolve()
    .then(() => trabajo(log))
    .catch((e) => {
      fs.appendFileSync(log, `\nERROR: ${e && e.message ? e.message : e}\n`);
      const actual = leerEstado(est.id);
      if (actual) { evento(actual, quien, `${accion}_error`, String(e && e.message ? e.message : e).slice(0, 300)); guardarEstado(actual); }
    })
    .finally(() => { enCurso = null; });
}

const gitLimpio = (rutas) => {
  const r = git(["status", "--porcelain", "--", ...rutas]);
  if (!r.ok) return { ok: false, detalle: r.salida };
  return { ok: !r.salida, detalle: r.salida };
};

// ---------- Verificar: compilar y correr las pruebas en una copia aparte ----------
const EXCLUIR_COPIA = new Set(["data", "data-dev", "data-test", "node_modules", "dist", ".git", ".claude", ".verificacion"]);

export function verificar(id, quien) {
  const est = leerEstado(id);
  if (!est) throw new ErrorPaquete("No existe ese paquete.");
  refrescar(est);
  if (!["fusionado", "fallo_verificacion", "verificado"].includes(est.estado)) throw new ErrorPaquete(`No se puede verificar un paquete en estado "${est.estado}".`);
  const shas = est.archivos.map((a) => a.resultadoSha);
  evento(est, quien, "verificacion_iniciada");
  est.estado = "verificando";
  guardarEstado(est);
  enSegundoPlano(est, "verificar", quien, async (log) => {
    const copia = path.join(VERIFICACION, id);
    fs.rmSync(copia, { recursive: true, force: true });
    fs.mkdirSync(copia, { recursive: true });
    // La copia vive dentro del repo para que Node encuentre node_modules subiendo de carpeta (sin enlaces).
    for (const n of fs.readdirSync(RAIZ)) {
      if (EXCLUIR_COPIA.has(n) || n.startsWith(".env")) continue;
      fs.cpSync(path.join(RAIZ, n), path.join(copia, n), { recursive: true });
    }
    for (const a of est.archivos) {
      const destino = path.join(copia, ...a.ruta.split("/"));
      fs.mkdirSync(path.dirname(destino), { recursive: true });
      fs.copyFileSync(enPaquete(id, "resultado", a.ruta), destino);
    }
    fs.appendFileSync(log, `Copia de verificación: ${copia}\n`);
    let ok = (await correr(log, process.execPath, ["scripts/build.js"], { cwd: copia })) === 0;
    if (ok) {
      const pruebas = fs.readdirSync(path.join(copia, "tests")).filter((n) => n.endsWith(".test.js")).map((n) => `tests/${n}`);
      ok = (await correr(log, process.execPath, ["--test", "--test-concurrency=1", ...pruebas], { cwd: copia })) === 0;
    }
    try { fs.rmSync(copia, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch (_) {}
    const actual = leerEstado(id);
    actual.estado = ok ? "verificado" : "fallo_verificacion";
    actual.verificacion = { ok, ts: Date.now(), shas };
    evento(actual, quien, ok ? "verificada" : "verificacion_fallida");
    guardarEstado(actual);
  });
  return leerEstado(id);
}

// ---------- Aplicar en el repo local ----------
const compilar = (log) => correr(log, process.execPath, ["scripts/build.js"]);

export function aplicar(id, quien) {
  const est = leerEstado(id);
  if (!est) throw new ErrorPaquete("No existe ese paquete.");
  refrescar(est);
  if (est.estado !== "verificado" || !est.verificacion?.ok || est.verificacion.shas.join() !== est.archivos.map((a) => a.resultadoSha).join()) {
    throw new ErrorPaquete("Primero hay que verificarlo (compilar y probar) sobre el código actual.");
  }
  const rutas = [...est.archivos.map((a) => a.ruta), "dist"];
  const usaGit = !!gitExe();
  if (usaGit) {
    const limpio = gitLimpio(rutas);
    if (!limpio.ok) throw new ErrorPaquete(`Hay cambios sin commitear en los archivos que toca el paquete o en dist/. Commitealos o descartalos primero:\n${limpio.detalle}`);
  }
  est.estado = "aplicando";
  guardarEstado(est);
  enSegundoPlano(est, "aplicar", quien, async (log) => {
    for (const a of est.archivos) {
      const original = leerNuestro(a.ruta);
      if (original) {
        const respaldo = enPaquete(id, "respaldo", a.ruta);
        fs.mkdirSync(path.dirname(respaldo), { recursive: true });
        fs.writeFileSync(respaldo, original);
      }
      fs.mkdirSync(path.dirname(archivoNuestro(a.ruta)), { recursive: true });
      fs.copyFileSync(enPaquete(id, "resultado", a.ruta), archivoNuestro(a.ruta));
    }
    const actual = leerEstado(id);
    if ((await compilar(log)) !== 0) {
      restaurarRespaldo(actual);
      await compilar(log);
      actual.estado = "fallo_verificacion";
      evento(actual, quien, "aplicacion_fallida", "falló la compilación; se restauró la versión anterior");
      guardarEstado(actual);
      return;
    }
    let commit = "";
    if (usaGit) {
      git(["add", "--all", "--", ...rutas]);
      const mensaje = `fix(admin): ${est.manifest.titulo}\n\nPaquete del administrador ${id} (${est.manifest.fecha}, ${est.manifest.tipo}).\nAplicado desde el panel Dev por ${quien.usuario}.`;
      const r = git(["commit", "-m", mensaje]);
      fs.appendFileSync(log, `\n$ git commit\n${r.salida}\n`);
      if (r.ok) commit = git(["rev-parse", "--short", "HEAD"]).salida;
    }
    actual.estado = "aplicado";
    actual.aplicado = { ts: Date.now(), commit, usuario: quien.usuario };
    evento(actual, quien, "aplicada", commit ? `commit ${commit}` : "sin git: no se hizo commit");
    guardarEstado(actual);
  });
  return leerEstado(id);
}

function restaurarRespaldo(est) {
  for (const a of est.archivos) {
    const respaldo = enPaquete(est.id, "respaldo", a.ruta);
    if (fs.existsSync(respaldo)) fs.copyFileSync(respaldo, archivoNuestro(a.ruta));
    else fs.rmSync(archivoNuestro(a.ruta), { force: true });
  }
}

export function deshacer(id, quien) {
  const est = leerEstado(id);
  if (!est) throw new ErrorPaquete("No existe ese paquete.");
  if (!["aplicado", "publicado"].includes(est.estado)) throw new ErrorPaquete("Sólo se puede deshacer un paquete aplicado.");
  for (const a of est.archivos) {
    const b = leerNuestro(a.ruta);
    if (!b || sha256(Buffer.from(b.toString("utf8").replace(/\r\n?/g, "\n"), "utf8")) !== a.resultadoSha) {
      throw new ErrorPaquete(`${a.ruta} cambió después de aplicar este paquete: no se puede deshacer automáticamente.`);
    }
  }
  const rutas = [...est.archivos.map((a) => a.ruta), "dist"];
  const usaGit = !!gitExe();
  if (usaGit) {
    const limpio = gitLimpio(rutas);
    if (!limpio.ok) throw new ErrorPaquete(`Hay cambios sin commitear en src/ o dist/:\n${limpio.detalle}`);
  }
  est.estado = "deshaciendo";
  guardarEstado(est);
  enSegundoPlano(est, "deshacer", quien, async (log) => {
    restaurarRespaldo(est);
    const ok = (await compilar(log)) === 0;
    let commit = "";
    if (ok && usaGit) {
      git(["add", "--all", "--", ...rutas]);
      const r = git(["commit", "-m", `revert(admin): ${est.manifest.titulo}\n\nSe deshizo el paquete ${id} desde el panel Dev (${quien.usuario}).`]);
      fs.appendFileSync(log, `\n$ git commit\n${r.salida}\n`);
      if (r.ok) commit = git(["rev-parse", "--short", "HEAD"]).salida;
    }
    const actual = leerEstado(id);
    actual.estado = ok ? "deshecho" : "aplicado";
    evento(actual, quien, ok ? "deshecha" : "deshacer_fallido", commit ? `commit ${commit}` : "");
    guardarEstado(actual);
  });
  return leerEstado(id);
}

// ---------- Publicar a producción por el canal firmado ----------
export function publicar(id, quien) {
  const est = leerEstado(id);
  if (!est) throw new ErrorPaquete("No existe ese paquete.");
  if (!["aplicado", "fallo_publicacion"].includes(est.estado)) throw new ErrorPaquete("Primero hay que aplicarlo y probarlo en local.");
  const disp = disponibilidad();
  if (!disp.canal) throw new ErrorPaquete(`No se encontró el canal de despliegue en ${CANAL}.`);
  if (!disp.pnpm) throw new ErrorPaquete("No se encontró pnpm, que el canal necesita para verificar antes de publicar.");
  if (disp.git) {
    const limpio = gitLimpio(["."]);
    if (!limpio.ok) throw new ErrorPaquete(`El repo tiene cambios sin commitear; el canal publicaría también eso. Commitealos o descartalos primero:\n${limpio.detalle}`);
  }
  est.estado = "publicando";
  guardarEstado(est);
  enSegundoPlano(est, "publicar", quien, async (log) => {
    const mensaje = `Fix del administrador: ${est.manifest.titulo} (${id})`.slice(0, 480);
    const codigo = await correr(log, "powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(CANAL, "publicar.ps1"), "-Mensaje", mensaje, "-Produccion"], { cwd: CANAL, timeoutMs: 20 * 60 * 1000 });
    const actual = leerEstado(id);
    actual.estado = codigo === 0 ? "publicado" : "fallo_publicacion";
    actual.publicado = { ts: Date.now(), ok: codigo === 0, usuario: quien.usuario };
    evento(actual, quien, codigo === 0 ? "publicada" : "publicacion_fallida");
    guardarEstado(actual);
  });
  return leerEstado(id);
}

export function descartar(id, quien) {
  const est = leerEstado(id);
  if (!est) throw new ErrorPaquete("No existe ese paquete.");
  if (["aplicado", "aplicando", "publicando", "deshaciendo", "verificando", "publicado"].includes(est.estado)) {
    throw new ErrorPaquete("No se puede descartar un paquete aplicado o en curso (si está aplicado, primero deshacelo).");
  }
  auditar(quien.usuario, "actualizacion_descartada", `${id}: ${est.manifest.titulo}`, quien.ip);
  fs.rmSync(dirPaquete(id), { recursive: true, force: true });
}

// Al arrancar, una operación que quedó a medias (servidor reiniciado) se marca para revisar.
export function recuperarInterrumpidas() {
  const intermedios = { verificando: "fusionado", aplicando: "requiere_revision", deshaciendo: "requiere_revision", publicando: "fallo_publicacion" };
  for (const p of listarPaquetes()) {
    if (!intermedios[p.estado]) continue;
    const est = leerEstado(p.id);
    est.estado = intermedios[p.estado];
    est.historial.push({ ts: Date.now(), usuario: "(sistema)", accion: "interrumpida", detalle: `el servidor se reinició durante "${p.estado}"` });
    guardarEstado(est);
  }
}
