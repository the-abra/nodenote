import { t } from '../../kernel/i18n.js';
import { mediaKeys, readMedia } from '../../kernel/storage.js';
import { mountPlayers } from '../audio/note-player.js';
import { renderMarkdown } from './md-renderer.js';

export class NotePreview {
  constructor(output, notify) {
    this.output = output;
    this.notify = notify;
    this.urls = [];
  }

  clear() {
    this.controller?.abort();
    this.controller = null;
    this.output.replaceChildren();
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls.length = 0;
  }

  async render(text) {
    this.clear();
    if (!text.trim()) {
      const hint = document.createElement('p');
      hint.className = 'empty-preview-hint';
      hint.textContent = t('editor.emptyPreviewHint');
      this.output.append(hint);
      return;
    }
    this.controller = new AbortController();
    const { signal } = this.controller;
    try {
      const media = Object.create(null);
      for (const key of mediaKeys(text)) {
        const blob = await readMedia(key);
        if (signal.aborted) return;
        if (!blob) continue;
        const src = URL.createObjectURL(blob);
        this.urls.push(src);
        media[key] = { src, type: blob.type, size: blob.size, blob };
      }
      const html = await renderMarkdown(text, false, media);
      if (signal.aborted) return;
      this.output.innerHTML = html;
      mountPlayers(this.output, signal, this.notify, media);
    } catch {
      if (signal.aborted) return;
      this.clear();
      this.output.textContent = text;
      this.notify(t('editor.previewFailed'));
    }
  }
}

