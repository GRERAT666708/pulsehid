import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@pulsehid/web-ui';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
