// Cambios que se le hacen al archivo de TallerPro del chat para que funcione en el servidor:
//  1) El ingreso ya no se hace con PIN dentro de la aplicación: el servidor verifica usuario y contraseña, y TallerPro
//     entra directo con ese usuario y rol (window.__SESION__).
//  2) Las credenciales y la pantalla de PIN se eliminan del código que llega al navegador.
//  3) "Salir" y el cierre por inactividad (5 min) cierran también la sesión del servidor.
// Cada cambio se verifica: si el archivo nuevo no tiene la forma esperada, se avisa en vez de seguir en silencio.
export function parchearTaller(codigo) {
  const avisos = [];
  const reemplazar = (nombre, re, nuevo, { veces = 1 } = {}) => {
    const hallazgos = codigo.match(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"));
    const n = hallazgos ? hallazgos.length : 0;
    if (n !== veces) throw new Error(`No se pudo aplicar el cambio "${nombre}": se esperaban ${veces} coincidencia(s) y hay ${n}. El archivo de TallerPro cambió de forma; hay que revisar scripts/parches.js.`);
    codigo = codigo.replace(re, nuevo);
  };
  const reemplazarSiFalta = (nombre, yaAplicado, re, nuevo, opciones) => {
    if (codigo.includes(yaAplicado)) return;
    reemplazar(nombre, re, nuevo, opciones);
  };

  reemplazar(
    "credenciales PIN embebidas",
    /const ADMIN_PIN = "[^"]*";[^\n]*\r?\nconst PIN_OPERARIOS = \{[^}]*\};[^\n]*\r?\n/,
    ""
  );
  reemplazar(
    "pantalla de acceso por PIN",
    /function PantallaAcceso\(\{ onEntrar \}\) \{[\s\S]*?\r?\n\}\r?\n\r?\n(?=\/\/ ---------- Blindaje de guardado)/,
    ""
  );
  reemplazarSiFalta(
    "rol inicial",
    'const [rol, setRol] = useState(() => (typeof window !== "undefined" && window.__SESION__ ? window.__SESION__.rol : null));',
    /const \[rol, setRol\] = useState\(null\);/,
    "const [rol, setRol] = useState(() => (typeof window !== \"undefined\" && window.__SESION__ ? window.__SESION__.rol : null));"
  );
  reemplazarSiFalta(
    "usuario inicial",
    'const [usuarioActual, setUsuarioActual] = useState(() => (typeof window !== "undefined" && window.__SESION__ ? window.__SESION__.nombre : null));',
    /const \[usuarioActual, setUsuarioActual\] = useState\(null\);/,
    "const [usuarioActual, setUsuarioActual] = useState(() => (typeof window !== \"undefined\" && window.__SESION__ ? window.__SESION__.nombre : null));"
  );
  const cierresServidor = codigo.match(/window\.__cerrarSesion/g)?.length || 0;
  if (cierresServidor < 2) {
    reemplazar(
      "cerrar sesión",
      /setRol\(null\);(\s+)setUsuarioActual\(null\);/,
      "if (window.__cerrarSesion) { window.__cerrarSesion(); return; }$1setRol(null);$1setUsuarioActual(null);",
      { veces: 2 }
    );
  }
  reemplazar(
    "contingencia sin sesión",
    /  if \(!rol\) \{[\s\S]*?\r?\n  \}\r?\n\r?\n(?=  const esAdmin =)/,
    `  if (!rol) {
    return (
      <div className="flex min-h-[600px] w-full items-center justify-center bg-slate-100 p-6 font-sans">
        <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-8 text-center shadow-lg">
          <p className="mb-2 text-sm font-bold uppercase tracking-[0.2em] text-amber-600">TallerPro</p>
          <h1 className="mb-3 text-xl font-black text-slate-900">La sesión finalizó</h1>
          <p className="mb-6 text-sm text-slate-600">Ingresá nuevamente con tu usuario y contraseña.</p>
          <a href="/login" className="inline-flex rounded-md bg-slate-900 px-5 py-3 text-sm font-bold uppercase tracking-wide text-white hover:bg-slate-800">
            Volver al ingreso
          </a>
        </div>
      </div>
    );
  }

`
  );
  const proteccionesDeGuardado = [
    "function combinarTresVias(",
    "window.__prepararCierreTaller = forceSave",
    "window.addEventListener(\"beforeunload\", evitarPerdidaDeBorrador)",
    "Combinar con lo nuevo",
    "Descargar borrador",
    "leerBitacoraCompleta",
    "/api/taller/bitacora",
  ];
  const faltantes = proteccionesDeGuardado.filter((marca) => !codigo.includes(marca));
  if (faltantes.length) {
    throw new Error(`La actualización no conserva el guardado seguro (${faltantes.join(", ")}). No se escribió el archivo; revisar scripts/parches.js antes de aplicar esta versión.`);
  }
  return { codigo, avisos };
}
