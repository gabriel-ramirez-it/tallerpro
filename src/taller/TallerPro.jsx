import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Package,
  Plus,
  Trash2,
  Loader2,
  Check,
  AlertTriangle,
  Save,
  ArrowDownCircle,
  ArrowUpCircle,
  Truck,
  Wrench,
  ClipboardList,
  Search,
  FileText,
  X,
  Printer,
  BarChart3,
  TrendingUp,
  PackageX,
  Fuel,
  Gauge,
  ClipboardPaste,
  Lock,
  User,
  LogOut,
  Calendar,
  Home,
  Pencil,
  RefreshCw,
} from "lucide-react";

const STORAGE_KEY = "panol-taller:data";
const uid = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const emptyData = () => ({
  productos: [], // { id, nombre, numeroArticulo, stock, precioUnitario }
  movimientos: [], // { id, productoId, tipo:'ingreso'|'egreso', cantidad, fecha, patente, importe, accion, nota, ordenId }
  ordenes: [], // { id, patente, fechaApertura, motivo, estado:'abierta'|'cerrada', fechaCierre, notaCierre }
  talleresExternos: [], // { id, numeroUnidad, patente, fecha, trabajoRealizado, importe, taller, nota }
  novedades: [], // { id, numeroUnidad, patente, fecha, tipo, quien, descripcion, informe, costo, estado:'pendiente'|'resuelto', usuario }
  combustible: {
    capacidad: 3000,
    nivel: 0,
    precioPorLitro: 0,
    movimientos: [], // { id, tipo:'ingreso'|'carga', fecha, litros, precioLitro, importe, numeroUnidad, patente, km, nota }
  },
  bitacora: [], // { id, fecha, hora, usuario, accion, detalle }
  alertas: [], // { id, tipo, asociadoA, fechaUltimo, fechaVencimiento, nota }
  solicitudesAnulacion: [], // { id, tipo, entidadId, usuario, fecha, hora, motivo, detalle, estado, resolucion, fechaResolucion }
  flota: [], // { id, numeroUnidad, patente }
  cubiertas: [], // { id, codigo, numeroArticulo, marca, medida, precioUnitario, kmActual, kmVencimiento, estado, ubicacion, patente, motivo, ordenId }
});

const POSICIONES_CUBIERTA = ["DEL-IZQ", "DEL-DER", "TRA-IZQ-EXT", "TRA-IZQ-INT", "TRA-DER-INT", "TRA-DER-EXT"];

function migrateData(raw) {
  const base = { ...emptyData(), ...raw };
  base.productos = (raw.productos || []).map((p) => ({
    id: p.id || uid("prod"),
    nombre: p.nombre || "",
    numeroArticulo: p.numeroArticulo || "",
    stock: typeof p.stock === "number" ? p.stock : 0,
    precioUnitario: typeof p.precioUnitario === "number" ? p.precioUnitario : 0,
  }));
  base.movimientos = (raw.movimientos || []).map((m) => ({
    id: m.id || uid("mov"),
    productoId: m.productoId || "",
    tipo: m.tipo === "egreso" ? "egreso" : "ingreso",
    cantidad: typeof m.cantidad === "number" ? m.cantidad : 1,
    fecha: m.fecha || "",
    patente: m.patente || "",
    importe: typeof m.importe === "number" ? m.importe : 0,
    accion: m.accion || "",
    nota: m.nota || "",
    ordenId: m.ordenId || "",
  }));
  base.ordenes = (raw.ordenes || []).map((o) => ({
    id: o.id || uid("orden"),
    patente: o.patente || "",
    fechaApertura: o.fechaApertura || "",
    motivo: o.motivo || "",
    estado: o.estado === "cerrada" ? "cerrada" : "abierta",
    fechaCierre: o.fechaCierre || "",
    notaCierre: o.notaCierre || "",
    horasHombre: typeof o.horasHombre === "number" ? o.horasHombre : 0,
    tipoAccion: o.tipoAccion === "correctiva" ? "correctiva" : "preventiva",
  }));
  base.novedades = (raw.novedades || []).map((n) => ({
    id: n.id || uid("nov"),
    numeroUnidad: n.numeroUnidad || "",
    patente: n.patente || "",
    fecha: n.fecha || "",
    tipo: n.tipo || "Otro",
    quien: n.quien || "",
    descripcion: n.descripcion || "",
    informe: n.informe || "",
    costo: typeof n.costo === "number" ? n.costo : 0,
    estado: n.estado === "resuelto" ? "resuelto" : "pendiente",
    usuario: n.usuario || "",
  }));
  base.talleresExternos = (raw.talleresExternos || []).map((t) => ({
    id: t.id || uid("ext"),
    numeroUnidad: t.numeroUnidad || "",
    patente: t.patente || "",
    fecha: t.fecha || "",
    trabajoRealizado: t.trabajoRealizado || "",
    importe: typeof t.importe === "number" ? t.importe : 0,
    taller: t.taller || "",
    nota: t.nota || "",
  }));
  const rawComb = raw.combustible || {};
  const capacidadGuardada = typeof rawComb.capacidad === "number" ? rawComb.capacidad : 3000;
  base.combustible = {
    // Corrijo el valor viejo por defecto (20.000) que era incorrecto; la capacidad real es 3.000
    capacidad: capacidadGuardada === 20000 ? 3000 : capacidadGuardada,
    nivel: typeof rawComb.nivel === "number" ? rawComb.nivel : 0,
    precioPorLitro: typeof rawComb.precioPorLitro === "number" ? rawComb.precioPorLitro : 0,
    movimientos: (rawComb.movimientos || []).map((c) => ({
      id: c.id || uid("comb"),
      tipo: c.tipo === "carga" ? "carga" : "ingreso",
      fecha: c.fecha || "",
      litros: typeof c.litros === "number" ? c.litros : 0,
      precioLitro: typeof c.precioLitro === "number" ? c.precioLitro : 0,
      importe: typeof c.importe === "number" ? c.importe : 0,
      numeroUnidad: c.numeroUnidad || "",
      patente: c.patente || "",
      km: typeof c.km === "number" ? c.km : null,
      nota: c.nota || "",
      previoAjuste: c.previoAjuste === true,
    })),
    ultimoAjuste:
      rawComb.ultimoAjuste && typeof rawComb.ultimoAjuste.nuevo === "number"
        ? {
            fecha: rawComb.ultimoAjuste.fecha || "",
            hora: rawComb.ultimoAjuste.hora || "",
            anterior: typeof rawComb.ultimoAjuste.anterior === "number" ? rawComb.ultimoAjuste.anterior : 0,
            nuevo: rawComb.ultimoAjuste.nuevo,
          }
        : null,
  };
  base.bitacora = (raw.bitacora || []).map((b) => ({
    id: b.id || uid("log"),
    fecha: b.fecha || "",
    hora: b.hora || "",
    usuario: b.usuario || "",
    accion: b.accion || "",
    detalle: b.detalle || "",
  }));
  base.alertas = (raw.alertas || []).map((a) => ({
    id: a.id || uid("alerta"),
    tipo:
      a.tipo === "Cambio de aceite" || a.tipo === "Cambio de filtro"
        ? "Cambio de aceite y filtro"
        : a.tipo || "Otro",
    asociadoA: a.asociadoA || "",
    fechaUltimo: a.fechaUltimo || "",
    fechaVencimiento: a.fechaVencimiento || "",
    kmUltimo: typeof a.kmUltimo === "number" ? a.kmUltimo : null,
    kmProximo: typeof a.kmProximo === "number" ? a.kmProximo : null,
    nota: a.nota || "",
  }));
  base.solicitudesAnulacion = (raw.solicitudesAnulacion || []).map((s) => ({
    id: s.id || uid("anul"),
    tipo: s.tipo || "",
    entidadId: s.entidadId || "",
    usuario: s.usuario || "",
    fecha: s.fecha || "",
    hora: s.hora || "",
    motivo: s.motivo || "",
    detalle: s.detalle || "",
    estado: s.estado || "pendiente",
    resolucion: s.resolucion || "",
    fechaResolucion: s.fechaResolucion || "",
  }));
  base.flota = (raw.flota || []).map((f) => ({
    id: f.id || uid("movil"),
    numeroUnidad: f.numeroUnidad || "",
    patente: f.patente || "",
    numeroChasis: f.numeroChasis || "",
    numeroMotor: f.numeroMotor || "",
    marca: f.marca || "",
    anio: f.anio || "",
  }));
  base.cubiertas = (raw.cubiertas || []).map((c) => ({
    id: c.id || uid("cub"),
    codigo: c.codigo || "",
    numeroArticulo: c.numeroArticulo || "",
    marca: c.marca || "",
    medida: c.medida || "",
    precioUnitario: typeof c.precioUnitario === "number" ? c.precioUnitario : 0,
    kmActual: typeof c.kmActual === "number" ? c.kmActual : 0,
    kmVencimiento: typeof c.kmVencimiento === "number" ? c.kmVencimiento : null,
    estado: c.estado || "nueva",
    ubicacion: c.ubicacion || "stock",
    patente: c.patente || "",
    motivo: c.motivo || "",
    ordenId: c.ordenId || "",
  }));
  return base;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
function parseArNumber(str) {
  if (str === null || str === undefined || str === "") return 0;
  const cleaned = String(str)
    .trim()
    .replace(/[^\d.,-]/g, "") // saco simbolos como $, espacios, etc.
    .replace(/\./g, "")
    .replace(",", ".");
  const n = parseFloat(cleaned);
  return Number.isNaN(n) ? 0 : n;
}
// Horas hombre: acepta "1,5" (horas), "1:30", "1h30", "20 min" o "20m". Se guarda siempre en horas decimales.
function parseHoras(str) {
  if (str === null || str === undefined || String(str).trim() === "") return 0;
  const t = String(str).trim().toLowerCase();
  let m = t.match(/^(\d+(?:[.,]\d+)?)\s*(?:m|min|mins|minutos?)$/);
  if (m) return Math.round((parseFloat(m[1].replace(",", ".")) / 60) * 100) / 100;
  m = t.match(/^(\d+)\s*(?::|h|hs|hr|horas?)\s*(\d+)?\s*(?:m|min|mins|minutos?)?$/);
  if (m) return Math.round((parseInt(m[1], 10) + (m[2] ? parseInt(m[2], 10) / 60 : 0)) * 100) / 100;
  return parseArNumber(t);
}
// Campo de tiempo con selector explícito de Minutos u Horas (se guarda igual en horas decimales vía parseHoras).
function TiempoInput({ value, onChange, color = "slate", ancho = "sm:w-56", autoFocus = false }) {
  const [unidad, setUnidad] = useState("min");
  const texto = String(value || "").replace(/\s*(m|min|mins|minutos?)$/i, "");
  const emitir = (num, u) => {
    const n = num.trim();
    if (!n) return onChange("");
    onChange(u === "min" ? `${n} min` : n);
  };
  const borde = color === "emerald" ? "border-emerald-300 focus:ring-emerald-400" : "border-slate-300 focus:ring-slate-300";
  return (
    <div className={`flex w-full gap-1 ${ancho}`}>
      <input
        type="text"
        inputMode="decimal"
        autoFocus={autoFocus}
        value={texto}
        onChange={(e) => emitir(e.target.value, unidad)}
        placeholder={unidad === "min" ? "Ej: 20" : "Ej: 1,5 o 1:30"}
        className={`min-w-0 flex-1 rounded-md border bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 ${borde}`}
      />
      <select
        value={unidad}
        onChange={(e) => {
          setUnidad(e.target.value);
          emitir(texto, e.target.value);
        }}
        className={`rounded-md border bg-white px-1 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-1 ${borde}`}
        title="Elegí si el tiempo está en minutos o en horas"
      >
        <option value="min">Minutos</option>
        <option value="h">Horas</option>
      </select>
    </div>
  );
}
function formatHoras(h) {
  if (!h || h <= 0) return "0 min";
  const totalMin = Math.round(h * 60);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  if (hh === 0) return `${mm} min`;
  return mm === 0 ? `${hh} h` : `${hh} h ${mm} min`;
}
// "UB 129   AB123CD": en todos los lugares donde se muestra la patente va primero el número de UB.
let FLOTA_REF = [];
const SEP_UB = "\u00A0\u00A0\u00A0";
const normPatUB = (x) => String(x || "").replace(/\s+/g, "").toUpperCase();
function fmtUB(numero, patente) {
  const n = numero === undefined || numero === null ? "" : String(numero).trim();
  const p = String(patente || "").trim();
  return n && p ? `UB ${n}${SEP_UB}${p}` : n ? `UB ${n}` : p;
}
// busca el número de UB de esa patente (o, si no hay patente, la patente de ese número) en la flota cargada
function patUB(patente, numero) {
  const p = normPatUB(patente);
  const f = p ? FLOTA_REF.find((x) => normPatUB(x.patente) === p) : numero ? FLOTA_REF.find((x) => String(x.numeroUnidad) === String(numero)) : null;
  return fmtUB(f ? f.numeroUnidad : numero, patente || (f ? f.patente : ""));
}
function formatShort(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });
}
function formatMoney(n) {
  return (n || 0).toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
}
function monthLabel(monthKey) {
  const [y, m] = monthKey.split("-");
  const d = new Date(Number(y), Number(m) - 1, 1);
  const label = d.toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}
function getWeekRange(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const toISO = (x) => x.toISOString().slice(0, 10);
  return [toISO(monday), toISO(sunday)];
}

const TIPOS_ALERTA = ["VTV", "Cambio de aceite y filtro", "Cubiertas", "Otro"];
const DIAS_POR_VENCER = 30;
const KM_INTERVALO_ACEITE = 15000;
const KM_INTERVALO_CUBIERTA = 60000;
const LOGO_EMPRESA = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyMDYiIGhlaWdodD0iMTI2IiB2aWV3Qm94PSIwIDAgMjA2IDEyNiI+PHJlY3Qgd2lkdGg9IjIwNiIgaGVpZ2h0PSIxMjYiIHJ4PSIxNCIgZmlsbD0iIzBmMTcyYSIvPjxwYXRoIGQ9Ik00MCA5MiBMNjIgMzQgTDg0IDkyIFoiIGZpbGw9IiNmNTllMGIiLz48dGV4dCB4PSI5OCIgeT0iNzYiIGZvbnQtZmFtaWx5PSJBcmlhbCwgSGVsdmV0aWNhLCBzYW5zLXNlcmlmIiBmb250LXNpemU9IjMwIiBmb250LXdlaWdodD0iNzAwIiBmaWxsPSIjZmZmZmZmIj5UQUxMRVI8L3RleHQ+PC9zdmc+";

function estadoAlerta(fechaVencimiento) {
  if (!fechaVencimiento) return { estado: "sin_fecha", dias: null };
  const hoy = new Date(todayISO() + "T00:00:00");
  const venc = new Date(fechaVencimiento + "T00:00:00");
  const dias = Math.round((venc - hoy) / 86400000);
  if (dias < 0) return { estado: "vencido", dias };
  if (dias <= DIAS_POR_VENCER) return { estado: "por_vencer", dias };
  return { estado: "vigente", dias };
}

// Estado unificado de una alerta: por KM para "Cambio de aceite y filtro", por fecha para el resto.
// Se usa en el cartel de arriba, la pestaña Alertas, la ficha por unidad y el informe.
function estadoAlertaCompleto(a, combustible) {
  if (a.tipo === "Cambio de aceite y filtro") {
    const kmActualAceite = ultimoKmConocido(combustible, a.asociadoA) ?? a.kmProximo;
    if (a.kmUltimo !== null && kmActualAceite !== null && kmActualAceite !== undefined) {
      const kmRest = a.kmUltimo + KM_INTERVALO_ACEITE - kmActualAceite;
      const estado = kmRest <= 0 ? "vencido" : kmRest <= 1000 ? "por_vencer" : "vigente";
      return { estado, kmRest, dias: null };
    }
    return { estado: "sin_fecha", kmRest: null, dias: null };
  }
  if (a.tipo === "Cubiertas" && a.kmProximo !== null && combustible) {
    const kmActualUnidad = ultimoKmConocido(combustible, a.asociadoA);
    if (kmActualUnidad !== null) {
      const kmRest = a.kmProximo - kmActualUnidad;
      const estado = kmRest <= 0 ? "vencido" : kmRest <= 1000 ? "por_vencer" : "vigente";
      return { estado, kmRest, dias: null };
    }
    return { estado: "sin_fecha", kmRest: null, dias: null };
  }
  return estadoAlerta(a.fechaVencimiento);
}

function SectionHeader({ icon: Icon, title, subtitle, color }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <div
        className="flex h-9 w-9 items-center justify-center rounded-md text-white"
        style={{ backgroundColor: color || "#334155" }}
      >
        <Icon size={18} />
      </div>
      <div>
        <h2 className="text-lg font-black uppercase tracking-wide text-slate-900">{title}</h2>
        {subtitle && <p className="text-xs text-slate-700">{subtitle}</p>}
      </div>
    </div>
  );
}

function proximoNumeroArticulo(productos) {
  let max = 999;
  productos.forEach((p) => {
    const n = parseInt(p.numeroArticulo, 10);
    if (!Number.isNaN(n) && n > max) max = n;
  });
  return String(max + 1);
}

function IngresoPanol({ productos, onIngreso, onCambiarPrecio, esAdmin }) {
  const [codigo, setCodigo] = useState("");
  const [encontrado, setEncontrado] = useState(null); // producto reconocido
  const [cantidad, setCantidad] = useState("");
  const [remito, setRemito] = useState("");
  const [precioNuevo, setPrecioNuevo] = useState("");
  const [msg, setMsg] = useState(null); // { ok, texto }
  const codigoRef = useRef(null);
  const cantidadRef = useRef(null);

  const buscar = (crudo) => {
    const c = String(crudo || "").trim().toLowerCase();
    if (!c) return;
    const coincidencias = productos.filter((p) => (p.numeroArticulo || "").trim().toLowerCase() === c);
    if (coincidencias.length === 0) {
      setEncontrado(null);
      setMsg({
        ok: false,
        texto: `El código "${crudo.trim()}" no existe en el pañol. Si es un repuesto nuevo, cargalo más abajo en "Cargar nuevo repuesto".`,
      });
      return;
    }
    if (coincidencias.length > 1) {
      setEncontrado(null);
      setMsg({ ok: false, texto: `El código "${crudo.trim()}" está repetido en ${coincidencias.length} repuestos. Avisale al Administrador.` });
      return;
    }
    setEncontrado(coincidencias[0]);
    setMsg(null);
    setCantidad("");
    setPrecioNuevo("");
    setTimeout(() => cantidadRef.current && cantidadRef.current.focus(), 0);
  };

  const cancelar = () => {
    setEncontrado(null);
    setCantidad("");
    setRemito("");
    setPrecioNuevo("");
    setTimeout(() => codigoRef.current && codigoRef.current.focus(), 0);
  };

  const registrar = () => {
    if (!encontrado) return;
    const cant = Math.floor(Number(cantidad));
    if (!cant || cant <= 0) {
      setMsg({ ok: false, texto: "Poné la cantidad que llegó (un número mayor a 0)." });
      return;
    }
    onIngreso({
      productoId: encontrado.id,
      tipo: "ingreso",
      cantidad: cant,
      fecha: todayISO(),
      patente: "",
      importe: 0,
      accion: "",
      nota: remito.trim() ? `Remito: ${remito.trim()}` : "",
      ordenId: "",
    });
    let extra = "";
    if (esAdmin && precioNuevo.trim()) {
      const precio = parseArNumber(precioNuevo);
      if (precio > 0 && precio !== encontrado.precioUnitario) {
        onCambiarPrecio(encontrado.id, precio);
        extra = ` Precio actualizado a ${formatMoney(precio)}.`;
      }
    }
    setMsg({
      ok: true,
      texto: `✓ Ingreso registrado: +${cant} × ${encontrado.nombre}. Stock: ${encontrado.stock} → ${encontrado.stock + cant}.${extra}`,
    });
    setEncontrado(null);
    setCodigo("");
    setCantidad("");
    setRemito("");
    setPrecioNuevo("");
    setTimeout(() => codigoRef.current && codigoRef.current.focus(), 0);
  };

  return (
    <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm">
      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
        <ArrowDownCircle size={14} /> Ingreso de mercadería (repuesto que ya existe)
      </p>
      <p className="mb-3 text-[11px] text-gray-700">
        Escaneá la etiqueta o escribí el N° de artículo, poné cuánto llegó y registrá. Si el repuesto es nuevo, cargalo más abajo.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="sm:w-72">
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            N° de artículo / código
          </label>
          <input
            ref={codigoRef}
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value);
              if (msg) setMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                buscar(codigo);
                setCodigo("");
              }
            }}
            autoComplete="off"
            placeholder="Escaneá o escribí y apretá Enter"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
      </div>

      {encontrado && (
        <div className="mt-3 rounded-md border border-emerald-300 bg-white p-3">
          <p className="text-xl font-black uppercase leading-tight text-slate-900">
            {encontrado.nombre} <span className="font-mono text-sm font-normal text-gray-600">({encontrado.numeroArticulo})</span>
          </p>
          <p className="text-xs text-gray-700">Stock actual: {encontrado.stock}</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">Cantidad que llegó *</label>
              <input
                ref={cantidadRef}
                type="number"
                min="1"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    registrar();
                  }
                }}
                placeholder="Ej: 10"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">N° de remito (opcional)</label>
              <input
                value={remito}
                onChange={(e) => setRemito(e.target.value)}
                placeholder="Ej: 0001-00123"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
            {esAdmin && (
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  Precio nuevo (opcional)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={precioNuevo}
                  onChange={(e) => setPrecioNuevo(e.target.value)}
                  placeholder={`Actual: ${formatMoney(encontrado.precioUnitario)}`}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
            )}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={registrar}
                className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-bold uppercase tracking-wide text-white transition hover:bg-emerald-700"
              >
                Registrar ingreso
              </button>
              <button
                type="button"
                onClick={cancelar}
                className="rounded-md bg-gray-100 px-3 py-2 text-xs font-bold uppercase text-gray-700 hover:bg-gray-200"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {msg && (
        <p className={`mt-2 text-xs font-semibold ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.texto}</p>
      )}
    </div>
  );
}

function ProductForm({ onAdd, productos, esAdmin }) {
  const [nombre, setNombre] = useState("");
  const [numeroArticulo, setNumeroArticulo] = useState(() => proximoNumeroArticulo(productos));
  const [stock, setStock] = useState("");
  const [precio, setPrecio] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setNumeroArticulo(proximoNumeroArticulo(productos));
  }, [productos.length]);

  const submit = () => {
    const trimmed = nombre.trim();
    if (!trimmed) {
      setError("Falta el nombre del repuesto — es el único campo obligatorio.");
      return;
    }
    setError("");
    onAdd({
      nombre: trimmed,
      numeroArticulo: numeroArticulo.trim(),
      stock: Number(stock) || 0,
      precioUnitario: parseArNumber(precio),
    });
    setNombre("");
    setStock("");
    setPrecio("");
  };

  return (
    <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
        Cargar nuevo repuesto
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Nombre del repuesto *
          </label>
          <input
            value={nombre}
            onChange={(e) => {
              setNombre(e.target.value);
              if (error) setError("");
            }}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            placeholder="Ej: Pastillas de freno delanteras"
            className={`w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
              error ? "border-red-400 focus:ring-red-200" : "border-slate-300 focus:border-slate-500 focus:ring-slate-300"
            }`}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            N° de artículo (sugerido, editable)
          </label>
          <input
            value={numeroArticulo}
            onChange={(e) => setNumeroArticulo(e.target.value)}
            placeholder="Opcional"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Stock inicial
          </label>
          <input
            type="number"
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            placeholder="0"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
        {esAdmin && (
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Precio unitario
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={precio}
              onChange={(e) => setPrecio(e.target.value)}
              placeholder="Ej: 65.000"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={submit}
        className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
      >
        <Plus size={16} /> Agregar repuesto
      </button>
      {error && <p className="mt-2 text-xs font-semibold text-red-600">{error}</p>}
    </div>
  );
}

function parseLineaConteo(line) {
  if (!line.trim()) return null;
  let nombre = null,
    numero = "",
    conteoRaw = "",
    precioRaw = "";
  if (line.includes("\t")) {
    const cols = line.split("\t").map((p) => p.trim());
    if (cols.length >= 6) {
      // formato de la tabla completa: Nombre | N° Art. | Stock sistema | Conteo | Precio | Total
      nombre = cols[0];
      numero = cols[1];
      conteoRaw = cols[3];
      precioRaw = cols[4];
    } else if (cols.length === 4) {
      // formato: Nombre | N° Art. | Conteo | Precio
      nombre = cols[0];
      numero = cols[1];
      conteoRaw = cols[2];
      precioRaw = cols[3];
    } else if (cols.length === 3) {
      nombre = cols[0];
      numero = cols[1];
      conteoRaw = cols[2];
    } else if (cols.length === 2) {
      numero = cols[0];
      conteoRaw = cols[1];
    } else {
      return null;
    }
  } else {
    const cleaned = line.split(/\s{2,}/).map((p) => p.trim()).filter((p) => p !== "");
    if (cleaned.length === 2) {
      numero = cleaned[0];
      conteoRaw = cleaned[1];
    } else if (cleaned.length === 3) {
      nombre = cleaned[0];
      numero = cleaned[1];
      conteoRaw = cleaned[2];
    } else if (cleaned.length >= 4) {
      nombre = cleaned[0];
      numero = cleaned[1];
      conteoRaw = cleaned[2];
      precioRaw = cleaned[3];
    } else {
      return null;
    }
  }
  if (!nombre && !numero) return null;
  const conteo = /^_*$/.test(conteoRaw) || conteoRaw === "" ? null : parseArNumber(conteoRaw);
  const precio = /^_*$/.test(precioRaw) || precioRaw === "" ? null : parseArNumber(precioRaw);
  return {
    nombre: nombre || null,
    numero: numero || null,
    conteo: conteo === null || Number.isNaN(conteo) ? null : conteo,
    precio: precio === null || Number.isNaN(precio) ? null : precio,
  };
}

function CargaMasivaConteo({ productos, onAplicar, esAdmin }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [tipoPrecio, setTipoPrecio] = useState("unitario"); // 'unitario' | 'total'
  const [resultado, setResultado] = useState(null);

  const aplicar = () => {
    const lineas = texto.split("\n").map(parseLineaConteo).filter(Boolean);
    const actualizados = [];
    const creados = [];
    const sinConteo = [];
    const sinNumeroYaCreados = new Set();
    const numerosUsadosEnBatch = new Set(
      productos.map((p) => p.numeroArticulo.trim().toLowerCase()).filter(Boolean)
    );
    const duplicados = [];
    let contadorSinNumero = 1;

    lineas.forEach(({ nombre, numero, conteo, precio: precioBruto }) => {
      if (conteo === null) {
        sinConteo.push(nombre || numero || "(sin datos)");
        return;
      }
      const precio = esAdmin
        ? precioBruto !== null && tipoPrecio === "total" && conteo > 0
          ? precioBruto / conteo
          : precioBruto
        : null;
      const numeroKey = numero ? numero.trim().toLowerCase() : "";
      const prod = numero
        ? productos.find((p) => p.numeroArticulo.trim().toLowerCase() === numeroKey)
        : null;

      if (prod) {
        actualizados.push({
          id: prod.id,
          nombre: prod.nombre,
          stockAnterior: prod.stock,
          conteo,
          precio: precio !== null ? precio : prod.precioUnitario,
        });
        return;
      }
      if (!nombre) {
        // no existe y no tengo nombre para crearlo
        sinNumeroYaCreados.add(numero);
        return;
      }
      // Repuesto nuevo: reviso que el numero no este duplicado dentro de este mismo pegado
      let numeroFinal = numero;
      if (!numeroFinal) {
        numeroFinal = `S/N-${contadorSinNumero++}`;
      } else if (numerosUsadosEnBatch.has(numeroKey)) {
        duplicados.push({ nombre, numero });
        return;
      }
      numerosUsadosEnBatch.add(numeroFinal.trim().toLowerCase());
      creados.push({
        nombre,
        numeroArticulo: numeroFinal,
        stock: conteo,
        precioUnitario: precio !== null ? precio : 0,
      });
    });

    onAplicar({ actualizados, creados });
    setResultado({
      actualizados,
      creados,
      sinConteo,
      duplicados,
      sinNumeroYaCreados: Array.from(sinNumeroYaCreados),
    });
  };

  if (!abierto) {
    return (
      <button
        onClick={() => setAbierto(true)}
        className="no-print mb-4 flex items-center gap-1.5 rounded-md bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-700 ring-1 ring-inset ring-slate-300 transition hover:bg-gray-50"
      >
        <ClipboardPaste size={14} /> Carga masiva de conteo físico
      </button>
    );
  }

  return (
    <div className="no-print mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Carga masiva de conteo físico
        </p>
        <button
          onClick={() => {
            setAbierto(false);
            setResultado(null);
            setTexto("");
          }}
          className="rounded p-1 text-gray-600 hover:bg-gray-100 hover:text-gray-600"
        >
          <X size={16} />
        </button>
      </div>
      <p className="mb-2 text-xs text-gray-700">
        Pegá una línea por repuesto, separando las columnas con <b>tabulación</b> (copiando y pegando desde
        Excel). Dos formatos posibles:
      </p>
      <ul className="mb-2 list-disc pl-4 text-xs text-gray-700">
        <li>Repuesto ya cargado: <b>N° de artículo</b> + <b>conteo físico</b> (2 columnas).</li>
        <li>Repuesto nuevo: <b>Nombre</b> + <b>N° de artículo</b> + <b>conteo físico</b> (3 columnas, precio en $0).</li>
        {esAdmin && <li>Repuesto nuevo con precio: <b>Nombre</b> + <b>N° de artículo</b> + <b>conteo físico</b> + <b>precio</b> (4 columnas).</li>}
      </ul>

      {esAdmin && <div className="mb-2">
        <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
          La 4ta columna (precio) que voy a pegar es:
        </label>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setTipoPrecio("unitario")}
            className={`rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
              tipoPrecio === "unitario" ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            Precio unitario
          </button>
          <button
            type="button"
            onClick={() => setTipoPrecio("total")}
            className={`rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
              tipoPrecio === "total" ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            Total de esa cantidad (se divide por el conteo)
          </button>
        </div>
      </div>}

      <textarea
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder={"Correa poli V\t001\t18\t30000\nPastillas de freno\t002\t18\t50000"}
        rows={6}
        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
      />
      <button
        type="button"
        onClick={aplicar}
        className="mt-2 flex items-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
      >
        <Check size={16} /> Aplicar conteo
      </button>

      {resultado && (
        <div className="mt-3 rounded-md border border-gray-200 bg-gray-50 p-3 text-xs">
          {resultado.actualizados.length > 0 && (
            <>
              <p className="mb-1 font-semibold text-emerald-700">
                {resultado.actualizados.length} repuesto{resultado.actualizados.length === 1 ? "" : "s"}{" "}
                actualizado{resultado.actualizados.length === 1 ? "" : "s"}.
              </p>
              <ul className="mb-2 space-y-0.5 text-gray-600">
                {resultado.actualizados.map((a) => (
                  <li key={a.id}>
                    {a.nombre}: {a.stockAnterior} → <b>{a.conteo}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
          {resultado.creados.length > 0 && (
            <>
              <p className="mb-1 font-semibold text-sky-700">
                {resultado.creados.length} repuesto{resultado.creados.length === 1 ? "" : "s"} nuevo
                {resultado.creados.length === 1 ? "" : "s"} creado{resultado.creados.length === 1 ? "" : "s"}{" "}
                (precio en $0, completalo en la lista).
              </p>
              <ul className="mb-2 space-y-0.5 text-gray-600">
                {resultado.creados.map((c) => (
                  <li key={c.numeroArticulo}>
                    {c.nombre} ({c.numeroArticulo}): stock {c.stock}
                  </li>
                ))}
              </ul>
            </>
          )}
          {resultado.sinConteo && resultado.sinConteo.length > 0 && (
            <p className="mb-1 text-amber-700">
              <b>Sin conteo cargado (se salteó):</b> {resultado.sinConteo.join(", ")}
            </p>
          )}
          {resultado.duplicados && resultado.duplicados.length > 0 && (
            <p className="mb-1 text-red-600">
              <b>N° de artículo repetido dentro de la lista (se salteó, corregí el número y volvé a pegar):</b>{" "}
              {resultado.duplicados.map((d) => `${d.nombre} (${d.numero})`).join(", ")}
            </p>
          )}
          {resultado.sinNumeroYaCreados && resultado.sinNumeroYaCreados.length > 0 && (
            <p className="text-red-600">
              N° de artículo no encontrado y sin nombre para crearlo: {resultado.sinNumeroYaCreados.join(", ")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}


// ------------------------------------------------------------
// ETIQUETAS DEL PAÑOL (código de barras Code 128 con el N° de artículo, para la lectora)
// ------------------------------------------------------------
const CODE128_ANCHOS = ["212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313", "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111", "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141", "114131", "311141", "411131", "211412", "211214", "211232", "2331112"];

function code128Barras(texto) {
  const t = String(texto || "");
  if (!t) return [];
  const soloDigitos = /^\d+$/.test(t) && t.length % 2 === 0;
  const vals = [];
  if (soloDigitos) {
    vals.push(105);
    for (let i = 0; i < t.length; i += 2) vals.push(parseInt(t.substr(i, 2), 10));
  } else {
    vals.push(104);
    for (const ch of t) {
      const c = ch.charCodeAt(0);
      vals.push(c >= 32 && c <= 126 ? c - 32 : 0);
    }
  }
  let suma = vals[0];
  for (let i = 1; i < vals.length; i++) suma += vals[i] * i;
  vals.push(suma % 103);
  vals.push(106);
  return vals.flatMap((v) => CODE128_ANCHOS[v].split("").map(Number)); // anchos alternados: barra, espacio, barra...
}

function partirEnLineas(texto, maxChars, maxLineas) {
  const lineas = [""];
  String(texto || "").toUpperCase().split(/\s+/).filter(Boolean).forEach((w) => {
    const cand = (lineas[lineas.length - 1] + " " + w).trim();
    if (cand.length <= maxChars || !lineas[lineas.length - 1]) lineas[lineas.length - 1] = cand;
    else lineas.push(w);
  });
  if (lineas.length > maxLineas) {
    const rec = lineas.slice(0, maxLineas);
    rec[maxLineas - 1] = rec[maxLineas - 1].slice(0, Math.max(0, maxChars - 1)).trim() + "…";
    return rec;
  }
  return lineas;
}

// una etiqueta de 100 x 50 mm (SVG en milímetros)
function EtiquetaSvg({ numero, nombre, ubicacion }) {
  const anchos = code128Barras(numero);
  const modulos = anchos.reduce((a, b) => a + b, 0);
  const mm = Math.max(0.25, Math.min(0.5, Math.floor((86 / modulos) / 0.125) * 0.125));
  const ancho = modulos * mm;
  const x0 = (100 - ancho) / 2;
  let x = x0;
  const barras = [];
  anchos.forEach((w, i) => {
    if (i % 2 === 0) barras.push(<rect key={i} x={x} y={36} width={w * mm} height={9} fill="#000" />);
    x += w * mm;
  });
  const lineas = partirEnLineas(nombre, 44, 2);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 100 50" style={{ background: "#fff", display: "block" }}>
      <rect x="0.8" y="0.8" width="98.4" height="48.4" rx="2" fill="#fff" stroke="#000" strokeWidth="0.3" />
      <text x="4" y="6.5" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="3.2" fill="#000">PAÑOL / TALLER</text>
      <text x="96" y="6.5" textAnchor="end" fontFamily="Arial, Helvetica, sans-serif" fontSize="2.6" fill="#000">N° de artículo</text>
      <text x="4" y="21" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize={String(numero).length > 6 ? 11 : 14} fill="#000">{numero}</text>
      <text x="96" y="12.5" textAnchor="end" fontFamily="Arial, Helvetica, sans-serif" fontSize="2.6" fill="#000">Ubicación</text>
      <rect x="62" y="13.6" width="34" height="8.6" fill="none" stroke="#000" strokeWidth="0.3" />
      {ubicacion ? <text x="79" y="20" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="5" fill="#000">{ubicacion}</text> : null}
      {lineas.map((l, i) => (
        <text key={i} x="4" y={28.2 + i * 4.2} fontFamily="Arial, Helvetica, sans-serif" fontWeight="700" fontSize="3.6" fill="#000">{l}</text>
      ))}
      {barras}
      <text x="50" y="48.2" textAnchor="middle" fontFamily="Arial, Helvetica, sans-serif" fontSize="2.6" fill="#000">{numero}</text>
    </svg>
  );
}

function ConsultaEscaneo({ productos }) {
  const [texto, setTexto] = useState("");
  const [res, setRes] = useState(null); // { ok, prod?, texto? }
  const ref = useRef(null);
  const buscar = (crudo) => {
    const c = String(crudo || "").trim().toLowerCase();
    if (!c) return;
    const co = productos.filter((p) => (p.numeroArticulo || "").trim().toLowerCase() === c);
    if (co.length === 0) setRes({ ok: false, texto: `El código "${String(crudo).trim()}" no existe en el pañol.` });
    else if (co.length > 1) setRes({ ok: false, texto: `El código "${String(crudo).trim()}" está repetido en ${co.length} repuestos.` });
    else setRes({ ok: true, prod: co[0] });
  };
  return (
    <div className="no-print mb-4 rounded-lg border border-slate-200 bg-white p-3">
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">¿Qué repuesto es? (consulta con la lectora)</p>
      <input
        ref={ref}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            buscar(texto);
            setTexto("");
            if (ref.current) ref.current.focus();
          }
        }}
        autoComplete="off"
        placeholder="Hacé clic acá y pasá la lectora por la etiqueta (o escribí el N° y Enter)"
        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
      />
      {res && res.ok && (
        <div className="mt-2 rounded-lg border-2 border-emerald-500 bg-emerald-50 p-3">
          <p className="text-2xl font-black uppercase leading-tight text-slate-900">{res.prod.nombre}</p>
          <p className="mt-1 text-sm text-slate-700">
            N° de artículo <b className="font-mono text-base">{res.prod.numeroArticulo}</b> · Stock: <b>{res.prod.stock}</b> · Precio unitario: <b>{formatMoney(res.prod.precioUnitario)}</b>
            {res.prod.ubicacion ? <> · Ubicación: <b>{res.prod.ubicacion}</b></> : null}
          </p>
        </div>
      )}
      {res && !res.ok && <p className="mt-2 text-sm font-semibold text-red-600">{res.texto}</p>}
    </div>
  );
}

function EtiquetasPanol({ productos }) {
  const [numero, setNumero] = useState("");
  const [vista, setVista] = useState(null); // null | { items: [productos] }
  const lista = useMemo(() => [...productos].filter((p) => (p.numeroArticulo || "").trim()).sort((a, b) => String(a.numeroArticulo).localeCompare(String(b.numeroArticulo), undefined, { numeric: true })), [productos]);
  const encontrado = lista.find((p) => String(p.numeroArticulo).trim() === numero.trim());
  const abrir = (items) => items.length && setVista({ items });
  useEffect(() => {
    if (!vista) return undefined;
    document.body.classList.add("etq-print");
    return () => document.body.classList.remove("etq-print");
  }, [vista]);

  return (
    <div className="no-print mb-4 rounded-lg border border-slate-200 bg-white p-3">
      <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">Etiquetas con código de barras (100 x 50 mm)</p>
      <p className="mb-2 text-xs text-gray-600">Cada etiqueta lleva el N° de artículo y el nombre del repuesto cargado en el pañol; el código de barras lee ese mismo N° con la lectora. Las cubiertas no llevan etiqueta.</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={numero}
          onChange={(e) => setNumero(e.target.value)}
          placeholder="N° de artículo (ej. 1019)"
          className="w-52 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
        />
        <button onClick={() => encontrado && abrir([encontrado])} disabled={!encontrado} className="flex items-center gap-1.5 rounded-md bg-slate-700 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
          <Printer size={14} /> Ver / imprimir esta etiqueta
        </button>
        <button onClick={() => abrir(lista)} disabled={!lista.length} className="flex items-center gap-1.5 rounded-md bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 disabled:opacity-40">
          <Printer size={14} /> Todas las etiquetas ({lista.length})
        </button>
        {numero.trim() && !encontrado && <span className="text-xs font-semibold text-red-600">No hay un repuesto con ese N° de artículo.</span>}
        {encontrado && <span className="text-xs text-gray-700">{encontrado.nombre}</span>}
      </div>
      {/* Se dibuja directo en <body>: dentro del bloque .no-print del Pañol, la regla de impresión
          de esa sección la ocultaba y las etiquetas salían en blanco. */}
      {vista && createPortal(
        <div className="etq-overlay fixed inset-0 z-[100] overflow-auto bg-slate-100 p-4">
          <style>{"@media print { @page { size: 100mm 50mm; margin: 0 } body.etq-print *:not(.etq-overlay):not(.etq-overlay *):not(:has(.etq-overlay)) { display: none !important } .etq-overlay { position: absolute !important; left: 0 !important; top: 0 !important; width: 100mm !important; height: auto !important; overflow: visible !important; background: #fff !important; padding: 0 !important } .etq-lista { display: block !important } .etq-aviso { display: none !important } .etq-hoja { margin: 0 !important; width: 100mm; height: 50mm; overflow: hidden; box-shadow: none !important; break-after: page; page-break-after: always } .etq-hoja:last-child { break-after: auto; page-break-after: auto } }"}</style>
          <div className="etq-aviso mb-3 flex flex-wrap items-center gap-2">
            <button onClick={() => window.print()} className="flex items-center gap-1.5 rounded-md bg-slate-800 px-4 py-2 text-sm font-bold uppercase tracking-wide text-white hover:bg-slate-900"><Printer size={16} /> Imprimir {vista.items.length} etiqueta{vista.items.length === 1 ? "" : "s"}</button>
            <button onClick={() => setVista(null)} className="rounded-md bg-white px-4 py-2 text-sm font-bold uppercase tracking-wide text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50">Volver</button>
            <span className="text-xs text-gray-700">En la ventana de impresión elegí tu impresora de etiquetas, tamaño 100 x 50 mm, márgenes en "Ninguno" y escala 100%.</span>
          </div>
          <div className="etq-lista flex flex-wrap gap-3">
            {vista.items.map((p) => (
              <div key={p.id} className="etq-hoja shadow">
                <EtiquetaSvg numero={String(p.numeroArticulo).trim()} nombre={p.nombre} ubicacion={p.ubicacion || ""} />
              </div>
            ))}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function StockTable({ productos, onRemove, onEditarPrecio, onAjustarStock, puedeEliminar, esAdmin }) {
  const [query, setQuery] = useState("");
  // Ajuste de stock por diferencias de inventario (solo Administrador)
  const [editandoStockId, setEditandoStockId] = useState(null);
  const [stockEdit, setStockEdit] = useState("");
  const empezarEdicionStock = (p) => {
    setEditandoStockId(p.id);
    setStockEdit(String(p.stock));
  };
  const guardarStock = (p) => {
    const nuevo = Number(String(stockEdit).trim().replace(",", "."));
    if (!String(stockEdit).trim() || !Number.isFinite(nuevo) || nuevo < 0) return;
    if (nuevo !== p.stock && onAjustarStock) onAjustarStock(p.id, nuevo);
    setEditandoStockId(null);
  };
  const [editandoPrecioId, setEditandoPrecioId] = useState(null);
  const [precioEdit, setPrecioEdit] = useState("");

  const empezarEdicionPrecio = (p) => {
    setEditandoPrecioId(p.id);
    setPrecioEdit(String(p.precioUnitario).replace(".", ","));
  };
  const cancelarEdicionPrecio = () => setEditandoPrecioId(null);
  const guardarPrecio = (p) => {
    if (!/\d/.test(precioEdit)) return; // sin ningún número no se guarda
    const nuevo = parseArNumber(precioEdit);
    if (Number.isNaN(nuevo) || nuevo < 0) return;
    onEditarPrecio(p.id, nuevo);
    setEditandoPrecioId(null);
  };
  const filtered = productos
    .filter(
      (p) =>
        p.nombre.toLowerCase().includes(query.toLowerCase()) ||
        p.numeroArticulo.toLowerCase().includes(query.toLowerCase())
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));

  return (
    <div>
      <div className="mb-3 flex items-center gap-2 no-print">
        <Search size={14} className="text-gray-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar repuesto por nombre o N° de artículo..."
          className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          No hay repuestos que coincidan. Cargá el primero arriba.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <th className="px-3 py-2">Repuesto</th>
                <th className="px-3 py-2">N° Artículo</th>
                <th className="px-3 py-2 text-right">Stock (sistema)</th>
                <th className="px-3 py-2 text-right">Conteo físico</th>
                {esAdmin && <th className="px-3 py-2 text-right">Precio unit.</th>}
                {esAdmin && <th className="px-3 py-2 text-right">Total en $</th>}
                <th className="px-3 py-2 no-print"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id} className="border-b border-gray-100 last:border-0">
                  <td className="px-3 py-2 font-semibold text-slate-900">{p.nombre}</td>
                  <td className="px-3 py-2 font-mono text-xs text-gray-700">{p.numeroArticulo || "—"}</td>
                  <td
                    className={`px-3 py-2 text-right font-bold ${
                      p.stock <= 0 ? "text-red-600" : "text-slate-900"
                    }`}
                  >
                    {esAdmin && onAjustarStock && editandoStockId === p.id ? (
                      <div className="no-print flex items-center justify-end gap-1">
                        <input
                          autoFocus
                          type="text"
                          inputMode="decimal"
                          value={stockEdit}
                          onChange={(e) => setStockEdit(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") guardarStock(p);
                            if (e.key === "Escape") setEditandoStockId(null);
                          }}
                          className="w-20 rounded border border-slate-300 bg-white px-1.5 py-1 text-right text-sm font-bold text-slate-900 focus:border-slate-500 focus:outline-none"
                        />
                        <button onClick={() => guardarStock(p)} className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900" title="Guardar stock">
                          <Check size={14} />
                        </button>
                        <button onClick={() => setEditandoStockId(null)} className="rounded bg-gray-100 p-1 text-gray-700 hover:bg-gray-200" title="Cancelar">
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        {p.stock}
                        {esAdmin && onAjustarStock && (
                          <button
                            onClick={() => empezarEdicionStock(p)}
                            className="no-print rounded p-1 text-gray-500 transition hover:bg-slate-100 hover:text-slate-800"
                            title="Ajustar stock (diferencia de inventario)"
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right text-gray-700">______</td>
                  {esAdmin && (
                    <td className="px-3 py-2 text-right text-gray-600">
                      {editandoPrecioId === p.id ? (
                        <div className="no-print flex items-center justify-end gap-1">
                          <input
                            autoFocus
                            type="text"
                            inputMode="decimal"
                            value={precioEdit}
                            onChange={(e) => setPrecioEdit(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") guardarPrecio(p);
                              if (e.key === "Escape") cancelarEdicionPrecio();
                            }}
                            className="w-28 rounded border border-slate-300 bg-white px-1.5 py-1 text-right text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                          />
                          <button
                            onClick={() => guardarPrecio(p)}
                            className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900"
                            title="Guardar precio"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            onClick={cancelarEdicionPrecio}
                            className="rounded bg-gray-100 p-1 text-gray-700 hover:bg-gray-200"
                            title="Cancelar"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          {formatMoney(p.precioUnitario)}
                          <button
                            onClick={() => empezarEdicionPrecio(p)}
                            className="no-print rounded p-1 text-gray-500 transition hover:bg-slate-100 hover:text-slate-800"
                            title="Editar precio"
                          >
                            <Pencil size={13} />
                          </button>
                        </span>
                      )}
                    </td>
                  )}
                  {esAdmin && (
                    <td className="px-3 py-2 text-right font-semibold text-slate-900">
                      {formatMoney(p.stock * p.precioUnitario)}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right no-print">
                    {puedeEliminar && (
                      <button
                        onClick={() => onRemove(p.id)}
                        className="rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600"
                        title="Eliminar repuesto"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function MovementForm({ productos, ordenes, onSubmit, esAdmin, onCerrarOrden }) {
  const MAX_REPUESTOS = 10;
  const filaVacia = () => ({ productoId: "", cantidad: "1", importe: "", accion: "" });

  const [tipo, setTipo] = useState("egreso");
  const [filas, setFilas] = useState([filaVacia()]);
  const [patente, setPatente] = useState("");
  const [fecha, setFecha] = useState(todayISO());
  const [observacion, setObservacion] = useState("");
  const [ordenId, setOrdenId] = useState("");
  const [ordenParaCerrarId, setOrdenParaCerrarId] = useState(null);
  const [notaCierreRapido, setNotaCierreRapido] = useState("");
  const [horasHombreRapido, setHorasHombreRapido] = useState("");
  const [ordenCerradaOk, setOrdenCerradaOk] = useState(false);
  const [intentoSinTipo, setIntentoSinTipo] = useState(false);
  const [escaneoTexto, setEscaneoTexto] = useState("");
  const [escaneoMsg, setEscaneoMsg] = useState(null); // { ok: boolean, texto: string }
  const escaneoRef = useRef(null);

  const ordenesAbiertasPatente = ordenes.filter(
    (o) => o.estado === "abierta" && (!patente.trim() || o.patente === patente.trim().toUpperCase())
  );

  useEffect(() => {
    if (ordenId && !ordenesAbiertasPatente.find((o) => o.id === ordenId)) setOrdenId("");
  }, [patente]);

  const productosOrdenados = [...productos].sort((a, b) =>
    a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" })
  );

  const actualizarFila = (idx, campo, valor) => {
    if (campo === "accion") setIntentoSinTipo(false);
    setFilas((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const filaActualizada = { ...f, [campo]: valor };
        if (tipo === "egreso" && (campo === "productoId" || campo === "cantidad")) {
          const prod = productos.find((p) => p.id === filaActualizada.productoId);
          if (prod) {
            const cant = Number(filaActualizada.cantidad) || 0;
            filaActualizada.importe = String(prod.precioUnitario * cant);
          }
        }
        return filaActualizada;
      })
    );
  };
  // Escaneo con lectora: el código es el N° de artículo. Completa solo el repuesto en la lista.
  // Si el repuesto ya está en la lista, suma 1 a la cantidad. No cambia la carga manual.
  const procesarEscaneo = (codigoCrudo) => {
    const codigo = String(codigoCrudo || "").trim().toLowerCase();
    if (!codigo) return;
    const coincidencias = productos.filter((p) => (p.numeroArticulo || "").trim().toLowerCase() === codigo);
    if (coincidencias.length === 0) {
      setEscaneoMsg({ ok: false, texto: `El código "${codigoCrudo.trim()}" no existe en el pañol.` });
      return;
    }
    if (coincidencias.length > 1) {
      setEscaneoMsg({
        ok: false,
        texto: `El código "${codigoCrudo.trim()}" está repetido en ${coincidencias.length} repuestos. Elegilo a mano.`,
      });
      return;
    }
    const prod = coincidencias[0];
    const idxExistente = filas.findIndex((f) => f.productoId === prod.id);
    const idxVacio = filas.findIndex((f) => !f.productoId);
    if (idxExistente === -1 && idxVacio === -1 && filas.length >= MAX_REPUESTOS) {
      setEscaneoMsg({ ok: false, texto: `Ya tenés ${MAX_REPUESTOS} repuestos en la lista. Registrá este movimiento y seguí con otro.` });
      return;
    }
    const conImporte = (f) => {
      if (tipo === "egreso") {
        const cant = Number(f.cantidad) || 0;
        return { ...f, importe: String(prod.precioUnitario * cant) };
      }
      return f;
    };
    if (idxExistente !== -1) {
      setFilas((prev) =>
        prev.map((f, i) => (i === idxExistente ? conImporte({ ...f, cantidad: String((Number(f.cantidad) || 0) + 1) }) : f))
      );
    } else if (idxVacio !== -1) {
      setFilas((prev) => prev.map((f, i) => (i === idxVacio ? conImporte({ ...f, productoId: prod.id, cantidad: "1" }) : f)));
    } else {
      setFilas((prev) => [...prev, conImporte({ ...filaVacia(), productoId: prod.id, cantidad: "1" })]);
    }
    setEscaneoMsg({ ok: true, texto: `✓ ${prod.nombre} (${prod.numeroArticulo}) — stock: ${prod.stock}` });
  };

  const agregarFila = () => {
    if (filas.length >= MAX_REPUESTOS) return;
    setFilas((prev) => [...prev, filaVacia()]);
  };
  const quitarFila = (idx) => {
    setFilas((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const submit = () => {
    if (tipo === "egreso" && !patente.trim()) return;
    const filasValidas = filas.filter((f) => f.productoId && Number(f.cantidad) > 0);
    if (filasValidas.length === 0) return;
    if (tipo === "egreso" && filasValidas.some((f) => !f.accion)) {
      setIntentoSinTipo(true);
      return;
    }
    setIntentoSinTipo(false);

    filasValidas.forEach((f) => {
      onSubmit({
        productoId: f.productoId,
        tipo,
        cantidad: Number(f.cantidad) || 0,
        fecha,
        patente: tipo === "egreso" ? patente.trim().toUpperCase() : "",
        importe: tipo === "egreso" ? parseArNumber(f.importe) : 0,
        accion: tipo === "egreso" ? f.accion : "",
        nota: observacion.trim(),
        ordenId: tipo === "egreso" ? ordenId : "",
      });
    });

    setOrdenCerradaOk(false);
    setNotaCierreRapido("");
    setHorasHombreRapido("");
    setOrdenParaCerrarId(tipo === "egreso" && ordenId ? ordenId : null);

    setFilas([filaVacia()]);
    setPatente("");
    setObservacion("");
    setOrdenId("");
  };

  const ordenParaCerrar = ordenParaCerrarId ? ordenes.find((o) => o.id === ordenParaCerrarId) : null;

  return (
    <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
        Registrar movimiento
      </p>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white">
          <ArrowUpCircle size={14} /> Egreso de repuestos
        </span>
        <span className="text-[11px] text-gray-700">
          Los ingresos de mercadería se cargan en la pestaña <b>Pañol</b>.
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Fecha
          </label>
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            disabled={!esAdmin}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-700"
          />
        </div>

        {tipo === "egreso" && (
          <>
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <Truck size={11} /> Unidad (patente) *
              </label>
              <input
                value={patente}
                onChange={(e) => setPatente(e.target.value)}
                placeholder="Ej: AB123CD"
                list="flota-patentes"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>

            <div className="lg:col-span-2">
              <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <FileText size={11} /> Orden de trabajo
              </label>
              <select
                value={ordenId}
                onChange={(e) => setOrdenId(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                <option value="">Sin orden asociada</option>
                {ordenesAbiertasPatente.map((o) => (
                  <option key={o.id} value={o.id}>
                    {patUB(o.patente)} — {o.motivo || "sin motivo"} ({formatShort(o.fechaApertura)})
                  </option>
                ))}
              </select>
              {ordenId && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Si estos repuestos ya se cargaron al abrir la orden, no los repitas acá — se descontarían del
                  stock dos veces.
                </p>
              )}
            </div>
          </>
        )}

        <div className={tipo === "egreso" ? "lg:col-span-4" : "lg:col-span-3"}>
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Observación
          </label>
          <input
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
            placeholder="Opcional — se aplica a todos los repuestos de este movimiento"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
      </div>

      <div className="mt-4 border-t border-gray-100 pt-3">
        <div className="mb-3 rounded-md border border-dashed border-slate-300 bg-slate-50 p-2.5">
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Escanear repuesto (opcional)
          </label>
          <input
            ref={escaneoRef}
            value={escaneoTexto}
            onChange={(e) => {
              setEscaneoTexto(e.target.value);
              if (escaneoMsg) setEscaneoMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                procesarEscaneo(escaneoTexto);
                setEscaneoTexto("");
                if (escaneoRef.current) escaneoRef.current.focus();
              }
            }}
            autoComplete="off"
            placeholder="Hacé clic acá y pasá la lectora por la etiqueta"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          {escaneoMsg && (
            <p className={`mt-1 ${escaneoMsg.ok ? "text-base font-black text-emerald-700" : "text-xs font-semibold text-red-600"}`}>
              {escaneoMsg.texto}
            </p>
          )}
          <p className="mt-1 text-[10px] text-gray-600">
            Cada pasada de la lectora completa el repuesto; si lo pasás de nuevo, suma 1 a la cantidad. La carga manual de abajo sigue igual.
          </p>
        </div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Repuestos (hasta {MAX_REPUESTOS})
          </p>
          {filas.length < MAX_REPUESTOS && (
            <button
              type="button"
              onClick={agregarFila}
              className="flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-slate-600 hover:text-slate-900"
            >
              <Plus size={13} /> Agregar repuesto
            </button>
          )}
        </div>

        <div className="space-y-2">
          {filas.map((fila, idx) => (
            <div key={idx} className="grid grid-cols-12 items-center gap-2">
              <select
                value={fila.productoId}
                onChange={(e) => actualizarFila(idx, "productoId", e.target.value)}
                className={tipo === "egreso" ? "col-span-5 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300" : "col-span-8 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"}
              >
                <option value="">
                  {productos.length === 0 ? "Cargá un repuesto primero" : "Elegir repuesto"}
                </option>
                {productosOrdenados.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre} {p.numeroArticulo ? `(${p.numeroArticulo})` : ""} — stock: {p.stock}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={fila.cantidad}
                onChange={(e) => actualizarFila(idx, "cantidad", e.target.value)}
                placeholder="Cant."
                className="col-span-2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"
              />

              {tipo === "egreso" && (
                <>
                  {esAdmin && (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={fila.importe}
                      onChange={(e) => actualizarFila(idx, "importe", e.target.value)}
                      placeholder="Importe"
                      className="col-span-2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"
                    />
                  )}
                  <div className={esAdmin ? "col-span-2 flex gap-1" : "col-span-4 flex gap-1"}>
                    <button
                      type="button"
                      onClick={() => actualizarFila(idx, "accion", "preventiva")}
                      className={`flex-1 rounded px-1.5 py-1.5 text-[10px] font-bold uppercase tracking-wide transition ${
                        fila.accion === "preventiva"
                          ? "bg-slate-900 text-white"
                          : intentoSinTipo && !fila.accion
                          ? "bg-red-100 text-red-700 ring-1 ring-red-400"
                          : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                      }`}
                    >
                      Prev.
                    </button>
                    <button
                      type="button"
                      onClick={() => actualizarFila(idx, "accion", "correctiva")}
                      className={`flex-1 rounded px-1.5 py-1.5 text-[10px] font-bold uppercase tracking-wide transition ${
                        fila.accion === "correctiva"
                          ? "bg-slate-900 text-white"
                          : intentoSinTipo && !fila.accion
                          ? "bg-red-100 text-red-700 ring-1 ring-red-400"
                          : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                      }`}
                    >
                      Correc.
                    </button>
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => quitarFila(idx)}
                disabled={filas.length === 1}
                className="col-span-1 flex items-center justify-center rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                title="Quitar fila"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={submit}
        disabled={productos.length === 0}
        className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus size={16} /> Registrar {tipo === "ingreso" ? "ingreso" : "egreso"}
      </button>

      {intentoSinTipo && (
        <p className="mt-2 text-xs font-semibold text-red-600">
          Falta elegir Preventiva o Correctiva en algún repuesto — marcado en rojo arriba.
        </p>
      )}

      {ordenParaCerrar && ordenParaCerrar.estado === "abierta" && !ordenCerradaOk && (
        <div className="mt-3 rounded-md border border-emerald-300 bg-emerald-50 p-3">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-800">
            Esta orden sigue abierta — Unidad {patUB(ordenParaCerrar.patente)} — {ordenParaCerrar.motivo || "sin motivo"}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={notaCierreRapido}
              onChange={(e) => setNotaCierreRapido(e.target.value)}
              placeholder="Nota de cierre (qué se hizo)"
              className="flex-1 rounded-md border border-emerald-300 bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
            />
            {esAdmin && <TiempoInput value={horasHombreRapido} onChange={setHorasHombreRapido} color="emerald" />}
            <button
              type="button"
              onClick={() => {
                onCerrarOrden(ordenParaCerrar.id, notaCierreRapido.trim(), esAdmin ? parseHoras(horasHombreRapido) : 0);
                setOrdenCerradaOk(true);
              }}
              className="shrink-0 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-emerald-700"
            >
              Cerrar esta orden
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-emerald-700">
            Si todavía te falta cargar más repuestos a esta orden, dejala sin cerrar.
          </p>
        </div>
      )}
      {ordenCerradaOk && (
        <p className="mt-3 text-xs font-semibold text-emerald-700">✓ Orden cerrada.</p>
      )}
    </div>
  );
}

function MovementsTable({ movimientos, productos, onRemove, puedeEliminar, onSolicitarAnulacion, esAdmin }) {
  const [filtroPatente, setFiltroPatente] = useState("");

  const productoNombre = (id) => productos.find((p) => p.id === id)?.nombre || "(repuesto eliminado)";

  const ordenados = [...movimientos]
    .filter((m) => !filtroPatente || m.patente.toLowerCase().includes(filtroPatente.toLowerCase()))
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Truck size={14} className="text-gray-600" />
        <input
          value={filtroPatente}
          onChange={(e) => setFiltroPatente(e.target.value)}
          placeholder="Filtrar por patente..."
          className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
        />
      </div>

      {ordenados.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          No hay movimientos que coincidan.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <th className="px-3 py-2">Fecha</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Repuesto</th>
                <th className="px-3 py-2 text-right">Cant.</th>
                <th className="px-3 py-2">Unidad</th>
                <th className="px-3 py-2">Acción</th>
                {esAdmin && <th className="px-3 py-2 text-right">Importe</th>}
                <th className="px-3 py-2">Nota</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {ordenados.map((m) => (
                <tr key={m.id} className="border-b border-gray-100 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-gray-600">
                    {formatShort(m.fecha)}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        m.tipo === "ingreso"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                          : "border-red-300 bg-red-50 text-red-700"
                      }`}
                    >
                      {m.tipo === "ingreso" ? <ArrowDownCircle size={11} /> : <ArrowUpCircle size={11} />}
                      {m.tipo}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{productoNombre(m.productoId)}</td>
                  <td className="px-3 py-2 text-right text-slate-900">{m.cantidad}</td>
                  <td className="px-3 py-2 font-mono text-xs uppercase text-gray-600">{patUB(m.patente) || "—"}</td>
                  <td className="px-3 py-2 text-xs capitalize text-gray-600">{m.accion || "—"}</td>
                  {esAdmin && (
                    <td className="px-3 py-2 text-right text-gray-600">
                      {m.importe ? formatMoney(m.importe) : "—"}
                    </td>
                  )}
                  <td className="max-w-[10rem] truncate px-3 py-2 text-xs text-gray-700" title={m.nota}>
                    {m.nota || "—"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {puedeEliminar ? (
                      <button
                        onClick={() => onRemove(m.id)}
                        className="rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600"
                        title="Eliminar movimiento"
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      onSolicitarAnulacion && (
                        <SolicitarAnulacion
                          onSolicitar={(motivo) =>
                            onSolicitarAnulacion(
                              m.id,
                              motivo,
                              `${m.tipo === "ingreso" ? "Ingreso" : "Egreso"} de ${m.cantidad} x ${
                                productoNombre(m.productoId)
                              }${m.patente ? ` — unidad ${patUB(m.patente)}` : ""}`
                            )
                          }
                        />
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function PorUnidad({ flota, movimientos, productos, ordenes, talleresExternos, combustible, cubiertas, alertas, esAdmin }) {
  const [patente, setPatente] = useState("");

  const productoNombre = (id) => productos.find((p) => p.id === id)?.nombre || "(repuesto eliminado)";
  const flotaOrdenada = [...flota].sort((a, b) => Number(a.numeroUnidad) - Number(b.numeroUnidad));
  const flotaInfo = flota.find((f) => f.patente === patente);

  if (!patente) {
    return (
      <div>
        <div className="mb-4 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
          <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
            <Truck size={11} /> Elegí una unidad
          </label>
          <select
            value={patente}
            onChange={(e) => setPatente(e.target.value)}
            className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          >
            <option value="">Elegí una unidad de la Flota</option>
            {flotaOrdenada.map((f) => (
              <option key={f.id} value={f.patente}>
                {fmtUB(f.numeroUnidad, f.patente)}
              </option>
            ))}
          </select>
        </div>
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          Elegí una unidad arriba para ver su historial completo: órdenes, repuestos, taller externo,
          combustible, cubiertas y alertas.
        </p>
      </div>
    );
  }

  const egresos = movimientos
    .filter((m) => m.tipo === "egreso" && m.patente === patente)
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  const gastoRepuestos = egresos.reduce((s, m) => s + (m.importe || 0), 0);

  const ordenesUnidad = ordenes
    .filter((o) => o.patente === patente)
    .sort((a, b) => (a.fechaApertura < b.fechaApertura ? 1 : -1));

  const externoUnidad = talleresExternos
    .filter((t) => t.patente === patente || (flotaInfo && t.numeroUnidad === flotaInfo.numeroUnidad))
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  const gastoExterno = externoUnidad.reduce((s, t) => s + (t.importe || 0), 0);

  const cargasAsc = [...combustible.movimientos]
    .filter((c) => c.tipo === "carga" && c.patente === patente)
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const cargasEnr = cargasAsc.map((c, idx) => {
    const ant = idx > 0 && cargasAsc[idx - 1].km !== null ? cargasAsc[idx - 1] : null;
    const kmRec = ant && c.km !== null ? c.km - ant.km : null;
    return { ...c, kmRec };
  });
  const cargasDesc = [...cargasEnr].reverse();
  const litrosTotales = cargasAsc.reduce((s, c) => s + (c.litros || 0), 0);
  const gastoCombustible = cargasAsc.reduce((s, c) => s + (c.importe || 0), 0);
  const kmTotalesRecorridos = cargasEnr.reduce((s, c) => s + (c.kmRec && c.kmRec > 0 ? c.kmRec : 0), 0);
  const rendimiento = kmTotalesRecorridos > 0 ? (litrosTotales / kmTotalesRecorridos) * 100 : null;

  const cubiertasMontadas = POSICIONES_CUBIERTA.map((pos) => ({
    pos,
    cubierta: cubiertas.find((c) => c.ubicacion === pos && c.patente === patente),
  }));
  const cubiertasBaja = cubiertas
    .filter((c) => c.ubicacion === "desecho" && c.patente === patente)
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  const alertasUnidad = alertas
    .filter((a) => a.asociadoA === patente)
    .map((a) => ({ ...a, ...estadoAlertaCompleto(a, combustible) }))
    .filter((a) => a.estado === "vencido" || a.estado === "por_vencer");

  const gastoTotal = gastoRepuestos + gastoExterno + gastoCombustible;

  return (
    <div>
      <div className="mb-4 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
        <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          <Truck size={11} /> Unidad
        </label>
        <select
          value={patente}
          onChange={(e) => setPatente(e.target.value)}
          className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
        >
          {flotaOrdenada.map((f) => (
            <option key={f.id} value={f.patente}>
              {fmtUB(f.numeroUnidad, f.patente)}
            </option>
          ))}
        </select>
      </div>

      {/* Encabezado con resumen rapido */}
      <div className="mb-6 rounded-lg border border-gray-200 bg-slate-900 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-amber-400">
              Unidad
            </p>
            <p className="font-mono text-2xl font-black text-white">{patUB(patente)}</p>
          </div>
          {alertasUnidad.length > 0 && (
            <span className="flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1.5 text-xs font-bold uppercase text-white">
              <AlertTriangle size={13} /> {alertasUnidad.length} alerta{alertasUnidad.length === 1 ? "" : "s"} pendiente
              {alertasUnidad.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {esAdmin && (
            <div className="rounded-md bg-slate-800 p-3">
              <p className="text-[10px] font-bold uppercase text-slate-300">Gasto total</p>
              <p className="text-lg font-black text-white">{formatMoney(gastoTotal)}</p>
            </div>
          )}
          <div className="rounded-md bg-slate-800 p-3">
            <p className="text-[10px] font-bold uppercase text-slate-300">Órdenes</p>
            <p className="text-lg font-black text-white">{ordenesUnidad.length}</p>
          </div>
          <div className="rounded-md bg-slate-800 p-3">
            <p className="text-[10px] font-bold uppercase text-slate-300">Litros cargados</p>
            <p className="text-lg font-black text-white">{litrosTotales.toLocaleString("es-AR")} L</p>
          </div>
          <div className="rounded-md bg-slate-800 p-3">
            <p className="text-[10px] font-bold uppercase text-slate-300">Rendimiento</p>
            <p className="text-lg font-black text-white">{rendimiento !== null ? `${rendimiento.toFixed(1)} L/100km` : "—"}</p>
          </div>
        </div>
      </div>

      {/* Alertas pendientes */}
      {alertasUnidad.length > 0 && (
        <div className="mb-6">
          <SectionHeader color={COLOR_MODULO.alertas} icon={AlertTriangle} title="Alertas pendientes" />
          <div className="flex flex-wrap gap-2">
            {alertasUnidad.map((a) => (
              <span
                key={a.id}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  a.estado === "vencido" ? "border-red-300 bg-red-50 text-red-700" : "border-amber-300 bg-amber-50 text-amber-700"
                }`}
              >
                {a.tipo} — {a.estado === "vencido" ? "vencido" : "por vencer"}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Ordenes de trabajo */}
      <div className="mb-6">
        <SectionHeader color={COLOR_MODULO.ordenes} icon={FileText} title="Órdenes de trabajo" subtitle={`${ordenesUnidad.length} en total`} />
        {ordenesUnidad.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-4 text-center text-sm text-slate-700">
            Sin órdenes registradas todavía.
          </p>
        ) : (
          <div className="space-y-2">
            {ordenesUnidad.map((o) => (
              <div key={o.id} className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">{o.motivo || "sin motivo"}</span>
                  <div className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${o.tipoAccion === "correctiva" ? "bg-amber-100 text-amber-700" : "bg-sky-100 text-sky-700"}`}>
                      {o.tipoAccion === "correctiva" ? "Correctiva" : "Preventiva"}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${o.estado === "abierta" ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-600"}`}>
                      {o.estado}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-gray-700">
                  Ingreso: {formatShort(o.fechaApertura)}
                  {o.fechaCierre ? ` · Cierre: ${formatShort(o.fechaCierre)}` : ""}
                  {o.horasHombre > 0 ? ` · ${formatHoras(o.horasHombre)} de trabajo` : ""}
                </p>
                {o.notaCierre && <p className="mt-1 text-xs text-gray-600">Cierre: {o.notaCierre}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Repuestos utilizados */}
      <div className="mb-6">
        <SectionHeader color={COLOR_MODULO.panol} icon={Package} title="Repuestos utilizados" subtitle={`${egresos.length} egresos`} />
        {egresos.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-4 text-center text-sm text-slate-700">
            Sin repuestos cargados todavía.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  <th className="px-3 py-2">Fecha</th>
                  <th className="px-3 py-2">Repuesto</th>
                  <th className="px-3 py-2 text-right">Cant.</th>
                  <th className="px-3 py-2">Tipo</th>
                  {esAdmin && <th className="px-3 py-2 text-right">Importe</th>}
                </tr>
              </thead>
              <tbody>
                {egresos.map((m) => (
                  <tr key={m.id} className="border-b border-gray-100 last:border-0">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-gray-600">{formatShort(m.fecha)}</td>
                    <td className="px-3 py-2 text-slate-800">{productoNombre(m.productoId)}</td>
                    <td className="px-3 py-2 text-right text-slate-800">{m.cantidad}</td>
                    <td className="px-3 py-2 text-xs capitalize text-gray-600">{m.accion || "—"}</td>
                    {esAdmin && <td className="px-3 py-2 text-right text-gray-600">{formatMoney(m.importe)}</td>}
                  </tr>
                ))}
              </tbody>
              {esAdmin && (
                <tfoot>
                  <tr>
                    <td colSpan={4} className="px-3 py-2 text-right text-xs font-bold text-slate-900">Total</td>
                    <td className="px-3 py-2 text-right text-xs font-bold text-slate-900">{formatMoney(gastoRepuestos)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}
      </div>

      {/* Taller externo */}
      <div className="mb-6">
        <SectionHeader color={COLOR_MODULO["taller-externo"]} icon={Wrench} title="Taller externo" subtitle={`${externoUnidad.length} derivaciones`} />
        {externoUnidad.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-4 text-center text-sm text-slate-700">
            Sin derivaciones a taller externo.
          </p>
        ) : (
          <div className="space-y-2">
            {externoUnidad.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{t.taller || "sin taller"}</p>
                  <p className="text-xs text-gray-700">{formatShort(t.fecha)} — {t.trabajoRealizado || "sin detalle"}</p>
                </div>
                {esAdmin && <p className="text-sm font-bold text-slate-900">{formatMoney(t.importe)}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Combustible */}
      <div className="mb-6">
        <SectionHeader color={COLOR_MODULO.combustible} icon={Fuel} title="Combustible" subtitle={`${cargasDesc.length} cargas`} />
        {cargasDesc.length === 0 ? (
          <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-4 text-center text-sm text-slate-700">
            Sin cargas de combustible registradas.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  <th className="px-3 py-2">Fecha</th>
                  <th className="px-3 py-2 text-right">Litros</th>
                  <th className="px-3 py-2 text-right">KM</th>
                  <th className="px-3 py-2 text-right">KM recorridos</th>
                  {esAdmin && <th className="px-3 py-2 text-right">Importe</th>}
                </tr>
              </thead>
              <tbody>
                {cargasDesc.map((c) => (
                  <tr key={c.id} className="border-b border-gray-100 last:border-0">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-gray-600">{formatShort(c.fecha)}</td>
                    <td className="px-3 py-2 text-right text-slate-800">{c.litros.toLocaleString("es-AR")} L</td>
                    <td className="px-3 py-2 text-right text-gray-600">{c.km !== null ? c.km.toLocaleString("es-AR") : "—"}</td>
                    <td className="px-3 py-2 text-right text-gray-600">{c.kmRec !== null ? `${c.kmRec.toLocaleString("es-AR")} km` : "—"}</td>
                    {esAdmin && <td className="px-3 py-2 text-right text-gray-600">{c.importe ? formatMoney(c.importe) : "—"}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cubiertas */}
      <div>
        <SectionHeader color={COLOR_MODULO.cubiertas} icon={Truck} title="Cubiertas" subtitle="Montadas actualmente y bajas" />
        <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {cubiertasMontadas.map(({ pos, cubierta }) => (
            <div key={pos} className="rounded-md border border-gray-200 bg-white p-2 text-center">
              <p className="mb-1 text-[9px] font-bold uppercase text-gray-600">{pos}</p>
              {cubierta ? (
                <>
                  <p className="text-xs font-black text-slate-900">{cubierta.codigo}</p>
                  <p className="text-[10px] text-gray-700">{cubierta.kmActual.toLocaleString("es-AR")} km</p>
                </>
              ) : (
                <p className="text-[10px] text-gray-700">vacío</p>
              )}
            </div>
          ))}
        </div>
        {cubiertasBaja.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-700">Historial de bajas</p>
            <div className="flex flex-wrap gap-2">
              {cubiertasBaja.map((c) => (
                <span key={c.id} className="rounded-full border border-red-300 bg-red-50 px-3 py-1.5 text-xs text-red-700" title={c.motivo}>
                  {c.codigo} — {c.motivo || "sin motivo"}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function OrdenPrintView({ orden, repuestos, productos, total, onVolver, esAdmin }) {
  const productoNombre = (id) => productos.find((p) => p.id === id)?.nombre || "(repuesto eliminado)";

  return (
    <div>
      <style>{"@media print { .no-print { display: none !important; } }"}</style>

      <div className="no-print mb-4 flex items-center gap-2">
        <button
          onClick={onVolver}
          className="flex items-center gap-1.5 rounded-md bg-gray-100 px-3 py-2 text-xs font-bold uppercase tracking-wide text-gray-600 hover:bg-gray-200"
        >
          <X size={14} /> Volver
        </button>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-1.5 rounded-md bg-slate-700 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white hover:bg-slate-800"
        >
          <Printer size={14} /> Imprimir
        </button>
      </div>

      <div className="mx-auto max-w-2xl rounded-lg border border-gray-300 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center justify-between border-b-2 border-slate-900 pb-4">
          <div className="flex items-center gap-3">
            <img src={LOGO_EMPRESA} alt="Logo" className="h-10 w-auto rounded" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-gray-700">
                TallerPro · Taller
              </p>
              <h1 className="text-xl font-black uppercase tracking-wide text-slate-900">
                Orden de Trabajo
              </h1>
            </div>
          </div>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-bold uppercase tracking-wide ${
              orden.estado === "abierta"
                ? "border-amber-400 text-amber-700"
                : "border-emerald-400 text-emerald-700"
            }`}
          >
            {orden.estado}
          </span>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-4 text-sm">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-700">Unidad (patente)</p>
            <p className="font-mono text-lg font-bold text-slate-900">{patUB(orden.patente)}</p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-700">Fecha de ingreso</p>
            <p className="font-semibold text-slate-900">{formatShort(orden.fechaApertura)}</p>
          </div>
          {orden.fechaCierre && (
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-700">Fecha de cierre</p>
              <p className="font-semibold text-slate-900">{formatShort(orden.fechaCierre)}</p>
            </div>
          )}
        </div>

        <div className="mb-6">
          <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Motivo de ingreso
          </p>
          <p className="rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-slate-800">
            {orden.motivo || "—"}
          </p>
        </div>

        <div className="mb-6">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Repuestos utilizados
          </p>
          {repuestos.length === 0 ? (
            <p className="text-sm italic text-gray-600">Sin repuestos cargados.</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-300 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  <th className="py-1.5">Repuesto</th>
                  <th className="py-1.5 text-right">Cant.</th>
                  <th className="py-1.5">Tipo</th>
                  {esAdmin && <th className="py-1.5 text-right">Importe</th>}
                </tr>
              </thead>
              <tbody>
                {repuestos.map((m) => (
                  <tr key={m.id} className="border-b border-gray-100">
                    <td className="py-1.5 text-slate-800">{productoNombre(m.productoId)}</td>
                    <td className="py-1.5 text-right text-slate-800">{m.cantidad}</td>
                    <td className="py-1.5 capitalize text-slate-600">{m.accion || "—"}</td>
                    {esAdmin && <td className="py-1.5 text-right text-slate-800">{formatMoney(m.importe)}</td>}
                  </tr>
                ))}
              </tbody>
              {esAdmin && (
                <tfoot>
                  <tr>
                    <td colSpan={3} className="pt-2 text-right text-sm font-bold text-slate-900">
                      Total
                    </td>
                    <td className="pt-2 text-right text-sm font-bold text-slate-900">
                      {formatMoney(total)}
                    </td>
                  </tr>
              </tfoot>
              )}
            </table>
          )}
        </div>

        {orden.notaCierre && (
          <div className="mb-8">
            <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Trabajo realizado / Nota de cierre
            </p>
            <p className="rounded-md border border-gray-200 bg-gray-50 p-3 text-sm text-slate-800">
              {orden.notaCierre}
            </p>
          </div>
        )}

        <div className="mt-12 grid grid-cols-2 gap-8 text-center text-xs text-gray-700">
          <div>
            <div className="mb-1 border-t border-gray-400 pt-1">Firma responsable de taller</div>
          </div>
          <div>
            <div className="mb-1 border-t border-gray-400 pt-1">Firma chofer / recepción unidad</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function OrdenesManager({ ordenes, movimientos, productos, flota, onAbrirConRepuestos, onCerrar, onEditarHoras, onRemove, puedeEliminar, onSolicitarAnulacion, esAdmin }) {
  const [busquedaCerradas, setBusquedaCerradas] = useState("");
  const [editHorasId, setEditHorasId] = useState(null);
  const [editHorasVal, setEditHorasVal] = useState("");
  const [patente, setPatente] = useState("");
  const [motivo, setMotivo] = useState("");
  const [fecha, setFecha] = useState(todayISO());
  const [tipoAccion, setTipoAccion] = useState("preventiva");
  const [vista, setVista] = useState("abiertas");
  const [notaCierre, setNotaCierre] = useState({});
  const [horasHombre, setHorasHombre] = useState({});
  const [imprimirId, setImprimirId] = useState(null);

  const productoNombre = (id) => productos.find((p) => p.id === id)?.nombre || "(repuesto eliminado)";

  if (imprimirId) {
    const orden = ordenes.find((o) => o.id === imprimirId);
    if (orden) {
      const repuestos = movimientos.filter((m) => m.ordenId === orden.id && m.tipo === "egreso");
      const total = repuestos.reduce((s, m) => s + (m.importe || 0), 0);
      return (
        <OrdenPrintView
          orden={orden}
          repuestos={repuestos}
          productos={productos}
          total={total}
          onVolver={() => setImprimirId(null)}
          esAdmin={esAdmin}
        />
      );
    }
  }

  const submit = () => {
    const p = patente.trim().toUpperCase();
    if (!p) return;
    onAbrirConRepuestos({ patente: p, motivo: motivo.trim(), fechaApertura: fecha, tipoAccion }, []);
    setPatente("");
    setMotivo("");
  };

  const abiertas = ordenes.filter((o) => o.estado === "abierta");
  const cerradas = ordenes.filter((o) => o.estado === "cerrada");
  const textoBusqueda = normalizarBusqueda(busquedaCerradas);
  const cerradasFiltradas =
    esAdmin && textoBusqueda
      ? cerradas.filter((o) => {
          const unidad = (flota || []).find((f) => f.patente === o.patente);
          const repuestosOrden = (movimientos || [])
            .filter((m) => m.ordenId === o.id && m.tipo === "egreso")
            .map((m) => (productos || []).find((p) => p.id === m.productoId)?.nombre || "")
            .join(" ");
          const texto = normalizarBusqueda(
            [
              o.patente,
              unidad ? `movil ${unidad.numeroUnidad} ${unidad.numeroUnidad}` : "",
              o.motivo,
              o.notaCierre,
              o.tipoAccion,
              o.fechaApertura,
              formatShort(o.fechaApertura),
              o.fechaCierre,
              formatShort(o.fechaCierre),
              repuestosOrden,
            ].join(" ")
          );
          return texto.includes(textoBusqueda);
        })
      : cerradas;
  const lista = vista === "abiertas" ? abiertas : cerradasFiltradas;

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO.ordenes}
        icon={FileText}
        title="Órdenes de Trabajo"
        subtitle={`${abiertas.length} abierta${abiertas.length === 1 ? "" : "s"} — ${cerradas.length} cerrada${
          cerradas.length === 1 ? "" : "s"
        }`}
      />

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Abrir nueva orden
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
              <Truck size={11} /> Unidad (patente) *
            </label>
            <input
              value={patente}
              onChange={(e) => setPatente(e.target.value)}
              placeholder="Ej: AB123CD"
                list="flota-patentes"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Fecha de ingreso
            </label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              disabled={!esAdmin}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-700"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Motivo de ingreso
            </label>
            <input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="Ej: ruido en freno delantero izquierdo"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
              <Wrench size={11} /> Tipo
            </label>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setTipoAccion("preventiva")}
                className={`flex-1 rounded-md px-2 py-2 text-xs font-bold uppercase tracking-wide transition ${
                  tipoAccion === "preventiva"
                    ? "bg-slate-900 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                Preventiva
              </button>
              <button
                type="button"
                onClick={() => setTipoAccion("correctiva")}
                className={`flex-1 rounded-md px-2 py-2 text-xs font-bold uppercase tracking-wide transition ${
                  tipoAccion === "correctiva"
                    ? "bg-slate-900 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                Correctiva
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={submit}
          className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <Plus size={16} /> Abrir orden
        </button>
      </div>

      <div className="mb-4 flex gap-1">
        <button
          onClick={() => setVista("abiertas")}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
            vista === "abiertas" ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Abiertas ({abiertas.length})
        </button>
        <button
          onClick={() => setVista("cerradas")}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
            vista === "cerradas" ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Cerradas ({cerradas.length})
        </button>
      </div>

      {esAdmin && vista === "cerradas" && (
        <div className="mb-4 flex items-center gap-2">
          <div className="relative w-full sm:max-w-md">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              value={busquedaCerradas}
              onChange={(e) => setBusquedaCerradas(e.target.value)}
              placeholder="Buscar por patente, N° de unidad, motivo, repuesto, fecha…"
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          {busquedaCerradas && (
            <span className="text-xs font-semibold text-gray-700">
              {cerradasFiltradas.length} de {cerradas.length}
            </span>
          )}
        </div>
      )}

      {lista.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          {vista === "cerradas" && esAdmin && busquedaCerradas
            ? "Ninguna orden cerrada coincide con la búsqueda."
            : `No hay órdenes ${vista === "abiertas" ? "abiertas" : "cerradas"} por el momento.`}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {lista.map((o) => {
            const repuestos = movimientos.filter((m) => m.ordenId === o.id && m.tipo === "egreso");
            const total = repuestos.reduce((s, m) => s + (m.importe || 0), 0);
            return (
              <div key={o.id} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
                <div className="mb-2 flex items-center justify-between border-b border-gray-100 pb-2">
                  <span className="flex items-center gap-1.5 font-mono text-sm font-bold uppercase tracking-wide text-slate-900">
                    <Truck size={14} className="text-slate-700" /> {patUB(o.patente)}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      o.estado === "abierta"
                        ? "border-amber-300 bg-amber-50 text-amber-700"
                        : "border-emerald-300 bg-emerald-50 text-emerald-700"
                    }`}
                  >
                    {o.estado}
                  </span>
                </div>

                <p className="mb-1 text-xs text-gray-700">
                  Ingreso: {formatShort(o.fechaApertura)}
                  {o.fechaCierre ? ` · Cierre: ${formatShort(o.fechaCierre)}` : ""}
                </p>
                <p className="mb-1 text-sm text-slate-700">
                  <span className="font-semibold">Motivo:</span> {o.motivo || "—"}
                </p>
                <p className="mb-3">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      o.tipoAccion === "correctiva"
                        ? "border-amber-300 bg-amber-50 text-amber-700"
                        : "border-sky-300 bg-sky-50 text-sky-700"
                    }`}
                  >
                    {o.tipoAccion === "correctiva" ? "Correctiva" : "Preventiva"}
                  </span>
                </p>

                {repuestos.length > 0 ? (
                  <ul className="mb-3 space-y-1 text-xs text-gray-700">
                    {repuestos.map((m) => (
                      <li key={m.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {productoNombre(m.productoId)} x{m.cantidad}
                          <span
                            className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              m.accion === "correctiva"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-sky-100 text-sky-700"
                            }`}
                          >
                            {m.accion}
                          </span>
                        </span>
                        {esAdmin && <span className="shrink-0 text-gray-700">{formatMoney(m.importe)}</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mb-3 text-xs italic text-gray-600">
                    Sin repuestos cargados todavía (cargalos desde "Movimientos", eligiendo esta
                    orden).
                  </p>
                )}

                {repuestos.length > 0 && esAdmin && (
                  <p className="mb-3 text-right text-xs font-bold text-slate-900">
                    Total: {formatMoney(total)}
                  </p>
                )}

                {o.estado === "abierta" ? (
                  <div className="flex flex-col gap-2 border-t border-gray-100 pt-3 sm:flex-row">
                    <input
                      value={notaCierre[o.id] || ""}
                      onChange={(e) => setNotaCierre({ ...notaCierre, [o.id]: e.target.value })}
                      placeholder="Nota de cierre (qué se hizo)"
                      className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"
                    />
                    {esAdmin && <TiempoInput value={horasHombre[o.id] || ""} onChange={(v) => setHorasHombre({ ...horasHombre, [o.id]: v })} />}
                    <button
                      onClick={() => onCerrar(o.id, notaCierre[o.id] || "", esAdmin ? parseHoras(horasHombre[o.id]) : 0)}
                      className="shrink-0 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-emerald-700"
                    >
                      Cerrar orden
                    </button>
                  </div>
                ) : (
                  <>
                    {o.notaCierre && (
                      <p className="border-t border-gray-100 pt-2 text-xs text-gray-600">
                        <span className="font-semibold">Cierre:</span> {o.notaCierre}
                      </p>
                    )}
                    {esAdmin && <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                      <span>
                        <span className="font-semibold">Tiempo de trabajo:</span> {formatHoras(o.horasHombre)}
                      </span>
                      {esAdmin && editHorasId !== o.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditHorasId(o.id);
                            setEditHorasVal("");
                          }}
                          className="font-semibold text-slate-700 underline hover:text-slate-900"
                        >
                          corregir
                        </button>
                      )}
                      {esAdmin && editHorasId === o.id && (
                        <span className="flex items-center gap-1">
                          <TiempoInput value={editHorasVal} onChange={setEditHorasVal} ancho="w-48" />
                          <button
                            type="button"
                            onClick={() => {
                              onEditarHoras(o.id, parseHoras(editHorasVal));
                              setEditHorasId(null);
                            }}
                            className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditHorasId(null)}
                            className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gray-600"
                          >
                            Cancelar
                          </button>
                        </span>
                      )}
                    </div>}
                  </>
                )}

                <div className="mt-2 flex items-center justify-between">
                  <button
                    onClick={() => setImprimirId(o.id)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-slate-700"
                  >
                    <Printer size={12} /> Imprimir
                  </button>
                  {puedeEliminar ? (
                    <button
                      onClick={() => onRemove(o.id)}
                      className="flex items-center gap-1 text-[11px] font-semibold text-gray-600 hover:text-red-600"
                    >
                      <Trash2 size={12} /> Eliminar orden
                    </button>
                  ) : (
                    onSolicitarAnulacion && (
                      <SolicitarAnulacion
                        onSolicitar={(motivo) =>
                          onSolicitarAnulacion(o.id, motivo, `Orden — Unidad ${patUB(o.patente)} — ${o.motivo || "sin motivo"}`)
                        }
                      />
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, sub }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center gap-2 text-gray-700">
        <Icon size={15} />
        <span className="text-[11px] font-bold uppercase tracking-wider">{label}</span>
      </div>
      <p className="text-2xl font-black text-slate-900">{value}</p>
      {sub && <p className="mt-1 text-xs text-gray-700">{sub}</p>}
    </div>
  );
}

const CRC_TABLA_KM = (() => {
  const tb = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tb[n] = c >>> 0;
  }
  return tb;
})();
function crc32Km(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLA_KM[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zipKm(archivos) {
  const enc = new TextEncoder();
  const partes = [];
  const central = [];
  let offset = 0;
  archivos.forEach((a) => {
    const nombre = enc.encode(a.nombre);
    const datos = enc.encode(a.texto);
    const crc = crc32Km(datos);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true); lh.setUint32(14, crc, true); lh.setUint32(18, datos.length, true);
    lh.setUint32(22, datos.length, true); lh.setUint16(26, nombre.length, true); lh.setUint16(28, 0, true);
    partes.push(new Uint8Array(lh.buffer), nombre, datos);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true); ch.setUint16(12, 0, true); ch.setUint16(14, 0x21, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, datos.length, true); ch.setUint32(24, datos.length, true); ch.setUint16(28, nombre.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nombre);
    offset += 30 + nombre.length + datos.length;
  });
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true);
  fin.setUint32(12, tamCentral, true); fin.setUint32(16, offset, true);
  return new Blob([...partes, ...central, new Uint8Array(fin.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const escXmlKm = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function colLetraKm(i) {
  let s = "";
  let n = i + 1;
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function descargarXlsxKm(nombreArchivo, nombreHoja, matriz) {
  const filasXml = matriz.map((fila, r) => {
    const celdas = fila.map((v, c) => {
      const ref = colLetraKm(c) + (r + 1);
      const estilo = r === 0 ? ' s="1"' : "";
      if (typeof v === "number") return `<c r="${ref}"${estilo}><v>${v}</v></c>`;
      return `<c r="${ref}"${estilo} t="inlineStr"><is><t xml:space="preserve">${escXmlKm(v === undefined || v === null ? "" : v)}</t></is></c>`;
    }).join("");
    return `<row r="${r + 1}">${celdas}</row>`;
  }).join("");
  const anchos = (matriz[0] || []).map((h, i) => {
    const max = matriz.reduce((m, f) => Math.max(m, String(f[i] === undefined ? "" : f[i]).length), 6);
    return `<col min="${i + 1}" max="${i + 1}" width="${Math.min(40, max + 3)}" customWidth="1"/>`;
  }).join("");
  const hoja = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${anchos}</cols><sheetData>${filasXml}</sheetData></worksheet>`;
  const blob = zipKm([
    { nombre: "[Content_Types].xml", texto: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { nombre: "_rels/.rels", texto: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { nombre: "xl/workbook.xml", texto: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escXmlKm(nombreHoja).slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { nombre: "xl/_rels/workbook.xml.rels", texto: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { nombre: "xl/styles.xml", texto: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>' },
    { nombre: "xl/worksheets/sheet1.xml", texto: hoja },
  ]);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo + ".xlsx";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

const MESES_KM = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const KM_FILTRO_KEY = "panol-taller:km-filtro";
function mesActualKm() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function moverMesKm(mes, delta) {
  const [y, m] = mes.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
// lecturas: [{fecha, km}] de una unidad. Devuelve { ini, fin, km, cargas, estado, aviso }
function calcularKmMes(lecturas, mes) {
  const ord = [...lecturas].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.km - b.km));
  const delMes = ord.filter((l) => String(l.fecha).slice(0, 7) === mes);
  if (delMes.length === 0) return { estado: "sin-datos", cargas: 0 };
  const fin = delMes[delMes.length - 1].km;
  const antes = ord.filter((l) => String(l.fecha).slice(0, 7) < mes);
  const ini = antes.length ? antes[antes.length - 1].km : delMes[0].km;
  const conAnterior = antes.length > 0;
  let bajan = false;
  const seq = [...antes.slice(-1), ...delMes];
  for (let i = 1; i < seq.length; i++) if (seq[i].km < seq[i - 1].km) bajan = true;
  if (fin < ini || bajan) return { estado: "revisar", ini, fin, km: Math.max(0, fin - ini), cargas: delMes.length, aviso: "El odómetro baja entre cargas: revisar si hay un km mal tipeado" };
  if (!conAnterior && delMes.length === 1) return { estado: "una-carga", ini, fin, km: 0, cargas: 1, aviso: "1 sola carga y sin lectura del mes anterior" };
  return { estado: "ok", ini, fin, km: fin - ini, cargas: delMes.length, aviso: conAnterior ? "" : "Sin lectura del mes anterior: se midió desde la primera carga del mes" };
}

function KmMensuales({ combustible, flota }) {
  const n0 = (x) => (Number(x) || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 });
  const [mes, setMes] = useState(mesActualKm());
  const [excluidas, setExcluidas] = useState([]);
  const [buscar, setBuscar] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [cargadoFiltro, setCargadoFiltro] = useState(false);

  // el filtro se recuerda (guarda las que se destildan: una unidad nueva entra tildada)
  useEffect(() => {
    let vivo = true;
    (async () => {
      let txt = null;
      try {
        if (window.storage) {
          const r = await window.storage.get(KM_FILTRO_KEY, false);
          if (r && r.value) txt = r.value;
        }
      } catch (e) {}
      if (txt === null) {
        try {
          txt = window.localStorage.getItem(KM_FILTRO_KEY);
        } catch (e) {}
      }
      try {
        const arr = txt ? JSON.parse(txt) : null;
        if (vivo && Array.isArray(arr)) setExcluidas(arr.map(String));
      } catch (e) {}
      if (vivo) setCargadoFiltro(true);
    })();
    return () => {
      vivo = false;
    };
  }, []);
  const guardarFiltro = (arr) => {
    setExcluidas(arr);
    const txt = JSON.stringify(arr);
    try {
      if (window.storage) window.storage.set(KM_FILTRO_KEY, txt, false).catch(() => {});
    } catch (e) {}
    try {
      window.localStorage.setItem(KM_FILTRO_KEY, txt);
    } catch (e) {}
  };

  const movs = (combustible && combustible.movimientos) || [];
  const claveDe = (patente, numero) => {
    const f = flota.find((x) => (patente && x.patente === patente) || (!patente && numero && String(x.numeroUnidad) === String(numero)));
    return f ? f.patente || `UB${f.numeroUnidad}` : patente || (numero ? `UB${numero}` : "");
  };
  const unidades = useMemo(() => {
    const mapa = {};
    flota.forEach((f) => {
      const clave = f.patente || `UB${f.numeroUnidad}`;
      mapa[clave] = { clave, etiqueta: fmtUB(f.numeroUnidad, f.patente), patente: f.patente || "", ub: f.numeroUnidad || "", lecturas: [] };
    });
    movs.forEach((c) => {
      if (c.tipo !== "carga" || !(Number(c.km) > 0)) return;
      const clave = claveDe(c.patente, c.numeroUnidad);
      if (!clave) return;
      if (!mapa[clave]) mapa[clave] = { clave, etiqueta: fmtUB(c.numeroUnidad, c.patente), patente: c.patente || "", ub: c.numeroUnidad || "", lecturas: [] };
      mapa[clave].lecturas.push({ fecha: c.fecha, km: Number(c.km) });
    });
    return Object.values(mapa).sort((a, b) => {
      const na = parseInt(a.ub, 10);
      const nb = parseInt(b.ub, 10);
      if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
      return a.etiqueta.localeCompare(b.etiqueta);
    });
  }, [movs, flota]);

  const exc = new Set(excluidas);
  const seleccionadas = unidades.filter((u) => !exc.has(u.clave));
  const mesAnt = moverMesKm(mes, -1);
  const filas = seleccionadas.map((u) => ({ u, r: calcularKmMes(u.lecturas, mes), rAnt: calcularKmMes(u.lecturas, mesAnt) }));
  const total = filas.reduce((s, f) => s + (f.r.km || 0), 0);
  const totalAnt = filas.reduce((s, f) => s + (f.rAnt.km || 0), 0);
  const sinDatos = filas.filter((f) => f.r.estado === "sin-datos").length;
  const aRevisar = filas.filter((f) => f.r.estado === "revisar").length;
  const [yy, mm] = mes.split("-").map(Number);
  const titMes = `${MESES_KM[mm - 1]} ${yy}`;
  const q = buscar.trim().toLowerCase();
  const visiblesLista = unidades.filter((u) => !q || u.etiqueta.toLowerCase().includes(q) || u.patente.toLowerCase().includes(q));
  const variacion = totalAnt > 0 ? ((total - totalAnt) / totalAnt) * 100 : null;

  const exportar = () => {
    const matriz = [["Unidad", "Patente", "Km inicio", "Km final", "Km recorridos", "% del total", "Observación"]];
    filas.forEach(({ u, r }) => {
      matriz.push([
        u.ub ? `UB ${u.ub}` : "",
        u.patente,
        r.estado === "sin-datos" ? "" : r.ini,
        r.estado === "sin-datos" ? "" : r.fin,
        r.estado === "sin-datos" ? "" : r.km,
        r.estado === "sin-datos" || total <= 0 ? "" : Math.round(((r.km || 0) / total) * 1000) / 10,
        r.estado === "sin-datos" ? "Sin datos en el mes" : r.aviso || "",
      ]);
    });
    matriz.push(["TOTAL " + titMes, "", "", "", total, 100, `${seleccionadas.length} unidades`]);
    descargarXlsxKm(`Km mensuales ${mes}`, "Km " + mes, matriz);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setMes(moverMesKm(mes, -1))} className="rounded border border-slate-300 bg-white px-3 py-1 text-sm font-bold hover:bg-slate-100" title="Mes anterior">‹</button>
        <div className="min-w-[10rem] text-center text-sm font-bold text-slate-800">{titMes}</div>
        <button onClick={() => setMes(moverMesKm(mes, 1))} className="rounded border border-slate-300 bg-white px-3 py-1 text-sm font-bold hover:bg-slate-100" title="Mes siguiente">›</button>
        <select value={mm} onChange={(e) => setMes(`${yy}-${String(e.target.value).padStart(2, "0")}`)} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
          {MESES_KM.map((n, i) => (<option key={n} value={i + 1}>{n}</option>))}
        </select>
        <input type="number" value={yy} onChange={(e) => { const v = parseInt(e.target.value, 10); if (v >= 2000 && v <= 2100) setMes(`${v}-${String(mm).padStart(2, "0")}`); }} className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs" />
        {mes !== mesActualKm() && (<button onClick={() => setMes(mesActualKm())} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-100">Mes actual</button>)}
        <button onClick={exportar} disabled={filas.length === 0} className="ml-auto rounded bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40">Exportar a Excel</button>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-3">
        <button onClick={() => setAbierto(!abierto)} className="flex w-full items-center justify-between text-left">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">Unidades incluidas: {seleccionadas.length} de {unidades.length}</span>
          <span className="text-xs text-slate-500">{abierto ? "Ocultar ▲" : "Elegir ▼"}</span>
        </button>
        {abierto && (
          <div className="mt-2 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar UB o patente…" className="rounded border border-slate-300 px-2 py-1 text-xs" />
              <button onClick={() => guardarFiltro(excluidas.filter((k) => !visiblesLista.some((u) => u.clave === k)))} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-100">Todas{q ? " las que se ven" : ""}</button>
              <button onClick={() => guardarFiltro([...new Set([...excluidas, ...visiblesLista.map((u) => u.clave)])])} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-100">Ninguna{q ? " de las que se ven" : ""}</button>
            </div>
            <div className="grid max-h-64 grid-cols-1 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {visiblesLista.map((u) => (
                <label key={u.clave} className="flex cursor-pointer items-center gap-2 whitespace-pre font-mono text-xs text-slate-700">
                  <input type="checkbox" checked={!exc.has(u.clave)} onChange={(e) => guardarFiltro(e.target.checked ? excluidas.filter((k) => k !== u.clave) : [...excluidas, u.clave])} />
                  {u.etiqueta}
                </label>
              ))}
              {visiblesLista.length === 0 && <p className="text-xs text-slate-500">No hay unidades que coincidan.</p>}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-md border-2 border-slate-800 bg-slate-900 p-4 text-white">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Km del mes — {titMes} — {seleccionadas.length} unidad{seleccionadas.length === 1 ? "" : "es"}</p>
        <p className="mt-1 text-4xl font-black">{n0(total)} <span className="text-lg font-bold text-slate-300">km</span></p>
        <p className="mt-1 text-xs text-slate-300">
          {MESES_KM[moverMesKm(mes, -1).split("-")[1] - 1]}: {totalAnt > 0 ? `${n0(totalAnt)} km` : "sin datos suficientes"}
          {variacion !== null && (<span className={variacion >= 0 ? " text-amber-300" : " text-emerald-300"}> ({variacion >= 0 ? "+" : ""}{variacion.toLocaleString("es-AR", { maximumFractionDigits: 1 })}%)</span>)}
        </p>
        {(sinDatos > 0 || aRevisar > 0) && (
          <p className="mt-1 text-xs text-amber-300">
            {sinDatos > 0 && `${sinDatos} unidad${sinDatos === 1 ? "" : "es"} sin carga en el mes (no suman). `}
            {aRevisar > 0 && `${aRevisar} con odómetro para revisar.`}
          </p>
        )}
      </div>

      <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 text-left text-[10px] uppercase tracking-wider text-slate-600">
            <tr>
              <th className="px-3 py-2">Unidad</th>
              <th className="px-3 py-2 text-right">Km inicio</th>
              <th className="px-3 py-2 text-right">Km final</th>
              <th className="px-3 py-2 text-right">Km recorridos</th>
              <th className="px-3 py-2 text-right">% del total</th>
              <th className="px-3 py-2 text-right">Mes anterior</th>
              <th className="px-3 py-2">Observación</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ u, r, rAnt }) => (
              <tr key={u.clave} className="border-t border-slate-100">
                <td className="whitespace-pre px-3 py-1.5 font-mono text-slate-800">{u.etiqueta}</td>
                {r.estado === "sin-datos" ? (
                  <td colSpan={4} className="px-3 py-1.5 text-center italic text-slate-400">sin datos</td>
                ) : (
                  <>
                    <td className="px-3 py-1.5 text-right text-slate-600">{n0(r.ini)}</td>
                    <td className="px-3 py-1.5 text-right text-slate-600">{n0(r.fin)}</td>
                    <td className="px-3 py-1.5 text-right font-bold text-slate-900">{n0(r.km)}</td>
                    <td className="px-3 py-1.5 text-right text-slate-600">{total > 0 ? (((r.km || 0) / total) * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 }) + "%" : "—"}</td>
                  </>
                )}
                <td className="px-3 py-1.5 text-right text-slate-500">{rAnt.estado === "sin-datos" ? "—" : n0(rAnt.km)}</td>
                <td className={`px-3 py-1.5 ${r.estado === "revisar" ? "font-bold text-red-600" : "text-amber-700"}`}>{r.aviso || ""}</td>
              </tr>
            ))}
            {filas.length === 0 && (<tr><td colSpan={7} className="px-3 py-4 text-center text-slate-500">No hay unidades seleccionadas.</td></tr>)}
          </tbody>
          {filas.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold">
                <td className="px-3 py-2">TOTAL</td>
                <td colSpan={2}></td>
                <td className="px-3 py-2 text-right">{n0(total)}</td>
                <td className="px-3 py-2 text-right">100%</td>
                <td className="px-3 py-2 text-right text-slate-500">{n0(totalAnt)}</td>
                <td></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="text-[11px] text-slate-500">Los km salen del odómetro de las cargas de combustible: último km del mes menos último km del mes anterior.</p>
    </div>
  );
}

function LitrosCargadosCard({ cargas, nivel, capacidad }) {
  const [modo, setModo] = useState("historico"); // 'historico' | 'dia' | 'semana' | 'mes'
  const [fecha, setFecha] = useState(todayISO());
  const [mesSel, setMesSel] = useState(mesActualKm());

  let filtradas = cargas;
  let etiqueta = "Histórico";
  if (modo === "dia") {
    filtradas = cargas.filter((c) => c.fecha === fecha);
    etiqueta = `Día ${formatShort(fecha)}`;
  } else if (modo === "semana") {
    const [desde, hasta] = getWeekRange(fecha);
    filtradas = cargas.filter((c) => c.fecha >= desde && c.fecha <= hasta);
    etiqueta = `Semana del ${formatShort(desde)} al ${formatShort(hasta)}`;
  } else if (modo === "mes") {
    filtradas = cargas.filter((c) => String(c.fecha || "").slice(0, 7) === mesSel);
    etiqueta = `${MESES_KM[Number(mesSel.slice(5, 7)) - 1]} ${mesSel.slice(0, 4)}`;
  }

  const litros = filtradas.reduce((s, c) => s + (c.litros || 0), 0);
  const importe = filtradas.reduce((s, c) => s + (c.importe || 0), 0);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-gray-700">
          <Fuel size={15} />
          <span className="text-[11px] font-bold uppercase tracking-wider">Litros cargados</span>
        </div>
        <div className="flex gap-1">
          {[
            { key: "historico", label: "Histórico" },
            { key: "dia", label: "Día" },
            { key: "semana", label: "Semana" },
            { key: "mes", label: "Mensual" },
          ].map((o) => (
            <button
              key={o.key}
              onClick={() => setModo(o.key)}
              className={`rounded px-2 py-1 text-[10px] font-bold uppercase tracking-wide transition ${
                modo === o.key ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {modo === "mes" && (
        <div className="mb-2 flex items-center gap-1">
          <button onClick={() => setMesSel(moverMesKm(mesSel, -1))} className="rounded border border-slate-300 bg-white px-3 py-1 text-sm font-bold hover:bg-slate-100" title="Mes anterior">‹</button>
          <div className="flex-1 text-center text-xs font-bold text-slate-800">{MESES_KM[Number(mesSel.slice(5, 7)) - 1]} {mesSel.slice(0, 4)}</div>
          <button onClick={() => setMesSel(moverMesKm(mesSel, 1))} className="rounded border border-slate-300 bg-white px-3 py-1 text-sm font-bold hover:bg-slate-100" title="Mes siguiente">›</button>
        </div>
      )}
      {(modo === "dia" || modo === "semana") && (
        <input
          type="date"
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          className="mb-2 w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"
        />
      )}

      <p className="text-2xl font-black text-slate-900">{litros.toLocaleString("es-AR")} L</p>
      <p className="mt-1 text-xs text-gray-700">
        {etiqueta} — {formatMoney(importe)}
        {modo === "historico" && ` · Tanque: ${nivel.toLocaleString("es-AR")}/${capacidad.toLocaleString("es-AR")} L`}
      </p>
    </div>
  );
}

function KpiBoard({ productos, movimientos, ordenes, talleresExternos, combustible, flota }) {
  const egresos = movimientos.filter((m) => m.tipo === "egreso");

  const valorStock = productos.reduce((s, p) => s + p.stock * p.precioUnitario, 0);
  const gastoTotal = egresos.reduce((s, m) => s + (m.importe || 0), 0);
  const preventivas = egresos.filter((m) => m.accion === "preventiva");
  const correctivas = egresos.filter((m) => m.accion === "correctiva");
  const gastoPreventivo = preventivas.reduce((s, m) => s + (m.importe || 0), 0);
  const gastoCorrectivo = correctivas.reduce((s, m) => s + (m.importe || 0), 0);
  const pctCorrectivo = gastoTotal > 0 ? Math.round((gastoCorrectivo / gastoTotal) * 100) : 0;
  const pctPreventivo = 100 - pctCorrectivo;

  const abiertas = ordenes.filter((o) => o.estado === "abierta");
  const cerradas = ordenes.filter((o) => o.estado === "cerrada");
  const horasHombreTotal = cerradas.reduce((s, o) => s + (o.horasHombre || 0), 0);
  const promedioHorasHombre = cerradas.length > 0 ? horasHombreTotal / cerradas.length : 0;
  const cerradasConFechas = ordenes.filter((o) => o.estado === "cerrada" && o.fechaApertura && o.fechaCierre);
  const promedioDias =
    cerradasConFechas.length > 0
      ? Math.round(
          cerradasConFechas.reduce((s, o) => {
            const d1 = new Date(o.fechaApertura + "T00:00:00");
            const d2 = new Date(o.fechaCierre + "T00:00:00");
            return s + Math.max(0, (d2 - d1) / 86400000);
          }, 0) / cerradasConFechas.length
        )
      : null;

  const porUnidad = {};
  egresos.forEach((m) => {
    if (!m.patente) return;
    porUnidad[m.patente] = (porUnidad[m.patente] || 0) + (m.importe || 0);
  });
  const topUnidades = Object.entries(porUnidad)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const porRepuesto = {};
  egresos.forEach((m) => {
    if (!m.productoId) return;
    if (!porRepuesto[m.productoId]) porRepuesto[m.productoId] = { cantidad: 0, importe: 0 };
    porRepuesto[m.productoId].cantidad += m.cantidad || 0;
    porRepuesto[m.productoId].importe += m.importe || 0;
  });
  const topRepuestos = Object.entries(porRepuesto)
    .filter(([id]) => productos.some((p) => p.id === id)) // no mostrar repuestos eliminados
    .sort((a, b) => b[1].importe - a[1].importe)
    .slice(0, 5);
  const productoNombre = (id) => productos.find((p) => p.id === id)?.nombre || "(repuesto eliminado)";

  const sinStock = productos.filter((p) => p.stock <= 0);

  const porMes = {};
  egresos.forEach((m) => {
    if (!m.fecha) return;
    const mk = m.fecha.slice(0, 7);
    if (!porMes[mk]) porMes[mk] = { preventiva: 0, correctiva: 0, total: 0 };
    porMes[mk].total += m.importe || 0;
    if (m.accion === "preventiva") porMes[mk].preventiva += m.importe || 0;
    if (m.accion === "correctiva") porMes[mk].correctiva += m.importe || 0;
  });
  const mesesOrdenados = Object.entries(porMes).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const maxMes = Math.max(1, ...mesesOrdenados.map(([, v]) => v.total));

  const gastoExterno = talleresExternos.reduce((s, t) => s + (t.importe || 0), 0);
  // Lista de TODAS las unidades de la flota con la cantidad de veces que fueron a taller externo
  const normPat = (x) => (x || "").replace(/\s+/g, "").toUpperCase();
  const filasExterno = (flota || []).map((f) => ({
    key: f.id,
    label: fmtUB(f.numeroUnidad, f.patente),
    numero: Number(f.numeroUnidad) || 0,
    visitas: 0,
    total: 0,
  }));
  const extrasExterno = {};
  talleresExternos.forEach((t) => {
    const idx = (flota || []).findIndex(
      (f) =>
        (t.patente && normPat(t.patente) === normPat(f.patente)) ||
        (t.numeroUnidad && String(t.numeroUnidad).trim() === String(f.numeroUnidad).trim())
    );
    if (idx >= 0) {
      filasExterno[idx].visitas += 1;
      filasExterno[idx].total += t.importe || 0;
    } else {
      const k = t.patente || t.numeroUnidad;
      if (!k) return;
      if (!extrasExterno[k]) extrasExterno[k] = { key: `extra-${k}`, pat: "", num: "", numero: 99999, visitas: 0, total: 0 };
      if (t.patente) extrasExterno[k].pat = t.patente;
      if (t.numeroUnidad && !extrasExterno[k].num) extrasExterno[k].num = String(t.numeroUnidad).trim();
      extrasExterno[k].visitas += 1;
      extrasExterno[k].total += t.importe || 0;
    }
  });
  // Unidades que no están en la Flota: se usa el N° de unidad de la propia derivación si existe
  const filasExtra = Object.values(extrasExterno).map((e) => ({
    ...e,
    label: e.num && e.pat ? fmtUB(e.num, e.pat) : e.pat ? `${e.pat} · sin N° de unidad` : `UB ${e.num}`,
  }));
  const listaExterno = [...filasExterno, ...filasExtra].sort(
    (a, b) => b.visitas - a.visitas || a.numero - b.numero
  );
  const maxVisitasExterno = Math.max(1, ...listaExterno.map((r) => r.visitas));

  // --- Combustible ---
  const cargasAsc = [...combustible.movimientos]
    .filter((c) => c.tipo === "carga")
    .sort((a, b) => (a.fecha > b.fecha ? 1 : -1));
  const cargasEnriquecidas = cargasAsc.map((c, idx) => {
    let anterior = null;
    for (let i = idx - 1; i >= 0; i--) {
      const prev = cargasAsc[i];
      if (prev.patente === c.patente && prev.km !== null) {
        anterior = prev;
        break;
      }
    }
    const kmRecorridos = anterior && c.km !== null ? c.km - anterior.km : null;
    return { ...c, kmRecorridos };
  });

  const litrosPorMes = {};
  cargasAsc.forEach((c) => {
    if (!c.fecha) return;
    const mk = c.fecha.slice(0, 7);
    if (!litrosPorMes[mk]) litrosPorMes[mk] = { litros: 0, importe: 0 };
    litrosPorMes[mk].litros += c.litros || 0;
    litrosPorMes[mk].importe += c.importe || 0;
  });
  const mesesCombustible = Object.entries(litrosPorMes).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const maxLitrosMes = Math.max(1, ...mesesCombustible.map(([, v]) => v.litros));

  const litrosTotales = cargasAsc.reduce((s, c) => s + (c.litros || 0), 0);
  const gastoCombustible = cargasAsc.reduce((s, c) => s + (c.importe || 0), 0);

  // --- Cargas del tanque cisterna (ingresos), agrupadas por mes ---
  const ingresosAsc = [...combustible.movimientos]
    .filter((c) => c.tipo === "ingreso")
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const ingresosPorMes = {};
  ingresosAsc.forEach((c) => {
    if (!c.fecha) return;
    const mk = c.fecha.slice(0, 7);
    if (!ingresosPorMes[mk]) ingresosPorMes[mk] = { veces: 0, litros: 0, gasto: 0 };
    ingresosPorMes[mk].veces += 1;
    ingresosPorMes[mk].litros += c.litros || 0;
    ingresosPorMes[mk].gasto += c.importe || 0;
  });
  const mesesIngresos = Object.entries(ingresosPorMes).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const gastoIngresosTotal = ingresosAsc.reduce((s, c) => s + (c.importe || 0), 0);

  // --- Costo por km recorrido, por unidad ---
  const combustiblePorPatente = {};
  cargasAsc.forEach((c) => {
    if (!c.patente) return;
    combustiblePorPatente[c.patente] = (combustiblePorPatente[c.patente] || 0) + (c.importe || 0);
  });
  const externoPorPatente = {};
  talleresExternos.forEach((t) => {
    let pat = t.patente;
    if (!pat && t.numeroUnidad) {
      const f = (flota || []).find((ff) => String(ff.numeroUnidad).trim() === String(t.numeroUnidad).trim());
      if (f) pat = f.patente;
    }
    if (!pat) return;
    externoPorPatente[pat] = (externoPorPatente[pat] || 0) + (t.importe || 0);
  });
  const kmPorPatente = {};
  cargasEnriquecidas.forEach((c) => {
    if (!c.patente || !c.kmRecorridos || c.kmRecorridos <= 0) return;
    kmPorPatente[c.patente] = (kmPorPatente[c.patente] || 0) + c.kmRecorridos;
  });
  const gastoTotalUnidad = (patente) =>
    (porUnidad[patente] || 0) + (externoPorPatente[patente] || 0) + (combustiblePorPatente[patente] || 0);

  const costoPorKmLista = (flota || [])
    .map((f) => ({
      key: f.id,
      label: fmtUB(f.numeroUnidad, f.patente),
      numero: Number(f.numeroUnidad) || 0,
      gastoTotalUnidad: gastoTotalUnidad(f.patente),
      km: kmPorPatente[f.patente] || 0,
    }))
    .map((r) => ({ ...r, costoPorKm: r.km > 0 ? r.gastoTotalUnidad / r.km : null }))
    .filter((r) => r.costoPorKm !== null)
    .sort((a, b) => b.costoPorKm - a.costoPorKm);
  const maxCostoPorKm = Math.max(1, ...costoPorKmLista.map((r) => r.costoPorKm));
  const unidadesSinKm = (flota || []).length - costoPorKmLista.length;

  // --- Antigüedad vs. gasto ---
  const anioActual = new Date().getFullYear();
  const unidadesConAnio = (flota || [])
    .filter((f) => f.anio)
    .map((f) => ({
      key: f.id,
      label: fmtUB(f.numeroUnidad, f.patente),
      anio: Number(f.anio),
      antiguedad: anioActual - Number(f.anio),
      gastoTotalUnidad: gastoTotalUnidad(f.patente),
    }))
    .sort((a, b) => b.gastoTotalUnidad - a.gastoTotalUnidad);
  let comparacionAntiguedad = null;
  if (unidadesConAnio.length >= 2) {
    const antiguedadesOrdenadas = [...unidadesConAnio.map((u) => u.antiguedad)].sort((a, b) => a - b);
    const medianaAntiguedad = antiguedadesOrdenadas[Math.floor(antiguedadesOrdenadas.length / 2)];
    const antiguas = unidadesConAnio.filter((u) => u.antiguedad >= medianaAntiguedad);
    const nuevas = unidadesConAnio.filter((u) => u.antiguedad < medianaAntiguedad);
    const promedio = (arr) => (arr.length > 0 ? arr.reduce((s, u) => s + u.gastoTotalUnidad, 0) / arr.length : 0);
    comparacionAntiguedad = {
      medianaAntiguedad,
      antiguas: { cantidad: antiguas.length, promedio: promedio(antiguas) },
      nuevas: { cantidad: nuevas.length, promedio: promedio(nuevas) },
    };
  }

  // --- Proyección de gasto del mes en curso ---
  const mesActualKey = todayISO().slice(0, 7);
  const hoyDate = new Date();
  const diaDelMes = hoyDate.getDate();
  const diasEnMes = new Date(hoyDate.getFullYear(), hoyDate.getMonth() + 1, 0).getDate();
  const gastoRepMesActual = (porMes[mesActualKey] && porMes[mesActualKey].total) || 0;
  const gastoExtMesActual = talleresExternos
    .filter((t) => t.fecha && t.fecha.slice(0, 7) === mesActualKey)
    .reduce((s, t) => s + (t.importe || 0), 0);
  const gastoCombMesActual = (litrosPorMes[mesActualKey] && litrosPorMes[mesActualKey].importe) || 0;
  const gastoAcumuladoMes = gastoRepMesActual + gastoExtMesActual + gastoCombMesActual;

  // Días del mes con gasto cargado (repuestos, taller externo o combustible): solo estos entran en el promedio.
  const diasConGasto = new Set();
  egresos.forEach((m) => {
    if (m.fecha && m.fecha.slice(0, 7) === mesActualKey && (m.importe || 0) > 0) diasConGasto.add(m.fecha);
  });
  talleresExternos.forEach((t) => {
    if (t.fecha && t.fecha.slice(0, 7) === mesActualKey && (t.importe || 0) > 0) diasConGasto.add(t.fecha);
  });
  cargasAsc.forEach((c) => {
    if (c.fecha && c.fecha.slice(0, 7) === mesActualKey && (c.importe || 0) > 0) diasConGasto.add(c.fecha);
  });
  const diasConActividad = diasConGasto.size;
  const promedioPorDiaActivo = diasConActividad > 0 ? gastoAcumuladoMes / diasConActividad : 0;

  // Días hábiles (lunes a viernes) que faltan para terminar el mes, sin contar hoy. Los feriados no se descuentan.
  let diasHabilesRestantes = 0;
  for (let d = diaDelMes + 1; d <= diasEnMes; d++) {
    const dow = new Date(hoyDate.getFullYear(), hoyDate.getMonth(), d).getDay();
    if (dow !== 0 && dow !== 6) diasHabilesRestantes++;
  }
  const proyeccionMes = gastoAcumuladoMes + promedioPorDiaActivo * diasHabilesRestantes;

  const porUnidadCombustible = {};
  cargasEnriquecidas.forEach((c) => {
    if (!c.patente) return;
    if (!porUnidadCombustible[c.patente]) porUnidadCombustible[c.patente] = { litros: 0, km: 0 };
    porUnidadCombustible[c.patente].litros += c.litros || 0;
    if (c.kmRecorridos && c.kmRecorridos > 0) porUnidadCombustible[c.patente].km += c.kmRecorridos;
  });
  const rendimientoPorUnidad = Object.entries(porUnidadCombustible)
    .filter(([, v]) => v.km > 0)
    .map(([pat, v]) => ({ pat, rendimiento: (v.litros / v.km) * 100 }))
    .sort((a, b) => b.rendimiento - a.rendimiento);

  return (
    <div>
      <style>{"@media print { header, nav, .no-print { display: none !important; } }"}</style>

      <div className="mb-5 flex items-center justify-between">
        <SectionHeader color={COLOR_MODULO.kpi} icon={BarChart3} title="KPI" subtitle="Indicadores generales del taller y el pañol" />
        <button
          onClick={() => window.print()}
          className="no-print flex shrink-0 items-center gap-1.5 rounded-md bg-slate-700 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-slate-800"
        >
          <Printer size={14} /> Imprimir
        </button>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <KpiCard icon={Package} label="Valor en stock" value={formatMoney(valorStock)} sub={`${productos.length} repuestos cargados`} />
        <KpiCard icon={TrendingUp} label="Gasto total histórico" value={formatMoney(gastoTotal)} sub={`${egresos.length} egresos registrados`} />
      </div>

      <div className="mb-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Gasto por mes
        </p>
        {mesesOrdenados.length === 0 ? (
          <p className="text-sm text-gray-600">Todavía no hay egresos registrados.</p>
        ) : (
          <div className="space-y-2.5">
            {mesesOrdenados.map(([mk, v]) => (
              <div key={mk}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">{monthLabel(mk)}</span>
                  <span className="text-gray-600">{formatMoney(v.total)}</span>
                </div>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="bg-sky-500"
                    style={{ width: `${(v.preventiva / maxMes) * 100}%` }}
                    title={`Preventivo: ${formatMoney(v.preventiva)}`}
                  />
                  <div
                    className="bg-amber-500"
                    style={{ width: `${(v.correctiva / maxMes) * 100}%` }}
                    title={`Correctivo: ${formatMoney(v.correctiva)}`}
                  />
                </div>
              </div>
            ))}
            <div className="flex gap-4 pt-1 text-[11px] text-gray-700">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-sky-500" /> Preventivo
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500" /> Correctivo
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="mb-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Preventivo vs. Correctivo (sobre el gasto total)
        </p>
        {gastoTotal === 0 ? (
          <p className="text-sm text-gray-600">Todavía no hay egresos registrados.</p>
        ) : (
          <>
            <div className="mb-2 flex h-4 w-full overflow-hidden rounded-full bg-gray-100">
              <div className="bg-sky-500" style={{ width: `${pctPreventivo}%` }} />
              <div className="bg-amber-500" style={{ width: `${pctCorrectivo}%` }} />
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-gray-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-500" /> Preventivo: {pctPreventivo}% (
                {formatMoney(gastoPreventivo)})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Correctivo: {pctCorrectivo}% (
                {formatMoney(gastoCorrectivo)})
              </span>
            </div>
          </>
        )}
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
            <Truck size={12} /> Top 5 unidades con más gasto
          </p>
          {topUnidades.length === 0 ? (
            <p className="text-sm text-gray-600">Sin datos todavía.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {topUnidades.map(([pat, total], i) => (
                <li key={pat} className="flex items-center justify-between">
                  <span className="font-mono font-semibold text-slate-800">
                    {i + 1}. {patUB(pat)}
                  </span>
                  <span className="text-gray-600">{formatMoney(total)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
          <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
            <Package size={12} /> Top 5 repuestos con más gasto
          </p>
          {topRepuestos.length === 0 ? (
            <p className="text-sm text-gray-600">Sin datos todavía.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {topRepuestos.map(([id, info], i) => (
                <li key={id} className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-slate-800">
                    {i + 1}. {productoNombre(id)} <span className="text-gray-600">x{info.cantidad}</span>
                  </span>
                  <span className="shrink-0 text-gray-600">{formatMoney(info.importe)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-4">
        <KpiCard
          icon={Wrench}
          label="Gasto en talleres externos"
          value={formatMoney(gastoExterno)}
          sub={`${talleresExternos.length} derivación${talleresExternos.length === 1 ? "" : "es"} registrada${
            talleresExternos.length === 1 ? "" : "s"
          }`}
        />
      </div>

      <div className="mt-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          <Truck size={12} /> Veces que cada unidad fue a taller externo
        </p>
        {listaExterno.length === 0 ? (
          <p className="text-sm text-gray-600">Todavía no hay unidades cargadas en la Flota.</p>
        ) : (
          <ul className="space-y-1.5">
            {listaExterno.map((r) => (
              <li key={r.key} className="flex items-center gap-3 text-sm">
                <span className="w-56 shrink-0 truncate font-mono text-xs font-semibold text-slate-800" title={r.label}>
                  {r.label}
                </span>
                <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-gray-100">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all duration-500"
                    style={{ width: `${(r.visitas / maxVisitasExterno) * 100}%` }}
                  />
                </div>
                <span className="w-8 shrink-0 text-right text-xs font-bold text-slate-900">{r.visitas}x</span>
                <span className="w-28 shrink-0 text-right text-xs text-gray-700">
                  {r.visitas > 0 ? formatMoney(r.total) : "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4">
        <LitrosCargadosCard cargas={cargasAsc} nivel={combustible.nivel} capacidad={combustible.capacidad} />
      </div>

      <div className="mt-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          <Fuel size={12} /> Cargas del tanque cisterna por mes
        </p>
        {mesesIngresos.length === 0 ? (
          <p className="text-sm text-gray-600">Todavía no hay ingresos al tanque registrados.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                    <th className="py-1.5">Mes</th>
                    <th className="py-1.5 text-right">Veces cargado</th>
                    <th className="py-1.5 text-right">Litros</th>
                    <th className="py-1.5 text-right">Gasto total</th>
                    <th className="py-1.5 text-right">Promedio por carga</th>
                  </tr>
                </thead>
                <tbody>
                  {mesesIngresos.map(([mk, v]) => (
                    <tr key={mk} className="border-b border-gray-100 last:border-0">
                      <td className="py-1.5 font-semibold text-slate-800">{monthLabel(mk)}</td>
                      <td className="py-1.5 text-right text-slate-900">{v.veces}</td>
                      <td className="py-1.5 text-right text-gray-600">{v.litros.toLocaleString("es-AR")} L</td>
                      <td className="py-1.5 text-right font-semibold text-slate-900">{formatMoney(v.gasto)}</td>
                      <td className="py-1.5 text-right text-gray-600">{formatMoney(v.gasto / v.veces)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-right text-xs font-bold text-slate-900">
              Gasto total en cargas de tanque: {formatMoney(gastoIngresosTotal)}
            </p>
          </>
        )}
      </div>

      {/* --- Proyección de gasto del mes en curso --- */}
      <div className="mt-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          <TrendingUp size={12} /> Proyección de gasto del mes en curso
        </p>
        {gastoAcumuladoMes === 0 ? (
          <p className="text-sm text-gray-600">Todavía no hay gastos cargados este mes.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-[11px] font-bold uppercase text-gray-600">Llevás gastado</p>
                <p className="text-xl font-black text-slate-900">{formatMoney(gastoAcumuladoMes)}</p>
                <p className="text-[11px] text-gray-700">
                  en {diasConActividad} día{diasConActividad === 1 ? "" : "s"} con gasto cargado ({diaDelMes} transcurridos de {diasEnMes})
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase text-gray-600">Promedio por día con gasto</p>
                <p className="text-xl font-black text-slate-900">{formatMoney(promedioPorDiaActivo)}</p>
                <p className="text-[11px] text-gray-700">repuestos + externo + combustible</p>
              </div>
              <div className="rounded-md bg-amber-50 p-2">
                <p className="text-[11px] font-bold uppercase text-amber-700">Proyección a fin de mes</p>
                <p className="text-xl font-black text-amber-700">{formatMoney(proyeccionMes)}</p>
                <p className="text-[11px] text-amber-600">
                  con {diasHabilesRestantes} día{diasHabilesRestantes === 1 ? "" : "s"} hábil{diasHabilesRestantes === 1 ? "" : "es"} (lun–vie) por delante, sin descontar feriados
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {/* --- Antigüedad vs. gasto --- */}
      <div className="mt-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          <Truck size={12} /> Antigüedad vs. gasto
        </p>
        {unidadesConAnio.length === 0 ? (
          <p className="text-sm text-gray-600">Ninguna unidad de la Flota tiene el año cargado todavía.</p>
        ) : (
          <>
            {comparacionAntiguedad && (
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-md bg-slate-50 p-3">
                  <p className="text-[11px] font-bold uppercase text-gray-700">
                    Unidades más antiguas ({comparacionAntiguedad.antiguas.cantidad})
                  </p>
                  <p className="text-lg font-black text-slate-900">
                    {formatMoney(comparacionAntiguedad.antiguas.promedio)}
                  </p>
                  <p className="text-[11px] text-gray-700">gasto promedio por unidad</p>
                </div>
                <div className="rounded-md bg-slate-50 p-3">
                  <p className="text-[11px] font-bold uppercase text-gray-700">
                    Unidades más nuevas ({comparacionAntiguedad.nuevas.cantidad})
                  </p>
                  <p className="text-lg font-black text-slate-900">
                    {formatMoney(comparacionAntiguedad.nuevas.promedio)}
                  </p>
                  <p className="text-[11px] text-gray-700">gasto promedio por unidad</p>
                </div>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                    <th className="py-1.5">Unidad</th>
                    <th className="py-1.5 text-right">Año</th>
                    <th className="py-1.5 text-right">Antigüedad</th>
                    <th className="py-1.5 text-right">Gasto total</th>
                  </tr>
                </thead>
                <tbody>
                  {unidadesConAnio.map((u) => (
                    <tr key={u.key} className="border-b border-gray-100 last:border-0">
                      <td className="py-1.5 font-mono text-xs font-semibold text-slate-800">{u.label}</td>
                      <td className="py-1.5 text-right text-gray-600">{u.anio}</td>
                      <td className="py-1.5 text-right text-gray-600">{u.antiguedad} años</td>
                      <td className="py-1.5 text-right font-semibold text-slate-900">
                        {formatMoney(u.gastoTotalUnidad)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function CombustibleManager({ combustible, flota, onIngreso, onCarga, onRemove, onAjustarNivel, onEditarLitros, onEditarKm, onEditarImporte, puedeEliminar, onSolicitarAnulacion, esAdmin }) {
  const [editandoKmCargaId, setEditandoKmCargaId] = useState(null);
  const [kmCargaEdit, setKmCargaEdit] = useState("");
  const [editandoLitrosId, setEditandoLitrosId] = useState(null);
  const [litrosEdit, setLitrosEdit] = useState("");
  const [editandoImporteId, setEditandoImporteId] = useState(null);
  const [importeEdit, setImporteEdit] = useState("");
  const guardarImporte = (c) => {
    if (!/\d/.test(importeEdit)) return;
    const nuevo = parseArNumber(importeEdit);
    if (!(nuevo >= 0)) return;
    onEditarImporte(c.id, nuevo);
    setEditandoImporteId(null);
  };
  const [tipo, setTipo] = useState("carga");
  const [fecha, setFecha] = useState(todayISO());
  const [litros, setLitros] = useState("");
  const [precioLitro, setPrecioLitro] = useState(
    combustible.precioPorLitro ? String(combustible.precioPorLitro) : ""
  );
  const [numeroUnidad, setNumeroUnidad] = useState("");
  const [patente, setPatente] = useState("");
  const [km, setKm] = useState("");
  const [nota, setNota] = useState("");
  const [query, setQuery] = useState("");
  const [fechaFiltro, setFechaFiltro] = useState("");
  const [ajusteValor, setAjusteValor] = useState("");
  const [ajustePendiente, setAjustePendiente] = useState(null); // nivel a confirmar

  const unidadFlotaMatch = (flota || []).find((f) => f.patente === patente.trim().toUpperCase());
  const numeroUnidadResuelto = unidadFlotaMatch ? unidadFlotaMatch.numeroUnidad : numeroUnidad;

  const pctTanque = combustible.capacidad > 0 ? Math.round((combustible.nivel / combustible.capacidad) * 100) : 0;
  const gastoTotal = combustible.movimientos
    .filter((c) => c.tipo === "carga")
    .reduce((s, c) => s + (c.importe || 0), 0);

  const historialAsc = [...combustible.movimientos].sort((a, b) => (a.fecha > b.fecha ? 1 : -1));

  const enriquecido = historialAsc.map((c, idx) => {
    if (c.tipo !== "carga" || c.km === null) return { ...c, kmRecorridos: null, rendimiento: null };
    let anterior = null;
    for (let i = idx - 1; i >= 0; i--) {
      const prev = historialAsc[i];
      if (prev.tipo === "carga" && prev.patente === c.patente && prev.km !== null) {
        anterior = prev;
        break;
      }
    }
    const kmRecorridos = anterior ? c.km - anterior.km : null;
    const rendimiento = kmRecorridos && kmRecorridos > 0 ? (c.litros / kmRecorridos) * 100 : null;
    return { ...c, kmRecorridos, rendimiento };
  });

  const historialDesc = [...enriquecido]
    .filter(
      (c) =>
        !query ||
        c.patente.toLowerCase().includes(query.toLowerCase()) ||
        c.numeroUnidad.toLowerCase().includes(query.toLowerCase())
    )
    .filter((c) => !fechaFiltro || String(c.fecha || "").slice(0, 10) === fechaFiltro)
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  const cargasFiltradas = historialDesc.filter((c) => c.tipo === "carga");
  const litrosFiltrados = cargasFiltradas.reduce((s, c) => s + (c.litros || 0), 0);

  const empezarEdicionKmCarga = (c) => {
    setEditandoKmCargaId(c.id);
    setKmCargaEdit(c.km !== null && c.km !== undefined ? String(c.km) : "");
  };
  const guardarKmCarga = (c) => {
    if (!/\d/.test(kmCargaEdit)) return;
    const nuevo = Math.round(parseArNumber(kmCargaEdit));
    if (!(nuevo >= 0)) return;
    onEditarKm(c.id, nuevo);
    setEditandoKmCargaId(null);
  };

  const empezarEdicionLitros = (c) => {
    setEditandoLitrosId(c.id);
    setLitrosEdit(String(c.litros).replace(".", ","));
  };
  const guardarLitros = (c) => {
    if (!/\d/.test(litrosEdit)) return;
    const nuevo = parseArNumber(litrosEdit);
    if (!(nuevo > 0)) return;
    onEditarLitros(c.id, nuevo);
    setEditandoLitrosId(null);
  };

  const submit = () => {
    const l = parseArNumber(litros);
    if (!l) return;
    const precio = parseArNumber(precioLitro);
    const importe = l * precio;
    if (tipo === "ingreso") {
      onIngreso({ fecha, litros: l, precioLitro: precio, importe, nota: nota.trim() });
    } else {
      if (!patente.trim() || km === "") return;
      onCarga({
        fecha,
        litros: l,
        precioLitro: precio,
        importe,
        numeroUnidad: numeroUnidadResuelto.trim(),
        patente: patente.trim().toUpperCase(),
        km: Math.round(parseArNumber(km)),
        nota: nota.trim(),
      });
    }
    setLitros("");
    setNumeroUnidad("");
    setPatente("");
    setKm("");
    setNota("");
  };

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO.combustible}
        icon={Fuel}
        title="Combustible"
        subtitle="Control del tanque y carga de combustible por unidad"
      />

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-1 text-center text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Nivel del tanque
        </p>
        <div className="relative mx-auto" style={{ maxWidth: 260 }}>
          <svg viewBox="0 0 240 150" className="w-full">
            {/* zonas de color, igual lógica que antes: rojo <=25%, ámbar <=50%, verde resto */}
            <path d={arcoGauge(120, 130, 95, 0, 25)} stroke="#ef4444" strokeWidth="20" fill="none" strokeLinecap="round" />
            <path d={arcoGauge(120, 130, 95, 25, 50)} stroke="#f59e0b" strokeWidth="20" fill="none" />
            <path d={arcoGauge(120, 130, 95, 50, 100)} stroke="#10b981" strokeWidth="20" fill="none" strokeLinecap="round" />
            {/* marcas cada 25% */}
            {[0, 25, 50, 75, 100].map((m) => {
              const p1 = puntoGauge(120, 130, 108, m);
              const p2 = puntoGauge(120, 130, 118, m);
              return <line key={m} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#94a3b8" strokeWidth="2" />;
            })}
            {/* aguja */}
            <g style={{ transition: "transform 0.7s ease-out" }}>
              <line
                x1="120"
                y1="130"
                x2={puntoGauge(120, 130, 78, Math.max(0, Math.min(100, pctTanque))).x}
                y2={puntoGauge(120, 130, 78, Math.max(0, Math.min(100, pctTanque))).y}
                stroke="#0f172a"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </g>
            <circle cx="120" cy="130" r="9" fill="#0f172a" />
            <text x="120" y="98" textAnchor="middle" fontSize="28" fontWeight="800" fill="#0f172a">
              {Math.max(0, Math.min(100, pctTanque))}%
            </text>
          </svg>
        </div>
        <p className="-mt-2 text-center text-sm font-bold text-slate-900">
          {combustible.nivel.toLocaleString("es-AR")} L / {combustible.capacidad.toLocaleString("es-AR")} L
        </p>
        {esAdmin && (
          <p className="mt-2 text-xs text-gray-700">
            Gasto total en combustible: <span className="font-semibold text-slate-800">{formatMoney(gastoTotal)}</span>
          </p>
        )}

        {esAdmin && (
          <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Ajustar nivel del tanque (Administrador)
            </p>
            {ajustePendiente === null ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAjustePendiente(combustible.capacidad)}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-emerald-700"
                >
                  Poner a tope ({combustible.capacidad.toLocaleString("es-AR")} L)
                </button>
                <span className="text-xs text-gray-600">o indicar otro nivel:</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={ajusteValor}
                  onChange={(e) => setAjusteValor(e.target.value)}
                  placeholder="Litros reales"
                  className="w-32 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = Math.round(parseArNumber(ajusteValor));
                    if (ajusteValor !== "" && v >= 0 && v <= combustible.capacidad) setAjustePendiente(v);
                  }}
                  className="rounded-md bg-slate-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-slate-800"
                >
                  Ajustar
                </button>
              </div>
            ) : (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
                <p className="mb-2 text-sm text-amber-900">
                  Se va a fijar el tanque en <b>{ajustePendiente.toLocaleString("es-AR")} L</b>. Todos los movimientos
                  cargados hasta ahora quedan como historial (siguen contando en litros, gasto y rendimiento) pero ya
                  no modifican el nivel.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onAjustarNivel(ajustePendiente);
                      setAjustePendiente(null);
                      setAjusteValor("");
                    }}
                    className="rounded-md bg-amber-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-amber-700"
                  >
                    Confirmar ajuste
                  </button>
                  <button
                    type="button"
                    onClick={() => setAjustePendiente(null)}
                    className="rounded-md bg-white px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-gray-600 ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {combustible.ultimoAjuste && (
              <p className="mt-2 text-xs text-gray-700">
                Último ajuste: {formatShort(combustible.ultimoAjuste.fecha)} {combustible.ultimoAjuste.hora} — de{" "}
                {combustible.ultimoAjuste.anterior.toLocaleString("es-AR")} L a{" "}
                {combustible.ultimoAjuste.nuevo.toLocaleString("es-AR")} L
              </p>
            )}
          </div>
        )}
      </div>

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Registrar movimiento
        </p>

        <div className="mb-3 flex gap-2">
          <button
            type="button"
            onClick={() => setTipo("carga")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
              tipo === "carga" ? "bg-red-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            <ArrowUpCircle size={14} /> Carga a unidad
          </button>
          <button
            type="button"
            onClick={() => setTipo("ingreso")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
              tipo === "ingreso" ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            <ArrowDownCircle size={14} /> Ingreso al tanque
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Fecha
            </label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              disabled={!esAdmin}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-700"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Litros *
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={litros}
              onChange={(e) => setLitros(e.target.value)}
              placeholder="Ej: 150"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          {esAdmin && (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
                Precio por litro
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={precioLitro}
                onChange={(e) => setPrecioLitro(e.target.value)}
                placeholder="Ej: 1.200"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          )}

          {tipo === "carga" && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  N° de unidad
                </label>
                <input
                  value={numeroUnidadResuelto}
                  onChange={(e) => {
                    const v = e.target.value;
                    setNumeroUnidad(v);
                    const porNumero = (flota || []).find((f) => String(f.numeroUnidad) === v.trim());
                    setPatente(porNumero ? porNumero.patente : "");
                  }}
                  inputMode="numeric"
                  placeholder="Ej: 114"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-700"
                />
                {unidadFlotaMatch && (
                  <p className="mt-1 text-[10px] text-gray-700">Patente completada desde la Flota.</p>
                )}
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  <Truck size={11} /> Patente *
                </label>
                <input
                  value={patente}
                  onChange={(e) => setPatente(e.target.value)}
                  placeholder="Ej: AB123CD"
                list="flota-patentes"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  <Gauge size={11} /> KM al cargar *
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={km}
                  onChange={(e) => setKm(e.target.value)}
                  placeholder="Ej: 250.000"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
            </>
          )}

          <div className={tipo === "carga" ? "lg:col-span-4" : "lg:col-span-2"}>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Nota
            </label>
            <input
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={submit}
          className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <Plus size={16} /> Registrar {tipo === "ingreso" ? "ingreso" : "carga"}
        </button>
      </div>

      <div className="mb-3 flex items-center gap-2">
        <Search size={14} className="text-gray-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filtrar por patente o N° de unidad..."
          className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
        />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Calendar size={14} className="text-gray-600" />
        <span className="text-xs font-bold uppercase tracking-wide text-gray-700">Día:</span>
        <input type="date" value={fechaFiltro} onChange={(e) => setFechaFiltro(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900" />
        <button type="button" onClick={() => setFechaFiltro(todayISO())} className="rounded bg-gray-100 px-2 py-1 text-[11px] font-bold uppercase text-gray-700">Hoy</button>
        <button type="button" onClick={() => setFechaFiltro("")} className="rounded bg-gray-100 px-2 py-1 text-[11px] font-bold uppercase text-gray-700">Todas las fechas</button>
        {fechaFiltro && <span className="text-xs font-semibold text-slate-700">{formatShort(fechaFiltro)}: {cargasFiltradas.length} cargas · {litrosFiltrados.toLocaleString("es-AR")} L</span>}
      </div>

      {historialDesc.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          No hay movimientos que coincidan.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <th className="px-3 py-2">Fecha</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Unidad</th>
                <th className="px-3 py-2 text-right">Litros</th>
                {esAdmin && <th className="px-3 py-2 text-right">Importe</th>}
                <th className="px-3 py-2 text-right">KM</th>
                {esAdmin && <th className="px-3 py-2 text-right">KM entre cargas</th>}
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {historialDesc.map((c) => (
                <tr key={c.id} className="border-b border-gray-100 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-gray-600">
                    {formatShort(c.fecha)}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        c.tipo === "ingreso"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                          : "border-red-300 bg-red-50 text-red-700"
                      }`}
                    >
                      {c.tipo === "ingreso" ? "Ingreso" : "Carga"}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs uppercase text-gray-600">
                    {c.tipo === "carga" ? (patUB(c.patente, c.numeroUnidad) || "—") : "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-900">
                    {esAdmin && editandoLitrosId === c.id ? (
                      <div className="flex items-center justify-end gap-1">
                        <input
                          autoFocus
                          type="text"
                          inputMode="decimal"
                          value={litrosEdit}
                          onChange={(e) => setLitrosEdit(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") guardarLitros(c);
                            if (e.key === "Escape") setEditandoLitrosId(null);
                          }}
                          className="w-20 rounded border border-slate-300 bg-white px-1.5 py-1 text-right text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                        />
                        <span className="text-xs text-gray-700">L</span>
                        <button
                          onClick={() => guardarLitros(c)}
                          className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900"
                          title="Guardar litros"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          onClick={() => setEditandoLitrosId(null)}
                          className="rounded bg-gray-100 p-1 text-gray-700 hover:bg-gray-200"
                          title="Cancelar"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        {c.litros.toLocaleString("es-AR")} L
                        {esAdmin && (
                          <button
                            onClick={() => empezarEdicionLitros(c)}
                            className="rounded p-1 text-gray-500 transition hover:bg-slate-100 hover:text-slate-800"
                            title="Modificar litros"
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  {esAdmin && (
                    <td className="px-3 py-2 text-right text-gray-600">
                      {editandoImporteId === c.id ? (
                        <div className="flex items-center justify-end gap-1">
                          <input
                            autoFocus
                            type="text"
                            inputMode="decimal"
                            value={importeEdit}
                            onChange={(e) => setImporteEdit(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") guardarImporte(c);
                              if (e.key === "Escape") setEditandoImporteId(null);
                            }}
                            className="w-28 rounded border border-slate-300 bg-white px-1.5 py-1 text-right text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                          />
                          <button
                            onClick={() => guardarImporte(c)}
                            className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900"
                            title="Guardar importe"
                          >
                            <Check size={14} />
                          </button>
                          <button
                            onClick={() => setEditandoImporteId(null)}
                            className="rounded bg-gray-100 p-1 text-gray-700 hover:bg-gray-200"
                            title="Cancelar"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1.5">
                          {c.importe ? formatMoney(c.importe) : "—"}
                          {onEditarImporte && (
                            <button
                              onClick={() => {
                                setEditandoImporteId(c.id);
                                setImporteEdit(String(c.importe || 0).replace(".", ","));
                              }}
                              className="rounded p-1 text-gray-500 transition hover:bg-slate-100 hover:text-slate-800"
                              title="Corregir importe"
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                        </span>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right text-gray-600">
                    {esAdmin && c.tipo === "carga" && editandoKmCargaId === c.id ? (
                      <div className="flex items-center justify-end gap-1">
                        <input
                          autoFocus
                          type="text"
                          inputMode="decimal"
                          value={kmCargaEdit}
                          onChange={(e) => setKmCargaEdit(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") guardarKmCarga(c);
                            if (e.key === "Escape") setEditandoKmCargaId(null);
                          }}
                          className="w-24 rounded border border-slate-300 bg-white px-1.5 py-1 text-right text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                        />
                        <button
                          onClick={() => guardarKmCarga(c)}
                          className="rounded bg-slate-800 p-1 text-white hover:bg-slate-900"
                          title="Guardar km"
                        >
                          <Check size={14} />
                        </button>
                        <button
                          onClick={() => setEditandoKmCargaId(null)}
                          className="rounded bg-gray-100 p-1 text-gray-700 hover:bg-gray-200"
                          title="Cancelar"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        {c.tipo === "carga" && c.km !== null ? c.km.toLocaleString("es-AR") : "—"}
                        {esAdmin && c.tipo === "carga" && (
                          <button
                            onClick={() => empezarEdicionKmCarga(c)}
                            className="rounded p-1 text-gray-500 transition hover:bg-slate-100 hover:text-slate-800"
                            title="Corregir km"
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  {esAdmin && (
                    <td className="px-3 py-2 text-right text-gray-600">
                      {c.kmRecorridos !== null ? `${c.kmRecorridos.toLocaleString("es-AR")} km` : "—"}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right">
                    {puedeEliminar ? (
                      <button
                        onClick={() => onRemove(c.id)}
                        className="rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600"
                        title="Eliminar movimiento"
                      >
                        <Trash2 size={15} />
                      </button>
                    ) : (
                      onSolicitarAnulacion && (
                        <SolicitarAnulacion
                          onSolicitar={(motivo) =>
                            onSolicitarAnulacion(
                              c.id,
                              motivo,
                              `Combustible — ${c.tipo === "ingreso" ? "Ingreso a tanque" : `Carga unidad ${patUB(c.patente)}`} — ${c.litros} L`
                            )
                          }
                        />
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TalleresExternosManager({ registros, flota, onAdd, onRemove, puedeEliminar, onSolicitarAnulacion, esAdmin }) {
  const [numeroUnidad, setNumeroUnidad] = useState("");
  const [patente, setPatente] = useState("");
  const [fecha, setFecha] = useState(todayISO());
  const [taller, setTaller] = useState("");
  const [trabajoRealizado, setTrabajoRealizado] = useState("");
  const [importe, setImporte] = useState("");
  const [nota, setNota] = useState("");
  const [query, setQuery] = useState("");

  const submit = () => {
    if (!numeroUnidad.trim() && !patente.trim()) return;
    onAdd({
      numeroUnidad: numeroUnidad.trim(),
      patente: patente.trim().toUpperCase(),
      fecha,
      taller: taller.trim(),
      trabajoRealizado: trabajoRealizado.trim(),
      importe: parseArNumber(importe),
      nota: nota.trim(),
    });
    setNumeroUnidad("");
    setPatente("");
    setTaller("");
    setTrabajoRealizado("");
    setImporte("");
    setNota("");
  };

  const filtrados = [...registros]
    .filter(
      (r) =>
        !query ||
        r.patente.toLowerCase().includes(query.toLowerCase()) ||
        r.numeroUnidad.toLowerCase().includes(query.toLowerCase()) ||
        (r.taller || "").toLowerCase().includes(query.toLowerCase())
    )
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO["taller-externo"]}
        icon={Wrench}
        title="Taller Externo"
        subtitle={`${registros.length} derivación${registros.length === 1 ? "" : "es"} registrada${
          registros.length === 1 ? "" : "s"
        }`}
      />

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Registrar derivación a taller externo
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              N° de unidad
            </label>
            <input
              value={numeroUnidad}
              onChange={(e) => {
                const v = e.target.value;
                setNumeroUnidad(v);
                const lista = flota || [];
                const porNumero = lista.find((f) => String(f.numeroUnidad) === v.trim());
                if (porNumero) setPatente(porNumero.patente);
                else if (lista.some((f) => f.patente === patente.trim().toUpperCase())) setPatente("");
              }}
              inputMode="numeric"
              placeholder="Ej: 114"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
              <Truck size={11} /> Patente
            </label>
            <input
              value={patente}
              onChange={(e) => {
                const v = e.target.value;
                setPatente(v);
                const porPatente = (flota || []).find((f) => f.patente === v.trim().toUpperCase().replace(/\s+/g, ""));
                if (porPatente) setNumeroUnidad(String(porPatente.numeroUnidad));
              }}
              placeholder="Ej: AB123CD"
                list="flota-patentes"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Fecha
            </label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              disabled={!esAdmin}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-700"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Taller externo
            </label>
            <input
              value={taller}
              onChange={(e) => setTaller(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          {esAdmin && (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
                Importe
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={importe}
                onChange={(e) => setImporte(e.target.value)}
                placeholder="Ej: 65.000"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Nota
            </label>
            <input
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Qué se le realizó
            </label>
            <input
              value={trabajoRealizado}
              onChange={(e) => setTrabajoRealizado(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="Ej: reparación de caja de cambios"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={submit}
          className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <Plus size={16} /> Registrar
        </button>
      </div>

      <div className="mb-3 flex items-center gap-2">
        <Search size={14} className="text-gray-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por patente, N° de unidad o proveedor..."
          className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
        />
      </div>

      {filtrados.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          No hay derivaciones a taller externo registradas todavía.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <th className="px-3 py-2">Fecha</th>
                <th className="px-3 py-2">Unidad</th>
                <th className="px-3 py-2">Patente</th>
                <th className="px-3 py-2">Taller</th>
                <th className="px-3 py-2">Qué se realizó</th>
                {esAdmin && <th className="px-3 py-2 text-right">Importe</th>}
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((r) => (
                <tr key={r.id} className="border-b border-gray-100 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-gray-600">
                    {formatShort(r.fecha)}
                  </td>
                  <td className="px-3 py-2 text-slate-800">{r.numeroUnidad || "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs uppercase text-slate-800">{patUB(r.patente, r.numeroUnidad) || "—"}</td>
                  <td className="px-3 py-2 text-gray-600">{r.taller || "—"}</td>
                  <td className="max-w-[14rem] truncate px-3 py-2 text-gray-600" title={r.trabajoRealizado}>
                    {r.trabajoRealizado || "—"}
                  </td>
                  {esAdmin && (
                    <td className="px-3 py-2 text-right font-semibold text-slate-900">
                      {formatMoney(r.importe)}
                    </td>
                  )}
                  <td className="px-3 py-2 text-right">
                    {puedeEliminar ? (
                      <button
                        onClick={() => onRemove(r.id)}
                        className="rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600"
                        title="Eliminar registro"
                      >
                        <Trash2 size={15} />
                      </button>
                    ) : (
                      onSolicitarAnulacion && (
                        <SolicitarAnulacion
                          onSolicitar={(motivo) =>
                            onSolicitarAnulacion(
                              r.id,
                              motivo,
                              `Taller externo — Unidad ${patUB(r.patente, r.numeroUnidad)} — ${r.trabajoRealizado || "sin detalle"}`
                            )
                          }
                        />
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// N° de informe correlativo: toma el mayor número ya cargado y suma 1 (001, 002, 003...).
function proximoInforme(novedades) {
  let max = 0;
  (novedades || []).forEach((n) => {
    const m = String(n.informe || "").trim().match(/^\d+$/);
    if (m) max = Math.max(max, parseInt(m[0], 10));
  });
  return String(max + 1).padStart(3, "0");
}

const TIPOS_NOVEDAD = ["Servicio satelital", "Rotura", "Golpe / choque", "Reclamo", "Otro"];

function NovedadesManager({ novedades, flota, onAdd, onResolver, onRemove, puedeEliminar, onSolicitarAnulacion, esAdmin, usuario }) {
  const [numeroUnidad, setNumeroUnidad] = useState("");
  const [patente, setPatente] = useState("");
  const [fecha, setFecha] = useState(todayISO());
  const [tipo, setTipo] = useState(TIPOS_NOVEDAD[0]);
  const [quien, setQuien] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [informe, setInforme] = useState("");
  const [costo, setCosto] = useState("");
  const [unidadVer, setUnidadVer] = useState("");
  const [soloPendientes, setSoloPendientes] = useState(false);

  const submit = () => {
    if (!numeroUnidad.trim() && !patente.trim()) return;
    if (!descripcion.trim()) return;
    onAdd({
      numeroUnidad: numeroUnidad.trim(),
      patente: patente.trim().toUpperCase().replace(/\s+/g, ""),
      fecha: esAdmin ? fecha : todayISO(),
      tipo,
      quien: quien.trim(),
      descripcion: descripcion.trim(),
      informe: esAdmin ? informe.trim() : "",
      costo: esAdmin ? parseArNumber(costo) : 0,
      estado: "pendiente",
      usuario: usuario || "",
    });
    setNumeroUnidad("");
    setPatente("");
    setQuien("");
    setDescripcion("");
    setInforme("");
    setCosto("");
  };

  const buscado = normalizarBusqueda(unidadVer);
  const unidadDe = (n) => (flota || []).find((f) => f.patente === n.patente || (n.numeroUnidad && String(f.numeroUnidad) === String(n.numeroUnidad)));
  const filtradas = [...novedades]
    .filter((n) => {
      if (soloPendientes && n.estado !== "pendiente") return false;
      if (!buscado) return true;
      const u = unidadDe(n);
      const texto = normalizarBusqueda(`${n.patente} ${n.numeroUnidad} movil ${u ? u.numeroUnidad : ""} ${n.descripcion} ${n.quien} ${n.tipo} ${n.informe}`);
      return texto.includes(buscado);
    })
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));

  const unidadTitulo = (() => {
    if (!buscado) return "";
    const f = (flota || []).find(
      (x) => normalizarBusqueda(x.patente) === buscado || String(x.numeroUnidad) === unidadVer.trim()
    );
    return f ? fmtUB(f.numeroUnidad, f.patente) : "";
  })();

  const inputCls =
    "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300";
  const labelCls = "mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700";

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO.novedades}
        icon={ClipboardList}
        title="Novedades de unidades"
        subtitle={`${novedades.length} novedad${novedades.length === 1 ? "" : "es"} · ${
          novedades.filter((n) => n.estado === "pendiente").length
        } pendiente(s)`}
      />

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">Registrar novedad</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={labelCls}>N° de unidad</label>
            <input
              value={numeroUnidad}
              onChange={(e) => {
                const v = e.target.value;
                setNumeroUnidad(v);
                const lista = flota || [];
                const porNumero = lista.find((f) => String(f.numeroUnidad) === v.trim());
                if (porNumero) setPatente(porNumero.patente);
                else if (lista.some((f) => f.patente === patente.trim().toUpperCase())) setPatente("");
              }}
              inputMode="numeric"
              placeholder="Ej: 139"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Patente</label>
            <input
              value={patente}
              onChange={(e) => {
                const v = e.target.value;
                setPatente(v);
                const porPatente = (flota || []).find((f) => f.patente === v.trim().toUpperCase().replace(/\s+/g, ""));
                if (porPatente) setNumeroUnidad(String(porPatente.numeroUnidad));
              }}
              list="flota-patentes"
              placeholder="Ej: AB123CD"
              className={inputCls + " uppercase placeholder:normal-case"}
            />
          </div>
          <div>
            <label className={labelCls}>Fecha</label>
            <input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              disabled={!esAdmin}
              className={inputCls + " disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-700"}
            />
          </div>
          <div>
            <label className={labelCls}>Tipo</label>
            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={inputCls}>
              {TIPOS_NOVEDAD.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Quién lo hizo</label>
            <input value={quien} onChange={(e) => setQuien(e.target.value)} placeholder="Ej: empresa satelital" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>N° de informe</label>
            <input
              value={esAdmin && informe ? informe : proximoInforme(novedades)}
              onChange={(e) => setInforme(e.target.value)}
              readOnly={!esAdmin}
              className={inputCls + (esAdmin ? "" : " bg-gray-100")}
              title={esAdmin ? "Podés cambiarlo si hace falta" : "Se asigna solo"}
            />
          </div>
          {esAdmin && (
            <div>
              <label className={labelCls}>Costo</label>
              <input
                value={costo}
                onChange={(e) => setCosto(e.target.value)}
                inputMode="decimal"
                placeholder="Opcional"
                className={inputCls}
              />
            </div>
          )}
          <div className="sm:col-span-2 lg:col-span-3">
            <label className={labelCls}>Qué se hizo / qué pasó</label>
            <input
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submit()}
              placeholder="Ej: limpieza de cámara trasera"
              className={inputCls}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={submit}
          className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <Plus size={16} /> Registrar
        </button>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex flex-1 items-center gap-2">
          <Search size={14} className="text-gray-600" />
          <input
            value={unidadVer}
            onChange={(e) => setUnidadVer(e.target.value)}
            list="flota-patentes"
            placeholder="Ver historial de una unidad: patente o N° de móvil..."
            className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          {unidadVer && (
            <button onClick={() => setUnidadVer("")} className="text-xs text-blue-600 underline">
              Limpiar
            </button>
          )}
        </div>
        <label className="flex items-center gap-1.5 text-xs text-slate-700">
          <input type="checkbox" checked={soloPendientes} onChange={(e) => setSoloPendientes(e.target.checked)} />
          Solo pendientes
        </label>
      </div>

      {unidadTitulo && (
        <p className="mb-2 text-sm font-semibold text-slate-900">
          Historial de {unidadTitulo} — {filtradas.length} novedad{filtradas.length === 1 ? "" : "es"}
        </p>
      )}

      {filtradas.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          No hay novedades para mostrar.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <th className="px-3 py-2">Fecha</th>
                <th className="px-3 py-2">Unidad</th>
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Qué se hizo / pasó</th>
                <th className="px-3 py-2">Quién</th>
                <th className="px-3 py-2">Informe</th>
                {esAdmin && <th className="px-3 py-2 text-right">Costo</th>}
                <th className="px-3 py-2">Estado</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((n) => {
                const u = unidadDe(n);
                return (
                  <tr key={n.id} className="border-b border-gray-100 last:border-0 align-top">
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-gray-600">{formatShort(n.fecha)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-800">
                      {patUB(n.patente || (u && u.patente) || "", n.numeroUnidad || (u && u.numeroUnidad) || "") || "—"}
                    </td>
                    <td className="px-3 py-2 text-gray-700">{n.tipo}</td>
                    <td className="max-w-[18rem] px-3 py-2 text-slate-800">{n.descripcion}</td>
                    <td className="px-3 py-2 text-gray-600">{n.quien || "—"}</td>
                    <td className="px-3 py-2 text-gray-600">{n.informe || "—"}</td>
                    {esAdmin && (
                      <td className="px-3 py-2 text-right font-semibold text-slate-900">{n.costo ? formatMoney(n.costo) : "—"}</td>
                    )}
                    <td className="px-3 py-2">
                      <button
                        onClick={() => onResolver(n.id)}
                        title={n.estado === "pendiente" ? "Marcar como resuelto" : "Volver a pendiente"}
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          n.estado === "pendiente" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {n.estado === "pendiente" ? "Pendiente" : "Resuelto"}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {puedeEliminar ? (
                        <button
                          onClick={() => onRemove(n.id)}
                          className="rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600"
                          title="Eliminar novedad"
                        >
                          <Trash2 size={15} />
                        </button>
                      ) : (
                        onSolicitarAnulacion && (
                          <SolicitarAnulacion
                            onSolicitar={(motivo) =>
                              onSolicitarAnulacion(
                                n.id,
                                motivo,
                                `Novedad — Unidad ${patUB(n.patente, n.numeroUnidad)} — ${n.descripcion}`
                              )
                            }
                          />
                        )
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------
// ¿Es el MISMO repuesto? (mismo artículo, o nombre prácticamente igual). Se usa para "repuestos que se repitieron en órdenes distintas"
// ------------------------------------------------------------
const PALABRAS_VACIAS_REP = new Set(["de", "del", "la", "el", "los", "las", "y", "e", "en", "a", "por", "para", "con", "sin", "un", "una", "al", "x", "lts", "ltr", "mtrs", "varios", "amp"]);
function tokensRepuesto(t) {
  const raw = normalizarBusqueda(t).split(" ").filter(Boolean).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
  return [...new Set(raw.filter((w) => !PALABRAS_VACIAS_REP.has(w)))];
}
function esGenericoMano(texto) {
  const t = normalizarBusqueda(texto || "");
  return !t || ["reparacion", "reparar", "revision", "service", "mantenimiento", "arreglo", "varios", "control", "chequeo"].includes(t);
}
function mismoRepuesto(a, b) {
  if (esGenericoMano(a.detalle) || esGenericoMano(b.detalle)) return false;
  if (a.productoId && b.productoId) return a.productoId === b.productoId;
  const A = tokensRepuesto(a.detalle);
  const B = tokensRepuesto(b.detalle);
  if (!A.length || !B.length) return false;
  const comun = A.filter((w) => B.includes(w)).length;
  return comun > 0 && comun / Math.min(A.length, B.length) >= 0.75 && comun / (A.length + B.length - comun) >= 0.5;
}

// ------------------------------------------------------------
// CIERRE DE MES: análisis ampliado (comparativa, unidades, repuestos, órdenes, combustible, calidad de datos)
// ------------------------------------------------------------
function CierreAnalisisExtra({ movimientos, ordenes, talleresExternos, combustible, productos, flota, mes }) {
  const n0 = (x) => (Number(x) || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 });
  const n1 = (x) => (Number(x) || 0).toLocaleString("es-AR", { maximumFractionDigits: 1 });
  const mk = (f) => String(f || "").slice(0, 7);
  const nombreProducto = (id) => (productos.find((p) => p.id === id) || {}).nombre || "(repuesto eliminado)";
  const etiquetaUnidad = (clave) => {
    const f = flota.find((x) => x.patente === clave || String(x.numeroUnidad) === String(clave));
    return f ? fmtUB(f.numeroUnidad, f.patente) : String(clave);
  };
  const claveUnidad = (patente, numero) => {
    const f = flota.find((x) => (patente && x.patente === patente) || (!patente && numero && String(x.numeroUnidad) === String(numero)));
    return f ? f.patente : patente || numero || "";
  };

  // ---------- resumen de un mes ----------
  const resumenDe = (clave) => {
    const eg = movimientos.filter((m) => m.tipo === "egreso" && mk(m.fecha) === clave);
    const repuestos = eg.reduce((s, m) => s + (m.importe || 0), 0);
    const externo = talleresExternos.filter((t) => mk(t.fecha) === clave).reduce((s, t) => s + (t.importe || 0), 0);
    const cargas = combustible.movimientos.filter((c) => c.tipo === "carga" && mk(c.fecha) === clave);
    const comb = cargas.reduce((s, c) => s + (c.importe || 0), 0);
    return {
      total: repuestos + externo + comb,
      repuestos,
      externo,
      combustible: comb,
      litros: cargas.reduce((s, c) => s + (c.litros || 0), 0),
      ordenesAbiertas: ordenes.filter((o) => mk(o.fechaApertura) === clave).length,
      ordenesCerradas: ordenes.filter((o) => o.estado === "cerrada" && mk(o.fechaCierre) === clave).length,
    };
  };
  const mesAnterior = (clave, k) => {
    let [y, m] = clave.split("-").map(Number);
    m -= k;
    while (m < 1) { m += 12; y -= 1; }
    return `${y}-${String(m).padStart(2, "0")}`;
  };
  const actual = resumenDe(mes);
  const anterior = resumenDe(mesAnterior(mes, 1));
  const previos = [1, 2, 3, 4, 5, 6].map((k) => resumenDe(mesAnterior(mes, k))).filter((r) => r.total > 0);
  const prom = (campo) => (previos.length ? previos.reduce((s, r) => s + r[campo], 0) / previos.length : null);
  const hayAnterior = anterior.total > 0;
  const hayProm = previos.length > 0;
  const FILAS = [
    ["Gasto total", "total", true],
    ["Repuestos", "repuestos", true],
    ["Talleres externos", "externo", true],
    ["Combustible", "combustible", true],
    ["Litros cargados", "litros", false],
    ["Órdenes abiertas", "ordenesAbiertas", false],
    ["Órdenes cerradas", "ordenesCerradas", false],
  ];
  const variacion = (a, b, esCosto) => {
    if (b === null || b === undefined || b <= 0) return <span className="text-slate-400">—</span>;
    const p = Math.round(((a - b) / b) * 100);
    const color = p === 0 ? "text-slate-500" : (p > 0) === esCosto ? "text-red-600" : "text-emerald-700";
    return <span className={`font-semibold ${color}`}>{p > 0 ? "+" : ""}{p}%</span>;
  };

  // ---------- unidades ----------
  const porUnidad = {};
  const sumaU = (clave, campo, v) => {
    if (!clave) return;
    if (!porUnidad[clave]) porUnidad[clave] = { clave, repuestos: 0, externo: 0, ordenes: 0 };
    porUnidad[clave][campo] += v;
  };
  const egresosMes = movimientos.filter((m) => m.tipo === "egreso" && mk(m.fecha) === mes);
  egresosMes.forEach((m) => sumaU(claveUnidad(m.patente, ""), "repuestos", m.importe || 0));
  talleresExternos.filter((t) => mk(t.fecha) === mes).forEach((t) => sumaU(claveUnidad(t.patente, t.numeroUnidad), "externo", t.importe || 0));
  ordenes.filter((o) => mk(o.fechaApertura) === mes).forEach((o) => sumaU(claveUnidad(o.patente, ""), "ordenes", 1));
  const rankingU = Object.values(porUnidad).map((u) => ({ ...u, total: u.repuestos + u.externo })).sort((a, b) => b.total - a.total);
  const totalAtribuido = rankingU.reduce((s, u) => s + u.total, 0);
  const top3 = rankingU.slice(0, 3).reduce((s, u) => s + u.total, 0);

  // ---------- repuestos ----------
  const porRepuesto = {};
  egresosMes.forEach((m) => {
    if (!m.productoId) return;
    if (!porRepuesto[m.productoId]) porRepuesto[m.productoId] = { id: m.productoId, gasto: 0, cantidad: 0, unidades: new Set() };
    porRepuesto[m.productoId].gasto += m.importe || 0;
    porRepuesto[m.productoId].cantidad += m.cantidad || 0;
    if (m.patente) porRepuesto[m.productoId].unidades.add(m.patente);
  });
  const topRepuestos = Object.values(porRepuesto).sort((a, b) => b.gasto - a.gasto).slice(0, 10);
  const gastoRepuestosTotal = egresosMes.reduce((s, m) => s + (m.importe || 0), 0);

  // ---------- órdenes ----------
  const hoy = todayISO();
  const dias = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
  const fechaOk = (f) => /^20\d\d-\d\d-\d\d/.test(String(f || ""));
  const cerradasTodas = ordenes.filter((o) => o.estado === "cerrada" && mk(o.fechaCierre) === mes && o.fechaApertura && o.fechaCierre);
  // órdenes con fechas incoherentes (año mal tipeado, cierre anterior a la apertura): no entran en los promedios y se avisan
  const ordenesFechasMalas = ordenes.filter((o) => (o.fechaApertura && !fechaOk(o.fechaApertura)) || (o.fechaCierre && !fechaOk(o.fechaCierre)) || (fechaOk(o.fechaApertura) && fechaOk(o.fechaCierre) && o.fechaCierre < o.fechaApertura));
  const malas = new Set(ordenesFechasMalas.map((o) => o.id));
  const cerradasMes = cerradasTodas.filter((o) => !malas.has(o.id));
  const horasHombre = cerradasMes.reduce((s, o) => s + (Number(o.horasHombre) || 0), 0);
  const abiertasViejas = ordenes
    .filter((o) => o.estado === "abierta" && fechaOk(o.fechaApertura) && o.fechaApertura <= hoy)
    .map((o) => ({ ...o, diasAbierta: dias(o.fechaApertura, hoy) }))
    .filter((o) => o.diasAbierta > 15)
    .sort((a, b) => b.diasAbierta - a.diasAbierta);

  // ---------- combustible ----------
  const cargasMes = combustible.movimientos.filter((c) => c.tipo === "carga" && mk(c.fecha) === mes);
  const ingresosMes = combustible.movimientos.filter((c) => c.tipo === "ingreso" && mk(c.fecha) === mes);
  const litrosIngresados = ingresosMes.reduce((s, c) => s + (c.litros || 0), 0);
  const litrosCargados = cargasMes.reduce((s, c) => s + (c.litros || 0), 0);
  const porUnidadComb = {};
  cargasMes.forEach((c) => {
    const clave = claveUnidad(c.patente, c.numeroUnidad);
    if (!clave || !(Number(c.km) > 0)) return;
    (porUnidadComb[clave] = porUnidadComb[clave] || []).push({ km: Number(c.km), litros: c.litros || 0 });
  });
  const consumos = Object.entries(porUnidadComb)
    .map(([clave, cs]) => {
      const ord = [...cs].sort((a, b) => a.km - b.km);
      const kmRec = ord[ord.length - 1].km - ord[0].km;
      const litros = ord.slice(1).reduce((s, c) => s + c.litros, 0); // el primer tanque lleno no cuenta: se mide lo cargado después
      return { clave, cargas: cs.length, kmRec, litros, l100: ord.length >= 2 && kmRec > 0 ? (litros / kmRec) * 100 : null };
    })
    .filter((c) => c.l100 !== null)
    .sort((a, b) => b.l100 - a.l100);
  const mediana = consumos.length ? [...consumos].map((c) => c.l100).sort((a, b) => a - b)[Math.floor(consumos.length / 2)] : null;
  const sinKm = cargasMes.filter((c) => !(Number(c.km) > 0)).length;

  // ---------- calidad de datos ----------
  const sinUnidad = egresosMes.filter((m) => !m.patente).length;
  const sinAccion = egresosMes.filter((m) => !m.accion).length;
  const sinImporte = egresosMes.filter((m) => !(m.importe > 0)).length;
  const grupos = {};
  egresosMes.forEach((m) => {
    const k = [m.productoId, m.patente, m.fecha, m.cantidad].join("|");
    grupos[k] = (grupos[k] || 0) + 1;
  });
  const duplicados = Object.entries(grupos).filter(([, c]) => c > 1);
  const observaciones = [
    sinUnidad > 0 && `${sinUnidad} egreso${sinUnidad === 1 ? "" : "s"} de repuestos sin unidad asignada`,
    sinAccion > 0 && `${sinAccion} egreso${sinAccion === 1 ? "" : "s"} sin marcar si es preventivo o correctivo`,
    sinImporte > 0 && `${sinImporte} egreso${sinImporte === 1 ? "" : "s"} con importe en cero`,
    duplicados.length > 0 && `${duplicados.length} grupo${duplicados.length === 1 ? "" : "s"} de movimientos idénticos (mismo repuesto, unidad, día y cantidad)`,
    sinKm > 0 && `${sinKm} carga${sinKm === 1 ? "" : "s"} de combustible sin kilómetros (no entran en el consumo por unidad)`,
    ordenesFechasMalas.length > 0 && `${ordenesFechasMalas.length} orden${ordenesFechasMalas.length === 1 ? "" : "es"} con fechas incoherentes, que no entran en los promedios: ${ordenesFechasMalas.slice(0, 5).map((o) => `${etiquetaUnidad(claveUnidad(o.patente, ""))} (abierta ${o.fechaApertura || "—"}, cerrada ${o.fechaCierre || "—"})`).join("; ")}${ordenesFechasMalas.length > 5 ? "…" : ""}`,
    abiertasViejas.length > 0 && `${abiertasViejas.length} orden${abiertasViejas.length === 1 ? "" : "es"} abierta${abiertasViejas.length === 1 ? "" : "s"} hace más de 15 días`,
  ].filter(Boolean);

  const Caja = ({ titulo, children }) => (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-700">{titulo}</p>
      {children}
    </div>
  );

  return (
    <div className="mb-3 space-y-3">
      <Caja titulo="Comparativa con meses anteriores">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wider text-slate-500">
                <th className="py-1 pr-2"></th>
                <th className="px-2 py-1 text-right">{monthLabel(mes)}</th>
                <th className="px-2 py-1 text-right">Mes anterior</th>
                <th className="px-2 py-1 text-right">vs. anterior</th>
                <th className="px-2 py-1 text-right">Promedio {previos.length > 0 ? `(${previos.length} mes${previos.length === 1 ? "" : "es"})` : ""}</th>
                <th className="px-2 py-1 text-right">vs. promedio</th>
              </tr>
            </thead>
            <tbody>
              {FILAS.map(([etq, campo, costo]) => {
                const fmt = costo ? formatMoney : n0;
                const p = prom(campo);
                return (
                  <tr key={campo} className="border-b border-slate-100">
                    <td className="py-1 pr-2 font-semibold text-slate-800">{etq}</td>
                    <td className="px-2 py-1 text-right font-semibold">{fmt(actual[campo])}</td>
                    <td className="px-2 py-1 text-right text-slate-600">{hayAnterior ? fmt(anterior[campo]) : "—"}</td>
                    <td className="px-2 py-1 text-right">{variacion(actual[campo], hayAnterior ? anterior[campo] : null, costo)}</td>
                    <td className="px-2 py-1 text-right text-slate-600">{hayProm ? fmt(p) : "—"}</td>
                    <td className="px-2 py-1 text-right">{variacion(actual[campo], p, costo)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[10px] text-slate-500">El promedio es de los hasta 6 meses anteriores que tienen gastos cargados. En rojo lo que sube en gastos, en verde lo que baja.</p>
      </Caja>

      <Caja titulo="Unidades con más gasto (repuestos + taller externo)">
        {rankingU.length === 0 ? (
          <p className="text-xs text-slate-500">No hay gastos por unidad este mes.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wider text-slate-500">
                    <th className="py-1 pr-2">Unidad</th>
                    <th className="px-2 py-1 text-right">Repuestos</th>
                    <th className="px-2 py-1 text-right">Taller externo</th>
                    <th className="px-2 py-1 text-right">Total</th>
                    <th className="px-2 py-1 text-right">% del gasto</th>
                    <th className="px-2 py-1 text-right">Órdenes</th>
                  </tr>
                </thead>
                <tbody>
                  {rankingU.slice(0, 5).map((u) => (
                    <tr key={u.clave} className="border-b border-slate-100">
                      <td className="py-1 pr-2 font-semibold text-slate-800">{etiquetaUnidad(u.clave)}</td>
                      <td className="px-2 py-1 text-right">{formatMoney(u.repuestos)}</td>
                      <td className="px-2 py-1 text-right">{formatMoney(u.externo)}</td>
                      <td className="px-2 py-1 text-right font-semibold">{formatMoney(u.total)}</td>
                      <td className="px-2 py-1 text-right">{totalAtribuido > 0 ? Math.round((u.total / totalAtribuido) * 100) : 0}%</td>
                      <td className="px-2 py-1 text-right">{u.ordenes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rankingU.length > 3 && <p className="mt-1 text-[11px] text-slate-600">
              Las 3 unidades principales concentran el <b>{totalAtribuido > 0 ? Math.round((top3 / totalAtribuido) * 100) : 0}%</b> del gasto atribuido a unidades ({formatMoney(totalAtribuido)}).
            </p>}
          </>
        )}
      </Caja>

      <Caja titulo="Repuestos con más gasto del mes">
        {topRepuestos.length === 0 ? (
          <p className="text-xs text-slate-500">No hay egresos de repuestos este mes.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-1 pr-2">Repuesto</th>
                  <th className="px-2 py-1 text-right">Cantidad</th>
                  <th className="px-2 py-1 text-right">Unidades</th>
                  <th className="px-2 py-1 text-right">Gasto</th>
                  <th className="px-2 py-1 text-right">% de repuestos</th>
                </tr>
              </thead>
              <tbody>
                {topRepuestos.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100">
                    <td className="py-1 pr-2 font-semibold text-slate-800">{nombreProducto(r.id)}</td>
                    <td className="px-2 py-1 text-right">{n1(r.cantidad)}</td>
                    <td className="px-2 py-1 text-right">{r.unidades.size}</td>
                    <td className="px-2 py-1 text-right font-semibold">{formatMoney(r.gasto)}</td>
                    <td className="px-2 py-1 text-right">{gastoRepuestosTotal > 0 ? Math.round((r.gasto / gastoRepuestosTotal) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Caja>

      <Caja titulo="Combustible">
        <p className="mb-2 text-xs text-slate-700">
          Ingresó al tanque <b>{n0(litrosIngresados)} L</b> y se cargaron a las unidades <b>{n0(litrosCargados)} L</b> en {cargasMes.length} cargas
          {litrosIngresados > 0 && <> (se despachó el {Math.round((litrosCargados / litrosIngresados) * 100)}% de lo que entró)</>}.
        </p>
        {consumos.length === 0 ? (
          <p className="text-xs text-slate-500">Para calcular el consumo por unidad hacen falta al menos 2 cargas con kilómetros en el mes.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-[10px] uppercase tracking-wider text-slate-500">
                  <th className="py-1 pr-2">Unidad</th>
                  <th className="px-2 py-1 text-right">Cargas</th>
                  <th className="px-2 py-1 text-right">Km recorridos</th>
                  <th className="px-2 py-1 text-right">Litros</th>
                  <th className="px-2 py-1 text-right">L cada 100 km</th>
                </tr>
              </thead>
              <tbody>
                {consumos.slice(0, 10).map((c) => {
                  const alto = mediana && c.l100 > mediana * 1.25;
                  return (
                    <tr key={c.clave} className={"border-b border-slate-100 " + (alto ? "bg-red-50" : "")}>
                      <td className="py-1 pr-2 font-semibold text-slate-800">{etiquetaUnidad(c.clave)}</td>
                      <td className="px-2 py-1 text-right">{c.cargas}</td>
                      <td className="px-2 py-1 text-right">{n0(c.kmRec)}</td>
                      <td className="px-2 py-1 text-right">{n0(c.litros)}</td>
                      <td className={"px-2 py-1 text-right font-semibold " + (alto ? "text-red-600" : "")}>{n1(c.l100)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-1 text-[10px] text-slate-500">
              Se muestran las 10 unidades que más consumen. Mediana de la flota: {n1(mediana)} L/100 km; en rojo las que superan esa mediana en más de 25%. Se mide con las cargas posteriores a la primera del mes.
            </p>
          </div>
        )}
      </Caja>

    </div>
  );
}

function CierreDeMes({ movimientos, ordenes, talleresExternos, combustible, productos = [], flota = [] }) {
  const mesesDisponibles = useMemo(() => {
    const set = new Set();
    movimientos.forEach((m) => m.fecha && set.add(m.fecha.slice(0, 7)));
    talleresExternos.forEach((t) => t.fecha && set.add(t.fecha.slice(0, 7)));
    combustible.movimientos.forEach((c) => c.fecha && set.add(c.fecha.slice(0, 7)));
    set.add(todayISO().slice(0, 7));
    return Array.from(set).sort().reverse();
  }, [movimientos, talleresExternos, combustible]);

  const [mes, setMes] = useState(mesesDisponibles[0] || todayISO().slice(0, 7));

  const enMes = (fecha) => fecha && fecha.slice(0, 7) === mes;

  const egresosMes = movimientos.filter((m) => m.tipo === "egreso" && enMes(m.fecha));
  const gastoRepuestos = egresosMes.reduce((s, m) => s + (m.importe || 0), 0);
  const gastoPreventivo = egresosMes.filter((m) => m.accion === "preventiva").reduce((s, m) => s + (m.importe || 0), 0);
  const gastoCorrectivo = egresosMes.filter((m) => m.accion === "correctiva").reduce((s, m) => s + (m.importe || 0), 0);

  const externoMes = talleresExternos.filter((t) => enMes(t.fecha));
  const gastoExterno = externoMes.reduce((s, t) => s + (t.importe || 0), 0);

  // --- Proveedores de taller externo: ¿se repiten? ---
  const provKey = (t) => normalizarTexto(t.taller);
  const proveedoresMes = {};
  externoMes.forEach((t) => {
    const k = provKey(t);
    if (!k) return;
    if (!proveedoresMes[k]) proveedoresMes[k] = { nombre: t.taller.trim(), visitas: 0, total: 0, unidades: new Set() };
    proveedoresMes[k].visitas += 1;
    proveedoresMes[k].total += t.importe || 0;
    proveedoresMes[k].unidades.add(t.patente || t.numeroUnidad || "?");
  });
  const mesesPorProveedor = {};
  talleresExternos.forEach((t) => {
    const k = provKey(t);
    if (!k || !t.fecha) return;
    if (!mesesPorProveedor[k]) mesesPorProveedor[k] = new Set();
    mesesPorProveedor[k].add(t.fecha.slice(0, 7));
  });
  const listaProveedoresMes = Object.entries(proveedoresMes)
    .map(([k, v]) => ({
      ...v,
      key: k,
      unidades: Array.from(v.unidades),
      otrosMeses: (mesesPorProveedor[k] ? mesesPorProveedor[k].size : 1) - 1,
    }))
    .sort((a, b) => b.visitas - a.visitas || b.total - a.total);
  const sinProveedorMes = externoMes.filter((t) => !provKey(t)).length;
  const proveedoresRepetidosMes = listaProveedoresMes.filter((p) => p.visitas >= 2);
  const proveedoresRecurrentes = listaProveedoresMes.filter((p) => p.otrosMeses >= 1);
  const proveedorTop = listaProveedoresMes[0];
  const pctProveedorTop =
    proveedorTop && gastoExterno > 0 ? Math.round((proveedorTop.total / gastoExterno) * 100) : 0;

  const cargasMes = combustible.movimientos.filter((c) => c.tipo === "carga" && enMes(c.fecha));
  const litrosMes = cargasMes.reduce((s, c) => s + (c.litros || 0), 0);
  const gastoCombustibleMes = cargasMes.reduce((s, c) => s + (c.importe || 0), 0);
  const ingresosMes = combustible.movimientos.filter((c) => c.tipo === "ingreso" && enMes(c.fecha));

  const ordenesAbiertasMes = ordenes.filter((o) => enMes(o.fechaApertura));

  const gastoPorUnidad = {};
  egresosMes.forEach((m) => {
    if (!m.patente) return;
    gastoPorUnidad[m.patente] = (gastoPorUnidad[m.patente] || 0) + (m.importe || 0);
  });
  externoMes.forEach((t) => {
    const key = t.patente || t.numeroUnidad;
    if (!key) return;
    gastoPorUnidad[key] = (gastoPorUnidad[key] || 0) + (t.importe || 0);
  });
  const unidadTop = Object.entries(gastoPorUnidad).sort((a, b) => b[1] - a[1])[0];


  const gastoTotalMes = gastoRepuestos + gastoExterno + gastoCombustibleMes;
  const pctCorrectivoMes = gastoRepuestos > 0 ? Math.round((gastoCorrectivo / gastoRepuestos) * 100) : null;

  const hayDatos = egresosMes.length > 0 || externoMes.length > 0 || cargasMes.length > 0 || ordenesAbiertasMes.length > 0;

  return (
    <div className="mt-4 rounded-lg border-2 border-slate-800 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          <FileText size={12} /> Cierre de mes
        </p>
        <select
          value={mes}
          onChange={(e) => setMes(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"
        >
          {mesesDisponibles.map((mk) => (
            <option key={mk} value={mk}>
              {monthLabel(mk)}
            </option>
          ))}
        </select>
      </div>

      {!hayDatos ? (
        <p className="text-sm text-gray-600">No hay movimientos cargados en {monthLabel(mes)} todavía.</p>
      ) : (
        <>
          <p className="mb-3 text-sm leading-relaxed text-slate-800">
            En <b>{monthLabel(mes)}</b> el gasto total del taller fue de <b>{formatMoney(gastoTotalMes)}</b>,
            entre repuestos, talleres externos y combustible.
            {gastoRepuestos > 0 && (
              <>
                {" "}
                En repuestos se gastaron <b>{formatMoney(gastoRepuestos)}</b>
                {pctCorrectivoMes !== null && (
                  <>
                    {" "}
                    ({100 - pctCorrectivoMes}% preventivo / {pctCorrectivoMes}% correctivo)
                  </>
                )}
                .
              </>
            )}
            {externoMes.length > 0 && (
              <>
                {" "}
                Hubo <b>{externoMes.length}</b> derivación{externoMes.length === 1 ? "" : "es"} a taller externo,
                por <b>{formatMoney(gastoExterno)}</b>.
              </>
            )}
            {listaProveedoresMes.length > 0 && (
              <>
                {" "}
                Trabajaron <b>{listaProveedoresMes.length}</b> proveedor
                {listaProveedoresMes.length === 1 ? "" : "es"} distinto{listaProveedoresMes.length === 1 ? "" : "s"}.
                {proveedoresRepetidosMes.length > 0 ? (
                  <>
                    {" "}
                    Se repitieron dentro del mes:{" "}
                    {proveedoresRepetidosMes.map((p, i) => (
                      <span key={p.key}>
                        {i > 0 && ", "}
                        <b>{p.nombre}</b> ({p.visitas} veces)
                      </span>
                    ))}
                    .
                  </>
                ) : (
                  <> Ningún proveedor se repitió dentro del mes.</>
                )}
                {proveedoresRecurrentes.length > 0 && (
                  <>
                    {" "}
                    Ya habían trabajado en meses anteriores:{" "}
                    {proveedoresRecurrentes.map((p, i) => (
                      <span key={p.key}>
                        {i > 0 && ", "}
                        <b>{p.nombre}</b> (+{p.otrosMeses} mes{p.otrosMeses === 1 ? "" : "es"} más)
                      </span>
                    ))}
                    .
                  </>
                )}
                {listaProveedoresMes.length > 1 && pctProveedorTop >= 50 && (
                  <>
                    {" "}
                    <b>{proveedorTop.nombre}</b> concentró el <b>{pctProveedorTop}%</b> del gasto en talleres externos.
                  </>
                )}
              </>
            )}
            {sinProveedorMes > 0 && (
              <>
                {" "}
                {sinProveedorMes} derivación{sinProveedorMes === 1 ? "" : "es"} sin proveedor cargado (no se pueden
                analizar).
              </>
            )}
            {cargasMes.length > 0 && (
              <>
                {" "}
                Se cargaron <b>{litrosMes.toLocaleString("es-AR")} litros</b> de combustible a las unidades (
                {formatMoney(gastoCombustibleMes)}), en <b>{cargasMes.length}</b> carga{cargasMes.length === 1 ? "" : "s"}.
              </>
            )}
            {ingresosMes.length > 0 && (
              <> El tanque cisterna se cargó <b>{ingresosMes.length}</b> vez{ingresosMes.length === 1 ? "" : "es"} este mes.</>
            )}
            {ordenesAbiertasMes.length > 0 && (
              <> Se abrieron <b>{ordenesAbiertasMes.length}</b> orden{ordenesAbiertasMes.length === 1 ? "" : "es"} de trabajo este mes.</>
            )}
            {unidadTop && (
              <>
                {" "}
                La unidad con más gasto en el mes fue <b>{unidadTop[0]}</b>, con <b>{formatMoney(unidadTop[1])}</b> en total.
              </>
            )}
          </p>

          <CierreAnalisisExtra movimientos={movimientos} ordenes={ordenes} talleresExternos={talleresExternos} combustible={combustible} productos={productos} flota={flota} mes={mes} />

          {listaProveedoresMes.length > 0 && (
            <div className="mb-3 overflow-x-auto rounded-md border border-gray-200">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-200 bg-slate-50 text-left text-[10px] font-bold uppercase tracking-wider text-gray-700">
                    <th className="px-3 py-1.5">Proveedor</th>
                    <th className="px-3 py-1.5 text-right">Derivaciones</th>
                    <th className="px-3 py-1.5">Unidades</th>
                    <th className="px-3 py-1.5 text-right">Gasto</th>
                    <th className="px-3 py-1.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {listaProveedoresMes.map((p) => (
                    <tr key={p.key} className="border-b border-gray-100 last:border-0">
                      <td className="px-3 py-1.5 font-semibold text-slate-800">{p.nombre}</td>
                      <td className="px-3 py-1.5 text-right text-slate-900">{p.visitas}</td>
                      <td className="px-3 py-1.5 font-mono text-gray-600">{p.unidades.join(", ")}</td>
                      <td className="px-3 py-1.5 text-right text-gray-600">{formatMoney(p.total)}</td>
                      <td className="px-3 py-1.5 text-right">
                        {p.visitas >= 2 && (
                          <span className="mr-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700">
                            Se repite
                          </span>
                        )}
                        {p.otrosMeses >= 1 && (
                          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold uppercase text-sky-700">
                            Recurrente
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

        </>
      )}
    </div>
  );
}

function normalizarTexto(s) {
  return (s || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizarBusqueda(s) {
  return (s || "")
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Las cubiertas se cambian de a varias (6 por camión): los cambios dentro de 15 días cuentan como 1 sola vez.
function unirCambiosCercanos(fechas, dias = 15) {
  const ord = [...fechas].filter(Boolean).sort();
  const out = [];
  ord.forEach((f) => {
    const ult = out[out.length - 1];
    if (ult && (new Date(f + "T00:00:00") - new Date(ult + "T00:00:00")) / 86400000 <= dias) return;
    out.push(f);
  });
  return out;
}

function MejoresMoviles({ flota, ordenes, movimientos, talleresExternos }) {
  const [verTodos, setVerTodos] = useState(false);

  const datos = useMemo(() => {
    const porPatente = {};
    (flota || []).forEach((f) => {
      porPatente[f.patente] = { f, eventos: {}, fechas: [], preventivas: 0 };
    });
    const sumar = (pat, key, fecha) => {
      const u = porPatente[pat];
      if (!u || u.eventos[key]) return;
      u.eventos[key] = true;
      if (fecha) u.fechas.push(fecha);
    };
    ordenes.forEach((o) => {
      const u = porPatente[o.patente];
      if (!u) return;
      if (o.tipoAccion === "correctiva") sumar(o.patente, "o:" + o.id, o.fechaApertura);
      else u.preventivas += 1;
    });
    movimientos
      .filter((m) => m.tipo === "egreso" && m.accion === "correctiva" && m.patente)
      .forEach((m) => sumar(m.patente, m.ordenId ? "o:" + m.ordenId : "m:" + m.fecha, m.fecha));
    talleresExternos.forEach((t) => {
      let pat = t.patente;
      if (!pat && t.numeroUnidad) {
        const f = (flota || []).find((ff) => String(ff.numeroUnidad).trim() === String(t.numeroUnidad).trim());
        if (f) pat = f.patente;
      }
      if (pat) sumar(pat, "e:" + t.id, t.fecha);
    });
    return Object.values(porPatente)
      .map((u) => ({
        patente: u.f.patente,
        numero: u.f.numeroUnidad,
        anio: u.f.anio,
        arreglos: Object.keys(u.eventos).length,
        preventivas: u.preventivas,
        ultimo: u.fechas.sort().slice(-1)[0] || "",
      }))
      .sort((a, b) => a.arreglos - b.arreglos || String(a.numero).localeCompare(String(b.numero), undefined, { numeric: true }));
  }, [flota, ordenes, movimientos, talleresExternos]);

  const sinArreglos = datos.filter((u) => u.arreglos === 0);
  const conPocos = datos.filter((u) => u.arreglos > 0);
  const lista = verTodos ? conPocos : conPocos.slice(0, 5);

  return (
    <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <TrendingUp size={14} className="text-emerald-600" /> Mejores móviles — los que menos pasan por arreglos
      </h3>
      <p className="mb-3 text-xs text-slate-500">
        Cuenta como arreglo una orden correctiva, un repuesto correctivo o una derivación a taller externo. El mantenimiento preventivo no resta.
        Es sobre todo lo cargado en el sistema.
      </p>

      <p className="mb-1 text-xs font-semibold text-slate-700">
        Nunca pasaron por un arreglo: {sinArreglos.length} de {datos.length} unidades
      </p>
      {sinArreglos.length === 0 ? (
        <p className="mb-3 text-xs text-slate-400">Ninguna unidad está sin arreglos.</p>
      ) : (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {sinArreglos.map((u) => (
            <span key={u.patente} className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
              {fmtUB(u.numero, u.patente)}
            </span>
          ))}
        </div>
      )}

      <p className="mb-1 text-xs font-semibold text-slate-700">Con menos arreglos (después de las anteriores)</p>
      {conPocos.length === 0 ? (
        <p className="text-xs text-slate-400">Sin datos.</p>
      ) : (
        <ul className="space-y-1">
          {lista.map((u) => (
            <li key={u.patente} className="flex justify-between gap-2 rounded-lg border border-slate-100 px-2 py-1.5 text-xs">
              <span className="font-medium text-slate-900">{fmtUB(u.numero, u.patente)}</span>
              <span className="whitespace-nowrap text-slate-600">
                <b>{u.arreglos}</b> arreglo{u.arreglos === 1 ? "" : "s"}
                {u.ultimo ? ` · último ${formatShort(u.ultimo)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {conPocos.length > 5 && (
        <button onClick={() => setVerTodos(!verTodos)} className="mt-2 text-xs text-blue-600 underline">
          {verTodos ? "Ver menos" : "Ver todas"}
        </button>
      )}
    </div>
  );
}

function ReincidenciasUnidades({ ordenes, movimientos, productos, flota }) {
  const [verTodo, setVerTodo] = useState(false);
  const nombreProd = (id) => productos.find((p) => p.id === id)?.nombre || "(repuesto eliminado)";
  const etiquetaUnidad = (pat) => {
    const f = (flota || []).find((x) => x.patente === pat);
    return f && f.numeroUnidad ? fmtUB(f.numeroUnidad, pat) : pat;
  };

  const esCubierta = (t) => normalizarBusqueda(t).includes("cubierta");

  // Reincidencia = mismo problema / mismo repuesto en la misma unidad dentro de una ventana de tiempo (no cuenta algo que pasó hace años)
  const VENTANA_DIAS = 90;
  const dia = (f) => String(f || "").slice(0, 10);
  const difDias = (a, b) => Math.abs(Math.round((new Date(dia(a) + "T00:00:00") - new Date(dia(b) + "T00:00:00")) / 86400000));
  const PALABRAS_VACIAS = new Set(["de", "del", "la", "el", "los", "las", "y", "e", "en", "a", "por", "para", "con", "sin", "un", "una", "al", "se", "movil", "unidad", "camion", "x"]);
  // motivos tan genéricos que no indican un problema concreto (no se agrupan)
  const GENERICOS = new Set(["reparacion", "reparar", "revision", "revisar", "service", "mantenimiento", "arreglo", "arreglar", "varios", "control", "chequeo", "verificacion", "verificar", "preventivo", "correctivo", "orden", "trabajo", "trabajos"]);
  const tokens = (t) => {
    const raw = normalizarBusqueda(t).split(" ").filter(Boolean).map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w));
    return [...new Set(raw.filter((w) => !PALABRAS_VACIAS.has(w) && !GENERICOS.has(w)))];
  };
  // dos motivos son "el mismo problema" si comparten casi todas las palabras que lo describen
  const mismoProblema = (A, B) => {
    if (!A.length || !B.length) return false;
    const comun = A.filter((w) => B.includes(w)).length;
    if (comun === 0) return false;
    const menor = Math.min(A.length, B.length);
    return comun / menor >= 0.75 && comun / (A.length + B.length - comun) >= 0.5;
  };
  // eventos ordenados por fecha -> grupos donde cada evento está a no más de VENTANA_DIAS del anterior; solo los de 2 o más
  const gruposEnVentana = (eventos) => {
    const ord = [...eventos].sort((x, y) => (dia(x.fecha) < dia(y.fecha) ? -1 : 1));
    const grupos = [];
    ord.forEach((e) => {
      const g = grupos[grupos.length - 1];
      if (g && difDias(g[g.length - 1].fecha, e.fecha) <= VENTANA_DIAS) g.push(e);
      else grupos.push([e]);
    });
    return grupos.filter((g) => g.length >= 2);
  };

  const problemas = useMemo(() => {
    // 1) un evento por orden; varias órdenes del mismo problema el mismo día cuentan como una sola
    const porUnidad = {};
    ordenes.forEach((o) => {
      if (!o.patente || !o.motivo || esCubierta(o.motivo)) return;
      const tk = tokens(o.motivo);
      if (!tk.length) return;
      const repuestosOrden = movimientos
        .filter((m) => m.ordenId === o.id && m.tipo === "egreso" && !esCubierta(nombreProd(m.productoId)))
        .map((m) => nombreProd(m.productoId));
      const partes = [...new Set(repuestosOrden)];
      if (o.notaCierre && o.notaCierre.trim()) partes.push(`nota: ${o.notaCierre.trim()}`);
      (porUnidad[o.patente] = porUnidad[o.patente] || []).push({ fecha: dia(o.fechaApertura), motivo: o.motivo.trim(), tk, detalle: partes.join(", ") });
    });
    const res = [];
    Object.entries(porUnidad).forEach(([patente, evs]) => {
      // 2) agrupar los motivos parecidos
      const familias = [];
      evs.forEach((e) => {
        const f = familias.find((x) => mismoProblema(x.tk, e.tk));
        if (f) f.eventos.push(e); else familias.push({ tk: e.tk, motivo: e.motivo, eventos: [e] });
      });
      familias.forEach((f) => {
        // un solo evento por día (si hay dos órdenes iguales el mismo día, es la misma tarea)
        const porDia = {};
        f.eventos.forEach((e) => { if (!porDia[e.fecha]) porDia[e.fecha] = e; else if (e.detalle && !porDia[e.fecha].detalle) porDia[e.fecha] = e; });
        gruposEnVentana(Object.values(porDia)).forEach((g) => res.push({ patente, motivo: f.motivo, eventos: g }));
      });
    });
    return res.sort((a, b) => b.eventos.length - a.eventos.length || (a.patente < b.patente ? -1 : 1));
  }, [ordenes, movimientos, productos]);

  const repuestos = useMemo(() => {
    // un evento por orden (o por día si no tiene orden); no cuentan cubiertas ni "REPARACION" (no es un repuesto: reúne arreglos distintos)
    const por = {};
    movimientos
      .filter((m) => m.tipo === "egreso" && m.patente && m.productoId && !esCubierta(nombreProd(m.productoId)) && !normalizarBusqueda(nombreProd(m.productoId)).includes("reparacion"))
      .forEach((m) => {
        const key = m.patente + "||" + m.productoId;
        if (!por[key]) por[key] = { patente: m.patente, productoId: m.productoId, eventos: {} };
        const ord = m.ordenId ? ordenes.find((o) => o.id === m.ordenId) : null;
        const det = [ord && ord.motivo, m.nota, ord && ord.notaCierre].filter((t) => t && String(t).trim()).join(" · ");
        const clave = m.ordenId || dia(m.fecha);
        const ev = por[key].eventos[clave];
        if (ev) ev.cantidad += m.cantidad || 0;
        else por[key].eventos[clave] = { fecha: dia(m.fecha), detalle: det, cantidad: m.cantidad || 0 };
      });
    const res = [];
    Object.values(por).forEach((x) => {
      // varias órdenes el mismo día con el mismo repuesto se cuentan una vez
      const porDia = {};
      Object.values(x.eventos).forEach((e) => { if (!porDia[e.fecha]) porDia[e.fecha] = { ...e }; else { porDia[e.fecha].cantidad += e.cantidad; if (!porDia[e.fecha].detalle) porDia[e.fecha].detalle = e.detalle; } });
      gruposEnVentana(Object.values(porDia)).forEach((g) =>
        res.push({ patente: x.patente, productoId: x.productoId, veces: g.length, cantidad: g.reduce((s, e) => s + e.cantidad, 0), fechas: g.map((e) => e.fecha), detalles: g })
      );
    });
    return res.sort((a, b) => b.veces - a.veces || (a.patente < b.patente ? -1 : 1));
  }, [movimientos, productos, ordenes]);

  const LIM = 10;
  const lista = (arr) => (verTodo ? arr : arr.slice(0, LIM));
  const fechasTxt = (f) => f.map((d) => formatShort(d)).join(" · ");

  return (
    <div className="mt-4 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
      <h3 className="text-sm font-semibold text-slate-900 mb-1 flex items-center gap-2">
        <AlertTriangle size={14} className="text-amber-600" /> Unidades con problemas repetidos
      </h3>
      <p className="text-xs text-slate-500 mb-3">
        Unidades donde el mismo problema (motivo de apertura de orden) o el mismo repuesto se repite 2 veces o más dentro de 90 días. Cuenta una vez por día y no incluye cubiertas ni "REPARACION" como repuesto.
      </p>

      <p className="text-xs font-semibold text-slate-700 mb-1">Mismo problema en la orden de apertura</p>
      {problemas.length === 0 ? (
        <p className="text-xs text-slate-400 mb-3">Sin repeticiones por ahora.</p>
      ) : (
        <ul className="space-y-1 mb-3">
          {lista(problemas).map((x, i) => (
            <li key={i} className="text-xs border border-slate-100 rounded-lg px-2 py-1.5">
              <div className="flex justify-between gap-2">
                <span className="font-medium text-slate-900">{etiquetaUnidad(x.patente)} — {x.motivo}</span>
                <span className="font-bold text-amber-700 whitespace-nowrap">{x.eventos.length} veces</span>
              </div>
              <div className="text-slate-500">
                {x.eventos.map((e, j) => (
                  <div key={j}>
                    {formatShort(e.fecha)} — {e.detalle || "sin detalle cargado"}
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs font-semibold text-slate-700 mb-1">Mismo repuesto cambiado más de una vez</p>
      {repuestos.length === 0 ? (
        <p className="text-xs text-slate-400">Sin repeticiones por ahora.</p>
      ) : (
        <ul className="space-y-1">
          {lista(repuestos).map((x, i) => (
            <li key={i} className="text-xs border border-slate-100 rounded-lg px-2 py-1.5">
              <div className="flex justify-between gap-2">
                <span className="font-medium text-slate-900">{etiquetaUnidad(x.patente)} — {nombreProd(x.productoId)}</span>
                <span className="font-bold text-amber-700 whitespace-nowrap">{x.veces} veces · {x.cantidad} u.</span>
              </div>
              {normalizarBusqueda(nombreProd(x.productoId)).includes("reparacion") ? (
                <div className="text-slate-500">
                  {x.detalles.map((e, j) => (
                    <div key={j}>
                      {formatShort(e.fecha)} — {e.detalle || "sin detalle cargado"}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-slate-500">{fechasTxt(x.fechas)}</div>
              )}
            </li>
          ))}
        </ul>
      )}

      {(problemas.length > LIM || repuestos.length > LIM) && (
        <button onClick={() => setVerTodo(!verTodo)} className="mt-2 text-xs text-blue-600 underline">
          {verTodo ? "Ver menos" : "Ver todo"}
        </button>
      )}
    </div>
  );
}

function AnalisisMecanico({ movimientos, productos, talleresExternos }) {
  const productoNombre = (id) => productos.find((p) => p.id === id)?.nombre || "(repuesto eliminado)";
  const DIAS_VENTANA = 30;

  const preventivosFallidos = useMemo(() => {
    const porUnidad = {};
    movimientos
      .filter((m) => m.tipo === "egreso" && m.patente && m.fecha)
      .forEach((m) => {
        if (!porUnidad[m.patente]) porUnidad[m.patente] = [];
        porUnidad[m.patente].push({
          fecha: m.fecha,
          tipo: m.accion === "correctiva" ? "correctiva" : "preventiva",
          ordenId: m.ordenId || "",
          productoId: m.productoId || "",
          detalle: productoNombre(m.productoId),
        });
      });
    talleresExternos
      .filter((t) => (t.patente || t.numeroUnidad) && t.fecha)
      .forEach((t) => {
        const key = t.patente || t.numeroUnidad;
        if (!porUnidad[key]) porUnidad[key] = [];
        porUnidad[key].push({
          fecha: t.fecha,
          tipo: "correctiva",
          detalle: t.trabajoRealizado || "visita a taller externo",
        });
      });

    const resultado = [];
    const vistos = new Set();
    Object.entries(porUnidad).forEach(([patente, eventos]) => {
      const ordenados = [...eventos].sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
      ordenados.forEach((ev, idx) => {
        if (!ev.productoId) return; // el primero tiene que ser un repuesto del pañol
        const fechaPrev = new Date(ev.fecha + "T00:00:00");
        for (let j = idx + 1; j < ordenados.length; j++) {
          const siguiente = ordenados[j];
          if (siguiente.tipo !== "correctiva") continue;
          if (ev.ordenId && siguiente.ordenId && ev.ordenId === siguiente.ordenId) continue; // misma orden: es el mismo trabajo, no cuenta
          const fechaFalla = new Date(siguiente.fecha + "T00:00:00");
          const dias = Math.round((fechaFalla - fechaPrev) / 86400000);
          if (dias > DIAS_VENTANA) break;
          if (dias < 0 || !mismoRepuesto(ev, siguiente)) continue; // solo si es el mismo repuesto
          const clave = [patente, ev.fecha, ev.detalle, siguiente.fecha, siguiente.detalle].join("|");
          if (!vistos.has(clave)) {
            vistos.add(clave);
            resultado.push({
              patente,
              fechaPreventivo: ev.fecha,
              repuestoPreventivo: ev.detalle,
              tipoPrev: ev.tipo,
              fechaFalla: siguiente.fecha,
              detalleFalla: siguiente.detalle,
              dias,
            });
          }
          break; // solo miro la correctiva relacionada mas cercana despues del preventivo
        }
      });
    });
    return resultado.sort((a, b) => (a.fechaFalla < b.fechaFalla ? 1 : -1));
  }, [movimientos, talleresExternos, productos]);

  const analisis = useMemo(() => {
    const porUnidad = {};

    const asegurar = (key) => {
      if (!key) return null;
      if (!porUnidad[key]) {
        porUnidad[key] = {
          patente: key,
          gastoRepuestos: 0,
          gastoExterno: 0,
          visitasExterno: 0,
          motivosExterno: {},
          repuestosRecurrentes: {},
        };
      }
      return porUnidad[key];
    };

    movimientos
      .filter((m) => m.tipo === "egreso" && m.patente)
      .forEach((m) => {
        const u = asegurar(m.patente);
        u.gastoRepuestos += m.importe || 0;
        const nombre = productoNombre(m.productoId);
        u.repuestosRecurrentes[nombre] = (u.repuestosRecurrentes[nombre] || 0) + 1;
      });

    talleresExternos.forEach((t) => {
      const key = t.patente || t.numeroUnidad;
      const u = asegurar(key);
      if (!u) return;
      u.gastoExterno += t.importe || 0;
      u.visitasExterno += 1;
      const motivo = normalizarTexto(t.trabajoRealizado) || "(sin detalle)";
      u.motivosExterno[motivo] = (u.motivosExterno[motivo] || 0) + 1;
    });

    const unidades = Object.values(porUnidad).map((u) => {
      const repuestosReincidentes = Object.entries(u.repuestosRecurrentes).filter(([, n]) => n >= 2);
      const motivosReincidentes = Object.entries(u.motivosExterno).filter(([, n]) => n >= 2);
      const gastoTotal = u.gastoRepuestos + u.gastoExterno;
      const alerta = u.visitasExterno >= 2 || repuestosReincidentes.length > 0 || motivosReincidentes.length > 0;
      return { ...u, gastoTotal, repuestosReincidentes, motivosReincidentes, alerta };
    });

    return unidades.filter((u) => u.alerta).sort((a, b) => b.gastoTotal - a.gastoTotal);
  }, [movimientos, talleresExternos, productos]);

  if (analisis.length === 0 && preventivosFallidos.length === 0) {
    return (
      <div className="mt-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          <Wrench size={12} /> Mirada de taller — unidades a evaluar
        </p>
        <p className="text-sm text-gray-600">
          Todavía no hay ninguna unidad con reincidencias claras (mismo repuesto repetido 2 veces, mismo
          motivo de taller externo repetido, o 2+ visitas a taller externo), ni preventivos seguidos de una
          rotura. A medida que se cargue el día a día, esto se va a ir completando solo.
        </p>
      </div>
    );
  }

  return (
    <>
      {analisis.length > 0 && (
        <div className="mt-4 rounded-lg border-2 border-amber-400 bg-amber-50/40 p-4 shadow-sm">
          <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-700">
            <Wrench size={12} /> Mirada de taller — unidades a evaluar
          </p>
          <div className="space-y-3">
            {analisis.map((u) => (
              <div key={u.patente} className="rounded-md border border-amber-200 bg-white p-3">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold uppercase text-slate-900">{fmtUB(u.numero, u.patente)}</span>
                  <span className="text-xs font-semibold text-gray-600">
                    Gasto acumulado: {formatMoney(u.gastoTotal)}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-slate-800">
                  {u.visitasExterno >= 2 && (
                    <>
                      Fue <b>{u.visitasExterno} veces</b> a taller externo en total ({formatMoney(u.gastoExterno)}).{" "}
                    </>
                  )}
                  {u.motivosReincidentes.length > 0 && (
                    <>
                      Se repite el mismo motivo de ingreso a taller externo:{" "}
                      {u.motivosReincidentes.map(([motivo, n], i) => (
                        <span key={motivo}>
                          {i > 0 && ", "}
                          "{motivo}" ({n} veces)
                        </span>
                      ))}
                      .{" "}
                    </>
                  )}
                  {u.repuestosReincidentes.length > 0 && (
                    <>
                      Se le viene cambiando el mismo repuesto varias veces:{" "}
                      {u.repuestosReincidentes.map(([nombre, n], i) => (
                        <span key={nombre}>
                          {i > 0 && ", "}
                          {nombre} ({n} veces)
                        </span>
                      ))}
                      .{" "}
                    </>
                  )}
                </p>
                <p className="mt-1.5 text-xs italic text-amber-800">
                  Lectura mecánica: esta reincidencia sugiere que no es un problema puntual — conviene evaluar si
                  es una falla de fondo que conviene resolver de una vez, o si el costo acumulado ya justifica
                  analizar la venta de la unidad en vez de seguir invirtiendo en ella.
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {preventivosFallidos.length > 0 && (
        <div className="mt-4 rounded-lg border-2 border-red-400 bg-red-50/40 p-4 shadow-sm">
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-700">
            <Wrench size={12} /> Repuestos que se repitieron en órdenes distintas
          </p>
          <p className="mb-3 text-xs text-red-700">
            Mismo repuesto en la misma unidad, en órdenes distintas, que se volvió a cambiar como correctivo dentro de los {DIAS_VENTANA} días
            siguientes. No se cuentan repuestos de la misma orden, ni mano de obra genérica como "reparación".
          </p>
          <div className="space-y-3">
            {preventivosFallidos.map((p, i) => (
              <div key={i} className="rounded-md border border-red-200 bg-white p-3">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold uppercase text-slate-900">{patUB(p.patente)}</span>
                  <span className="text-xs font-semibold text-red-600">{p.dias} día{p.dias === 1 ? "" : "s"} después</span>
                </div>
                <p className="text-sm leading-relaxed text-slate-800">
                  El <b>{formatShort(p.fechaPreventivo)}</b> se le cambió{" "}
                  <b>{p.repuestoPreventivo}</b> ({p.tipoPrev === "correctiva" ? "correctivo" : "preventivo"}). El{" "}
                  <b>{formatShort(p.fechaFalla)}</b> hubo que cambiarlo de nuevo: <b>{p.detalleFalla}</b>.
                </p>
                <p className="mt-1.5 text-xs italic text-red-700">
                  Lectura mecánica: el cambio anterior no resolvió el problema — puede ser que no haya sido la
                  causa real de la falla, que el trabajo no se haya hecho bien, o que sea una avería distinta
                  y coincidente. Vale la pena revisarlo antes de seguir cambiando el mismo repuesto.
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function SolicitarAnulacion({ onSolicitar }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviado, setEnviado] = useState(false);

  if (enviado) {
    return <span className="text-[11px] font-semibold text-amber-600">Anulación solicitada</span>;
  }

  if (!abierto) {
    return (
      <button
        onClick={() => setAbierto(true)}
        className="flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700"
        title="Solicitar anulación por error de carga"
      >
        <AlertTriangle size={12} /> Anulación por error
      </button>
    );
  }

  return (
    <div className="rounded-md border border-red-200 bg-red-50 p-2">
      <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-red-700">
        ¿Por qué hay que anular esto?
      </p>
      <textarea
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        placeholder="Explicá brevemente el error, para que lo revise el administrador"
        rows={2}
        className="mb-1.5 w-full rounded border border-red-300 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-red-300 focus:outline-none focus:ring-1 focus:ring-red-300"
      />
      <div className="flex gap-1">
        <button
          onClick={() => {
            setAbierto(false);
            setMotivo("");
          }}
          className="flex-1 rounded bg-white px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
        >
          Cancelar
        </button>
        <button
          onClick={() => {
            if (!motivo.trim()) return;
            onSolicitar(motivo.trim());
            setEnviado(true);
          }}
          className="flex-1 rounded bg-red-600 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-red-700"
        >
          Anular
        </button>
      </div>
    </div>
  );
}

function AlertaBadge({ estado, dias, kmRest }) {
  const porKm = kmRest !== undefined && kmRest !== null;
  const map = {
    vencido: {
      label: porKm
        ? `Vencido hace ${Math.abs(kmRest).toLocaleString("es-AR")} km`
        : `Vencido hace ${Math.abs(dias)} día${Math.abs(dias) === 1 ? "" : "s"}`,
      cls: "border-red-400 bg-red-50 text-red-700",
    },
    por_vencer: {
      label: porKm
        ? `Vence en ${kmRest.toLocaleString("es-AR")} km`
        : `Vence en ${dias} día${dias === 1 ? "" : "s"}`,
      cls: "border-amber-400 bg-amber-50 text-amber-700",
    },
    vigente: {
      label: porKm ? `Vigente (${kmRest.toLocaleString("es-AR")} km)` : `Vigente (${dias} días)`,
      cls: "border-emerald-400 bg-emerald-50 text-emerald-700",
    },
    sin_fecha: { label: "Sin datos suficientes", cls: "border-gray-300 bg-gray-50 text-gray-700" },
  };
  const m = map[estado];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${m.cls}`}>
      {estado === "vencido" && <AlertTriangle size={11} />}
      {m.label}
    </span>
  );
}

// Geometría para el velocímetro circular del tanque: pct 0 = extremo izquierdo (180°), pct 100 = extremo derecho (0°)
function puntoGauge(cx, cy, r, pct) {
  const deg = 180 - pct * 1.8;
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy - r * Math.sin(rad) };
}
function arcoGauge(cx, cy, r, pctA, pctB) {
  const p1 = puntoGauge(cx, cy, r, pctA);
  const p2 = puntoGauge(cx, cy, r, pctB);
  return `M ${p1.x} ${p1.y} A ${r} ${r} 0 0 1 ${p2.x} ${p2.y}`;
}

// Última carga de nafta de la unidad que tenga km: devuelve { km, fecha }. Si hay varias el mismo día, toma la de mayor km.
function ultimaCargaConKm(combustible, patente) {
  if (!combustible || !patente) return null;
  const p = patente.trim().toUpperCase();
  const cargas = combustible.movimientos
    .filter((c) => c.tipo === "carga" && c.patente === p && c.km !== null && c.km !== undefined)
    .sort((a, b) => (a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : b.km - a.km));
  return cargas.length > 0 ? { km: cargas[0].km, fecha: cargas[0].fecha } : null;
}

function ultimoKmConocido(combustible, patente) {
  const c = ultimaCargaConKm(combustible, patente);
  return c ? c.km : null;
}

function AlertasManager({ alertas, ordenes, flota, onAdd, onRemove, onEditarKm, onSincronizarFechaAceite, puedeEliminar, combustible, esAdmin }) {
  const [tipo, setTipo] = useState(TIPOS_ALERTA[0]);
  const [asociadoA, setAsociadoA] = useState("");
  const [fechaUltimo, setFechaUltimo] = useState("");
  const [fechaVencimiento, setFechaVencimiento] = useState("");
  const [kmUltimo, setKmUltimo] = useState("");
  const [kmProximo, setKmProximo] = useState("");
  const [vencerManual, setVencerManual] = useState(false);
  const [nota, setNota] = useState("");

  // Para Cubiertas y Cambio de aceite y filtro: el segundo campo de km se calcula solo
  // (KM actuales + el intervalo tabulado), salvo que se edite a mano. Solo para Cubiertas: en
  // Cambio de aceite y filtro, "KM actual" es la lectura real de hoy, no un límite — no se auto-completa.
  const intervaloPorTipo = (t) => (t === "Cubiertas" ? KM_INTERVALO_CUBIERTA : null);
  useEffect(() => {
    const intervalo = intervaloPorTipo(tipo);
    if (intervalo === null || vencerManual) return;
    if (kmUltimo === "") {
      setKmProximo("");
      return;
    }
    const base = Math.round(parseArNumber(kmUltimo));
    setKmProximo(String(base + intervalo));
  }, [kmUltimo, tipo, vencerManual]);
  const [filtroTipo, setFiltroTipo] = useState("Todos");
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("Todos");
  const [editandoKmId, setEditandoKmId] = useState(null);
  const [editTipo, setEditTipo] = useState("");
  const [editKmUltimo, setEditKmUltimo] = useState("");
  const [editKmProximo, setEditKmProximo] = useState("");
  const [editVencerManual, setEditVencerManual] = useState(false);
  const [editAsociadoA, setEditAsociadoA] = useState("");

  const empezarEdicionKm = (a) => {
    setEditandoKmId(a.id);
    setEditTipo(a.tipo);
    setEditKmUltimo(a.kmUltimo !== null ? String(a.kmUltimo) : "");
    setEditKmProximo(a.kmProximo !== null ? String(a.kmProximo) : "");
    setEditVencerManual(false);
    setEditAsociadoA(a.asociadoA || "");
  };
  const cambiarEditKmUltimo = (valor) => {
    setEditKmUltimo(valor);
    const intervalo = intervaloPorTipo(editTipo);
    if (intervalo !== null && !editVencerManual) {
      setEditKmProximo(valor === "" ? "" : String(Math.round(parseArNumber(valor)) + intervalo));
    }
  };
  const cambiarEditKmProximo = (valor) => {
    setEditKmProximo(valor);
    if (intervaloPorTipo(editTipo) !== null) setEditVencerManual(true);
  };
  const guardarEdicionKm = (id) => {
    if (!editAsociadoA.trim()) return;
    onEditarKm(
      id,
      editKmUltimo === "" ? null : Math.round(parseArNumber(editKmUltimo)),
      editKmProximo === "" ? null : Math.round(parseArNumber(editKmProximo)),
      editAsociadoA.trim()
    );
    setEditandoKmId(null);
  };

  const submit = () => {
    if (!asociadoA.trim()) return;
    if (tipo !== "Cambio de aceite y filtro" && tipo !== "Cubiertas" && !fechaVencimiento) return;
    onAdd({
      tipo,
      asociadoA: asociadoA.trim(),
      fechaUltimo,
      fechaVencimiento,
      kmUltimo: kmUltimo === "" ? null : Math.round(parseArNumber(kmUltimo)),
      kmProximo: kmProximo === "" ? null : Math.round(parseArNumber(kmProximo)),
      nota: nota.trim(),
    });
    setAsociadoA("");
    setFechaUltimo("");
    setFechaVencimiento("");
    setKmUltimo("");
    setKmProximo("");
    setVencerManual(false);
    setNota("");
  };

  const enriquecidas = alertas.map((a) => ({ ...a, ...estadoAlertaCompleto(a, combustible) }));
  const vencidos = enriquecidas.filter((a) => a.estado === "vencido").length;
  const porVencer = enriquecidas.filter((a) => a.estado === "por_vencer").length;

  const filtradas = enriquecidas
    .filter((a) => filtroTipo === "Todos" || a.tipo === filtroTipo)
    .filter((a) => filtroEstado === "Todos" || a.estado === filtroEstado)
    .filter((a) => {
      const q = normalizarTexto(busqueda);
      if (!q) return true;
      const unidad = (flota || []).find((f) => f.patente === a.asociadoA);
      const texto = normalizarTexto(`${a.asociadoA} ${unidad ? `movil móvil ${unidad.numeroUnidad}` : ""}`);
      return texto.includes(q);
    })
    .sort((a, b) => {
      const orden = { vencido: 0, por_vencer: 1, sin_fecha: 2, vigente: 3 };
      if (orden[a.estado] !== orden[b.estado]) return orden[a.estado] - orden[b.estado];
      return (a.fechaVencimiento || "") < (b.fechaVencimiento || "") ? -1 : 1;
    });

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO.alertas}
        icon={AlertTriangle}
        title="Alertas / Vencimientos"
        subtitle="VTV, cambios de aceite y filtros, cubiertas, licencias de conducir y lo que necesites controlar por fecha"
      />

      {esAdmin && (
        <div className="mb-4 flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 p-3">
          <p className="text-xs text-slate-600">
            Actualiza la "Fecha último hecho" de Cambio de aceite y filtro con la orden de trabajo más reciente
            de cada unidad que mencione aceite o filtro.
          </p>
          <button
            onClick={onSincronizarFechaAceite}
            className="ml-3 shrink-0 rounded-md bg-slate-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-slate-800"
          >
            Sincronizar con órdenes
          </button>
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-center">
          <p className="text-2xl font-black text-red-700">{vencidos}</p>
          <p className="text-[11px] font-bold uppercase tracking-wide text-red-700">Vencidas</p>
        </div>
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-center">
          <p className="text-2xl font-black text-amber-700">{porVencer}</p>
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
            Por vencer (próx. {DIAS_POR_VENCER} días)
          </p>
        </div>
      </div>

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Registrar nuevo vencimiento
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Tipo
            </label>
            <select
              value={tipo}
              onChange={(e) => setTipo(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            >
              {TIPOS_ALERTA.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Unidad o persona *
            </label>
            <input
              value={asociadoA}
              onChange={(e) => setAsociadoA(e.target.value)}
              list="flota-patentes"
              placeholder="Ej: AB123CD o Diego Pérez"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Fecha último hecho
            </label>
            <input
              type="date"
              value={fechaUltimo}
              onChange={(e) => setFechaUltimo(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          {tipo !== "Cambio de aceite y filtro" && tipo !== "Cubiertas" && (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
                Vencimiento estimado *
              </label>
              <input
                type="date"
                value={fechaVencimiento}
                onChange={(e) => setFechaVencimiento(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Nota
            </label>
            <input
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Opcional"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          {(tipo === "Cambio de aceite y filtro" || tipo === "Cubiertas") && (
            <>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  <Gauge size={11} />{" "}
                  {tipo === "Cambio de aceite y filtro" ? "KM del último cambio" : "KM actuales"}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={kmUltimo}
                  onChange={(e) => setKmUltimo(e.target.value)}
                  placeholder="Ej: 85.000"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  <Gauge size={11} />{" "}
                  {tipo === "Cambio de aceite y filtro" ? "KM actual" : "KM a vencer"}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={kmProximo}
                  onChange={(e) => {
                    setKmProximo(e.target.value);
                    if (intervaloPorTipo(tipo) !== null) setVencerManual(true);
                  }}
                  placeholder={tipo === "Cambio de aceite y filtro" ? "Ej: 92.000" : "Ej: 95.000"}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                />
                {tipo === "Cambio de aceite y filtro" && (
                  <p className="mt-1 text-[10px] text-gray-700">
                    Es la lectura real de hoy, no un límite — se actualiza sola con cada carga de combustible de
                    esa unidad. La alerta salta cuando pasen {KM_INTERVALO_ACEITE.toLocaleString("es-AR")} km
                    desde el último cambio.
                  </p>
                )}
                {tipo === "Cubiertas" && (
                  <p className="mt-1 text-[10px] text-gray-700">
                    {vencerManual
                      ? "Editado a mano — ya no se recalcula solo."
                      : `Se completa solo como KM actuales + ${KM_INTERVALO_CUBIERTA.toLocaleString("es-AR")}. Se compara contra el último KM cargado en Combustible para avisar cuando esté vencida o por vencer.`}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={submit}
          className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <Plus size={16} /> Registrar vencimiento
        </button>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por patente o N° de unidad…"
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-gray-600 hover:text-gray-900"
              title="Borrar búsqueda"
            >
              <X size={14} />
            </button>
          )}
        </div>
        <div className="flex gap-1">
          {["Todos", ...TIPOS_ALERTA].map((t) => (
            <button
              key={t}
              onClick={() => setFiltroTipo(t)}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide transition ${
                filtroTipo === t ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          {[
            { key: "Todos", label: "Todos" },
            { key: "vencido", label: "Vencidos" },
            { key: "por_vencer", label: "Por vencer" },
            { key: "vigente", label: "Vigentes" },
          ].map((o) => (
            <button
              key={o.key}
              onClick={() => setFiltroEstado(o.key)}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide transition ${
                filtroEstado === o.key ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {filtradas.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          No hay vencimientos que coincidan.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <th className="px-3 py-2">Tipo</th>
                <th className="px-3 py-2">Unidad / Persona</th>
                <th className="px-3 py-2">Último hecho</th>
                <th className="px-3 py-2">Vencimiento</th>
                <th className="px-3 py-2">KM (último → próximo)</th>
                <th className="px-3 py-2">Estado</th>
                <th className="px-3 py-2">Nota</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((a) => {
                const esAceite = a.tipo === "Cambio de aceite y filtro";
                const esCubiertasKm = a.tipo === "Cubiertas";
                const cargaRef = esAceite ? ultimaCargaConKm(combustible, a.asociadoA) : null;
                const kmProximoMostrado = esAceite && cargaRef ? cargaRef.km : a.kmProximo;
                let kmRestantes = null;
                if (esAceite) {
                  if (a.kmUltimo !== null && kmProximoMostrado !== null) {
                    kmRestantes = a.kmUltimo + KM_INTERVALO_ACEITE - kmProximoMostrado;
                  }
                } else {
                  const kmActualComb = ultimoKmConocido(combustible, a.asociadoA);
                  kmRestantes = a.kmProximo !== null && kmActualComb !== null ? a.kmProximo - kmActualComb : null;
                }
                const editando = editandoKmId === a.id;
                return (
                  <tr key={a.id} className="border-b border-gray-100 last:border-0">
                    <td className="px-3 py-2 font-semibold text-slate-900">{a.tipo}</td>
                    <td className="px-3 py-2 text-slate-800">
                      {editando ? (
                        <input
                          value={editAsociadoA}
                          onChange={(e) => setEditAsociadoA(e.target.value)}
                          list="flota-patentes"
                          className="w-28 rounded border border-slate-300 px-1.5 py-0.5 text-[11px] uppercase"
                        />
                      ) : (
                        patUB(a.asociadoA)
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-gray-700">{formatShort(a.fechaUltimo) || "—"}</td>
                    <td className="px-3 py-2 font-mono text-xs text-gray-600">
                      {esAceite || esCubiertasKm ? "por KM" : formatShort(a.fechaVencimiento)}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-600">
                      {editando ? (
                        <div className="flex flex-col gap-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editKmUltimo}
                            onChange={(e) => cambiarEditKmUltimo(e.target.value)}
                            placeholder={esCubiertasKm ? "KM actuales" : "KM último"}
                            className="w-24 rounded border border-slate-300 px-1.5 py-0.5 text-[11px]"
                          />
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editKmProximo}
                            onChange={(e) => cambiarEditKmProximo(e.target.value)}
                            placeholder={esAceite ? "KM actual" : "KM a vencer"}
                            className="w-24 rounded border border-slate-300 px-1.5 py-0.5 text-[11px]"
                          />
                          <div className="flex gap-1">
                            <button
                              onClick={() => guardarEdicionKm(a.id)}
                              className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white"
                            >
                              Guardar
                            </button>
                            <button
                              onClick={() => setEditandoKmId(null)}
                              className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-gray-600"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      ) : a.kmUltimo !== null || a.kmProximo !== null ? (
                        <>
                          <span className="font-mono">
                            {esAceite ? "Últ.: " : esCubiertasKm ? "Actuales: " : ""}
                            {a.kmUltimo !== null ? a.kmUltimo.toLocaleString("es-AR") : "?"}
                            {esAceite ? " / Act.: " : esCubiertasKm ? " / A vencer: " : " → "}
                            {kmProximoMostrado !== null ? kmProximoMostrado.toLocaleString("es-AR") : "?"}
                          </span>
                          {cargaRef && (
                            <div className="text-[10px] text-gray-600">
                              Último km de nafta: {cargaRef.km.toLocaleString("es-AR")} ({formatShort(cargaRef.fecha)})
                            </div>
                          )}
                          {esAceite && a.kmUltimo !== null && (
                            <div className="text-[10px] text-gray-600">
                              vence a los {(a.kmUltimo + KM_INTERVALO_ACEITE).toLocaleString("es-AR")} km
                            </div>
                          )}
                          {kmRestantes !== null && (
                            <div className={`mt-0.5 font-semibold ${kmRestantes <= 0 ? "text-red-600" : kmRestantes <= 1000 ? "text-amber-600" : "text-gray-700"}`}>
                              {kmRestantes <= 0
                                ? `Se pasó ${Math.abs(kmRestantes).toLocaleString("es-AR")} km`
                                : `Faltan ${kmRestantes.toLocaleString("es-AR")} km`}
                            </div>
                          )}
                          {esAdmin && (
                            <button
                              onClick={() => empezarEdicionKm(a)}
                              className="mt-0.5 text-[10px] font-semibold text-slate-700 underline hover:text-slate-800"
                            >
                              corregir unidad / km
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          —
                          {esAdmin && (
                            <button
                              onClick={() => empezarEdicionKm(a)}
                              className="ml-2 text-[10px] font-semibold text-slate-700 underline hover:text-slate-800"
                            >
                              cargar unidad / km
                            </button>
                          )}
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <AlertaBadge estado={a.estado} dias={a.dias} kmRest={a.kmRest !== undefined ? a.kmRest : null} />
                    </td>
                    <td className="max-w-[8rem] truncate px-3 py-2 text-xs text-gray-700" title={a.nota}>
                      {a.nota || "—"}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {puedeEliminar && (
                        <button
                          onClick={() => onRemove(a.id)}
                          className="rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600"
                          title="Eliminar"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function RevisionAnulaciones({ solicitudes, onAprobar, onRechazar }) {
  const [vista, setVista] = useState("pendientes");
  const [resolucion, setResolucion] = useState({});

  const pendientes = solicitudes.filter((s) => s.estado === "pendiente");
  const resueltas = solicitudes.filter((s) => s.estado !== "pendiente");
  const lista = (vista === "pendientes" ? pendientes : resueltas).sort((a, b) =>
    a.fecha + a.hora < b.fecha + b.hora ? 1 : -1
  );

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO.anulaciones}
        icon={AlertTriangle}
        title="Anulaciones solicitadas"
        subtitle={`${pendientes.length} pendiente${pendientes.length === 1 ? "" : "s"} de revisión`}
      />

      <div className="mb-4 flex gap-1">
        <button
          onClick={() => setVista("pendientes")}
          className={`rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
            vista === "pendientes" ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Pendientes ({pendientes.length})
        </button>
        <button
          onClick={() => setVista("resueltas")}
          className={`rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
            vista === "resueltas" ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Resueltas ({resueltas.length})
        </button>
      </div>

      {lista.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          {vista === "pendientes" ? "No hay solicitudes pendientes." : "Todavía no se resolvió ninguna."}
        </p>
      ) : (
        <div className="space-y-3">
          {lista.map((s) => (
            <div key={s.id} className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                  {s.usuario}
                </span>
                <span className="font-mono text-xs text-gray-700">
                  {formatShort(s.fecha)} {s.hora}
                </span>
              </div>
              <p className="mb-1 text-sm font-semibold text-slate-900">{s.detalle}</p>
              <p className="mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                <span className="font-bold uppercase tracking-wide">Motivo: </span>
                {s.motivo}
              </p>

              {s.estado === "pendiente" ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    value={resolucion[s.id] || ""}
                    onChange={(e) => setResolucion({ ...resolucion, [s.id]: e.target.value })}
                    placeholder="Nota de resolución (opcional)"
                    className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-300"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => onRechazar(s.id, resolucion[s.id] || "")}
                      className="rounded-md bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-gray-600 hover:bg-gray-200"
                    >
                      Rechazar
                    </button>
                    <button
                      onClick={() => onAprobar(s.id, resolucion[s.id] || "")}
                      className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-red-700"
                    >
                      Aprobar y anular
                    </button>
                  </div>
                </div>
              ) : (
                <p
                  className={`rounded-md px-3 py-2 text-xs font-semibold ${
                    s.estado === "aprobada"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-gray-100 text-gray-600"
                  }`}
                >
                  {s.estado === "aprobada" ? "✓ Aprobada y anulada" : "✕ Rechazada"} el {formatShort(s.fechaResolucion)}
                  {s.resolucion ? ` — ${s.resolucion}` : ""}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function parseLineaFlota(line) {
  if (!line.trim()) return null;
  let cols;
  if (line.includes("\t")) {
    cols = line.split("\t").map((p) => p.trim());
  } else {
    cols = line.split(/\s{2,}/).map((p) => p.trim()).filter((p) => p !== "");
    if (cols.length < 2) return null;
  }
  const [numero = "", patenteRaw = "", numeroChasis = "", numeroMotor = "", marca = "", anio = ""] = cols;
  // saco textos como "Movil", "Nº", "N°" y dejo solo el numero
  const soloNumero = numero.replace(/[^\d]/g, "");
  const patente = patenteRaw.replace(/\s+/g, "").toUpperCase();
  if (!soloNumero || !patente) return null;
  return {
    numeroUnidad: soloNumero,
    patente,
    numeroChasis: numeroChasis.trim(),
    numeroMotor: numeroMotor.trim(),
    marca: marca.trim(),
    anio: anio.replace(/[^\d]/g, ""),
  };
}

function CubiertaCard({ c, esAdmin, draggable = true, onDragStart, compacta = false }) {
  const esStock = c.ubicacion === "stock";
  const pillEstado =
    c.estado === "vencida"
      ? { label: "VENCIDA", cls: "bg-red-600 text-white" }
      : c.estado === "nueva"
      ? { label: "NUEVA", cls: "bg-emerald-500 text-white" }
      : { label: "EN USO", cls: "bg-sky-500 text-white" };

  if (esStock) {
    return (
      <div
        draggable={draggable}
        onDragStart={draggable ? (e) => onDragStart(e, c.id) : undefined}
        className={`relative cursor-grab rounded-lg bg-slate-900 text-center shadow-sm active:cursor-grabbing ${compacta ? "p-2" : "p-2.5"}`}
        title={draggable ? "Arrastrá esta cubierta" : ""}
      >
        <span
          className={`absolute -top-1.5 -right-1.5 rounded-full px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-wide shadow ${pillEstado.cls}`}
        >
          {pillEstado.label}
        </span>
        <p className={`${compacta ? "text-sm leading-tight" : "text-xs"} font-black text-white`}>{c.codigo}</p>
        <p className={`${compacta ? "text-xs leading-tight" : "text-[10px]"} font-bold text-amber-400`}>{c.marca}</p>
        {!compacta && <p className="text-[10px] text-slate-300">{c.medida}</p>}
        <p className={`${compacta ? "text-xs leading-tight" : "text-[10px]"} text-slate-200`}>{c.kmActual.toLocaleString("es-AR")} km</p>
        {esAdmin && c.precioUnitario > 0 && (
          <p className={`${compacta ? "text-xs leading-tight" : "text-[10px]"} font-semibold text-slate-200`}>{formatMoney(c.precioUnitario)}</p>
        )}
      </div>
    );
  }

  const colorEstado =
    c.estado === "vencida"
      ? "border-red-400 bg-red-50"
      : c.estado === "nueva"
      ? "border-emerald-400 bg-white"
      : "border-sky-400 bg-white";
  return (
    <div
      draggable={draggable}
      onDragStart={draggable ? (e) => onDragStart(e, c.id) : undefined}
      className={`relative cursor-grab rounded-md border-2 text-center active:cursor-grabbing ${compacta ? "p-0.5" : "p-1.5"} ${colorEstado}`}
      title={draggable ? "Arrastrá esta cubierta" : ""}
    >
      <span
        className={`absolute -top-1.5 -right-1.5 rounded-full px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-wide shadow ${pillEstado.cls}`}
      >
        {pillEstado.label}
      </span>
      <p className={`${compacta ? "text-[10px] leading-tight" : "text-xs"} font-black text-slate-900`}>{c.codigo}</p>
      <p className={`${compacta ? "text-[9px] leading-tight" : "text-[10px]"} font-bold text-amber-600`}>{c.marca}</p>
      <p className={`${compacta ? "text-[9px] leading-tight" : "text-[10px]"} text-gray-700`}>{c.medida}</p>
      <p className={`${compacta ? "text-[9px] leading-tight" : "text-[10px]"} text-gray-600`}>{c.kmActual.toLocaleString("es-AR")} km</p>
      {!compacta && esAdmin && c.precioUnitario > 0 && (
        <p className="text-[10px] font-semibold text-gray-700">{formatMoney(c.precioUnitario)}</p>
      )}
      {c.ubicacion === "desecho" && c.motivo && (
        <p className="mt-1 rounded bg-red-100 px-1 py-0.5 text-[9px] text-red-700" title={c.motivo}>
          {c.motivo}
        </p>
      )}
    </div>
  );
}

function CubiertasManager({ cubiertas, flota, ordenes, onCargar, onMover, onCerrarOrden, onRemove, onCambiarCodigos, esAdmin, puedeEliminar }) {
  const [editCodigoId, setEditCodigoId] = useState(null);
  const [editCodigoVal, setEditCodigoVal] = useState("");
  const [mensajeCodigo, setMensajeCodigo] = useState("");
  const [bloqueAbierto, setBloqueAbierto] = useState(false);
  const [bloqueTexto, setBloqueTexto] = useState("");
  const [bloqueResultado, setBloqueResultado] = useState(null);
  const guardarCodigo = (c) => {
    const r = onCambiarCodigos([{ id: c.id, nuevo: editCodigoVal }]);
    if (r.errores.length) setMensajeCodigo(r.errores[0]);
    else setMensajeCodigo("");
    setEditCodigoId(null);
  };
  const aplicarBloque = () => {
    const pares = bloqueTexto
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const partes = l.split(/\s*(?:->|→|=>|;|,|\t|\s)\s*/).filter(Boolean);
        return { viejo: partes[0], nuevo: partes[1] };
      });
    setBloqueResultado(onCambiarCodigos(pares));
  };
  const [patente, setPatente] = useState("");
  const [codigo, setCodigo] = useState("");
  const [numeroArticulo, setNumeroArticulo] = useState("");
  const [marca, setMarca] = useState("");
  const [medida, setMedida] = useState("");
  const [cantidad, setCantidad] = useState("1");
  const [precio, setPrecio] = useState("");
  const [pendienteMontaje, setPendienteMontaje] = useState(null); // { cubiertaId, pos }
  const [kmMontaje, setKmMontaje] = useState("");
  const [fechaMontaje, setFechaMontaje] = useState(todayISO());
  const [dragOverZona, setDragOverZona] = useState(null);
  const [pendienteDesecho, setPendienteDesecho] = useState(null);
  const [motivoDesecho, setMotivoDesecho] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [query, setQuery] = useState("");
  const [notaCierre, setNotaCierre] = useState("");
  const [horasHombre, setHorasHombre] = useState("");
  const [ordenCerradaOk, setOrdenCerradaOk] = useState(false);
  const [numeroManual, setNumeroManual] = useState(false);

  // N° de artículo automatico: si ya existe una cubierta con la misma marca y medida, se reutiliza su numero
  // (es el mismo tipo de producto); si es un tipo nuevo, se sugiere el proximo numero libre.
  useEffect(() => {
    if (numeroManual) return;
    const m = marca.trim().toLowerCase();
    const d = medida.trim().toLowerCase();
    const existente =
      m && d
        ? cubiertas.find(
            (c) =>
              c.numeroArticulo &&
              c.marca.trim().toLowerCase() === m &&
              c.medida.trim().toLowerCase() === d
          )
        : null;
    setNumeroArticulo(existente ? existente.numeroArticulo : proximoNumeroArticulo(cubiertas));
  }, [marca, medida, cubiertas.length, numeroManual]);

  const submitCarga = () => {
    if (!codigo.trim()) return;
    const cant = Math.max(1, Math.round(parseArNumber(cantidad)) || 1);
    const base = codigo.trim().toUpperCase();
    const codigosExistentes = new Set(cubiertas.map((c) => c.codigo));
    for (let i = 1; i <= cant; i++) {
      let codigoFinal = cant === 1 ? base : `${base}-${i}`;
      // por si ese codigo ya existe (repuesto o carga anterior), lo corro hasta encontrar uno libre
      let n = i;
      while (codigosExistentes.has(codigoFinal)) {
        n++;
        codigoFinal = `${base}-${n}`;
      }
      codigosExistentes.add(codigoFinal);
      onCargar({
        codigo: codigoFinal,
        numeroArticulo: numeroArticulo.trim(),
        marca: marca.trim(),
        medida: medida.trim(),
        kmActual: 0,
        kmVencimiento: null,
        precioUnitario: parseArNumber(precio),
      });
    }
    setCodigo("");
    setNumeroManual(false);
    setMarca("");
    setMedida("");
    setCantidad("1");
    setPrecio("");
  };

  const stock = [...cubiertas]
    .filter((c) => c.ubicacion === "stock")
    .filter(
      (c) =>
        !query ||
        c.codigo.toLowerCase().includes(query.toLowerCase()) ||
        c.medida.toLowerCase().includes(query.toLowerCase()) ||
        c.marca.toLowerCase().includes(query.toLowerCase())
    )
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  const desecho = [...cubiertas].filter((c) => c.ubicacion === "desecho").sort((a, b) => a.codigo.localeCompare(b.codigo));

  const gruposStock = Object.values(
    cubiertas
      .filter((c) => c.estado !== "vencida")
      .reduce((acc, c) => {
        const key = `${c.marca || "Sin marca"}|${c.medida || "s/d"}`;
        if (!acc[key]) acc[key] = { marca: c.marca || "Sin marca", medida: c.medida || "s/d", disponibles: 0, total: 0 };
        acc[key].total += 1;
        if (c.ubicacion === "stock") acc[key].disponibles += 1;
        return acc;
      }, {})
  ).sort((a, b) => b.disponibles - a.disponibles);

  const columnasMedida = Object.entries(
    stock.reduce((acc, c) => {
      const m = c.medida || "s/d";
      (acc[m] = acc[m] || []).push(c);
      return acc;
    }, {})
  ).sort((a, b) => a[0].localeCompare(b[0]));

  const posicionCubierta = (pos) => cubiertas.find((c) => c.ubicacion === pos && c.patente === patente);
  const flotaInfo = flota.find((f) => f.patente === patente);
  const ordenAbierta = ordenes.find((o) => o.estado === "abierta" && o.patente === patente);

  const handleDragStart = (e, id) => {
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e, zona) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverZona(zona);
  };

  const mostrarError = (msg) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(""), 3500);
  };

  const handleDropPos = (e, pos) => {
    e.preventDefault();
    setDragOverZona(null);
    const id = e.dataTransfer.getData("text/plain");
    if (!id || !patente) return;
    const cub = cubiertas.find((c) => c.id === id);
    if (!cub) return;
    if (cub.estado === "vencida") {
      mostrarError("Una cubierta vencida no puede montarse — mandala al depósito de desecho.");
      return;
    }
    if (posicionCubierta(pos)) {
      mostrarError("Esa posición ya tiene una cubierta. Primero sacala al depósito de desecho.");
      return;
    }
    setPendienteMontaje({ cubiertaId: id, pos });
    setKmMontaje("");
    setFechaMontaje(todayISO());
  };

  const confirmarMontaje = () => {
    if (!pendienteMontaje || kmMontaje === "") return;
    const km = Math.round(parseArNumber(kmMontaje));
    if (km < 0) return;
    onMover(pendienteMontaje.cubiertaId, pendienteMontaje.pos, patente, "", km, fechaMontaje || todayISO());
    setPendienteMontaje(null);
    setKmMontaje("");
    setFechaMontaje(todayISO());
    setOrdenCerradaOk(false);
  };

  const handleDropDesecho = (e) => {
    e.preventDefault();
    setDragOverZona(null);
    const id = e.dataTransfer.getData("text/plain");
    if (!id) return;
    setPendienteDesecho(id);
    setMotivoDesecho("");
  };

  const handleDropStock = (e) => {
    e.preventDefault();
    setDragOverZona(null);
    const id = e.dataTransfer.getData("text/plain");
    if (!id) return;
    const cub = cubiertas.find((c) => c.id === id);
    if (cub && cub.estado === "vencida") {
      mostrarError("Una cubierta vencida no puede volver al pañol. Mandala a desecho.");
      return;
    }
    onMover(id, "stock", patente, "");
  };

  const confirmarDesecho = () => {
    if (!motivoDesecho.trim() || !pendienteDesecho || !patente) return;
    onMover(pendienteDesecho, "desecho", patente, motivoDesecho.trim());
    setPendienteDesecho(null);
    setMotivoDesecho("");
    setOrdenCerradaOk(false);
  };

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO.cubiertas}
        icon={Truck}
        title="Cubiertas"
        subtitle="Pañol de cubiertas por arrastre — stock separado de los repuestos"
      />

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Cargar cubierta nueva al pañol
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Código de cubierta *
            </label>
            <input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="Ej: FS-021"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
            {Number(cantidad) > 1 && (
              <p className="mt-1 text-[10px] text-gray-700">
                Con cantidad {'>'}1 se usa como base: se van a crear {codigo.trim() || "CODIGO"}-1,{" "}
                {codigo.trim() || "CODIGO"}-2, etc.
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              N° de artículo (automático, editable)
            </label>
            <input
              value={numeroArticulo}
              onChange={(e) => {
                setNumeroArticulo(e.target.value);
                setNumeroManual(true);
              }}
              placeholder="Automático"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Marca
            </label>
            <input
              value={marca}
              onChange={(e) => setMarca(e.target.value)}
              placeholder="Ej: Firestone"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Medida
            </label>
            <input
              value={medida}
              onChange={(e) => setMedida(e.target.value)}
              placeholder="Ej: 235/75 R17.5"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
              Cantidad
            </label>
            <input
              type="number"
              min="1"
              value={cantidad}
              onChange={(e) => setCantidad(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          {esAdmin && (
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
                Precio unitario
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
                placeholder="Ej: 350.000"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={submitCarga}
          className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          <Plus size={16} /> Agregar cubierta al pañol
        </button>
      </div>

      <div className="mb-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <label className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          <Truck size={11} /> Elegir unidad
        </label>
        <select
          value={patente}
          onChange={(e) => {
            setPatente(e.target.value);
            setOrdenCerradaOk(false);
          }}
          className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
        >
          <option value="">Elegí una unidad de la Flota</option>
          {[...flota]
            .sort((a, b) => Number(a.numeroUnidad) - Number(b.numeroUnidad))
            .map((f) => (
              <option key={f.id} value={f.patente}>
                {fmtUB(f.numeroUnidad, f.patente)}
              </option>
            ))}
        </select>
      </div>

      {errorMsg && (
        <p className="mb-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
          {errorMsg}
        </p>
      )}

      <div style={{ overflowX: "auto" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto minmax(280px, 1fr) minmax(7rem, 10rem)",
          gap: 12,
          alignItems: "stretch",
        }}
      >
        {/* Columnas izquierdas: pañol de cubiertas, una columna por cada medida */}
        <div style={{ minWidth: 0 }}>
          <div className="mb-3 flex items-center gap-2">
            <Search size={14} className="shrink-0 text-gray-600" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar cubierta..."
              style={{ minWidth: 0 }}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div
            onDragOver={(e) => handleDragOver(e, "stock")}
            onDragLeave={() => setDragOverZona(null)}
            onDrop={handleDropStock}
            className={`rounded-lg border-2 border-dashed p-2 ${
              dragOverZona === "stock" ? "border-amber-500 bg-amber-50" : "border-slate-300 bg-white"
            }`}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-800">
                <Package size={14} /> Pañol
              </p>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-sm font-bold text-slate-800">
                {stock.length}
              </span>
            </div>
            {onCambiarCodigos && (
              <div className="mb-2">
                <button
                  onClick={() => {
                    setBloqueAbierto(!bloqueAbierto);
                    setBloqueResultado(null);
                  }}
                  className="text-[11px] text-blue-600 underline"
                >
                  {bloqueAbierto ? "Cerrar cambio en bloque" : "Cambiar códigos en bloque"}
                </button>
                {mensajeCodigo && <p className="mt-1 text-[11px] text-red-600">{mensajeCodigo}</p>}
                {bloqueAbierto && (
                  <div className="mt-1 rounded border border-slate-300 bg-slate-50 p-2" style={{ maxWidth: 260 }}>
                    <p className="mb-1 text-[11px] text-slate-700">
                      Una cubierta por línea: <b>código viejo</b> y <b>código nuevo</b>, separados por espacio o coma.
                    </p>
                    <textarea
                      value={bloqueTexto}
                      onChange={(e) => setBloqueTexto(e.target.value)}
                      rows={6}
                      placeholder={"001-141 SELL-0141\n001-142 SELL-0142"}
                      className="w-full rounded border border-slate-300 bg-white p-1 text-xs"
                    />
                    <button onClick={aplicarBloque} className="mt-1 rounded bg-slate-800 px-2 py-1 text-xs font-semibold text-white">
                      Aplicar cambios
                    </button>
                    {bloqueResultado && (
                      <div className="mt-1 text-[11px]">
                        <p className="font-semibold text-emerald-700">{bloqueResultado.cambiadas} código(s) cambiado(s).</p>
                        {bloqueResultado.errores.map((e, i) => (
                          <p key={i} className="text-red-600">{e}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {stock.length === 0 ? (
              <p className="py-4 text-center text-xs text-gray-600" style={{ maxWidth: 170 }}>
                No hay cubiertas disponibles en el pañol.
              </p>
            ) : (
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                {columnasMedida.map(([medida, items]) => (
                  <div key={medida} style={{ width: 124, flexShrink: 0 }}>
                    <div className="mb-2 rounded-md bg-slate-900 px-2 py-2 text-center">
                      <p className="text-sm font-black leading-tight text-amber-400">{medida}</p>
                      <p className="mt-0.5 text-xs font-semibold text-slate-200">{items.length} en pañol</p>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                        maxHeight: 640,
                        overflowY: "auto",
                        padding: 6,
                      }}
                    >
                      {items.map((c) => (
                        <div key={c.id} className="relative">
                          {onCambiarCodigos && editCodigoId === c.id ? (
                            <div className="rounded-lg bg-slate-900 p-2">
                              <input
                                autoFocus
                                value={editCodigoVal}
                                onChange={(e) => setEditCodigoVal(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") guardarCodigo(c);
                                  if (e.key === "Escape") setEditCodigoId(null);
                                }}
                                className="w-full rounded border border-slate-300 bg-white px-1 py-1 text-center text-xs font-bold uppercase text-slate-900"
                              />
                              <div className="mt-1 flex justify-center gap-1">
                                <button onClick={() => guardarCodigo(c)} className="rounded bg-emerald-500 p-1 text-white" title="Guardar código">
                                  <Check size={12} />
                                </button>
                                <button onClick={() => setEditCodigoId(null)} className="rounded bg-gray-200 p-1 text-gray-700" title="Cancelar">
                                  <X size={12} />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <CubiertaCard c={c} esAdmin={esAdmin} onDragStart={handleDragStart} compacta />
                          )}
                          {onCambiarCodigos && editCodigoId !== c.id && (
                            <button
                              onClick={() => {
                                setEditCodigoId(c.id);
                                setEditCodigoVal(c.codigo);
                                setMensajeCodigo("");
                              }}
                              className="absolute -left-1.5 bottom-1 rounded-full bg-white p-0.5 text-gray-600 shadow ring-1 ring-gray-200 hover:text-blue-600"
                              title="Corregir código"
                            >
                              <Pencil size={11} />
                            </button>
                          )}
                          {puedeEliminar && (
                            <button
                              onClick={() => onRemove(c.id)}
                              className="absolute -left-1.5 -top-1.5 rounded-full bg-white p-0.5 text-gray-600 shadow ring-1 ring-gray-200 hover:text-red-600"
                              title="Eliminar cubierta"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Columna central: unidad seleccionada y camión */}
        <div style={{ minWidth: 0 }}>
          {!patente ? (
            <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
              Elegí una unidad arriba para ver y mover sus cubiertas.
            </p>
          ) : (
            <>
              {ordenAbierta && (
                <div className="mb-4 rounded-md border border-emerald-300 bg-emerald-50 p-3">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-800">
                    Orden abierta para esta unidad — {ordenAbierta.motivo}
                  </p>
                  {!ordenCerradaOk ? (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        value={notaCierre}
                        onChange={(e) => setNotaCierre(e.target.value)}
                        placeholder="Nota de cierre (qué se hizo)"
                        className="flex-1 rounded-md border border-emerald-300 bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
                      />
                      {esAdmin && <TiempoInput value={horasHombre} onChange={setHorasHombre} color="emerald" />}
                      <button
                        type="button"
                        onClick={() => {
                          onCerrarOrden(ordenAbierta.id, notaCierre.trim(), esAdmin ? parseHoras(horasHombre) : 0);
                          setOrdenCerradaOk(true);
                        }}
                        className="shrink-0 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-emerald-700"
                      >
                        Cerrar esta orden
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs font-semibold text-emerald-700">✓ Orden cerrada.</p>
                  )}
                </div>
              )}

              {pendienteMontaje && (
                <div className="mb-4 rounded-md border border-sky-300 bg-sky-50 p-3">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-sky-800">
                    Montando en {pendienteMontaje.pos} — KM actual de la unidad
                  </p>
                  <p className="mb-2 text-[11px] text-sky-700">
                    Con esto se calcula sola la alerta de vencimiento de esta cubierta, a los{" "}
                    {KM_INTERVALO_CUBIERTA.toLocaleString("es-AR")} km.
                  </p>
                  <div className="flex flex-wrap items-end gap-2">
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-sky-800">
                        KM de la unidad al colocarla
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={kmMontaje}
                        onChange={(e) => setKmMontaje(e.target.value)}
                        placeholder="Ej: 85.000"
                        className="w-40 rounded-md border border-sky-300 bg-white px-2 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-sky-800">
                        Fecha en que se colocó
                      </label>
                      <input
                        type="date"
                        value={fechaMontaje}
                        max={todayISO()}
                        disabled={!esAdmin}
                        onChange={(e) => setFechaMontaje(e.target.value)}
                        className="rounded-md border border-sky-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-400 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-600"
                      />
                    </div>
                    <button
                      onClick={confirmarMontaje}
                      disabled={kmMontaje === ""}
                      className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Confirmar montaje
                    </button>
                    <button
                      onClick={() => {
                        setPendienteMontaje(null);
                        setKmMontaje("");
                        setFechaMontaje(todayISO());
                      }}
                      className="rounded-md bg-white px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              <div className="mb-6 rounded-lg border border-gray-200 bg-slate-50 p-3">
                <p className="mb-4 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-700">
                  <Truck size={12} /> Camión — Vista superior — Posiciones de cubiertas
                </p>
                <div className="relative mx-auto" style={{ maxWidth: 320, aspectRatio: "300 / 480" }}>
                  <svg
                    viewBox="0 0 300 480"
                    className="absolute inset-0 h-full w-full"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    {/* sombra del camion */}
                    <rect x="50" y="8" width="200" height="454" rx="14" fill="#d6dbe1" />
                    {/* caja / carroceria */}
                    <rect x="55" y="100" width="190" height="352" rx="8" fill="#f4f6f8" stroke="#94a3b8" strokeWidth="2" />
                    {/* paragolpes / step traseros que sobresalen a los costados */}
                    <rect x="38" y="424" width="17" height="26" rx="3" fill="#1e293b" />
                    <rect x="245" y="424" width="17" height="26" rx="3" fill="#1e293b" />
                    <rect x="38" y="424" width="17" height="4" fill="#475569" />
                    <rect x="245" y="424" width="17" height="4" fill="#475569" />
                    {/* luces traseras rojas */}
                    <rect x="60" y="106" width="9" height="6" rx="1.5" fill="#dc2626" />
                    <rect x="231" y="106" width="9" height="6" rx="1.5" fill="#dc2626" />
                    <rect x="60" y="440" width="9" height="6" rx="1.5" fill="#dc2626" />
                    <rect x="231" y="440" width="9" height="6" rx="1.5" fill="#dc2626" />
                    {/* panel ondulado (rampa/step) cerca de la cabina, como en la foto */}
                    <rect x="150" y="118" width="80" height="68" rx="3" fill="#e9edf1" stroke="#cbd5e1" strokeWidth="1" />
                    {[0, 1, 2, 3, 4].map((i) => (
                      <line key={i} x1="156" y1={130 + i * 12} x2="224" y2={130 + i * 12} stroke="#cbd5e1" strokeWidth="1.25" />
                    ))}
                    {/* columna de luces ambar a un costado de la caja */}
                    {[0, 1, 2, 3, 4].map((i) => (
                      <circle key={i} cx="234" cy={200 + i * 24} r="3" fill="#f59e0b" />
                    ))}
                    {/* puertita de acceso con manija, como en la foto */}
                    <rect x="95" y="230" width="34" height="40" rx="3" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
                    <rect x="107" y="262" width="10" height="4" rx="1.5" fill="#94a3b8" />
                    {/* logo genérico: triangulo bicolor (rojo/blanco) + texto, sobre fondo negro */}
                    <rect x="90" y="285" width="115" height="44" rx="3" fill="#0f172a" />
                    <path d="M 113 314 L 122 292 L 122 314 Z" fill="#dc2626" />
                    <path d="M 122 292 L 131 314 L 122 314 Z" fill="#f8fafc" />
                    <text x="163" y="313" textAnchor="middle" fontSize="16" fontWeight="700" fill="#ffffff" fontFamily="Georgia, serif" letterSpacing="0.5">TALLER</text>
                    {/* linea divisoria de paneles */}
                    <line x1="55" y1="380" x2="245" y2="380" stroke="#cbd5e1" strokeWidth="1.25" />

                    {/* banda eje delantero */}
                    <rect x="88" y="108" width="124" height="20" rx="10" fill="#f59e0b" />
                    <text x="150" y="122" textAnchor="middle" fontSize="10" fontWeight="800" fill="#0f172a" letterSpacing="1">
                      EJE DELANTERO
                    </text>
                    {/* banda eje trasero */}
                    <rect x="88" y="352" width="124" height="20" rx="10" fill="#f59e0b" />
                    <text x="150" y="366" textAnchor="middle" fontSize="10" fontWeight="800" fill="#0f172a" letterSpacing="1">
                      EJE TRASERO
                    </text>

                    {/* cabina */}
                    <path d="M 84 8 Q 82 60 100 88 L 200 88 Q 218 60 216 8 Z" fill="#f8fafc" stroke="#94a3b8" strokeWidth="2" />
                    {/* parabrisas polarizado */}
                    <path d="M 94 14 Q 150 2 206 14 L 198 46 Q 150 36 102 46 Z" fill="#14532d" opacity="0.75" />
                    <path d="M 100 18 Q 150 9 200 18" stroke="#f8fafc" strokeWidth="1" opacity="0.4" fill="none" />
                    {/* espejo (uno solo, como en la foto) */}
                    <rect x="212" y="30" width="14" height="8" rx="2" fill="#1e293b" transform="rotate(20 219 34)" />
                    <line x1="216" y1="30" x2="222" y2="18" stroke="#1e293b" strokeWidth="2.5" />
                    {/* luces ambar del capot */}
                    <circle cx="100" cy="58" r="2.2" fill="#f59e0b" />
                    <circle cx="200" cy="58" r="2.2" fill="#f59e0b" />
                    {/* parrilla / paragolpes delantero cromado */}
                    <rect x="104" y="78" width="92" height="7" rx="2" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.75" />
                    {/* numero de unidad sobre la cabina, como el "7123" de la foto */}
                    <rect x="128" y="58" width="44" height="15" rx="3" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
                    <text x="150" y="69" textAnchor="middle" fontSize="10" fontWeight="800" fill="#0f172a" letterSpacing="0.5">
                      {flotaInfo ? flotaInfo.numeroUnidad : "—"}
                    </text>

                    {/* ruedas delanteras */}
                    <rect x="28" y="34" width="28" height="56" rx="5" fill="#1e293b" />
                    <circle cx="42" cy="62" r="7" fill="#cbd5e1" />
                    <circle cx="42" cy="62" r="3" fill="#64748b" />
                    <rect x="244" y="34" width="28" height="56" rx="5" fill="#1e293b" />
                    <circle cx="258" cy="62" r="7" fill="#cbd5e1" />
                    <circle cx="258" cy="62" r="3" fill="#64748b" />
                    {/* ruedas traseras (doble a cada lado) */}
                    <rect x="4" y="382" width="26" height="58" rx="5" fill="#1e293b" />
                    <circle cx="17" cy="411" r="6" fill="#cbd5e1" />
                    <circle cx="17" cy="411" r="2.5" fill="#64748b" />
                    <rect x="44" y="382" width="26" height="58" rx="5" fill="#1e293b" />
                    <circle cx="57" cy="411" r="6" fill="#cbd5e1" />
                    <circle cx="57" cy="411" r="2.5" fill="#64748b" />
                    <rect x="230" y="382" width="26" height="58" rx="5" fill="#1e293b" />
                    <circle cx="243" cy="411" r="6" fill="#cbd5e1" />
                    <circle cx="243" cy="411" r="2.5" fill="#64748b" />
                    <rect x="270" y="382" width="26" height="58" rx="5" fill="#1e293b" />
                    <circle cx="283" cy="411" r="6" fill="#cbd5e1" />
                    <circle cx="283" cy="411" r="2.5" fill="#64748b" />
                  </svg>

                  {[
                    { pos: "DEL-IZQ", left: 2, top: 4, width: 24, height: 15 },
                    { pos: "DEL-DER", left: 74, top: 4, width: 24, height: 15 },
                    { pos: "TRA-IZQ-EXT", left: -3, top: 76, width: 23, height: 17 },
                    { pos: "TRA-IZQ-INT", left: 20, top: 76, width: 23, height: 17 },
                    { pos: "TRA-DER-INT", left: 57, top: 76, width: 23, height: 17 },
                    { pos: "TRA-DER-EXT", left: 80, top: 76, width: 23, height: 17 },
                  ].map(({ pos, left, top, width, height }) => (
                    <div
                      key={pos}
                      onDragOver={(e) => handleDragOver(e, pos)}
                      onDragLeave={() => setDragOverZona(null)}
                      onDrop={(e) => handleDropPos(e, pos)}
                      style={{
                        position: "absolute",
                        left: `${left}%`,
                        top: `${top}%`,
                        width: `${width}%`,
                        height: `${height}%`,
                      }}
                      className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-0.5 text-center ${
                        dragOverZona === pos
                          ? "border-amber-500 bg-amber-50"
                          : posicionCubierta(pos)
                          ? "border-slate-300 bg-white/90"
                          : "border-slate-300 bg-white/60"
                      }`}
                    >
                      {posicionCubierta(pos) ? (
                        <div className="relative w-full">
                          <CubiertaCard c={posicionCubierta(pos)} esAdmin={esAdmin} onDragStart={handleDragStart} compacta />
                          {puedeEliminar && (
                            <button
                              onClick={() => onRemove(posicionCubierta(pos).id)}
                              className="absolute -left-1.5 -top-1.5 rounded-full bg-white p-0.5 text-gray-600 shadow ring-1 ring-gray-200 hover:text-red-600"
                              title="Eliminar cubierta"
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="rounded bg-white px-1.5 py-1 text-[8px] font-bold uppercase text-gray-600">
                          {pos}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-center text-[10px] text-gray-600">
                  Vista superior — arrastrá una cubierta del pañol a una posición, o de una posición al depósito de
                  desecho
                </p>
              </div>
            </>
          )}
        </div>

        {/* Columna de desecho */}
        <div style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
      <div
        onDragOver={(e) => handleDragOver(e, "desecho")}
        onDragLeave={() => setDragOverZona(null)}
        onDrop={handleDropDesecho}
        className={`flex-1 rounded-lg border-2 border-dashed p-2 md:p-3 ${
          dragOverZona === "desecho" ? "border-red-500 bg-red-50" : "border-red-300 bg-red-50/40"
        }`}
      >
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-700">
          <Trash2 size={12} /> Depósito de desecho ({desecho.length})
        </p>
        {pendienteDesecho && (
          <div className="mb-3 rounded-md border border-red-300 bg-white p-2">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-red-700">
              ¿Por qué se retira esta cubierta?
            </p>
            <textarea
              value={motivoDesecho}
              onChange={(e) => setMotivoDesecho(e.target.value)}
              placeholder="Ej: rotura, pinchadura, desgaste irregular..."
              rows={2}
              className="mb-1.5 w-full rounded border border-red-300 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-red-300 focus:outline-none focus:ring-1 focus:ring-red-300"
            />
            <div className="flex flex-col gap-1">
              <button
                onClick={() => {
                  setPendienteDesecho(null);
                  setMotivoDesecho("");
                }}
                className="flex-1 rounded bg-white px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                onClick={confirmarDesecho}
                className="flex-1 rounded bg-red-600 px-2 py-1 text-[11px] font-bold uppercase tracking-wide text-white hover:bg-red-700"
              >
                Confirmar retiro
              </button>
            </div>
          </div>
        )}
        {desecho.length === 0 ? (
          <p className="py-4 text-center text-xs text-red-400">
            Arrastrá acá las cubiertas vencidas o retiradas.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2">
            {desecho.map((c) => (
              <div key={c.id} className="relative">
                <CubiertaCard c={c} esAdmin={esAdmin} draggable={false} />
                {puedeEliminar && (
                  <button
                    onClick={() => onRemove(c.id)}
                    className="absolute -right-1 -top-1 rounded-full bg-white p-0.5 text-gray-600 shadow ring-1 ring-gray-200 hover:text-red-600"
                    title="Eliminar definitivamente"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
        </div>
      </div>
      </div>
    </div>
  );
}

function FlotaManager({ flota, onAdd, onBulkAdd, onRemove, onEditar, puedeEliminar }) {
  const [numeroUnidad, setNumeroUnidad] = useState("");
  const [patente, setPatente] = useState("");
  const [numeroChasis, setNumeroChasis] = useState("");
  const [numeroMotor, setNumeroMotor] = useState("");
  const [marca, setMarca] = useState("");
  const [anio, setAnio] = useState("");
  const [bulkAbierto, setBulkAbierto] = useState(false);
  const [bulkTexto, setBulkTexto] = useState("");
  const [bulkResultado, setBulkResultado] = useState(null);
  const [query, setQuery] = useState("");

  const [editandoId, setEditandoId] = useState(null);
  const [editNumeroUnidad, setEditNumeroUnidad] = useState("");
  const [editPatente, setEditPatente] = useState("");
  const [editMarca, setEditMarca] = useState("");
  const [editAnio, setEditAnio] = useState("");
  const [editChasis, setEditChasis] = useState("");
  const [editMotor, setEditMotor] = useState("");

  const empezarEdicion = (f) => {
    setEditandoId(f.id);
    setEditNumeroUnidad(f.numeroUnidad || "");
    setEditPatente(f.patente || "");
    setEditMarca(f.marca || "");
    setEditAnio(f.anio || "");
    setEditChasis(f.numeroChasis || "");
    setEditMotor(f.numeroMotor || "");
  };
  const cancelarEdicion = () => setEditandoId(null);
  const guardarEdicion = () => {
    if (!editNumeroUnidad.trim() || !editPatente.trim()) return;
    onEditar(editandoId, {
      numeroUnidad: editNumeroUnidad.trim().replace(/[^\d]/g, ""),
      patente: editPatente.trim().toUpperCase(),
      marca: editMarca.trim(),
      anio: editAnio.replace(/[^\d]/g, ""),
      numeroChasis: editChasis.trim(),
      numeroMotor: editMotor.trim(),
    });
    setEditandoId(null);
  };

  const submit = () => {
    if (!numeroUnidad.trim() || !patente.trim()) return;
    onAdd({
      numeroUnidad: numeroUnidad.trim().replace(/[^\d]/g, ""),
      patente: patente.trim().toUpperCase(),
      numeroChasis: numeroChasis.trim(),
      numeroMotor: numeroMotor.trim(),
      marca: marca.trim(),
      anio: anio.replace(/[^\d]/g, ""),
    });
    setNumeroUnidad("");
    setPatente("");
    setNumeroChasis("");
    setNumeroMotor("");
    setMarca("");
    setAnio("");
  };

  const aplicarBulk = () => {
    const lineas = bulkTexto.split("\n").map(parseLineaFlota).filter(Boolean);
    const yaExistentes = new Set(flota.map((f) => f.numeroUnidad));
    const nuevos = [];
    const repetidos = [];
    lineas.forEach((l) => {
      if (yaExistentes.has(l.numeroUnidad)) {
        repetidos.push(l.numeroUnidad);
      } else {
        yaExistentes.add(l.numeroUnidad);
        nuevos.push(l);
      }
    });
    onBulkAdd(nuevos);
    setBulkResultado({ creados: nuevos.length, repetidos });
    setBulkTexto("");
  };

  const filtrados = [...flota]
    .filter(
      (f) =>
        !query || f.patente.toLowerCase().includes(query.toLowerCase()) || f.numeroUnidad.includes(query)
    )
    .sort((a, b) => Number(a.numeroUnidad) - Number(b.numeroUnidad));

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO.flota}
        icon={Truck}
        title="Flota"
        subtitle={`${flota.length} unidad${flota.length === 1 ? "" : "es"} cargadas — listado maestro de N° de unidad y patente`}
      />

      <div className="mb-6 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-gray-700">
          Agregar unidad
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <input
            value={numeroUnidad}
            onChange={(e) => setNumeroUnidad(e.target.value)}
            placeholder="N° de unidad (ej: 114)"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          <input
            value={patente}
            onChange={(e) => setPatente(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && submit()}
            placeholder="Patente (ej: AA601AW)"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          <input
            value={marca}
            onChange={(e) => setMarca(e.target.value)}
            placeholder="Marca (ej: Ford)"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          <input
            value={anio}
            onChange={(e) => setAnio(e.target.value)}
            placeholder="Año (ej: 2018)"
            inputMode="numeric"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          <input
            value={numeroChasis}
            onChange={(e) => setNumeroChasis(e.target.value)}
            placeholder="N° de chasis"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
          <input
            value={numeroMotor}
            onChange={(e) => setNumeroMotor(e.target.value)}
            placeholder="N° de motor"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm uppercase text-slate-900 placeholder:text-slate-400 placeholder:normal-case focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
        <button
          type="button"
          onClick={submit}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 sm:w-auto"
        >
          <Plus size={16} /> Agregar
        </button>

        {!bulkAbierto ? (
          <button
            onClick={() => setBulkAbierto(true)}
            className="mt-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600 hover:text-slate-900"
          >
            <ClipboardPaste size={14} /> Carga masiva de flota
          </button>
        ) : (
          <div className="mt-3 rounded-md border border-gray-200 bg-gray-50 p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-gray-700">
                Pegá una línea por unidad: N° de unidad + patente, separados por tabulación. Opcional, en el
                mismo orden: N° de chasis, N° de motor, marca y año.
              </p>
              <button
                onClick={() => {
                  setBulkAbierto(false);
                  setBulkResultado(null);
                  setBulkTexto("");
                }}
                className="rounded p-1 text-gray-600 hover:bg-gray-200 hover:text-gray-600"
              >
                <X size={16} />
              </button>
            </div>
            <textarea
              value={bulkTexto}
              onChange={(e) => setBulkTexto(e.target.value)}
              placeholder={"114\tOJO 946\tJTD12345\tM998877\tFord\t2018\n125\tOTQ 049"}
              rows={5}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
            <button
              type="button"
              onClick={aplicarBulk}
              className="mt-2 flex items-center gap-1.5 rounded-md bg-slate-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              <Check size={16} /> Aplicar carga masiva
            </button>
            {bulkResultado && (
              <div className="mt-2 rounded-md border border-gray-200 bg-white p-2 text-xs">
                <p className="font-semibold text-emerald-700">
                  {bulkResultado.creados} unidad{bulkResultado.creados === 1 ? "" : "es"} agregada
                  {bulkResultado.creados === 1 ? "" : "s"}.
                </p>
                {bulkResultado.repetidos.length > 0 && (
                  <p className="text-red-600">
                    Ya existían y se salteó (número repetido): {bulkResultado.repetidos.join(", ")}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mb-3 flex items-center gap-2">
        <Search size={14} className="text-gray-600" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por N° de unidad o patente..."
          className="w-full max-w-sm rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
        />
      </div>

      {filtrados.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          No hay unidades que coincidan.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {filtrados.map((f) =>
            editandoId === f.id ? (
              <div key={f.id} className="col-span-full rounded-md border-2 border-slate-800 bg-slate-50 p-3">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  <input
                    value={editNumeroUnidad}
                    onChange={(e) => setEditNumeroUnidad(e.target.value)}
                    placeholder="N° de unidad"
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                  />
                  <input
                    value={editPatente}
                    onChange={(e) => setEditPatente(e.target.value)}
                    placeholder="Patente"
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm uppercase text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                  />
                  <input
                    value={editMarca}
                    onChange={(e) => setEditMarca(e.target.value)}
                    placeholder="Marca"
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                  />
                  <input
                    value={editAnio}
                    onChange={(e) => setEditAnio(e.target.value)}
                    placeholder="Año"
                    inputMode="numeric"
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                  />
                  <input
                    value={editChasis}
                    onChange={(e) => setEditChasis(e.target.value)}
                    placeholder="N° de chasis"
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm uppercase text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                  />
                  <input
                    value={editMotor}
                    onChange={(e) => setEditMotor(e.target.value)}
                    placeholder="N° de motor"
                    className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm uppercase text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
                  />
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    onClick={guardarEdicion}
                    className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white hover:bg-slate-900"
                  >
                    Guardar
                  </button>
                  <button
                    onClick={cancelarEdicion}
                    className="rounded-md bg-gray-100 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-gray-600 hover:bg-gray-200"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div
                key={f.id}
                className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-3 py-2"
              >
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-700">
                    {fmtUB(f.numeroUnidad, f.patente)}
                    {(f.marca || f.anio) && (
                      <span className="ml-1.5 font-normal normal-case text-gray-600">
                        {[f.marca, f.anio].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </p>
                  {(f.numeroChasis || f.numeroMotor) && (
                    <p className="mt-0.5 font-mono text-[10px] text-gray-600">
                      {f.numeroChasis && `Chasis: ${f.numeroChasis}`}
                      {f.numeroChasis && f.numeroMotor && " · "}
                      {f.numeroMotor && `Motor: ${f.numeroMotor}`}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    onClick={() => empezarEdicion(f)}
                    className="rounded p-1.5 text-gray-600 transition hover:bg-slate-100 hover:text-slate-700"
                    title="Modificar datos"
                  >
                    <Pencil size={14} />
                  </button>
                  {puedeEliminar && (
                    <button
                      onClick={() => onRemove(f.id)}
                      className="rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600"
                      title="Eliminar"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

function ConsultaOperador({ onRemove }) {
  const [usuario, setUsuario] = useState("Todos");
  const [query, setQuery] = useState("");
  const [queryAplicada, setQueryAplicada] = useState("");
  const [pagina, setPagina] = useState(0);
  const [resultado, setResultado] = useState({ registros: [], total: 0, usuarios: [] });
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [recarga, setRecarga] = useState(0);
  const POR_PAGINA = 50;

  useEffect(() => {
    const timer = setTimeout(() => setQueryAplicada(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError("");
    window.storage.leerBitacora({ usuario, buscar: queryAplicada, limite: POR_PAGINA, desde: pagina * POR_PAGINA })
      .then((r) => { if (vigente) setResultado(r); })
      .catch((e) => { if (vigente) setError(e.message || "No se pudo leer la bitácora."); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [usuario, queryAplicada, pagina, recarga]);

  const usuarios = ["Todos", ...(resultado.usuarios || [])];
  const desde = resultado.total ? pagina * POR_PAGINA + 1 : 0;
  const hasta = Math.min((pagina + 1) * POR_PAGINA, resultado.total);
  const eliminar = async (id) => {
    try {
      await onRemove(id);
      setRecarga((n) => n + 1);
    } catch (e) {
      setError(e.message || "No se pudo eliminar la entrada.");
    }
  };

  return (
    <div>
      <SectionHeader
        color={COLOR_MODULO.operadores}
        icon={ClipboardList}
        title="Consulta de Operador"
        subtitle={`${resultado.total} registro${resultado.total === 1 ? "" : "s"} en total · página de ${POR_PAGINA}`}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
        <div>
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Usuario
          </label>
          <div className="flex flex-wrap gap-1">
            {usuarios.map((u) => (
              <button
                key={u}
                onClick={() => { setUsuario(u); setPagina(0); }}
                className={`rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
                  usuario === u ? "bg-slate-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1">
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-gray-700">
            Buscar
          </label>
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPagina(0); }}
            placeholder="Buscar en el detalle..."
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-300"
          />
        </div>
      </div>

      {error && <p className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}
      {cargando ? (
        <p className="rounded-md border border-gray-200 bg-white p-6 text-center text-sm text-slate-600">Cargando bitácora…</p>
      ) : resultado.registros.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white/60 p-6 text-center text-sm text-slate-700">
          No hay registros que coincidan.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wider text-gray-700">
                <th className="px-3 py-2">Fecha</th>
                <th className="px-3 py-2">Hora</th>
                <th className="px-3 py-2">Usuario</th>
                <th className="px-3 py-2">Acción</th>
                <th className="px-3 py-2">Detalle</th>
                <th className="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {resultado.registros.map((b) => (
                <tr key={b.id} className="border-b border-gray-100 last:border-0">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-gray-600">
                    {formatShort(b.fecha)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-gray-600">{b.hora}</td>
                  <td className="px-3 py-2">
                    <span className="rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {b.usuario}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-900">{b.accion}</td>
                  <td className="px-3 py-2 text-gray-600">{b.detalle}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => eliminar(b.id)}
                      className="rounded p-1.5 text-gray-600 transition hover:bg-red-50 hover:text-red-600"
                      title="Eliminar registro"
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-600">
        <span>Mostrando {desde}–{hasta} de {resultado.total}</span>
        <div className="flex gap-2">
          <button type="button" disabled={pagina === 0 || cargando} onClick={() => setPagina((p) => Math.max(0, p - 1))} className="rounded border border-slate-300 bg-white px-3 py-1.5 font-bold disabled:opacity-40">Anterior</button>
          <button type="button" disabled={(pagina + 1) * POR_PAGINA >= resultado.total || cargando} onClick={() => setPagina((p) => p + 1)} className="rounded border border-slate-300 bg-white px-3 py-1.5 font-bold disabled:opacity-40">Siguiente</button>
        </div>
      </div>
    </div>
  );
}

const OPERARIOS = ["Carlos", "Diego", "Martín"];
const COLOR_POR_USUARIO = {
  Carlos: "#2563eb", // azul
  Diego: "#16a34a", // verde
  Martín: "#9333ea", // violeta
  Administrador: "#f59e0b", // ámbar
};

const COLOR_MODULO = {
  inicio: "#64748b", // gris acero
  panol: "#2563eb", // azul
  flota: "#78716c", // gris piedra
  ordenes: "#4f46e5", // índigo
  movimientos: "#0284c7", // celeste
  "por-unidad": "#0d9488", // turquesa
  "taller-externo": "#ea580c", // naranja
  novedades: "#0f766e", // verde azulado
  combustible: "#d97706", // ámbar oscuro
  cubiertas: "#7c3aed", // violeta
  alertas: "#dc2626", // rojo
  kpi: "#059669", // verde
  operadores: "#0891b2", // cian
  anulaciones: "#e11d48", // rosa
};

// ---------- Blindaje de guardado y copias automáticas ----------
const BK_KEYS = ["panol-taller:bk1", "panol-taller:bk2", "panol-taller:bk3", "panol-taller:bk4"];
const BK_INTERVALO_MS = 6 * 60 * 60 * 1000; // una copia automática cada 6 horas (4 copias = ~1 día de historia)

const tieneContenido = (d) =>
  !!d &&
  (d.flota || []).length +
    (d.productos || []).length +
    (d.ordenes || []).length +
    (d.cubiertas || []).length +
    (d.alertas || []).length +
    ((d.combustible && d.combustible.movimientos) || []).length >
    0;

const resumenDatos = (d) =>
  d
    ? `${(d.flota || []).length} unidades · ${(d.productos || []).length} repuestos · ${
        ((d.combustible && d.combustible.movimientos) || []).length
      } mov. de combustible · ${(d.cubiertas || []).length} cubiertas · ${(d.ordenes || []).length} órdenes`
    : "";

const AUSENTE = Symbol("ausente");
const clonarValor = (valor) => (valor === AUSENTE ? AUSENTE : valor === undefined ? undefined : JSON.parse(JSON.stringify(valor)));
const igualesJSON = (a, b) => {
  if (a === AUSENTE || b === AUSENTE) return a === b;
  return JSON.stringify(a) === JSON.stringify(b);
};

// Combina cambios concurrentes a nivel de campo y por id de registro. Si dos
// personas cambiaron el mismo valor, conserva ambos borradores y marca el campo.
function combinarTresVias(base, local, remoto, ruta = "datos", conflictos = []) {
  if (igualesJSON(local, base)) return { valor: clonarValor(remoto), conflictos };
  if (igualesJSON(remoto, base) || igualesJSON(local, remoto)) return { valor: clonarValor(local), conflictos };

  const objeto = (v) => v === AUSENTE || (!!v && typeof v === "object" && !Array.isArray(v));
  if (objeto(base) && objeto(local) && objeto(remoto)) {
    const salida = {};
    const claves = new Set([
      ...Object.keys(base === AUSENTE ? {} : base),
      ...Object.keys(local === AUSENTE ? {} : local),
      ...Object.keys(remoto === AUSENTE ? {} : remoto),
    ]);
    for (const clave of claves) {
      const b = base !== AUSENTE && Object.hasOwn(base, clave) ? base[clave] : AUSENTE;
      const l = local !== AUSENTE && Object.hasOwn(local, clave) ? local[clave] : AUSENTE;
      const r = remoto !== AUSENTE && Object.hasOwn(remoto, clave) ? remoto[clave] : AUSENTE;
      const unido = combinarTresVias(b, l, r, `${ruta}.${clave}`, conflictos).valor;
      if (unido !== AUSENTE) salida[clave] = unido;
    }
    return { valor: salida, conflictos };
  }

  const listaPorId = (v) => Array.isArray(v) && v.every((item) => item && typeof item.id === "string");
  if ((base === AUSENTE || listaPorId(base)) && listaPorId(local) && listaPorId(remoto)) {
    const mapa = (lista) => new Map(lista.map((item) => [item.id, item]));
    const bm = mapa(base === AUSENTE ? [] : base);
    const lm = mapa(local);
    const rm = mapa(remoto);
    const ids = [...new Set([...(base === AUSENTE ? [] : base).map((x) => x.id), ...local.map((x) => x.id), ...remoto.map((x) => x.id)])];
    const salida = [];
    for (const id of ids) {
      const unido = combinarTresVias(bm.has(id) ? bm.get(id) : AUSENTE, lm.has(id) ? lm.get(id) : AUSENTE, rm.has(id) ? rm.get(id) : AUSENTE, `${ruta}[${id}]`, conflictos).valor;
      if (unido !== AUSENTE) salida.push(unido);
    }
    return { valor: salida, conflictos };
  }

  if (conflictos.length < 20) conflictos.push(ruta);
  return { valor: clonarValor(local), conflictos };
}

// Devuelve { estado: 'ok', value } | { estado: 'vacio' } | { estado: 'error', detalle }
async function leerClave(key) {
  if (!window.storage) return { estado: "error", detalle: "No hay almacenamiento disponible en esta vista." };
  const msgs = [];
  for (const shared of [true, false]) {
    try {
      const res = await window.storage.get(key, shared);
      if (res && res.value) return { estado: "ok", value: res.value };
    } catch (e) {
      msgs.push((e && e.message) || String(e));
    }
  }
  if (msgs.length === 2 && msgs.every((m) => /not found/i.test(m))) return { estado: "vacio" };
  if (msgs.length === 0) return { estado: "vacio" };
  return { estado: "error", detalle: msgs[0] };
}

function AvisoBloqueo({ bloqueo, copias, esAdmin, onReintentar, onRestaurar, onEmpezar }) {
  const [confirmar, setConfirmar] = useState(false);
  return (
    <div className="border-b-4 border-red-900 bg-red-600 px-6 py-4 text-white">
      <p className="text-sm font-black uppercase tracking-wide">
        Guardado bloqueado para proteger los datos
      </p>
      <p className="mt-1 text-xs font-semibold">
        {bloqueo.tipo === "error"
          ? `No se pudieron leer los datos guardados (${bloqueo.detalle || "error desconocido"}).`
          : "No se encontraron datos guardados. Esto puede ser la primera vez que se usa, o que se perdieron."}{" "}
        Mientras este aviso esté visible, lo que cargues NO se guarda, para no pisar datos reales.
        {!esAdmin && " Avisale al Administrador y no cargues nada."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onReintentar}
          className="rounded-md border border-white bg-white px-3 py-1.5 text-xs font-bold uppercase text-red-700 hover:bg-red-50"
        >
          Reintentar lectura
        </button>
        {esAdmin &&
          copias.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => onRestaurar(c.d)}
              className="rounded-md border border-white bg-red-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-900"
              title={resumenDatos(c.d)}
            >
              Restaurar copia del {new Date(c.ts).toLocaleString("es-AR")} ({resumenDatos(c.d)})
            </button>
          ))}
        {esAdmin && !confirmar && (
          <button
            type="button"
            onClick={() => setConfirmar(true)}
            className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-bold uppercase text-red-100 hover:bg-red-700"
          >
            Empezar de cero
          </button>
        )}
        {esAdmin && confirmar && (
          <span className="flex items-center gap-2 rounded-md bg-red-900 px-3 py-1.5 text-xs font-bold">
            ¿Seguro? Se empieza con el panel vacío.
            <button type="button" onClick={onEmpezar} className="rounded bg-white px-2 py-0.5 text-red-700">
              Sí, empezar de cero
            </button>
            <button type="button" onClick={() => setConfirmar(false)} className="underline">
              Cancelar
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

function PanelRespaldo({ data, copias, onRestaurar, onCerrar }) {
  const [pegado, setPegado] = useState("");
  const [error, setError] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [bitacora, setBitacora] = useState(null);
  useEffect(() => {
    let vigente = true;
    window.storage.leerBitacoraCompleta()
      .then((registros) => { if (vigente) setBitacora(registros); })
      .catch((e) => { if (vigente) setError(`No se pudo incluir la bitácora en la copia: ${e.message || e}`); });
    return () => { vigente = false; };
  }, []);
  const copiaCompleta = bitacora === null ? "Cargando bitácora…" : JSON.stringify({ ...data, bitacora });

  const restaurarPegado = () => {
    try {
      const obj = JSON.parse(pegado);
      if (!obj || typeof obj !== "object" || !Array.isArray(obj.flota) || !Array.isArray(obj.productos)) {
        setError("Ese texto no parece una copia de TallerPro.");
        return;
      }
      onRestaurar(obj);
      onCerrar();
    } catch (e) {
      setError("No se pudo leer el texto pegado. Tiene que ser la copia completa, sin cortar.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4">
      <div className="my-6 w-full max-w-3xl rounded-xl bg-white p-6 text-slate-900 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-black">Respaldo de datos</h3>
            <p className="text-xs text-slate-600">Datos actuales: {resumenDatos(data)}</p>
          </div>
          <button type="button" onClick={onCerrar} className="rounded border border-slate-300 px-3 py-1 text-xs font-bold">
            Cerrar
          </button>
        </div>

        <h4 className="mt-5 text-sm font-bold">1. Sacar una copia</h4>
        <p className="text-xs text-slate-600">
          Tocá el cuadro, copiá todo (Ctrl+A y Ctrl+C) y pegalo en un Bloc de notas. Guardalo con la fecha en el nombre.
          Conviene hacerlo al terminar cada día.
        </p>
        <textarea
          readOnly
          disabled={bitacora === null}
          value={copiaCompleta}
          onFocus={(e) => e.target.select()}
          className="mt-2 h-32 w-full rounded border border-slate-300 p-2 font-mono text-[10px]"
        />

        <h4 className="mt-5 text-sm font-bold">2. Restaurar desde una copia pegada</h4>
        <textarea
          value={pegado}
          onChange={(e) => {
            setPegado(e.target.value);
            setError("");
          }}
          placeholder="Pegá acá la copia completa…"
          className="mt-2 h-24 w-full rounded border border-slate-300 p-2 font-mono text-[10px]"
        />
        {error && <p className="text-xs font-bold text-red-600">{error}</p>}
        {!confirmar ? (
          <button
            type="button"
            disabled={!pegado.trim()}
            onClick={() => setConfirmar(true)}
            className="mt-2 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
          >
            Restaurar
          </button>
        ) : (
          <div className="mt-2 flex items-center gap-2 text-xs font-bold text-red-700">
            Esto reemplaza todos los datos actuales. ¿Seguro?
            <button type="button" onClick={restaurarPegado} className="rounded bg-red-600 px-3 py-1 text-white">
              Sí, restaurar
            </button>
            <button type="button" onClick={() => setConfirmar(false)} className="underline">
              Cancelar
            </button>
          </div>
        )}

        <h4 className="mt-5 text-sm font-bold">3. Copias automáticas (cada 6 horas)</h4>
        {copias.length === 0 ? (
          <p className="text-xs text-slate-600">Todavía no hay copias automáticas. Se crean solas al guardar.</p>
        ) : (
          <ul className="mt-1 space-y-1">
            {copias.map((c) => (
              <li key={c.key} className="flex items-center justify-between rounded border border-slate-200 px-3 py-1.5 text-xs">
                <span>
                  <b>{new Date(c.ts).toLocaleString("es-AR")}</b> — {resumenDatos(c.d)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onRestaurar(c.d);
                    onCerrar();
                  }}
                  className="rounded border border-slate-400 px-2 py-0.5 font-bold hover:bg-slate-100"
                >
                  Restaurar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function WorkshopStockBoard() {
  const [data, setData] = useState(null);
  FLOTA_REF = (data && data.flota) || [];
  const [rol, setRol] = useState(() => (typeof window !== "undefined" && window.__SESION__ ? window.__SESION__.rol : null)); // null | 'operario' | 'administrador' | 'developer'
  const [usuarioActual, setUsuarioActual] = useState(() => (typeof window !== "undefined" && window.__SESION__ ? window.__SESION__.nombre : null));
  const [confirmarRenumerado, setConfirmarRenumerado] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState("idle");
  const [saveError, setSaveError] = useState(null);
  const [hayCambiosPendientes, setHayCambiosPendientes] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const [tab, setTab] = useState("inicio");
  const saveTimeout = useRef(null);
  const saveQueueRef = useRef(Promise.resolve());
  const dirtyRef = useRef(false);
  const dirtyVersionRef = useRef(0);
  const bitacoraPendienteRef = useRef({ agregar: [], borrar: [], reemplazar: false, token: null });
  const dataRef = useRef(null);
  const [bloqueo, setBloqueo] = useState(null); // null | { tipo: 'vacio' | 'error', detalle }
  const bloqueoRef = useRef(null);
  const [copias, setCopias] = useState([]);
  const [respaldoAbierto, setRespaldoAbierto] = useState(false);
  const ultimoGuardadoRef = useRef(null);
  const ultimoBkRef = useRef(0);
  useEffect(() => {
    bloqueoRef.current = bloqueo;
  }, [bloqueo]);

  // Cierre de sesión automático: sin actividad por 5 minutos, vuelve a la pantalla de acceso.
  // Cuenta como actividad cualquier clic, tecla (incluida la lectora de códigos), toque, movimiento del mouse o scroll,
  // también dentro de tablas y listas con scroll propio. Se mide con la hora de la última actividad, no con un contador que se reinicia.
  useEffect(() => {
    if (!rol) return;
    const LIMITE_INACTIVIDAD_MS = 5 * 60 * 1000;
    let ultimaActividad = Date.now();
    const marcar = () => {
      ultimaActividad = Date.now();
    };
    const eventos = ["mousedown", "mousemove", "pointerdown", "pointermove", "click", "keydown", "input", "touchstart", "touchmove", "scroll", "wheel"];
    eventos.forEach((ev) => window.addEventListener(ev, marcar, { passive: true, capture: true }));
    const intervalo = setInterval(() => {
      if (Date.now() - ultimaActividad >= LIMITE_INACTIVIDAD_MS) {
        clearInterval(intervalo);
        if (window.__cerrarSesion) { window.__cerrarSesion(); return; }
        setRol(null);
        setUsuarioActual(null);
      }
    }, 5000);
    return () => {
      clearInterval(intervalo);
      eventos.forEach((ev) => window.removeEventListener(ev, marcar, { capture: true }));
    };
  }, [rol]);

  const cargarCopias = useCallback(async () => {
    const lista = [];
    for (const key of BK_KEYS) {
      const r = await leerClave(key);
      if (r.estado === "ok") {
        try {
          const o = JSON.parse(r.value);
          if (o && o.d && tieneContenido(o.d)) {
            const d = migrateData(o.d);
            d.bitacora = Array.isArray(o.bitacora) ? o.bitacora : (Array.isArray(o.d.bitacora) ? o.d.bitacora : []);
            lista.push({ key, ts: o.ts || 0, d });
          }
        } catch (e) {}
      }
    }
    lista.sort((a, b) => b.ts - a.ts);
    setCopias(lista);
  }, []);

  const cargarDesdeStorage = useCallback(async () => {
    if (dirtyRef.current) {
      return { ok: false, motivo: "Hay cambios locales pendientes. Se conservaron en pantalla." };
    }
    const r = await leerClave(STORAGE_KEY);
    if (r.estado === "ok") {
      try {
        const m = migrateData(JSON.parse(r.value));
        if (dirtyRef.current) return { ok: false, motivo: "Se ingresó un cambio mientras se actualizaban los datos." };
        dataRef.current = m;
        setData(m);
        ultimoGuardadoRef.current = m;
        setHayCambiosPendientes(false);
        bloqueoRef.current = null;
        setBloqueo(null);
        setStorageOk(true);
        return { ok: true };
      } catch (e) {
        r.estado = "error";
        r.detalle = "el contenido guardado no se pudo interpretar";
      }
    }
    if (r.estado === "error" && /sin almacenamiento|no hay almacenamiento/i.test(r.detalle || "")) {
      setStorageOk(false);
    }
    // Nunca sustituye un borrador local por una lectura vacía o fallida.
    if (dirtyRef.current) return { ok: false, motivo: "Hay cambios locales pendientes. Se conservaron en pantalla." };
    const enMemoria = dataRef.current && tieneContenido(dataRef.current);
    if (!enMemoria) {
      const vacio = emptyData();
      dataRef.current = vacio;
      setData(vacio);
      const b = { tipo: r.estado === "error" ? "error" : "vacio", detalle: r.detalle };
      bloqueoRef.current = b;
      setBloqueo(b);
      cargarCopias();
    }
    return { ok: r.estado === "vacio", motivo: r.detalle || "No se pudo leer el estado más reciente." };
  }, [cargarCopias]);

  useEffect(() => {
    (async () => {
      await cargarDesdeStorage();
      setLoading(false);
    })();
  }, [cargarDesdeStorage]);

  const [actualizando, setActualizando] = useState(false);
  const [actualizadoOk, setActualizadoOk] = useState(false);
  const actualizarAhora = async () => {
    if (actualizando) return;
    setActualizando(true);
    try {
      if (dirtyRef.current) {
        const guardado = await forceSave();
        if (!guardado.ok) return;
      }
      const lectura = await cargarDesdeStorage();
      if (!lectura.ok) {
        setSaveState(dirtyRef.current ? "error" : "idle");
        if (!dirtyRef.current) setSaveError(lectura.motivo || "No se pudieron actualizar los datos.");
        return;
      }
      setSaveError(null);
      setActualizadoOk(true);
      setTimeout(() => setActualizadoOk(false), 2000);
    } finally {
      setActualizando(false);
    }
  };

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const doSave = useCallback(async (payload, version, cambiosBitacora = { agregar: [], borrar: [], reemplazar: false }) => {
    if (!window.storage) {
      setStorageOk(false);
      setSaveState("error");
      setSaveError("No hay conexión con el almacenamiento compartido. Tus cambios siguen en esta pantalla.");
      return { ok: false };
    }
    if (bloqueoRef.current) {
      setSaveState("error");
      setSaveError("Guardado bloqueado: no se pudieron leer los datos existentes. Mirá el aviso rojo de arriba.");
      return { ok: false };
    }
    setSaveState("saving");
    // Copia automática del estado anterior (nunca de datos vacíos), como mucho una cada 6 horas.
    try {
      const prev = ultimoGuardadoRef.current;
      const ahora = Date.now();
      if ((rol === "administrador" || rol === "developer") && prev && tieneContenido(prev) && ahora - ultimoBkRef.current > BK_INTERVALO_MS) {
        ultimoBkRef.current = ahora;
        const slot = BK_KEYS[Math.floor(ahora / BK_INTERVALO_MS) % BK_KEYS.length];
        const bitacora = await window.storage.leerBitacoraCompleta();
        await window.storage.set(slot, JSON.stringify({ ts: ahora, d: prev, bitacora }), true);
      }
    } catch (eBk) {}
    try {
      const datosSinBitacora = { ...payload, bitacora: [] };
      const deltaEnviado = {
        agregar: cambiosBitacora.agregar || [],
        borrar: cambiosBitacora.borrar || [],
        reemplazar: cambiosBitacora.reemplazar === true,
      };
      const res = await window.storage.set(STORAGE_KEY, JSON.stringify(datosSinBitacora), true, { bitacora: deltaEnviado });
      if (!res) throw new Error("El almacenamiento compartido devolvió un resultado vacío.");
      ultimoGuardadoRef.current = datosSinBitacora;
      const pendientes = bitacoraPendienteRef.current;
      const idsAgregados = new Set(deltaEnviado.agregar.map((b) => b.id));
      const idsBorrados = new Set(deltaEnviado.borrar);
      pendientes.agregar = pendientes.agregar.filter((b) => !idsAgregados.has(b.id));
      pendientes.borrar = pendientes.borrar.filter((id) => !idsBorrados.has(id));
      if (deltaEnviado.reemplazar && pendientes.token === cambiosBitacora.token) {
        pendientes.reemplazar = false;
        pendientes.token = null;
      }
      if (version === dirtyVersionRef.current) {
        dirtyRef.current = false;
        setHayCambiosPendientes(false);
        setSaveState("saved");
        setSaveError(null);
      }
      return { ok: true };
    } catch (error) {
      setSaveState("error");
      setSaveError((error && error.message) || "Error desconocido al guardar. Tus cambios siguen en esta pantalla.");
      return { ok: false, error };
    }
  }, [rol]);

  const encolarGuardado = useCallback((payload, version, cambiosBitacora = null) => {
    const delta = cambiosBitacora || {
      ...bitacoraPendienteRef.current,
      agregar: [...bitacoraPendienteRef.current.agregar],
      borrar: [...bitacoraPendienteRef.current.borrar],
    };
    const operacion = saveQueueRef.current.catch(() => ({ ok: false })).then(() => doSave(payload, version, delta));
    saveQueueRef.current = operacion;
    return operacion;
  }, [doSave]);

  const persist = useCallback(
    (updater) => {
      const anterior = dataRef.current;
      if (!anterior) return;
      const actualizado = typeof updater === "function" ? updater(anterior) : updater;
      if (!actualizado || actualizado === anterior) return;
      const idsPrevios = new Set((anterior.bitacora || []).map((b) => b.id));
      const idsActualizados = new Set((actualizado.bitacora || []).map((b) => b.id));
      const nuevos = (actualizado.bitacora || []).filter((b) => !idsPrevios.has(b.id));
      const borrados = (anterior.bitacora || []).filter((b) => !idsActualizados.has(b.id)).map((b) => b.id);
      const pendientes = bitacoraPendienteRef.current;
      const nuevosIds = new Set(pendientes.agregar.map((b) => b.id));
      for (const b of nuevos) if (!nuevosIds.has(b.id)) { pendientes.agregar.push(b); nuevosIds.add(b.id); }
      const borradosIds = new Set(pendientes.borrar);
      for (const id of borrados) if (!borradosIds.has(id)) { pendientes.borrar.push(id); borradosIds.add(id); }
      const next = { ...actualizado, bitacora: [] };
      const version = ++dirtyVersionRef.current;
      dirtyRef.current = true;
      setHayCambiosPendientes(true);
      dataRef.current = next;
      setData(next);
      if (saveTimeout.current) clearTimeout(saveTimeout.current);
      const delta = { ...pendientes, agregar: [...pendientes.agregar], borrar: [...pendientes.borrar] };
      saveTimeout.current = setTimeout(() => encolarGuardado(next, version, delta), 500);
    },
    [encolarGuardado]
  );

  const forceSave = useCallback(async () => {
    if (saveTimeout.current) clearTimeout(saveTimeout.current);
    if (!dirtyRef.current) {
      await saveQueueRef.current;
      return { ok: true, sinCambios: true };
    }
    if (!dataRef.current) return { ok: false };
    return encolarGuardado(dataRef.current, dirtyVersionRef.current);
  }, [encolarGuardado]);

  useEffect(() => {
    const evitarPerdidaDeBorrador = (evento) => {
      if (!dirtyRef.current) return;
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", evitarPerdidaDeBorrador);
    window.__descartarBorradorTaller = () => {
      dirtyRef.current = false;
      if (saveTimeout.current) clearTimeout(saveTimeout.current);
    };
    window.__prepararCierreTaller = forceSave;
    return () => {
      window.removeEventListener("beforeunload", evitarPerdidaDeBorrador);
      if (saveTimeout.current) clearTimeout(saveTimeout.current);
      if (window.__prepararCierreTaller === forceSave) delete window.__prepararCierreTaller;
      delete window.__descartarBorradorTaller;
    };
  }, [forceSave]);

  const combinarCambiosPendientes = async () => {
    if (!dirtyRef.current || actualizando) return;
    setActualizando(true);
    try {
      if (saveTimeout.current) clearTimeout(saveTimeout.current);
      await saveQueueRef.current;
      if (!dirtyRef.current) return;
      const base = ultimoGuardadoRef.current;
      if (!base || !window.storage) throw new Error("No hay una versión base para combinar. Tus cambios siguen en pantalla.");
      const lectura = await window.storage.get(STORAGE_KEY, true);
      const remoto = migrateData(JSON.parse(lectura.value));
      const resultado = combinarTresVias(base, dataRef.current, remoto);
      if (resultado.conflictos.length) {
        const lista = resultado.conflictos.slice(0, 5).join(", ");
        setSaveError(`Se conservaron tus cambios. También hubo cambios en ${lista}${resultado.conflictos.length > 5 ? " y otros campos" : ""}; descargá tu borrador o reintentá más tarde.`);
        return;
      }
      const combinado = migrateData(resultado.valor);
      dataRef.current = combinado;
      setData(combinado);
      const version = ++dirtyVersionRef.current;
      dirtyRef.current = true;
      setHayCambiosPendientes(true);
      const guardado = await encolarGuardado(combinado, version);
      if (!guardado.ok) return;
      setSaveError(null);
    } catch (error) {
      setSaveState("error");
      setSaveError((error && error.message) || "No se pudieron combinar los cambios. Tu borrador sigue en pantalla.");
    } finally {
      setActualizando(false);
    }
  };

  const descargarBorrador = () => {
    if (!dataRef.current) return;
    (async () => {
      const pendientes = bitacoraPendienteRef.current;
      let registros = [];
      try { registros = pendientes.reemplazar ? [...pendientes.agregar] : await window.storage.leerBitacoraCompleta(); } catch (_) {}
      const mapa = new Map(registros.map((b) => [b.id, b]));
      for (const id of pendientes.borrar) mapa.delete(id);
      for (const b of pendientes.agregar) mapa.set(b.id, b);
      const borrador = { ...dataRef.current, bitacora: [...mapa.values()] };
      const blob = new Blob([JSON.stringify(borrador, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement("a");
      enlace.href = url;
      enlace.download = `tallerpro-borrador-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    })();
  };

  const restaurarDatos = (obj) => {
    bloqueoRef.current = null;
    setBloqueo(null);
    const restaurado = migrateData(obj);
    const logsRestaurados = [...(restaurado.bitacora || []), crearLog("Respaldo", "Datos restaurados desde una copia")];
    bitacoraPendienteRef.current = {
      agregar: logsRestaurados,
      borrar: [],
      reemplazar: true,
      token: uid("bitacora-reemplazo"),
    };
    persist(() => ({ ...restaurado, bitacora: [] }));
    setTimeout(() => forceSave(), 700);
  };
  const empezarDeCero = () => {
    bloqueoRef.current = null;
    setBloqueo(null);
  };

  const crearLog = (accion, detalle) => ({
    id: uid("log"),
    fecha: todayISO(),
    hora: new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }),
    usuario: usuarioActual,
    accion,
    detalle,
  });

  const addProducto = (p) =>
    persist((prev) => ({
      ...prev,
      productos: [...prev.productos, { id: uid("prod"), ...p }],
    }));

  const removeProducto = (id) =>
    persist((prev) => ({
      ...prev,
      productos: prev.productos.filter((p) => p.id !== id),
    }));

  // Solo cambia el precio del repuesto hacia adelante: los egresos ya cargados conservan el importe que tenían.
  const editarPrecioProducto = (id, nuevoPrecio) =>
    persist((prev) => {
      const prod = prev.productos.find((p) => p.id === id);
      if (!prod || prod.precioUnitario === nuevoPrecio) return prev;
      return {
        ...prev,
        productos: prev.productos.map((p) => (p.id === id ? { ...p, precioUnitario: nuevoPrecio } : p)),
        bitacora: [
          ...prev.bitacora,
          crearLog("Cambio de precio", `${prod.nombre}: ${formatMoney(prod.precioUnitario)} → ${formatMoney(nuevoPrecio)}`),
        ],
      };
    });

  // Ajuste manual de la cantidad en stock (solo Administrador): corrige diferencias de inventario y deja el registro en la bitácora.
  const ajustarStockProducto = (id, nuevoStock) =>
    persist((prev) => {
      if (!esAdmin) return prev;
      const prod = prev.productos.find((p) => p.id === id);
      if (!prod || !Number.isFinite(nuevoStock) || nuevoStock < 0 || prod.stock === nuevoStock) return prev;
      const dif = nuevoStock - prod.stock;
      return {
        ...prev,
        productos: prev.productos.map((p) => (p.id === id ? { ...p, stock: nuevoStock } : p)),
        bitacora: [
          ...prev.bitacora,
          crearLog("Ajuste de stock", `${prod.nombre}${prod.numeroArticulo ? ` (N° ${prod.numeroArticulo})` : ""}: ${prod.stock} → ${nuevoStock} (${dif > 0 ? "+" : ""}${dif})`),
        ],
      };
    });

  const bulkUpdateStock = ({ actualizados, creados }) =>
    persist((prev) => {
      const productosActualizados = prev.productos.map((p) => {
        const found = actualizados.find((a) => a.id === p.id);
        return found ? { ...p, stock: found.conteo, precioUnitario: found.precio } : p;
      });
      const nuevos = creados.map((c) => ({ id: uid("prod"), ...c }));
      return { ...prev, productos: [...productosActualizados, ...nuevos] };
    });

  const renumerarArticulos = () =>
    persist((prev) => {
      const ordenados = [...prev.productos].sort((a, b) =>
        a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" })
      );
      let n = 1000;
      const idANumero = {};
      ordenados.forEach((p) => {
        idANumero[p.id] = String(n++);
      });
      return {
        ...prev,
        productos: prev.productos.map((p) => ({ ...p, numeroArticulo: idANumero[p.id] })),
        bitacora: [
          ...prev.bitacora,
          crearLog("Renumerado de pañol", `Se renumeraron ${prev.productos.length} repuestos desde 1000`),
        ],
      };
    });

  const addMovimiento = (m) =>
    persist((prev) => {
      const prod = prev.productos.find((p) => p.id === m.productoId);
      const detalle =
        m.tipo === "ingreso"
          ? `Ingreso de ${m.cantidad} x ${prod?.nombre || "repuesto"}`
          : `Egreso de ${m.cantidad} x ${prod?.nombre || "repuesto"} a unidad ${patUB(m.patente)} (${m.accion})`;
      return {
        ...prev,
        productos: prev.productos.map((p) =>
          p.id === m.productoId
            ? { ...p, stock: p.stock + (m.tipo === "ingreso" ? m.cantidad : -m.cantidad) }
            : p
        ),
        movimientos: [...prev.movimientos, { id: uid("mov"), ...m }],
        bitacora: [...prev.bitacora, crearLog(m.tipo === "ingreso" ? "Ingreso" : "Egreso", detalle)],
      };
    });

  const removeMovimiento = (id) =>
    persist((prev) => {
      const mov = prev.movimientos.find((m) => m.id === id);
      if (!mov) return prev;
      return {
        ...prev,
        productos: prev.productos.map((p) =>
          p.id === mov.productoId
            ? { ...p, stock: p.stock - (mov.tipo === "ingreso" ? mov.cantidad : -mov.cantidad) }
            : p
        ),
        movimientos: prev.movimientos.filter((m) => m.id !== id),
      };
    });

  const abrirOrdenConRepuestos = (o, repuestos) => {
    const ordenId = uid("orden");
    persist((prev) => {
      // Todos los campos que exige el servidor: sin horasHombre el guardado se rechazaba hasta cerrar la orden.
      const nuevaOrden = { id: ordenId, estado: "abierta", fechaCierre: "", notaCierre: "", horasHombre: 0, tipoAccion: "preventiva", ...o };

      let productosActualizados = prev.productos;
      const nuevosMovimientos = [];
      (repuestos || []).forEach((r) => {
        if (!r.productoId || !r.cantidad) return;
        productosActualizados = productosActualizados.map((p) =>
          p.id === r.productoId ? { ...p, stock: p.stock - r.cantidad } : p
        );
        nuevosMovimientos.push({
          id: uid("mov"),
          productoId: r.productoId,
          tipo: "egreso",
          cantidad: r.cantidad,
          fecha: o.fechaApertura,
          patente: o.patente,
          importe: r.importe || 0,
          accion: r.accion || "preventiva",
          nota: "",
          ordenId,
        });
      });

      // Si el motivo de la orden menciona aceite o filtro, actualiza sola la "Fecha último hecho"
      // de la alerta de Cambio de aceite y filtro de esa unidad (si ya tiene una cargada).
      const motivoNorm = normalizarTexto(o.motivo || "");
      const esCambioDeAceite = motivoNorm.includes("aceite") || motivoNorm.includes("filtro");
      let alertasActualizadas = prev.alertas;
      if (esCambioDeAceite) {
        alertasActualizadas = prev.alertas.map((a) =>
          a.tipo === "Cambio de aceite y filtro" && a.asociadoA === o.patente
            ? { ...a, fechaUltimo: o.fechaApertura }
            : a
        );
      }

      return {
        ...prev,
        ordenes: [...prev.ordenes, nuevaOrden],
        productos: productosActualizados,
        movimientos: [...prev.movimientos, ...nuevosMovimientos],
        alertas: alertasActualizadas,
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Apertura de orden",
            `Unidad ${patUB(o.patente)} — ${o.motivo || "sin motivo"}${
              nuevosMovimientos.length > 0 ? ` (${nuevosMovimientos.length} repuesto/s cargados)` : ""
            }`
          ),
        ],
      };
    });
    return ordenId;
  };

  const cerrarOrden = (id, notaCierre, horasHombre) =>
    persist((prev) => {
      const orden = prev.ordenes.find((o) => o.id === id);
      return {
        ...prev,
        ordenes: prev.ordenes.map((o) =>
          o.id === id
            ? { ...o, estado: "cerrada", fechaCierre: todayISO(), notaCierre, horasHombre: horasHombre || 0 }
            : o
        ),
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Cierre de orden",
            `Unidad ${patUB(orden?.patente) || "?"} — ${notaCierre || "sin nota de cierre"} (${formatHoras(horasHombre || 0)} de trabajo)`
          ),
        ],
      };
    });

  const editarHorasOrden = (id, horas) =>
    persist((prev) => {
      const orden = prev.ordenes.find((o) => o.id === id);
      return {
        ...prev,
        ordenes: prev.ordenes.map((o) => (o.id === id ? { ...o, horasHombre: horas || 0 } : o)),
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Corrección de horas",
            `Unidad ${patUB(orden?.patente) || "?"} — tiempo de trabajo: ${formatHoras(orden?.horasHombre || 0)} → ${formatHoras(horas || 0)}`
          ),
        ],
      };
    });

  const removeOrden = (id) =>
    persist((prev) => ({
      ...prev,
      ordenes: prev.ordenes.filter((o) => o.id !== id),
      movimientos: prev.movimientos.map((m) => (m.ordenId === id ? { ...m, ordenId: "" } : m)),
    }));

  const addFlota = (f) =>
    persist((prev) => ({
      ...prev,
      flota: [...prev.flota, { id: uid("movil"), ...f }],
      bitacora: [...prev.bitacora, crearLog("Flota", `Unidad agregada: ${fmtUB(f.numeroUnidad, f.patente)}`)],
    }));

  const bulkAddFlota = (nuevos) =>
    persist((prev) => ({
      ...prev,
      flota: [...prev.flota, ...nuevos.map((f) => ({ id: uid("movil"), ...f }))],
      bitacora: [...prev.bitacora, crearLog("Flota", `Carga masiva: ${nuevos.length} unidades agregadas`)],
    }));

  const removeFlota = (id) =>
    persist((prev) => ({
      ...prev,
      flota: prev.flota.filter((f) => f.id !== id),
    }));

  const editarFlota = (id, datos) =>
    persist((prev) => ({
      ...prev,
      flota: prev.flota.map((f) => (f.id === id ? { ...f, ...datos } : f)),
      bitacora: [
        ...prev.bitacora,
        crearLog("Flota", `Unidad modificada: ${fmtUB(datos.numeroUnidad, datos.patente)}`),
      ],
    }));

  const cargarCubierta = (c) =>
    persist((prev) => ({
      ...prev,
      cubiertas: [
        ...prev.cubiertas,
        { id: uid("cub"), estado: "nueva", ubicacion: "stock", patente: "", motivo: "", ordenId: "", ...c },
      ],
      bitacora: [
        ...prev.bitacora,
        crearLog("Cubierta cargada", `Código ${c.codigo} — ${c.marca || "s/marca"} ${c.medida || ""}`),
      ],
    }));

  // Cambia el código de una o varias cubiertas (solo Administrador). pares: [{ viejo, nuevo }] o [{ id, nuevo }].
  // Devuelve { cambiadas, errores } para mostrarle al usuario qué pasó.
  const cambiarCodigosCubiertas = (pares) => {
    const errores = [];
    const porCodigo = {};
    data.cubiertas.forEach((c) => (porCodigo[c.codigo] = c));
    const codigos = new Set(data.cubiertas.map((c) => c.codigo));
    const cambios = []; // { id, viejo, nuevo }
    pares.forEach((p) => {
      const nuevo = String(p.nuevo || "").trim().toUpperCase();
      const c = p.id ? data.cubiertas.find((x) => x.id === p.id) : porCodigo[String(p.viejo || "").trim().toUpperCase()] || porCodigo[String(p.viejo || "").trim()];
      if (!c) return errores.push(`${p.viejo}: no existe ese código`);
      if (!nuevo) return errores.push(`${c.codigo}: falta el código nuevo`);
      if (nuevo === c.codigo) return;
      if (codigos.has(nuevo)) return errores.push(`${c.codigo} → ${nuevo}: ese código ya está en uso`);
      codigos.delete(c.codigo);
      codigos.add(nuevo);
      cambios.push({ id: c.id, viejo: c.codigo, nuevo });
    });
    if (cambios.length > 0) {
      persist((prev) => ({
        ...prev,
        cubiertas: prev.cubiertas.map((c) => {
          const ch = cambios.find((x) => x.id === c.id);
          return ch ? { ...c, codigo: ch.nuevo } : c;
        }),
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Cambio de código de cubiertas",
            cambios.length === 1
              ? `${cambios[0].viejo} → ${cambios[0].nuevo}`
              : `${cambios.length} cubiertas (ej: ${cambios[0].viejo} → ${cambios[0].nuevo})`
          ),
        ],
      }));
    }
    return { cambiadas: cambios.length, errores };
  };

  const removeCubierta = (id) =>
    persist((prev) => ({
      ...prev,
      cubiertas: prev.cubiertas.filter((c) => c.id !== id),
    }));

  const moverCubierta = (cubiertaId, destino, patenteUnidad, motivo, kmActualMontaje, fechaMontaje) =>
    persist((prev) => {
      const fechaEvento = fechaMontaje || todayISO();
      let ordenId = "";
      let ordenesActualizadas = prev.ordenes;
      let bitacoraExtra = [];

      if (destino !== "stock") {
        const abierta = prev.ordenes.find((o) => o.estado === "abierta" && o.patente === patenteUnidad);
        if (abierta) {
          ordenId = abierta.id;
        } else {
          ordenId = uid("orden");
          ordenesActualizadas = [
            ...prev.ordenes,
            {
              id: ordenId,
              patente: patenteUnidad,
              motivo: "Cambio de cubiertas",
              fechaApertura: fechaEvento,
              estado: "abierta",
              fechaCierre: "",
              notaCierre: "",
              horasHombre: 0,
              tipoAccion: "preventiva",
            },
          ];
          bitacoraExtra.push(
            crearLog("Apertura de orden", `Unidad ${patUB(patenteUnidad)} — Cambio de cubiertas (automática)`)
          );
        }
      }

      let cubiertaMovida = null;
      const cubiertasActualizadas = prev.cubiertas.map((c) => {
        if (c.id !== cubiertaId) return c;
        let actualizado;
        if (destino === "desecho") {
          actualizado = { ...c, ubicacion: "desecho", estado: "vencida", motivo: motivo || "", ordenId, patente: patenteUnidad };
        } else if (destino === "stock") {
          actualizado = { ...c, ubicacion: "stock", patente: "", ordenId: "", motivo: "" };
        } else {
          const kmIngreso = typeof kmActualMontaje === "number" ? kmActualMontaje : c.kmActual;
          actualizado = {
            ...c,
            ubicacion: destino,
            patente: patenteUnidad,
            estado: c.estado === "nueva" ? "enuso" : c.estado,
            ordenId,
            kmActual: kmIngreso,
            kmVencimiento: kmIngreso + KM_INTERVALO_CUBIERTA,
          };
        }
        cubiertaMovida = actualizado;
        return actualizado;
      });

      let alertasActualizadas = prev.alertas;
      if (
        destino !== "stock" &&
        destino !== "desecho" &&
        cubiertaMovida &&
        cubiertaMovida.kmVencimiento !== null
      ) {
        alertasActualizadas = [
          ...prev.alertas,
          {
            id: uid("alerta"),
            tipo: "Cubiertas",
            asociadoA: patenteUnidad,
            fechaUltimo: fechaEvento,
            fechaVencimiento: "",
            kmUltimo: cubiertaMovida.kmActual,
            kmProximo: cubiertaMovida.kmVencimiento,
            nota: `Código ${cubiertaMovida.codigo} — posición ${destino}`,
          },
        ];
      }

      const detalleLog =
        destino === "desecho"
          ? `Código ${cubiertaMovida?.codigo || "?"} — Unidad ${patUB(patenteUnidad)} — motivo: ${motivo}`
          : destino === "stock"
          ? `Código ${cubiertaMovida?.codigo || "?"} — devuelta al pañol`
          : `Código ${cubiertaMovida?.codigo || "?"} — Unidad ${patUB(patenteUnidad)} — posición ${destino}${fechaEvento !== todayISO() ? ` (colocada el ${formatShort(fechaEvento)})` : ""}`;

      return {
        ...prev,
        ordenes: ordenesActualizadas,
        cubiertas: cubiertasActualizadas,
        alertas: alertasActualizadas,
        bitacora: [
          ...prev.bitacora,
          ...bitacoraExtra,
          crearLog(
            destino === "desecho" ? "Cubierta retirada" : destino === "stock" ? "Cubierta a pañol" : "Cubierta montada",
            detalleLog
          ),
        ],
      };
    });

  const addTallerExterno = (t) =>
    persist((prev) => ({
      ...prev,
      talleresExternos: [...prev.talleresExternos, { id: uid("ext"), ...t }],
      bitacora: [
        ...prev.bitacora,
        crearLog(
          "Taller externo",
          `Unidad ${patUB(t.patente, t.numeroUnidad)} — ${t.trabajoRealizado || "sin detalle"} (${formatMoney(t.importe)})`
        ),
      ],
    }));

  const addNovedad = (n) =>
    persist((prev) => ({
      ...prev,
      novedades: [
        ...prev.novedades,
        { id: uid("nov"), ...n, informe: n.informe || proximoInforme(prev.novedades) },
      ],
      bitacora: [
        ...prev.bitacora,
        crearLog("Novedad de unidad", `Unidad ${patUB(n.patente, n.numeroUnidad)} — ${n.tipo}: ${n.descripcion}`),
      ],
    }));

  const resolverNovedad = (id) =>
    persist((prev) => ({
      ...prev,
      novedades: prev.novedades.map((n) =>
        n.id === id ? { ...n, estado: n.estado === "pendiente" ? "resuelto" : "pendiente" } : n
      ),
    }));

  const removeNovedad = (id) =>
    persist((prev) => ({
      ...prev,
      novedades: prev.novedades.filter((n) => n.id !== id),
    }));

  const removeTallerExterno = (id) =>
    persist((prev) => ({
      ...prev,
      talleresExternos: prev.talleresExternos.filter((t) => t.id !== id),
    }));

  const addAlerta = (a) =>
    persist((prev) => ({
      ...prev,
      alertas: [...prev.alertas, { id: uid("alerta"), ...a }],
      bitacora: [
        ...prev.bitacora,
        crearLog("Vencimiento registrado", `${a.tipo} — ${a.asociadoA} (vence ${formatShort(a.fechaVencimiento)})`),
      ],
    }));

  const removeAlerta = (id) =>
    persist((prev) => ({
      ...prev,
      alertas: prev.alertas.filter((a) => a.id !== id),
    }));

  const editarKmAlerta = (id, kmUltimo, kmProximo, asociadoA) =>
    persist((prev) => {
      const anterior = prev.alertas.find((a) => a.id === id);
      return {
        ...prev,
        alertas: prev.alertas.map((a) =>
          a.id === id ? { ...a, kmUltimo, kmProximo, asociadoA: asociadoA || a.asociadoA } : a
        ),
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Corrección de alerta",
            `${anterior?.asociadoA || "?"}${asociadoA && asociadoA !== anterior?.asociadoA ? ` → ${asociadoA}` : ""} — nuevo KM: ${kmUltimo ?? "s/d"} / ${kmProximo ?? "s/d"}`
          ),
        ],
      };
    });

  // Sincroniza "Fecha último hecho" de las alertas de Cambio de aceite y filtro con la orden de trabajo
  // más reciente de esa unidad cuyo motivo mencione aceite o filtro — para las órdenes cargadas antes
  // de que existiera la actualización automática al abrir una orden nueva.
  const sincronizarFechaAceiteDesdeOrdenes = () =>
    persist((prev) => {
      let cambios = 0;
      const alertasActualizadas = prev.alertas.map((a) => {
        if (a.tipo !== "Cambio de aceite y filtro") return a;
        const ordenesDeAceite = prev.ordenes
          .filter((o) => o.patente === a.asociadoA)
          .filter((o) => {
            const m = normalizarTexto(o.motivo || "");
            return m.includes("aceite") || m.includes("filtro");
          })
          .sort((x, y) => (x.fechaApertura < y.fechaApertura ? 1 : -1));
        if (ordenesDeAceite.length === 0) return a;
        const masReciente = ordenesDeAceite[0].fechaApertura;
        if (masReciente === a.fechaUltimo) return a;
        cambios += 1;
        return { ...a, fechaUltimo: masReciente };
      });
      return {
        ...prev,
        alertas: alertasActualizadas,
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Sincronización de fechas",
            `Fecha último hecho actualizada en ${cambios} alerta${cambios === 1 ? "" : "s"} de Cambio de aceite y filtro, a partir de órdenes ya cargadas`
          ),
        ],
      };
    });

  const removeBitacora = async (id) => window.storage.borrarBitacora(id);

  const ingresoCombustible = (c) =>
    persist((prev) => ({
      ...prev,
      combustible: {
        ...prev.combustible,
        nivel: prev.combustible.nivel + c.litros,
        movimientos: [
          ...prev.combustible.movimientos,
          { id: uid("comb"), tipo: "ingreso", numeroUnidad: "", patente: "", km: null, previoAjuste: false, ...c },
        ],
      },
      bitacora: [...prev.bitacora, crearLog("Ingreso combustible", `Carga de tanque: ${c.litros} L`)],
    }));

  const cargaCombustible = (c) =>
    persist((prev) => {
      let alertasActualizadas = prev.alertas;
      if (c.km !== null && c.km !== undefined && c.patente) {
        alertasActualizadas = prev.alertas.map((a) =>
          a.tipo === "Cambio de aceite y filtro" &&
          a.asociadoA === c.patente &&
          (a.kmProximo === null || c.km > a.kmProximo)
            ? { ...a, kmProximo: c.km }
            : a
        );
      }
      return {
        ...prev,
        combustible: {
          ...prev.combustible,
          nivel: prev.combustible.nivel - c.litros,
          movimientos: [...prev.combustible.movimientos, { id: uid("comb"), tipo: "carga", previoAjuste: false, ...c }],
        },
        alertas: alertasActualizadas,
        bitacora: [
          ...prev.bitacora,
          crearLog("Carga combustible", `Unidad ${patUB(c.patente)} — ${c.litros} L (KM: ${c.km ?? "s/d"})`),
        ],
      };
    });

  // Modifica los litros de un movimiento (solo Administrador): recalcula el importe con el mismo precio por litro
  // y corrige el nivel del tanque por la diferencia. Si el movimiento es anterior a un ajuste de nivel, el nivel no se toca.
  const editarLitrosCombustible = (id, nuevosLitros) =>
    persist((prev) => {
      const mov = prev.combustible.movimientos.find((c) => c.id === id);
      if (!mov || mov.litros === nuevosLitros) return prev;
      const diferencia = nuevosLitros - mov.litros;
      const efectoNivel = mov.previoAjuste ? 0 : mov.tipo === "ingreso" ? diferencia : -diferencia;
      const precio =
        mov.precioLitro > 0 ? mov.precioLitro : mov.litros > 0 && mov.importe ? mov.importe / mov.litros : 0;
      const nuevoImporte = precio > 0 ? nuevosLitros * precio : mov.importe;
      return {
        ...prev,
        combustible: {
          ...prev.combustible,
          nivel: prev.combustible.nivel + efectoNivel,
          movimientos: prev.combustible.movimientos.map((c) =>
            c.id === id ? { ...c, litros: nuevosLitros, importe: nuevoImporte } : c
          ),
        },
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Cambio de litros",
            `${mov.tipo === "ingreso" ? "Ingreso a tanque" : `Carga unidad ${patUB(mov.patente)}`}: ${mov.litros} L → ${nuevosLitros} L`
          ),
        ],
      };
    });

  // Corrige el importe total de un movimiento de combustible (solo Administrador). No toca litros ni nivel del tanque.
  const editarImporteCombustible = (id, nuevoImporte) =>
    persist((prev) => {
      const mov = prev.combustible.movimientos.find((c) => c.id === id);
      if (!mov || mov.importe === nuevoImporte) return prev;
      const nuevoPrecio = mov.litros > 0 ? nuevoImporte / mov.litros : mov.precioLitro;
      return {
        ...prev,
        combustible: {
          ...prev.combustible,
          movimientos: prev.combustible.movimientos.map((c) =>
            c.id === id ? { ...c, importe: nuevoImporte, precioLitro: nuevoPrecio } : c
          ),
        },
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Corrección de importe",
            `${mov.tipo === "ingreso" ? "Ingreso a tanque" : `Carga unidad ${patUB(mov.patente)}`} del ${formatShort(mov.fecha)}: ${formatMoney(mov.importe)} → ${formatMoney(nuevoImporte)}`
          ),
        ],
      };
    });

  // Corrige el km de una carga (solo Administrador). No toca litros, importe ni el nivel del tanque.
  const editarKmCarga = (id, nuevoKm) =>
    persist((prev) => {
      const mov = prev.combustible.movimientos.find((c) => c.id === id);
      if (!mov || mov.tipo !== "carga" || mov.km === nuevoKm) return prev;
      return {
        ...prev,
        combustible: {
          ...prev.combustible,
          movimientos: prev.combustible.movimientos.map((c) => (c.id === id ? { ...c, km: nuevoKm } : c)),
        },
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Corrección de km en carga",
            `Unidad ${patUB(mov.patente)} (${formatShort(mov.fecha)}): ${mov.km ?? "s/d"} → ${nuevoKm} km`
          ),
        ],
      };
    });

  const removeCombustible = (id) =>
    persist((prev) => {
      const mov = prev.combustible.movimientos.find((c) => c.id === id);
      if (!mov) return prev;
      return {
        ...prev,
        combustible: {
          ...prev.combustible,
          nivel: mov.previoAjuste
            ? prev.combustible.nivel
            : prev.combustible.nivel - (mov.tipo === "ingreso" ? mov.litros : -mov.litros),
          movimientos: prev.combustible.movimientos.filter((c) => c.id !== id),
        },
      };
    });

  // Ajuste de nivel (solo Administrador): fija el tanque en un valor y deja todo lo anterior como historial,
  // sin que vuelva a modificar el nivel. Los movimientos siguen contando en litros, gasto y rendimiento.
  const ajustarNivelTanque = (nuevoNivel) =>
    persist((prev) => {
      const anterior = prev.combustible.nivel;
      const ahora = new Date();
      return {
        ...prev,
        combustible: {
          ...prev.combustible,
          nivel: nuevoNivel,
          movimientos: prev.combustible.movimientos.map((m) => ({ ...m, previoAjuste: true })),
          ultimoAjuste: {
            fecha: todayISO(),
            hora: ahora.toTimeString().slice(0, 5),
            anterior,
            nuevo: nuevoNivel,
          },
        },
        bitacora: [
          ...prev.bitacora,
          crearLog(
            "Ajuste de nivel del tanque",
            `De ${anterior.toLocaleString("es-AR")} L a ${nuevoNivel.toLocaleString("es-AR")} L — los movimientos anteriores quedan como historial`
          ),
        ],
      };
    });

  const crearSolicitudAnulacion = (tipo, entidadId, motivo, detalle) =>
    persist((prev) => ({
      ...prev,
      solicitudesAnulacion: [
        ...prev.solicitudesAnulacion,
        {
          id: uid("anul"),
          tipo,
          entidadId,
          usuario: usuarioActual,
          fecha: todayISO(),
          hora: new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }),
          motivo,
          detalle,
          estado: "pendiente",
          resolucion: "",
          fechaResolucion: "",
        },
      ],
      bitacora: [...prev.bitacora, crearLog("Solicitud de anulación", `${detalle} — motivo: ${motivo}`)],
    }));

  const solicitarAnulacionMovimiento = (id, motivo, detalle) =>
    crearSolicitudAnulacion("movimiento", id, motivo, detalle);
  const solicitarAnulacionOrden = (id, motivo, detalle) => crearSolicitudAnulacion("orden", id, motivo, detalle);
  const solicitarAnulacionTallerExterno = (id, motivo, detalle) =>
    crearSolicitudAnulacion("tallerExterno", id, motivo, detalle);
  const solicitarAnulacionNovedad = (id, motivo, detalle) => crearSolicitudAnulacion("novedad", id, motivo, detalle);
  const solicitarAnulacionCombustible = (id, motivo, detalle) =>
    crearSolicitudAnulacion("combustible", id, motivo, detalle);

  const aprobarAnulacion = (id, resolucion) => {
    const sol = data.solicitudesAnulacion.find((s) => s.id === id);
    if (!sol) return;
    if (sol.tipo === "movimiento") removeMovimiento(sol.entidadId);
    else if (sol.tipo === "orden") removeOrden(sol.entidadId);
    else if (sol.tipo === "tallerExterno") removeTallerExterno(sol.entidadId);
    else if (sol.tipo === "novedad") removeNovedad(sol.entidadId);
    else if (sol.tipo === "combustible") removeCombustible(sol.entidadId);
    persist((prev) => ({
      ...prev,
      solicitudesAnulacion: prev.solicitudesAnulacion.map((s) =>
        s.id === id ? { ...s, estado: "aprobada", resolucion, fechaResolucion: todayISO() } : s
      ),
    }));
  };

  const rechazarAnulacion = (id, resolucion) =>
    persist((prev) => ({
      ...prev,
      solicitudesAnulacion: prev.solicitudesAnulacion.map((s) =>
        s.id === id ? { ...s, estado: "rechazada", resolucion, fechaResolucion: todayISO() } : s
      ),
    }));

  if (loading || !data) {
    return (
      <div className="flex h-[500px] w-full items-center justify-center bg-slate-100">
        <Loader2 className="animate-spin text-slate-700" size={28} />
      </div>
    );
  }

  if (!rol) {
    return (
      <div className="flex min-h-[600px] w-full items-center justify-center bg-slate-100 p-6 font-sans">
        <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-8 text-center shadow-lg">
          <p className="mb-2 text-sm font-bold uppercase tracking-[0.2em] text-amber-600">TallerPro</p>
          <h1 className="mb-3 text-xl font-black text-slate-900">La sesión finalizó</h1>
          <p className="mb-6 text-sm text-slate-600">Ingresá nuevamente con tu usuario y contraseña.</p>
          <a
            href="/login"
            className="inline-flex rounded-md bg-slate-900 px-5 py-3 text-sm font-bold uppercase tracking-wide text-white hover:bg-slate-800"
          >
            Volver al ingreso
          </a>
        </div>
      </div>
    );
  }

  const esAdmin = rol === "administrador" || rol === "developer";

  const valorTotalStock = data.productos.reduce((s, p) => s + p.stock * p.precioUnitario, 0);
  const alertasVencidas = data.alertas.filter((a) => estadoAlertaCompleto(a, data.combustible).estado === "vencido").length;
  const alertasPorVencer = data.alertas.filter((a) => estadoAlertaCompleto(a, data.combustible).estado === "por_vencer").length;
  const tabs = [
    { key: "inicio", label: "Inicio", icon: Home },
    { key: "panol", label: "Pañol", icon: Package },
    { key: "ordenes", label: "Órdenes de Trabajo", icon: FileText },
    { key: "movimientos", label: "Movimientos", icon: ClipboardList },
    ...(esAdmin ? [{ key: "por-unidad", label: "Por Unidad", icon: Truck }] : []),
    { key: "externo", label: "Taller Externo", icon: Wrench },
    { key: "novedades", label: "Novedades", icon: ClipboardList },
    { key: "combustible", label: "Combustible", icon: Fuel },
    { key: "cubiertas", label: "Cubiertas", icon: Truck },
    { key: "alertas", label: "Alertas", icon: AlertTriangle },
    ...(esAdmin
      ? [
          { key: "flota", label: "Flota", icon: Truck },
          { key: "kpi", label: "KPI", icon: BarChart3 },
          { key: "km", label: "Km mensuales", icon: Gauge },
          { key: "operadores", label: "Consulta de Operador", icon: User },
          {
            key: "anulaciones",
            label: `Anulaciones${
              data.solicitudesAnulacion.filter((s) => s.estado === "pendiente").length > 0
                ? ` (${data.solicitudesAnulacion.filter((s) => s.estado === "pendiente").length})`
                : ""
            }`,
            icon: AlertTriangle,
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-[600px] w-full bg-slate-100 font-sans">
      <datalist id="flota-patentes">
        {data.flota.map((f) => (
          <option key={f.id} value={f.patente}>{`UB ${f.numeroUnidad}`}</option>
        ))}
      </datalist>
      {bloqueo && (
        <AvisoBloqueo
          bloqueo={bloqueo}
          copias={copias}
          esAdmin={esAdmin}
          onReintentar={cargarDesdeStorage}
          onRestaurar={restaurarDatos}
          onEmpezar={empezarDeCero}
        />
      )}
      {respaldoAbierto && esAdmin && (
        <PanelRespaldo
          data={data}
          copias={copias}
          onRestaurar={restaurarDatos}
          onCerrar={() => setRespaldoAbierto(false)}
        />
      )}
      {!storageOk && (
        <div className="bg-red-600 px-6 py-2 text-center text-xs font-semibold text-white">
          No se puede guardar en este momento. Abrí este panel desde claude.ai (no como archivo
          descargado en la PC) para que los cambios se guarden solos.
        </div>
      )}

      {(alertasVencidas > 0 || alertasPorVencer > 0) && (
        <>
          <style>{`
            @keyframes parpadeoAlerta { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
            .alerta-parpadeo { animation: parpadeoAlerta 1.1s ease-in-out infinite; }
            @media (prefers-reduced-motion: reduce) { .alerta-parpadeo { animation: none; } }
          `}</style>
          <button
            onClick={() => setTab("alertas")}
            className={`flex w-full items-center justify-center gap-2 bg-red-600 px-6 py-2 text-center text-xs font-bold uppercase tracking-wide text-white transition hover:bg-red-700 ${
              alertasVencidas > 0 ? "alerta-parpadeo" : ""
            }`}
          >
            <AlertTriangle size={14} />
            {alertasVencidas > 0 && (
              <span>
                Tenés {alertasVencidas} alerta{alertasVencidas === 1 ? "" : "s"} vencida
                {alertasVencidas === 1 ? "" : "s"}
              </span>
            )}
            {alertasVencidas > 0 && alertasPorVencer > 0 && <span>·</span>}
            {alertasPorVencer > 0 && (
              <span>
                {alertasPorVencer} por vencer pronto
              </span>
            )}
            <span className="underline">Ver</span>
          </button>
        </>
      )}

      <header className="bg-slate-900 px-6 py-5">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img src={LOGO_EMPRESA} alt="Logo" className="h-10 w-auto rounded" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
                  TallerPro · Taller
                </p>
                <h1 className="text-2xl font-black uppercase tracking-wide text-white">
                  TallerPro
                </h1>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-gray-200">
                {saveState === "saving" && (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Guardando…
                  </>
                )}
                {saveState === "saved" && (
                  <>
                    <Check size={14} className="text-emerald-400" /> Guardado
                  </>
                )}
                {saveState === "error" && (
                  <>
                    <AlertTriangle size={14} className="text-red-400" /> Error al guardar
                  </>
                )}
                {saveState === "idle" && <span>Sin cambios</span>}
              </div>
              <button
                type="button"
                onClick={forceSave}
                className="flex items-center gap-1.5 rounded-md border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-slate-700"
              >
                <Save size={13} /> Guardar ahora
              </button>
              <button
                type="button"
                onClick={actualizarAhora}
                disabled={actualizando}
                title="Trae lo último guardado por otros usuarios — usalo antes de empezar a cargar algo"
                className="flex items-center gap-1.5 rounded-md border border-amber-500 bg-amber-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-900 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw size={13} className={actualizando ? "animate-spin" : ""} />
                {actualizadoOk ? "Actualizado ✓" : "Actualizar"}
              </button>
              {esAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    cargarCopias();
                    setRespaldoAbierto(true);
                  }}
                  title="Sacar una copia de los datos o restaurar una"
                  className="flex items-center gap-1.5 rounded-md border border-emerald-400 bg-emerald-500 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-slate-900 transition hover:bg-emerald-400"
                >
                  <Save size={13} /> Respaldo
                </button>
              )}
              <span className="flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-100">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: COLOR_POR_USUARIO[usuarioActual] || "#94a3b8" }}
                  title={usuarioActual}
                />
                {esAdmin ? <Lock size={12} /> : <User size={12} />} {usuarioActual}
              </span>
              {rol === "developer" && (
                <a
                  href="/dev/"
                  title="Apartado Dev: usuarios, contraseñas, permisos y actividad del portal"
                  className="flex items-center gap-1.5 rounded-md border border-violet-400 bg-violet-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-violet-500"
                >
                  <Wrench size={13} /> Dev
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  if (window.__cerrarSesion) {
                    window.__cerrarSesion();
                    return;
                  }
                  setRol(null);
                  setUsuarioActual(null);
                }}
                className="flex items-center gap-1.5 rounded-md border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-slate-700"
                title="Cerrar sesión"
              >
                <LogOut size={13} /> Salir
              </button>
            </div>
          </div>
          {saveError && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className={`text-xs font-semibold ${saveState === "error" ? "text-red-400" : "text-amber-400"}`}>
                {saveError}
              </p>
              {hayCambiosPendientes && (
                <>
                  <button type="button" onClick={forceSave} className="rounded border border-red-300 px-2 py-1 text-[11px] font-bold text-white hover:bg-red-900">
                    Reintentar guardado
                  </button>
                  <button type="button" onClick={combinarCambiosPendientes} disabled={actualizando} className="rounded border border-amber-300 px-2 py-1 text-[11px] font-bold text-white hover:bg-amber-900 disabled:opacity-50">
                    Combinar con lo nuevo
                  </button>
                  <button type="button" onClick={descargarBorrador} className="rounded border border-slate-400 px-2 py-1 text-[11px] font-bold text-white hover:bg-slate-700">
                    Descargar borrador
                  </button>
                </>
              )}
            </div>
          )}
          {hayCambiosPendientes && !saveError && (
            <p className="mt-2 text-xs font-semibold text-amber-300">Hay cambios pendientes de guardar. Si aparece un conflicto, se conservarán en esta pantalla.</p>
          )}
          <div
            className="mt-4 h-1.5 w-full rounded-full"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, #fbbf24, #fbbf24 14px, transparent 14px, transparent 28px)",
            }}
          />
        </div>
      </header>

      <nav className="border-b border-slate-300 bg-white px-6">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            const colorModulo = COLOR_MODULO[t.key] || "#94a3b8";
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-bold uppercase tracking-wide transition ${
                  active
                    ? "border-amber-400 text-slate-900"
                    : "border-transparent text-gray-600 hover:text-gray-900"
                }`}
              >
                <Icon size={15} style={{ color: colorModulo, opacity: active ? 1 : 0.65 }} /> {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      <main className="mx-auto max-w-6xl px-6 py-6">
        {tab === "inicio" && (
          <div>
            <SectionHeader
              color={COLOR_MODULO.inicio}
              icon={Home}
              title={`Hola, ${usuarioActual}`}
              subtitle={new Date().toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            />

            {/* Franja decorativa: ruta punteada con herramientas, batería y bujía — guiño al taller y al transporte */}
            <div className="mb-5 overflow-hidden rounded-lg border border-gray-100 bg-slate-50">
              <svg viewBox="0 0 1000 64" preserveAspectRatio="none" className="h-14 w-full">
                <line x1="0" y1="32" x2="1000" y2="32" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="16 12" />
                <g stroke="#9ca3af" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
                  {/* llave inglesa */}
                  <g transform="translate(70,16)">
                    <circle cx="0" cy="6" r="7" />
                    <line x1="5.5" y1="11" x2="25" y2="30" />
                    <circle cx="30" cy="35" r="7" />
                  </g>
                  {/* bateria */}
                  <g transform="translate(240,10)">
                    <rect x="0" y="8" width="36" height="24" rx="2" />
                    <line x1="9" y1="8" x2="9" y2="2" />
                    <line x1="27" y1="8" x2="27" y2="2" />
                    <line x1="11" y1="20" x2="21" y2="20" />
                    <line x1="16" y1="15" x2="16" y2="25" />
                  </g>
                  {/* bujia */}
                  <g transform="translate(430,6)">
                    <rect x="0" y="0" width="16" height="14" rx="2" />
                    <line x1="8" y1="14" x2="8" y2="33" />
                    <path d="M 8 33 L 3 40 M 8 33 L 13 40" />
                  </g>
                  {/* destornillador */}
                  <g transform="translate(600,10)">
                    <rect x="0" y="10" width="10" height="8" rx="1.5" />
                    <line x1="10" y1="14" x2="40" y2="14" />
                    <line x1="40" y1="14" x2="34" y2="9" />
                    <line x1="40" y1="14" x2="34" y2="19" />
                  </g>
                  {/* llave inglesa 2 */}
                  <g transform="translate(760,16)">
                    <circle cx="0" cy="6" r="7" />
                    <line x1="5.5" y1="11" x2="25" y2="30" />
                    <circle cx="30" cy="35" r="7" />
                  </g>
                  {/* bateria 2 */}
                  <g transform="translate(900,10)">
                    <rect x="0" y="8" width="36" height="24" rx="2" />
                    <line x1="9" y1="8" x2="9" y2="2" />
                    <line x1="27" y1="8" x2="27" y2="2" />
                    <line x1="11" y1="20" x2="21" y2="20" />
                    <line x1="16" y1="15" x2="16" y2="25" />
                  </g>
                </g>
              </svg>
            </div>

            <div className={`grid gap-3 sm:grid-cols-2 ${esAdmin ? "lg:grid-cols-5" : "lg:grid-cols-3"}`}>
              <button
                onClick={() => setTab("alertas")}
                className={`rounded-lg border p-4 text-left shadow-sm transition hover:shadow-md ${
                  alertasVencidas + alertasPorVencer > 0 ? "border-red-300 bg-red-50" : "border-gray-200 bg-white"
                }`}
              >
                <AlertTriangle size={18} className={alertasVencidas + alertasPorVencer > 0 ? "text-red-600" : "text-gray-600"} />
                <p className="mt-2 text-2xl font-black text-slate-900">{alertasVencidas + alertasPorVencer}</p>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-700">Alertas pendientes</p>
                {alertasVencidas > 0 && <p className="mt-0.5 text-[11px] font-semibold text-red-600">{alertasVencidas} vencida{alertasVencidas === 1 ? "" : "s"}</p>}
              </button>

              <button
                onClick={() => setTab("ordenes")}
                className="rounded-lg border border-gray-200 bg-white p-4 text-left shadow-sm transition hover:shadow-md"
              >
                <FileText size={18} className="text-slate-700" />
                <p className="mt-2 text-2xl font-black text-slate-900">
                  {data.ordenes.filter((o) => o.estado === "abierta").length}
                </p>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-700">Órdenes abiertas</p>
              </button>

              {esAdmin && (
                <>
              <button
                onClick={() => setTab("panol")}
                className="rounded-lg border border-gray-200 bg-white p-4 text-left shadow-sm transition hover:shadow-md"
              >
                <Package size={18} className="text-slate-700" />
                <p className="mt-2 text-2xl font-black text-slate-900">{data.productos.length}</p>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-700">Repuestos en el pañol</p>
                {esAdmin && <p className="mt-0.5 text-[11px] font-semibold text-gray-700">{formatMoney(valorTotalStock)}</p>}
              </button>

              <button
                onClick={() => setTab("cubiertas")}
                className="rounded-lg border border-gray-200 bg-white p-4 text-left shadow-sm transition hover:shadow-md"
              >
                <Truck size={18} className="text-slate-700" />
                <p className="mt-2 text-2xl font-black text-slate-900">
                  {data.cubiertas.filter((c) => c.ubicacion === "stock").length}
                </p>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-700">Cubiertas en el pañol</p>
              </button>
                </>
              )}

              <button
                onClick={() => setTab("combustible")}
                className="rounded-lg border border-gray-200 bg-white p-4 text-left shadow-sm transition hover:shadow-md"
              >
                <Fuel size={18} className="text-slate-700" />
                <p className="mt-2 text-2xl font-black text-slate-900">
                  {Math.max(0, Math.round(data.combustible.nivel)).toLocaleString("es-AR")} L
                </p>
                <p className="text-xs font-bold uppercase tracking-wide text-gray-700">Tanque de gasoil</p>
                <p className="mt-0.5 text-[11px] font-semibold text-gray-700">
                  {data.combustible.capacidad > 0
                    ? `${Math.min(100, Math.max(0, Math.round((data.combustible.nivel / data.combustible.capacidad) * 100)))}% de ${data.combustible.capacidad.toLocaleString("es-AR")} L`
                    : ""}
                </p>
              </button>
            </div>
            <p className="mt-5 text-xs text-gray-600">Tocá cualquier tarjeta para ir directo a esa pestaña.</p>
          </div>
        )}

        {tab === "panol" && (
          <div>
            <style>{"@media print { header, nav, .no-print { display: none !important; } }"}</style>
            <div className="mb-4 hidden items-center gap-3 border-b-2 border-slate-900 pb-3 print:flex">
              <img src={LOGO_EMPRESA} alt="Logo" className="h-10 w-auto rounded" />
              <p className="text-sm font-black uppercase tracking-[0.2em] text-slate-900">TallerPro · Taller</p>
            </div>
            <div className="mb-5 flex items-center justify-between">
              <SectionHeader
                color={COLOR_MODULO.panol}
                icon={Package}
                title="Pañol"
                subtitle={`${data.productos.length} repuesto${
                  data.productos.length === 1 ? "" : "s"
                } cargados — valor total en stock: ${formatMoney(valorTotalStock)}`}
              />
              <div className="no-print flex items-center gap-2">
                {esAdmin && data.productos.length > 0 && (
                  confirmarRenumerado ? (
                    <div className="flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5">
                      <span className="text-[11px] font-semibold text-amber-800">¿Renumerar todo desde 1000?</span>
                      <button
                        onClick={() => {
                          renumerarArticulos();
                          setConfirmarRenumerado(false);
                        }}
                        className="rounded bg-amber-600 px-2 py-1 text-[11px] font-bold uppercase text-white hover:bg-amber-700"
                      >
                        Sí
                      </button>
                      <button
                        onClick={() => setConfirmarRenumerado(false)}
                        className="rounded bg-white px-2 py-1 text-[11px] font-bold uppercase text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmarRenumerado(true)}
                      className="flex shrink-0 items-center gap-1.5 rounded-md bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-700 ring-1 ring-inset ring-slate-300 transition hover:bg-gray-50"
                      title="Reordena los N° de artículo de forma correlativa desde 1000, por orden alfabético"
                    >
                      <Gauge size={14} /> Renumerar (1000+)
                    </button>
                  )
                )}
                <button
                  onClick={() => window.print()}
                  className="flex shrink-0 items-center gap-1.5 rounded-md bg-slate-700 px-3 py-2 text-xs font-bold uppercase tracking-wide text-white transition hover:bg-slate-800"
                >
                  <Printer size={14} /> Imprimir
                </button>
              </div>
            </div>
            <div className="no-print">
              <IngresoPanol
                productos={data.productos}
                onIngreso={addMovimiento}
                onCambiarPrecio={editarPrecioProducto}
                esAdmin={esAdmin}
              />
              <ProductForm onAdd={addProducto} productos={data.productos} esAdmin={esAdmin} />
              <ConsultaEscaneo productos={data.productos} />
              <EtiquetasPanol productos={data.productos} />
            </div>
            <CargaMasivaConteo productos={data.productos} onAplicar={bulkUpdateStock} esAdmin={esAdmin} />
            <StockTable
              productos={data.productos}
              onRemove={removeProducto}
              onEditarPrecio={editarPrecioProducto}
              onAjustarStock={ajustarStockProducto}
              puedeEliminar={esAdmin}
              esAdmin={esAdmin}
            />
            {data.productos.length > 0 && (
              <div className="no-print mt-4 flex justify-center">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 rounded-md bg-slate-700 px-5 py-2.5 text-sm font-bold uppercase tracking-wide text-white transition hover:bg-slate-800"
                >
                  <Printer size={16} /> Imprimir lista de stock
                </button>
              </div>
            )}
          </div>
        )}

        {tab === "ordenes" && (
          <OrdenesManager
            ordenes={data.ordenes}
            movimientos={data.movimientos}
            productos={data.productos}
            flota={data.flota}
            onAbrirConRepuestos={abrirOrdenConRepuestos}
            onCerrar={cerrarOrden}
            onEditarHoras={editarHorasOrden}
            onRemove={removeOrden}
            puedeEliminar={esAdmin}
            onSolicitarAnulacion={!esAdmin ? solicitarAnulacionOrden : null}
            esAdmin={esAdmin}
          />
        )}

        {tab === "movimientos" && (
          <div>
            <SectionHeader
              color={COLOR_MODULO.movimientos}
              icon={ClipboardList}
              title="Movimientos"
              subtitle={`${data.movimientos.length} movimiento${
                data.movimientos.length === 1 ? "" : "s"
              } registrados`}
            />
            <MovementForm
              productos={data.productos}
              ordenes={data.ordenes}
              onSubmit={addMovimiento}
              esAdmin={esAdmin}
              onCerrarOrden={cerrarOrden}
            />
            <MovementsTable
              movimientos={data.movimientos}
              productos={data.productos}
              onRemove={removeMovimiento}
              puedeEliminar={esAdmin}
              onSolicitarAnulacion={!esAdmin ? solicitarAnulacionMovimiento : null}
              esAdmin={esAdmin}
            />
          </div>
        )}

        {tab === "por-unidad" && esAdmin && (
          <div>
            <SectionHeader
              color={COLOR_MODULO["por-unidad"]}
              icon={Truck}
              title="Historial por unidad"
              subtitle="Ficha completa: órdenes, repuestos, taller externo, combustible, cubiertas y alertas"
            />
            <PorUnidad
              flota={data.flota}
              movimientos={data.movimientos}
              productos={data.productos}
              ordenes={data.ordenes}
              talleresExternos={data.talleresExternos}
              combustible={data.combustible}
              cubiertas={data.cubiertas}
              alertas={data.alertas}
              esAdmin={esAdmin}
            />
          </div>
        )}

        {tab === "externo" && (
          <TalleresExternosManager
            registros={data.talleresExternos}
            flota={data.flota}
            onAdd={addTallerExterno}
            onRemove={removeTallerExterno}
            puedeEliminar={esAdmin}
            onSolicitarAnulacion={!esAdmin ? solicitarAnulacionTallerExterno : null}
            esAdmin={esAdmin}
          />
        )}

        {tab === "novedades" && (
          <NovedadesManager
            novedades={data.novedades}
            flota={data.flota}
            onAdd={addNovedad}
            onResolver={resolverNovedad}
            onRemove={removeNovedad}
            puedeEliminar={esAdmin}
            onSolicitarAnulacion={!esAdmin ? solicitarAnulacionNovedad : null}
            esAdmin={esAdmin}
            usuario={usuarioActual}
          />
        )}

        {tab === "combustible" && (
          <CombustibleManager
            combustible={data.combustible}
            flota={data.flota}
            onIngreso={ingresoCombustible}
            onCarga={cargaCombustible}
            onRemove={removeCombustible}
            onEditarLitros={editarLitrosCombustible}
            onEditarImporte={esAdmin ? editarImporteCombustible : null}
            onEditarKm={editarKmCarga}
            onAjustarNivel={ajustarNivelTanque}
            puedeEliminar={esAdmin}
            onSolicitarAnulacion={!esAdmin ? solicitarAnulacionCombustible : null}
            esAdmin={esAdmin}
          />
        )}

        {tab === "cubiertas" && (
          <CubiertasManager
            cubiertas={data.cubiertas}
            flota={data.flota}
            ordenes={data.ordenes}
            onCargar={cargarCubierta}
            onMover={moverCubierta}
            onCerrarOrden={cerrarOrden}
            onRemove={removeCubierta}
            onCambiarCodigos={esAdmin ? cambiarCodigosCubiertas : null}
            esAdmin={esAdmin}
            puedeEliminar={esAdmin}
          />
        )}

        {tab === "alertas" && (
          <AlertasManager
            alertas={data.alertas}
            ordenes={data.ordenes}
            flota={data.flota}
            onAdd={addAlerta}
            onRemove={removeAlerta}
            onEditarKm={editarKmAlerta}
            onSincronizarFechaAceite={sincronizarFechaAceiteDesdeOrdenes}
            puedeEliminar={esAdmin}
            combustible={data.combustible}
            esAdmin={esAdmin}
          />
        )}

        {tab === "km" && esAdmin && <KmMensuales combustible={data.combustible} flota={data.flota} />}

        {tab === "kpi" && (
          <div>
            <KpiBoard
              productos={data.productos}
              movimientos={data.movimientos}
              ordenes={data.ordenes}
              talleresExternos={data.talleresExternos}
              combustible={data.combustible}
              flota={data.flota}
            />
            {esAdmin && (
              <ReincidenciasUnidades
                ordenes={data.ordenes}
                movimientos={data.movimientos}
                productos={data.productos}
                flota={data.flota}
              />
            )}
            {esAdmin && (
              <MejoresMoviles
                flota={data.flota}
                ordenes={data.ordenes}
                movimientos={data.movimientos}
                talleresExternos={data.talleresExternos}
              />
            )}
            <CierreDeMes
              productos={data.productos}
              flota={data.flota}
              movimientos={data.movimientos}
              ordenes={data.ordenes}
              talleresExternos={data.talleresExternos}
              combustible={data.combustible}
            />
          </div>
        )}

        {tab === "flota" && (
          <FlotaManager
            flota={data.flota}
            onAdd={addFlota}
            onBulkAdd={bulkAddFlota}
            onRemove={removeFlota}
            onEditar={editarFlota}
            puedeEliminar={esAdmin}
          />
        )}

        {tab === "operadores" && <ConsultaOperador onRemove={removeBitacora} />}

        {tab === "anulaciones" && (
          <RevisionAnulaciones
            solicitudes={data.solicitudesAnulacion}
            onAprobar={aprobarAnulacion}
            onRechazar={rechazarAnulacion}
          />
        )}
      </main>
    </div>
  );
}
