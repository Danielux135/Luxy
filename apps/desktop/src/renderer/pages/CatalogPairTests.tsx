import { useId, useRef, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';
import { useModelCatalog } from '../provider-catalog.js';
import { StudioDialog } from '../ui/StudioDialog.js';
import { ButterflyPerch } from '../butterfly/ButterflyPerch.js';
import type { CatalogEvaluationPair } from '../catalog-evaluation-pair.js';
import { LaboratoryPage } from './Laboratory.js';

function PairWorkbench({
  pair,
  close,
}: {
  pair: CatalogEvaluationPair;
  close: () => void;
}): JSX.Element {
  const { summary } = useModelCatalog();
  const title = useId();
  const back = useRef<HTMLButtonElement>(null);
  return (
    <StudioDialog
      className="catalog-pair-dialog"
      inlinePerch
      labelledBy={title}
      initialFocus={back}
      onCancel={close}
    >
      <header className="catalog-pair-heading">
        <div>
          <div className="butterfly-heading"><h2 id={title}>Pruebas comparativas</h2>
            <ButterflyPerch place="dialog" scene={title}/></div>
          <p>
            <strong>{pair.names[0]}</strong> y <strong>{pair.names[1]}</strong> ·{' '}
            {pair.origin.displayName}
          </p>
        </div>
        <button ref={back} type="button" className="btn" onClick={close}>
          Volver a las fichas
        </button>
      </header>
      <LaboratoryPage summary={summary} fixedPair={pair} />
    </StudioDialog>
  );
}

export function CatalogPairTests({ pair }: { pair: CatalogEvaluationPair }): JSX.Element {
  const [open, setOpen] = useState(false);
  return (
    <div className="catalog-pair-tests">
      <button
        type="button"
        className="btn btn--primary"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Probar estos dos modelos
      </button>
      <p>
        Ejecuta la misma prueba con ambos o consulta sus resultados guardados. Abrir no consume
        tokens.
      </p>
      {open &&
        createPortal(<PairWorkbench pair={pair} close={() => setOpen(false)} />, document.body)}
    </div>
  );
}
