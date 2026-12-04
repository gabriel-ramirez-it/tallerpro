// Reemplaza el "window.storage" del chat por el almacenamiento del servidor.
// TallerPro usa: get(clave, compartido), set(clave, valor, compartido), delete(clave), list(prefijo).
const revisiones = new Map(); // versión que el servidor tenía la última vez que esta pantalla leyó o guardó cada clave

async function pedir(ruta, opciones = {}) {
  const r = await fetch(ruta, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...opciones,
  });
  if (r.status === 401) {
    location.href = "/login?next=" + encodeURIComponent(location.pathname);
    throw new Error("La sesión venció. Volvé a ingresar.");
  }
  return r;
}

export function instalarAlmacen() {
  window.storage = {
    async get(clave, compartido = true) {
      const r = await pedir("/api/storage/" + encodeURIComponent(clave));
      if (r.status === 404) throw new Error("Key not found: " + clave);
      if (!r.ok) throw new Error("No se pudo leer del servidor (" + r.status + ").");
      const j = await r.json();
      revisiones.set(clave, j.rev);
      return { key: clave, value: j.value, shared: compartido };
    },
    async set(clave, valor, compartido = true, opciones = {}) {
      const cuerpo = { value: valor };
      if (revisiones.has(clave)) cuerpo.baseRev = revisiones.get(clave);
      const esTaller = clave === "panol-taller:data";
      const ruta = esTaller ? "/api/taller/documento" : "/api/storage/" + encodeURIComponent(clave);
      if (esTaller) cuerpo.bitacora = opciones.bitacora || { agregar: [] };
      const r = await pedir(ruta, { method: "PUT", body: JSON.stringify(cuerpo) });
      if (r.status === 409) {
        throw new Error("Otra persona guardó cambios antes que vos. Apretá Actualizar para ver lo último (lo que acabás de cargar no se guardó).");
      }
      if (r.status === 413) throw new Error("Los datos son demasiado grandes para el servidor.");
      if (!r.ok) {
        const detalle = await r.json().catch(() => null);
        throw new Error(detalle?.error || "No se pudo guardar en el servidor (" + r.status + ").");
      }
      const j = await r.json();
      revisiones.set(clave, j.rev);
      return { key: clave, value: valor, shared: compartido };
    },
    async leerBitacora({ usuario = "", buscar = "", limite = 50, desde = 0 } = {}) {
      const params = new URLSearchParams({ limite: String(limite), desde: String(desde) });
      if (usuario) params.set("usuario", usuario);
      if (buscar) params.set("buscar", buscar);
      const r = await pedir("/api/taller/bitacora?" + params.toString());
      if (!r.ok) throw new Error("No se pudo leer la bitácora (" + r.status + ").");
      return r.json();
    },
    async leerBitacoraCompleta() {
      const limite = 200;
      const todas = [];
      let total = Infinity;
      while (todas.length < total) {
        const pagina = await this.leerBitacora({ limite, desde: todas.length });
        todas.push(...pagina.registros);
        total = pagina.total;
      }
      return todas;
    },
    async borrarBitacora(id) {
      const r = await pedir("/api/taller/bitacora/" + encodeURIComponent(id), { method: "DELETE" });
      if (!r.ok) throw new Error("No se pudo borrar la entrada de bitácora (" + r.status + ").");
      return r.json();
    },
    async delete(clave, compartido = true) {
      const r = await pedir("/api/storage/" + encodeURIComponent(clave), { method: "DELETE" });
      revisiones.delete(clave);
      if (!r.ok) throw new Error("No se pudo borrar (" + r.status + ").");
      return { key: clave, deleted: true, shared: compartido };
    },
    async list(prefijo = "", compartido = true) {
      const r = await pedir("/api/storage?prefix=" + encodeURIComponent(prefijo));
      if (!r.ok) throw new Error("No se pudo listar (" + r.status + ").");
      const j = await r.json();
      return { keys: j.keys, prefix: prefijo, shared: compartido };
    },
  };
}
