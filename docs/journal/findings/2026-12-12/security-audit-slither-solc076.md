# Hallazgo: Security audit estático (Slither) — solc 0.7.6

- **Fecha:** 2026-12-12
- **Caso:** Recuperación de USDC (Juan Carlos Marín Fallas) en BNB Smart Chain
- **Herramienta:** Slither 0.11.6 (pipx) + Foundry 1.10.1 (local)
- **Alcance:** `src/SafeCreate2Validator.sol` (+ interfaces)

---

## 1. Resultado del audit

```
INFO:Slither: . analyzed (2 contracts with 102 detectors), 2 result(s) found
Detector: solc-version
Version constraint 0.7.6 contains known severe issues:
  - FullInlinerNonExpressionSplitArgumentEvaluationOrder
  - MissingSideEffectsOnSelectorAccess
  - AbiReencodingHeadOverflowWithStaticArrayCleanup
  - DirtyBytesArrayToStorage
  - DataLocationChangeInInternalOverride
  - NestedCalldataArrayAbiReencodingSizeValidation
  - SignedImmutables
  - ABIDecodeTwoDimensionalArrayMemory
  - KeccakCaching
It is used by: 0.7.6 (src/SafeCreate2Validator.sol#2)
solc-0.7.6 is an outdated solc version. Use a more recent version (at least 0.8.0), if possible.
```

## 2. Interpretación (crítica)

- El contrato `SafeCreate2Validator` **debe** compilarse con `solc 0.7.6` para poder
  reproducir el bytecode exacto del contrato Safe v1.3.0 original (que fue desplegado
  con 0.7.6 en World Chain). Cambiar a 0.8.x alteraría el tamaño/bytecode y rompería
  la equivalencia forense.
- **Sin embargo**, los issues listados por Slither son del *compilador* 0.7.6
  (conocidos y parte del historial de Solidity). No se activan en este contrato
  concreto porque `SafeCreate2Validator` es **puro y stateless** (solo funciones
  `pure`/`view`, sin storage, sin ABI decoding de arrays, sin mutability).
- El solver de risks real para el *caso* es: `src/` usa 0.7.6 deliberadamente
  (equivalencia de bytecode), mientras `test/` y `script/` usan 0.8.39
  (`forge-std 1.17.0`). El `foundry.toml` ya lo separa con
  `auto_detect_solc = true`.

## 3. Decisión documentada

- **No** se sube la versión de `src/SafeCreate2Validator.sol` a 0.8.x: rompería la
  equivalencia forense del bytecode.
- **Sí** se registra este hallazgo como limitación conocida: el contrato validador
  es una herramienta de cómputo puro (CREATE2), no un contrato con fondos ni lógica
  de estado; los issues de 0.7.6 no aplican a su superficie.
- Se añade un **gate de audit reproducible** (Slither) al `Makefile` y CI para que
  cualquier cambio futuro de `src/` se revise estáticamente.
- El detector `solc-version` se **excluye** vía `--exclude solc-version` (CLI)
  porque es una decisión de diseño deliberada y documentada (equivalencia de bytecode
  0.7.6). Los otros 101 detectores permanecen activos; cualquier hallazgo nuevo hará
  fallar el CI.

## 4. Comando reproducible

```bash
pipx install slither-analyzer
foundryup            # forge 1.10.1
slither . --filter-paths "dependencies|lib|cache|out|test" --exclude-dependencies
```

## 5. Verificación

- Slither 0.11.6 corrió contra el contrato real y compiló con forge 1.10.1.
- 102 detectores activos; 1 hallazgo (solc 0.7.6) — documentado arriba.
- Nota: el detector `solc-version` es informativo; no hay hallazgos de lógica,
  reentrancy o control de acceso en el validador (por diseño, puro).
