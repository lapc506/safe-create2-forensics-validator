import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, AlertTitle, Box, Button, Card, CardContent, CardHeader, Chip, CircularProgress,
  Divider, Paper, Stack, Step, StepButton, Stepper, TextField, Typography,
} from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import RefreshIcon from '@mui/icons-material/Refresh';
import { ethers } from 'ethers';
import { CASE } from '../case';
import { fetchSafeOnChainState, formatUnits } from '../chain';
import type { SafeOnChainState } from '../chain';

const BSC_PUBLIC_RPC = 'https://bsc-dataseed.binance.org';

const stepLabels = [
  'Wallet (solo lectura)',
  'Verificar on-chain',
  'Preparar',
  'Firmar localmente',
  'Verificar resultado',
];

function CommandBlock({ label, command }: { label?: string; command: string }) {
  const [copied, setCopied] = useState(false);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Box sx={{ my: 1.5 }}>
      {label && (
        <Typography variant="subtitle2" gutterBottom>{label}</Typography>
      )}
      <Paper variant="outlined" sx={{ p: 1.5, display: 'flex', gap: 1, alignItems: 'flex-start', backgroundColor: 'action.hover' }}>
        <Box
          component="pre"
          sx={{ m: 0, flex: 1, overflowX: 'auto', fontFamily: 'monospace', fontSize: 13, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}
        >
          {command}
        </Box>
        <Button size="small" startIcon={<ContentCopyIcon fontSize="small" />} onClick={onCopy}>
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
      </Paper>
    </Box>
  );
}

function DataLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
      <b>{label}:</b> {children}
    </Typography>
  );
}

type Eip1193Like = {
  request: (args: { method: string; params?: unknown }) => Promise<unknown>;
  on?: (event: string, handler: () => void) => void;
  removeListener?: (event: string, handler: () => void) => void;
};

function injectedProvider(): Eip1193Like | undefined {
  return (window as unknown as { ethereum?: Eip1193Like }).ethereum;
}

interface WalletState {
  status: 'unknown' | 'none' | 'disconnected' | 'connected' | 'error';
  account?: string;
  chainId?: number;
  error?: string;
}

interface Baseline {
  nonce: bigint | null;
  proxyBalanceWei: bigint;
  destBalanceWei: bigint | null;
  dest: string | null;
}

function parseSignature(raw: string): { r: string; s: string; v: number } | { error: string } | null {
  const t = raw.trim();
  if (!t) return null;
  if (!/^0x[0-9a-fA-F]{130}$/.test(t)) {
    return { error: 'La firma debe ser 0x + 130 caracteres hex (65 bytes: r + s + v). No pegues aquí tu clave privada.' };
  }
  const hex = t.slice(2).toLowerCase();
  const v = parseInt(hex.slice(128, 130), 16);
  if (v !== 27 && v !== 28) {
    return { error: `El último byte (v) es ${v}; una firma ECDSA de cast termina en 27 o 28. Revisá la salida de cast.` };
  }
  return { r: `0x${hex.slice(0, 64)}`, s: `0x${hex.slice(64, 128)}`, v };
}

export default function RecoveryPanel() {
  const [activeStep, setActiveStep] = useState(0);
  const [wallet, setWallet] = useState<WalletState>({ status: 'unknown' });
  const [walletBusy, setWalletBusy] = useState(false);
  const [walletProvider, setWalletProvider] = useState<ethers.BrowserProvider | null>(null);

  const [chainState, setChainState] = useState<SafeOnChainState | null>(null);
  const [chainLoading, setChainLoading] = useState(false);
  const [chainError, setChainError] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<Baseline | null>(null);

  const [dest, setDest] = useState('');
  const [safeTxHashInput, setSafeTxHashInput] = useState('');
  const [signatureInput, setSignatureInput] = useState('');

  const readWallet = useCallback(async (requestAccounts: boolean) => {
    const eth = injectedProvider();
    if (!eth) {
      setWallet({ status: 'none' });
      setWalletProvider(null);
      return;
    }
    setWalletBusy(true);
    try {
      const provider = new ethers.BrowserProvider(eth as unknown as ethers.Eip1193Provider);
      const accounts = (await provider.send(
        requestAccounts ? 'eth_requestAccounts' : 'eth_accounts',
        [],
      )) as string[];
      const network = await provider.getNetwork();
      const chainId = Number(network.chainId);
      const account = accounts[0] ? ethers.getAddress(accounts[0]) : undefined;
      setWalletProvider(account && chainId === CASE.bscChainId ? provider : null);
      setWallet(
        account
          ? { status: 'connected', account, chainId }
          : { status: 'disconnected', chainId },
      );
    } catch (e) {
      setWallet({
        status: 'error',
        error: e instanceof Error ? e.message : String(e),
      });
      setWalletProvider(null);
    } finally {
      setWalletBusy(false);
    }
  }, []);

  useEffect(() => {
    void readWallet(false);
    const eth = injectedProvider();
    const handler = () => { void readWallet(false); };
    eth?.on?.('accountsChanged', handler);
    eth?.on?.('chainChanged', handler);
    return () => {
      eth?.removeListener?.('accountsChanged', handler);
      eth?.removeListener?.('chainChanged', handler);
    };
  }, [readWallet]);

  const destCheck = useMemo((): { checksummed: string | null; error: string | null } => {
    const t = dest.trim();
    if (!t) return { checksummed: null, error: null };
    try {
      const checksummed = ethers.getAddress(t);
      if (checksummed === ethers.ZeroAddress) {
        return { checksummed: null, error: 'La dirección destino no puede ser la dirección cero.' };
      }
      return { checksummed, error: null };
    } catch {
      return {
        checksummed: null,
        error: 'Dirección inválida o checksum incorrecto (getAddress de ethers). Copiala completa, con 0x + 40 hex.',
      };
    }
  }, [dest]);

  const loadChain = useCallback(async (captureBaseline: boolean) => {
    setChainLoading(true);
    setChainError(null);
    const disposable = walletProvider
      ? null
      : new ethers.JsonRpcProvider(BSC_PUBLIC_RPC, CASE.bscChainId, { staticNetwork: true });
    const provider: ethers.Provider = walletProvider ?? disposable!;
    try {
      const s = await fetchSafeOnChainState(
        provider,
        CASE.expectedProxy,
        CASE.bscUsdcToken,
        destCheck.checksummed ?? undefined,
      );
      setChainState(s);
      if (captureBaseline) {
        setBaseline({
          nonce: s.nonce,
          proxyBalanceWei: s.usdcBalanceWei,
          destBalanceWei: s.destBalanceWei,
          dest: destCheck.checksummed,
        });
      }
    } catch (e) {
      setChainError(e instanceof Error ? e.message : String(e));
    } finally {
      disposable?.destroy?.();
      setChainLoading(false);
    }
  }, [walletProvider, destCheck.checksummed]);

  useEffect(() => {
    void loadChain(true);
    // Solo al montar: la baseline inicial se fija en el paso 2.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nonceBlocked = chainState?.nonce !== null && chainState?.nonce !== undefined && chainState.nonce !== 0n;
  const amountHuman = chainState
    ? formatUnits(chainState.usdcBalanceWei, chainState.usdcDecimals)
    : CASE.bscUsdcBalanceHuman;
  const amountRaw = chainState ? chainState.usdcBalanceWei.toString() : CASE.bscUsdcBalanceRaw;
  const decimalsLabel = chainState ? chainState.usdcDecimals : 18;

  const safeTxHashNorm = useMemo(() => {
    const t = safeTxHashInput.trim().replace(/^0x/i, '');
    if (!/^[0-9a-fA-F]{64}$/.test(t)) return null;
    return `0x${t.toLowerCase()}`;
  }, [safeTxHashInput]);

  const sigParsed = useMemo(() => parseSignature(signatureInput), [signatureInput]);
  const sigParts = sigParsed && 'r' in sigParsed ? sigParsed : null;

  const prepareCommand = `make podman-prepare-recovery RECOVERY_DESTINATION=${destCheck.checksummed ?? '<DIRECCION_DESTINO_0x_VALIDADA>'}`;
  const castCommand = `cast wallet sign --no-hash ${safeTxHashNorm ?? '<SAFE_TX_HASH>'} --private-key <TU_CLAVE_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`;
  const castInteractiveCommand = `cast wallet sign --no-hash --interactive ${safeTxHashNorm ?? '<SAFE_TX_HASH>'}`;
  const signMakeCommand = `make podman-sign-recovery SAFE_TX_HASH=${safeTxHashNorm ? safeTxHashNorm.slice(2) : '<SAFE_TX_HASH_64_HEX_SIN_0x>'} PRIVATE_KEY=<TU_CLAVE_DEL_OWNER_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`;
  const executeCommand = `make podman-execute-recovery RECOVERY_DESTINATION=${destCheck.checksummed ?? '<DIRECCION_DESTINO>'} R=${sigParts?.r ?? '<R>'} S=${sigParts?.s ?? '<S>'} V=${sigParts ? String(sigParts.v) : '<V>'} BROADCASTER_PRIVATE_KEY=<TU_LLAVE_DE_DIFUSION_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`;

  const ownerMatches = wallet.account?.toLowerCase() === CASE.ownerEoa.toLowerCase();
  const canLeavePrepare = Boolean(destCheck.checksummed) && !nonceBlocked;
  const nextDisabled = (activeStep === 2 && !canLeavePrepare);

  const checks = useMemo(() => {
    const nonceOk = baseline && chainState && baseline.nonce !== null && chainState.nonce !== null
      ? chainState.nonce === baseline.nonce + 1n
      : null;
    const proxyZero = chainState ? chainState.usdcBalanceWei === 0n : null;
    const destReceived = baseline && chainState && baseline.destBalanceWei !== null && chainState.destBalanceWei !== null
      ? chainState.destBalanceWei >= baseline.destBalanceWei + baseline.proxyBalanceWei
      : null;
    return { nonceOk, proxyZero, destReceived };
  }, [baseline, chainState]);

  const checkChip = (ok: boolean | null) =>
    ok === null
      ? <Chip size="small" label="Sin datos / sin baseline" />
      : ok
        ? <Chip size="small" color="success" label="Cumple" />
        : <Chip size="small" color="warning" label="Aún no cumple" />;

  return (
    <Card>
      <CardHeader
        title="Recuperación paso a paso (firma local, fuera del navegador)"
        subheader="Wizard de solo lectura + preparación. Esta página no firma ni transmite transacciones: la firma real ocurre en tu terminal, en tu localhost."
      />
      <CardContent>
        <Alert severity="warning" sx={{ mb: 2 }}>
          <AlertTitle>Custodia de tu clave</AlertTitle>
          Tu clave privada <b>nunca</b> se escribe en esta página: ni en un formulario, ni se guarda en
          memoria para firmar, ni en localStorage. La conexión de wallet es <b>solo lectura</b> (dirección y red).
          La firma se hace en el paso 4, en tu propia terminal, con cast.
        </Alert>

        <Stepper activeStep={activeStep} alternativeLabel>
          {stepLabels.map((label, i) => (
            <Step key={label}>
              <StepButton onClick={() => setActiveStep(i)}>{label}</StepButton>
            </Step>
          ))}
        </Stepper>

        <Divider sx={{ my: 3 }} />

        {activeStep === 0 && (
          <Box>
            <Typography variant="h6" gutterBottom>Paso 1 — Conectar wallet (opcional, solo lectura)</Typography>
            <Typography variant="body2" paragraph>
              <b>Qué hace:</b> detecta una wallet inyectada (window.ethereum) y muestra la dirección ya
              autorizada y la red. Sirve para verificar que estás en BNB Smart Chain y, si querés, comparar
              tu dirección con la del propietario del caso ({CASE.ownerEoa}).
            </Typography>
            <Typography variant="body2" paragraph>
              <b>Por qué es seguro:</b> esta página usa la wallet solo para leer cuentas/red. Nunca pide
              firmar, nunca recibe tu clave y no guarda la conexión como mecanismo de firma.
            </Typography>
            {wallet.status === 'none' && (
              <Alert severity="info">
                <AlertTitle>Sin wallet instalada</AlertTitle>
                No se detectó window.ethereum en este navegador. No bloquea el flujo: los pasos 2 a 5
                funcionan con el RPC público de BSC y con los comandos locales de tu terminal.
                Si querés verificar tu dirección, instalá una wallet y volvé a este paso.
              </Alert>
            )}
            {wallet.status === 'disconnected' && (
              <Alert severity="info">
                <AlertTitle>Wallet detectada, sin cuenta conectada</AlertTitle>
                <Box sx={{ mt: 1 }}>
                  <Button variant="contained" onClick={() => void readWallet(true)} disabled={walletBusy}>
                    Conectar wallet (solo lectura)
                  </Button>
                </Box>
              </Alert>
            )}
            {wallet.status === 'unknown' && <CircularProgress size={20} />}
            {wallet.status === 'error' && (
              <Alert severity="error">
                <AlertTitle>No se pudo leer la wallet</AlertTitle>
                {wallet.error}
              </Alert>
            )}
            {wallet.status === 'connected' && (
              <Stack spacing={1}>
                <DataLine label="Dirección conectada">{wallet.account}</DataLine>
                <Stack direction="row" spacing={1} flexWrap="wrap">
                  <Chip
                    size="small"
                    color={wallet.chainId === CASE.bscChainId ? 'success' : 'error'}
                    label={wallet.chainId === CASE.bscChainId ? `chainId ${wallet.chainId} (BSC)` : `chainId ${wallet.chainId} — no es BSC`}
                  />
                  <Chip
                    size="small"
                    color={ownerMatches ? 'success' : 'warning'}
                    label={ownerMatches ? 'Coincide con OWNER_EOA del caso' : 'No coincide con OWNER_EOA del caso'}
                  />
                  <Chip size="small" variant="outlined" label="Solo lectura — tu clave no se usa aquí" />
                </Stack>
                {wallet.chainId !== CASE.bscChainId && (
                  <Alert severity="warning">
                    <AlertTitle>Cambiá de red en tu wallet</AlertTitle>
                    Estás en chainId {wallet.chainId}. Cambiá tu wallet a <b>BNB Smart Chain (chainId 56)</b>.
                    Mientras tanto, las lecturas on-chain de este wizard usan el RPC público de BSC.
                  </Alert>
                )}
                {!ownerMatches && wallet.chainId === CASE.bscChainId && (
                  <Alert severity="info">
                    La firma válida es la de <b>{CASE.ownerEoa}</b> y se hace en tu terminal (paso 4),
                    no con esta conexión. Una wallet distinta aquí no invalida las lecturas.
                  </Alert>
                )}
                <Box>
                  <Button size="small" onClick={() => void readWallet(false)} disabled={walletBusy}>
                    Actualizar cuenta/red
                  </Button>
                </Box>
              </Stack>
            )}
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              Qué puede salir mal: la wallet rechaza la conexión, o estás en otra red. En ambos casos
              el wizard sigue con RPC público; nada se transmite desde el navegador.
            </Typography>
          </Box>
        )}

        {activeStep === 1 && (
          <Box>
            <Typography variant="h6" gutterBottom>Paso 2 — Verificar estado on-chain en BSC</Typography>
            <Typography variant="body2" paragraph>
              <b>Qué hace:</b> lee el código en la dirección predicha, y si el proxy ya existe,
              VERSION(), getOwners(), getThreshold() y nonce(), más el balance USDC
              ({CASE.bscUsdcToken}, {decimalsLabel} decimales en BSC). Provider: tu wallet si está en
              BSC (56), o el RPC público {BSC_PUBLIC_RPC}. Al leer aquí se fija la <b>baseline</b>
              (nonce y saldo del proxy) que el paso 5 va a comparar.
            </Typography>
            <Box sx={{ mb: 2 }}>
              <Button startIcon={chainLoading ? <CircularProgress size={16} /> : <RefreshIcon />} onClick={() => void loadChain(true)} disabled={chainLoading}>
                Leer estado BSC (fija baseline)
              </Button>
            </Box>
            {chainError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                <AlertTitle>No se pudo consultar BSC</AlertTitle>
                {chainError}
                <Box sx={{ mt: 1 }}>
                  <Button size="small" onClick={() => void loadChain(true)}>Reintentar</Button>
                </Box>
                <Typography variant="body2" sx={{ mt: 1 }}>
                  Causas típicas: RPC público con rate-limit o sin conexión. Reintentá en unos segundos;
                  las pestañas «Estado on-chain» y «Verificación CREATE2» usan el mismo RPC de desarrollo.
                </Typography>
              </Alert>
            )}
            {chainState && !chainLoading && (
              <Stack spacing={1}>
                <DataLine label="Proxy predicho">{CASE.expectedProxy}</DataLine>
                <DataLine label="Código en el proxy">
                  {chainState.proxyCreated ? `Sí (${chainState.proxyCodeSize} bytes)` : 'No (0 bytes — aún sin desplegar)'}
                </DataLine>
                <DataLine label={`Balance USDC (${chainState.usdcSymbol ?? 'USDC'}, ${chainState.usdcDecimals} decimales)`}>
                  {formatUnits(chainState.usdcBalanceWei, chainState.usdcDecimals)} USDC ({chainState.usdcBalanceWei.toString()} unidades)
                </DataLine>
                {chainState.proxyCreated && (
                  <>
                    <DataLine label="VERSION()">{chainState.version ?? '—'}</DataLine>
                    <DataLine label="getOwners()">{chainState.owners ? chainState.owners.join(', ') : '—'}</DataLine>
                    <DataLine label="getThreshold()">{chainState.threshold?.toString() ?? '—'}</DataLine>
                    <DataLine label="nonce()">{chainState.nonce?.toString() ?? '—'}</DataLine>
                  </>
                )}
                {chainState.destBalanceWei !== null && destCheck.checksummed && (
                  <DataLine label="Balance USDC del destino indicado">{`${formatUnits(chainState.destBalanceWei, chainState.usdcDecimals)} USDC`}</DataLine>
                )}
                <Stack direction="row" spacing={1} flexWrap="wrap">
                  <Chip size="small" color={chainState.proxyCreated ? 'success' : 'warning'} label={chainState.proxyCreated ? 'Proxy desplegado' : 'Proxy aún sin desplegar'} />
                  {chainState.proxyCreated && chainState.version && (
                    <Chip size="small" color={chainState.version === '1.3.0' ? 'success' : 'error'} label={`VERSION=${chainState.version}`} />
                  )}
                  {chainState.proxyCreated && chainState.threshold !== null && (
                    <Chip size="small" color={chainState.threshold === 1n ? 'success' : 'warning'} label={`threshold=${chainState.threshold.toString()}`} />
                  )}
                </Stack>
                {chainState.proxyCreated && chainState.owners && !chainState.owners.some((a) => a.toLowerCase() === CASE.ownerEoa.toLowerCase()) && (
                  <Alert severity="error">
                    getOwners() no incluye a OWNER_EOA ({CASE.ownerEoa}): la firma offline del paso 4 no sería válida para este Safe. Detenete y revisá el caso.
                  </Alert>
                )}
                {chainState.readErrors.map((err) => (
                  <Alert key={err} severity="warning">{err}</Alert>
                ))}
              </Stack>
            )}
            {chainState && !chainState.proxyCreated && (
              <Box sx={{ mt: 3 }}>
                <Alert severity="warning">
                  <AlertTitle>El proxy todavía no existe: primer paso del flujo real</AlertTitle>
                  Los USDC están en la dirección predicha pero el contrato Safe aún no se desplegó.
                  El despliegue es <b>permissionless</b>: cualquier cuenta con BNB para gas puede llamar
                  al factory y el proxy nace exactamente en la dirección predicha, conservando el saldo.
                  No hay un target make de despliegue standalone en el repo: al ejecutar, el script de
                  ejecución despliega primero si el código es 0, <b>dentro del mismo bloque de broadcast</b>{' '}
                  (<code>vm.startBroadcast()</code>, ExecuteBscRecovery.s.sol líneas 77-82) que en la misma
                  corrida cubre el execTransaction. Preparar (paso 3) no necesita el despliegue previo:
                  solo lee el balance del token en esa dirección y calcula el hash con nonce 0.
                </Alert>
                <CommandBlock
                  label="Parámetros exactos del despliegue (SafeProxyFactory.createProxyWithNonce)"
                  command={`factory = ${CASE.factory}\nsingleton = ${CASE.singleton}\ninitializer = <valor completo INITIALIZER en evidence/tx-e2fbeba669bbf2eccf097f562989f30418d341dd56ea9ed38e22cb0f0840a801.env>\nsaltNonce = ${CASE.saltNonce}`}
                />
                <Typography variant="body2" color="text.secondary">
                  Qué puede salir mal: desplegar con otros parámetros crearía otra dirección y los fondos
                  quedarían fuera del Safe. Verificá siempre factory, singleton, initializer y saltNonce.
                </Typography>
              </Box>
            )}
          </Box>
        )}

        {activeStep === 2 && (
          <Box>
            <Typography variant="h6" gutterBottom>Paso 3 — Preparar la transferencia (en tu terminal)</Typography>
            <Typography variant="body2" paragraph>
              <b>Qué hace:</b> el script de preparación construye la llamada execTransaction que transfiere
              USDC al destino y calcula el safeTxHash (EIP-712) que el propietario debe firmar.
              Es de solo lectura: no transmite nada. El Makefile carga el caso desde
              evidence/*.env y usa BSC_RPC_URL (por defecto {BSC_PUBLIC_RPC}).
            </Typography>
            <TextField
              fullWidth
              label="Dirección destino de los fondos"
              placeholder="0x…"
              value={dest}
              onChange={(e) => setDest(e.target.value)}
              error={Boolean(destCheck.error)}
              helperText={destCheck.error ?? (destCheck.checksummed ? `Checksum válido: ${destCheck.checksummed}` : 'Se valida con getAddress (checksum EIP-55) de ethers.')}
              slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
              sx={{ mb: 2 }}
            />
            <Alert severity="info" sx={{ mb: 2 }}>
              <AlertTitle>Monto: todo el balance (único modo soportado)</AlertTitle>
              El script de preparación transfiere el <b>balance completo</b> de USDC del proxy
              ({amountHuman} USDC, {amountRaw} unidades de {decimalsLabel} decimales).
              No ofrece montos parciales: si necesitás otro monto, este flujo no alcanza y hay que
              extender el script (fuera del alcance de esta UI).
            </Alert>
            {nonceBlocked && (
              <Alert severity="error" sx={{ mb: 2 }}>
                <AlertTitle>Nonce del Safe distinto de 0: no firmes este hash</AlertTitle>
                La preparación asume nonce 0 (Safe recién desplegado). El nonce on-chain actual es{' '}
                {chainState?.nonce?.toString()}: si ya hubo ejecuciones, el safeTxHash calculado no
                coincidirá con el esperado por el Safe y la ejecución va a fallar. Detenete aquí.
              </Alert>
            )}
            <CommandBlock label="Comando local exacto (en la raíz de tu clon del repo)" command={prepareCommand} />
            <Typography variant="body2" paragraph>
              <b>Salida esperada:</b> buscá la línea del safeTxHash de 32 bytes (64 hex). Copialo en el
              paso 4. Es un dato público: no es tu clave.
            </Typography>
            <Box sx={{ mb: 2 }}>
              <Button size="small" startIcon={<RefreshIcon />} onClick={() => void loadChain(true)} disabled={chainLoading}>
                Releer estado y fijar baseline del destino
              </Button>
              <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
                Registra el saldo USDC actual del destino para verificar en el paso 5.
              </Typography>
            </Box>
            <Typography variant="body2" color="text.secondary">
              Qué puede salir mal: destino con checksum inválido; balance 0 (la preparación exige saldo &gt; 0);
              RPC caído o con rate-limit. La preparación nunca mueve fondos.
            </Typography>
          </Box>
        )}

        {activeStep === 3 && (
          <Box>
            <Typography variant="h6" gutterBottom>Paso 4 — Firmar localmente (traspaso a tu terminal)</Typography>
            <Alert severity="success" sx={{ mb: 2 }}>
              <AlertTitle>Las claves no salen de tu máquina — hay dos, y ninguna se teclea aquí</AlertTitle>
              Firmás vos, en tu localhost, sobre el hash público. Esta página solo muestra los comandos
              exactos y te ayuda a dividir la firma resultante en r/s/v. Nunca escribas ninguna clave en
              esta página: <b>(a)</b> la llave del <b>owner</b> solo va en tu terminal, para firmar con cast;
              <b> (b)</b> la llave de <b>difusión</b> solo va en tu terminal/entorno, para el target de
              ejecución; solo paga el gas (necesita saldo en BNB en esa cuenta), puede ser otra cuenta
              fondeada y no necesita ser la owner. En los comandos de abajo ambas aparecen solo como
              marcadores de texto que vos reemplazás tecleando en tu terminal.
            </Alert>
            <Typography variant="body2" paragraph>
              <b>1.</b> En tu clon local del repo, corré la preparación del paso 3 y copiá el safeTxHash.
              <b> 2.</b> Pegalo aquí solo para armar el comando (es público; no se guarda):
            </Typography>
            <TextField
              fullWidth
              label="safeTxHash (público — NO es tu clave)"
              placeholder="0x + 64 hex"
              value={safeTxHashInput}
              onChange={(e) => setSafeTxHashInput(e.target.value)}
              error={safeTxHashInput.trim() !== '' && !safeTxHashNorm}
              helperText={safeTxHashInput.trim() !== '' && !safeTxHashNorm ? 'Debe ser 0x + 64 caracteres hex (32 bytes).' : ' '}
              slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
              sx={{ mb: 1 }}
            />
            <CommandBlock label="Firma offline en TU terminal (clave solo tecleada por vos allí)" command={castCommand} />
            <Typography variant="body2" paragraph>
              El marcador de la clave es solo texto de plantilla: lo reemplazás tecleando en tu terminal.
              Debe firmar la cuenta propietaria ({CASE.ownerEoa}). La salida es la firma:
              0x + 130 hex (65 bytes).
            </Typography>
            <Alert severity="info" sx={{ mb: 2 }}>
              <AlertTitle>Nota de versión de cast</AlertTitle>
              El Makefile (línea 81) y PrepareBscRecovery.s.sol (líneas 83-85) ya usan la forma vigente
              de arriba, verificada con Foundry v1.10.1. Versiones históricas citaban{' '}
              <code>--offline</code>, que v1.10.1 rechaza («unexpected argument»); si tu cast local es de
              otra versión y lo acepta, agregarlo no cambia la firma.
            </Alert>
            <CommandBlock
              label="Alternativa preferida: prompt interactivo de cast (no deja la clave en el historial de comandos)"
              command={castInteractiveCommand}
            />
            <CommandBlock
              label="Alternativa vía Makefile (tecleá la clave del owner solo en tu terminal; el hash va sin 0x)"
              command={signMakeCommand}
            />
            <Typography variant="body2" paragraph>
              <b>3.</b> Dividí la firma en r/s/v: primeros 64 hex = R, siguientes 64 = S, último byte = V
              (27 o 28 en decimal). Pegá aquí solo la firma devuelta por cast para armar el comando
              de ejecución (la firma de una transacción ya firmada es pública; aun así no se guarda):
            </Typography>
            <TextField
              fullWidth
              label="Firma de cast (0x + 130 hex — NO tu clave privada)"
              placeholder="0x…"
              value={signatureInput}
              onChange={(e) => setSignatureInput(e.target.value)}
              error={Boolean(sigParsed && 'error' in sigParsed)}
              helperText={sigParsed && 'error' in sigParsed ? sigParsed.error : ' '}
              slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
              sx={{ mb: 1 }}
            />
            {sigParts && (
              <Stack spacing={0.5} sx={{ mb: 1 }}>
                <DataLine label="R">{sigParts.r}</DataLine>
                <DataLine label="S">{sigParts.s}</DataLine>
                <DataLine label="V (decimal)">{String(sigParts.v)}</DataLine>
              </Stack>
            )}
            <CommandBlock label="Ejecutar la recuperación (en tu terminal, raíz del repo; la llave de difusión es solo un marcador)" command={executeCommand} />
            <Alert severity="warning">
              <AlertTitle>Transacción real en BSC mainnet: verificá antes de ejecutar</AlertTitle>
              A diferencia de la preparación, este comando <b>sí transmite</b>: el target
              podman-execute-recovery exige R, S, V y BROADCASTER_PRIVATE_KEY, y pasa{' '}
              <code>--broadcast --private-key $BROADCASTER_PRIVATE_KEY</code> (Makefile, líneas 85-87);
              el script abre su propio bloque de broadcast con <code>vm.startBroadcast()</code>
              (ExecuteBscRecovery.s.sol, líneas 77-103), que en la misma corrida cubre el despliegue
              condicional del proxy —si todavía no existe— y el execTransaction. Antes de correrlo,
              confirmá el destino, el monto (el balance completo) y que la firma corresponde a ese
              safeTxHash. La llave de difusión solo paga el gas y puede ser otra cuenta fondeada.
              Después de ejecutarlo, la verdad final sigue siendo la relectura del paso 5:
              releé on-chain y verificá nonce, saldo del proxy y crédito al destino.
            </Alert>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              Qué puede salir mal: firmar con otra cuenta que no sea la owner; firmar un hash de otro
              destino o nonce; que la cuenta de difusión no tenga BNB para el gas; o una reversión
              on-chain. Si falla algo, no reintentes a ciegas: releé el paso 5 y el motivo en cadena.
            </Typography>
          </Box>
        )}

        {activeStep === 4 && (
          <Box>
            <Typography variant="h6" gutterBottom>Paso 5 — Verificar el resultado on-chain</Typography>
            <Typography variant="body2" paragraph>
              Releé el estado en BSC y compará contra la baseline fijada en el paso 2 (y el saldo del
              destino del paso 3). Los tres criterios deben cumplirse:
            </Typography>
            <Box sx={{ mb: 2 }}>
              <Button startIcon={chainLoading ? <CircularProgress size={16} /> : <RefreshIcon />} onClick={() => void loadChain(false)} disabled={chainLoading}>
                Releer estado actual (sin tocar la baseline)
              </Button>
            </Box>
            {chainError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                <AlertTitle>No se pudo releer BSC</AlertTitle>
                {chainError}
                <Box sx={{ mt: 1 }}>
                  <Button size="small" onClick={() => void loadChain(false)}>Reintentar</Button>
                </Box>
              </Alert>
            )}
            <Stack spacing={1.5}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                {checkChip(checks.nonceOk)}
                <Typography variant="body2">
                  nonce del Safe incrementado en +1
                  {baseline?.nonce !== null && baseline?.nonce !== undefined ? ` (baseline: ${baseline.nonce.toString()})` : ''}
                  {chainState?.nonce !== null && chainState?.nonce !== undefined ? ` (actual: ${chainState.nonce.toString()})` : ''}
                </Typography>
              </Stack>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                {checkChip(checks.proxyZero && baseline ? chainState?.usdcBalanceWei === 0n : null)}
                <Typography variant="body2">
                  balance USDC del proxy en 0
                  {chainState ? ` (actual: ${formatUnits(chainState.usdcBalanceWei, chainState.usdcDecimals)} USDC)` : ''}
                </Typography>
              </Stack>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                {checkChip(checks.destReceived)}
                <Typography variant="body2">
                  el destino recibió el monto completo
                  {baseline?.dest ? ` (destino baseline: ${baseline.dest})` : ' (sin baseline del destino: registrala en el paso 3)'}
                </Typography>
              </Stack>
            </Stack>
            <Divider sx={{ my: 2 }} />
            <Typography variant="body2" paragraph>
              Si el nonce no cambió, la corrida de ejecución no dejó cambio on-chain (pudo fallar o
              revertir en la cadena): esta relectura es la verdad final sobre lo ocurrido, más allá de
              cualquier mensaje de la terminal. Si el proxy no quedó en 0, la transferencia no se completó.
              Si el destino no recibió el monto, verificá dirección destino, token USDC de BSC
              ({CASE.bscUsdcToken}) y decimales (18 en BSC), y el estado de la transacción de
              ejecución en un explorador de BSC.
            </Typography>
            {checks.nonceOk && checks.proxyZero && checks.destReceived && (
              <Alert severity="success">
                <AlertTitle>Recuperación verificada on-chain</AlertTitle>
                Nonce +1, proxy en 0 USDC y destino acreditado por el monto completo.
              </Alert>
            )}
            {!baseline && (
              <Alert severity="info">
                Todavía no hay baseline: volvé al paso 2 y leé el estado antes de ejecutar para poder comparar.
              </Alert>
            )}
          </Box>
        )}

        <Divider sx={{ my: 3 }} />

        <Stack direction="row" spacing={2} justifyContent="space-between" alignItems="center">
          <Button variant="outlined" onClick={() => setActiveStep((s) => Math.max(0, s - 1))} disabled={activeStep === 0}>
            Anterior
          </Button>
          <Typography variant="caption" color="text.secondary">
            Paso {activeStep + 1} de {stepLabels.length}
            {activeStep === 2 && !canLeavePrepare ? ' — falta un destino válido (y nonce 0) para seguir' : ''}
          </Typography>
          {activeStep < stepLabels.length - 1 ? (
            <Button variant="contained" onClick={() => setActiveStep((s) => Math.min(stepLabels.length - 1, s + 1))} disabled={nextDisabled}>
              Siguiente paso
            </Button>
          ) : (
            <Chip color="success" label="Fin del wizard" />
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
