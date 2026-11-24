import { describe, expect, it, vi } from 'vitest';
import { bindTextComposer } from './text-composer.js';

function fixture() {
  const form = Object.assign(new EventTarget(), { hidden: false });
  const field = Object.assign(new EventTarget(), { value: 'restaurado', disabled: false });
  const button = { disabled: false };
  const send = vi.fn((_text: string) => true);
  const notice = vi.fn();
  const available = bindTextComposer(
    form as unknown as HTMLFormElement,
    field as unknown as HTMLTextAreaElement,
    button as HTMLButtonElement,
    send,
    notice,
  );
  const submit = () => form.dispatchEvent(new Event('submit', { cancelable: true }));
  return { form, field, button, send, notice, available, submit };
}

describe('texto confirmado para el host', () => {
  it('elimina valores restaurados y sólo habilita el campo con control', () => {
    const { available, field, form, button, send, submit } = fixture();
    expect([form.hidden, field.disabled, button.disabled, field.value]).toEqual([
      true,
      true,
      true,
      '',
    ]);
    field.value = 'no autorizado';
    submit();
    expect(send).not.toHaveBeenCalled();
    expect(field.value).toBe('');
    field.value = 'composición retrasada';
    field.dispatchEvent(new Event('input'));
    expect(field.value).toBe('');
    available(true);
    field.value = 'borrador';
    available(false);
    submit();
    expect(field.value).toBe('');
    expect(send).not.toHaveBeenCalled();
  });
  it('espera la composición y el envío explícito; no duplica ni registra contenido', () => {
    const { field, form, send, notice, available, submit } = fixture();
    available(true);
    field.dispatchEvent(new Event('compositionstart'));
    field.value = 'pen';
    field.dispatchEvent(new Event('input'));
    submit();
    expect(send).not.toHaveBeenCalled();
    field.value = '  漢🙂\n@€  ';
    field.dispatchEvent(new Event('compositionend'));
    form.dispatchEvent(new Event('input'));
    expect(send).not.toHaveBeenCalled();
    expect(submit()).toBe(false);
    submit();
    expect(send.mock.calls).toEqual([['  漢🙂\n@€  ']]);
    expect(field.value).toBe('');
    expect(notice.mock.calls.flat().join(' ')).not.toContain('漢');
  });
  it('descarta un intento fallido, un borrador largo y la composición al perder permiso', () => {
    const { field, send, notice, available, submit } = fixture();
    available(true);
    send.mockReturnValue(false);
    field.value = 'privado';
    submit();
    expect(field.value).toBe('');
    expect(notice).toHaveBeenCalledWith(expect.stringContaining('no se pudo'));
    field.value = 'x'.repeat(4097);
    submit();
    expect(send).toHaveBeenCalledTimes(1);
    field.dispatchEvent(new Event('compositionstart'));
    field.value = 'sin confirmar';
    available(false);
    field.dispatchEvent(new Event('compositionend'));
    available(true);
    submit();
    expect(field.value).toBe('');
    expect(send).toHaveBeenCalledTimes(1);
  });
});
