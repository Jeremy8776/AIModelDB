import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
// The fonts of the Sketch and Retro themes, from the app itself. Read only when such a theme is on.
import '@fontsource/patrick-hand'
import '@fontsource/vt323'
import './i18n'; // Initialize i18n
import { migrateLocalStorageKeys } from './utils/migration';
import { isHostedBuild } from './utils/hosted';
import { installHostedNetworkGuard } from './utils/networkGuard';

// The hosted (GitHub Pages) build is offline: refuse every outbound request before the app starts.
if (isHostedBuild()) installHostedNetworkGuard();

// Run one-time migration from old key prefix (aiModelDBPro_) to new (aiModelDB_)
migrateLocalStorageKeys();

// Create and mount the React application
const rootElement = document.getElementById('root')!;
const root = ReactDOM.createRoot(rootElement);

root.render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);

console.log('[AI Model DB] Application mounted successfully');

