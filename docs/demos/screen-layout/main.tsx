import { createRoot } from 'react-dom/client';
import { roster, sets } from '../../../components/character-select/demo/game.ts';
import { CharacterSelect } from '../../../components/character-select/ui.ts';
import { newHistory } from '../../../components/engine-core/index.ts';
import { CONTENT, COUNTER, RULES, type Counter } from '../../../components/engine-core/fake/counter.ts';
import { makeSaves } from '../../../components/saves/index.ts';
import { SavesScreen } from '../../../components/saves/ui.ts';
import { MainMenu, SetupForm } from '../../../components/screens/ui.ts';
import { createSettingsStore, type SettingsSchema } from '../../../components/settings/index.ts';
import { SettingsScreen } from '../../../components/settings/ui.ts';
import '../../../components/character-select/looks/layout.css';
import '../../../components/screens/looks/menu-setup.css';
import './layout.css';

const query = new URLSearchParams(location.search);
const tuned = query.get('layout') === 'wide';
const phone = query.get('phone') === '1';
const noop = () => undefined;

const schema = {
  storageKey: 'layout-demo.settings',
  sections: [
    { id: 'play', title: 'Play', settings: [{ kind: 'toggle', key: 'hints', label: 'Show hints', default: true }] },
    { id: 'display', title: 'Display', settings: [{ kind: 'choice', key: 'size', label: 'Size', default: 'wide',
      options: [{ value: 'wide', label: 'Wide' }, { value: 'compact', label: 'Compact' }] }] },
  ],
} as const satisfies SettingsSchema;

const settings = createSettingsStore(schema);
const history = newHistory<Counter>({ seed: 'layout' }, RULES);
const saves = makeSaves({ game: COUNTER, content: CONTENT, database: 'layout-demo.saves', filePrefix: 'layout' });
await saves.writeAutosave(history, 'Autosave');
if ((await saves.listNamed()).length === 0) await saves.saveNamed('Checkpoint', history);

const characters = <CharacterSelect roster={roster.slice(0, 4)} sets={sets} perPage={3} phone={phone}
  modes={[{ id: 'play', label: 'Play', opponents: false, note: 'Solo play' }]} onBegin={noop} />;
const root = document.getElementById('root');
if (root) createRoot(root).render(
  <>
    <nav aria-label="Layout demo">
      <a href={phone ? '?phone=1' : '?'} aria-current={!tuned ? 'page' : undefined}>Defaults</a>{' · '}
      <a href={phone ? '?layout=wide&phone=1' : '?layout=wide'} aria-current={tuned ? 'page' : undefined}>Layout variables</a>
    </nav>
    <div className={tuned ? 'layout-demo' : undefined}>
      <section className="example">
        <h2>Menu and setup</h2>
        <MainMenu entries={[{ id: 'play', label: 'New game' }, { id: 'resume', label: 'Resume' }]} onSelect={noop} />
        <SetupForm spec={{
          scenarios: [{ value: 'day', label: 'Day' }, { value: 'night', label: 'Night' }],
          difficulties: [{ value: 'standard', label: 'Standard' }],
        }} onStart={noop} />
      </section>
      <section className="example">
        <h2>Settings</h2>
        <SettingsScreen schema={schema} store={settings} />
      </section>
      <section className="example">
        <h2>Saves</h2>
        <SavesScreen saves={saves} history={history} savedLine={false}
          summary={(state) => `Counter ${String(state.counter)}`} onLoad={noop} />
      </section>
      <section aria-label="Character select">
        {characters}
      </section>
    </div>
  </>,
);
