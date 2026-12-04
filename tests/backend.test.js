import assert from "node:assert/strict";
import fs from "node:fs";
import https from "node:https";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import test, { after, before } from "node:test";
import { crearServidorPrueba, login, pedirConSesion, puertoLibre, USUARIOS_PRUEBA } from "./helpers/servidor-prueba.js";
import { datosCompletosPrueba } from "./helpers/datos-prueba.js";
import { completarPrevioAjuste, validarDocumentoTaller } from "../server/permisos-taller.js";
import { crearZip, leerZip, fusionar3, diffBloques, lineas } from "../server/fusion.js";

let ctx;
let adminCookie;
let operCookie;

test("un borrador de combustible sin previoAjuste conserva el movimiento y se normaliza", () => {
  const documento = datosCompletosPrueba();
  delete documento.combustible.movimientos[0].previoAjuste;
  completarPrevioAjuste(documento);
  assert.equal(documento.combustible.movimientos[0].previoAjuste, false);
  assert.doesNotThrow(() => validarDocumentoTaller(documento));
  documento.combustible.movimientos[0].campoAjeno = 1;
  assert.throws(() => validarDocumentoTaller(documento), /campos no permitidos/);
});

test("una orden nueva sin horasHombre ni tipoAccion se completa y no bloquea el guardado", () => {
  const documento = datosCompletosPrueba();
  assert.ok(documento.ordenes.length, "los datos de prueba deben traer órdenes");
  delete documento.ordenes[0].horasHombre;
  delete documento.ordenes[0].tipoAccion;
  assert.throws(() => validarDocumentoTaller(structuredClone(documento)), /Órdenes: contiene campos no permitidos o incompletos/);
  completarPrevioAjuste(documento);
  assert.equal(documento.ordenes[0].horasHombre, 0);
  assert.equal(documento.ordenes[0].tipoAccion, "preventiva");
  assert.doesNotThrow(() => validarDocumentoTaller(documento));
  documento.ordenes[0].campoAjeno = 1;
  assert.throws(() => validarDocumentoTaller(documento), /campos no permitidos/);
});

before(async () => {
  ctx = await crearServidorPrueba("backend");
});

after(async () => {
  if (ctx) await ctx.limpiar();
});

test("salud, login nuevo y Citación deshabilitada", async () => {
  const salud = await fetch(ctx.base + "/api/salud");
  assert.equal(salud.status, 200);
  assert.deepEqual(await salud.json(), { ok: true });
  assert.match(salud.headers.get("content-security-policy") || "", /default-src 'self'/);
  assert.equal(salud.headers.get("x-frame-options"), "DENY");
  assert.match(salud.headers.get("permissions-policy") || "", /camera=\(\)/);
  const loginRespuesta = await fetch(ctx.base + "/login");
  const loginCsp = loginRespuesta.headers.get("content-security-policy") || "";
  const loginHtml = await loginRespuesta.text();
  assert.match(loginHtml, /Ingresar con usuario y contraseña/);
  assert.doesNotMatch(loginHtml, /¿QUIÉN SOS\?/);
  const nonce = loginHtml.match(/<script nonce="([^"]+)">/)?.[1];
  assert.ok(nonce);
  assert.match(loginCsp, new RegExp(`nonce-${nonce.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
});

test("rechaza credenciales incorrectas sin revelar el usuario", async () => {
  const r = await fetch(ctx.base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ctx.base },
    body: JSON.stringify({ usuario: "no_existe", clave: "incorrecta" }),
  });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error, "Usuario o contraseña incorrectos.");
});

test("exige JSON correcto y rechaza campos inesperados", async () => {
  let r = await fetch(ctx.base + "/api/login", {
    method: "POST",
    headers: { Origin: ctx.base },
    body: JSON.stringify({ usuario: "x", clave: "y" }),
  });
  assert.equal(r.status, 415);

  r = await fetch(ctx.base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ctx.base },
    body: JSON.stringify({ usuario: "x", clave: "y", rol: "administrador" }),
  });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /Campo no permitido/);

  r = await fetch(ctx.base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://sitio-ajeno.invalid" },
    body: JSON.stringify({ usuario: "x", clave: "y" }),
  });
  assert.equal(r.status, 403);

  r = await fetch(ctx.base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ctx.base },
    body: JSON.stringify({ usuario: "x", clave: "x".repeat(20000) }),
  });
  assert.equal(r.status, 413);
});

test("crea sesiones separadas para administrador y operario", async () => {
  const admin = await login(ctx.base, USUARIOS_PRUEBA.administrador);
  assert.equal(admin.response.status, 200);
  assert.ok(admin.cookie);
  adminCookie = admin.cookie;
  const oper = await login(ctx.base, USUARIOS_PRUEBA.operario);
  assert.equal(oper.response.status, 200);
  assert.ok(oper.cookie);
  operCookie = oper.cookie;

  const meAdmin = await (await pedirConSesion(ctx.base, adminCookie, "/api/me")).json();
  const meOper = await (await pedirConSesion(ctx.base, operCookie, "/api/me")).json();
  assert.equal(meAdmin.rol, "administrador");
  assert.equal(meOper.rol, "operario");
  assert.deepEqual(meAdmin.apps.map((a) => a.id), ["taller"]);
  assert.deepEqual(meOper.apps.map((a) => a.id), ["taller"]);
  const citacion = await pedirConSesion(ctx.base, adminCookie, "/citacion/");
  assert.equal(citacion.status, 404);
});

test("el bloqueo de login es global por usuario y sobrevive al reinicio", async () => {
  for (let i = 0; i < 5; i += 1) {
    const r = await fetch(ctx.base + "/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ctx.base },
      body: JSON.stringify({ usuario: "usuario_bloqueado", clave: "incorrecta" }),
    });
    assert.equal(r.status, 401);
  }
  let r = await fetch(ctx.base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ctx.base },
    body: JSON.stringify({ usuario: "usuario_bloqueado", clave: "incorrecta" }),
  });
  assert.equal(r.status, 429);
  await ctx.detener();
  await ctx.iniciar();
  r = await fetch(ctx.base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ctx.base },
    body: JSON.stringify({ usuario: "usuario_bloqueado", clave: "incorrecta" }),
  });
  assert.equal(r.status, 429);
  const db = new DatabaseSync(path.join(ctx.dir, "tallerpro.sqlite"), { readOnly: true });
  assert.ok(db.prepare("SELECT COUNT(*) n FROM intentos_login WHERE bloqueado_hasta > ?").get(Date.now()).n >= 1);
  db.close();
});

test("el servidor vence sesiones por inactividad sin renovar el máximo absoluto", async () => {
  const nueva = await login(ctx.base, USUARIOS_PRUEBA.operario);
  assert.equal(nueva.response.status, 200);
  const token = decodeURIComponent(nueva.cookie.slice(nueva.cookie.indexOf("=") + 1));
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const db = new DatabaseSync(path.join(ctx.dir, "tallerpro.sqlite"));
  const expiraOriginal = db.prepare("SELECT expira FROM sesiones WHERE token_hash = ?").get(tokenHash).expira;
  db.prepare("UPDATE sesiones SET ultima_actividad = ? WHERE token_hash = ?").run(Date.now() - 2 * 60 * 1000, tokenHash);
  let me = await pedirConSesion(ctx.base, nueva.cookie, "/api/me");
  assert.equal(me.status, 200);
  assert.equal(db.prepare("SELECT expira FROM sesiones WHERE token_hash = ?").get(tokenHash).expira, expiraOriginal);
  db.prepare("UPDATE sesiones SET ultima_actividad = ? WHERE token_hash = ?")
    .run(Date.now() - 16 * 60 * 1000, tokenHash);
  db.close();
  me = await pedirConSesion(ctx.base, nueva.cookie, "/api/me");
  assert.equal(me.status, 401);
});

test("almacenamiento conserva revisiones y rechaza escrituras obsoletas", async () => {
  const key = encodeURIComponent("panol-taller:prueba-automatica");
  let r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${key}`, {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify({ valor: 1 }) }),
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).rev, 1);

  r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${key}`);
  const leido = await r.json();
  assert.equal(r.status, 200);
  assert.equal(leido.rev, 1);

  r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${key}`, {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify({ valor: 2 }), baseRev: 1 }),
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).rev, 2);

  r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${key}`, {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify({ valor: 3 }), baseRev: 1 }),
  });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).error, "conflicto");

  r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${key}`, { method: "DELETE" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).deleted, true);
});

test("valida el sobre y el esquema de los datos antes de guardarlos", async () => {
  const key = encodeURIComponent("panol-taller:prueba-validacion");
  let r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${key}`, {
    method: "PUT",
    body: JSON.stringify({ value: "{}", inesperado: true }),
  });
  assert.equal(r.status, 400);

  r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${encodeURIComponent("panol-taller:data")}`, {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify({ productos: [] }) }),
  });
  assert.equal(r.status, 400);
});

test("impide acceder a claves fuera de una aplicación autorizada", async () => {
  const r = await pedirConSesion(ctx.base, operCookie, "/api/storage/otra-app%3Adatos");
  assert.equal(r.status, 403);
  const estadoOperario = await pedirConSesion(ctx.base, operCookie, "/api/admin/estado");
  assert.equal(estadoOperario.status, 403);
  const estadoAdmin = await pedirConSesion(ctx.base, adminCookie, "/api/admin/estado");
  assert.equal(estadoAdmin.status, 200);
  const diagnostico = await estadoAdmin.json();
  assert.equal(diagnostico.sqliteOk, true);
  assert.ok(Number.isInteger(diagnostico.databaseBytes));
  assert.ok(Number.isInteger(diagnostico.walBytes));
});

test("el backend entrega una vista limitada al operario y conserva los datos administrativos", async () => {
  const clave = encodeURIComponent("panol-taller:data");
  const copia = encodeURIComponent("panol-taller:bk1");
  const completos = datosCompletosPrueba();
  const bitacoraInicial = completos.bitacora;
  const documentoInicial = { ...completos, bitacora: [] };

  let r = await pedirConSesion(ctx.base, adminCookie, "/api/taller/documento", {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify(documentoInicial), bitacora: { agregar: bitacoraInicial } }),
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).rev, 1);

  r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${copia}`, {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify({ ts: Date.now(), d: completos, bitacora: bitacoraInicial }) }),
  });
  assert.equal(r.status, 200);

  r = await pedirConSesion(ctx.base, operCookie, `/api/storage/${clave}`);
  assert.equal(r.status, 200);
  const respuestaOperario = await r.json();
  assert.equal(respuestaOperario.rev, 1);
  const vista = JSON.parse(respuestaOperario.value);
  assert.equal(vista.productos[0].precioUnitario, 0);
  assert.equal(vista.movimientos[0].importe, 0);
  assert.equal(vista.ordenes[0].horasHombre, 0);
  assert.equal(vista.talleresExternos[0].importe, 0);
  assert.equal(vista.novedades[0].costo, 0);
  assert.equal(vista.combustible.precioPorLitro, 0);
  assert.equal(vista.combustible.movimientos[0].importe, 0);
  assert.equal(vista.flota[0].numeroChasis, "");
  assert.equal(vista.flota[0].numeroMotor, "");
  assert.equal(vista.cubiertas[0].precioUnitario, 0);
  assert.deepEqual(vista.bitacora, []);
  assert.deepEqual(vista.solicitudesAnulacion, []);

  r = await pedirConSesion(ctx.base, operCookie, `/api/storage/${copia}`);
  assert.equal(r.status, 403);
  r = await pedirConSesion(ctx.base, operCookie, "/api/storage?prefix=panol-taller%3A");
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).keys, ["panol-taller:data"]);

  const manipulado = structuredClone(vista);
  manipulado.productos[0].precioUnitario = 1;
  r = await pedirConSesion(ctx.base, operCookie, `/api/storage/${clave}`, {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify(manipulado), baseRev: 1 }),
  });
  assert.equal(r.status, 403);

  const permitido = structuredClone(vista);
  permitido.productos[0].stock = 11;
  permitido.movimientos.push({
    id: "mov_oper_1", productoId: "prod_1", tipo: "ingreso", cantidad: 1, fecha: "2026-10-29",
    patente: "", importe: 0, accion: "", nota: "Remito de prueba", ordenId: "",
  });
  const logOperario = {
    id: "log_oper_1", fecha: "2026-10-29", hora: "11:00", usuario: "nombre falso",
    accion: "Ingreso", detalle: "Ingreso de 1 x Filtro",
  };
  permitido.bitacora = [];
  permitido.solicitudesAnulacion.push({
    id: "anul_oper_1", tipo: "movimiento", entidadId: "mov_1", usuario: "nombre falso",
    fecha: "2026-10-29", hora: "11:01", motivo: "Duplicado", detalle: "Prueba",
    estado: "pendiente", resolucion: "", fechaResolucion: "",
  });
  r = await pedirConSesion(ctx.base, operCookie, "/api/taller/documento", {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify(permitido), baseRev: 1, bitacora: { agregar: [logOperario] } }),
  });
  const respuestaGuardado = await r.json();
  assert.equal(r.status, 200, JSON.stringify(respuestaGuardado));
  assert.equal(respuestaGuardado.rev, 2);

  r = await pedirConSesion(ctx.base, adminCookie, `/api/storage/${clave}`);
  assert.equal(r.status, 200);
  const guardado = JSON.parse((await r.json()).value);
  assert.equal(guardado.productos[0].stock, 11);
  assert.equal(guardado.productos[0].precioUnitario, 1234);
  assert.equal(guardado.movimientos.at(-1).importe, 0);
  assert.equal(guardado.ordenes[0].horasHombre, 3);
  assert.equal(guardado.flota[0].numeroChasis, "SECRET-CH");
  assert.deepEqual(guardado.bitacora, []);
  r = await pedirConSesion(ctx.base, adminCookie, "/api/taller/bitacora?limite=50&desde=0");
  assert.equal(r.status, 200);
  const bitacoraGuardada = (await r.json()).registros;
  assert.equal(bitacoraGuardada.find((x) => x.id === "log_1").detalle, "Privado");
  assert.equal(bitacoraGuardada.find((x) => x.id === "log_oper_1").usuario, "Operario de prueba");
  r = await pedirConSesion(ctx.base, operCookie, "/api/taller/bitacora?limite=50&desde=0");
  assert.equal(r.status, 403);
  assert.equal(guardado.solicitudesAnulacion[0].usuario, "Administrador");
  assert.equal(guardado.solicitudesAnulacion.at(-1).usuario, "Operario de prueba");

  r = await pedirConSesion(ctx.base, operCookie, `/api/storage/${clave}`);
  const vistaActualizada = JSON.parse((await r.json()).value);
  vistaActualizada.movimientos.pop();
  r = await pedirConSesion(ctx.base, operCookie, `/api/storage/${clave}`, {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify(vistaActualizada), baseRev: 2 }),
  });
  assert.equal(r.status, 403);

  r = await pedirConSesion(ctx.base, operCookie, `/api/storage/${clave}`, { method: "DELETE" });
  assert.equal(r.status, 403);
});

test("logout invalida la sesión", async () => {
  const salir = await pedirConSesion(ctx.base, operCookie, "/api/logout", { method: "POST" });
  assert.equal(salir.status, 200);
  const me = await pedirConSesion(ctx.base, operCookie, "/api/me");
  assert.equal(me.status, 401);
});

test("genera un backup SQLite consistente mientras el servidor está activo", () => {
  const r = spawnSync(process.execPath, ["--no-warnings", "scripts/backup.js"], {
    cwd: ctx.RAIZ,
    env: { ...process.env, DATA_DIR: ctx.dir },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const match = r.stdout.match(/Backup guardado en: (.+)/);
  assert.ok(match, r.stdout);
  const archivo = path.join(match[1].trim(), "tallerpro.sqlite");
  assert.ok(fs.existsSync(archivo));
  const db = new DatabaseSync(archivo, { readOnly: true });
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  db.close();
  const manifiesto = JSON.parse(fs.readFileSync(path.join(match[1].trim(), "backup-manifest.json"), "utf8"));
  assert.equal(manifiesto.integridadSQLite, "ok");
  assert.equal(manifiesto.archivos["tallerpro.sqlite"].sha256, createHash("sha256").update(fs.readFileSync(archivo)).digest("hex"));
  const verificar = spawnSync(process.execPath, ["--no-warnings", "scripts/verificar-backup.js", match[1].trim()], {
    cwd: ctx.RAIZ,
    env: { ...process.env, DATA_DIR: ctx.dir },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(verificar.status, 0, verificar.stderr || verificar.stdout);
  assert.match(verificar.stdout, /"ok": true/);
});

test("las migraciones son idempotentes al reiniciar", async () => {
  await ctx.detener();
  const antes = new DatabaseSync(path.join(ctx.dir, "tallerpro.sqlite"), { readOnly: true });
  const usuariosAntes = antes.prepare("SELECT COUNT(*) n FROM usuarios").get().n;
  const migracionesAntes = antes.prepare("SELECT COUNT(*) n FROM migraciones").get().n;
  antes.close();

  await ctx.iniciar();
  await ctx.detener();
  const despues = new DatabaseSync(path.join(ctx.dir, "tallerpro.sqlite"), { readOnly: true });
  assert.equal(despues.prepare("SELECT COUNT(*) n FROM usuarios").get().n, usuariosAntes);
  assert.equal(despues.prepare("SELECT COUNT(*) n FROM migraciones").get().n, migracionesAntes);
  assert.equal(despues.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  despues.close();
});

test("migración de bitácora valida conteo/hash y se ejecuta una sola vez", () => {
  const datos = path.join(ctx.dir, "migracion-bitacora");
  fs.mkdirSync(datos);
  const codigo = `
    import { createHash } from 'node:crypto';
    import { abrirDb, guardarClave, migrarBitacoraDesdeKV } from './server/db.js';
    const db = abrirDb();
    const logs = [{ id:'log_migracion', fecha:'2026-11-03', hora:'12:00', usuario:'Administrador', accion:'Prueba', detalle:'Origen conservado' }];
    guardarClave('panol-taller:data', JSON.stringify({ bitacora: logs }), 'prueba');
    const primera = migrarBitacoraDesdeKV();
    const segunda = migrarBitacoraDesdeKV();
    const filas = db.prepare('SELECT id,fecha,hora,usuario,accion,detalle FROM bitacora_taller ORDER BY secuencia').all();
    const hash = createHash('sha256').update(JSON.stringify(filas)).digest('hex');
    const legado = JSON.parse(db.prepare(\"SELECT valor FROM kv WHERE clave='panol-taller:data'\").get().valor).bitacora;
    console.log(JSON.stringify({ primera, segunda, filas:filas.length, hash, hashMarcador:db.prepare(\"SELECT hash FROM migraciones_datos_modulo WHERE modulo='taller.bitacora.v1'\").get().hash, legado:legado.length }));
    db.close();
  `;
  const r = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", codigo], {
    cwd: ctx.RAIZ,
    env: { ...process.env, DATA_DIR: datos },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const salida = JSON.parse(r.stdout.trim());
  assert.deepEqual(salida.primera.migrada, true);
  assert.equal(salida.primera.registros, 1);
  assert.equal(salida.primera.hash, salida.hash);
  assert.deepEqual(salida.segunda.migrada, false);
  assert.equal(salida.filas, 1);
  assert.equal(salida.hashMarcador, salida.hash);
  assert.equal(salida.legado, 1);
});

test("migración de módulos normaliza datos, conserva el documento y es idempotente", () => {
  const datos = path.join(ctx.dir, "migracion-modulos");
  fs.mkdirSync(datos);
  const codigo = `
    import { createHash } from 'node:crypto';
    import { abrirDb, guardarClave, migrarModulosTallerDesdeKV, leerClave } from './server/db.js';
    const db = abrirDb();
    const original = { productos:[{id:'p1',nombre:'Aceite'}], movimientos:[{id:'m1',cantidad:2}], ordenes:[{id:'o1'}], flota:[{id:'f1'}], cubiertas:[{id:'c1'}], alertas:[{id:'a1'}], novedades:[{id:'n1'}], talleresExternos:[{id:'t1'}], solicitudesAnulacion:[{id:'s1'}], combustible:{saldo:9,movimientos:[{id:'cm1',litros:4}]}, bitacora:[{id:'b1'}] };
    guardarClave('panol-taller:data', JSON.stringify(original), 'prueba');
    const primera = migrarModulosTallerDesdeKV();
    const segunda = migrarModulosTallerDesdeKV();
    const cruda = JSON.parse(db.prepare(\"SELECT valor FROM kv WHERE clave='panol-taller:data'\").get().valor);
    const leida = JSON.parse(leerClave('panol-taller:data').valor);
    const conteos = Object.fromEntries(['taller_productos','taller_movimientos','taller_ordenes','taller_flota','taller_cubiertas','taller_alertas','taller_novedades','taller_externos','taller_solicitudes_anulacion','taller_combustible_movimientos'].map(t => [t, db.prepare('SELECT COUNT(*) n FROM '+t).get().n]));
    const hashMarcador = db.prepare(\"SELECT hash FROM migraciones_datos_modulo WHERE modulo='taller.modulos.v1'\").get().hash;
    console.log(JSON.stringify({primera,segunda,cruda,leida,conteos,hashMarcador,hashTabla:createHash('sha256').update(JSON.stringify({...Object.fromEntries(Object.entries(leida).filter(([k])=>k!=='bitacora'))})).digest('hex')}));
    db.close();
  `;
  const r = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", codigo], {
    cwd: ctx.RAIZ,
    env: { ...process.env, DATA_DIR: datos },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const salida = JSON.parse(r.stdout.trim());
  assert.equal(salida.primera.migrada, true);
  assert.equal(salida.segunda.migrada, false);
  assert.equal(salida.leida.productos[0].nombre, "Aceite");
  assert.equal(salida.leida.combustible.saldo, 9);
  assert.equal(salida.leida.combustible.movimientos[0].litros, 4);
  assert.equal(salida.leida.bitacora.length, 0);
  assert.deepEqual(salida.cruda.productos, []);
  assert.deepEqual(salida.cruda.combustible.movimientos, []);
  assert.deepEqual(Object.values(salida.conteos), Array(10).fill(1));
  assert.equal(salida.primera.hash, salida.hashMarcador);
});

test("una instalación nueva no incorpora cuentas ni credenciales predeterminadas", () => {
  const vacia = path.join(ctx.dir, "instalacion-vacia");
  fs.mkdirSync(vacia);
  const codigo = `
    const { abrirDb } = await import('./server/db.js');
    const { aplicarMigraciones } = await import('./server/migraciones.js');
    aplicarMigraciones();
    const db = abrirDb();
    console.log(db.prepare('SELECT COUNT(*) n FROM usuarios').get().n);
    db.close();
  `;
  const r = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", codigo], {
    cwd: ctx.RAIZ,
    env: { ...process.env, DATA_DIR: vacia },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(r.stdout.trim(), "0");
});

test("la configuración HTTPS usa automáticamente una cookie __Host", () => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", "import('./server/config.js').then(({config}) => console.log(config.cookieNombre))"], {
    cwd: ctx.RAIZ,
    env: { ...process.env, COOKIE_SEGURA: "1", COOKIE_NOMBRE: "tp_segura" },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.equal(r.stdout.trim(), "__Host-tp_segura");
});

test("la migración retira los datos de Citación, los exporta y no toca TallerPro", () => {
  const datos = path.join(ctx.dir, "retirar-citacion");
  fs.mkdirSync(datos);
  const codigo = `
    import fs from 'node:fs';
    import path from 'node:path';
    import { abrirDb, guardarClave } from './server/db.js';
    import { aplicarMigraciones } from './server/migraciones.js';
    const db = abrirDb();
    db.exec("CREATE TABLE IF NOT EXISTS migraciones (id TEXT PRIMARY KEY, aplicada INTEGER NOT NULL)");
    db.prepare("INSERT INTO migraciones (id, aplicada) VALUES ('2026-10-28-solo-taller-y-usuarios', 1)").run();
    guardarClave('citacion-panel:data', JSON.stringify({ choferes: [1, 2] }), 'prueba');
    guardarClave('citacion-panel:bk1', JSON.stringify({ choferes: [1] }), 'prueba');
    guardarClave('panol-taller:otra', JSON.stringify({ intacta: true }), 'prueba');
    db.prepare("INSERT INTO historial (clave, ts, por, bytes, hash, valor) VALUES ('citacion-panel:data', 1, 'prueba', 1, 'x', x'00')").run();
    aplicarMigraciones();
    aplicarMigraciones();
    const kv = db.prepare("SELECT clave FROM kv ORDER BY clave").all().map(r => r.clave);
    const historial = db.prepare("SELECT COUNT(*) n FROM historial WHERE clave LIKE 'citacion-panel:%'").get().n;
    const dir = path.join(process.env.DATA_DIR, 'retirados');
    const archivos = fs.readdirSync(dir);
    const exportado = JSON.parse(fs.readFileSync(path.join(dir, archivos[0]), 'utf8'));
    const auditoria = db.prepare("SELECT COUNT(*) n FROM auditoria WHERE accion = 'citacion_retirada'").get().n;
    console.log(JSON.stringify({ kv, historial, archivos: archivos.length, exportadas: exportado.claves.map(c => c.clave).sort(), auditoria }));
    db.close();
  `;
  const r = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", codigo], {
    cwd: ctx.RAIZ,
    env: { ...process.env, DATA_DIR: datos },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const salida = JSON.parse(r.stdout.trim().split("\n").at(-1));
  assert.deepEqual(salida.kv, ["panol-taller:otra"]);
  assert.equal(salida.historial, 0);
  assert.equal(salida.archivos, 1);
  assert.deepEqual(salida.exportadas, ["citacion-panel:bk1", "citacion-panel:data"]);
  assert.equal(salida.auditoria, 1);
});

test("las variables HTTPS_* se leen de un .env en UTF-16 con texto UTF-8 agregado", () => {
  const archivo = path.join(ctx.dir, "env-utf16");
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("PORT=3000\r\nDATA_DIR=C:\\otra\r\n# comentario ó\r\n", "utf16le")]);
  fs.writeFileSync(archivo, Buffer.concat([utf16, Buffer.from("\r\n# agregado á\r\nHTTPS_PFX=C:\\TallerPro\\certificado\\tallerpro.pfx\r\nHTTPS_PUERTO=3443\r\nHTTPS_REDIRIGIR_HTTP=0\r\n", "utf8")]));
  const codigo = `
    const { completarHttpsDesdeEnv, diagnosticoEnv } = await import('./server/config.js');
    completarHttpsDesdeEnv(process.argv[1]);
    console.log(JSON.stringify({ pfx: process.env.HTTPS_PFX, puerto: process.env.HTTPS_PUERTO, redir: process.env.HTTPS_REDIRIGIR_HTTP, data: process.env.DATA_DIR ?? null, cod: diagnosticoEnv.codificacion, n: diagnosticoEnv.httpsDesdeRespaldo }));
  `;
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (k.startsWith("HTTPS_") || k === "DATA_DIR") delete env[k];
  const r = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", codigo, archivo], { cwd: ctx.RAIZ, env, encoding: "utf8", windowsHide: true });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.deepEqual(JSON.parse(r.stdout.trim().split("\n").at(-1)), {
    pfx: "C:\\TallerPro\\certificado\\tallerpro.pfx", puerto: "3443", redir: "0", data: null, cod: "utf16le-bom", n: 3,
  });
});

test("un certificado HTTPS ilegible no deja el portal fuera de servicio", () => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", "import('./server/config.js').then(({config}) => console.log(JSON.stringify({ tls: !!config.tls, cookie: config.cookieNombre, segura: config.cookieSegura })))"], {
    cwd: ctx.RAIZ,
    env: { ...process.env, COOKIE_SEGURA: "0", COOKIE_NOMBRE: "tp_x", HTTPS_PFX: path.join(ctx.dir, "no-existe.pfx") },
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stderr, /no se pudo cargar el certificado HTTPS/);
  assert.deepEqual(JSON.parse(r.stdout.trim()), { tls: false, cookie: "tp_x", segura: false });
});

test("HTTPS nativo: el puerto HTTP redirige, conserva /api/salud y la cookie es segura", { skip: !process.env.TALLERPRO_TEST_PFX && "Falta TALLERPRO_TEST_PFX (certificado local de prueba)" }, async () => {
  const puertoHttps = await puertoLibre();
  const srv = await crearServidorPrueba("https", {
    HTTPS_PFX: process.env.TALLERPRO_TEST_PFX,
    HTTPS_PFX_CLAVE: process.env.TALLERPRO_TEST_PFX_PASSWORD ?? "",
    HTTPS_PUERTO: String(puertoHttps),
  });
  try {
    const salud = await fetch(srv.base + "/api/salud");
    assert.equal(salud.status, 200);
    const redir = await fetch(srv.base + "/login?next=%2Ftaller%2F", { redirect: "manual" });
    assert.equal(redir.status, 308);
    assert.equal(redir.headers.get("location"), `https://127.0.0.1:${puertoHttps}/login?next=%2Ftaller%2F`);

    const saludTls = await pedirTls(puertoHttps, "/api/salud");
    assert.equal(saludTls.status, 200);
    assert.match(saludTls.headers["strict-transport-security"] || "", /max-age=/);
    const cookie = await ingresarTls(puertoHttps);
    assert.match(cookie, /^__Host-tp_test_https=/);
    assert.match(cookie, /; Secure/);
  } finally {
    await srv.limpiar();
  }
});

test("HTTPS con HTTP conviviendo: el puerto HTTP sigue sirviendo el portal completo", { skip: !process.env.TALLERPRO_TEST_PFX && "Falta TALLERPRO_TEST_PFX (certificado local de prueba)" }, async () => {
  const puertoHttps = await puertoLibre();
  const srv = await crearServidorPrueba("dual", {
    HTTPS_PFX: process.env.TALLERPRO_TEST_PFX,
    HTTPS_PFX_CLAVE: process.env.TALLERPRO_TEST_PFX_PASSWORD ?? "",
    HTTPS_PUERTO: String(puertoHttps),
    HTTPS_REDIRIGIR_HTTP: "0",
  });
  try {
    const pagina = await fetch(srv.base + "/login", { redirect: "manual" });
    assert.equal(pagina.status, 200);
    const { response, cookie } = await login(srv.base, USUARIOS_PRUEBA.administrador);
    assert.equal(response.status, 200);
    const cookieHttp = response.headers.getSetCookie()[0];
    assert.match(cookieHttp, /^tp_test_dual=/);
    assert.doesNotMatch(cookieHttp, /Secure/);
    const yo = await pedirConSesion(srv.base, cookie, "/api/me");
    assert.equal(yo.status, 200);
    const estado = await (await pedirConSesion(srv.base, cookie, "/api/admin/estado")).json();
    assert.equal(estado.https.cargado, true);
    assert.equal(estado.https.escuchando, true);
    assert.equal(estado.https.redirigirHttp, false);
    assert.doesNotMatch(JSON.stringify(estado), /solo-pruebas/);

    const saludTls = await pedirTls(puertoHttps, "/api/salud");
    assert.equal(saludTls.status, 200);
    assert.equal(saludTls.headers["strict-transport-security"], undefined);
    const cookieTls = await ingresarTls(puertoHttps);
    assert.match(cookieTls, /^__Host-tp_test_dual=/);
    assert.match(cookieTls, /; Secure/);
    const yoTls = await pedirTls(puertoHttps, "/api/me", { headers: { Cookie: cookieTls.split(";", 1)[0] } });
    assert.equal(yoTls.status, 200, yoTls.texto);
    const cruzada = await pedirTls(puertoHttps, "/api/me", { headers: { Cookie: cookie } });
    assert.equal(cruzada.status, 401);
  } finally {
    await srv.limpiar();
  }
});

function pedirTls(puerto, ruta, opciones = {}, cuerpo = null) {
  return new Promise((resolve, reject) => {
    const req = https.request({ host: "127.0.0.1", port: puerto, path: ruta, rejectUnauthorized: false, ...opciones }, (res) => {
      let texto = "";
      res.on("data", (c) => { texto += c; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, texto }));
    });
    req.on("error", reject);
    if (cuerpo) req.write(cuerpo);
    req.end();
  });
}

test("apartado Dev: sólo developer; usuarios, claves, permisos, sesiones y actividad con IP", async () => {
  const srv = await crearServidorPrueba("dev");
  try {
    const pedir = (cookie, ruta, opciones = {}) => pedirConSesion(srv.base, cookie, ruta, {
      ...opciones, body: opciones.body ? JSON.stringify(opciones.body) : undefined,
    });
    const admin = (await login(srv.base, USUARIOS_PRUEBA.administrador)).cookie;
    const oper = (await login(srv.base, USUARIOS_PRUEBA.operario)).cookie;
    const dev = (await login(srv.base, USUARIOS_PRUEBA.developer)).cookie;

    // Sólo el rol developer entra a la página y a la API.
    for (const c of [admin, oper]) {
      assert.equal((await pedir(c, "/api/dev/usuarios")).status, 403);
      assert.equal((await pedir(c, "/dev/", { redirect: "manual" })).status, 403);
      assert.equal((await pedir(c, "/api/dev/usuarios", { method: "POST", body: { usuario: "x1", rol: "developer", clave: "x".repeat(20) } })).status, 403);
    }
    assert.equal((await fetch(srv.base + "/api/dev/usuarios")).status, 401);
    const pagina = await pedir(dev, "/dev/");
    assert.equal(pagina.status, 200);
    assert.match(await pagina.text(), /TallerPro · Dev/);

    // Listado con última IP y sesiones abiertas.
    let usuarios = (await (await pedir(dev, "/api/dev/usuarios")).json()).usuarios;
    const yo = usuarios.find((u) => u.usuario === USUARIOS_PRUEBA.developer.usuario);
    assert.equal(yo.ultimaIp, "127.0.0.1");
    assert.equal(yo.sesionesAbiertas, 1);
    assert.ok(!("clave_hash" in yo));

    // Crear: valida contraseña mínima y duplicados.
    let r = await pedir(dev, "/api/dev/usuarios", { method: "POST", body: { usuario: "nuevo", nombre: "Nuevo", rol: "operario", apps: ["taller"], clave: "corta" } });
    assert.equal(r.status, 400);
    r = await pedir(dev, "/api/dev/usuarios", { method: "POST", body: { usuario: "nuevo", nombre: "Nuevo", rol: "operario", apps: ["taller"], clave: "Clave-Nueva-2026!" } });
    assert.equal(r.status, 201, await r.text());
    r = await pedir(dev, "/api/dev/usuarios", { method: "POST", body: { usuario: "nuevo", rol: "operario", clave: "Clave-Nueva-2026!" } });
    assert.equal(r.status, 400);
    r = await pedir(dev, "/api/dev/usuarios", { method: "POST", body: { usuario: "otro", rol: "operario", clave: "Clave-Nueva-2026!", clave_hash: "x" } });
    assert.equal(r.status, 400);
    let nuevo = (await login(srv.base, { usuario: "nuevo", clave: "Clave-Nueva-2026!" })).cookie;
    assert.ok(nuevo);

    // Cambiar permisos: el rol nuevo rige y sus sesiones se cierran.
    r = await pedir(dev, "/api/dev/usuarios/nuevo", { method: "PUT", body: { rol: "administrador" } });
    assert.equal(r.status, 200);
    assert.equal((await pedir(nuevo, "/api/me")).status, 401);
    nuevo = (await login(srv.base, { usuario: "nuevo", clave: "Clave-Nueva-2026!" })).cookie;
    assert.equal((await (await pedir(nuevo, "/api/me")).json()).rol, "administrador");

    // Cambiar contraseña: la vieja deja de servir y la sesión se cierra.
    r = await pedir(dev, "/api/dev/usuarios/nuevo/clave", { method: "POST", body: { clave: "Otra-Clave-2026!!" } });
    assert.equal(r.status, 200);
    assert.equal((await pedir(nuevo, "/api/me")).status, 401);
    assert.equal((await login(srv.base, { usuario: "nuevo", clave: "Clave-Nueva-2026!" })).response.status, 401);
    nuevo = (await login(srv.base, { usuario: "nuevo", clave: "Otra-Clave-2026!!" })).cookie;
    assert.ok(nuevo);

    // Sesiones: se ven con IP y se pueden cerrar, salvo la propia.
    const sesiones = (await (await pedir(dev, "/api/dev/sesiones")).json()).sesiones;
    const propia = sesiones.find((s) => s.propia);
    const deNuevo = sesiones.find((s) => s.usuario === "nuevo");
    assert.ok(propia && deNuevo);
    assert.equal(deNuevo.ip, "127.0.0.1");
    assert.equal((await pedir(dev, `/api/dev/sesiones/${propia.id}`, { method: "DELETE" })).status, 400);
    assert.equal((await pedir(dev, `/api/dev/sesiones/${deNuevo.id}`, { method: "DELETE" })).status, 200);
    assert.equal((await pedir(nuevo, "/api/me")).status, 401);

    // Resguardos: no puede eliminarse, degradarse ni desactivarse a sí mismo; siempre queda un developer.
    const yoUsuario = encodeURIComponent(USUARIOS_PRUEBA.developer.usuario);
    assert.equal((await pedir(dev, `/api/dev/usuarios/${yoUsuario}`, { method: "DELETE" })).status, 400);
    assert.equal((await pedir(dev, `/api/dev/usuarios/${yoUsuario}`, { method: "PUT", body: { rol: "operario" } })).status, 400);
    assert.equal((await pedir(dev, `/api/dev/usuarios/${yoUsuario}`, { method: "PUT", body: { activo: false } })).status, 400);

    // Desactivar y eliminar.
    assert.equal((await pedir(dev, "/api/dev/usuarios/nuevo", { method: "PUT", body: { activo: false } })).status, 200);
    assert.equal((await login(srv.base, { usuario: "nuevo", clave: "Otra-Clave-2026!!" })).response.status, 401);
    assert.equal((await pedir(dev, "/api/dev/usuarios/nuevo", { method: "DELETE" })).status, 200);
    usuarios = (await (await pedir(dev, "/api/dev/usuarios")).json()).usuarios;
    assert.ok(!usuarios.some((u) => u.usuario === "nuevo"));

    // Actividad: quién, qué y desde qué IP, con filtros.
    const actividad = await (await pedir(dev, "/api/dev/actividad?limite=500")).json();
    const acciones = actividad.registros.filter((a) => a.usuario === USUARIOS_PRUEBA.developer.usuario).map((a) => a.accion);
    for (const a of ["usuario_creado", "usuario_modificado", "clave_cambiada", "sesion_cerrada", "usuario_eliminado"]) assert.ok(acciones.includes(a), a);
    assert.ok(actividad.registros.filter((a) => a.usuario === USUARIOS_PRUEBA.developer.usuario && a.accion !== "ingreso").every((a) => a.ip === "127.0.0.1"));
    const soloIngresos = await (await pedir(dev, "/api/dev/actividad?accion=ingreso&usuario=nuevo")).json();
    assert.equal(soloIngresos.total, 3);
    assert.ok(soloIngresos.registros.every((a) => a.accion === "ingreso" && a.usuario === "nuevo" && a.ip === "127.0.0.1"));
    assert.equal((await pedir(dev, "/api/dev/actividad?limite=9999")).status, 400);
    const ips = (await (await pedir(dev, "/api/dev/ips")).json()).ips;
    assert.ok(ips.some((x) => x.ip === "127.0.0.1" && x.usuario === "nuevo" && x.ingresos === 3));
    const movimientos = await (await pedir(dev, "/api/dev/movimientos")).json();
    assert.ok(Array.isArray(movimientos.registros));

    // Backup manual: sólo developer; deja SQLite íntegro + manifiesto en data/backups.
    assert.equal((await pedir(admin, "/api/dev/backup", { method: "POST", body: {} })).status, 403);
    r = await pedir(dev, "/api/dev/backup", { method: "POST", body: {} });
    assert.equal(r.status, 201);
    const { carpeta } = await r.json();
    assert.match(carpeta, /^\d{4}-\d{2}-\d{2}-manual-\d{6}$/);
    const dirBackup = path.join(srv.dir, "backups", carpeta);
    const manifiesto = JSON.parse(fs.readFileSync(path.join(dirBackup, "backup-manifest.json"), "utf8"));
    assert.equal(manifiesto.integridadSQLite, "ok");
    assert.ok(fs.existsSync(path.join(dirBackup, "tallerpro.sqlite")));
  } finally {
    await srv.limpiar();
  }
});

test("fusión de tres vías: aplica, reconoce lo ya integrado, detecta conflictos y duplicados", () => {
  const base = ["a", "b", "c", "d", "e", "f", "g", "h"].join("\n") + "\n";
  const nuestro = ["a", "B-it", "c", "d", "e", "f", "g", "h", "i-it"].join("\n") + "\n";
  // el administrador cambia la línea "f": no choca con lo de IT
  let r = fusionar3(base, nuestro, base.replace("f\n", "F-admin\n"));
  assert.equal(r.conflictos.length, 0);
  assert.equal(r.aplicados, 1);
  assert.equal(r.texto, ["a", "B-it", "c", "d", "e", "F-admin", "g", "h", "i-it"].join("\n") + "\n");
  // el administrador hace lo mismo que IT ya hizo: no se duplica
  r = fusionar3(base, nuestro, base.replace("b\n", "B-it\n"));
  assert.equal(r.yaPresentes, 1);
  assert.equal(r.texto, nuestro);
  // el administrador cambia la misma línea que IT de otra forma: conflicto
  r = fusionar3(base, nuestro, base.replace("b\n", "B-admin\n"));
  assert.equal(r.conflictos.length, 1);
  assert.deepEqual(r.conflictos[0].nuestro, ["B-it"]);
  assert.deepEqual(r.conflictos[0].suyo, ["B-admin"]);
  // CRLF no genera diferencias falsas
  assert.equal(fusionar3(base.replace(/\n/g, "\r\n"), nuestro, base).texto, nuestro);
  // un bloque que IT ya tiene en otra parte se avisa como posible duplicado
  const conBloque = ["x", "const valorDeEjemploMuyLargo1 = 1;", "const valorDeEjemploMuyLargo2 = 2;", "const valorDeEjemploMuyLargo3 = 3;", "y"].join("\n") + "\n";
  r = fusionar3("x\ny\nz\n", conBloque + "z\n", "x\ny\nconst valorDeEjemploMuyLargo1 = 1;\nconst valorDeEjemploMuyLargo2 = 2;\nconst valorDeEjemploMuyLargo3 = 3;\nz\n");
  assert.equal(r.advertencias.length, 1);
  // el diff reconstruye el archivo destino
  const a = lineas(fs.readFileSync(path.join(ctx.RAIZ, "src/taller/TallerPro.jsx"), "utf8"));
  const b = [...a.slice(0, 100), "// agregado", ...a.slice(100, 5000), ...a.slice(5010)];
  const bloques = diffBloques(a, b);
  const out = [];
  let p = 0;
  for (const h of bloques) { out.push(...a.slice(p, h.aIni), ...b.slice(h.bIni, h.bFin)); p = h.aFin; }
  out.push(...a.slice(p));
  assert.deepEqual(out, b);
  // zip ida y vuelta, con carpeta contenedora
  const zip = crearZip({ "pkg/manifest.json": "{}", "pkg/antes/src/taller/x.js": "1" });
  assert.deepEqual(leerZip(zip).map((e) => e.nombre), ["manifest.json", "antes/src/taller/x.js"]);
});

test("actualizaciones del administrador: valida el paquete, fusiona y nunca toca otros archivos", async () => {
  const srv = await crearServidorPrueba("actualizaciones", { ACTUALIZACIONES: "1" });
  try {
    const dev = (await login(srv.base, USUARIOS_PRUEBA.developer)).cookie;
    const admin = (await login(srv.base, USUARIOS_PRUEBA.administrador)).cookie;
    const sha = (t) => createHash("sha256").update(t).digest("hex");
    const ruta = "src/taller/TallerPro.jsx";
    const nuestro = fs.readFileSync(path.join(srv.RAIZ, ruta), "utf8");
    const subir = (archivos, cookie = dev) => fetch(srv.base + "/api/dev/actualizaciones", {
      method: "POST", body: crearZip(archivos), headers: { Cookie: cookie, Origin: srv.base, "Content-Type": "application/zip" },
    });
    const manifest = (antes, despues, extra = {}) => JSON.stringify({
      formato: "tallerpro-fix/1", fecha: "2026-11-10", titulo: "Prueba de fix", tipo: "fix", descripcion: "x", comoProbar: ["mirar"],
      archivos: [{ ruta, antesSha256: sha(antes), despuesSha256: sha(despues) }], ...extra,
    });
    const lineasNuestras = nuestro.split("\n");
    const antes = nuestro;
    const despues = [...lineasNuestras.slice(0, 50), "// FIX DE PRUEBA DEL ADMINISTRADOR", ...lineasNuestras.slice(50)].join("\n");

    assert.equal((await subir({ "manifest.json": manifest(antes, despues) }, admin)).status, 403);
    let r = await subir({ "p/manifest.json": manifest(antes, despues), "p/antes/src/taller/TallerPro.jsx": antes, "p/despues/src/taller/TallerPro.jsx": despues, "p/dist/taller/index.html": "x" });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /no permitidos: dist\/taller\/index.html/);
    r = await subir({ "manifest.json": manifest(antes, despues).replace("src/taller/TallerPro.jsx", "server/index.js") });
    assert.match((await r.json()).error, /ruta no permitida/);
    r = await subir({ "manifest.json": manifest(antes, despues), "antes/src/taller/TallerPro.jsx": antes, "despues/src/taller/TallerPro.jsx": despues + "alterado" });
    assert.match((await r.json()).error, /SHA-256/);
    r = await subir({ "dist/index.html": "zip viejo" });
    assert.match((await r.json()).error, /Falta manifest.json/);

    // Paquete limpio: se fusiona sobre el código de IT y queda listo para verificar.
    r = await subir({ "p/manifest.json": manifest(antes, despues), "p/CAMBIOS.txt": "Un fix", "p/antes/src/taller/TallerPro.jsx": antes, "p/despues/src/taller/TallerPro.jsx": despues });
    assert.equal(r.status, 201);
    const { id, estado } = await r.json();
    assert.equal(estado, "fusionado");
    const detalle = await (await pedirConSesion(srv.base, dev, `/api/dev/actualizaciones/${id}`)).json();
    assert.equal(detalle.archivos[0].aplicados, 1);
    assert.match(detalle.archivos[0].diffResultado, /\+\/\/ FIX DE PRUEBA DEL ADMINISTRADOR/);
    assert.match(detalle.archivos[0].diffAdmin, /\+\/\/ FIX DE PRUEBA DEL ADMINISTRADOR/);
    // Sin verificar no se aplica, y nada cambió en el código.
    r = await pedirConSesion(srv.base, dev, `/api/dev/actualizaciones/${id}/aplicar`, { method: "POST", body: "{}" });
    assert.equal(r.status, 400);
    r = await pedirConSesion(srv.base, dev, `/api/dev/actualizaciones/${id}/publicar`, { method: "POST", body: JSON.stringify({ confirmacion: "si" }) });
    assert.equal(r.status, 400);
    assert.equal(fs.readFileSync(path.join(srv.RAIZ, ruta), "utf8"), nuestro);

    // Conflicto: el administrador cambia una línea que en su versión era distinta a la de IT.
    const antesConflicto = nuestro.replace("const STORAGE_KEY", "const CLAVE_VIEJA");
    const despuesConflicto = nuestro.replace("const STORAGE_KEY", "const CLAVE_NUEVA");
    r = await subir({ "manifest.json": manifest(antesConflicto, despuesConflicto), "antes/src/taller/TallerPro.jsx": antesConflicto, "despues/src/taller/TallerPro.jsx": despuesConflicto });
    const conflicto = await r.json();
    assert.equal(conflicto.estado, "requiere_revision");
    assert.equal((await pedirConSesion(srv.base, dev, `/api/dev/actualizaciones/${conflicto.id}/verificar`, { method: "POST", body: "{}" })).status, 400);

    const lista = await (await pedirConSesion(srv.base, dev, "/api/dev/actualizaciones")).json();
    assert.equal(lista.habilitado, true);
    assert.equal(lista.paquetes.length, 2);
    assert.equal((await pedirConSesion(srv.base, dev, `/api/dev/actualizaciones/${conflicto.id}`, { method: "DELETE" })).status, 200);
    const auditoria = await (await pedirConSesion(srv.base, dev, "/api/dev/actividad?accion=actualizacion_recibida")).json();
    assert.equal(auditoria.total, 2);
  } finally {
    await srv.limpiar();
  }
});

async function ingresarTls(puerto) {
  const cuerpo = JSON.stringify({ usuario: USUARIOS_PRUEBA.administrador.usuario, clave: USUARIOS_PRUEBA.administrador.clave });
  const ingreso = await pedirTls(puerto, "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(cuerpo), Origin: `https://127.0.0.1:${puerto}` },
  }, cuerpo);
  assert.equal(ingreso.status, 200, ingreso.texto);
  return [].concat(ingreso.headers["set-cookie"] || [])[0] || "";
}
