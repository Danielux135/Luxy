import { fromBase64Url, verifyLocalCutReceipt, type LocalCutReceipt } from '@luxy/remote-crypto';
import type { Pairing } from './store.js';

const inputStatus: Record<LocalCutReceipt['input'], string> = {
  no_control: 'Sesión sin control de entrada.',
  clear: 'El host registró la entrada liberada.',
  pending: 'Quedaba entrada pendiente de liberar.',
  unknown: 'El host no pudo confirmar la liberación de la entrada.',
};
const limit = 2048;

export function bindReceiptCheck(
  input: HTMLTextAreaElement,
  check: HTMLButtonElement,
  output: HTMLElement,
  getPair: () => Pairing | null,
): (sessionId: string) => void {
  let lastSessionId: string | null = null;
  input.maxLength = limit;
  input.oninput = () => {
    output.textContent = '';
  };
  check.onclick = () => {
    const pair = getPair();
    output.textContent = 'No se ha podido verificar el comprobante con los datos de este visor.';
    if (!pair || input.value.length > limit) return;
    try {
      const receipt = verifyLocalCutReceipt(JSON.parse(input.value), {
        hostId: pair.hostId,
        peerId: pair.deviceId,
        hostKey: fromBase64Url(pair.hostKey),
        sessionId: lastSessionId,
      });
      if (!receipt) return;
      const scope =
        lastSessionId === null
          ? 'Comprobante histórico de corte local firmado por el host. Esta pestaña no conserva una sesión con la que compararlo.'
          : 'Corte local verificado para la última sesión solicitada en esta pestaña.';
      output.textContent = [
        scope,
        'Fecha del host: ' + new Date(receipt.at).toLocaleString('es-ES') + '.',
        inputStatus[receipt.input],
        receipt.capture === 'closed'
          ? 'El host cerró la captura.'
          : 'Cierre de captura sin confirmar.',
      ].join(' ');
    } catch {
      /* JSON o clave local inválidos. Se conserva el resultado de rechazo. */
    }
  };
  return (sessionId) => {
    lastSessionId = sessionId;
    input.value = '';
    output.textContent = '';
  };
}
