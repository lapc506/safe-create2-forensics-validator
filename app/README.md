# UI web — Safe CREATE2 Forensics Validator

Frontend para **demostrar la recuperación de fondos** del caso forense (471.05467258 USDC
atrapados en un Safe proxy derivado por CREATE2 en BNB Smart Chain).

Stack: **Vite + React + TypeScript + Material UI (MUI) + ethers v6**.

## Funcionalidad

| Pestaña | Qué muestra |
| --- | --- |
| **Caso** | Parámetros del caso forense (TX origen, dirección predicha, factory, singleton, owner, salt nonce). |
| **Estado on-chain** | Lectura en vivo desde BSC: saldo USDC retenido, tamaño de bytecode del proxy (0 bytes = sin desplegar). |
| **Verificación CREATE2** | Recalcula `salt`, `initCodeHash` y la dirección predicha (EIP-1014) y la compara contra `evidence/*.env`. |
| **Recuperación** | Wizard paso a paso: wallet solo lectura → verificación on-chain BSC (código, `VERSION`, owners, threshold, nonce, saldo USDC) → preparación con destino validado (checksum) → firma **local** con `cast` en tu terminal (la clave nunca entra al navegador; la UI solo arma comandos y divide la firma en r/s/v) → verificación on-chain contra baseline (nonce +1, proxy en 0, destino acreditado). |

## Cómo ejecutar

```bash
cd app
pnpm install        # instala dependencias
pnpm dev            # dev server → http://localhost:5173
pnpm build          # build de producción → app/dist
pnpm preview        # sirve el build de producción
```

### RPC

Por defecto el frontend usa el proxy de desarrollo `/rpc` (definido en `vite.config.ts`)
para evitar problemas CORS con el RPC público de BSC (`https://bsc-dataseed.binance.org`).

Para apuntar a otro RPC (por ejemplo en producción/despliegue estático), define la variable
de entorno `VITE_RPC_URL`:

```bash
VITE_RPC_URL=https://bsc-dataseed.binance.org pnpm build
```

## Verificación manual (línea de comandos)

Puedes comprobar contra la cadena real que la dirección predicha coincide y que el saldo es
el esperado (los dos `MATCH: true` y `471.05467258 USDC`):

```bash
cd app
node -e "console.log('usa la UI o contracts/adapters/driving/cli/ValidateSafeProxy.s.sol para validar')"
# La lógica de CREATE2 es idéntica a contracts/core/entities/SafeCreate2Validator.sol.
```

## Arquitectura (Clean + Hexagonal, lado UI)

```text
src/core/entities/          # case.ts: constantes del caso (dominio puro)
src/core/use-cases/         # recoveryFlow.ts: validación de destino, plantillas
                            # de comandos, split r/s/v, criterios paso 5 (sin ethers/React)
src/ports/                  # chain.ts: puerto de lectura on-chain/wallet (tipos + ChainPort)
src/adapters/driven/chain/  # ethersChain.ts: implementación ethers v6 del puerto
                            # (único módulo que importa ethers)
src/adapters/driving/ui/    # paneles React finos (consumen el puerto, nunca ethers)
src/main.tsx / App.tsx      # raíz de composición: main.tsx cablea el puerto
```

Las dependencias apuntan hacia adentro: `adapters → ports/use-cases → entities`;
`core/` no importa `adapters/`, ethers ni React.

## Nota de seguridad

Esta UI es una **demostración de validación forense**. No tiene llaves privadas, no firma ni
broadcastea transacciones por sí sola, y no acepta claves en ningún formulario.
La recuperación real requiere que el propietario (`OWNER_EOA`) prepare y firme la
`execTransaction` en <b>su terminal local</b> (`contracts/adapters/driving/cli/PrepareBscRecovery.s.sol` +
`cast wallet sign --no-hash …`; ver `contracts/adapters/driving/cli/ExecuteBscRecovery.s.sol` para la ejecución).
El paso 4 distingue dos llaves que nunca se teclean en la página (solo como marcadores en la
terminal propia): la del owner, para firmar con `cast wallet sign --no-hash …` (o `--interactive`),
y la de difusión (`BROADCASTER_PRIVATE_KEY`), que solo paga gas —no necesita ser la owner— para
`make podman-execute-recovery …`, que **sí transmite** en BSC mainnet (`--broadcast` en el Makefile
y `vm.startBroadcast()` en el script, cubriendo el deploy condicional del proxy y el
`execTransaction` en la misma corrida). Nota breve de versión: la imagen Foundry v1.10.1 fijada
rechaza el flag histórico `--offline`; scripts y Makefile ya usan la forma verificada `--no-hash`.

### Pasos del operador (los mismos del runbook del README raiz)

1. **Preparar** (solo lectura): `make podman-prepare-recovery RECOVERY_DESTINATION=0x<destino>`
   desde la raiz del repo → copiar el `safeTxHash` impreso. Se transfiere siempre el
   balance completo y el hash supone nonce 0 (proxy aun sin desplegar).
2. **Firmar en tu terminal local**: `cast wallet sign --no-hash --interactive <SAFE_TX_HASH>`
   (preferido, sin historial) o con `--private-key` tecleada solo en tu terminal.
   Dividir la firma (0x + 130 hex): r = primeros 64 hex, s = siguientes 64, v = ultimo byte.
   El paso 4 de esta UI deriva r/s/v si pegas la firma ya producida (dato publico).
3. **Ejecutar** (transmite en BSC mainnet): `make podman-execute-recovery
   RECOVERY_DESTINATION=… R=… S=… V=… BROADCASTER_PRIVATE_KEY=<solo en tu terminal/env>`.
   La cuenta de difusion solo paga gas en BNB (deploy + ejecucion) y no necesita ser
   la owner: la autorizacion es la firma del owner verificada por el Safe. Si esa
   cuenta no tiene BNB, la transaccion es rechazada por fondos insuficientes.
4. **Verificar**: nonce del Safe = 1, USDC del proxy = 0, destino acreditado
   (relectura del paso 5 de esta UI contra tu baseline, o BSCScan). La relectura
   on-chain es la verdad final, no el exit del comando.
