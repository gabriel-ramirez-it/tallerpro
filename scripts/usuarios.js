// Administración de usuarios desde la consola.
//   npm run usuarios -- listar
//   npm run usuarios -- agregar carlos --nombre "Carlos" --rol operario
//   npm run usuarios -- agregar admin --nombre "Admin" --rol administrador
//   npm run usuarios -- clave carlos
//   npm run usuarios -- desactivar carlos | activar carlos | eliminar carlos
import { parsearArgs, pedirTexto, fmtFecha } from "./util.js";
import { crearUsuario, listarUsuarios, cambiarClave, activarUsuario, eliminarUsuario, desbloquearLogin } from "../server/auth.js";
import { abrirDb } from "../server/db.js";
import { config, ROLES, APPS } from "../server/config.js";

const { pos, op } = parsearArgs(process.argv.slice(2));
const [cmd, usuario] = pos;
abrirDb();

const ayuda = () => {
  console.log(`Uso:
  npm run usuarios -- listar
  npm run usuarios -- agregar <usuario> --nombre "Nombre" --rol ${ROLES.join("|")} [--apps ${Object.keys(APPS).join(",")}]
  npm run usuarios -- clave <usuario>          (cambia la contraseña)
  npm run usuarios -- forzar-clave <usuario>  (igual que clave; cierra todas sus sesiones)
  npm run usuarios -- desbloquear <usuario>
  npm run usuarios -- desbloquear-ip <ip>
  npm run usuarios -- desactivar <usuario>     (no puede ingresar, se conserva su historial)
  npm run usuarios -- activar <usuario>
  npm run usuarios -- eliminar <usuario>

Notas:
  - En TallerPro el administrador figura como "Administrador" y los operarios con su --nombre.
    Los operarios que reconoce TallerPro son los que están definidos en la aplicación (hoy: Carlos, Diego y Martín).
  - Contraseña mínima: ${config.minClave} caracteres (configurable con MIN_CLAVE).`);
};

try {
  if (cmd === "listar") {
    const us = listarUsuarios();
    if (!us.length) console.log("No hay usuarios.");
    for (const u of us) console.log(`${u.activo ? "  " : "x "}${u.usuario.padEnd(16)} ${u.nombre.padEnd(18)} ${u.rol.padEnd(14)} apps: ${u.apps.join(",").padEnd(16)} último ingreso: ${fmtFecha(u.ultimoIngreso)}`);
  } else if (cmd === "agregar" && usuario) {
    const rol = op.rol || "operario";
    const clave = op.clave && op.clave !== true ? String(op.clave) : await pedirTexto("Contraseña: ", true);
    if (!(op.clave && op.clave !== true)) {
      const otra = await pedirTexto("Repetí la contraseña: ", true);
      if (otra !== clave) throw new Error("Las contraseñas no coinciden.");
    }
    await crearUsuario({ usuario, nombre: op.nombre === true ? "" : op.nombre, rol, apps: op.apps && op.apps !== true ? String(op.apps).split(",") : undefined, clave });
    console.log(`Usuario "${usuario}" creado.`);
  } else if ((cmd === "clave" || cmd === "forzar-clave") && usuario) {
    const clave = await pedirTexto("Nueva contraseña: ", true);
    const otra = await pedirTexto("Repetí la contraseña: ", true);
    if (otra !== clave) throw new Error("Las contraseñas no coinciden.");
    await cambiarClave(usuario, clave);
    console.log("Contraseña cambiada. Se cerraron las sesiones abiertas de ese usuario.");
  } else if (cmd === "desactivar" && usuario) {
    activarUsuario(usuario, false);
    console.log("Usuario desactivado.");
  } else if (cmd === "activar" && usuario) {
    activarUsuario(usuario, true);
    console.log("Usuario activado.");
  } else if (cmd === "eliminar" && usuario) {
    eliminarUsuario(usuario);
    console.log("Usuario eliminado.");
  } else if (cmd === "desbloquear" && usuario) {
    desbloquearLogin({ usuario });
    console.log(`Se quitó el bloqueo de ingreso de "${usuario}".`);
  } else if (cmd === "desbloquear-ip" && usuario) {
    desbloquearLogin({ ip: usuario });
    console.log(`Se quitó el bloqueo de ingreso de la IP "${usuario}".`);
  } else ayuda();
} catch (e) {
  console.error("Error: " + e.message);
  process.exitCode = 1;
}
