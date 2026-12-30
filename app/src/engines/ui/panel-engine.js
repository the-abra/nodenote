import { colors } from '../../kernel/atlas.js';
import { icon } from '../../kernel/icons.js';
import { getLang, t } from '../../kernel/i18n.js';
import { $ } from '../../kernel/dom.js';

export function renderIndexList(notes, indexMode) {
  for (const btn of document.querySelectorAll('[data-list]')) {
    btn.setAttribute('aria-pressed', String(indexMode === btn.dataset.list));
  }
  const container = $('bookmarks-list');
  const all = notes.getAllNodes();
  const items = document.createDocumentFragment();
  if (indexMode === 'tags') {
    const tags = new Map();
    for (const node of all) {
      for (const tag of node.view.tags) tags.set(tag, (tags.get(tag) || 0) + 1);
    }
    for (const [tag, total] of [...tags].sort((a, b) => b[1] - a[1])) {
      const btn = document.createElement('button');
      btn.className = 'row index-tag';
      btn.dataset.tag = tag;
      btn.textContent = tag;
      const count = document.createElement('span');
      count.textContent = String(total);
      btn.append(count);
      items.append(btn);
    }
  } else {
    for (const node of all) {
      if (indexMode === 'pinned' && !node.isBookmarked) continue;
      const btn = document.createElement('button');
      btn.className = 'row index-item';
      btn.dataset.open = node.id;
      btn.style.setProperty('--node-color', colors[node.color].light);
      btn.innerHTML = icon(node.glyph) + '<span></span>' + (node.isBookmarked ? icon('bookmark') : '');
      btn.querySelector('span').textContent = node.title || t('note.untitled');
      items.append(btn);
    }
  }
  if (!items.childElementCount) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = t(indexMode === 'pinned' ? 'index.emptyPinned' : indexMode === 'tags' ? 'index.emptyTags' : 'index.emptyAll');
    items.append(empty);
  }
  container.replaceChildren(items);
}

export function renderAnalytics(notes, links) {
  let done = 0, tasks = 0, words = 0;
  const byColor = new Map();
  for (const node of notes.nodes.values()) {
    const text = node.content.replace(/!\[.*?\]\(.*?\)/g, '');
    words += text.match(/[\p{L}\d]+/gu)?.length ?? 0;
    done += text.match(/^\s*-\s+\[x\]/gim)?.length ?? 0;
    tasks += text.match(/^\s*-\s+\[[ x]\]/gim)?.length ?? 0;
    byColor.set(node.color, (byColor.get(node.color) || 0) + 1);
  }
  $('stat-total-nodes').textContent = String(notes.nodes.size);
  $('stat-total-conns').textContent = String(links.connections.size);
  $('stat-total-words').textContent = words.toLocaleString(getLang());
  $('stat-tasks-done').textContent = `${done} / ${tasks}`;
  $('analytics-colors').replaceChildren();
  for (const [color, count] of byColor) {
    const segment = document.createElement('span');
    segment.style.flex = String(count);
    segment.style.background = colors[color].light;
    segment.title = count + ' · ' + t(colors[color].labelKey);
    $('analytics-colors').append(segment);
  }
  $('analytics-modal').showModal();
}

export function populateColorSwatches() {
  for (const group of document.querySelectorAll('.swatches')) {
    group.replaceChildren();
    for (const [id, color] of Object.entries(colors)) {
      const btn = document.createElement('button');
      btn.dataset.color = id;
      btn.className = 'color-chip';
      const label = t(color.labelKey);
      btn.setAttribute('aria-label', label);
      btn.title = label;
      btn.style.setProperty('--node-color', color.light);
      group.append(btn);
    }
  }
}
