import { createRoot } from 'react-dom/client';
import type { IslandBridge } from '../../shared/island.js';
import { Island } from './Island.js';
import './island.css';

declare global { interface Window { luxyIsland: IslandBridge } }

const root = document.getElementById('root');
if (!root) throw new Error('Falta el contenedor de la isla.');
createRoot(root).render(<Island bridge={window.luxyIsland}/>);
