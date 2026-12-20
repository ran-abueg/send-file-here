import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import { App } from './App';
import './styles.css';

const TrialApp = React.lazy(() => import('./trial/TrialApp'));
const app = import.meta.env.MODE === 'trial'
  ? <React.Suspense fallback={<main className="trial-loading" role="status">Opening the print counter…</main>}><TrialApp /></React.Suspense>
  : <App />;
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>{app}</React.StrictMode>);
