import { randomBytes } from "node:crypto";
// Carga datos de DEMOSTRACIÓN (todos inventados) y crea usuarios de prueba.
//   npm run demo                (solo si la base está vacía)
//   npm run demo -- --forzar    (borra la base de DATA_DIR y vuelve a empezar)
// Las fechas se generan alrededor del día de hoy, así la demo siempre se ve actual.
import fs from "node:fs";
import path from "node:path";
import { config } from "../server/config.js";
import { abrirDb, leerClave, guardarTallerConBitacora, auditar, migrarModulosTallerDesdeKV, migrarBitacoraDesdeKV } from "../server/db.js";
import { crearUsuario, listarUsuarios } from "../server/auth.js";

const USUARIOS = [
  // no se usa "admin": una migración de seguridad desactiva ese usuario (era el de fábrica)
  { usuario: "jefe", nombre: "Administrador", rol: "administrador", clave: "Aa7!" + randomBytes(18).toString("base64url") },
  { usuario: "carlos", nombre: "Carlos", rol: "operario", clave: "Aa7!" + randomBytes(18).toString("base64url") },
  { usuario: "diego", nombre: "Diego", rol: "operario", clave: "Aa7!" + randomBytes(18).toString("base64url") },
  { usuario: "dev", nombre: "Desarrollo", rol: "developer", clave: "Aa7!" + randomBytes(18).toString("base64url") },
];

// ---------- utilidades ----------
let semilla = 20261204;
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
const entre = (a, b) => Math.floor(a + azar() * (b - a + 1));
const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
const hoy = new Date();
const fecha = (diasAtras) => {
  const d = new Date(hoy);
  d.setDate(d.getDate() - diasAtras);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const hora = () => `${String(entre(7, 18)).padStart(2, "0")}:${String(entre(0, 59)).padStart(2, "0")}`;
let n = 0;
const id = (prefijo) => `${prefijo}_demo_${++n}`;

// ---------- flota (patentes con formato argentino, inventadas) ----------
const MARCAS = [["Mercedes-Benz", "Sprinter"], ["Iveco", "Daily"], ["Ford", "Transit"], ["Renault", "Master"], ["Volkswagen", "Delivery"]];
const flota = Array.from({ length: 12 }, (_, i) => {
  const [marca] = elegir(MARCAS);
  const letras = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const patente = `A${elegir(["E", "F", "G"])}${String(100 + i * 37).slice(-3)}${letras[entre(0, 22)]}${letras[entre(0, 22)]}`;
  return {
    id: id("movil"), numeroUnidad: String(101 + i), patente,
    numeroChasis: `DEMO-CH-${1000 + i}`, numeroMotor: `DEMO-MO-${5000 + i}`, marca, anio: String(entre(2017, 2025)),
  };
});
const unidad = () => elegir(flota);

// ---------- pañol: productos y movimientos ----------
const CATALOGO = [
  ["Filtro de aceite", 18500], ["Filtro de aire", 24300], ["Filtro de combustible", 21900], ["Aceite 15W40 (litro)", 9800],
  ["Pastillas de freno delanteras", 68000], ["Disco de freno", 112000], ["Lámpara H4", 7600], ["Escobilla limpiaparabrisas", 11200],
  ["Correa de distribución", 95000], ["Batería 12V 90Ah", 245000], ["Líquido refrigerante (litro)", 6900], ["Amortiguador trasero", 138000],
];
const productos = CATALOGO.map(([nombre, precioUnitario], i) => ({ id: id("prod"), nombre, numeroArticulo: String(1001 + i), stock: 0, precioUnitario }));
const movimientos = [];
for (const p of productos) {
  const cantidad = entre(8, 30);
  movimientos.push({ id: id("mov"), productoId: p.id, tipo: "ingreso", cantidad, fecha: fecha(entre(60, 90)), patente: "", importe: cantidad * p.precioUnitario, accion: "", nota: "Compra a proveedor", ordenId: "" });
  p.stock += cantidad;
}

// ---------- órdenes de trabajo ----------
const MOTIVOS = [
  ["preventiva", "Service de 20.000 km"], ["preventiva", "Cambio de aceite y filtros"], ["correctiva", "Ruido en tren delantero"],
  ["correctiva", "Pérdida de líquido refrigerante"], ["preventiva", "Revisión de frenos"], ["correctiva", "Falla eléctrica en luces traseras"],
  ["preventiva", "Control previo a VTV"], ["correctiva", "Cambio de batería"],
];
const ordenes = [];
for (let i = 0; i < 16; i += 1) {
  const u = unidad();
  const [tipoAccion, motivo] = elegir(MOTIVOS);
  const dias = entre(1, 55);
  const cerrada = i > 3;
  const orden = {
    id: id("orden"), patente: u.patente, fechaApertura: fecha(dias), motivo, estado: cerrada ? "cerrada" : "abierta",
    fechaCierre: cerrada ? fecha(Math.max(0, dias - entre(0, 3))) : "", notaCierre: cerrada ? "Trabajo terminado y probado." : "",
    horasHombre: cerrada ? entre(1, 8) / 2 : 0, tipoAccion,
  };
  ordenes.push(orden);
  // repuestos usados en la orden
  for (let k = 0; k < entre(1, 3); k += 1) {
    const p = elegir(productos);
    const cantidad = Math.min(entre(1, 2), p.stock);
    if (!cantidad) continue;
    p.stock -= cantidad;
    movimientos.push({ id: id("mov"), productoId: p.id, tipo: "egreso", cantidad, fecha: orden.fechaApertura, patente: u.patente, importe: cantidad * p.precioUnitario, accion: tipoAccion, nota: "", ordenId: orden.id });
  }
}

// ---------- talleres externos y novedades ----------
const TALLERES = ["Rectificadora del Sur", "Electricidad Automotor Norte", "Gomería El Puente", "Chapa y Pintura Oeste"];
const talleresExternos = Array.from({ length: 6 }, () => {
  const u = unidad();
  return { id: id("ext"), numeroUnidad: u.numeroUnidad, patente: u.patente, fecha: fecha(entre(3, 80)), trabajoRealizado: elegir(["Rectificado de tapa de cilindros", "Reparación de alternador", "Alineación y balanceo", "Reparación de paragolpes"]), importe: entre(80, 600) * 1000, taller: elegir(TALLERES), nota: "" };
});
const TIPOS_NOVEDAD = ["Servicio satelital", "Rotura", "Golpe / choque", "Reclamo", "Otro"];
const novedades = Array.from({ length: 8 }, (_, i) => {
  const u = unidad();
  return { id: id("nov"), numeroUnidad: u.numeroUnidad, patente: u.patente, fecha: fecha(entre(0, 40)), tipo: elegir(TIPOS_NOVEDAD), quien: elegir(["Chofer de turno", "Supervisor", "Base"]), descripcion: elegir(["Testigo de motor encendido", "Espejo lateral roto", "No funciona el GPS", "Golpe leve en puerta trasera", "Aire acondicionado no enfría"]), informe: `INF-${2400 + i}`, costo: entre(0, 150) * 1000, estado: i < 3 ? "pendiente" : "resuelto", usuario: "Administrador" };
});

// ---------- combustible ----------
const precioLitro = 1180;
const combMov = [{ id: id("comb"), tipo: "ingreso", fecha: fecha(45), litros: 2500, precioLitro, importe: 2500 * precioLitro, numeroUnidad: "", patente: "", km: null, nota: "Carga de tanque", previoAjuste: false }];
let nivel = 2500;
for (let i = 0; i < 30; i += 1) {
  const u = unidad();
  const litros = entre(40, 90);
  nivel -= litros;
  combMov.push({ id: id("comb"), tipo: "carga", fecha: fecha(44 - i), litros, precioLitro, importe: litros * precioLitro, numeroUnidad: u.numeroUnidad, patente: u.patente, km: entre(40000, 220000), nota: "", previoAjuste: false });
}

// ---------- alertas, cubiertas y bitácora ----------
const alertas = flota.slice(0, 8).map((u, i) => ({
  id: id("alerta"), tipo: i % 2 ? "VTV" : "Cambio de aceite y filtro", asociadoA: u.patente,
  fechaUltimo: fecha(entre(150, 300)), fechaVencimiento: fecha(-entre(-10, 60)),
  kmUltimo: i % 2 ? null : entre(50000, 150000), kmProximo: i % 2 ? null : entre(150000, 170000), nota: "",
}));
const POSICIONES = ["DEL-IZQ", "DEL-DER", "TRA-IZQ-EXT", "TRA-IZQ-INT", "TRA-DER-INT", "TRA-DER-EXT"];
const cubiertas = Array.from({ length: 18 }, (_, i) => {
  const montada = i < 10;
  const u = flota[i % flota.length];
  const km = entre(5000, 60000);
  return {
    id: id("cub"), codigo: `CUB-${String(i + 1).padStart(3, "0")}`, numeroArticulo: "2001", marca: elegir(["Pirelli", "Fate", "Bridgestone"]),
    medida: "225/75 R16", precioUnitario: 285000, kmActual: km, kmVencimiento: montada ? km + 60000 : null,
    estado: montada ? "enuso" : "nueva", ubicacion: montada ? POSICIONES[i % POSICIONES.length] : "stock",
    patente: montada ? u.patente : "", motivo: "", ordenId: "",
  };
});
const bitacora = ordenes.slice(0, 10).map((o) => ({
  id: id("log"), fecha: o.fechaApertura, hora: hora(), usuario: elegir(["Administrador", "Carlos", "Diego"]),
  accion: "Orden abierta", detalle: `${o.patente}: ${o.motivo}`,
}));

const datos = {
  productos, movimientos, ordenes, talleresExternos, novedades,
  combustible: { capacidad: 3000, nivel, precioPorLitro: precioLitro, movimientos: combMov, ultimoAjuste: null },
  bitacora: [], alertas, solicitudesAnulacion: [], flota, cubiertas,
};

// ---------- guardar ----------
const archivoDb = path.join(config.dataDir, "tallerpro.sqlite");
if (process.argv.includes("--forzar")) for (const s of ["", "-wal", "-shm"]) fs.rmSync(archivoDb + s, { force: true });
abrirDb();
if (listarUsuarios().length || leerClave("panol-taller:data")) {
  console.log(`Ya hay datos en ${archivoDb}. Para empezar de cero: npm run demo -- --forzar`);
  process.exit(0);
}
for (const u of USUARIOS) await crearUsuario({ ...u, apps: ["taller"] });
// marca las migraciones como hechas sobre la base vacía (igual que el primer arranque del servidor)
migrarModulosTallerDesdeKV();
migrarBitacoraDesdeKV();
guardarTallerConBitacora(JSON.stringify(datos), "(demo)", null, { agregar: bitacora, reemplazar: true });
auditar("(consola)", "demo", "datos de demostración");

console.log("Datos de demostración cargados.\n");
console.log(`  ${flota.length} unidades, ${ordenes.length} órdenes, ${productos.length} productos, ${cubiertas.length} cubiertas\n`);
console.log("Usuarios (contraseñas solo para la demo):");
for (const u of USUARIOS) console.log(`  ${u.usuario.padEnd(8)} ${u.clave.padEnd(22)} ${u.rol}`);
console.log(`\nArrancá con: npm start   y abrí http://localhost:${config.puerto ?? 3000}`);
