import { createElement as h, useRef, useState } from 'react';
import { startApp, useRoute } from '../components/app-frame/ui.ts';
import { anchorOf } from '../components/glossary/lookupStore.ts';
import { GlossaryLink, GlossaryProvider, GlossaryScreen, GlossaryText, LookupHost } from '../components/glossary/ui.ts';
import { useViewport } from '../components/phone-mode/index.ts';

const routes = ['glossary'];
const kinds = [{ id: 'piece', title: 'Pieces' }, { id: 'action', title: 'Actions' }, { id: 'place', title: 'Places' }];
const entries = [
  { id: 'marker', term: 'Marker', kind: 'piece', icon: 'mark', summary: 'A wooden counter used to mark a space.' },
  { id: 'tile', term: 'Tile', kind: 'piece', icon: 'tile', summary: 'A square piece that can hold a Marker.' },
  { id: 'place', term: 'Place', kind: 'action', summary: 'Move a Marker from the Reserve to an empty Tile.' },
  { id: 'collect', term: 'Collect', kind: 'action', aliases: ['Retrieve'], summary: 'Return a Marker to the Reserve.' },
  { id: 'reserve', term: 'Reserve', kind: 'place', aliases: ['Supply'], summary: 'Holds the Markers available to Place.', body: 'Check the Sample Tile to see where pieces can go.', see: ['collect'] },
  { id: 'row', term: 'Row', kind: 'place', summary: 'A horizontal line of adjacent Tiles.' },
];
const cards = [{ name: 'Sample Tile', id: 'sample' }];
const renderIcon = (code) => code === 'mark' ? '●' : '■';
const renderExtra = (entry) => entry.id === 'marker'
  ? h('p', null, 'Related term: ', h(GlossaryLink, { id: 'reserve' }, 'Reserve'))
  : null;

function Demo() {
  const route = useRoute(routes, 'glossary');
  const [card, setCard] = useState('');
  const keepClear = useRef(null);
  return h('main', null,
    h('header', null, h('h1', null, 'Glossary'), h('a', { href: '#/glossary/reserve' }, 'Open Reserve')),
    h(GlossaryProvider, { entries, renderIcon },
      h('p', { className: 'lookup-example' },
        h(GlossaryText, { text: 'Marker' }),
        h('span', { ref: keepClear, className: 'lookup-keep-clear' }, 'Keep clear'),
      ),
      h(LookupHost, { prefer: ['right', 'below', 'above', 'left'], avoid: () => keepClear.current === null ? [] : [anchorOf(keepClear.current)], renderExtra }),
      h(GlossaryScreen, { kinds, cards, initial: route.parts[0], onCard: setCard, renderExtra }),
    ),
    card && h('p', { role: 'status' }, 'Opened Sample Tile.'),
  );
}

startApp(h(Demo), { before: (root) => useViewport.getState().start(root, { fit: false }) });
