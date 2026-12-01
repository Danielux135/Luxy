import { useEffect, useRef, type JSX, type ReactNode, type RefObject } from 'react';

/** el dialog nativo contiene el tabulador y al cerrarse devuelve el foco al elemento de origen */
export function StudioDialog({ className, labelledBy, describedBy, initialFocus, onCancel, children }: {
  className: string;
  labelledBy: string;
  describedBy?: string;
  initialFocus: RefObject<HTMLElement | null>;
  onCancel: () => void;
  children: ReactNode;
}): JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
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
    </dialog>
  );
}
