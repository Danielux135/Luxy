import { useContext, useEffect, useRef, type JSX, type ReactNode, type RefObject } from 'react';
import { ButterflyPerch, PerchRegistry } from '../butterfly/ButterflyPerch.js';

/** el dialog nativo contiene el tabulador y al cerrarse devuelve el foco al elemento de origen */
export function StudioDialog({ className, labelledBy, describedBy, initialFocus, onCancel, children, inlinePerch = false }: {
  className: string;
  labelledBy: string;
  describedBy?: string;
  initialFocus: RefObject<HTMLElement | null>;
  onCancel: () => void;
  children: ReactNode;
  inlinePerch?: boolean;
}): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  const mascot = useContext(PerchRegistry);
  useEffect(() => {
    if (!mascot) return;
    const title = document.getElementById(labelledBy);
    if (!title || !ref.current?.contains(title)) return;
    if (!inlinePerch) title.classList.add('butterfly-dialog-heading');
    const header = title.closest('header') ?? title;
    header.classList.add('butterfly-dialog-bar');
    return () => {
      title.classList.remove('butterfly-dialog-heading');
      header.classList.remove('butterfly-dialog-bar');
    };
  }, [labelledBy, mascot, inlinePerch]);
  useEffect(() => {
    const dialog = ref.current;
    const origin = document.activeElement;
    dialog?.showModal();
    initialFocus.current?.focus();
    return () => {
      dialog?.close();
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true });
    };
  }, [initialFocus]);
  return (
    <dialog className={className} ref={ref} aria-labelledby={labelledBy} aria-describedby={describedBy}
      onCancel={(event) => {
        event.preventDefault();
        // en una confirmación anidada, Escape sólo devuelve al diálogo que la abrió.
        event.stopPropagation();
        onCancel();
      }}>
      {children}
      {mascot && !inlinePerch && <ButterflyPerch place="dialog" scene={labelledBy}/>}
    </dialog>
  );
}
