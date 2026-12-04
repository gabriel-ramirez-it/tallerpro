import { arrancar } from "../shell/arrancar.jsx";
import TallerPro from "./TallerPro.jsx";
// TallerPro ya tiene su propia cabecera; no duplica la barra global del servidor.
arrancar(TallerPro, { conBarra: false });
