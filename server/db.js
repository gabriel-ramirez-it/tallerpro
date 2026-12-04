// Base de datos SQLite (módulo incorporado en Node 22: node:sqlite). Sin dependencias externas.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { config } from "./config.js";

// node:sqlite imprime un aviso de "experimental" en Node 22; lo silenciamos solo para ese aviso.
const emitir = process.emitWarning;
process.emitWarning = function (w, ...resto) {
  const txt = typeof w === "string" ? w : w && w.message;
  if (/SQLite is an experimental/i.test(txt || "")) return;
  return emitir.call(process, w, ...resto);
};
const require = createRequire(import.meta.url);
const { DatabaseSync, backup: sqliteBackup } = require("node:sqlite");

let db = null;
const TABLAS_TALLER = {
  productos: "taller_productos",
  movimientos: "taller_movimientos",
  ordenes: "taller_ordenes",
  flota: "taller_flota",
  cubiertas: "taller_cubiertas",
  alertas: "taller_alertas",
  novedades: "taller_novedades",
  talleresExternos: "taller_externos",
  solicitudesAnulacion: "taller_solicitudes_anulacion",
  combustibleMovimientos: "taller_combustible_movimientos",
};
const MARCA_TALLER_V1 = "taller.modulos.v1";

export function abrirDb() {
  if (db) return db;
  fs.mkdirSync(config.dataDir, { recursive: true });
  db = new DatabaseSync(path.join(config.dataDir, "tallerpro.sqlite"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS kv (
      clave TEXT PRIMARY KEY,
      valor TEXT NOT NULL,
      rev INTEGER NOT NULL,
      actualizado INTEGER NOT NULL,
      por TEXT
    );
    CREATE TABLE IF NOT EXISTS historial (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      clave TEXT NOT NULL,
      ts INTEGER NOT NULL,
      por TEXT,
      bytes INTEGER NOT NULL,
      hash TEXT NOT NULL,
      valor BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_historial_clave ON historial (clave, id);
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      usuario TEXT NOT NULL UNIQUE,
      nombre TEXT NOT NULL,
      rol TEXT NOT NULL,
      apps TEXT NOT NULL,
      clave_hash TEXT NOT NULL,
      activo INTEGER NOT NULL DEFAULT 1,
      creado INTEGER NOT NULL,
      ultimo_ingreso INTEGER
    );
    CREATE TABLE IF NOT EXISTS sesiones (
      token_hash TEXT PRIMARY KEY,
      usuario_id INTEGER NOT NULL,
      creada INTEGER NOT NULL,
      expira INTEGER NOT NULL,
      ip TEXT
    );
    CREATE TABLE IF NOT EXISTS intentos_login (
      clave TEXT PRIMARY KEY,
      cantidad INTEGER NOT NULL,
      ultimo INTEGER NOT NULL,
      bloqueado_hasta INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_intentos_login_ultimo ON intentos_login (ultimo);
    CREATE TABLE IF NOT EXISTS auditoria (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL,
      usuario TEXT,
      accion TEXT NOT NULL,
      detalle TEXT,
      ip TEXT
    );
    CREATE TABLE IF NOT EXISTS bitacora_taller (
      secuencia INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      fecha TEXT NOT NULL,
      hora TEXT NOT NULL,
      usuario TEXT NOT NULL,
      accion TEXT NOT NULL,
      detalle TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bitacora_fecha ON bitacora_taller (fecha DESC, hora DESC, secuencia DESC);
    CREATE INDEX IF NOT EXISTS idx_bitacora_usuario_fecha ON bitacora_taller (usuario, fecha DESC, hora DESC, secuencia DESC);
    CREATE TABLE IF NOT EXISTS migraciones_datos_modulo (
      modulo TEXT PRIMARY KEY,
      registros INTEGER NOT NULL,
      hash TEXT NOT NULL,
      fecha INTEGER NOT NULL
    );
  `);
  for (const tabla of Object.values(TABLAS_TALLER)) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${tabla} (id TEXT PRIMARY KEY, posicion INTEGER NOT NULL, payload TEXT NOT NULL)`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${tabla}_posicion ON ${tabla} (posicion, id)`);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS taller_combustible (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL)`);
  const columnasSesion = new Set(db.prepare("PRAGMA table_info(sesiones)").all().map((c) => c.name));
  if (!columnasSesion.has("ultima_actividad")) db.exec("ALTER TABLE sesiones ADD COLUMN ultima_actividad INTEGER");
  db.exec("UPDATE sesiones SET ultima_actividad = creada WHERE ultima_actividad IS NULL");
  return db;
}

const tx = (fn) => {
  const d = abrirDb();
  d.exec("BEGIN IMMEDIATE");
  try {
    const r = fn(d);
    d.exec("COMMIT");
    return r;
  } catch (e) {
    try { d.exec("ROLLBACK"); } catch (_) {}
    throw e;
  }
};

function listarRegistrosModulo(d, tabla) {
  return d.prepare(`SELECT id, posicion, payload FROM ${tabla} ORDER BY posicion, id`).all()
    .map((fila) => JSON.parse(fila.payload));
}

function datosModularesDesdeDocumento(documento) {
  const datos = {};
  for (const modulo of Object.keys(TABLAS_TALLER).filter((k) => k !== "combustibleMovimientos")) {
    const lista = documento && Array.isArray(documento[modulo]) ? documento[modulo] : [];
    datos[modulo] = lista;
  }
  const combustibleCompleto = documento?.combustible && typeof documento.combustible === "object" && !Array.isArray(documento.combustible)
    ? documento.combustible : {};
  datos.combustibleMovimientos = Array.isArray(combustibleCompleto.movimientos) ? combustibleCompleto.movimientos : [];
  datos.combustible = { ...combustibleCompleto };
  delete datos.combustible.movimientos;
  return datos;
}

function sincronizarListaModulo(d, modulo, lista) {
  const tabla = TABLAS_TALLER[modulo];
  if (!Array.isArray(lista)) throw new Error(`El módulo ${modulo} no contiene una lista válida.`);
  const existentes = new Map(d.prepare(`SELECT id, posicion, payload FROM ${tabla}`).all().map((f) => [f.id, f]));
  const vistos = new Set();
  const upsert = d.prepare(`INSERT INTO ${tabla} (id, posicion, payload) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET posicion=excluded.posicion, payload=excluded.payload`);
  for (let posicion = 0; posicion < lista.length; posicion += 1) {
    const item = lista[posicion];
    if (!item || typeof item !== "object" || Array.isArray(item) || typeof item.id !== "string" || !item.id || item.id.length > 200) {
      throw new Error(`El módulo ${modulo} contiene un registro sin identificador válido.`);
    }
    if (vistos.has(item.id)) throw new Error(`El módulo ${modulo} contiene identificadores duplicados.`);
    vistos.add(item.id);
    const payload = JSON.stringify(item);
    const anterior = existentes.get(item.id);
    if (!anterior || anterior.posicion !== posicion || anterior.payload !== payload) upsert.run(item.id, posicion, payload);
  }
  const borrar = d.prepare(`DELETE FROM ${tabla} WHERE id = ?`);
  for (const id of existentes.keys()) if (!vistos.has(id)) borrar.run(id);
}

function sincronizarModulosTaller(d, documento) {
  const datos = datosModularesDesdeDocumento(documento);
  for (const modulo of Object.keys(TABLAS_TALLER)) {
    sincronizarListaModulo(d, modulo, datos[modulo]);
  }
  const combustible = JSON.stringify(datos.combustible);
  d.prepare(`INSERT INTO taller_combustible (id, payload) VALUES (1, ?)
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload`).run(combustible);
  return datos;
}

function deshidratarDocumentoTaller(documento) {
  const copia = { ...documento };
  for (const modulo of Object.keys(TABLAS_TALLER).filter((k) => k !== "combustibleMovimientos")) copia[modulo] = [];
  copia.combustible = { ...(copia.combustible || {}), movimientos: [] };
  copia.bitacora = [];
  return copia;
}

function rehidratarDocumentoTaller(d, documento) {
  const copia = { ...documento };
  for (const modulo of Object.keys(TABLAS_TALLER).filter((k) => k !== "combustibleMovimientos")) {
    copia[modulo] = listarRegistrosModulo(d, TABLAS_TALLER[modulo]);
  }
  const combustible = d.prepare("SELECT payload FROM taller_combustible WHERE id = 1").get();
  const movimientos = listarRegistrosModulo(d, TABLAS_TALLER.combustibleMovimientos);
  copia.combustible = combustible ? JSON.parse(combustible.payload) : (copia.combustible || {});
  copia.combustible.movimientos = movimientos;
  copia.bitacora = filasBitacora(d);
  return copia;
}

function contarFilasModulares(d) {
  let total = Number(d.prepare("SELECT COUNT(*) AS n FROM taller_combustible").get().n);
  for (const tabla of Object.values(TABLAS_TALLER)) total += Number(d.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).get().n);
  return total;
}

export function migrarModulosTallerDesdeKV() {
  return tx((d) => {
    const marca = d.prepare("SELECT registros, hash FROM migraciones_datos_modulo WHERE modulo = ?").get(MARCA_TALLER_V1);
    if (marca) return { migrada: false, registros: marca.registros, hash: marca.hash };
    if (contarFilasModulares(d)) throw new Error("Las tablas del taller tienen datos sin marcador de migración; se detuvo para evitar duplicados.");

    const fuente = d.prepare("SELECT valor FROM kv WHERE clave = ?").get("panol-taller:data");
    const documento = fuente ? JSON.parse(fuente.valor) : {};
    const datosOrigen = datosModularesDesdeDocumento(documento);
    for (const modulo of Object.keys(TABLAS_TALLER)) sincronizarListaModulo(d, modulo, datosOrigen[modulo]);
    if (fuente) d.prepare("INSERT INTO taller_combustible (id, payload) VALUES (1, ?)").run(JSON.stringify(datosOrigen.combustible));

    const datosTabla = {};
    for (const modulo of Object.keys(TABLAS_TALLER)) datosTabla[modulo] = listarRegistrosModulo(d, TABLAS_TALLER[modulo]);
    const combustibleTabla = d.prepare("SELECT payload FROM taller_combustible WHERE id = 1").get();
    datosTabla.combustible = combustibleTabla ? JSON.parse(combustibleTabla.payload) : {};
    const hashFuente = sha256(JSON.stringify(datosOrigen));
    const hashTabla = sha256(JSON.stringify(datosTabla));
    const registros = contarFilasModulares(d);
    if (hashTabla !== hashFuente) throw new Error("El conteo/hash de los módulos normalizados no coincide con el JSON legado; se revirtió la migración.");

    if (fuente) {
      registrarHistorial(d, "panol-taller:data", fuente.valor, "(migración de módulos)", Date.now(), true);
      d.prepare("UPDATE kv SET valor = ? WHERE clave = ?").run(JSON.stringify(deshidratarDocumentoTaller(documento)), "panol-taller:data");
    }
    d.prepare("INSERT INTO migraciones_datos_modulo (modulo, registros, hash, fecha) VALUES (?,?,?,?)")
      .run(MARCA_TALLER_V1, registros, hashTabla, Date.now());
    return { migrada: true, registros, hash: hashTabla };
  });
}

const CAMPOS_BITACORA = ["id", "fecha", "hora", "usuario", "accion", "detalle"];
const prepararEntradaBitacora = (entrada, usuarioForzado) => {
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) throw new Error("Entrada de bitácora inválida.");
  if (Object.keys(entrada).sort().join("\0") !== [...CAMPOS_BITACORA].sort().join("\0")) throw new Error("La entrada de bitácora tiene campos inválidos.");
  for (const campo of CAMPOS_BITACORA) {
    if (typeof entrada[campo] !== "string" || entrada[campo].length > (campo === "detalle" ? 5000 : 200)) {
      throw new Error(`La entrada de bitácora tiene un valor inválido en ${campo}.`);
    }
  }
  if (!entrada.id) throw new Error("El identificador de bitácora es obligatorio.");
  return {
    id: entrada.id,
    fecha: entrada.fecha,
    hora: entrada.hora,
    usuario: usuarioForzado ?? entrada.usuario,
    accion: entrada.accion,
    detalle: entrada.detalle,
  };
};

function insertarEntradasBitacora(d, entradas, usuarioForzado) {
  const insertar = d.prepare("INSERT OR IGNORE INTO bitacora_taller (id, fecha, hora, usuario, accion, detalle) VALUES (?,?,?,?,?,?)");
  let insertadas = 0;
  for (const item of entradas) {
    const fila = prepararEntradaBitacora(item, usuarioForzado);
    const r = insertar.run(fila.id, fila.fecha, fila.hora, fila.usuario, fila.accion, fila.detalle);
    insertadas += Number(r.changes || 0);
  }
  return insertadas;
}

const filasBitacora = (d) => d.prepare("SELECT id, fecha, hora, usuario, accion, detalle FROM bitacora_taller ORDER BY secuencia").all()
  .map((r) => ({ id: r.id, fecha: r.fecha, hora: r.hora, usuario: r.usuario, accion: r.accion, detalle: r.detalle }));

export function migrarBitacoraDesdeKV() {
  return tx((d) => {
    const modulo = "taller.bitacora.v1";
    const completada = d.prepare("SELECT registros, hash, fecha FROM migraciones_datos_modulo WHERE modulo = ?").get(modulo);
    if (completada) return { migrada: false, registros: completada.registros, hash: completada.hash };

    const fuente = d.prepare("SELECT valor FROM kv WHERE clave = ?").get("panol-taller:data");
    let entradas = [];
    if (fuente) {
      const documento = JSON.parse(fuente.valor);
      if (!documento || !Array.isArray(documento.bitacora)) throw new Error("No se puede migrar la bitácora: el campo legado no es una lista.");
      entradas = documento.bitacora.map((x) => prepararEntradaBitacora(x));
    }
    const existente = Number(d.prepare("SELECT COUNT(*) AS total FROM bitacora_taller").get().total);
    if (existente) throw new Error("La tabla de bitácora tiene datos pero no tiene marcador de migración; se detuvo para evitar duplicarlos.");

    insertarEntradasBitacora(d, entradas);
    const migradas = filasBitacora(d);
    const hashFuente = sha256(JSON.stringify(entradas));
    const hashTabla = sha256(JSON.stringify(migradas));
    if (migradas.length !== entradas.length || hashTabla !== hashFuente) {
      throw new Error("La verificación de la bitácora migrada no coincide con el origen; la transacción fue cancelada.");
    }
    d.prepare("INSERT INTO migraciones_datos_modulo (modulo, registros, hash, fecha) VALUES (?,?,?,?)")
      .run(modulo, migradas.length, hashTabla, Date.now());
    return { migrada: true, registros: migradas.length, hash: hashTabla };
  });
}

export const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

export function auditar(usuario, accion, detalle = "", ip = "") {
  try {
    abrirDb().prepare("INSERT INTO auditoria (ts, usuario, accion, detalle, ip) VALUES (?,?,?,?,?)").run(Date.now(), usuario || null, accion, detalle, ip);
  } catch (e) {
    console.error("[tallerpro] No se pudo guardar la auditoría:", e && e.message ? e.message : e);
  }
}

// ---------- Almacenamiento clave/valor ----------
export function leerClave(clave) {
  const d = abrirDb();
  const fila = d.prepare("SELECT clave, valor, rev, actualizado, por FROM kv WHERE clave = ?").get(clave) || null;
  if (!fila || clave !== "panol-taller:data") return fila;
  try {
    fila.valor = JSON.stringify(rehidratarDocumentoTaller(d, JSON.parse(fila.valor)));
  } catch (e) {
    console.error("[tallerpro] No se pudieron rehidratar los módulos de TallerPro:", e && e.message ? e.message : e);
    throw e;
  }
  return fila;
}

export function listarClaves(prefijo) {
  return abrirDb().prepare("SELECT clave, rev, actualizado FROM kv WHERE clave LIKE ? ESCAPE '\\' ORDER BY clave").all(prefijo.replace(/[\\%_]/g, "\\$&") + "%");
}

export class ConflictoError extends Error {
  constructor(revActual) {
    super("conflicto");
    this.revActual = revActual;
  }
}

function guardarClaveEnTx(d, clave, valor, usuario, baseRev) {
  const actual = d.prepare("SELECT rev, valor FROM kv WHERE clave = ?").get(clave);
  if (actual && baseRev !== undefined && baseRev !== null && Number(baseRev) !== actual.rev) throw new ConflictoError(actual.rev);
  const rev = (actual ? actual.rev : 0) + 1;
  const ahora = Date.now();
  d.prepare(
    "INSERT INTO kv (clave, valor, rev, actualizado, por) VALUES (?,?,?,?,?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor, rev=excluded.rev, actualizado=excluded.actualizado, por=excluded.por"
  ).run(clave, valor, rev, ahora, usuario || null);
  registrarHistorial(d, clave, valor, usuario, ahora, false);
  return { rev };
}

// Guarda un valor. Si se pasa baseRev y no coincide con la versión actual del servidor, hay conflicto (alguien guardó antes).
export function guardarClave(clave, valor, usuario, baseRev) {
  return tx((d) => guardarClaveEnTx(d, clave, valor, usuario, baseRev));
}

export function guardarTallerConBitacora(valor, usuario, baseRev, cambios = {}, usuarioOperativo = null) {
  return tx((d) => {
    const resultado = guardarClaveEnTx(d, "panol-taller:data", valor, usuario, baseRev);
    const documento = JSON.parse(valor);
    sincronizarModulosTaller(d, documento);
    const entradas = Array.isArray(cambios.agregar) ? cambios.agregar : [];
    const usuarioForzado = usuarioOperativo || null;
    if (cambios.reemplazar === true) d.exec("DELETE FROM bitacora_taller");
    if (Array.isArray(cambios.borrar)) {
      const borrar = d.prepare("DELETE FROM bitacora_taller WHERE id = ?");
      for (const id of cambios.borrar) borrar.run(id);
    }
    const insertadas = insertarEntradasBitacora(d, entradas, usuarioForzado);
    if (cambios.reemplazar === true) {
      const todas = filasBitacora(d);
      d.prepare(`INSERT INTO migraciones_datos_modulo (modulo, registros, hash, fecha) VALUES (?,?,?,?)
        ON CONFLICT(modulo) DO UPDATE SET registros=excluded.registros, hash=excluded.hash, fecha=excluded.fecha`)
        .run("taller.bitacora.v1", todas.length, sha256(JSON.stringify(todas)), Date.now());
    }
    d.prepare("UPDATE kv SET valor = ? WHERE clave = ?").run(JSON.stringify(deshidratarDocumentoTaller(documento)), "panol-taller:data");
    return { ...resultado, entradasBitacoraInsertadas: insertadas };
  });
}

export function consultarBitacora({ usuario = "", buscar = "", limite = 50, desde = 0 } = {}) {
  const d = abrirDb();
  const filtros = [];
  const valores = [];
  if (usuario) { filtros.push("usuario = ?"); valores.push(usuario); }
  if (buscar) {
    filtros.push("(instr(lower(detalle), lower(?)) > 0 OR instr(lower(accion), lower(?)) > 0)");
    valores.push(buscar, buscar);
  }
  const where = filtros.length ? ` WHERE ${filtros.join(" AND ")}` : "";
  const total = Number(d.prepare(`SELECT COUNT(*) AS total FROM bitacora_taller${where}`).get(...valores).total);
  const usuarios = d.prepare("SELECT DISTINCT usuario FROM bitacora_taller WHERE usuario <> '' ORDER BY usuario COLLATE NOCASE").all().map((r) => r.usuario);
  const filas = d.prepare(`SELECT id, fecha, hora, usuario, accion, detalle FROM bitacora_taller${where} ORDER BY fecha DESC, hora DESC, secuencia DESC LIMIT ? OFFSET ?`)
    .all(...valores, limite, desde);
  return {
    registros: filas.map((r) => ({ id: r.id, fecha: r.fecha, hora: r.hora, usuario: r.usuario, accion: r.accion, detalle: r.detalle })),
    total,
    usuarios,
  };
}

export function borrarEntradaBitacora(id) {
  return tx((d) => Number(d.prepare("DELETE FROM bitacora_taller WHERE id = ?").run(id).changes || 0) > 0);
}

export function exportarBitacora() {
  return filasBitacora(abrirDb());
}

export function borrarClave(clave, usuario) {
  return tx((d) => {
    const actual = d.prepare("SELECT valor FROM kv WHERE clave = ?").get(clave);
    if (actual) {
      let valorHistorial = actual.valor;
      if (clave === "panol-taller:data") {
        try { valorHistorial = JSON.stringify(rehidratarDocumentoTaller(d, JSON.parse(actual.valor))); } catch (_) {}
      }
      registrarHistorial(d, clave, valorHistorial, usuario, Date.now(), true);
    }
    d.prepare("DELETE FROM kv WHERE clave = ?").run(clave);
    if (clave === "panol-taller:data") {
      for (const tabla of Object.values(TABLAS_TALLER)) d.exec(`DELETE FROM ${tabla}`);
      d.exec("DELETE FROM taller_combustible; DELETE FROM bitacora_taller;");
      d.prepare("DELETE FROM migraciones_datos_modulo WHERE modulo IN (?,?)").run(MARCA_TALLER_V1, "taller.bitacora.v1");
    }
    return !!actual;
  });
}

// Historial: versión comprimida, como mucho una cada N minutos (o siempre si forzar=true). Se podan versiones viejas.
export function registrarHistorial(d, clave, valor, usuario, ahora, forzar) {
  const hash = sha256(valor);
  const ultimo = d.prepare("SELECT ts, hash FROM historial WHERE clave = ? ORDER BY id DESC LIMIT 1").get(clave);
  if (ultimo && ultimo.hash === hash) return false;
  if (!forzar && ultimo && ahora - ultimo.ts < config.historialMinutos * 60 * 1000) return false;
  const comprimido = zlib.gzipSync(Buffer.from(valor, "utf8"));
  d.prepare("INSERT INTO historial (clave, ts, por, bytes, hash, valor) VALUES (?,?,?,?,?,?)").run(clave, ahora, usuario || null, Buffer.byteLength(valor), hash, comprimido);
  podarHistorial(d, clave, ahora);
  return true;
}

function podarHistorial(d, clave, ahora) {
  const corte = ahora - config.historialDiasDiarias * 24 * 3600 * 1000;
  d.prepare(
    // parámetros posicionales simples: Node 22.13 no acepta repetir ?1 en la misma consulta
    `DELETE FROM historial WHERE clave = ?
       AND id NOT IN (SELECT id FROM historial WHERE clave = ? ORDER BY id DESC LIMIT ?)
       AND id NOT IN (SELECT MAX(id) FROM historial WHERE clave = ? AND ts >= ? GROUP BY date(ts/1000, 'unixepoch', 'localtime'))`
  ).run(clave, clave, config.historialMaxVersiones, clave, corte);
}

export function listarHistorial(clave, limite = 50) {
  return abrirDb().prepare("SELECT id, ts, por, bytes FROM historial WHERE clave = ? ORDER BY id DESC LIMIT ?").all(clave, limite);
}

export function leerHistorial(id) {
  const f = abrirDb().prepare("SELECT id, clave, ts, por, bytes, valor FROM historial WHERE id = ?").get(id);
  if (!f) return null;
  return { ...f, valor: zlib.gunzipSync(Buffer.from(f.valor)).toString("utf8") };
}

// ---------- Backups ----------
const dosdig = (n) => String(n).padStart(2, "0");
export const fechaLocal = (d = new Date()) => `${d.getFullYear()}-${dosdig(d.getMonth() + 1)}-${dosdig(d.getDate())}`;
const nombreArchivo = (clave) => clave.replace(/[^a-zA-Z0-9._-]/g, "_");

export async function hacerBackup(etiqueta) {
  const d = abrirDb();
  const dia = etiqueta || fechaLocal();
  const dir = path.join(config.dataDir, "backups", dia);
  fs.mkdirSync(dir, { recursive: true });
  // Copia completa de la base (consistente, aunque el servidor esté en uso)
  const archivoDb = path.join(dir, "tallerpro.sqlite");
  await sqliteBackup(d, archivoDb);
  const copia = new DatabaseSync(archivoDb, { readOnly: true });
  let integridad;
  try { integridad = copia.prepare("PRAGMA integrity_check").get()?.integrity_check; }
  finally { copia.close(); }
  if (integridad !== "ok") throw new Error(`El backup SQLite no pasó integrity_check: ${integridad || "sin resultado"}`);
  // Además, cada conjunto de datos como JSON legible (sirve para importar con "npm run importar")
  const filas = d.prepare("SELECT clave, valor FROM kv").all();
  const bitacora = exportarBitacora();
  for (const f of filas) {
    let valor = f.valor;
    if (f.clave === "panol-taller:data") {
      try { valor = leerClave(f.clave).valor; } catch (_) { valor = JSON.stringify({ ...JSON.parse(f.valor), bitacora }); }
    }
    fs.writeFileSync(path.join(dir, nombreArchivo(f.clave) + ".json"), valor, "utf8");
  }
  fs.writeFileSync(path.join(dir, "taller-bitacora.json"), JSON.stringify(bitacora), "utf8");
  const archivos = fs.readdirSync(dir).filter((n) => n !== "backup-manifest.json" && (n.endsWith(".sqlite") || n.endsWith(".json"))).sort();
  const contenido = Object.fromEntries(archivos.map((nombre) => {
    const bytes = fs.readFileSync(path.join(dir, nombre));
    return [nombre, { bytes: bytes.length, sha256: sha256(bytes) }];
  }));
  const manifiesto = {
    formato: 1,
    generado: new Date().toISOString(),
    integridadSQLite: integridad,
    archivos: contenido,
  };
  const temporal = path.join(dir, "backup-manifest.json.tmp");
  fs.writeFileSync(temporal, JSON.stringify(manifiesto, null, 2), "utf8");
  fs.renameSync(temporal, path.join(dir, "backup-manifest.json"));
  podarBackups();
  return dir;
}

export function podarBackups() {
  const base = path.join(config.dataDir, "backups");
  if (!fs.existsSync(base)) return;
  const dirs = fs.readdirSync(base).filter((n) => /^\d{4}-\d{2}-\d{2}/.test(n)).sort();
  const sobran = dirs.length - config.backupDias;
  for (let i = 0; i < sobran; i++) fs.rmSync(path.join(base, dirs[i]), { recursive: true, force: true });
}

export function hayBackupDeHoy() {
  return fs.existsSync(path.join(config.dataDir, "backups", fechaLocal(), "tallerpro.sqlite"));
}

// Fecha (ms) del backup más reciente, o 0 si no hay ninguno
export function ultimoBackupMs() {
  const base = path.join(config.dataDir, "backups");
  if (!fs.existsSync(base)) return 0;
  const tiempos = fs.readdirSync(base).filter((n) => /^\d{4}-\d{2}-\d{2}/.test(n)).map((n) => {
    try { return fs.statSync(path.join(base, n, "tallerpro.sqlite")).mtimeMs; } catch (_) { return 0; }
  });
  return tiempos.length ? Math.max(...tiempos) : 0;
}

export function diagnosticoOperativo() {
  const d = abrirDb();
  const dbFile = path.join(config.dataDir, "tallerpro.sqlite");
  const walFile = dbFile + "-wal";
  const inicioQuickCheck = process.hrtime.bigint();
  const integrity = d.prepare("PRAGMA quick_check").all().map((r) => Object.values(r)[0]);
  const quickCheckMs = Number(process.hrtime.bigint() - inicioQuickCheck) / 1e6;
  let diskFreeBytes = null;
  try {
    const stat = fs.statfsSync(config.dataDir);
    diskFreeBytes = Number(stat.bavail) * Number(stat.bsize);
  } catch (_) {}
  const backupMs = ultimoBackupMs();
  const backupBase = path.join(config.dataDir, "backups");
  const backupNombre = backupMs ? fs.readdirSync(backupBase).find((n) => {
    try { return fs.statSync(path.join(backupBase, n, "tallerpro.sqlite")).mtimeMs === backupMs; } catch (_) { return false; }
  }) : "";
  const backupDir = backupNombre ? path.join(backupBase, backupNombre) : "";
  const backupFile = backupDir ? path.join(backupDir, "tallerpro.sqlite") : "";
  const manifestFile = backupDir ? path.join(backupDir, "backup-manifest.json") : "";
  return {
    sqliteOk: integrity.length > 0 && integrity.every((x) => x === "ok"),
    sqliteIntegrity: integrity,
    databaseBytes: fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0,
    walBytes: fs.existsSync(walFile) ? fs.statSync(walFile).size : 0,
    diskFreeBytes,
    quickCheckMs: Number(quickCheckMs.toFixed(2)),
    auditoriaRegistros: Number(d.prepare("SELECT COUNT(*) AS n FROM auditoria").get().n),
    ultimoBackup: backupMs ? new Date(backupMs).toISOString() : null,
    ultimoBackupEdadMs: backupMs ? Math.max(0, Date.now() - backupMs) : null,
    ultimoBackupConManifiesto: !!(backupFile && fs.existsSync(backupFile) && fs.existsSync(manifestFile)),
  };
}
