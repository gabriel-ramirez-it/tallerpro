import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, ClipboardList, Clock, Lock, Pencil, Plus, RefreshCw, Search, Trash2, User, Users, X } from "lucide-react";

// Apartado Dev: sólo rol developer (el servidor lo exige en cada llamada).

async function api(ruta, opciones = {}) {
  const r = await fetch(ruta, {
    credentials: "same-origin",
    ...opciones,
    headers: opciones.body ? { "Content-Type": "application/json" } : {},
    body: opciones.body ? JSON.stringify(opciones.body) : undefined,
  });
  if (r.status === 401) {
    location.href = "/login?next=/dev/";
    throw new Error("Sesión vencida");
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
  return datos;
}

const fecha = (ms) => (ms ? new Date(ms).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "medium" }) : "—");
const hace = (ms) => {
  if (!ms) return "—";
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `hace ${s} s`;
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
};
const qs = (obj) => new URLSearchParams(Object.entries(obj).filter(([, v]) => v !== "" && v !== undefined)).toString();

const ROL_COLOR = {
  developer: "bg-violet-100 text-violet-800",
  administrador: "bg-amber-100 text-amber-800",
  operario: "bg-sky-100 text-sky-800",
};
const ACCION_COLOR = {
  ingreso: "text-emerald-700",
  ingreso_fallido: "text-red-700 font-semibold",
  salida: "text-slate-500",
  operacion_rechazada: "text-red-700",
  usuario_eliminado: "text-red-700",
  clave_cambiada: "text-amber-700",
  usuario_modificado: "text-amber-700",
  usuario_creado: "text-violet-700",
  sesion_cerrada: "text-amber-700",
};

const Boton = ({ children, tono = "normal", className = "", ...p }) => {
  const tonos = {
    normal: "border-slate-300 bg-white hover:bg-slate-50 text-slate-700",
    primario: "border-slate-900 bg-slate-900 text-white hover:bg-slate-700",
    peligro: "border-red-300 bg-white text-red-700 hover:bg-red-50",
  };
  return <button type="button" className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-sm disabled:opacity-50 ${tonos[tono]} ${className}`} {...p}>{children}</button>;
};

const Campo = ({ etiqueta, children }) => (
  <label className="flex flex-col gap-1 text-sm text-slate-600">
    <span>{etiqueta}</span>
    {children}
  </label>
);
const entrada = "rounded border border-slate-300 px-2 py-1 text-sm text-slate-900 focus:border-slate-500 focus:outline-none";

function Modal({ titulo, onCerrar, children }) {
  useEffect(() => {
    const tecla = (e) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h3 className="font-semibold text-slate-900">{titulo}</h3>
          <button type="button" onClick={onCerrar} className="text-slate-500 hover:text-slate-900" aria-label="Cerrar"><X size={18} /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

// ---------- Usuarios ----------
function FormUsuario({ opciones, usuario, onListo, onCerrar }) {
  const nuevo = !usuario;
  const [f, setF] = useState(() => usuario
    ? { nombre: usuario.nombre, rol: usuario.rol, apps: usuario.apps, activo: usuario.activo }
    : { usuario: "", nombre: "", rol: "operario", apps: ["taller"], clave: "", clave2: "" });
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cambiar = (k, v) => setF((x) => ({ ...x, [k]: v }));

  const guardar = async (e) => {
    e.preventDefault();
    setError("");
    if (nuevo && f.clave !== f.clave2) return setError("Las contraseñas no coinciden.");
    setEnviando(true);
    try {
      if (nuevo) {
        const { clave2, ...cuerpo } = f;
        await api("/api/dev/usuarios", { method: "POST", body: cuerpo });
      } else {
        await api(`/api/dev/usuarios/${encodeURIComponent(usuario.usuario)}`, { method: "PUT", body: f });
      }
      onListo(nuevo ? `Usuario "${f.usuario.trim().toLowerCase()}" creado.` : `Usuario "${usuario.usuario}" actualizado.`);
    } catch (e2) {
      setError(e2.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal titulo={nuevo ? "Nuevo usuario" : `Editar ${usuario.usuario}`} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-3">
        {nuevo && (
          <Campo etiqueta="Usuario (para ingresar)">
            <input className={entrada} value={f.usuario} onChange={(e) => cambiar("usuario", e.target.value)} autoFocus required maxLength={40} autoComplete="off" />
          </Campo>
        )}
        <Campo etiqueta="Nombre visible">
          <input className={entrada} value={f.nombre} onChange={(e) => cambiar("nombre", e.target.value)} maxLength={100} />
        </Campo>
        <Campo etiqueta="Rol">
          <select className={entrada} value={f.rol} onChange={(e) => cambiar("rol", e.target.value)}>
            {opciones.roles.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Campo>
        <div className="text-sm text-slate-600">
          <div className="mb-1">Aplicaciones</div>
          {opciones.apps.map((a) => (
            <label key={a.id} className="mr-4 inline-flex items-center gap-1">
              <input type="checkbox" checked={f.apps.includes(a.id)}
                onChange={(e) => cambiar("apps", e.target.checked ? [...f.apps, a.id] : f.apps.filter((x) => x !== a.id))} />
              {a.nombre}
            </label>
          ))}
        </div>
        {!nuevo && (
          <label className="inline-flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={f.activo} onChange={(e) => cambiar("activo", e.target.checked)} /> Activo (puede ingresar)
          </label>
        )}
        {nuevo && (
          <>
            <Campo etiqueta={`Contraseña (mínimo ${opciones.minClave} caracteres)`}>
              <input type="password" className={entrada} value={f.clave} onChange={(e) => cambiar("clave", e.target.value)} required minLength={opciones.minClave} autoComplete="new-password" />
            </Campo>
            <Campo etiqueta="Repetir contraseña">
              <input type="password" className={entrada} value={f.clave2} onChange={(e) => cambiar("clave2", e.target.value)} required autoComplete="new-password" />
            </Campo>
          </>
        )}
        {!nuevo && <p className="text-xs text-slate-500">Si cambiás el rol, las aplicaciones o lo desactivás, se cierran sus sesiones abiertas.</p>}
        {error && <p className="rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton type="submit" tono="primario" disabled={enviando}>{nuevo ? "Crear" : "Guardar"}</Boton>
        </div>
      </form>
    </Modal>
  );
}

function FormClave({ opciones, usuario, esYo, onListo, onCerrar }) {
  const [clave, setClave] = useState("");
  const [clave2, setClave2] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const guardar = async (e) => {
    e.preventDefault();
    setError("");
    if (clave !== clave2) return setError("Las contraseñas no coinciden.");
    setEnviando(true);
    try {
      await api(`/api/dev/usuarios/${encodeURIComponent(usuario.usuario)}/clave`, { method: "POST", body: { clave } });
      if (esYo) { location.href = "/login?next=/dev/"; return; }
      onListo(`Contraseña de "${usuario.usuario}" cambiada. Se cerraron sus sesiones.`);
    } catch (e2) {
      setError(e2.message);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Modal titulo={`Contraseña de ${usuario.usuario}`} onCerrar={onCerrar}>
      <form onSubmit={guardar} className="flex flex-col gap-3">
        <Campo etiqueta={`Nueva contraseña (mínimo ${opciones.minClave} caracteres)`}>
          <input type="password" className={entrada} value={clave} onChange={(e) => setClave(e.target.value)} required minLength={opciones.minClave} autoFocus autoComplete="new-password" />
        </Campo>
        <Campo etiqueta="Repetir contraseña">
          <input type="password" className={entrada} value={clave2} onChange={(e) => setClave2(e.target.value)} required autoComplete="new-password" />
        </Campo>
        <p className="text-xs text-slate-500">{esYo ? "Es tu propio usuario: vas a tener que volver a ingresar." : "Se cierran todas las sesiones abiertas de este usuario."}</p>
        {error && <p className="rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton type="submit" tono="primario" disabled={enviando}>Cambiar</Boton>
        </div>
      </form>
    </Modal>
  );
}

function PestanaUsuarios({ opciones, avisar }) {
  const [usuarios, setUsuarios] = useState(null);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState(null); // null | "nuevo" | usuario
  const [claveDe, setClaveDe] = useState(null);

  const cargar = useCallback(async () => {
    try { setUsuarios((await api("/api/dev/usuarios")).usuarios); setError(""); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const listo = (msg) => { setEditando(null); setClaveDe(null); avisar(msg); cargar(); };

  const eliminar = async (u) => {
    if (!window.confirm(`¿Eliminar definitivamente el usuario "${u.usuario}" (${u.nombre})?\n\nSu historial en la bitácora y la auditoría se conserva. Si sólo querés impedir que ingrese, desactivalo.`)) return;
    try { await api(`/api/dev/usuarios/${encodeURIComponent(u.usuario)}`, { method: "DELETE" }); listo(`Usuario "${u.usuario}" eliminado.`); } catch (e) { avisar(e.message, true); }
  };
  const alternarActivo = async (u) => {
    try {
      await api(`/api/dev/usuarios/${encodeURIComponent(u.usuario)}`, { method: "PUT", body: { activo: !u.activo } });
      listo(`Usuario "${u.usuario}" ${u.activo ? "desactivado" : "activado"}.`);
    } catch (e) { avisar(e.message, true); }
  };
  const desbloquear = async (u) => {
    try { await api("/api/dev/desbloquear", { method: "POST", body: { usuario: u.usuario } }); avisar(`Se quitó el bloqueo de ingreso de "${u.usuario}".`); } catch (e) { avisar(e.message, true); }
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Usuarios</h2>
        <div className="flex gap-2">
          <Boton onClick={cargar}><RefreshCw size={14} /> Actualizar</Boton>
          <Boton tono="primario" onClick={() => setEditando("nuevo")}><Plus size={14} /> Nuevo usuario</Boton>
        </div>
      </div>
      {error && <p className="mb-2 rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Usuario</th><th className="px-3 py-2">Rol / apps</th><th className="px-3 py-2">Estado</th>
              <th className="px-3 py-2">Último ingreso</th><th className="px-3 py-2">Última IP</th><th className="px-3 py-2">Sesiones</th><th className="px-3 py-2 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {!usuarios && <tr><td colSpan={7} className="px-3 py-4 text-slate-500">Cargando…</td></tr>}
            {usuarios && usuarios.map((u) => {
              const esYo = u.usuario === opciones.yo;
              return (
                <tr key={u.usuario} className={`border-t border-slate-100 ${u.activo ? "" : "bg-slate-50 text-slate-400"}`}>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900">{u.usuario}{esYo && <span className="ml-1 text-xs text-violet-600">(vos)</span>}</div>
                    <div className="text-xs text-slate-500">{u.nombre}</div>
                  </td>
                  <td className="px-3 py-2">
                    <span className={`rounded px-1.5 py-0.5 text-xs ${ROL_COLOR[u.rol] || "bg-slate-100"}`}>{u.rol}</span>
                    <span className="ml-1 text-xs text-slate-500">{u.apps.join(", ")}</span>
                  </td>
                  <td className="px-3 py-2">
                    {u.activo ? <span className="text-emerald-700">Activo</span> : <span>Desactivado</span>}
                    {u.fallidos24h > 0 && <div className="text-xs text-red-600">{u.fallidos24h} fallido(s) en 24 h</div>}
                  </td>
                  <td className="px-3 py-2" title={fecha(u.ultimoIngreso)}>{hace(u.ultimoIngreso)}</td>
                  <td className="px-3 py-2 font-mono text-xs">{u.ultimaIp || "—"}{u.ipsDistintas > 1 && <div className="font-sans text-slate-500">{u.ipsDistintas} IPs distintas</div>}</td>
                  <td className="px-3 py-2">{u.sesionesAbiertas ? <span className="text-emerald-700">{u.sesionesAbiertas} abierta(s)</span> : "—"}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap justify-end gap-1">
                      <Boton onClick={() => setEditando(u)} title="Editar nombre, rol, apps"><Pencil size={13} /> Editar</Boton>
                      <Boton onClick={() => setClaveDe(u)} title="Cambiar contraseña"><Lock size={13} /> Clave</Boton>
                      {!esYo && <Boton onClick={() => alternarActivo(u)}>{u.activo ? "Desactivar" : "Activar"}</Boton>}
                      <Boton onClick={() => desbloquear(u)} title="Quitar bloqueo por intentos fallidos">Desbloquear</Boton>
                      {!esYo && <Boton tono="peligro" onClick={() => eliminar(u)} title="Eliminar"><Trash2 size={13} /></Boton>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {editando && <FormUsuario opciones={opciones} usuario={editando === "nuevo" ? null : editando} onListo={listo} onCerrar={() => setEditando(null)} />}
      {claveDe && <FormClave opciones={opciones} usuario={claveDe} esYo={claveDe.usuario === opciones.yo} onListo={listo} onCerrar={() => setClaveDe(null)} />}
    </div>
  );
}

// ---------- Sesiones abiertas ----------
function PestanaSesiones({ avisar }) {
  const [sesiones, setSesiones] = useState(null);
  const [error, setError] = useState("");
  const cargar = useCallback(async () => {
    try { setSesiones((await api("/api/dev/sesiones")).sesiones); setError(""); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); const t = setInterval(cargar, 30000); return () => clearInterval(t); }, [cargar]);
  const cerrar = async (s) => {
    if (!window.confirm(`¿Cerrar la sesión de "${s.usuario}" (${s.ip})? Va a tener que volver a ingresar.`)) return;
    try { await api(`/api/dev/sesiones/${s.id}`, { method: "DELETE" }); avisar(`Sesión de "${s.usuario}" cerrada.`); cargar(); } catch (e) { avisar(e.message, true); }
  };
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Sesiones abiertas</h2>
        <Boton onClick={cargar}><RefreshCw size={14} /> Actualizar</Boton>
      </div>
      {error && <p className="mb-2 rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">Usuario</th><th className="px-3 py-2">IP</th><th className="px-3 py-2">Ingresó</th><th className="px-3 py-2">Última actividad</th><th className="px-3 py-2">Vence</th><th className="px-3 py-2" /></tr>
          </thead>
          <tbody>
            {!sesiones && <tr><td colSpan={6} className="px-3 py-4 text-slate-500">Cargando…</td></tr>}
            {sesiones && !sesiones.length && <tr><td colSpan={6} className="px-3 py-4 text-slate-500">No hay sesiones abiertas.</td></tr>}
            {sesiones && sesiones.map((s) => (
              <tr key={s.id} className="border-t border-slate-100">
                <td className="px-3 py-2"><span className="font-medium text-slate-900">{s.usuario}</span> <span className={`ml-1 rounded px-1.5 py-0.5 text-xs ${ROL_COLOR[s.rol] || ""}`}>{s.rol}</span>{s.propia && <span className="ml-1 text-xs text-violet-600">(esta sesión)</span>}</td>
                <td className="px-3 py-2 font-mono text-xs">{s.ip || "—"}</td>
                <td className="px-3 py-2">{fecha(s.creada)}</td>
                <td className="px-3 py-2">{hace(s.ultima)}</td>
                <td className="px-3 py-2">{fecha(s.expira)}</td>
                <td className="px-3 py-2 text-right">{!s.propia && <Boton tono="peligro" onClick={() => cerrar(s)}>Cerrar sesión</Boton>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">Se actualiza sola cada 30 segundos. Una sesión sin actividad se cierra sola al pasar el tiempo de inactividad configurado.</p>
    </div>
  );
}

// ---------- Tabla paginada genérica con filtros ----------
function useConsulta(ruta, filtros, porPagina) {
  const [pagina, setPagina] = useState(0);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState("");
  const clave = JSON.stringify(filtros);
  useEffect(() => { setPagina(0); }, [clave]);
  const cargar = useCallback(async () => {
    try {
      setDatos(await api(`${ruta}?${qs({ ...filtros, limite: porPagina, desde: pagina * porPagina })}`));
      setError("");
    } catch (e) { setError(e.message); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruta, clave, pagina, porPagina]);
  useEffect(() => { const t = setTimeout(cargar, 250); return () => clearTimeout(t); }, [cargar]);
  return { datos, error, pagina, setPagina, cargar };
}

function Paginador({ pagina, setPagina, total, porPagina }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  return (
    <div className="mt-2 flex items-center justify-between text-sm text-slate-600">
      <span>{total} registro(s)</span>
      <div className="flex items-center gap-2">
        <Boton disabled={pagina === 0} onClick={() => setPagina(pagina - 1)}>Anterior</Boton>
        <span>Página {pagina + 1} de {paginas}</span>
        <Boton disabled={pagina + 1 >= paginas} onClick={() => setPagina(pagina + 1)}>Siguiente</Boton>
      </div>
    </div>
  );
}

function PestanaActividad() {
  const [f, setF] = useState({ usuario: "", accion: "", ip: "", buscar: "" });
  const { datos, error, pagina, setPagina, cargar } = useConsulta("/api/dev/actividad", f, 100);
  const cambiar = (k, v) => setF((x) => ({ ...x, [k]: v }));
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Actividad del portal</h2>
        <Boton onClick={cargar}><RefreshCw size={14} /> Actualizar</Boton>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <select className={entrada} value={f.usuario} onChange={(e) => cambiar("usuario", e.target.value)}>
          <option value="">Todos los usuarios</option>
          {(datos?.usuarios || []).map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <select className={entrada} value={f.accion} onChange={(e) => cambiar("accion", e.target.value)}>
          <option value="">Todas las acciones</option>
          {(datos?.acciones || []).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select className={entrada} value={f.ip} onChange={(e) => cambiar("ip", e.target.value)}>
          <option value="">Todas las IP</option>
          {(datos?.ips || []).map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <div className="relative">
          <Search size={14} className="absolute left-2 top-2 text-slate-400" />
          <input className={`${entrada} pl-7`} placeholder="Buscar en el detalle" value={f.buscar} onChange={(e) => cambiar("buscar", e.target.value)} maxLength={200} />
        </div>
      </div>
      {error && <p className="mb-2 rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">Fecha</th><th className="px-3 py-2">Usuario</th><th className="px-3 py-2">Acción</th><th className="px-3 py-2">IP</th><th className="px-3 py-2">Detalle</th></tr>
          </thead>
          <tbody>
            {!datos && <tr><td colSpan={5} className="px-3 py-4 text-slate-500">Cargando…</td></tr>}
            {datos && !datos.registros.length && <tr><td colSpan={5} className="px-3 py-4 text-slate-500">Sin registros con esos filtros.</td></tr>}
            {datos && datos.registros.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 align-top">
                <td className="whitespace-nowrap px-3 py-1.5 text-slate-600">{fecha(r.ts)}</td>
                <td className="px-3 py-1.5 font-medium text-slate-900">{r.usuario || "—"}</td>
                <td className={`whitespace-nowrap px-3 py-1.5 ${ACCION_COLOR[r.accion] || "text-slate-700"}`}>{r.accion}</td>
                <td className="whitespace-nowrap px-3 py-1.5 font-mono text-xs">{r.ip || "—"}</td>
                <td className="px-3 py-1.5 text-slate-600 break-all">{r.detalle}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {datos && <Paginador pagina={pagina} setPagina={setPagina} total={datos.total} porPagina={100} />}
    </div>
  );
}

function PestanaIps() {
  const [ips, setIps] = useState(null);
  const [error, setError] = useState("");
  const cargar = useCallback(async () => {
    try { setIps((await api("/api/dev/ips")).ips); setError(""); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  const porIp = useMemo(() => {
    const m = new Map();
    for (const r of ips || []) {
      if (!m.has(r.ip)) m.set(r.ip, []);
      m.get(r.ip).push(r);
    }
    return [...m.entries()];
  }, [ips]);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Desde qué IP entra cada usuario</h2>
        <Boton onClick={cargar}><RefreshCw size={14} /> Actualizar</Boton>
      </div>
      {error && <p className="mb-2 rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">IP</th><th className="px-3 py-2">Usuario</th><th className="px-3 py-2">Ingresos</th><th className="px-3 py-2">Último ingreso</th></tr>
          </thead>
          <tbody>
            {!ips && <tr><td colSpan={4} className="px-3 py-4 text-slate-500">Cargando…</td></tr>}
            {ips && !ips.length && <tr><td colSpan={4} className="px-3 py-4 text-slate-500">Todavía no hay ingresos registrados.</td></tr>}
            {porIp.map(([ip, filas]) => filas.map((r, i) => (
              <tr key={`${ip}-${r.usuario}`} className={i === 0 ? "border-t border-slate-200" : ""}>
                <td className="px-3 py-1.5 font-mono text-xs">{i === 0 ? ip : ""}{i === 0 && filas.length > 1 && <span className="ml-1 font-sans text-amber-700">({filas.length} usuarios)</span>}</td>
                <td className="px-3 py-1.5 font-medium text-slate-900">{r.usuario}</td>
                <td className="px-3 py-1.5">{r.ingresos}</td>
                <td className="px-3 py-1.5">{fecha(r.ultimo)} <span className="text-slate-400">({hace(r.ultimo)})</span></td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PestanaMovimientos() {
  const [f, setF] = useState({ usuario: "", buscar: "" });
  const { datos, error, pagina, setPagina, cargar } = useConsulta("/api/dev/movimientos", f, 100);
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Movimientos (bitácora de TallerPro)</h2>
        <Boton onClick={cargar}><RefreshCw size={14} /> Actualizar</Boton>
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <select className={entrada} value={f.usuario} onChange={(e) => setF((x) => ({ ...x, usuario: e.target.value }))}>
          <option value="">Todos</option>
          {(datos?.usuarios || []).map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <div className="relative">
          <Search size={14} className="absolute left-2 top-2 text-slate-400" />
          <input className={`${entrada} pl-7`} placeholder="Buscar acción o detalle" value={f.buscar} onChange={(e) => setF((x) => ({ ...x, buscar: e.target.value }))} maxLength={200} />
        </div>
      </div>
      <p className="mb-2 text-xs text-slate-500">La IP de cada guardado figura en Actividad, acción <span className="font-mono">guardado_taller</span>.</p>
      {error && <p className="mb-2 rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>}
      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">Fecha</th><th className="px-3 py-2">Usuario</th><th className="px-3 py-2">Acción</th><th className="px-3 py-2">Detalle</th></tr>
          </thead>
          <tbody>
            {!datos && <tr><td colSpan={4} className="px-3 py-4 text-slate-500">Cargando…</td></tr>}
            {datos && !datos.registros.length && <tr><td colSpan={4} className="px-3 py-4 text-slate-500">Sin movimientos con esos filtros.</td></tr>}
            {datos && datos.registros.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 align-top">
                <td className="whitespace-nowrap px-3 py-1.5 text-slate-600">{r.fecha} {r.hora}</td>
                <td className="px-3 py-1.5 font-medium text-slate-900">{r.usuario}</td>
                <td className="px-3 py-1.5 text-slate-700">{r.accion}</td>
                <td className="px-3 py-1.5 text-slate-600">{r.detalle}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {datos && <Paginador pagina={pagina} setPagina={setPagina} total={datos.total} porPagina={100} />}
    </div>
  );
}

// ---------- Actualizaciones del administrador ----------
const ESTADOS = {
  recibido: ["Recibido", "bg-slate-100 text-slate-700"],
  fusionado: ["Listo para verificar", "bg-sky-100 text-sky-800"],
  requiere_revision: ["Requiere revisión", "bg-red-100 text-red-800"],
  ya_integrado: ["Ya integrado", "bg-slate-100 text-slate-600"],
  verificando: ["Verificando…", "bg-amber-100 text-amber-800"],
  verificado: ["Verificado", "bg-emerald-100 text-emerald-800"],
  fallo_verificacion: ["Falló la verificación", "bg-red-100 text-red-800"],
  aplicando: ["Aplicando…", "bg-amber-100 text-amber-800"],
  aplicado: ["Aplicado en local", "bg-violet-100 text-violet-800"],
  deshaciendo: ["Deshaciendo…", "bg-amber-100 text-amber-800"],
  deshecho: ["Deshecho", "bg-slate-100 text-slate-600"],
  publicando: ["Publicando…", "bg-amber-100 text-amber-800"],
  publicado: ["Publicado en producción", "bg-emerald-600 text-white"],
  fallo_publicacion: ["Falló la publicación", "bg-red-100 text-red-800"],
};
const EN_CURSO = ["verificando", "aplicando", "deshaciendo", "publicando"];
const Estado = ({ estado }) => {
  const [txt, cls] = ESTADOS[estado] || [estado, "bg-slate-100"];
  return <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${cls}`}>{txt}</span>;
};

function VistaDiff({ texto, alto = "max-h-96" }) {
  if (!texto) return <p className="text-sm text-slate-500">Sin diferencias.</p>;
  return (
    <pre className={`${alto} overflow-auto rounded border border-slate-200 bg-slate-50 p-2 text-xs leading-5`}>
      {texto.split("\n").map((l, i) => (
        <div key={i} className={l.startsWith("@@") ? "text-violet-700" : l.startsWith("+") ? "bg-emerald-50 text-emerald-800" : l.startsWith("-") ? "bg-red-50 text-red-800" : "text-slate-600"}>{l || " "}</div>
      ))}
    </pre>
  );
}

function DetallePaquete({ id, avisar, onCambio }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [confirmacion, setConfirmacion] = useState("");
  const cargar = useCallback(async () => {
    try { setD(await api(`/api/dev/actualizaciones/${encodeURIComponent(id)}`)); setError(""); } catch (e) { setError(e.message); }
  }, [id]);
  useEffect(() => { setD(null); cargar(); }, [cargar]);
  const ocupado = d && (EN_CURSO.includes(d.estado) || d.enCurso);
  useEffect(() => {
    if (!ocupado) return undefined;
    const t = setInterval(() => { cargar(); onCambio(); }, 2000);
    return () => clearInterval(t);
  }, [ocupado, cargar, onCambio]);

  const accion = async (nombre, cuerpo) => {
    try {
      await api(`/api/dev/actualizaciones/${encodeURIComponent(id)}/${nombre}`, { method: "POST", body: cuerpo || {} });
      setConfirmando(false);
      setConfirmacion("");
      cargar();
      onCambio();
    } catch (e) { avisar(e.message, true); }
  };
  const descartar = async () => {
    if (!window.confirm("¿Descartar este paquete? No cambia nada del código.")) return;
    try { await api(`/api/dev/actualizaciones/${encodeURIComponent(id)}`, { method: "DELETE" }); avisar("Paquete descartado."); onCambio(null); } catch (e) { avisar(e.message, true); }
  };

  if (error) return <p className="rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>;
  if (!d) return <p className="text-slate-500">Cargando…</p>;
  const m = d.manifest;
  const conflictos = d.archivos.flatMap((a) => a.conflictos.map((c) => ({ ...c, ruta: a.ruta })));
  const advertencias = d.archivos.flatMap((a) => a.advertencias.map((w) => ({ ...w, ruta: a.ruta })));
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{m.titulo}</h3>
            <div className="text-sm text-slate-500">{m.fecha} · {m.tipo} · recibido {fecha(d.recibido)} {d.nombreZip && `· ${d.nombreZip}`}</div>
          </div>
          <Estado estado={d.estado} />
        </div>
        {m.descripcion && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{m.descripcion}</p>}
        {m.comoProbar.length > 0 && (
          <div className="mt-3 text-sm">
            <div className="font-medium text-slate-700">Cómo probarlo</div>
            <ol className="ml-5 list-decimal text-slate-600">{m.comoProbar.map((p, i) => <li key={i}>{p}</li>)}</ol>
          </div>
        )}
        {d.cambiosTxt && <details className="mt-3 text-sm"><summary className="cursor-pointer text-slate-600">CAMBIOS.txt</summary><pre className="mt-1 whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs">{d.cambiosTxt}</pre></details>}
        <div className="mt-3 grid gap-1 text-sm text-slate-600">
          {d.archivos.map((a) => (
            <div key={a.ruta}>
              <span className="font-mono">{a.ruta}</span>{a.nuevo && " (nuevo)"}: {a.cambiosAdmin} cambio(s) del administrador → {a.aplicados} se aplican, {a.yaPresentes} ya estaban, <span className={a.conflictos.length ? "font-semibold text-red-700" : ""}>{a.conflictos.length} en conflicto</span>
            </div>
          ))}
        </div>
      </div>

      {(d.alertas.length > 0 || conflictos.length > 0 || advertencias.length > 0) && (
        <div className="rounded border border-amber-300 bg-amber-50 p-4 text-sm">
          {d.alertas.map((a, i) => <p key={i} className="mb-2 font-medium text-red-800">{a}</p>)}
          {conflictos.length > 0 && (
            <>
              <p className="mb-2 font-medium text-red-800">Hay {conflictos.length} conflicto(s): el administrador cambió líneas que IT también tiene modificadas. No se puede aplicar automáticamente; pasáselo a Claude para integrarlo a mano.</p>
              {conflictos.map((c, i) => (
                <details key={i} className="mb-2">
                  <summary className="cursor-pointer text-slate-700">{c.ruta}, cerca de la línea {c.linea}</summary>
                  <div className="mt-1 grid gap-2 md:grid-cols-2">
                    <div><div className="text-xs font-medium text-slate-600">IT (nuestro)</div><VistaDiff texto={c.nuestro.map((l) => " " + l).join("\n")} alto="max-h-60" /></div>
                    <div><div className="text-xs font-medium text-slate-600">Administrador</div><VistaDiff texto={c.suyo.map((l) => " " + l).join("\n")} alto="max-h-60" /></div>
                  </div>
                </details>
              ))}
            </>
          )}
          {advertencias.map((w, i) => (
            <div key={i} className="mb-2 text-amber-900">
              <span className="font-medium">Posible duplicado</span> en {w.ruta}, línea {w.linea}: {w.mensaje}
              <pre className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{w.ejemplo.join("\n")}</pre>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded border border-slate-200 bg-white p-3">
        {["fusionado", "verificado", "fallo_verificacion"].includes(d.estado) && (
          <Boton tono={d.estado === "verificado" ? "normal" : "primario"} disabled={!!ocupado} onClick={() => accion("verificar")}>
            1 · Verificar (compilar y probar)
          </Boton>
        )}
        {d.estado === "verificado" && <Boton tono="primario" disabled={!!ocupado} onClick={() => accion("aplicar")}>2 · Aplicar en local</Boton>}
        {["aplicado", "fallo_publicacion"].includes(d.estado) && (
          <Boton tono="primario" disabled={!!ocupado} onClick={() => setConfirmando(true)}>3 · Publicar a producción</Boton>
        )}
        {["aplicado", "publicado", "fallo_publicacion"].includes(d.estado) && (
          <Boton disabled={!!ocupado} onClick={() => { if (window.confirm("¿Deshacer este paquete en la copia local? Se restaura la versión anterior y se hace un commit de reversión. Si ya estaba publicado, después hay que publicar de nuevo.")) accion("deshacer"); }}>Deshacer</Boton>
        )}
        {!["aplicado", "publicado", ...EN_CURSO].includes(d.estado) && <Boton tono="peligro" disabled={!!ocupado} onClick={descartar}><Trash2 size={13} /> Descartar</Boton>}
        {ocupado && <span className="text-sm text-amber-700">En curso… (se actualiza solo)</span>}
        {d.aplicado?.commit && <span className="text-sm text-slate-500">Commit {d.aplicado.commit}</span>}
        {d.estado === "aplicado" && <span className="text-sm text-slate-600">Probalo en <a className="underline" href="/taller/" target="_blank" rel="noreferrer">TallerPro local</a> antes de publicar.</span>}
      </div>

      {d.archivos.map((a) => (
        <div key={a.ruta} className="rounded border border-slate-200 bg-white p-4">
          <details open={d.archivos.length === 1}>
            <summary className="cursor-pointer font-medium text-slate-800">Qué cambió el administrador en {a.ruta}</summary>
            <div className="mt-2"><VistaDiff texto={a.diffAdmin} /></div>
          </details>
          <details className="mt-3">
            <summary className="cursor-pointer font-medium text-slate-800">Cómo queda sobre la versión de IT</summary>
            <div className="mt-2"><VistaDiff texto={a.diffResultado} /></div>
          </details>
        </div>
      ))}

      {d.log && (
        <details className="rounded border border-slate-200 bg-white p-4" open={!!ocupado || ["fallo_verificacion", "fallo_publicacion"].includes(d.estado)}>
          <summary className="cursor-pointer font-medium text-slate-800">Registro de la última operación</summary>
          <pre className="mt-2 max-h-96 overflow-auto rounded bg-slate-900 p-2 text-xs leading-5 text-slate-100">{d.log}</pre>
        </details>
      )}

      <details className="rounded border border-slate-200 bg-white p-4 text-sm">
        <summary className="cursor-pointer font-medium text-slate-800">Historial del paquete</summary>
        <ul className="mt-2 text-slate-600">{d.historial.map((h, i) => <li key={i}>{fecha(h.ts)} · {h.usuario} · {h.accion}{h.detalle && ` — ${h.detalle}`}</li>)}</ul>
      </details>

      {confirmando && (
        <Modal titulo="Publicar a producción" onCerrar={() => setConfirmando(false)}>
          <div className="flex flex-col gap-3 text-sm">
            <p>Se publica el repo local completo a <b>192.0.2.10</b> por el canal firmado. Antes, el canal instala dependencias y corre todas las pruebas; si algo falla, no se envía nada.</p>
            <p>Escribí <b>PRODUCCION</b> para confirmar.</p>
            <input className={entrada} value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} autoFocus />
            <div className="flex justify-end gap-2">
              <Boton onClick={() => setConfirmando(false)}>Cancelar</Boton>
              <Boton tono="primario" disabled={confirmacion !== "PRODUCCION"} onClick={() => accion("publicar", { confirmacion })}>Publicar</Boton>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function PestanaActualizaciones({ avisar }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [elegido, setElegido] = useState(null);
  const [subiendo, setSubiendo] = useState(false);
  const cargar = useCallback(async () => {
    try { setInfo(await api("/api/dev/actualizaciones")); setError(""); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  const onCambio = useCallback((nuevoElegido) => { if (nuevoElegido === null) setElegido(null); cargar(); }, [cargar]);

  const subir = async (e) => {
    const archivo = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!archivo) return;
    setSubiendo(true);
    try {
      const r = await fetch("/api/dev/actualizaciones", {
        method: "POST", credentials: "same-origin", body: archivo,
        headers: { "Content-Type": "application/zip", "X-Nombre-Archivo": encodeURIComponent(archivo.name) },
      });
      const datos = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
      avisar("Paquete recibido y fusionado.");
      await cargar();
      setElegido(datos.id);
    } catch (e2) { avisar(e2.message, true); } finally { setSubiendo(false); }
  };

  if (error) return <p className="rounded bg-red-50 px-2 py-1 text-sm text-red-700">{error}</p>;
  if (!info) return <p className="text-slate-500">Cargando…</p>;
  if (!info.habilitado) {
    return (
      <div className="rounded border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="mb-2 text-lg font-semibold text-slate-900">Actualizaciones del administrador</h2>
        <p>No disponible en esta instalación: {info.motivo}.</p>
        <p className="mt-2 text-slate-500">Los paquetes se aplican desde la copia de desarrollo de IT, que compila, prueba y publica por el canal firmado.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">Actualizaciones del administrador</h2>
        <div className="flex gap-2">
          <Boton onClick={cargar}><RefreshCw size={14} /> Actualizar</Boton>
          <label className={`inline-flex cursor-pointer items-center gap-1 rounded border border-slate-900 bg-slate-900 px-2.5 py-1 text-sm text-white hover:bg-slate-700 ${subiendo || !info.local ? "pointer-events-none opacity-50" : ""}`}>
            <Plus size={14} /> {subiendo ? "Subiendo…" : "Subir paquete .zip"}
            <input type="file" accept=".zip,application/zip" className="hidden" onChange={subir} disabled={subiendo || !info.local} />
          </label>
        </div>
      </div>
      {!info.local && <p className="mb-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">Sólo se pueden manejar desde la PC donde corre esta copia (http://localhost:3000/dev/).</p>}
      <p className="mb-3 text-xs text-slate-500">
        Formato: docs/FORMATO-PAQUETE-FIX.md (manifest.json + antes/ + despues/). Nunca se ejecuta nada del zip.
        {" "}git: {info.git ? "sí" : "no (no habrá commit)"} · canal de publicación: {info.canal ? "sí" : "no"} · pnpm: {info.pnpm ? "sí" : "no"}
      </p>
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <div className="flex flex-col gap-2">
          {!info.paquetes.length && <p className="rounded border border-dashed border-slate-300 p-4 text-sm text-slate-500">Todavía no se recibió ningún paquete.</p>}
          {info.paquetes.map((p) => (
            <button key={p.id} type="button" onClick={() => setElegido(p.id)}
              className={`rounded border p-3 text-left text-sm ${elegido === p.id ? "border-violet-500 bg-violet-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <div className="font-medium text-slate-900">{p.titulo}</div>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-slate-500">
                <Estado estado={p.estado} /> {p.fecha}
                {p.conflictos > 0 && <span className="text-red-700">{p.conflictos} conflicto(s)</span>}
                {p.advertencias > 0 && <span className="text-amber-700">{p.advertencias} aviso(s)</span>}
              </div>
            </button>
          ))}
        </div>
        <div>{elegido ? <DetallePaquete key={elegido} id={elegido} avisar={avisar} onCambio={onCambio} /> : <p className="text-sm text-slate-500">Elegí un paquete o subí uno nuevo.</p>}</div>
      </div>
    </div>
  );
}

const PESTANAS = [
  { id: "usuarios", nombre: "Usuarios", icono: Users },
  { id: "sesiones", nombre: "Sesiones", icono: User },
  { id: "actividad", nombre: "Actividad", icono: Clock },
  { id: "ips", nombre: "IPs", icono: Search },
  { id: "movimientos", nombre: "Movimientos", icono: ClipboardList },
  { id: "actualizaciones", nombre: "Actualizaciones", icono: RefreshCw },
];

export default function Dev({ yo }) {
  const [pestana, setPestana] = useState(() => {
    const h = location.hash.slice(1);
    return PESTANAS.some((p) => p.id === h) ? h : "usuarios";
  });
  const [opciones, setOpciones] = useState(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    if (yo.rol !== "developer") { setError("El apartado Dev es sólo para el rol developer."); return; }
    api("/api/dev/opciones").then(setOpciones).catch((e) => setError(e.message));
  }, [yo.rol]);
  useEffect(() => { history.replaceState(null, "", `#${pestana}`); }, [pestana]);
  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);
  const avisar = useCallback((texto, esError = false) => setAviso({ texto, esError }), []);
  const [haciendoBackup, setHaciendoBackup] = useState(false);
  const backupAhora = async () => {
    if (!window.confirm("¿Hacer ahora un backup completo de la base? No interrumpe el uso del portal.")) return;
    setHaciendoBackup(true);
    try {
      const r = await api("/api/dev/backup", { method: "POST", body: {} });
      avisar(`Backup guardado en data/backups/${r.carpeta}`);
    } catch (e) { avisar(e.message, true); } finally { setHaciendoBackup(false); }
  };

  return (
    <div className="min-h-screen bg-slate-100">
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-1 px-4">
          <span className="mr-4 py-3 font-semibold text-violet-700">Dev</span>
          {PESTANAS.map(({ id, nombre, icono: Icono }) => (
            <button key={id} type="button" onClick={() => setPestana(id)}
              className={`flex items-center gap-1 border-b-2 px-3 py-3 text-sm ${pestana === id ? "border-violet-600 text-violet-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}>
              <Icono size={15} /> {nombre}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-3">
            <Boton disabled={haciendoBackup || !opciones} onClick={backupAhora} title="Copia completa de la base (igual que el backup diario), en data/backups">
              <Archive size={14} /> {haciendoBackup ? "Haciendo backup…" : "Backup ahora"}
            </Boton>
            <a href="/taller/" className="py-3 text-sm text-slate-600 hover:text-slate-900">Volver a TallerPro →</a>
          </div>
        </div>
      </div>
      <main className="mx-auto max-w-7xl p-4">
        {error && <p className="rounded bg-red-50 px-3 py-2 text-red-700">{error}</p>}
        {!error && !opciones && <p className="text-slate-500">Cargando…</p>}
        {opciones && pestana === "usuarios" && <PestanaUsuarios opciones={opciones} avisar={avisar} />}
        {opciones && pestana === "sesiones" && <PestanaSesiones avisar={avisar} />}
        {opciones && pestana === "actividad" && <PestanaActividad />}
        {opciones && pestana === "ips" && <PestanaIps />}
        {opciones && pestana === "movimientos" && <PestanaMovimientos />}
        {opciones && pestana === "actualizaciones" && <PestanaActualizaciones avisar={avisar} />}
      </main>
      {aviso && (
        <div className={`fixed bottom-4 right-4 z-50 max-w-sm rounded px-4 py-2 text-sm shadow-lg ${aviso.esError ? "bg-red-600 text-white" : "bg-slate-900 text-white"}`}>{aviso.texto}</div>
      )}
    </div>
  );
}
