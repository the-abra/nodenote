import { audioMarkup, collectImages, fileAudio, fileImage, imageMarkup, isMedia, graphMediaKeys, replaceMediaKeys, removeImage, saveMedia } from '../../kernel/storage.js';
import { parseGraph } from '../../kernel/graph-schema.js';
import { getLang, t } from '../../kernel/i18n.js';
import { layoutPositions } from '../graph/layout-engine.js';
import { renderMarkdown, escape } from '../markdown/md-renderer.js';

function download(name, type, text) {
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  a.download = `nodenote-${stamp}.${name}`;
  a.href = url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function replaceKeys(content, images, embed = false) {
  return replaceMediaKeys(content, key => images[key] ? (embed ? images[key] : 'localmedia:' + images[key]) : null);
}

export class ExportEngine {
  constructor(nodeManager, linkEngine, workspace, notify, ask) {
    this.nodeManager = nodeManager;
    this.links = linkEngine;
    this.workspace = workspace;
    this.notify = notify;
    this.ask = ask;
    this.initListeners();
  }

  initListeners() {
    const input = document.getElementById('json-file-input');
    input.addEventListener('change', () => { this.importFiles([...input.files]); input.value = ''; });
    const overlay = document.getElementById('global-drag-drop-overlay');
    let depth = 0;
    const hasFiles = e => e.dataTransfer?.types.includes('Files');
    const reset = () => { depth = 0; overlay.classList.add('hidden'); };
    window.addEventListener('dragenter', e => {
      if (!hasFiles(e)) return;
      depth++;
      if (!e.target.closest('#markdown-modal')) overlay.classList.remove('hidden');
    });
    window.addEventListener('dragover', e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      overlay.classList.toggle('hidden', Boolean(e.target.closest('#markdown-modal')));
    });
    window.addEventListener('dragleave', () => { if (--depth <= 0) reset(); });
    window.addEventListener('drop', reset, true);
    window.addEventListener('drop', e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.importFiles([...e.dataTransfer.files]);
    });
  }

  async exportJSON() {
    const snapshot = JSON.parse(JSON.stringify(this.workspace.current()));
    const keys = graphMediaKeys(snapshot);
    const media = await collectImages(keys);
    const missing = Object.keys(media).length < keys.size;
    const data = { version: '3.0.0', exportedAt: new Date().toISOString(), ...snapshot, media };
    download('json', 'application/json', JSON.stringify(data, null, 2));
    this.notify(missing ? t('export.missingMedia') : t('export.jsonReady'));
  }

  async exportMarkdownBundle() {
    if (!this.nodeManager.nodes.size) return this.notify(t('export.nothingToExport'));
    const pages = ['# Nodenote'];
    for (const node of this.nodeManager.nodes.values()) {
      const related = Array.from(this.links.related(node.id).keys(), id => '[[' + this.nodeManager.nodes.get(id).title + ']]');
      const links = related.length ? `\n\n**${t('export.linksHeading')}** · ` + related.join(' · ') : '';
      pages.push('## ' + node.title + '\n\n' + node.content + links);
    }
    const text = pages.join('\n\n---\n\n');
    download('md', 'text/markdown', replaceKeys(text, await collectImages(text), true));
    this.notify(t('export.mdReady'));
  }

  async exportStandaloneHTML() {
    if (!this.nodeManager.nodes.size) return this.notify(t('export.nothingToExport'));
    try {
      const nodes = this.nodeManager.getAllNodes();
      const index = new Map(nodes.map((n, i) => [n.id, i]));
      const documents = await Promise.all(nodes.map(async (node, i) => {
        const related = Array.from(this.links.related(node.id).keys(), id =>
          `<a href="#note-${index.get(id)}">${escape(nodes[index.get(id)].title)}</a>`);
        return `<article id="note-${i}"><h2>${escape(node.title)}</h2>${await renderMarkdown(node.content, true)}<nav>${related.join(' · ')}</nav></article>`;
      }));
      download('html', 'text/html', `<!doctype html>
<html lang="${getLang()}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nodenote</title>
<style>
body{max-width:46rem;margin:auto;padding:2rem;color:#e4edf6;background:#070f1c;font:16px/1.65 system-ui;overflow-wrap:anywhere}
h1,h2{letter-spacing:-.04em}h2,a{color:#8df4e8}article{padding:2rem 0;border-top:1px solid #ffffff26}
img,table{max-width:100%}img{background:#111c2c}audio{width:100%;margin:.4rem 0}pre,table{padding:1rem;overflow:auto;background:#15233a}
nav{margin:1.5rem 0;font-size:.85rem}.task{list-style:none}.done{text-decoration:line-through}
</style><body><h1>Nodenote</h1>${documents.join('\n')}</body></html>`);
      this.notify(t('export.htmlReady'));
    } catch { this.notify(t('export.htmlError')); }
  }

  async importJSON(file) {
    const data = parseGraph(await file.text());
    if (this.nodeManager.nodes.size && !await this.ask(
      t('export.importConfirmTitle'),
      t('export.importConfirmBody', { name: file.name, count: data.nodes.length }),
      t('export.importConfirmBtn')
    )) return;
    const staged = {};
    try {
      for (const key of graphMediaKeys(data)) {
        const value = data.media?.[key];
        if (!value) continue;
        if (!isMedia(value)) throw new Error(t('storage.invalidMedia'));
        const kind = key.startsWith('media_sketch_') ? 'sketch' : key.startsWith('media_audio_') ? 'audio' : 'img';
        staged[key] = await saveMedia(value, kind);
      }
      for (const n of data.nodes) n.content = replaceKeys(n.content ?? '', staged);
      if (!this.workspace.replace(data)) throw new Error(t('storage.writeError'));
    } catch (err) {
      await Promise.all(Object.values(staged).map(removeImage));
      throw err;
    }
    this.notify(t('export.imported'));
  }

  async importFiles(list) {
    if (this.busy || !list.length) return;
    this.busy = true;
    const manager = this.nodeManager;
    manager.markdownModal.close();
    const staged = [];
    try {
      if (list.some(file => /\.json$/i.test(file.name))) {
        if (list.length !== 1) return this.notify(t('export.singleJsonOnly'));
        await this.importJSON(list[0]);
      } else {
        const additions = [];
        for (const file of list) {
          const title = file.name.replace(/\.[^/.]+$/, '');
          if (/\.(?:md|markdown|txt)$/i.test(file.name)) additions.push({ title, content: await file.text() });
          else if (/^(image|audio)\//.test(file.type)) {
            const audio = file.type.startsWith('audio/');
            const key = await (audio ? fileAudio(file) : fileImage(file));
            staged.push(key);
            additions.push({ title, content: (audio ? audioMarkup : imageMarkup)(key, file.name) });
          }
        }
        if (!additions.length) return this.notify(t('export.unsupportedFile'));
        const batch = !manager.nodes.size && additions.length > 2;
        const positions = batch ? layoutPositions('sphere', additions.map((_, id) => ({ id })), [], innerWidth / innerHeight) : null;
        additions.forEach((data, i) => manager.createNode({ ...data, position: positions?.get(i) }, true));
        manager.framed = false;
        manager.updateAppearance();
        staged.length = 0;
        this.workspace.changed();
        manager.sceneManager.home();
        this.notify(t('export.addedCount', { count: additions.length }));
      }
    } catch {
      await Promise.all(staged.map(removeImage));
      this.notify(t('export.importFailed'));
    } finally { this.busy = false; }
  }
}
