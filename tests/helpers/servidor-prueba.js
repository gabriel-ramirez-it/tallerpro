import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PREFIJO_TEMP = path.join(os.tmpdir(), "tallerpro-test-");

export const USUARIOS_PRUEBA = {
  administrador: { usuario: "prueba_admin", clave: "Admin-Prueba-2026!", rol: "administrador" },
  operario: { usuario: "prueba_oper", clave: "Oper-Prueba-2026!", rol: "operario" },
  developer: { usuario: "prueba_dev", clave: "Dev-Prueba-2026!!", rol: "developer" },
};

const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function puertoLibre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

function sembrarUsuarios(dataDir) {
  const codigo = `
    const { abrirDb } = await import("./server/db.js");
    const { crearUsuario } = await import("./server/auth.js");
    await crearUsuario({ usuario: "${USUARIOS_PRUEBA.administrador.usuario}", nombre: "Administrador de prueba", rol: "administrador", apps: ["taller"], clave: "${USUARIOS_PRUEBA.administrador.clave}" });
    await crearUsuario({ usuario: "${USUARIOS_PRUEBA.operario.usuario}", nombre: "Operario de prueba", rol: "operario", apps: ["taller"], clave: "${USUARIOS_PRUEBA.operario.clave}" });
    await crearUsuario({ usuario: "${USUARIOS_PRUEBA.developer.usuario}", nombre: "Developer de prueba", rol: "developer", apps: ["taller"], clave: "${USUARIOS_PRUEBA.developer.clave}" });
    abrirDb().close();
  `;
  const r = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", codigo], {
    cwd: RAIZ,
    env: { ...process.env, DATA_DIR: dataDir, MIN_CLAVE: "8" },
    encoding: "utf8",
    windowsHide: true,
  });
  if (r.status !== 0) throw new Error(`No se pudo preparar la base temporal: ${r.stderr || r.stdout}`);
}

async function esperarSalud(base, child, salida) {
  for (let i = 0; i < 80; i += 1) {
    if (child.exitCode !== null) throw new Error(`El servidor de prueba terminó antes de tiempo.\n${salida()}`);
    try {
      const r = await fetch(base + "/api/salud");
      if (r.ok && (await r.json()).ok) return;
    } catch (_) {}
    await esperar(100);
  }
  throw new Error(`El servidor de prueba no respondió.\n${salida()}`);
}

export async function crearServidorPrueba(nombre = "suite", envExtra = {}) {
  const dir = fs.mkdtempSync(PREFIJO_TEMP);
  const port = await puertoLibre();
  const base = `http://127.0.0.1:${port}`;
  sembrarUsuarios(dir);
  let child = null;
  let logs = "";

  const iniciar = async () => {
    logs = "";
    child = spawn(process.execPath, ["--no-warnings", "server/index.js"], {
      cwd: RAIZ,
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATA_DIR: dir,
        PORT: String(port),
        HOST: "127.0.0.1",
        COOKIE_NOMBRE: `tp_test_${nombre}`,
        COOKIE_SEGURA: "0",
        CONFIAR_PROXY: "0",
        LOGIN_MOSTRAR_USUARIOS: "0",
        MIN_CLAVE: "12",
        SESION_HORAS: "1",
        SESION_INACTIVIDAD_MINUTOS: "15",
        BACKUP_HORA: "24",
        ...envExtra,
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    child.stdout.on("data", (c) => { logs += c.toString(); });
    child.stderr.on("data", (c) => { logs += c.toString(); });
    await esperarSalud(base, child, () => logs);
  };

  const detener = async () => {
    if (!child || child.exitCode !== null) return;
    child.kill("SIGTERM");
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      esperar(3000),
    ]);
    if (child.exitCode === null) child.kill("SIGKILL");
  };

  const limpiar = async () => {
    await detener();
    const resuelto = path.resolve(dir);
    if (!resuelto.startsWith(path.resolve(PREFIJO_TEMP))) throw new Error(`Ruta temporal inesperada: ${resuelto}`);
    fs.rmSync(resuelto, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  };

  await iniciar();
  return { RAIZ, dir, port, base, iniciar, detener, limpiar, logs: () => logs };
}

export async function login(base, credenciales) {
  const r = await fetch(base + "/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ usuario: credenciales.usuario, clave: credenciales.clave }),
  });
  const raw = typeof r.headers.getSetCookie === "function" ? r.headers.getSetCookie()[0] : r.headers.get("set-cookie");
  return { response: r, cookie: raw ? raw.split(";", 1)[0] : "" };
}

export function pedirConSesion(base, cookie, ruta, opciones = {}) {
  return fetch(base + ruta, {
    ...opciones,
    headers: {
      ...(opciones.body ? { "Content-Type": "application/json" } : {}),
      Cookie: cookie,
      Origin: base,
      ...(opciones.headers || {}),
    },
  });
}
