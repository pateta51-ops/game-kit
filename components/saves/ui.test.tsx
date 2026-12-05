import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createGame, newHistory, recordAction, type History } from '../engine-core/index.ts';
import { CONTENT, COUNTER, randomAnswer, RULES, type Counter } from '../engine-core/fake/counter.ts';
import { makeSaves } from './index.ts';
import { SavesScreen } from './ui.ts';
import { createElement, useId } from 'react';
import { renderToString } from 'react-dom/server';

let db = 0;
const mk = () => makeSaves<Counter>({ game: COUNTER, content: CONTENT, database: `ui-saves-${String(db++)}`, filePrefix: 'neutral' });

function played(seed: string, n: number): History<Counter> {
  let h = newHistory<Counter>({ seed }, RULES);
  let state = createGame(COUNTER, { seed }, RULES, CONTENT).state;
  for (let i = 0; i < n; i++) {
    const r = recordAction(COUNTER, h, randomAnswer(state, seed), CONTENT);
    h = r.history;
    state = r.state as typeof state;
  }
  return h;
}

const summary = (s: { counter: number }) => `Counter ${String(s.counter)}`;

function IdButton({ label }: { label: string }) {
  return <button type="button" id={useId()}>{label}</button>;
}

describe('SavesScreen', () => {
  it('K855: defaults to the current list, named-save form and list, and file import', async () => {
    const saves = mk();
    await saves.writeAutosave(played('a', 1), 'Autosave');
    await saves.saveNamed('Checkpoint', played('a', 2));
    const { container } = render(<SavesScreen saves={saves} history={null} summary={summary} onLoad={vi.fn()} />);
    await screen.findByText('Checkpoint');
    const sections = [...container.querySelectorAll('.kit-sav-section')];
    expect(sections.map((section) => [...section.children].map((child) => child.tagName))).toEqual([
      ['H2', 'P', 'UL', 'H2', 'FORM', 'P'], ['H2', 'UL', 'H2', 'P', 'INPUT'],
    ]);
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Current game', 'Save the game you are playing', 'Saved games', 'Import',
    ]);
    expect(screen.getAllByRole('list').map((list) => list.querySelector('b')?.textContent)).toEqual(['Autosave', 'Checkpoint']);
    expect(screen.getByTestId('save-import')).toBeVisible();
  });

  it('K855: default server markup keeps the custom button and import IDs', () => {
    const html = renderToString(
      <SavesScreen saves={mk()} history={null} summary={summary} onLoad={vi.fn()}
        renderButton={({ label }) => <IdButton label={label} />}
        renderImport={(_open, label) => <IdButton label={label} />} />,
    );
    expect(html).toMatchInlineSnapshot(`"<div data-part="saves" class="kit-sav "><section class="kit-sav-section"><h2>Current game</h2><p class="kit-sav-muted">Saved by itself after every action.</p><ul class="kit-sav-list"><li class="kit-sav-muted" data-testid="no-autosave">No game is saved.</li></ul><h2>Save the game you are playing</h2><form class="kit-sav-form"><input type="text" placeholder="A name for this save" aria-label="A name for this save" data-testid="save-name" value=""/><button type="button" id="_R_2l_">Save</button></form><p class="kit-sav-muted">Start or continue a game to save it here.</p></section><section class="kit-sav-section"><h2>Saved games</h2><ul class="kit-sav-list"><li class="kit-sav-muted">No named saves yet.</li></ul><h2>Import</h2><p class="kit-sav-muted">A save file exported from this game (JSON).</p><button type="button" id="_R_m_">Import</button><input hidden="" type="file" accept="application/json,.json" aria-label="Import" data-testid="save-import"/></section></div>"`);
  });

  it('K855: named=false removes the named-save UI and keeps the current list and import slot', async () => {
    const saves = mk();
    await saves.writeAutosave(played('a', 1), 'Autosave');
    await saves.saveNamed('Checkpoint', played('a', 2));
    const { container } = render(
      <SavesScreen saves={saves} history={null} named={false} summary={summary} onLoad={vi.fn()}
        renderImport={(open, label) => <button type="button" onClick={open}>{label}</button>} />,
    );
    await screen.findByText('Autosave');
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Current game', 'Import']);
    expect(container.querySelector('form')).toBeNull();
    expect(screen.queryByText('Start or continue a game to save it here.')).toBeNull();
    expect(screen.queryByText('Checkpoint')).toBeNull();
    expect(within(screen.getByRole('list')).getByText('Autosave')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Import' })).toBeVisible();
  });

  it.each([
    { fails: false, message: 'Saved.' },
    { fails: true, message: 'This game could not be saved.' },
  ])('K855: named=false hides "$message" and keeps load and import feedback', async ({ fails, message }) => {
    const saves = mk();
    const history = played('a', 1);
    await saves.writeAutosave(history, 'Autosave');
    if (fails) vi.spyOn(saves, 'saveNamed').mockRejectedValueOnce(new Error('Save failed'));
    const props = { saves, history, summary, onLoad: () => 'Could not load.' };
    const { rerender } = render(<SavesScreen {...props} />);
    await screen.findByRole('button', { name: 'Continue' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent(message);

    rerender(<SavesScreen {...props} named={false} />);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('status')).toHaveTextContent('Could not load.');

    const text = saves.exportText({ name: 'Checkpoint', save: saves.saveOf(history) });
    const file = new File([text], 'checkpoint.json', { type: 'application/json' });
    fireEvent.change(screen.getByTestId('save-import'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Imported.'));
  });

  it.each([
    ['load', true], ['load', false], ['import', true], ['import', false],
  ] as const)('K855: named=false keeps %s feedback after a pending save settles (failure: %s)', async (feedback, fails) => {
    const saves = mk();
    const history = played('a', 1);
    await saves.writeAutosave(history, 'Autosave');
    let finish!: () => void;
    const pending = new Promise<string>((resolve, reject) => {
      finish = () => {
        if (fails) reject(new Error('Save failed'));
        else resolve('checkpoint');
      };
    });
    const saveNamed = vi.spyOn(saves, 'saveNamed').mockReturnValueOnce(pending);
    const props = { saves, history, summary, onLoad: () => 'Could not load.' };
    const { rerender } = render(<SavesScreen {...props} />);
    await screen.findByRole('button', { name: 'Continue' });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(saveNamed).toHaveBeenCalledOnce();

    rerender(<SavesScreen {...props} named={false} />);
    if (feedback === 'load') {
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    } else {
      const text = saves.exportText({ name: 'Checkpoint', save: saves.saveOf(history) });
      const file = new File([text], 'checkpoint.json', { type: 'application/json' });
      fireEvent.change(screen.getByTestId('save-import'), { target: { files: [file] } });
    }
    const message = feedback === 'load' ? 'Could not load.' : 'Imported.';
    expect(await screen.findByRole('status')).toHaveTextContent(message);

    await act(async () => {
      finish();
      await pending.catch(() => undefined);
    });
    expect(screen.getByRole('status')).toHaveTextContent(message);
  });

  it('K855: named=false keeps Continue and the import slot in keyboard order', async () => {
    const saves = mk();
    await saves.writeAutosave(played('a', 1), 'Autosave');
    const { container } = render(
      <SavesScreen saves={saves} history={null} named={false} summary={summary} onLoad={vi.fn()}
        renderImport={(open, label) => <button type="button" onClick={open}>{label}</button>} />,
    );
    await screen.findByRole('button', { name: 'Continue' });
    const controls = [...container.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input')];
    expect(controls.filter((control) => control.tabIndex > 0).map((control) => control.textContent)).toEqual([]);
    expect(controls.filter((control) => control.tabIndex >= 0 && !control.hidden && !control.disabled)).toEqual([
      screen.getByRole('button', { name: 'Continue' }),
      screen.getByRole('button', { name: 'Export' }),
      screen.getByRole('button', { name: 'Delete' }),
      screen.getByRole('button', { name: 'Import' }),
    ]);
  });

  it('shows the autosave with the game summary line; Continue loads it; Export downloads under the export name', async () => {
    const saves = mk();
    await saves.writeAutosave(played('a', 3), 'Current game');
    const onLoad = vi.fn();
    const download = vi.fn(() => true);
    render(<SavesScreen saves={saves} history={null} summary={summary} onLoad={onLoad} download={download} />);
    const row = await screen.findByTestId('save-row');
    expect(row.textContent).toMatch(/Counter \d+/);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onLoad).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    expect(download).toHaveBeenCalledWith(expect.stringContaining('"finalHash"'), expect.stringMatching(/^neutral-.*\.json$/));
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('saves the game being played under a name (empty: the unnamed word), lists it, deletes it; a failed load says why', async () => {
    const saves = mk();
    render(
      <SavesScreen saves={saves} history={played('b', 2)} summary={summary} onLoad={() => 'Not now.'} words={{ unnamed: 'Untitled' }} />,
    );
    expect(await screen.findByTestId('no-autosave')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('save-name'), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByTestId('save-note').textContent).toBe('Saved.'));
    expect(await screen.findByText('Untitled')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Load' }));
    expect(screen.getByTestId('save-note').textContent).toBe('Not now.');
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Untitled')).toBeNull());
  });

  it('a save that does not load shows the reason and offers only Delete; import of a bad file says why', async () => {
    const saves = mk();
    const key = await saves.saveNamed('Edited', played('c', 2));
    const other = makeSaves<Counter>({ game: COUNTER, content: { cards: 7 }, database: `ui-saves-${String(db - 1)}`, filePrefix: 'n' });
    render(<SavesScreen saves={other} history={null} summary={summary} onLoad={() => undefined} />);
    const row = await screen.findByTestId('save-row');
    expect(row.getAttribute('data-slot')).toBe(key);
    expect(row.textContent).toContain('This save is from an older build. It cannot be loaded; you can delete it.');
    expect(screen.queryByRole('button', { name: 'Load' })).toBeNull();
    const file = new File(['nope'], 'bad.json', { type: 'application/json' });
    fireEvent.change(screen.getByTestId('save-import'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByTestId('save-note').textContent).toBe('This is not a save file.'));
  });

  it('rename: only named saves get the button; the name becomes a field and Save stores the new name', async () => {
    const saves = mk();
    await saves.writeAutosave(played('e', 1), 'Current game');
    await saves.saveNamed('One', played('e', 2));
    render(<SavesScreen saves={saves} history={null} summary={summary} onLoad={() => undefined} rename />);
    await screen.findByText('One');
    expect(screen.getAllByTestId('save-rename')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('save-rename'));
    fireEvent.change(screen.getByTestId('save-rename-name'), { target: { value: ' Two ' } });
    fireEvent.click(screen.getByTestId('save-rename'));
    expect(await screen.findByText('Two')).toBeInTheDocument();
    expect((await saves.listNamed()).map(([, v]) => v.name)).toEqual(['Two']);
  });

  it('confirmDelete needs a second tap; renderImport opens the hidden file input; rows replay once', async () => {
    const saves = mk();
    await saves.saveNamed('One', played('d', 2));
    const restore = vi.spyOn(saves, 'restore');
    render(
      <SavesScreen
        saves={saves}
        history={null}
        summary={summary}
        onLoad={() => undefined}
        confirmDelete
        renderImport={(open, label) => <button type="button" data-testid="my-import" onClick={open}>{label}</button>}
      />,
    );
    await screen.findByText('One');
    fireEvent.change(screen.getByTestId('save-name'), { target: { value: 'x' } });
    expect(restore).toHaveBeenCalledTimes(1);
    const click = vi.spyOn(screen.getByTestId('save-import'), 'click');
    expect(screen.getByTestId('save-import')).not.toBeVisible();
    fireEvent.click(screen.getByTestId('my-import'));
    expect(click).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('save-delete'));
    expect(screen.getByTestId('save-delete').textContent).toBe('Tap again to delete');
    expect(screen.getByText('One')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('save-delete'));
    await waitFor(() => expect(screen.queryByText('One')).toBeNull());
  });

  it('K387: buttonClass lands on every button; renderButton replaces each and still wires onClick and disabled', async () => {
    const saves = mk();
    await saves.writeAutosave(played('k', 2), 'Current game');
    const onLoad = vi.fn();
    const { unmount } = render(<SavesScreen saves={saves} history={null} summary={summary} onLoad={onLoad} rename buttonClass="mine" />);
    await screen.findByTestId('save-row');
    for (const id of ['save-load', 'save-export', 'save-delete', 'save-new']) expect(screen.getByTestId(id).className).toContain('mine');
    expect(screen.getByTestId('save-load').className).toContain('kit-sav-btn');
    unmount();
    render(
      <SavesScreen saves={saves} history={null} summary={summary} onLoad={onLoad}
        renderButton={(b) => createElement('a', { className: b.className, 'data-testid': b.testId, 'data-kind': b.kind, 'aria-disabled': b.disabled, onClick: b.onClick }, b.label)} />,
    );
    await screen.findByTestId('save-row');
    expect(screen.getByTestId('save-load').tagName).toBe('A');
    expect(screen.getByTestId('save-load').getAttribute('data-kind')).toBe('load');
    expect(screen.getByTestId('save-new').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('save-load'));
    expect(onLoad).toHaveBeenCalledTimes(1);
  });
  it('K391: savedLine={false} drops the saved date line; default keeps it', async () => {
    const saves = mk();
    await saves.writeAutosave(played('k', 2), 'Current game');
    const { unmount } = render(<SavesScreen saves={saves} history={null} summary={summary} onLoad={vi.fn()} />);
    expect((await screen.findByTestId('save-row')).textContent).toContain('saved ');
    unmount();
    render(<SavesScreen saves={saves} history={null} summary={summary} onLoad={vi.fn()} savedLine={false} />);
    expect((await screen.findByTestId('save-row')).textContent).not.toContain('saved ');
  });
});
