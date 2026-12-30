import { imageMarkup, saveImage } from '../../kernel/storage.js';
import { t } from '../../kernel/i18n.js';
import { $ } from '../../kernel/dom.js';

// Standalone sketch modal opened by right-click or long-press inside a note.
// Commits drawn strokes automatically on backdrop click / close unless discarded.
export class SketchModal {
  constructor() {
    this.dialog = $('sketch-modal');
    this.canvas = $('sketch-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.ctx.lineWidth = 5;
    this.ctx.strokeStyle = '#fff';
    this.ctx.lineCap = this.ctx.lineJoin = 'round';
    this.hasInk = false;
    this.discarding = false;
    this.committing = false;
    this.editor = null;
    this.bind();
  }

  get isOpen() { return Boolean(this.dialog?.open); }

  pos(event) {
    const box = this.canvas.getBoundingClientRect();
    return [
      (event.clientX - box.left) * this.canvas.width / box.width,
      (event.clientY - box.top) * this.canvas.height / box.height
    ];
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.hasInk = false;
  }

  open(editor) {
    if (!editor?.node || this.isOpen) return;
    this.editor = editor;
    this.discarding = false;
    this.clear();
    this.dialog.showModal();
  }

  async commit() {
    if (this.committing || !this.editor?.node || !this.hasInk) return false;
    const editor = this.editor;
    const nodeId = editor.activeNodeId;
    this.committing = true;
    try {
      const key = await saveImage(this.canvas.toDataURL('image/png'), 'sketch');
      const node = editor.nodeManager.nodes.get(nodeId);
      if (!node) return false;
      const base = node.content ?? '';
      const sep = base && !base.endsWith('\n') ? '\n\n' : base ? '\n' : '';
      const content = base + sep + imageMarkup(key, t('editor.sketchName')) + '\n';
      editor.nodeManager.updateNodeProperties(nodeId, { content });
      if (editor.activeNodeId === nodeId) {
        editor.textarea.value = content;
        editor.updateDocStats();
      }
      editor.workspace.flush();
      editor.notify(t('editor.sketchAutoSaved'));
      return true;
    } catch {
      editor.notify(t('editor.imageAttachError'));
      return false;
    } finally {
      this.committing = false;
      this.clear();
    }
  }

  async finish(discard = false) {
    this.discarding = discard;
    if (this.isOpen) this.dialog.close();
  }

  bind() {
    this.canvas.addEventListener('pointerdown', e => {
      this.canvas.setPointerCapture(e.pointerId);
      const [x, y] = this.pos(e);
      this.ctx.beginPath();
      this.ctx.moveTo(x, y);
      this.ctx.lineTo(x + .1, y + .1);
      this.ctx.stroke();
      this.hasInk = true;
    });
    this.canvas.addEventListener('pointermove', e => {
      if (!this.canvas.hasPointerCapture(e.pointerId)) return;
      this.ctx.lineTo(...this.pos(e));
      this.ctx.stroke();
      this.hasInk = true;
    });
    $('sketch-btn-clear').addEventListener('click', () => this.clear());
    $('sketch-btn-discard').addEventListener('click', () => this.finish(true));
    $('sketch-btn-save').addEventListener('click', () => this.finish(false));

    // Backdrop click behaves as unfocus -> auto-commit if strokes exist.
    this.dialog.addEventListener('click', e => {
      if (e.target === this.dialog) this.finish(false);
    });
    this.dialog.addEventListener('close', async () => {
      const editor = this.editor;
      const shouldCommit = !this.discarding && this.hasInk;
      this.discarding = false;
      if (shouldCommit) await this.commit();
      else this.clear();
      this.editor = null;
      if (editor?.activeNodeId) {
        editor.tab('note');
        editor.setMode('preview');
      }
    });
  }
}
