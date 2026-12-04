// Proyección y validación de los datos que puede usar un operario.
// El navegador nunca es autoridad: los campos administrativos se conservan desde la base.
import { isDeepStrictEqual } from "node:util";

export const CLAVE_TALLER = "panol-taller:data";

export class DatosOperarioError extends Error {
  constructor(message) {
    super(message);
    this.name = "DatosOperarioError";
    this.estado = 403;
  }
}

const CAMPOS = {
  producto: ["id", "nombre", "numeroArticulo", "stock", "precioUnitario"],
  movimiento: ["id", "productoId", "tipo", "cantidad", "fecha", "patente", "importe", "accion", "nota", "ordenId"],
  orden: ["id", "patente", "fechaApertura", "motivo", "estado", "fechaCierre", "notaCierre", "horasHombre", "tipoAccion"],
  externo: ["id", "numeroUnidad", "patente", "fecha", "trabajoRealizado", "importe", "taller", "nota"],
  novedad: ["id", "numeroUnidad", "patente", "fecha", "tipo", "quien", "descripcion", "informe", "costo", "estado", "usuario"],
  combustible: ["id", "tipo", "fecha", "litros", "precioLitro", "importe", "numeroUnidad", "patente", "km", "nota", "previoAjuste"],
  bitacora: ["id", "fecha", "hora", "usuario", "accion", "detalle"],
  alerta: ["id", "tipo", "asociadoA", "fechaUltimo", "fechaVencimiento", "kmUltimo", "kmProximo", "nota"],
  anulacion: ["id", "tipo", "entidadId", "usuario", "fecha", "hora", "motivo", "detalle", "estado", "resolucion", "fechaResolucion"],
  flota: ["id", "numeroUnidad", "patente", "numeroChasis", "numeroMotor", "marca", "anio"],
  cubierta: ["id", "codigo", "numeroArticulo", "marca", "medida", "precioUnitario", "kmActual", "kmVencimiento", "estado", "ubicacion", "patente", "motivo", "ordenId"],
};

const TOP = ["productos", "movimientos", "ordenes", "talleresExternos", "novedades", "combustible", "bitacora", "alertas", "solicitudesAnulacion", "flota", "cubiertas"];
const COMB_TOP = ["capacidad", "nivel", "precioPorLitro", "movimientos", "ultimoAjuste"];

const negar = (mensaje) => { throw new DatosOperarioError(mensaje); };
const esObjeto = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const numeroFinito = (v) => typeof v === "number" && Number.isFinite(v);

// Campos que versiones anteriores de la página no mandaban en registros nuevos:
// - combustible.previoAjuste: una pestaña abierta antes del ajuste de tanque.
// - ordenes.horasHombre / tipoAccion: el alta de orden los omitía (2026-11-05) y el
//   guardado se rechazaba hasta cerrar la orden.
// Se completan sólo esos campos con su valor neutro; el resto del esquema sigue estricto.
export function completarPrevioAjuste(documento) {
  if (Array.isArray(documento?.ordenes)) {
    for (const orden of documento.ordenes) {
      if (!esObjeto(orden)) continue;
      if (!Object.hasOwn(orden, "horasHombre")) orden.horasHombre = 0;
      if (!Object.hasOwn(orden, "tipoAccion")) orden.tipoAccion = "preventiva";
    }
  }
  if (!Array.isArray(documento?.combustible?.movimientos)) return documento;
  for (const movimiento of documento.combustible.movimientos) {
    if (esObjeto(movimiento) && !Object.hasOwn(movimiento, "previoAjuste")) movimiento.previoAjuste = false;
  }
  return documento;
}

function validarJSON(v, profundidad = 0) {
  if (profundidad > 12) negar("Los datos superan la profundidad permitida.");
  if (typeof v === "string" && v.length > 5000) negar("Un texto supera el tamaño permitido.");
  if (typeof v === "number" && !Number.isFinite(v)) negar("Hay un número inválido.");
  if (Array.isArray(v)) {
    if (v.length > 250000) negar("Una lista supera el tamaño permitido.");
    for (const x of v) validarJSON(x, profundidad + 1);
  } else if (esObjeto(v)) {
    for (const x of Object.values(v)) validarJSON(x, profundidad + 1);
  }
}

function validarCampos(obj, campos, etiqueta) {
  if (!esObjeto(obj)) negar(`${etiqueta}: formato inválido.`);
  const recibidos = Object.keys(obj).sort();
  const esperados = [...campos].sort();
  if (!isDeepStrictEqual(recibidos, esperados)) negar(`${etiqueta}: contiene campos no permitidos o incompletos.`);
  if (typeof obj.id !== "string" || !obj.id || obj.id.length > 200) negar(`${etiqueta}: identificador inválido.`);
}

function validarTop(obj) {
  if (!esObjeto(obj)) negar("El contenido de TallerPro no es un objeto válido.");
  if (!isDeepStrictEqual(Object.keys(obj).sort(), [...TOP].sort())) negar("El contenido de TallerPro tiene secciones no permitidas o incompletas.");
  for (const k of TOP) {
    if (k === "combustible") continue;
    if (!Array.isArray(obj[k])) negar(`La sección ${k} no es una lista.`);
  }
  if (!esObjeto(obj.combustible) || !isDeepStrictEqual(Object.keys(obj.combustible).sort(), [...COMB_TOP].sort())) {
    negar("La sección combustible tiene un formato inválido.");
  }
  if (!Array.isArray(obj.combustible.movimientos)) negar("Los movimientos de combustible no son una lista.");
  validarJSON(obj);
}

const exigirTexto = (obj, campo, etiqueta, max = 5000) => {
  if (typeof obj[campo] !== "string" || obj[campo].length > max) negar(`${etiqueta}: ${campo} debe ser texto válido.`);
};
const exigirNumero = (obj, campo, etiqueta, permiteNull = false) => {
  if (permiteNull && obj[campo] === null) return;
  if (!numeroFinito(obj[campo]) || Math.abs(obj[campo]) > Number.MAX_SAFE_INTEGER) negar(`${etiqueta}: ${campo} debe ser un número válido.`);
};

function validarListaCompleta(lista, campos, etiqueta, validar, proyectarHistorico = (x) => x) {
  const ids = new Set();
  for (const item of lista) {
    const normalizado = proyectarHistorico(item);
    validarCampos(normalizado, campos, etiqueta);
    if (ids.has(normalizado.id)) negar(`${etiqueta}: hay identificadores duplicados.`);
    ids.add(normalizado.id);
    validar(normalizado);
  }
}

export function validarDocumentoTaller(data, { permitirCombustibleHistorico = false } = {}) {
  validarTop(data);
  const textos = (obj, campos, etiqueta, max = 5000) => campos.forEach((c) => exigirTexto(obj, c, etiqueta, max));
  const numeros = (obj, campos, etiqueta) => campos.forEach((c) => exigirNumero(obj, c, etiqueta));

  validarListaCompleta(data.productos, CAMPOS.producto, "Productos", (x) => {
    textos(x, ["nombre", "numeroArticulo"], "Productos");
    numeros(x, ["stock", "precioUnitario"], "Productos");
  });
  validarListaCompleta(data.movimientos, CAMPOS.movimiento, "Movimientos", (x) => {
    textos(x, ["productoId", "tipo", "fecha", "patente", "accion", "nota", "ordenId"], "Movimientos");
    numeros(x, ["cantidad", "importe"], "Movimientos");
  });
  validarListaCompleta(data.ordenes, CAMPOS.orden, "Órdenes", (x) => {
    textos(x, ["patente", "fechaApertura", "motivo", "estado", "fechaCierre", "notaCierre", "tipoAccion"], "Órdenes");
    exigirNumero(x, "horasHombre", "Órdenes");
  });
  validarListaCompleta(data.talleresExternos, CAMPOS.externo, "Taller externo", (x) => {
    textos(x, ["numeroUnidad", "patente", "fecha", "trabajoRealizado", "taller", "nota"], "Taller externo");
    exigirNumero(x, "importe", "Taller externo");
  });
  validarListaCompleta(data.novedades, CAMPOS.novedad, "Novedades", (x) => {
    textos(x, ["numeroUnidad", "patente", "fecha", "tipo", "quien", "descripcion", "informe", "estado", "usuario"], "Novedades");
    exigirNumero(x, "costo", "Novedades");
  });
  validarListaCompleta(data.combustible.movimientos, CAMPOS.combustible, "Combustible", (x) => {
    textos(x, ["tipo", "fecha", "numeroUnidad", "patente", "nota"], "Combustible");
    numeros(x, ["litros", "precioLitro", "importe"], "Combustible");
    exigirNumero(x, "km", "Combustible", true);
    if (typeof x.previoAjuste !== "boolean") negar("Combustible: previoAjuste debe ser verdadero o falso.");
  }, permitirCombustibleHistorico ? (x) => ({ ...x, previoAjuste: x.previoAjuste === true }) : (x) => x);
  numeros(data.combustible, ["capacidad", "nivel", "precioPorLitro"], "Combustible");
  if (data.combustible.ultimoAjuste !== null) {
    const a = data.combustible.ultimoAjuste;
    if (!esObjeto(a) || !isDeepStrictEqual(Object.keys(a).sort(), ["anterior", "fecha", "hora", "nuevo"].sort())) negar("Combustible: último ajuste inválido.");
    textos(a, ["fecha", "hora"], "Combustible");
    numeros(a, ["anterior", "nuevo"], "Combustible");
  }
  validarListaCompleta(data.bitacora, CAMPOS.bitacora, "Bitácora", (x) =>
    textos(x, ["fecha", "hora", "usuario", "accion", "detalle"], "Bitácora"));
  validarListaCompleta(data.alertas, CAMPOS.alerta, "Alertas", (x) => {
    textos(x, ["tipo", "asociadoA", "fechaUltimo", "fechaVencimiento", "nota"], "Alertas");
    exigirNumero(x, "kmUltimo", "Alertas", true);
    exigirNumero(x, "kmProximo", "Alertas", true);
  });
  validarListaCompleta(data.solicitudesAnulacion, CAMPOS.anulacion, "Solicitudes de anulación", (x) =>
    textos(x, ["tipo", "entidadId", "usuario", "fecha", "hora", "motivo", "detalle", "estado", "resolucion", "fechaResolucion"], "Solicitudes de anulación"));
  validarListaCompleta(data.flota, CAMPOS.flota, "Flota", (x) =>
    textos(x, ["numeroUnidad", "patente", "numeroChasis", "numeroMotor", "marca", "anio"], "Flota"));
  validarListaCompleta(data.cubiertas, CAMPOS.cubierta, "Cubiertas", (x) => {
    textos(x, ["codigo", "numeroArticulo", "marca", "medida", "estado", "ubicacion", "patente", "motivo", "ordenId"], "Cubiertas");
    numeros(x, ["precioUnitario", "kmActual"], "Cubiertas");
    exigirNumero(x, "kmVencimiento", "Cubiertas", true);
  });
  return data;
}

const productoVisible = (p) => ({ id: p.id, nombre: p.nombre, numeroArticulo: p.numeroArticulo, stock: p.stock, precioUnitario: 0 });
const movimientoVisible = (m) => ({ ...m, importe: 0 });
const ordenVisible = (o) => ({ ...o, horasHombre: 0 });
const externoVisible = (t) => ({ ...t, importe: 0 });
const novedadVisible = (n) => ({ ...n, costo: 0 });
// Los respaldos anteriores al ajuste de tanque no tenían `previoAjuste`.
// La vista del operario lo normaliza igual que el cliente, sin reescribir la base histórica.
const combustibleVisible = (c) => ({ ...c, precioLitro: 0, importe: 0, previoAjuste: c.previoAjuste === true });
const flotaVisible = (f) => ({ ...f, numeroChasis: "", numeroMotor: "" });
const cubiertaVisible = (c) => ({ ...c, precioUnitario: 0 });

export function proyectarDatosParaOperario(data) {
  validarDocumentoTaller(data, { permitirCombustibleHistorico: true });
  return {
    productos: data.productos.map(productoVisible),
    movimientos: data.movimientos.map(movimientoVisible),
    ordenes: data.ordenes.map(ordenVisible),
    talleresExternos: data.talleresExternos.map(externoVisible),
    novedades: data.novedades.map(novedadVisible),
    combustible: {
      capacidad: data.combustible.capacidad,
      nivel: data.combustible.nivel,
      precioPorLitro: 0,
      movimientos: data.combustible.movimientos.map(combustibleVisible),
      ultimoAjuste: data.combustible.ultimoAjuste,
    },
    bitacora: [],
    alertas: data.alertas.map((a) => ({ ...a })),
    solicitudesAnulacion: [],
    flota: data.flota.map(flotaVisible),
    cubiertas: data.cubiertas.map(cubiertaVisible),
  };
}

function fusionarColeccion(actuales, propuestos, {
  campos,
  etiqueta,
  proyectar = (x) => ({ ...x }),
  camposEditables = [],
  permitirNuevos = true,
  maxNuevos = 500,
  validarNuevo = () => {},
  validarCambio = () => {},
  normalizarNuevo = (x) => ({ ...x }),
}) {
  if (!Array.isArray(actuales) || !Array.isArray(propuestos)) negar(`${etiqueta}: formato de lista inválido.`);
  const porIdActual = new Map();
  for (const a of actuales) {
    validarCampos(proyectar(a), campos, etiqueta);
    if (porIdActual.has(a.id)) negar(`${etiqueta}: hay identificadores duplicados en la base.`);
    porIdActual.set(a.id, a);
  }
  const porIdPropuesto = new Map();
  for (const p of propuestos) {
    validarCampos(p, campos, etiqueta);
    if (porIdPropuesto.has(p.id)) negar(`${etiqueta}: identificador repetido.`);
    porIdPropuesto.set(p.id, p);
  }

  const editables = new Set(camposEditables);
  const salida = actuales.map((a) => {
    const p = porIdPropuesto.get(a.id);
    if (!p) negar(`${etiqueta}: un operario no puede eliminar registros existentes.`);
    const visible = proyectar(a);
    for (const campo of campos) {
      if (!editables.has(campo) && !isDeepStrictEqual(p[campo], visible[campo])) {
        negar(`${etiqueta}: no está permitido modificar ${campo}.`);
      }
    }
    const mezclado = { ...a };
    for (const campo of editables) mezclado[campo] = p[campo];
    validarCambio(a, p, mezclado);
    return mezclado;
  });

  const nuevos = propuestos.filter((p) => !porIdActual.has(p.id));
  if (nuevos.length && !permitirNuevos) negar(`${etiqueta}: un operario no puede agregar registros.`);
  if (nuevos.length > maxNuevos) negar(`${etiqueta}: se intentaron agregar demasiados registros juntos.`);
  for (const n of nuevos) {
    validarNuevo(n);
    salida.push(normalizarNuevo(n));
  }
  return { salida, nuevos };
}

function fusionarBitacora(actual, propuesta, nombreOperario) {
  if (!Array.isArray(propuesta)) negar("Bitácora inválida.");
  const ids = new Set(actual.map((x) => x.id));
  const nuevos = [];
  for (const b of propuesta) {
    validarCampos(b, CAMPOS.bitacora, "Bitácora");
    if (ids.has(b.id)) continue;
    if (nuevos.length >= 100) negar("Se intentaron agregar demasiadas entradas de bitácora.");
    ids.add(b.id);
    nuevos.push({ ...b, usuario: nombreOperario });
  }
  return [...actual, ...nuevos];
}

function fusionarAnulaciones(actual, propuesta, nombreOperario) {
  if (!Array.isArray(propuesta)) negar("Solicitudes de anulación inválidas.");
  const ids = new Set(actual.map((x) => x.id));
  const nuevas = [];
  const tipos = new Set(["movimiento", "orden", "tallerExterno", "novedad", "combustible"]);
  for (const s of propuesta) {
    validarCampos(s, CAMPOS.anulacion, "Solicitud de anulación");
    if (ids.has(s.id)) continue;
    if (nuevas.length >= 20) negar("Se intentaron agregar demasiadas solicitudes de anulación.");
    if (!tipos.has(s.tipo) || s.estado !== "pendiente" || s.resolucion !== "" || s.fechaResolucion !== "") {
      negar("La solicitud de anulación no es válida.");
    }
    ids.add(s.id);
    nuevas.push({ ...s, usuario: nombreOperario, estado: "pendiente", resolucion: "", fechaResolucion: "" });
  }
  return [...actual, ...nuevas];
}

const cero = (v, etiqueta) => { if (v !== 0) negar(`${etiqueta}: el operario no puede establecer importes.`); };

export function fusionarCambioDeOperario(actual, propuesto, nombreOperario) {
  validarDocumentoTaller(actual, { permitirCombustibleHistorico: true });
  validarDocumentoTaller(propuesto);
  if (propuesto.bitacora.length) negar("La bitácora se guarda por su módulo y no puede enviarse dentro del documento principal.");

  const productos = fusionarColeccion(actual.productos, propuesto.productos, {
    campos: CAMPOS.producto,
    etiqueta: "Productos",
    proyectar: productoVisible,
    camposEditables: ["stock"],
    validarCambio: (_a, p) => { if (!numeroFinito(p.stock)) negar("Productos: stock inválido."); },
    validarNuevo: (n) => { cero(n.precioUnitario, "Productos"); if (!numeroFinito(n.stock)) negar("Productos: stock inválido."); },
    normalizarNuevo: (n) => ({ ...n, precioUnitario: 0 }),
  });

  const movimientos = fusionarColeccion(actual.movimientos, propuesto.movimientos, {
    campos: CAMPOS.movimiento,
    etiqueta: "Movimientos",
    proyectar: movimientoVisible,
    validarNuevo: (n) => {
      cero(n.importe, "Movimientos");
      if (!numeroFinito(n.cantidad) || n.cantidad <= 0 || !["ingreso", "egreso"].includes(n.tipo)) negar("Movimientos: alta inválida.");
    },
    normalizarNuevo: (n) => ({ ...n, importe: 0 }),
  });

  const ordenes = fusionarColeccion(actual.ordenes, propuesto.ordenes, {
    campos: CAMPOS.orden,
    etiqueta: "Órdenes",
    proyectar: ordenVisible,
    camposEditables: ["estado", "fechaCierre", "notaCierre"],
    validarCambio: (a, p) => {
      if (a.estado === "cerrada" && p.estado !== "cerrada") negar("Órdenes: un operario no puede reabrir una orden.");
      if (!['abierta', 'cerrada'].includes(p.estado)) negar("Órdenes: estado inválido.");
    },
    validarNuevo: (n) => { cero(n.horasHombre, "Órdenes"); if (n.estado !== "abierta") negar("Órdenes: el alta debe quedar abierta."); },
    normalizarNuevo: (n) => ({ ...n, horasHombre: 0 }),
  });

  const externos = fusionarColeccion(actual.talleresExternos, propuesto.talleresExternos, {
    campos: CAMPOS.externo,
    etiqueta: "Taller externo",
    proyectar: externoVisible,
    validarNuevo: (n) => cero(n.importe, "Taller externo"),
    normalizarNuevo: (n) => ({ ...n, importe: 0 }),
  });

  const novedades = fusionarColeccion(actual.novedades, propuesto.novedades, {
    campos: CAMPOS.novedad,
    etiqueta: "Novedades",
    proyectar: novedadVisible,
    validarNuevo: (n) => { cero(n.costo, "Novedades"); if (n.estado !== "pendiente") negar("Novedades: el alta debe quedar pendiente."); },
    normalizarNuevo: (n) => ({ ...n, costo: 0, estado: "pendiente", usuario: nombreOperario }),
  });

  const combustibleMov = fusionarColeccion(actual.combustible.movimientos, propuesto.combustible.movimientos, {
    campos: CAMPOS.combustible,
    etiqueta: "Combustible",
    proyectar: combustibleVisible,
    validarNuevo: (n) => {
      cero(n.precioLitro, "Combustible");
      cero(n.importe, "Combustible");
      if (n.tipo !== "carga" || !numeroFinito(n.litros) || n.litros <= 0) negar("Combustible: el operario sólo puede registrar cargas válidas a unidades.");
    },
    normalizarNuevo: (n) => ({ ...n, tipo: "carga", precioLitro: 0, importe: 0, previoAjuste: false }),
  });
  if (propuesto.combustible.capacidad !== actual.combustible.capacidad || propuesto.combustible.precioPorLitro !== 0 || !isDeepStrictEqual(propuesto.combustible.ultimoAjuste, actual.combustible.ultimoAjuste)) {
    negar("Combustible: no está permitido cambiar la configuración del tanque.");
  }
  const nivelEsperado = actual.combustible.nivel - combustibleMov.nuevos.reduce((s, m) => s + m.litros, 0);
  if (!numeroFinito(propuesto.combustible.nivel) || Math.abs(propuesto.combustible.nivel - nivelEsperado) > 0.000001) {
    negar("Combustible: el nivel informado no coincide con las cargas agregadas.");
  }

  const alertas = fusionarColeccion(actual.alertas, propuesto.alertas, {
    campos: CAMPOS.alerta,
    etiqueta: "Alertas",
    camposEditables: ["fechaUltimo", "kmProximo"],
  });

  const flota = fusionarColeccion(actual.flota, propuesto.flota, {
    campos: CAMPOS.flota,
    etiqueta: "Flota",
    proyectar: flotaVisible,
    permitirNuevos: false,
  });

  const cubiertas = fusionarColeccion(actual.cubiertas, propuesto.cubiertas, {
    campos: CAMPOS.cubierta,
    etiqueta: "Cubiertas",
    proyectar: cubiertaVisible,
    camposEditables: ["kmActual", "kmVencimiento", "estado", "ubicacion", "patente", "motivo", "ordenId"],
    validarNuevo: (n) => cero(n.precioUnitario, "Cubiertas"),
    normalizarNuevo: (n) => ({ ...n, precioUnitario: 0 }),
  });

  return {
    productos: productos.salida,
    movimientos: movimientos.salida,
    ordenes: ordenes.salida,
    talleresExternos: externos.salida,
    novedades: novedades.salida,
    combustible: {
      capacidad: actual.combustible.capacidad,
      nivel: nivelEsperado,
      precioPorLitro: actual.combustible.precioPorLitro,
      movimientos: combustibleMov.salida,
      ultimoAjuste: actual.combustible.ultimoAjuste,
    },
    // La bitácora se persiste en su propia tabla; nunca vuelve al documento principal.
    bitacora: [],
    alertas: alertas.salida,
    solicitudesAnulacion: fusionarAnulaciones(actual.solicitudesAnulacion, propuesto.solicitudesAnulacion, nombreOperario),
    flota: flota.salida,
    cubiertas: cubiertas.salida,
  };
}
