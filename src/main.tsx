import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import App from './App';
import { TvView } from './tv/TvView';
import { isTvWindow } from './tv/tv';
import { prepareSpeech } from './live/speech';
import { SourceWindow, isSourceWindow } from './sources/SourceViewer';

prepareSpeech();
import '@fontsource/alegreya/latin-400.css';
import '@fontsource/alegreya/latin-400-italic.css';
import '@fontsource/alegreya/latin-700.css';
import '@fontsource/alegreya-sc/latin-500.css';
import '@fontsource/alegreya-sc/latin-700.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/cinzel/latin-500.css';
import '@fontsource/cinzel/latin-700.css';
import './styles.css';
import './theme.css';

if (navigator.storage?.persist) navigator.storage.persist().catch(() => undefined);

function Root() {
  const [tv, setTv] = useState(isTvWindow());
  const [book] = useState(isSourceWindow());
  useEffect(() => { const f = () => setTv(isTvWindow()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  if (book) return <SourceWindow />;
  return tv ? <TvView /> : <App />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
