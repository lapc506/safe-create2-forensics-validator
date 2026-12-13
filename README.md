# Safe CREATE2 Forensics Validator

A reproducible Foundry project for validating the deterministic deployment formula used by Safe/Gnosis Safe Proxy Factory v1.3.0.

It separates:

1. EIP-1014 CREATE2 address math.
2. Safe Proxy Factory v1.3.0 salt derivation.
3. Exact SafeProxy creation bytecode retrieved from the deployed factory.
4. The singleton constructor argument appended to that creation bytecode.
5. Optional comparison with an expected proxy address.

This project is intended for forensic/technical validation. The validation
scripts above do not broadcast transactions or move funds; the recovery
execute adapter (`contracts/adapters/driving/cli/ExecuteBscRecovery.s.sol`)
broadcasts only when the operator runs it with a funded broadcaster key
(see the runbook below).

## Sources

- Foundry deterministic deployments guide:
  https://www.getfoundry.sh/guides/deterministic-deployments-using-create2
- NOWNodes CREATE2 guide:
  https://nownodes.io/blog/create2-in-solidity-how-to-predict-contract-addresses-across-networks/
- Safe v1.3.0 deployment documentation/changelog:
  https://github.com/safe-fndn/safe-smart-account/blob/main/CHANGELOG.md
- Safe Proxy Factory source:
  https://github.com/safe-fndn/safe-smart-account/blob/main/contracts/proxies/SafeProxyFactory.sol
- Safe Proxy Factory v1.3.0 address:
  https://etherscan.io/address/0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2

## Important distinction

For a Safe Proxy Factory v1.3.0 deployment, the CREATE2 deployer is the factory contract itself.

The factory derives:

`proxySalt = keccak256(abi.encodePacked(keccak256(initializer), saltNonce))`

and constructs the CREATE2 init code as:

`abi.encodePacked(type(SafeProxy).creationCode, uint256(uint160(singleton)))`

The validator therefore uses the factory's own `proxyCreationCode()` result. This avoids accidentally changing the init-code hash by recompiling a locally reconstructed proxy with different metadata, compiler settings, or source layout.

## Run

Install Foundry and dependencies, then (the Foundry project lives in the
`contracts/` bounded context):

```bash
cd contracts
forge soldeer install
forge test -vvv
```

For a configured RPC:

```bash
export RPC_URL="https://..."
export SAFE_PROXY_FACTORY="0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2"
export SAFE_SINGLETON="0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552"
export EXPECTED_PROXY="0x..."
export SALT_NONCE="0"
export INITIALIZER="0x..."

cd contracts
forge script adapters/driving/cli/ValidateSafeProxy.s.sol --rpc-url "$RPC_URL"
```

From the repo root you can also use the `Makefile` targets (`make ci`,
`make podman-test`, `make podman-prepare-recovery`, `make security-audit`, …),
which enter `contracts/` internally.

## Recuperacion real en BSC (paso a paso, solo el propietario)

> Esta sección es el runbook del operador (JCMF). Todo ocurre en **su**
> terminal local: ninguna llave privada entra nunca al navegador, al repo ni
> a esta documentación.

### Prerrequisitos (solo el propietario los tiene)

1. **La llave privada del owner** (`OWNER_EOA`), solo tecleada en su terminal.
2. **Una cuenta de difusion fondeada con BNB.** Toda transaccion en BSC paga
   gas en BNB desde la cuenta que la envia. La autorizacion de mover los
   fondos no viene de esa cuenta: viene de la firma (r, s, v) del owner
   verificada por el Safe dentro de `execTransaction`; con firmas ECDSA
   (v=27/28) cualquier cuenta puede entregar la transaccion. Por eso la
   cuenta de difusion **no necesita ser la owner**: solo paga gas (deploy del
   proxy + ejecucion, centavos en BNB). Hoy la wallet owner tiene **0 BNB**
   (verificado on-chain el 2026-12-12, bloque 139030012): si difundiera ella
   misma, la transaccion seria rechazada por fondos insuficientes. Opciones:
   fondear la owner con un poco de BNB y usarla de difusora, o usar una
   cuenta separada fondeada solo con el gas necesario (ideal: wallet
   desechable fondeada justo; su llave no autoriza fondos del Safe, pero se
   trata como secreta igual). En una frase: firmar y entregar son trabajos
   distintos — el sello es del owner, el flete en BNB lo paga quien envia.
   Explicacion completa (prosa + tecnica + evidencia on-chain de ese 0 BNB):
   `docs/journal/findings/2026-12-12/broadcaster-funded-account.md`.
3. **La direccion destino** de los USDC, confirmada character por character
   (checksum EIP-55). Es irreversible.
4. Foundry 1.10.1 local o Podman (los targets de abajo resuelven via Podman).

### Pasos

```bash
# 1) Preparar: imprime el safeTxHash EIP-712 a firmar (solo lectura, sin broadcast).
#    Ojo: se transfiere SIEMPRE el balance completo; el hash supone nonce 0
#    (proxy aun sin desplegar, codesize 0).
make podman-prepare-recovery RECOVERY_DESTINATION=0x<destino>

# 2) Firmar LOCALMENTE en tu terminal (preferido: --interactive, sin historial):
cast wallet sign --no-hash --interactive <SAFE_TX_HASH>
#    Alternativa equivalente:
#    cast wallet sign --no-hash <SAFE_TX_HASH> --private-key <TU_CLAVE_SOLO_EN_TU_TERMINAL>
#    La firma impresa es 0x + 130 hex. Dividirla:
#      r = primeros 64 hex tras el 0x · s = siguientes 64 · v = ultimo byte (27/28)
#    (el wizard de la UI —paso 4— deriva r/s/v si pegas la firma ya producida;
#    la firma y el hash son datos publicos, la llave nunca se pega en la pagina)

# 3) Ejecutar: TRANSMITE en BSC mainnet. Deploya el proxy si falta y ejecuta
#    el barrido en la misma corrida. Confirmar destino y firma ANTES de correrlo.
make podman-execute-recovery \
  RECOVERY_DESTINATION=0x<destino> R=0x<r> S=0x<s> V=<v> \
  BROADCASTER_PRIVATE_KEY=<llave de difusion SOLO en tu terminal/env>

# 4) Verificar contra la cadena (BSCScan o cast):
#    - proxy desplegado en la direccion predicha, VERSION() == "1.3.0"
#    - nonce() del Safe == 1
#    - balanceOf(USDC) del proxy == 0
#    - balanceOf(USDC) del destino aumento en 471.05467258
```

Si el paso 3 aborta en simulacion, nada se transmitio: corregir el dato
(destino/firma/nonce) y repreparar. La verdad final siempre es la relectura
on-chain del paso 4, nunca el exit del comando.

## Architecture (Clean Architecture + Hexagonal)

Monorepo with two bounded contexts; dependencies point inward
(adapters → ports/use-cases → entities):

```text
contracts/                        # on-chain bounded context (Foundry)
  foundry.toml                    # soldeer deps under contracts/
  core/entities/                  # pure domain (solc 0.7.6, no imports)
  core/use-cases/                 # PrepareRecovery / ExecuteRecovery / ValidateCase
  ports/driven/chain/             # ISafeChain.sol port (factory, Safe, ERC20)
  adapters/driving/cli/           # thin forge-script entrypoints (broadcast lives here)
  test/                           # forge tests
app/src/
  core/entities/                  # case constants (pure domain of the UI)
  core/use-cases/                 # recoveryFlow.ts (pure, no ethers/React)
  ports/                          # chain.ts port consumed by the UI
  adapters/driven/chain/          # ethersChain.ts (only ethers importer)
  adapters/driving/ui/            # thin React panels
  main.tsx / App.tsx              # composition root (wires the port)
```

`core/` never imports `ports/`/`adapters/` at the entity level, use-cases
import entities and ports only (never adapters), and the driving UI never
imports ethers directly (only via the chain port).

No private key is required by the validation script.

## Evidence discipline

For an actual forensic case, preserve the exact:

- transaction hash;
- chain/network;
- factory address;
- singleton address;
- initializer calldata bytes;
- `saltNonce`;
- expected proxy address;
- `proxyCreationCode()` bytes or its hash;
- RPC endpoint/provider used for the read;
- block number at which the evidence was observed.

Do not substitute decoded/re-encoded initializer data for the original calldata when doing the final comparison.
