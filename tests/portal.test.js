import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import test, { after, before } from "node:test";
import { crearServidorPrueba, login, pedirConSesion, puertoLibre, USUARIOS_PRUEBA } from "./helpers/servidor-prueba.js";
import { datosVaciosPrueba } from "./helpers/datos-prueba.js";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let ctx;
let edge;
let cdp;
let errores = [];

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pendientes = new Map();
    this.eventos = [];
    ws.addEventListener("message", (ev) => {
      const m = JSON.parse(String(ev.data));
      if (m.id && this.pendientes.has(m.id)) {
        const { resolve, reject } = this.pendientes.get(m.id);
        this.pendientes.delete(m.id);
        if (m.error) reject(new Error(m.error.message));
        else resolve(m.result || {});
      } else if (m.method) {
        this.eventos.push(m);
        if (m.method === "Runtime.exceptionThrown") errores.push(m.params.exceptionDetails?.text || "Excepción en el navegador");
      }
    });
  }

  enviar(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pendientes.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluar(expression) {
    const r = await this.enviar("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || "Falló una expresión en el navegador");
    return r.result?.value;
  }
}

async function esperarCondicion(fn, detalle) {
  for (let i = 0; i < 100; i += 1) {
    if (await fn()) return;
    await esperar(100);
  }
  throw new Error(`Tiempo agotado esperando: ${detalle}`);
}

async function abrirEdge() {
  const port = await puertoLibre();
  const perfil = path.join(ctx.dir, "edge-profile");
  edge = spawn(EDGE, [
    "--headless=new",
    "--disable-gpu",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${perfil}`,
    ctx.base + "/login",
  ], { stdio: "ignore", windowsHide: true });

  let objetivo;
  await esperarCondicion(async () => {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      objetivo = lista.find((x) => x.type === "page" && x.url.startsWith(ctx.base));
      return !!objetivo;
    } catch (_) {
      return false;
    }
  }, "la pestaña de Edge");

  const ws = new WebSocket(objetivo.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  cdp = new CDP(ws);
  await cdp.enviar("Runtime.enable");
  await cdp.enviar("Page.enable");
}

async function ingresar(credenciales) {
  await esperarCondicion(() => cdp.evaluar("location.pathname === '/login' && !!document.querySelector('#usuario')"), "el formulario de login");
  await cdp.evaluar(`(() => {
    document.querySelector('#usuario').value = ${JSON.stringify(credenciales.usuario)};
    document.querySelector('#clave').value = ${JSON.stringify(credenciales.clave)};
    document.querySelector('#paso-clave').requestSubmit();
  })()`);
  try {
    await esperarCondicion(() => cdp.evaluar("location.pathname === '/taller/' && !!window.__SESION__ && /tallerpro/i.test(document.body.innerText)"), `el ingreso de ${credenciales.rol}`);
  } catch (error) {
    const diagnostico = await cdp.evaluar(`({
      href: location.href,
      titulo: document.title,
      error: document.querySelector('#error')?.innerText || '',
      texto: document.body.innerText.slice(0, 500)
    })`);
    throw new Error(`${error.message}. Diagnóstico: ${JSON.stringify(diagnostico)}. Servidor: ${ctx.logs()}`);
  }
}

before(async () => {
  if (!fs.existsSync(EDGE)) return;
  ctx = await crearServidorPrueba("portal");
  const admin = await login(ctx.base, USUARIOS_PRUEBA.administrador);
  const sembrado = await pedirConSesion(ctx.base, admin.cookie, `/api/storage/${encodeURIComponent("panol-taller:data")}`, {
    method: "PUT",
    body: JSON.stringify({ value: JSON.stringify(datosVaciosPrueba()) }),
  });
  assert.equal(sembrado.status, 200);
  await abrirEdge();
});

after(async () => {
  try {
    if (cdp) await cdp.enviar("Browser.close");
  } catch (_) {}
  if (edge && edge.exitCode === null) {
    await Promise.race([
      new Promise((resolve) => edge.once("exit", resolve)),
      esperar(3000),
    ]);
  }
  if (edge && edge.exitCode === null) {
    edge.kill("SIGKILL");
    await Promise.race([
      new Promise((resolve) => edge.once("exit", resolve)),
      esperar(2000),
    ]);
  }
  if (ctx) await ctx.limpiar();
});

test("recorrido real de administrador y operario en Edge", { skip: !fs.existsSync(EDGE) }, async () => {
  await ingresar(USUARIOS_PRUEBA.administrador);
  let estado = await cdp.evaluar(`(() => {
    const botones = [...document.querySelectorAll('button')].map((b) => b.innerText.trim());
    return { rol: window.__SESION__.rol, salir: botones.filter((x) => x.toLowerCase() === 'salir').length, texto: document.body.innerText };
  })()`);
  assert.equal(estado.rol, "administrador");
  assert.equal(estado.salir, 1);
  assert.match(estado.texto, /Flota/i);
  assert.doesNotMatch(estado.texto, /Panel de Citación/);

  await cdp.evaluar("window.__cerrarSesion()");
  await esperarCondicion(() => cdp.evaluar("location.pathname === '/login'"), "volver al login");
  await ingresar(USUARIOS_PRUEBA.operario);
  estado = await cdp.evaluar(`(() => {
    const botones = [...document.querySelectorAll('button')].map((b) => b.innerText.trim());
    return { rol: window.__SESION__.rol, salir: botones.filter((x) => x.toLowerCase() === 'salir').length, botones };
  })()`);
  assert.equal(estado.rol, "operario");
  assert.equal(estado.salir, 1);
  const botonesOperario = estado.botones.map((x) => x.toLowerCase());
  assert.equal(botonesOperario.includes("por unidad"), false);
  assert.equal(botonesOperario.includes("flota"), false);
  assert.equal(botonesOperario.includes("anulaciones"), false);

  await cdp.evaluar(`(() => {
    const boton = [...document.querySelectorAll('button')].find((b) => b.innerText.trim().toLowerCase() === 'pañol');
    boton.click();
  })()`);
  await esperarCondicion(
    () => cdp.evaluar("!!document.querySelector('input[placeholder=\"Ej: Pastillas de freno delanteras\"]')"),
    "el formulario de pañol del operario"
  );
  await cdp.evaluar(`(() => {
    const escribir = (selector, valor) => {
      const input = document.querySelector(selector);
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, valor);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    escribir('input[placeholder="Ej: Pastillas de freno delanteras"]', 'Repuesto cargado por operario');
    escribir('input[type="number"][placeholder="0"]', '4');
    [...document.querySelectorAll('button')].find((b) => /agregar repuesto/i.test(b.innerText)).click();
  })()`);
  await esperarCondicion(
    () => cdp.evaluar("document.body.innerText.includes('Repuesto cargado por operario') && document.body.innerText.includes('Guardado')"),
    "el guardado real del operario"
  );
  const admin = await login(ctx.base, USUARIOS_PRUEBA.administrador);
  const datos = await pedirConSesion(ctx.base, admin.cookie, `/api/storage/${encodeURIComponent("panol-taller:data")}`);
  assert.equal(datos.status, 200);
  const guardado = JSON.parse((await datos.json()).value);
  const repuesto = guardado.productos.find((p) => p.nombre === "Repuesto cargado por operario");
  assert.ok(repuesto);
  assert.equal(repuesto.stock, 4);
  assert.equal(repuesto.precioUnitario, 0);
  assert.deepEqual(errores, []);
});

test("las etiquetas del pañol se imprimen (una por hoja de 100 x 50 mm, no en blanco)", { skip: !fs.existsSync(EDGE) }, async () => {
  const admin = await login(ctx.base, USUARIOS_PRUEBA.administrador);
  const clave = `/api/storage/${encodeURIComponent("panol-taller:data")}`;
  const actual = await (await pedirConSesion(ctx.base, admin.cookie, clave)).json();
  const datos = JSON.parse(actual.value);
  datos.productos.push(
    { id: "prod_etq_1", nombre: "Filtro de aceite etiqueta", numeroArticulo: "2001", stock: 3, precioUnitario: 0 },
    { id: "prod_etq_2", nombre: "Lámpara etiqueta", numeroArticulo: "2002", stock: 5, precioUnitario: 0 },
  );
  const guardado = await pedirConSesion(ctx.base, admin.cookie, clave, { method: "PUT", body: JSON.stringify({ value: JSON.stringify(datos), baseRev: actual.rev }) });
  assert.equal(guardado.status, 200, await guardado.text());

  await cdp.evaluar("window.__cerrarSesion()");
  await esperarCondicion(() => cdp.evaluar("location.pathname === '/login'"), "volver al login");
  await ingresar(USUARIOS_PRUEBA.administrador);
  await cdp.evaluar("[...document.querySelectorAll('button')].find((b) => b.innerText.trim().toLowerCase() === 'pañol').click()");
  await esperarCondicion(() => cdp.evaluar("[...document.querySelectorAll('button')].some((b) => /todas las etiquetas/i.test(b.innerText))"), "la sección de etiquetas");
  const cantidad = await cdp.evaluar(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /todas las etiquetas/i.test(x.innerText));
    const n = Number(/\\((\\d+)\\)/.exec(b.innerText)[1]);
    b.click();
    return n;
  })()`);
  assert.ok(cantidad >= 2);
  await esperarCondicion(() => cdp.evaluar(`document.querySelectorAll('.etq-hoja').length === ${cantidad}`), "la vista previa de etiquetas");

  await cdp.enviar("Emulation.setEmulatedMedia", { media: "print" });
  try {
    const visibles = await cdp.evaluar(`[...document.querySelectorAll('.etq-hoja')].filter((e) => e.getBoundingClientRect().height > 0 && e.innerText.trim()).length`);
    assert.equal(visibles, cantidad, "las etiquetas deben verse al imprimir");
    const pdf = await cdp.enviar("Page.printToPDF", { preferCSSPageSize: true, printBackground: true });
    const texto = Buffer.from(pdf.data, "base64").toString("latin1");
    const paginas = (texto.match(/\/Type\s*\/Page[^s]/g) || []).length;
    assert.equal(paginas, cantidad, "una etiqueta por hoja");
    const caja = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(texto);
    assert.ok(caja, "el PDF debe declarar el tamaño de página");
    assert.ok(Math.abs(Number(caja[1]) - 283.46) < 2 && Math.abs(Number(caja[2]) - 141.73) < 2, `tamaño 100 x 50 mm, se obtuvo ${caja[1]} x ${caja[2]} pt`);
  } finally {
    await cdp.enviar("Emulation.setEmulatedMedia", { media: "" });
  }
  assert.deepEqual(errores, []);
});
