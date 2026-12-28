import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ThemeProvider } from './context/ThemeContext';
import './index.css';

import { normalizePath } from './lib/router';

const rootEl = document.getElementById('root') as HTMLElement;
const renderedRoute = rootEl.dataset.route;
const currentRoute = normalizePath(window.location.pathname);

const tree = (
  <React.StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </React.StrictMode>
);

if (rootEl.hasChildNodes() && renderedRoute === currentRoute) {
  ReactDOM.hydrateRoot(rootEl, tree);
} else {
  ReactDOM.createRoot(rootEl).render(tree);
}
