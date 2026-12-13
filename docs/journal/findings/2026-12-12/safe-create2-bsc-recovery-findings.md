# Hallazgos Forenses: Validación CREATE2 y Recuperación en BNB Smart Chain

- **Fecha:** 2026-12-12
- **Caso:** Recuperación de USDC de Juan Carlos Marín Fallas en BNB Smart Chain (BSC)
- **Transacción origen (World Chain):** `0xe2fbeba669bbf2eccf097f562989f30418d341dd56ea9ed38e22cb0f0840a801` (bloque `1542894`)

---

## 1. Hallazgos On-Chain (World Chain y BNB Smart Chain)

### 1.1 Corrección de los parámetros históricos en `evidence/*.env`
Al inspeccionar directamente el calldata y los logs de la transacción `0xe2fbeba669bbf2eccf097f562989f30418d341dd56ea9ed38e22cb0f0840a801` en World Chain (vía RPC `https://worldchain-mainnet.g.alchemy.com/public`), se identificaron **dos errores críticos** en el archivo histórico `evidence/tx-e2fbeba669bbf2eccf097f562989f30418d341dd56ea9ed38e22cb0f0840a801.env`:

1. **`TARGET_PROXY` confundido con `OWNER_EOA`:**
   - En el `.env` original aparecía `TARGET_PROXY=0x6Cc524d11d1B7A3BBC60b3c2B59621a155e50056`.
   - En realidad, `0x6Cc524d11d1B7A3BBC60b3c2B59621a155e50056` es `wallets[55]`: la **EOA propietaria (owner)** pasada como argumento a `Safe.setup(...)`. En World Chain tiene `0` bytes de código y en BSC tiene `0` USDC.
   - El **Safe Proxy real** desplegado en el evento `SafeSetup` (Log #165) y `ProxyCreation` (Log #166) es **`0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2`**.
2. **`SALT_NONCE` desplazado por un índice (`54` en vez de `55`):**
   - El `.env` original registraba `0x92a4ea` (`9610474`), que corresponde a `nonce[54]` (para `wallets[54] = 0x16b111dcc801ca9c291cbb25dc7c74c115a0b38f`).
   - El valor real para `wallets[55]` (`0x6Cc524d11d1B7A3BBC60b3c2B59621a155e50056`) en el calldata de `deployBatch(address[] wallets, uint256[] nonce)` es **`2337204` (`0x23a9b4`)**.

### 1.2 Parámetros verificados de la fórmula CREATE2 (EIP-1014 + Safe v1.3.0)
- **Batch Deployer (World Chain):** `0x8d98006269238caed033b2d94661b29312ad09b7` (no desplegado en BSC; no es necesario en BSC porque `SafeProxyFactory.createProxyWithNonce` es permissionless).
- **SafeProxyFactory v1.3.0:** `0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2`
  - Desplegada en BSC (`3,774` bytes de bytecode).
  - `proxyCreationCode()` devuelve `486` bytes (`keccak256 = 0x44425997c3cd3b9f0cd37ae80e154b1bfc14d921d252ee5368c53f1ccb5c932b`), **idéntica byte a byte** entre World Chain y BSC.
- **Singleton inicial (Safe v1.3.0):** `0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552`
  - Desplegado en BSC (`22,958` bytes de bytecode, `VERSION() == "1.3.0"`).
  - *Nota:* En World Chain el Safe fue actualizado posteriormente a v1.4.1 (`0x29fcb43b46531bca003ddc8fcb67ffe91900c762`, `nonce() == 76`), pero la dirección `CREATE2` se deriva del singleton usado en la creación inicial (Log #166: `0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552`).
- **Initializer exacto (356 bytes):**
  `Safe.setup([0x6Cc524d11d1B7A3BBC60b3c2B59621a155e50056], 1, address(0), "", address(0), address(0), 0, address(0))`
  (`0xb63e800d...`)
- **`salt` derivado:** `0x67dc7b4d28509868b250a5a25711852d5e773ddcb23a27da2bf7436ab3311bf5`
- **`initCodeHash`:** `0x56e3081a3d1bb38ed4eed1a39f7729c3cc77c7825794c15bbf326f3047fd779c`
- **Dirección predicha:** `0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2` (**coincidencia exacta**).

### 1.3 Estado verificado en BNB Smart Chain (BSC)
- **`0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2`:**
  - Bytecode desplegado: `0` bytes (aún sin desplegar en BSC).
  - Saldo nativo (BNB): `0 BNB`.
  - Saldo Binance-Peg USDC (`0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d`, 18 decimales): `471054672580000000000` wei = **`471.05467258 USDC`**.
  - Saldo USDT (`0x55d398326f99059fF775485246999027B3197955`): `0 USDT`.

---

## 2. Entorno Local: Soldeer + Podman Rootless

1. **Podman rootless operativo:**
   - `podman info --format '{{.Host.Security.Rootless}}'` → `true`.
   - Imagen `ghcr.io/foundry-rs/foundry:latest` (`forge 1.10.1`, `anvil 1.10.1`, `cast 1.10.1`).
   - Volumen persistente `foundry-svm-cache` + `--userns=keep-id` configurados en `Makefile`.
2. **Gestión de dependencias con Soldeer (`forge-std = "1.17.0"`):**
   - Inicializado vía `forge soldeer init --config-location foundry` con `soldeer.lock` y `remappings.txt`.
   - `foundry.toml` habilita `auto_detect_solc = true` para compilar `src/SafeCreate2Validator.sol` con `Solc 0.7.6` (`optimizer = false`, `evm_version = "istanbul"`) mientras `forge-std 1.17.0`, `test/` y `script/` compilan con `Solc 0.8.39`.
   - Los tests y scripts instancian el bytecode `0.7.6` real mediante `deployCode("SafeCreate2Validator.sol:SafeCreate2Validator")`.
3. **Estructura del repositorio normalizada:**
   - Se subieron los archivos desde el subdirectorio duplicado hacia la raíz del repositorio (`~/Documentos/GitHub/lapc506/safe-create2-forensics-validator`).

---

## 3. Resultados de Validación y Simulación (Podman Rootless)

### 3.1 Suite unitaria (`make podman-test`)
- `forge fmt --check`: OK.
- `forge build --sizes`: OK (`SafeCreate2Validator` 1,929 B runtime / 1,961 B initcode en Solc 0.7.6).
- `forge test -vvv`: **5/5 tests pasaron** (`testCreate2FormulaIsDeterministic`, `testInitCodeAppendsSingletonAs32ByteWord`, `testPredictsJuanCarlosWorldAppSafeProxy`, `testSafeSaltChangesWithNonce`, `testSafeSaltIsDeterministic`).

### 3.2 Validación contra RPCs reales (`make podman-validate-case`)
- **World Chain (`https://worldchain-mainnet.g.alchemy.com/public`):** `Predicted proxy == 0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2` (OK).
- **BNB Smart Chain (`https://bsc-dataseed.binance.org`):** `Predicted proxy == 0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2` (OK).

### 3.3 Simulación completa en Fork Local de BSC (`make podman-simulate-bsc-fork`)
- Fork de Anvil sobre BSC (`chainId = 56`, bloque `139012521`).
- Saldo inicial detectado en `0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2`: `471054672580000000000` wei (`471.05467258 USDC`).
- Despliegue vía `SafeProxyFactory(0xa6B7...6AB2).createProxyWithNonce(...)` → creó exactamente `0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2` con `VERSION = 1.3.0`, `owner = 0x6Cc5...0056`, `threshold = 1`.
- Ejecución vía `execTransaction(...)` (firma pre-validada `v=1` del owner) transfiriendo `471054672580000000000` wei de USDC a dirección de prueba:
  - `Proxy USDC balance after (wei): 0`
  - `Destination USDC delta (wei): 471054672580000000000`
  - `Safe nonce: 1`

### 3.4 Build de imagen reproducible y seguimiento
- `make podman-build` → imagen `localhost/safe-create2-forensics-validator:foundry` compilada con Soldeer (`forge-std 1.17.0`, `Solc 0.7.6` + `0.8.39`) y ejecutada en Podman rootless (`5/5` tests pasando).
- **Issue de seguimiento:** https://github.com/lapc506/safe-create2-forensics-validator/issues/1
