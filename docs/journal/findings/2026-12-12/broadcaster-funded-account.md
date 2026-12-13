# Hallazgo: por qué la recuperación necesita una cuenta de difusión fondeada

- **Fecha:** 2026-12-12
- **Caso:** recuperación de 471.05467258 USDC de Juan Carlos Marín Fallas en BNB Smart Chain.
- **Pregunta:** ¿por qué hace falta una cuenta de difusión fondeada si quien
  autoriza es la firma del owner?

---

## 1. Respuesta corta (en prosa)

Firmar y entregar son dos trabajos distintos. La firma del owner es el sello:
prueba que el propietario autorizó mover los fondos. Pero la red cobra una
tarifa pequeña en BNB a quien *entrega* la transacción, sin importar quién la
selló. La wallet del owner hoy tiene **0 BNB**: no puede pagar ni la entrega.
Hace falta entonces una cuenta con algo de BNB — cualquiera, no necesita ser
la del owner — que solo pague la tarifa de llevar el sobre sellado a la red.

## 2. Detalle técnico

- **Cada transacción la paga su sender.** En BSC el gas se cobra en BNB desde
  la cuenta que envía (`msg.sender`). Sin saldo suficiente, la transacción se
  rechaza antes de incluirse (*insufficient funds*).
- **Hay dos transacciones.** (a) El deploy del proxy con
  `createProxyWithNonce` (permissionless: cualquiera puede enviarlo, pero
  alguien tiene que pagarlo). (b) El `execTransaction` que barre el USDC.
  Ambas salen de la misma cuenta de difusión en nuestro flujo.
- **La autorización no viene del sender.** El Safe verifica dentro de
  `execTransaction` que la firma (r, s, v) sobre el hash EIP-712 corresponde
  a los owners (threshold 1: la firma del owner). Con firmas ECDSA normales
  (v=27/28) el sender puede ser cualquier cuenta: un *relayer* entrega la
  transacción y el Safe valida el sello, no al cartero. El caso especial
  `v=1` (pre-validada) sí exige `msg.sender == owner`, pero es solo para
  simulación/fork, nunca para el broadcast real (ver hallazgo
  `start-prank-vs-create2.md`).
- **En este repo:** el script abre el bloque de broadcast
  (`vm.startBroadcast()` sin argumentos en
  `contracts/adapters/driving/cli/ExecuteBscRecovery.s.sol`, vía el use-case
  `ExecuteRecovery`); la cuenta que firma ese broadcast es la que llega por
  CLI (`--private-key`) desde el target `podman-execute-recovery` del
  Makefile, que exige `BROADCASTER_PRIVATE_KEY`. La llave del owner nunca
  entra al script: solo firma el hash offline con `cast wallet sign`.

## 3. Evidencia on-chain (lecturas de solo lectura, RPC canónico de BSC)

Observado el 2026-12-12, bloque 139030012:

- Saldo USDC en la dirección predicha del proxy:
  `471054672580000000000` raw (= 471.05467258 USDC, 18 decimales en BSC).
  Los fondos siguen ahí.
- Código en la dirección predicha: `0` bytes (proxy aún sin desplegar; el
  nonce del hash preparado, 0, sigue siendo el correcto).
- Balance BNB de la wallet owner (`0x6Cc5…0056`): `0` wei.

Comandos de lectura equivalentes (`cast codesize <proxy>`,
`cast call <USDC> "balanceOf(address)(uint256)" <proxy>`,
`cast balance <owner>`, todos contra el RPC público de BSC). Los saldos son
una foto de esa fecha: pueden cambiar si alguien deposita o despliega.

De la tercer línea se deriva la necesidad práctica: la owner no puede actuar
de difusora hoy. Las opciones son fondear la owner con un poco de BNB y usarla
de difusora, o —preferido en el runbook— usar una cuenta separada fondeada
solo con el gas necesario. La llave de difusión no puede mover los fondos del
Safe (sin la firma del owner no hay `execTransaction` válida), pero sí puede
ser drenada de su BNB si se filtra: por eso se fondea justo, se trata como
secreto y el sobrante se barre al terminar.

## 4. Referencia externa evaluada: worldcoin/developer-portal#1730

Issue público titulado *"Technical Inquiry: Deterministic Deployment
Parameters (EIP-1014) for Asset Recovery on BNB Chain"*: otro usuario con una
wallet Safe de World App sin desplegar en BSC, saldo confirmado por RPC en su
dirección, control del EOA owner, y el bloqueo de **no conocer los parámetros
deterministas** (salt de creación, factory e inicialización de su instancia)
para replicar el despliegue por CREATE2. Abierto, sin comentarios ni
respuesta del equipo al momento de leerlo.

Utilidad para este caso, con honestidad:

- **Sí, como contexto del patrón:** es el mismo problema (Safe no desplegado
  en BSC + fondos en la dirección predicha + owner disponible) y confirma que
  el bloqueo típico son los parámetros de despliegue, no la firma. En el caso
  JCMF esos parámetros ya fueron recuperados forensemente (ver
  `evidence/*.env` y `safe-create2-bsc-recovery-findings.md`).
- **No, para la explicación del broadcaster:** el issue no menciona gas, ni
  cuentas de difusión, ni quién paga el deploy. No tiene respuestas que
  citar. La explicación de este finding se apoya en la mecánica EVM/Safe y en
  la evidencia on-chain de arriba, no en ese issue.
- Las direcciones de terceros que publica ese issue no se reproducen aquí:
  no aportan nada a este caso.

## 5. Accionables (ordenados)

1. Fondear una cuenta de difusión con un monto chico de BNB (buffer sobre el
   costo de dos transacciones BSC), o fondear la owner si se prefiere una sola
   cuenta asumiendo menor separación de llaves.
2. Confirmar la dirección destino (checksum) antes de preparar.
3. Preparar → firmar local (`--interactive`) → ejecutar → verificar on-chain
   (nonce 1, proxy en 0, destino acreditado). Pasos exactos en el runbook del
   `README.md` raíz.
4. Barrer el BNB sobrante de la cuenta de difusión al terminar.
