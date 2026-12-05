import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { newHistory } from '../../engine-core/index.ts';
import { CONTENT, COUNTER, RULES, type Counter } from '../../engine-core/fake/counter.ts';
import { makeSaves } from '../index.ts';
import { SavesScreen } from '../ui.ts';

const history = newHistory<Counter>({ seed: 'demo' }, RULES);
const saves = makeSaves({ game: COUNTER, content: CONTENT, database: 'saves-screen-demo', filePrefix: 'counter' });
await saves.writeAutosave(history, 'Autosave');
if ((await saves.listNamed()).length === 0) await saves.saveNamed('Checkpoint', history);

export function Demo() {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      <SavesScreen saves={saves} history={history} named={false}
        summary={(state) => `Counter ${String(state.counter)}`}
        onLoad={() => { setLoaded(true); }}
        renderImport={(open, label) => <button className="kit-sav-btn" type="button" onClick={open}>{label}</button>} />
      {loaded && <p role="status">Loaded the autosave.</p>}
    </>
  );
}

const root = document.getElementById('root');
if (root !== null) createRoot(root).render(<Demo />);
