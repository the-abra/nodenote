export const colors = {
  default: { labelKey: 'color.default', light: '#ffffff' },
  blue:    { labelKey: 'color.blue',    light: '#38bdf8' },
  green:   { labelKey: 'color.green',   light: '#4ade80' },
  red:     { labelKey: 'color.red',     light: '#f87171' },
  purple:  { labelKey: 'color.purple',  light: '#c084fc' },
};

export function uid(prefix) {
  return prefix + '_' + (crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2));
}

export function hash(id) {
  let value = 2166136261;
  for (let i = 0; i < id.length; i++) value = Math.imul(value ^ id.charCodeAt(i), 16777619);
  return (value >>> 0) / 4294967296;
}

export function tagList(text) {
  return [...new Set(Array.from(String(text ?? '').matchAll(/(?:^|\s)(#[\p{L}\p{M}\d_-]+)/gu), m => m[1]))];
}

// Turkish dotted/dotless I fold nicely for both TR and EN search/wiki matching.
export function foldText(value) {
  return String(value ?? '').toLocaleLowerCase('tr').normalize('NFKD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}

const chart = [
  ['atlas',      0,   -.007,    0,  -.005,   60,  51],
  ['garden', -.258,  -.145, -.277,  -.128,  -60,  31],
  ['dream',  -.096,  -.267, -.104,  -.263, -188,  27],
  ['books',   .169,  -.218,  .234,  -.202,   38,  31],
  ['sound',   .322,  -.066,  .328,  -.055, -134,  23],
  ['studio',  .243,   .155,   .27,   .112,  129,  31],
  ['journal', .075,   .259,   .08,   .274, -105,  22],
  ['project',-.163,   .198, -.246,   .206,  175,  27],
  ['routes', -.332,   .076, -.333,   .058,  -20,  19]
];

export function placeExample(nodes, width, height) {
  const ratio = width / height;
  const portrait = ratio < .91;
  const unit = 2000 * Math.tan(22 * Math.PI / 180);
  const scale = Math.min(1.09, ratio < .91 ? Math.max(.56, ratio * 1.32) : ratio / 1.48);
  for (const [id, x, y, mx, my, z, r] of chart) {
    const node = nodes.get(id);
    if (!node) continue;
    const depth = unit * (1 - z / 1000);
    node.position = {
      x: (portrait ? mx : x) * depth * Math.min(2.15, ratio),
      y: -(portrait ? my : y) * depth * (height < 600 ? .85 : 1),
      z
    };
    node.baseRadius = r * scale;
  }
}

const examples = {
  tr: [
    ['atlas', 'Zihin Atlası', 'default', 'orbit',
      'Birbirinden uzak görünen fikirlerin buluştuğu yer.\n\nBu ayın sorusu **Bir mekân nasıl hatırlanır?**\n\n- Sesi için [[Ses Arşivi]]\n- Işığı için [[Rüya Günlüğü]]\n- Rotası için [[Keşifler]]\n\n> Aynı sokağı gündüz ve gece iki kez yürü. Nelerin yer değiştirdiğini yaz.\n\n#atlas #hafıza', true],
    ['garden', 'Fikir Bahçesi', 'green', 'spark',
      '## Filizler\n\n- Bir mahallenin yalnızca seslerle çizilen haritası\n- Pencerelerdeki bitkilerden bir kent takvimi\n- Her gün aynı saatte çekilmiş 30 gökyüzü fotoğrafı\n\nİlk denemeyi [[Projeler]] içinde planla.\n\n#fikir #şehir'],
    ['dream', 'Rüya Günlüğü', 'purple', 'moon',
      '## Boş istasyon\n\nSaat yoktu. Tren yaklaşırken tavandaki ışıklar sırayla sönüyordu. Son vagonda çocukluğumun mutfağı vardı.\n\n**Renkler**  Gece mavisi, soluk sarı, pas.\n\n#hafıza #rüya'],
    ['books', 'Okuma Listesi', 'default', 'book',
      'Mekân ile hafıza üzerine üç okuma.\n\n- [x] Görünmez Kentler — Italo Calvino\n- [ ] Mekânın Poetikası — Gaston Bachelard\n- [ ] Huzur — Ahmet Hamdi Tanpınar\n\nHer kitap için [[Günlük]] içinde tek bir imge sakla.\n\n#kitap #hafıza', true],
    ['sound', 'Ses Arşivi', 'default', 'audio',
      '## Saha kayıtları\n\n**06.40 · İskele**  Halatın metal babaya sürtündüğü an. Arkada kanat sesleri.\n\n**17.20 · Pasaj**  Birbirine karışan ayak sesleri. Üst kattaki terzinin makinesi.\n\n#ses #şehir'],
    ['studio', 'Tasarım Notları', 'blue', 'layers',
      '## Gece baskısı\n\nZemin için mat lacivert kâğıt. Haritanın ana çizgileri, ışık değiştikçe beliren gümüş mürekkeple basılacak.\n\n- [ ] A5 prova al\n- [ ] İki farklı kâğıtta kontrastı karşılaştır\n\n#tasarım #baskı'],
    ['journal', 'Günlük', 'purple', 'pen',
      'Vapurun camındaki yansımada iki şehir üst üste bindi. Birinde hava henüz aydınlıktı.\n\nBunu [[Tasarım Notları]] için iki katmanlı bir baskıya dönüştürmeyi dene.\n\n#günlük #fikir'],
    ['project', 'Projeler', 'red', 'graph',
      '## Sesli şehir atlası\n\nHer durak için otuz saniyelik bir kayıt ve bir cümle.\n\n- [x] İlk rotayı seç\n- [x] [[Ses Arşivi]] için iki deneme yap\n- [ ] Gece yürüyüşünü kaydet\n- [ ] Katlanır bir harita tasarla\n\n#proje #ses'],
    ['routes', 'Keşifler', 'default', 'compass',
      '## Yürüyüş rotası\n\nKaraköy iskelesinden başla. Arka sokaklardan Galata’ya çık. Kalabalığın uğultusunun ilk kez kesildiği yeri işaretle.\n\n**Yanıma al**  Kayıt cihazı, kalem, küçük defter.\n\n#şehir #gezi']
  ],
  en: [
    ['atlas', 'Mind Atlas', 'default', 'orbit',
      'Where seemingly distant ideas meet.\n\nThis month’s question: **How does a place stay in memory?**\n\n- For sound: [[Sound Archive]]\n- For light: [[Dream Journal]]\n- For route: [[Explorations]]\n\n> Walk the same street twice, once by day and once at night. Write down what shifts.\n\n#atlas #memory', true],
    ['garden', 'Idea Garden', 'green', 'spark',
      '## Sprouts\n\n- A neighborhood map drawn purely from sounds\n- A city calendar built from windowsill plants\n- 30 sky photos taken at the exact same minute\n\nPlan the first sketch inside [[Projects]].\n\n#idea #city'],
    ['dream', 'Dream Journal', 'purple', 'moon',
      '## Empty station\n\nThere was no clock. As the train approached, ceiling lights dimmed one by one. In the last carriage was my childhood kitchen.\n\n**Colors**  Midnight blue, pale yellow, rust.\n\n#memory #dream'],
    ['books', 'Reading List', 'default', 'book',
      'Three books on space and memory.\n\n- [x] Invisible Cities — Italo Calvino\n- [ ] The Poetics of Space — Gaston Bachelard\n- [ ] A Mind at Peace — Ahmet Hamdi Tanpınar\n\nSave a single image per book inside [[Journal]].\n\n#book #memory', true],
    ['sound', 'Sound Archive', 'default', 'audio',
      '## Field recordings\n\n**06:40 · Pier**  Rope creaking against iron bollards. Wings overhead.\n\n**17:20 · Arcade**  Footsteps echoing together. A tailor’s sewing machine upstairs.\n\n#sound #city'],
    ['studio', 'Design Notes', 'blue', 'layers',
      '## Night print\n\nMatte navy paper for the base. Main map lines printed in silver ink that catches shifting light.\n\n- [ ] Pull an A5 proof\n- [ ] Compare contrast on two stocks\n\n#design #print'],
    ['journal', 'Journal', 'purple', 'pen',
      'Two cities overlapped in the ferry window reflection. In one of them the sky was still bright.\n\nTurn this into a two-layer print experiment for [[Design Notes]].\n\n#journal #idea'],
    ['project', 'Projects', 'red', 'graph',
      '## Audio city atlas\n\nThirty seconds of sound and one sentence per stop.\n\n- [x] Pick the first route\n- [x] Record two tests for [[Sound Archive]]\n- [ ] Capture the night walk\n- [ ] Design a folded map\n\n#project #sound'],
    ['routes', 'Explorations', 'default', 'compass',
      '## Walking route\n\nStart at the pier. Climb through the quiet back streets toward the tower. Mark the exact corner where crowd noise drops away.\n\n**Pack**  Recorder, pen, pocket notebook.\n\n#city #walk']
  ]
};

export function createExample(lang = 'tr') {
  const source = examples[lang] ?? examples.en;
  const nodes = source.map(([id, title, color, glyph, content, isBookmarked = false]) => ({
    id, title, color, glyph, content, isBookmarked, updatedAt: 0
  }));
  const pairs = [
    [0,1],[0,2],[0,3],[0,4],[0,5],[0,6],[0,7],[0,8],
    [1,2],[1,8],[2,3],[3,4],[4,5],[5,6],[7,8]
  ];
  const connections = pairs.map(([from, to], i) => ({
    id: `${i}-orbit-${nodes[to].id}`, fromId: nodes[from].id, toId: nodes[to].id
  }));
  return { nodes, connections, framed: true };
}
