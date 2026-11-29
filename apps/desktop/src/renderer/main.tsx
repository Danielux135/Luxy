import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initializeAppearance } from './appearance.js';
import { App } from './App.js';
import { AppBoundary } from './ui/ErrorBoundary.js';
import './styles.css';
import './pages/conversations.css';
import './pages/workspace-pages.css';
import './flow-window.css';
import './desk-tools.css';

initializeAppearance();
const container = document.getElementById('root');
if (container === null) throw new Error('falta el contenedor #root');

// la barrera va DENTRO de StrictMode y envuelve a App entera: sin ella,
// cualquier excepcion en cualquier render desmonta el arbol y deja la ventana
// en blanco, que es lo que paso el 2026-09-15
createRoot(container).render(
  <StrictMode>
    <AppBoundary>
      <App />
    </AppBoundary>
  </StrictMode>,
);
