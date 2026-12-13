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
| **Recuperación** | Stepper del flujo de recuperación (desplegar proxy → verificar Safe → preparar `execTransaction` → firmar/ejecutar). |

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
node -e "console.log('usa la UI o script/ValidateSafeProxy.s.sol para validar')"
# La lógica de CREATE2 es idéntica a src/SafeCreate2Validator.sol.
```

## Nota de seguridad

Esta UI es una **demostración de validación forense**. No tiene llaves privadas, no firma ni
broadcastea transacciones por sí sola. La recuperación real requiere que el propietario
(`OWNER_EOA`) firme y ejecute la `execTransaction` (ver `script/SimulateBscRecovery.s.sol`).
