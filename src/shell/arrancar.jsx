import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { instalarAlmacen } from "./almacen.js";
import Barra from "./Barra.jsx";

async function salir() {
  if (window.__prepararCierreTaller) {
    const resultado = await window.__prepararCierreTaller();
    if (!resultado || !resultado.ok) {
      const continuar = window.confirm("Hay cambios que no se pudieron guardar. Podés cancelar para reintentar, combinarlos o descargar una copia desde TallerPro. ¿Querés cerrar la sesión de todos modos y descartar el borrador local?");
      if (!continuar) return;
      if (window.__descartarBorradorTaller) window.__descartarBorradorTaller();
    }
  }
  try {
    await fetch("/api/logout", { method: "POST", credentials: "same-origin" });
  } catch (_) {}
  location.href = "/login";
}

// Arranca una aplicación: verifica la sesión, instala el almacenamiento y dibuja la barra superior + la aplicación.
export async function arrancar(Componente, { conBarra = true } = {}) {
  const raiz = document.getElementById("raiz");
  const r = await fetch("/api/me", { credentials: "same-origin" });
  if (r.status === 401 || !r.ok) {
    location.href = "/login?next=" + encodeURIComponent(location.pathname);
    return;
  }
  const yo = await r.json();
  instalarAlmacen();
  // Identidad verificada por el servidor: TallerPro entra directo con este usuario y rol (no pide PIN)
  window.__SESION__ = { rol: yo.rol, nombre: yo.nombreApp };
  window.__cerrarSesion = salir;
  createRoot(raiz).render(
    <StrictMode>
      {conBarra && <Barra yo={yo} onSalir={salir} />}
      <Componente yo={yo} />
    </StrictMode>
  );
}
