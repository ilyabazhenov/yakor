import { createRoot } from 'react-dom/client';
import '@fontsource-variable/golos-text';
import '@fontsource-variable/jetbrains-mono';
import './kit/tokens.css';
import './kit/base.css';
import './kit/controls.css';
import './kit/nav.css';
import './kit/dialog.css';
import './yakor.css';
import { setLang, tag } from '../i18n/index.ts';
import { App } from './App';
import { Tray } from './Tray';

setLang(window.yakor.lang);
document.documentElement.lang = tag();
createRoot(document.getElementById('root')!).render(location.hash === '#tray' ? <Tray /> : <App />);
