// Draws the people to talk with: a head and shoulders behind a podium with their name.
const INK = '#1f1235';
const skins = { light: ['#ffd9b8', '#f2b98f'], warm: ['#f5c69a', '#dfa271'] };

const hair = { // [behind the head, in front of it]
  long: ['<path d="M64 112c0-52 24-80 56-80s56 28 56 80v62H64z"/>', '<path d="M76 90c2-24 18-40 44-40s42 16 44 40c-14-4-24-12-30-22-10 12-32 20-58 22z"/>'],
  bob: ['<path d="M66 108c0-50 24-76 54-76s54 26 54 76c0 20-4 34-12 40H78c-8-6-12-20-12-40z"/>', '<path d="M76 92c0-26 16-42 44-42s44 16 44 42c-26 3-62 3-88 0z"/>'],
  bun: ['<circle cx="120" cy="28" r="20"/><path d="M70 104c0-44 20-66 50-66s50 22 50 66z"/>', '<path d="M76 98c4-30 20-46 44-46s40 16 44 46c-18-4-34-14-44-28-10 14-26 24-44 28z"/>'],
  tail: ['<path d="M158 58c34 4 40 40 28 84-10-8-24-30-28-52z"/><path d="M70 104c0-44 20-68 50-68s50 24 50 68z"/>', '<path d="M76 100c2-32 18-48 44-48s42 16 44 48c-8-14-18-22-30-26-14 14-34 22-58 26z"/>'],
  short: ['<path d="M70 100c-2-42 18-64 50-64s52 22 50 64z"/>', '<path d="M74 98c-2-30 14-50 46-50s48 20 46 50c-6-6-10-14-12-22-20 4-44 2-58-4-4 12-12 22-22 26z"/>'],
  spiky: ['<path d="M68 98c-4-20 0-36 8-46l2-16 14 6 12-16 14 12 16-14 8 16 18-4-2 18c10 10 16 24 12 44z"/>', '<path d="M75 90l4-28 41-14 41 14 4 28-13-12-11 10-11-12-10 12-12-12-11 10-10-10z"/>'],
  grey: ['<path d="M72 104c-8-8-8-28 0-38h96c8 10 8 30 0 38z"/>', '<path d="M76 84c2-22 20-36 44-36s42 14 44 36c-10-12-26-18-44-18s-34 6-44 18z"/>'],
};
const extras = {
  glasses: `<g fill="none" stroke="${INK}" stroke-width="4"><circle cx="102" cy="104" r="13"/><circle cx="138" cy="104" r="13"/><path d="M115 103h10"/></g>`,
  apron: '<path d="M88 168h64v72H88z" fill="#fff"/><path d="M92 170l-6-22M148 170l6-22" stroke="#fff" stroke-width="7"/>',
  bandana: '<path d="M70 72c6-26 24-38 50-38s44 12 50 38c-30-10-70-10-100 0z" fill="#d81f29"/><path d="M70 72c30-10 70-10 100 0l-2 8c-30-8-66-8-96 0z" fill="#b3131f"/>',
  scarf: '<path d="M98 150c12 10 32 10 44 0l8 12c-16 14-44 14-60 0z" fill="#d81f29"/>',
  tie: '<path d="M104 150l16 14 16-14 8 8-24 24-24-24z" fill="#fff"/><path d="M114 166h12l5 42-11 12-11-12z" fill="#d81f29"/>',
  badge: '<rect x="146" y="186" width="30" height="16" rx="3" fill="#ffc21a"/>',
  phone: `<g><path d="M166 84l16 3-8 58-16-3z" fill="${INK}"/><path d="M196 190c0-28-8-44-22-52l-12 8c2 18 6 40 4 60z" fill="#ffd9b8"/></g>`,
  hood: '<path d="M84 152c8 24 64 24 72 0l12 10c-10 32-86 32-96 0z" fill="#0b6b57"/>',
  moustache: '<path d="M102 124c6-6 14-6 18-2 4-4 12-4 18 2-8 4-30 4-36 0z" fill="#a7a2b3"/>',
};

const looks = {
  'ja-meet': { hair: 'bob', colour: '#3a2430', clothes: '#40e0b8', extras: ['scarf'] },
  'ja-food': { hair: 'short', colour: '#241a2e', clothes: '#3b2760', extras: ['bandana', 'apron'] },
  'ja-shop': { hair: 'tail', colour: '#6b3a24', clothes: '#d81f29', extras: ['badge'] },
  'ja-way': { hair: 'grey', colour: '#a7a2b3', clothes: '#0b6b57', skin: 'warm', extras: ['glasses', 'moustache'] },
  'ja-hotel': { hair: 'bun', colour: '#241a2e', clothes: '#1f1235', extras: ['tie', 'badge'] },
  'ja-call': { hair: 'spiky', colour: '#4a2c1a', clothes: '#40e0b8', extras: ['phone', 'hood'] },
  'zh-meet': { hair: 'long', colour: '#241a2e', clothes: '#fff', extras: ['scarf'] },
  'zh-food': { hair: 'short', colour: '#241a2e', clothes: '#d81f29', extras: ['apron'] },
  'zh-shop': { hair: 'bob', colour: '#4a2c1a', clothes: '#0b6b57', skin: 'warm', extras: ['glasses', 'apron'] },
  'zh-way': { hair: 'grey', colour: '#6f6a7d', clothes: '#3b2760', skin: 'warm', extras: ['moustache'] },
  'zh-hotel': { hair: 'bun', colour: '#3a2430', clothes: '#d81f29', extras: ['tie', 'badge'] },
  'zh-call': { hair: 'spiky', colour: '#241a2e', clothes: '#fff', extras: ['phone', 'hood'] },
};

export function personOf(id) {
  const { hair: style, colour, clothes, skin = 'light', extras: own } = looks[id];
  const [face, shade] = skins[skin];
  const [behind, front] = hair[style];
  const has = name => (own.includes(name) ? extras[name] : '');
  return `<svg viewBox="0 0 240 290" aria-hidden="true">
    <ellipse cx="128" cy="276" rx="98" ry="13" fill="#d99a00"/>
    <g class="body">
      <g fill="${colour}">${behind}</g>
      <path d="M44 240c0-50 24-76 58-84h36c34 8 58 34 58 84z" fill="${clothes}"/>
      <path d="M104 134h32v24c-6 14-26 14-32 0z" fill="${shade}"/>
      ${has('hood')}${has('apron')}${has('tie')}${has('scarf')}${has('badge')}
      <g class="head">
        <circle cx="76" cy="106" r="9" fill="${shade}"/><circle cx="164" cy="106" r="9" fill="${shade}"/>
        <path d="M76 92c0-26 18-42 44-42s44 16 44 42c0 36-18 58-44 58S76 128 76 92z" fill="${face}"/>
        <circle cx="92" cy="121" r="8" fill="#ff9a8f" opacity=".6"/><circle cx="148" cy="121" r="8" fill="#ff9a8f" opacity=".6"/>
        <g class="eyes" fill="${INK}"><ellipse cx="102" cy="104" rx="5" ry="6.5"/><ellipse cx="138" cy="104" rx="5" ry="6.5"/></g>
        ${has('moustache')}
        <path class="smile" d="M108 129c6 8 18 8 24 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
        <ellipse class="mouth" cx="120" cy="132" rx="9" ry="8" fill="#7d1420"/>
        <g fill="${colour}" stroke="${colour}" stroke-width="5" stroke-linejoin="round">${front}${style === 'grey' ? '' : '<path d="M78 82c4-20 19-31 42-31s38 11 42 31" fill="none" stroke-width="8"/>'}</g>
        ${has('bandana')}${has('glasses')}
      </g>
      ${has('phone')}
    </g>
    <path d="M28 214h184l-10 20H38z" fill="${INK}"/><path d="M40 234h160l-10 42H50z" fill="#3b2760"/><path d="M168 234h32l-10 42h-26z" fill="#2a1a49"/>
  </svg>`;
}
