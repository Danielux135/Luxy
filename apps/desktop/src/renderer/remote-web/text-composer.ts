/** El borrador pertenece sólo a este campo y se envía una sola vez al confirmar. */
export function bindTextComposer(
  form: HTMLFormElement,
  field: HTMLTextAreaElement,
  submit: HTMLButtonElement,
  send: (text: string) => boolean,
  notice: (message: string) => void,
): (available: boolean) => void {
  let available = false;
  let composing = false;
  const availability = (value: boolean) => {
    const gained = value && !available;
    available = value;
    form.hidden = !value;
    field.disabled = !value;
    submit.disabled = !value;
    if (!value || gained) {
      composing = false;
      field.value = '';
    }
  };
  field.addEventListener('compositionstart', () => {
    composing = true;
  });
  field.addEventListener('compositionend', () => {
    composing = false;
    if (!available) field.value = '';
  });
  field.addEventListener('input', () => {
    if (!available) field.value = '';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!available) {
      field.value = '';
      return;
    }
    if (composing || !field.value.length) return;
    const text = field.value;
    field.value = '';
    const sent = text.length <= 4096 && send(text);
    notice(
      sent
        ? 'Texto enviado al host.'
        : 'El texto no se pudo enviar. Comprueba el estado de la sesión.',
    );
  });
  availability(false);
  return availability;
}
