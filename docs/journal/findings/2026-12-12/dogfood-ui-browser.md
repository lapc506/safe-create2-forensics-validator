# Hallazgo: dogfood de la UI web en browser real (Chrome DevTools MCP)

- **Fecha:** 2026-12-12
- **Alcance:** `app/` (Vite + React + MUI + ethers v6) servida en
  `http://127.0.0.1:5173` (dev server con proxy `/rpc` a BSC), recorrida en
  Chrome real vía el MCP chrome-devtools (clicks, fill/tipeo, snapshots,
  screenshots guardados en `dogfood-ui/` junto a este archivo).
- **Playwright:** no está instalado en este entorno; la cobertura de
  interacción se hizo con Chrome DevTools MCP contra Chrome real. Una suite
  Playwright permanente queda como residual, no como condición de este pase.

## 1. Bug encontrado y corregido por este dogfood (hotfix en este PR)

**Antes:** las pestañas Estado on-chain y Verificación CREATE2 fallaban en
runtime con `unsupported protocol /rpc` (ethers v6): el provider se creaba
con la ruta relativa del proxy de Vite (`/rpc`), que ethers rechaza porque
exige URL absoluta. El build y el smoke por curl pasaban; en el browser, las
lecturas a BSC no funcionaban.

**Fix:** en el adaptador driven (`app/src/adapters/driven/chain/ethersChain.ts`),
la URL relativa se resuelve contra `window.location.origin` antes de crear el
`JsonRpcProvider`. Además `vite.config.ts` suma el mismo proxy para
`pnpm preview` (antes el preview de producción no tenía proxy).

**Después:** red del browser con `POST /rpc [200]` repetidos y lecturas
vivas correctas (ver §2). Sin errores ni warnings en la consola durante todo
el recorrido.

## 2. Recorrido y resultados por pantalla

| Pantalla | Resultado |
|---|---|
| CASO | Parámetros del caso y proxy predicho correctos (`dogfood-ui-01-home.png`). |
| ESTADO ON-CHAIN | Sin error tras el fix; confirma chainId 56 vía proxy (`dogfood-ui-02-onchain-fixed.png`). |
| VERIFICACIÓN CREATE2 | Click en RECALCULAR: trae `proxyCreationCode()` real de la factory, calcula salt/initCodeHash y muestra «Coincide con el proxy predicho» con ambas direcciones idénticas (`dogfood-ui-03b-create2-recalc.png`). |
| Wizard paso 1 (Wallet) | Sin wallet inyectada: estado «Sin wallet instalada» elegante y no bloqueante, texto de custodia correcto (`dogfood-ui-04-wizard1.png`). |
| Wizard paso 2 (Verificar on-chain) | Lectura viva: código 0 bytes (sin desplegar) y balance **471.05467258 USDC** con unidades raw; baseline fijada (`dogfood-ui-05-wizard2.png`). |
| Wizard paso 3 (Preparar) | Destino de prueba con checksum válido; comando `make podman-prepare-recovery` armado con ese destino; monto = balance completo (`dogfood-ui-06-wizard3.png`). |
| Wizard paso 4 (Firmar) | Hash pegado arma el comando `cast wallet sign --no-hash …`; firma dummy **tipeada carácter por carácter** deriva R/S/V y arma el `make podman-execute-recovery` con `BROADCASTER_PRIVATE_KEY` como marcador (`dogfood-ui-09-wizard4-typed.png`). |
| Wizard paso 5 (Verificar resultado) | Criterios contra baseline en «Sin datos / sin baseline» correctos cuando no se registró baseline de destino; el actual muestra 471.05467258 USDC (`dogfood-ui-08-wizard5.png`). |

Notas de método: el `fill` programático del MCP sobre el campo de firma no
disparó el estado de React (el valor quedaba en el DOM sin derivar R/S/V);
tipeando con teclado real el flujo deriva perfecto. Es decir: sin bug de
usuario en el wizard; el atajo de automatización no equivale a tipear.

## 3. Residuales declarados

- Al volver del paso 5 al 4, el campo de firma aparece vacío aunque el hash
  persiste: al navegar entre pasos se pierde lo pegado en ese campo.
  Comportamiento menor (se vuelve a pegar en segundos), no corregido en este
  hotfix para mantener el alcance en el bug de RPC.
- Sin suite Playwright permanente en el repo: este dogfood fue manual vía
  MCP con screenshots versionados; automatizarlo con Playwright es trabajo
  futuro separable.
- El texto de Estado on-chain («tiene un saldo de USDC pero 0 bytes…») es
  explicación estática del caso; las lecturas vivas son las de la red
  (POST /rpc 200, sin alerta de error tras el fix).
