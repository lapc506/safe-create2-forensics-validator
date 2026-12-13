# Safe CREATE2 Forensics Validator

Proyecto reproducible en Foundry para validar la fórmula de despliegue
determinista que usa Safe/Gnosis Safe Proxy Factory v1.3.0.

El proyecto separa:

1. La matemática de direcciones CREATE2 (EIP-1014).
2. La derivación del salt de Safe Proxy Factory v1.3.0.
3. El bytecode exacto de creación de SafeProxy, obtenido de la factory ya desplegada.
4. El argumento del constructor del singleton agregado a ese bytecode de creación.
5. La comparación opcional contra una dirección de proxy esperada.

Este proyecto nació para validación forense/técnica. Los scripts de
validación no transmiten transacciones ni mueven fondos; el adaptador de
ejecución de la recuperación
(`contracts/adapters/driving/cli/ExecuteBscRecovery.s.sol`) transmite **solo**
cuando vos lo corrés en tu terminal con una cuenta de difusión fondeada
(ver el paso a paso más abajo).

## Fuentes

- Guía de despliegues deterministas de Foundry:
  https://www.getfoundry.sh/guides/deterministic-deployments-using-create2
- Guía CREATE2 de NOWNodes:
  https://nownodes.io/blog/create2-in-solidity-how-to-predict-contract-addresses-across-networks/
- Documentación y changelog de despliegue de Safe v1.3.0:
  https://github.com/safe-fndn/safe-smart-account/blob/main/CHANGELOG.md
- Código fuente de Safe Proxy Factory:
  https://github.com/safe-fndn/safe-smart-account/blob/main/contracts/proxies/SafeProxyFactory.sol
- Dirección de Safe Proxy Factory v1.3.0:
  https://etherscan.io/address/0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2

## Una distinción importante

Para un despliegue con Safe Proxy Factory v1.3.0, quien despliega por CREATE2
es el propio contrato factory.

La factory deriva:

`proxySalt = keccak256(abi.encodePacked(keccak256(initializer), saltNonce))`

y construye el código de inicialización CREATE2 como:

`abi.encodePacked(type(SafeProxy).creationCode, uint256(uint160(singleton)))`

Por eso el validador usa el resultado de la propia factory
(`proxyCreationCode()`). Así no cambia sin querer el hash del código de
inicialización por recompilar localmente un proxy con otros metadatos,
otra configuración del compilador u otra disposición de archivos.

## Cómo correr las pruebas

Instalá Foundry y las dependencias, y luego (el proyecto Foundry vive en el
contexto acotado `contracts/`):

```bash
cd contracts
forge soldeer install
forge test -vvv
```

Para validar contra un RPC configurado:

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

Desde la raíz del repositorio también podés usar los targets del `Makefile`
(`make ci`, `make podman-test`, `make podman-prepare-recovery`,
`make security-audit`, …), que entran a `contracts/` internamente.

## Puesta en marcha en tu localhost (clonar y levantar todo)

Esto es todo lo que tenés que hacer en tu máquina para reproducir el
escenario completo. No necesitás ninguna API key: el caso ya trae sus
parámetros versionados en `evidence/*.env` y las lecturas usan el RPC
público de BSC.

### 1. Instalá las herramientas

- **Git** (para clonar).
- **Foundry 1.10.1** (la versión fijada en CI; si la instalás con foundryup:
  `foundryup --install v1.10.1`), **o Podman** si preferís no instalar nada:
  los targets `make podman-*` corren todo en el contenedor pineado `v1.10.1`.
- **Node.js y pnpm** para la UI (el CI usa Node 26.8.2 y pnpm 12.16.1; con
  versiones cercanas la UI corre igual, pero para reproducir los mismos
  veredictos conviene usar esas).

### 2. Cloná el repositorio y entrá a la rama principal

```bash
git clone https://github.com/lapc506/safe-create2-forensics-validator.git
cd safe-create2-forensics-validator
git checkout main
```

### 3. Levantá el contexto de contratos y corré la verificación base

```bash
cd contracts
forge soldeer install     # baja forge-std desde Soldeer (lockfile versionado)
forge test -vvv           # unitarios + fuzz/invariantes (sin tocar la red)
```

Sin Foundry local, desde la raíz del repo:

```bash
make podman-test          # fmt + build + tests unitarios en Podman rootless
make podman-test-replay   # replay completo del caso sobre un fork real de BSC (solo lectura, sin llaves)
```

### 4. Levantá la UI web

```bash
cd app
pnpm install
pnpm dev                  # → http://localhost:5173
```

Recorrido rápido: pestaña **CASO** (parámetros) → **ESTADO ON-CHAIN**
(saldo y bytecode leídos en vivo) → **VERIFICACIÓN CREATE2** (botón
RECALCULAR) → **RECUPERACIÓN** (wizard de 5 pasos). La conexión de wallet
del paso 1 es opcional y de solo lectura: sin wallet instalada el wizard
sigue funcionando con el RPC público.

### 5. Reproducí la recuperación real

Seguí el runbook de la sección siguiente, en orden: cargar los BNB a la
cuenta de difusión → preparar (`make podman-prepare-recovery`) → firmar en
tu terminal (`cast wallet sign --no-hash --interactive …`) → ejecutar
(`make podman-execute-recovery`, esto sí transmite) → verificar on-chain.

Si algo falla al levantar: el puerto 5173 ocupado se cambia con
`pnpm dev --port 5174`; un error de red/RPC en la UI se reintenta con
ACTUALIZAR o RECALCULAR (el RPC público puede tener rate-limit); y ante la
duda, `make podman-test-replay` confirma que la lógica del caso sigue
íntegra contra BSC real sin gastar nada.

## Recuperación real en BSC (paso a paso, solo el propietario)

> Este es tu runbook, Juan Carlos. Todo ocurre en **tu** terminal local:
> ninguna llave privada entra nunca al navegador, al repositorio ni a esta
> documentación. Los 471,05 USDC están en la dirección predicha del proxy,
> que todavía no fue desplegado: por eso primero se despliega ahí y recién
> después se mueve el saldo.

### Requisitos previos (solo vos los tenés)

1. **Tu llave privada de owner** (`OWNER_EOA`), tecleada solo en tu terminal.
   Nadie más la necesita ni puede firmar por vos.
2. **Una cuenta de difusión fondeada con BNB.** Toda transacción en BSC paga
   gas en BNB desde la cuenta que la envía. La autorización para mover los
   fondos no viene de esa cuenta: viene de tu firma (r, s, v) verificada por
   el Safe dentro de `execTransaction`. Con firmas ECDSA (v=27/28) cualquier
   cuenta puede entregar la transacción. Por eso la cuenta de difusión **no
   necesita ser la tuya de owner**: solo paga el gas (el deploy del proxy más
   la ejecución, centavos en BNB). Hoy tu wallet de owner tiene **0 BNB**
   (verificado on-chain el 2026-12-12, bloque 139030012): si difundiera ella
   misma, la transacción sería rechazada por fondos insuficientes. Opciones:
   fondear tu wallet owner con un poco de BNB y usarla de difusora, o usar una
   cuenta separada fondeada solo con el gas necesario (ideal: una wallet
   desechable fondeada justo; su llave no autoriza fondos del Safe, pero se
   trata como secreta igual). En una frase: firmar y entregar son trabajos
   distintos — el sello es tuyo, el flete en BNB lo paga quien envía.
   Explicación completa (en prosa + técnica + evidencia on-chain de ese 0 BNB):
   `docs/journal/findings/2026-12-12/broadcaster-funded-account.md`.
3. **La dirección destino** de los USDC, confirmada carácter por carácter
   (checksum EIP-55). Es irreversible: revisala dos veces.
4. Foundry 1.10.1 local o Podman (los targets de abajo resuelven vía Podman).

### ¿En qué momento va cada cosa? (orden exacto)

Firmar, cargar BNB y transmitir son tres momentos **distintos**: no los
mezcles.

1. **Cargar los BNB a la cuenta de difusión — al principio, antes de
   ejecutar.** El deploy y la ejecución recién gastan BNB en el paso 3, así
   que la cuenta tiene que tener saldo confirmado para ese momento. Hacelo
   al empezar el trámite (no hay ventaja en esperar) y verificá el saldo
   antes de ejecutar:
   `cast balance <cuenta-difusion> --rpc-url https://bsc-dataseed.bnbchain.org`
   tiene que dar un número mayor que 0. Si el saldo no llegó todavía, el
   paso 3 se rechaza por fondos insuficientes y no se transmite nada.
2. **Preparar — después de eso, en cualquier momento antes de firmar.** Es
   solo lectura (paso 1 de abajo): no gasta BNB ni transmite nada.
3. **Firmar con tu wallet owner — en tu terminal, después de preparar y
   antes de ejecutar.** Firmar **no transmite nada y no gasta BNB**: es una
   firma offline sobre el hash (`cast wallet sign --no-hash --interactive`),
   tu llave nunca sale de tu máquina. Todavía no pasó nada on-chain en este
   punto. La firma queda atada a ese destino y a ese nonce (0): si cambia el
   destino, hay que repreparar y volver a firmar.
4. **Ejecutar — recién acá se gasta el BNB.** La cuenta de difusión paga el
   deploy del proxy y la ejecución; tu firma es la autorización que el Safe
   verifica adentro. Si faltan la firma **o** el saldo, este paso no
   transmite nada válido.

En una línea: **cargar BNB primero · preparar · firmar offline en tu
terminal · ejecutar (gasta BNB) · verificar.**

### Pasos

```bash
# 0) Cargar los BNB a la cuenta de difusión AL PRINCIPIO y confirmar el saldo
#    (este es el único momento en que depositás BNB; el gasto ocurre recién en el paso 3):
#    cast balance <cuenta-difusion> --rpc-url https://bsc-dataseed.bnbchain.org   # debe dar > 0

# 1) Preparar: imprime el safeTxHash EIP-712 que tenés que firmar (solo lectura, sin transmitir).
#    Ojo: se transfiere SIEMPRE el balance completo; el hash supone nonce 0
#    (el proxy todavía no fue desplegado).
make podman-prepare-recovery RECOVERY_DESTINATION=0x<tu-direccion-destino>

# 2) Firmar LOCALMENTE en tu terminal (preferido: --interactive, no deja la llave en el historial).
#    Firmar NO transmite nada y NO gasta BNB: es offline, recién el paso 3 transmite:
cast wallet sign --no-hash --interactive <SAFE_TX_HASH>
#    Alternativa equivalente:
#    cast wallet sign --no-hash <SAFE_TX_HASH> --private-key <TU_LLAVE_SOLO_EN_TU_TERMINAL>
#    La firma impresa es 0x + 130 hex. Dividila así:
#      r = primeros 64 hex tras el 0x · s = siguientes 64 · v = último byte (27/28)
#    (el wizard de la UI —paso 4— deriva r/s/v si pegás la firma ya producida;
#    la firma y el hash son datos públicos, la llave nunca se pega en la página)

# 3) Ejecutar: esto SÍ transmite en BSC mainnet. Despliega el proxy si falta
#    y ejecuta el barrido en la misma corrida. Confirmá destino y firma ANTES de correrlo.
make podman-execute-recovery \
  RECOVERY_DESTINATION=0x<tu-direccion-destino> R=0x<r> S=0x<s> V=<v> \
  BROADCASTER_PRIVATE_KEY=<llave de difusión SOLO en tu terminal/entorno>

# 4) Verificar contra la cadena (BSCScan o cast):
#    - proxy desplegado en la dirección predicha, VERSION() == "1.3.0"
#    - nonce() del Safe == 1
#    - balanceOf(USDC) del proxy == 0
#    - balanceOf(USDC) del destino aumentó en 471.05467258
```

Si el paso 3 aborta en simulación, nada se transmitió: corregí el dato
(destino, firma o nonce) y volvé a preparar. La verdad final siempre es la
relectura on-chain del paso 4, nunca la salida del comando.

## Arquitectura (Clean Architecture + Hexagonal)

Monorepo con dos contextos acotados; las dependencias apuntan hacia adentro
(adapters → ports/use-cases → entities):

```text
contracts/                        # contexto on-chain (Foundry)
  foundry.toml                    # dependencias Soldeer bajo contracts/
  core/entities/                  # dominio puro (solc 0.7.6, sin imports)
  core/use-cases/                 # PrepareRecovery / ExecuteRecovery / ValidateCase
  ports/driven/chain/             # puerto ISafeChain.sol (factory, Safe, ERC20)
  adapters/driving/cli/           # entrypoints finos de forge script (el broadcast vive acá)
  test/                           # tests de forge
app/src/
  core/entities/                  # constantes del caso (dominio puro de la UI)
  core/use-cases/                 # recoveryFlow.ts (puro, sin ethers/React)
  ports/                          # puerto chain.ts que consume la UI
  adapters/driven/chain/          # ethersChain.ts (único que importa ethers)
  adapters/driving/ui/            # paneles React finos
  main.tsx / App.tsx              # raíz de composición (cablea el puerto)
```

A nivel de entidades, `core/` nunca importa `ports/` ni `adapters/`; los
use-cases importan solo entidades y puertos (nunca adaptadores), y la UI
driving nunca importa ethers directamente (solo vía el puerto de cadena).

El script de validación no necesita ninguna llave privada.

## Disciplina de evidencia

Para un caso forense real, preservá exactamente:

- el hash de la transacción;
- la cadena/red;
- la dirección de la factory;
- la dirección del singleton;
- los bytes del calldata del initializer;
- el `saltNonce`;
- la dirección esperada del proxy;
- los bytes de `proxyCreationCode()` o su hash;
- el endpoint/proveedor RPC usado para la lectura;
- el número de bloque al que corresponde la evidencia observada.

No sustituyas datos de initializer decodificados/re-codificados por el
calldata original al hacer la comparación final.
