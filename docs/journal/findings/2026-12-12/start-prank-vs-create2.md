# Hallazgo: `vm.startPrank` ≠ CREATE2 — autorización on-chain vs simulación

- **Fecha:** 2026-12-12
- **Caso:** Recuperación de USDC (Juan Carlos Marín Fallas) en BNB Smart Chain
- **Contrato fuente:** `script/SimulateBscRecovery.s.sol`
- **Vinculado a:** `docs/journal/findings/2026-12-12/safe-create2-bsc-recovery-findings.md`

---

## 1. Qué es cada mecanismo

**`vm.startPrank(owner)`** — cheatcode de **Foundry / Anvil** (entorno de pruebas local).
Cambia `msg.sender` de las llamadas siguientes como si vinieran de `owner`. **No
existe en ninguna red real** (BSC incluida). Solo vive en `forge test` / `anvil`
(fork o deploy local).

**CREATE2 (EIP-1014)** — mecanismo de la EVM **real y on-chain**. Permite
predecir y desplegar un contrato en una dirección determinista:

```
address = keccak256(0xff, deployer, salt, keccak256(initCode))[12:]
```

No depende del nonce del emisor, por eso es determinista.

---

## 2. La relación en este caso: dos fases con distinta naturaleza

| Fase | ¿Requiere ser el owner? | ¿Cómo se demuestra? |
| --- | --- | --- |
| **Desplegar el proxy** (`createProxyWithNonce`) | ❌ No — **permissionless** | Cualquier cuenta puede hacerlo; `startPrank` aquí es solo comodidad |
| **Ejecutar `execTransaction`** (mover USDC) | ✅ **Sí** | Requiere firma válida de `OWNER_EOA` (threshold 1) |

En `SimulateBscRecovery.s.sol`:

```solidity
vm.startPrank(owner);            // imita al owner (solo posible en fork)
...
ISafeProxyFactory(factory).createProxyWithNonce(singleton, initializer, saltNonce);
...
// firma pre-validada v=1 para msg.sender == owner
bytes memory preValidatedSig = abi.encodePacked(uint256(uint160(owner)), uint256(0), uint8(1));
IGnosisSafe(deployed).execTransaction(..., preValidatedSig);
```

### Punto crítico (a no confundir)

- `vm.startPrank(owner)` **enmascara la necesidad de firma** en la fase de
  ejecución: prueba el flujo completo *sin* la llave privada.
- Eso **NO** significa que en BSC la recuperación pueda hacerse sin el owner.
- En BSC real, **solo el deploy es permissionless**; la `execTransaction`
  exige la firma criptográfica del owner (o un `execTransaction` enviado por él
  con firma pre-validada `v=1`).

---

## 3. Implicación para la UI y el flujo real

- La UI debe **distinguir** las dos fases:
  1. **Deploy**: puede ofrecerse como acción permissionless guiada.
  2. **execTransaction**: debe terminar en un **handoff de firma** al owner
     (localhost / wallet), nunca pretender poder ejecutarla sola.
- Cualquier "demo" que use `startPrank` debe etiquetarse como **simulación en fork**
  y no presentarse como ejecución on-chain.

---

## 4. Verificación de evidencia

- Cheatcode `vm.startPrank` documentado por Foundry (forge-std/hevm) — exclusivo
  de entorno de pruebas.
- Factory Safe v1.3.0 `createProxyWithNonce` es permissionless (no verifica
  remitente).
- Safe `execTransaction` verifica firmas contra `getOwners()`/`getThreshold()`.
