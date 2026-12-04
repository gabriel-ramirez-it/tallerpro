// Hace un backup ahora mismo (el servidor además lo hace solo todos los días).
//   npm run backup
import { hacerBackup } from "./../server/db.js";
const dir = await hacerBackup();
console.log("Backup guardado en: " + dir);
