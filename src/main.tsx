import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { removePublishingSecrets } from './utils/secretCleanup';

try {
  removePublishingSecrets(window.localStorage);
} catch {
  // Storage blocked: nothing was saved
}

createRoot(document.getElementById('root')!).render(<App />);
