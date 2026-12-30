import { colors } from '../../kernel/atlas.js';
import { icon } from '../../kernel/icons.js';
import { t } from '../../kernel/i18n.js';
import { $ } from '../../kernel/dom.js';

export function renderRelationships(editor) {
  const box = $('relationship-inspector');
  const path = $('path-list');
  box.replaceChildren();
  path.replaceChildren();
  for (const [id, edge] of editor.constellationManager.related(editor.activeNodeId)) {
    const other = editor.nodeManager.nodes.get(id);
    if (!other) continue;
    const stop = document.createElement('button');
    stop.title = other.title || t('note.untitled');
    stop.dataset.related = id;
    stop.setAttribute('aria-label', stop.title);
    stop.style.setProperty('--node-color', colors[other.color].light);
    stop.innerHTML = icon(other.glyph);
    path.append(stop);

    const row = document.createElement('div');
    row.className = 'relation';
    const btn = document.createElement('button');
    btn.className = 'row rel-chip';
    btn.innerHTML = icon(other.glyph) + '<span></span>';
    btn.style.setProperty('--node-color', colors[other.color].light);
    btn.dataset.related = id;
    btn.querySelector('span').textContent = other.title || t('note.untitled');

    const unlink = document.createElement('button');
    unlink.dataset.unlink = edge;
    unlink.className = 'icon-btn';
    unlink.title = t('editor.unlinkTitle');
    unlink.setAttribute('aria-label', unlink.title + ' · ' + btn.querySelector('span').textContent);
    unlink.innerHTML = icon('unlink');
    row.append(btn, unlink);
    box.append(row);
  }
  if (!box.childElementCount) box.textContent = t('editor.noConnections');
}

export function renderSharing(editor) {
  const list = $('share-members-list');
  const badge = $('shared-node-badge');
  if (!list) return;
  const node = editor.node;
  badge?.classList.toggle('hidden', !node?.sharedId);
  list.replaceChildren();
  if (!node?.sharedId || !node.sharedMembers?.length) return;
  const me = editor.syncEngine?.session?.username;
  for (const user of node.sharedMembers) {
    const chip = document.createElement('div');
    chip.className = 'share-member';
    const name = document.createElement('span');
    name.textContent = '@' + user + (user === node.sharedOwner ? ' ★' : '');
    chip.append(name);
    if (me && (user === me || me === node.sharedOwner)) {
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn danger';
      rm.dataset.unshare = user;
      rm.textContent = t(user === me ? 'editor.leaveShared' : 'editor.unshareBtn');
      chip.append(rm);
    }
    list.append(chip);
  }
}
