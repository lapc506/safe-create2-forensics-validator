import { useState } from 'react';
import {
  AppBar, Toolbar, Typography, Container, Tabs, Tab, Box, Alert,
} from '@mui/material';
import FindInPageIcon from '@mui/icons-material/FindInPage';
import CasePanel from './adapters/driving/ui/CasePanel';
import OnChainStatus from './adapters/driving/ui/OnChainStatus';
import Create2Panel from './adapters/driving/ui/Create2Panel';
import RecoveryPanel from './adapters/driving/ui/RecoveryPanel';

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

function TabPanel({ children, index, value }: TabPanelProps) {
  return (
    <div role="tabpanel" hidden={value !== index} id={`tab-${index}`}>
      {value === index && <Box sx={{ py: 3 }}>{children}</Box>}
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState(0);
  return (
    <Box sx={{ minHeight: '100vh' }}>
      <AppBar position="static" color="transparent" elevation={0}>
        <Toolbar>
          <FindInPageIcon sx={{ mr: 1.5, color: 'primary.main' }} />
          <Typography variant="h6" component="div" sx={{ fontWeight: 700 }}>
            Safe CREATE2 Forensics Validator
          </Typography>
          <Typography variant="caption" sx={{ ml: 2, opacity: 0.6, display: { xs: 'none', sm: 'block' } }}>
            Recuperación de fondos · BNB Smart Chain
          </Typography>
        </Toolbar>
        <Tabs
          value={tab}
          onChange={(_e, v) => setTab(v)}
          textColor="primary"
          indicatorColor="primary"
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab label="Caso" />
          <Tab label="Estado on-chain" />
          <Tab label="Verificación CREATE2" />
          <Tab label="Recuperación" />
        </Tabs>
      </AppBar>

      <Container maxWidth="lg">
        <Alert severity="info" sx={{ mt: 2 }}>
          Caso forense: recuperación de <b>471.05467258 USDC</b> de Juan Carlos Marín Fallas,
          atrapados en una cuenta Safe (proxy) aún no desplegada en BSC — derivada vía CREATE2
          desde World Chain.
        </Alert>
        <TabPanel value={tab} index={0}><CasePanel /></TabPanel>
        <TabPanel value={tab} index={1}><OnChainStatus /></TabPanel>
        <TabPanel value={tab} index={2}><Create2Panel /></TabPanel>
        <TabPanel value={tab} index={3}><RecoveryPanel /></TabPanel>
      </Container>

      <Box component="footer" sx={{ textAlign: 'center', py: 4, opacity: 0.5 }}>
        <Typography variant="caption">
          Demostración de validación forense — no es asesoría financiera ni legal.
        </Typography>
      </Box>
    </Box>
  );
}
