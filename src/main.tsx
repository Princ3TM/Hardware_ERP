import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { PRACTICE, startPractice } from './lib/db';
import { watchTyping } from './lib/typing';
import { HardwareLoader } from './components/HardwareLoader';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-600.css';
import './index.css';

watchTyping();
const Start = () => {
  const [ready, setReady] = useState(!PRACTICE); const [say, setSay] = useState('Opening BuildForge'); const [bad, setBad] = useState('');
  useEffect(() => { if (PRACTICE) startPractice(setSay).then(() => setReady(true)).catch((e) => setBad((e as Error).message || 'The practice company could not start')); else if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js').catch(() => 0); }, []);
  return ready ? <App /> : <div className="gate">{bad ? <div className="gate-card"><h1>BuildForge could not open</h1><p>{bad}</p><button className="btn btn-primary" onClick={() => location.reload()}>Try again</button></div> : <HardwareLoader label={say} />}</div>;
};
createRoot(document.getElementById('root')!).render(PRACTICE ? <Start /> : <StrictMode><Start /></StrictMode>);
