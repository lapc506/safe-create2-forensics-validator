import { useState } from 'react';
import {
  Card, CardContent, CardHeader, Stepper, Step, StepLabel, Grid, TextField, Button,
  Box, Typography, Alert, AlertTitle, Chip, Stack, Divider, Paper,
} from '@mui/material';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import { CASE } from '../case';

const steps = [
  'Desplegar Safe proxy en la dirección CREATE2 exacta',
  'Verificar ownership y threshold del Safe',
  'Preparar execTransaction para transferir USDC',
  'Firmar y ejecutar (vía owner EOA)',
];

export default function RecoveryPanel() {
  const [dest, setDest] = useState('');
  const [activeStep, setActiveStep] = useState(0);
  const [started, setStarted] = useState(false);

  const validDest = /^0x[a-fA-F0-9]{40}$/.test(dest.trim());

  const handleNext = () => {
    setStarted(true);
    setActiveStep((s) => Math.min(s + 1, steps.length));
  };

  return (
    <Grid container spacing={3}>
      <Grid item xs={12}>
        <Card>
          <CardHeader
            title="Demostración de recuperación de fondos"
            subheader="Simulación lógica del flujo (sin broadcast real en mainnet)"
          />
          <CardContent>
            <Stepper activeStep={activeStep} alternativeLabel orientation="horizontal">
              {steps.map((label) => (
                <Step key={label}><StepLabel>{label}</StepLabel></Step>
              ))}
            </Stepper>

            <Box sx={{ mt: 3 }}>
              {activeStep === 0 && (
                <Alert severity="info">
                  <AlertTitle>Paso 1 — Desplegar el proxy</AlertTitle>
                  Usando <b>SafeProxyFactory.createProxyWithNonce</b> (permissionless en BSC) con el mismo
                  singleton, initializer y <code>saltNonce = {CASE.saltNonce}</code>, el proxy se despliega
                  exactamente en la dirección <b>{CASE.expectedProxy}</b>. Como la dirección coincide con la que
                  ya tiene los fondos, el Safe «hereda» el saldo de USDC de forma inmediata.
                </Alert>
              )}
              {activeStep === 1 && (
                <Alert severity="info">
                  <AlertTitle>Paso 2 — Verificar Safe</AlertTitle>
                  Tras desplegar <code>VERSION() == "1.3.0"</code>, <code>getOwners()</code> devuelve
                  <b> {CASE.ownerEoa}</b> y <code>getThreshold() == 1</code>. Solo el owner puede ejecutar
                  transacciones.
                </Alert>
              )}
              {activeStep === 2 && (
                <Alert severity="info">
                  <AlertTitle>Paso 3 — Preparar transferencia</AlertTitle>
                  Se construye <code>execTransaction(to, value, data, operation, …)</code> con{' '}
                  <code>to = token USDC</code>, <code>data = transfer(destino, balance)</code> y{' '}
                  <code>operation = 0</code> (call). El Safe cobra el saldo y lo envía al destino.
                </Alert>
              )}
              {activeStep === 3 && (
                <Alert severity="success">
                  <AlertTitle>Paso 4 — Firmar y ejecutar</AlertTitle>
                  El owner firma el hash EIP-712 del Safe (signature <code>v=1</code> pre-validada) y ejecuta{' '}
                  <code>execTransaction</code>. El proxy queda con <b>0 USDC</b> y el destino recibe los{' '}
                  <b>471.05467258 USDC</b>.
                </Alert>
              )}
              {activeStep >= steps.length && <Alert severity="success">Flujo completado.</Alert>}
            </Box>

            <Divider sx={{ my: 3 }} />

            <Grid container spacing={2} alignItems="flex-end">
              <Grid item xs={12} sm={8}>
                <TextField
                  fullWidth
                  label="Dirección destino de los fondos"
                  placeholder="0x…"
                  value={dest}
                  onChange={(e) => setDest(e.target.value)}
                  error={started && dest.trim() !== '' && !validDest}
                  helperText={started && dest.trim() !== '' && !validDest ? 'Dirección no válida' : ' '}
                  slotProps={{ input: { sx: { fontFamily: 'monospace' } } }}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <Button
                  variant="contained"
                  size="large"
                  fullWidth
                  startIcon={<RocketLaunchIcon />}
                  onClick={handleNext}
                  disabled={activeStep >= steps.length || (started && !validDest)}
                >
                  {activeStep >= steps.length ? 'Completado' : 'Siguiente paso'}
                </Button>
              </Grid>
            </Grid>

            {started && validDest && (
              <Paper variant="outlined" sx={{ mt: 2, p: 2 }}>
                <Typography variant="subtitle2" gutterBottom>Resumen de la transacción de recuperación</Typography>
                <Stack spacing={0.5}>
                  <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                    to: <b>{CASE.bscUsdcToken}</b>
                  </Typography>
                  <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                    data: <b>transfer({dest}, 471.05467258 USDC)</b>
                  </Typography>
                  <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                    ejecutado por: <b>{CASE.ownerEoa}</b> (threshold 1)
                  </Typography>
                  <Chip size="small" color="success" label="Recuperación de fondos lista para firmar" sx={{ width: 'fit-content', mt: 1 }} />
                </Stack>
              </Paper>
            )}
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}
