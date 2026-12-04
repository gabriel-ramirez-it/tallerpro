export class ErrorPeticion extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.name = "ErrorPeticion";
    this.estado = estado;
  }
}

const fallar = (mensaje, estado) => { throw new ErrorPeticion(mensaje, estado); };
const esObjeto = (v) => !!v && typeof v === "object" && !Array.isArray(v);

function exigirCampos(obj, obligatorios, opcionales = []) {
  if (!esObjeto(obj)) fallar("El cuerpo debe ser un objeto JSON.");
  const permitidos = new Set([...obligatorios, ...opcionales]);
  for (const campo of Object.keys(obj)) if (!permitidos.has(campo)) fallar(`Campo no permitido: ${campo}.`);
  for (const campo of obligatorios) if (!Object.hasOwn(obj, campo)) fallar(`Falta el campo: ${campo}.`);
}

export function validarContentTypeJson(req) {
  const tipo = String(req.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
  if (tipo !== "application/json") fallar("Se requiere Content-Type: application/json.", 415);
}

export function parsearJSON(texto) {
  try {
    return JSON.parse(texto);
  } catch (_) {
    fallar("El cuerpo no contiene JSON válido.");
  }
}

export function validarLogin(obj) {
  exigirCampos(obj, ["usuario", "clave"]);
  if (typeof obj.usuario !== "string" || obj.usuario.length < 1 || obj.usuario.length > 80) fallar("Usuario inválido.");
  if (typeof obj.clave !== "string" || obj.clave.length < 1 || obj.clave.length > 1024) fallar("Contraseña inválida.");
  return { usuario: obj.usuario.trim().toLowerCase(), clave: obj.clave };
}

export function validarEscrituraStorage(obj) {
  exigirCampos(obj, ["value"], ["baseRev"]);
  if (typeof obj.value !== "string") fallar("Falta 'value' (texto).");
  if (Object.hasOwn(obj, "baseRev") && (!Number.isInteger(obj.baseRev) || obj.baseRev < 0)) fallar("La revisión base es inválida.");
  return obj;
}

export function validarEscrituraTaller(obj) {
  exigirCampos(obj, ["value", "bitacora"], ["baseRev"]);
  if (typeof obj.value !== "string") fallar("Falta 'value' (texto).");
  if (Object.hasOwn(obj, "baseRev") && (!Number.isInteger(obj.baseRev) || obj.baseRev < 0)) fallar("La revisión base es inválida.");
  exigirCampos(obj.bitacora, ["agregar"], ["borrar", "reemplazar"]);
  if (!Array.isArray(obj.bitacora.agregar) || obj.bitacora.agregar.length > 5000) fallar("La lista de entradas nuevas de bitácora es inválida.");
  if (Object.hasOwn(obj.bitacora, "borrar") && (!Array.isArray(obj.bitacora.borrar) || obj.bitacora.borrar.length > 5000 || obj.bitacora.borrar.some((id) => typeof id !== "string" || !id || id.length > 200))) {
    fallar("La lista de entradas a borrar es inválida.");
  }
  if (Object.hasOwn(obj.bitacora, "reemplazar") && typeof obj.bitacora.reemplazar !== "boolean") fallar("La opción de reemplazo de bitácora es inválida.");
  const campos = ["id", "fecha", "hora", "usuario", "accion", "detalle"];
  for (const entrada of obj.bitacora.agregar) {
    exigirCampos(entrada, campos);
    if (campos.some((campo) => typeof entrada[campo] !== "string" || entrada[campo].length > (campo === "detalle" ? 5000 : 200))) {
      fallar("Una entrada de bitácora tiene valores inválidos.");
    }
    if (!entrada.id) fallar("Una entrada de bitácora no tiene identificador.");
  }
  return obj;
}
