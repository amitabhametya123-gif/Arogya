import React from 'react';
import ReactDOM from 'react-dom/client';
import './i18n/index.js';
import './styles/global.css';
import { App } from './app/App.js';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Register PWA service worker on HTTPS or localhost
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Ignore registration failures (e.g. non-secure origins)
    });
  });
}
