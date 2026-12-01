// ventana oculta con recibos ficticios; no abre Studio, su agente ni el perfil habitual.
import { verifyRenderer } from '../isolated-renderer.mjs';
verifyRenderer(import.meta.dirname, 'phrase-', 'verifySources');