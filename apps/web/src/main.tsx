import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {AppUpdateBanner} from './components/pwa/AppUpdateBanner';
import {registerServiceWorker} from './lib/appUpdate';
import {initPwaInstall} from './lib/pwaInstall';
import './index.css';

initPwaInstall();
registerServiceWorker();

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <AppUpdateBanner />
  </>,
);
