import type { JSX } from 'react';
import { Field } from './primitives.js';

/** elegir del anuncio de la máquina conserva también los ids configurables */
export function ProviderSelect<T extends string>({
  providers,
  value,
  label = 'Proveedor',
  onChange,
}: {
  providers: readonly T[];
  value: string;
  label?: string;
  onChange: (provider: T) => void;
}): JSX.Element {
  return (
    <Field label={label}>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => {
          const selected = providers.find((item) => item === event.target.value);
          if (selected !== undefined) onChange(selected);
        }}
      >
        {value && !providers.some((item) => item === value) && (
          <option value={value} disabled>
            {value} · no disponible
          </option>
        )}
        {providers.map((provider) => (
          <option key={provider} value={provider}>
            {provider}
          </option>
        ))}
      </select>
    </Field>
  );
}
