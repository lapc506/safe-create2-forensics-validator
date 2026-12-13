import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CssBaseline, ThemeProvider, createTheme } from '@mui/material';
import App from './App';
import { configureChainPort } from './ports/chain';
import { ethersChainPort } from './adapters/driven/chain/ethersChain';

// Composition root: wire the driven ethers adapter into the chain port
// before the driving UI renders.
configureChainPort(ethersChainPort);

const theme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#4f8cff' },
    secondary: { main: '#2dd4bf' },
    background: { default: '#0b0f1a', paper: '#111827' },
  },
  typography: {
    fontFamily: '"Inter", "Segoe UI", Roboto, sans-serif',
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <App />
    </ThemeProvider>
  </StrictMode>,
);
