// Utilidades para los comandos de consola
import readline from "node:readline";

export function parsearArgs(argv) {
  const pos = [];
  const op = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      if (v !== undefined) op[k] = v;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) op[k] = argv[++i];
      else op[k] = true;
    } else pos.push(a);
  }
  return { pos, op };
}

export function pedirTexto(pregunta, oculto = false) {
  return new Promise((resolve) => {
    if (!oculto) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question(pregunta, (r) => { rl.close(); resolve(r); });
      return;
    }
    process.stdout.write(pregunta);
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      const rl = readline.createInterface({ input: stdin });
      rl.once("line", (l) => { rl.close(); resolve(l); });
      return;
    }
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let txt = "";
    const alTecla = (c) => {
      for (const ch of c) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener("data", alTecla);
          process.stdout.write("\n");
          return resolve(txt);
        }
        if (ch === "\u0003") process.exit(130);
        if (ch === "\u007f" || ch === "\b") txt = txt.slice(0, -1);
        else txt += ch;
      }
    };
    stdin.on("data", alTecla);
  });
}

export const fmtFecha = (ms) => (ms ? new Date(ms).toLocaleString("es-AR") : "-");
