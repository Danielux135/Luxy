import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { MAX_PROMPT_LENGTH, STUDIO_CHAT_FRAME, composeVaultPrompt } from '@luxy/shared';
import { FormattedResponse } from '../../src/renderer/formatted-response.js';
import { StudioSavedSources } from '../../src/renderer/pages/StudioSavedSources.js';
import { PrivateReceiptEntry } from '../../src/renderer/pages/vault/PrivatePromptSources.js';
import { privatePromptReceipt } from '../../src/shared/private-prompt-receipt.js';
import { composeConversationPrompt } from '../../src/renderer/conversation.js';
import { saveStudioReceipt } from '../../src/renderer/studio-source-receipt.js';
import { workspaceJob } from '../../src/renderer/workspace-job.fixture.js';

function requireValue<T>(value: T | null | undefined, label: string): T {
  if (value == null || value === false) throw Error(label);
  return value;
}
const root = createRoot(requireValue(document.getElementById('root'), 'Sin contenedor'));
const text = 'Primera frase. La tinta es azul cobalto. Otra sin evidencia.';
const id = '11111111-1111-4111-8111-111111111111';
const wait = () => new Promise<void>((done) => setTimeout(done, 20));

async function pointAt(word: string) {
  const body = requireValue(document.querySelector('.ps-pointable p'), 'Respuesta no interactiva');
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node && !node.textContent?.includes(word)) node = walker.nextNode();
  const found = requireValue(node, 'Sin palabra');
  const start = found.textContent?.indexOf(word) ?? -1;
  const range = document.createRange(); range.setStart(found, start); range.setEnd(found, start + 1);
  const rect = range.getBoundingClientRect();
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
  requireValue(document.elementFromPoint(x, y), 'Fuera de la ventana').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
  for (let i = 0; i < 60 && !document.querySelector('.ps-layer-list'); i++) await wait();
  const dialog = requireValue(document.querySelector<HTMLDialogElement>('dialog[open]'), 'No abrió el inspector');
  requireValue(dialog.querySelector<HTMLInputElement>('input')?.value === 'La tinta es azul cobalto.', 'No eligió la frase correcta');
  requireValue(dialog.querySelector('mark')?.textContent === 'La tinta es azul cobalto.', 'No marcó la fuente');
  return dialog;
}

Object.assign(window, { async verifySources() {
  const plan = composeConversationPrompt([], 'La tinta es azul cobalto.');
  const job = { ...workspaceJob(), id, prompt: plan.prompt, resultSummary: text, metadata: { studioFrame: STUDIO_CHAT_FRAME.revision } };
  requireValue(await saveStudioReceipt(job, plan), 'Índice no disponible');
  flushSync(() => root.render(<StudioSavedSources job={job} joined={false}><FormattedResponse text={text.replace('azul', '**azul**')} /></StudioSavedSources>));
  const dialog = await pointAt('azul');
  requireValue(dialog.querySelector('h3')?.textContent === 'Tu mensaje' && dialog.textContent?.includes(String(MAX_PROMPT_LENGTH)), 'Fuente o límite de Studio');
  requireValue(dialog.textContent?.includes('Instrucciones del agente'), 'Faltan las instrucciones confirmadas');
  const selector = requireValue(dialog.querySelector('details'), 'Falta el selector por teclado'); selector.open = true;
  await wait();
  const field = requireValue(selector.querySelector('textarea'), 'Falta la respuesta'); field.setSelectionRange(text.indexOf('Otra'),text.indexOf('Otra'));
  requireValue(selector.querySelector('button'), 'Falta contrastar').click(); await wait();
  requireValue(dialog.textContent?.includes('Sin coincidencia de la frase completa.'), 'Frase sin evidencia');
  requireValue(dialog.querySelector<HTMLButtonElement>('.ps-close'), 'Cerrar').click(); await wait();
  requireValue(document.activeElement?.textContent?.includes('¿Cómo sabe esto?'), 'No devolvió el foco');
  const receipt = privatePromptReceipt(id, 11, composeVaultPrompt({ message: '¿Qué recuerdas?', memory: null,
    turns: [{ sequence: 8, role: 'user', text: 'La tinta es azul cobalto.' }] }));
  flushSync(() => root.render(<PrivateReceiptEntry receipt={receipt} response={text} />));
  const privateDialog = await pointAt('cobalto');
  requireValue(privateDialog.querySelector('h3')?.textContent === 'Mensaje del historial 8', 'Atribución privada');
  flushSync(() => root.unmount());
  requireValue(document.querySelector('dialog') === null && !document.body.textContent?.includes('cobalto'), 'Quedó texto privado al retirar el lector');
  return 'Studio y Privado: clic sobre texto con formato, evidencia, teclado, foco y retirada del recibo verificados.';
} });