import { useLayoutEffect, useRef, type JSX } from 'react';

/** la marca sigue al control incluso cuando los rótulos saltan a una segunda fila */
export function ChoiceRail<T extends string>({ label, options, value, change }: {
  label: string; options: readonly { id: T; label: string }[]; value: T; change: (id: T) => void;
}): JSX.Element {
  const bar = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = bar.current;
    const indicator = mark.current;
    const active = root?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!root || !indicator || !active) return;
    const measure = (): void => {
      indicator.style.transform = `translate(${active.offsetLeft}px,${active.offsetTop + active.offsetHeight - 2}px) scaleX(${active.offsetWidth})`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(active);
    return () => observer.disconnect();
  }, [value]);
  return <div className="choice-rail" ref={bar} role="group" aria-label={label}>
    {options.map((option) => <button type="button" aria-pressed={option.id === value}
      key={option.id} onClick={() => change(option.id)}>{option.label}</button>)}
    <span className="choice-rail__mark" aria-hidden="true" ref={mark}/>
  </div>;
}
