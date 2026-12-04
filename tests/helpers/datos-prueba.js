export function datosCompletosPrueba() {
  return {
    productos: [
      { id: "prod_1", nombre: "Filtro", numeroArticulo: "1000", stock: 10, precioUnitario: 1234 },
    ],
    movimientos: [
      {
        id: "mov_1", productoId: "prod_1", tipo: "ingreso", cantidad: 10, fecha: "2026-10-29",
        patente: "", importe: 12340, accion: "", nota: "", ordenId: "",
      },
    ],
    ordenes: [
      {
        id: "orden_1", patente: "AA000AA", fechaApertura: "2026-10-29", motivo: "Prueba",
        estado: "abierta", fechaCierre: "", notaCierre: "", horasHombre: 3, tipoAccion: "preventiva",
      },
    ],
    talleresExternos: [
      {
        id: "ext_1", numeroUnidad: "1", patente: "AA000AA", fecha: "2026-10-29",
        trabajoRealizado: "Prueba", importe: 500, taller: "X", nota: "",
      },
    ],
    novedades: [
      {
        id: "nov_1", numeroUnidad: "1", patente: "AA000AA", fecha: "2026-10-29", tipo: "Otro",
        quien: "X", descripcion: "D", informe: "INF-1", costo: 100, estado: "pendiente", usuario: "Administrador",
      },
    ],
    combustible: {
      capacidad: 3000,
      nivel: 1000,
      precioPorLitro: 10,
      movimientos: [
        {
          id: "comb_1", tipo: "ingreso", fecha: "2026-10-29", litros: 1000, precioLitro: 10,
          importe: 10000, numeroUnidad: "", patente: "", km: null, nota: "", previoAjuste: false,
        },
      ],
      ultimoAjuste: null,
    },
    bitacora: [
      { id: "log_1", fecha: "2026-10-29", hora: "10:00", usuario: "Administrador", accion: "Inicio", detalle: "Privado" },
    ],
    alertas: [
      {
        id: "alerta_1", tipo: "VTV", asociadoA: "AA000AA", fechaUltimo: "",
        fechaVencimiento: "2027-01-01", kmUltimo: null, kmProximo: null, nota: "",
      },
    ],
    solicitudesAnulacion: [
      {
        id: "anul_1", tipo: "orden", entidadId: "orden_1", usuario: "Administrador",
        fecha: "2026-10-29", hora: "10:00", motivo: "M", detalle: "D", estado: "pendiente",
        resolucion: "", fechaResolucion: "",
      },
    ],
    flota: [
      {
        id: "movil_1", numeroUnidad: "1", patente: "AA000AA", numeroChasis: "SECRET-CH",
        numeroMotor: "SECRET-MO", marca: "Ford", anio: "2024",
      },
    ],
    cubiertas: [
      {
        id: "cub_1", codigo: "C1", numeroArticulo: "2000", marca: "M", medida: "X",
        precioUnitario: 200, kmActual: 0, kmVencimiento: null, estado: "nueva", ubicacion: "stock",
        patente: "", motivo: "", ordenId: "",
      },
    ],
  };
}

export function datosVaciosPrueba() {
  return {
    productos: [],
    movimientos: [],
    ordenes: [],
    talleresExternos: [],
    novedades: [],
    combustible: { capacidad: 3000, nivel: 0, precioPorLitro: 0, movimientos: [], ultimoAjuste: null },
    bitacora: [],
    alertas: [],
    solicitudesAnulacion: [],
    flota: [],
    cubiertas: [],
  };
}
