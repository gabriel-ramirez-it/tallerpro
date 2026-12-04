# TallerPro

Sistema web para **gestionar el taller mecánico y el pañol de una flota de vehículos**: stock de repuestos, órdenes de trabajo, combustible, cubiertas, vencimientos e indicadores. Reemplazó planillas sueltas y registros en papel.

> Proyecto real, publicado con **datos ficticios**. La flota, las patentes, los importes y los usuarios de la demo son inventados.

## Qué resuelve

El taller necesitaba saber en todo momento **qué repuestos hay, en qué se usaron, cuánto cuesta mantener cada unidad y qué vence pronto**. TallerPro centraliza todo eso y lo deja trazable: cada movimiento queda asociado a una unidad, a una orden de trabajo y a quien lo cargó.

## Módulos

| Módulo | Qué hace |
|---|---|
| **Inicio** | Resumen del día: alertas vencidas, órdenes abiertas, stock y nivel de combustible |
| **Pañol** | Stock de repuestos con precio unitario y valorización |
| **Órdenes de trabajo** | Apertura y cierre de órdenes preventivas y correctivas, con repuestos y horas hombre |
| **Movimientos** | Ingresos y egresos de repuestos, asociados a unidad y orden |
| **Por unidad** | Historia completa y costo de cada vehículo |
| **Taller externo** | Trabajos tercerizados y sus importes |
| **Novedades** | Roturas, choques y reclamos por unidad, con seguimiento |
| **Combustible** | Tanque propio: cargas, consumos por unidad y ajustes de nivel |
| **Cubiertas** | Stock, montaje por posición, km recorridos y vencimiento por km |
| **Alertas** | VTV, cambios de aceite y otros vencimientos por fecha o km |
| **KPI** | Indicadores mensuales de costos, órdenes y consumo |
| **Flota** | Padrón de unidades |

## Aspectos técnicos destacados

- **Servidor Node.js sin dependencias de producción**: solo módulos incorporados (`http`, `crypto`, `node:sqlite`).
- **SQLite** con migraciones de datos verificadas por hash: si algo no coincide, la transacción se revierte.
- **Seguridad**: contraseñas con scrypt, sesiones con vencimiento absoluto y por inactividad, cookies `__Host-`/`Secure`, bloqueo persistente por usuario e IP, HTTPS nativo con `.pfx` y **permisos validados en el backend** según el rol.
- **Guardado concurrente**: control de versiones optimista y fusión de cambios no superpuestos entre usuarios.
- **Backups diarios** con manifiesto de integridad (SHA-256) y comando de verificación.
- **Historial de versiones** y bitácora de actividad paginada.
- **Panel de desarrollo** con estado del servidor, sesiones, auditoría y actualizaciones de la aplicación por un canal firmado.
- **Pruebas automáticas** de backend y de portal (`node:test`).

## Tecnologías

| Capa | Tecnología |
|---|---|
| Frontend | React 19, Tailwind CSS 4, iconos Lucide, empaquetado con esbuild |
| Backend | Node.js 24 (HTTP nativo) |
| Base de datos | SQLite (`node:sqlite`) |
| Despliegue | Servicio de Windows (NSSM), systemd o Docker |

## Probarlo en 1 minuto

Requisitos: **Node.js 24 o superior** (LTS). No hace falta `npm install`: la aplicación ya viene compilada en `dist/`.

```bash
git clone https://github.com/gabriel-ramirez-it/tallerpro.git
cd tallerpro
npm run demo     # crea la base con datos ficticios y usuarios de prueba
npm start        # http://localhost:3000
```

The demo generator creates random passwords for local testing and prints them in the terminal. Do not deploy seeded demo users to a public server.

Para volver a empezar de cero: `npm run demo -- --forzar`.

## Desarrollo

```bash
pnpm install         # esbuild, React y Tailwind (solo para compilar)
pnpm run build       # compila src/ -> dist/
pnpm test            # pruebas de backend y portal
```

## Estructura

```text
server/     backend: auth, permisos, base de datos, fusión, backups y actualizaciones
src/        frontend: aplicación TallerPro y panel de desarrollo (React)
public/     pantalla de ingreso
dist/       aplicación compilada (lista para servir)
scripts/    consola: usuarios, demo, importación, backup y restauración
tests/      pruebas automáticas
```


## Autor

**Gabriel Ramírez**: [github.com/gabriel-ramirez-it](https://github.com/gabriel-ramirez-it)

## Pruebas HTTPS locales

Definí "TALLERPRO_TEST_PFX" con la ruta a un certificado de prueba local y "TALLERPRO_TEST_PFX_PASSWORD" si corresponde. Sin él se omiten solo las dos pruebas HTTPS; no se distribuyen certificados ni claves.

Esta versión de portfolio está preparada para ejecución local y usa únicamente datos ficticios. No incluye scripts ni configuración del entorno de trabajo.
