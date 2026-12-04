import { LogOut, User } from "lucide-react";

// Barra fina superior: identidad de la sesión y salida.
export default function Barra({ yo, onSalir }) {
  return (
    <div className="print:hidden flex h-8 items-center justify-between bg-slate-900 px-3 text-xs text-slate-200">
      <span className="font-semibold tracking-wide text-amber-400">TallerPro · Taller</span>
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1"><User size={13} /> {yo.nombre} <span className="text-slate-400">({yo.rol})</span></span>
        <button onClick={onSalir} className="flex items-center gap-1 rounded border border-slate-600 px-2 py-0.5 hover:bg-slate-700"><LogOut size={12} /> Salir</button>
      </div>
    </div>
  );
}
