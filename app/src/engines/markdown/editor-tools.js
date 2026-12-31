import { audioMarkup, fileAudio, fileImage, imageMarkup, removeImage } from '../../kernel/storage.js';
import { t, speechLang } from '../../kernel/i18n.js';
import { $ } from '../../kernel/dom.js';

export function attachMediaTools(editor) {
  const file = $('media-file-input');
  $('attach').addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    const image = file.files[0];
    if (image) editor.attach(fileImage(image), image.name);
    file.value = '';
  });
  const handleDrop = e => {
    const file = e.dataTransfer?.files?.[0];
    if (file?.type.startsWith('image/')) {
      e.preventDefault();
      e.stopPropagation();
      editor.attach(fileImage(file), file.name);
    } else if (file?.type.startsWith('audio/')) {
      e.preventDefault();
      e.stopPropagation();
      attachAudioPromise(editor, fileAudio(file), file.name);
    }
  };
  const handlePaste = e => {
    const image = e.clipboardData?.files?.[0];
    if (image?.type.startsWith('image/')) {
      e.preventDefault();
      editor.attach(fileImage(image), image.name);
    }
  };
  // Allow dropping/pasting images directly onto either preview or textarea.
  editor.surface.addEventListener('dragover', e => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
  editor.surface.addEventListener('drop', handleDrop);
  editor.textarea.addEventListener('paste', handlePaste);
}

async function attachAudioPromise(editor, keyPromise, name) {
  const node = editor.node;
  try {
    const key = await keyPromise;
    if (node !== editor.node || !node) return removeImage(key);
    const markup = '\n' + audioMarkup(key, name) + '\n';
    if (editor.mode === 'edit') editor.insert(markup);
    else {
      const content = (node.content ?? '') + markup;
      editor.nodeManager.updateNodeProperties(editor.activeNodeId, { content });
      editor.textarea.value = content;
      editor.updateDocStats();
    }
    editor.workspace.flush();
    editor.setMode('preview');
  } catch {
    editor.notify(t('storage.invalidMedia'));
  }
}

export async function attachImagePromise(editor, keyPromise, name) {
  const node = editor.node;
  try {
    const key = await keyPromise;
    if (node !== editor.node || !node) return removeImage(key);
    const markup = '\n' + imageMarkup(key, name) + '\n';
    if (editor.mode === 'edit') {
      editor.insert(markup);
    } else {
      const content = (node.content ?? '') + markup;
      editor.nodeManager.updateNodeProperties(editor.activeNodeId, { content });
      editor.textarea.value = content;
      editor.updateDocStats();
    }
    editor.workspace.flush();
    editor.setMode('preview');
  } catch {
    editor.notify(t('editor.imageAttachError'));
  }
}

export function attachVoiceDictation(editor) {
  const btn = $('btn-voice-dictate');
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) { btn.hidden = true; return; }
  btn.addEventListener('click', () => {
    if (editor.dictation) return editor.stopDictation();
    const recognition = editor.dictation = new Speech();
    recognition.lang = speechLang();
    recognition.onresult = e => {
      if (editor.dictation === recognition) editor.insert(e.results[0][0].transcript + ' ');
    };
    recognition.onerror = e => {
      if (e.error !== 'aborted') editor.notify(t('editor.dictationError'));
    };
    recognition.onend = () => {
      if (editor.dictation === recognition) editor.stopDictation();
    };
    try {
      recognition.start();
      btn.setAttribute('aria-pressed', 'true');
    } catch {
      editor.stopDictation();
      editor.notify(t('editor.dictationUnavailable'));
    }
  });
}

export function attachMobileDrawer(editor) {
  const grip = $('mobile-drawer-handle');
  let y = 0;
  grip.addEventListener('pointerdown', e => { grip.setPointerCapture(e.pointerId); y = e.clientY; });
  grip.addEventListener('pointermove', e => {
    if (grip.hasPointerCapture(e.pointerId)) editor.modalEl.style.translate = '0 ' + Math.max(0, e.clientY - y) + 'px';
  });
  grip.addEventListener('lostpointercapture', e => {
    editor.modalEl.style.translate = '';
    if (e.clientY - y > 96) editor.close();
  });
}

export function attachSurfaceGestures(editor) {
  const surface = editor.surface;
  let lastTap = 0, lastX = 0, lastY = 0;
  let holdTimer = null, holdX = 0, holdY = 0, holdFired = false;

  const isInteractive = el => Boolean(el.closest('a, button, img, input, audio, .md-audio-card, .wiki, .md-tag-badge'));

  // Desktop double-click enters inline edit mode from preview.
  surface.addEventListener('dblclick', e => {
    if (editor.mode !== 'preview' || isInteractive(e.target)) return;
    e.preventDefault();
    editor.setMode('edit');
  });

  // Right-click inside the note opens the Sketch modal directly.
  surface.addEventListener('contextmenu', e => {
    if (e.target.closest('img')) return;
    e.preventDefault();
    e.stopPropagation();
    editor.sketchModal.open(editor);
  });

  // Touch long-press (520ms) opens Sketch modal; double-tap enters edit mode.
  surface.addEventListener('pointerdown', e => {
    holdFired = false;
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    if (e.target.closest('img, input, button, a')) return;
    holdX = e.clientX;
    holdY = e.clientY;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      holdFired = true;
      editor.sketchModal.open(editor);
    }, 520);
  });

  surface.addEventListener('pointermove', e => {
    if (holdTimer && Math.hypot(e.clientX - holdX, e.clientY - holdY) > 10) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  });

  const cancelHold = e => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    if (e.type !== 'pointerup' || e.pointerType !== 'touch' || holdFired) return;
    if (editor.mode !== 'preview' || isInteractive(e.target)) return;
    const now = performance.now();
    if (now - lastTap < 320 && Math.hypot(e.clientX - lastX, e.clientY - lastY) < 22) {
      lastTap = 0;
      editor.setMode('edit');
    } else {
      lastTap = now;
      lastX = e.clientX;
      lastY = e.clientY;
    }
  };
  surface.addEventListener('pointerup', cancelHold);
  surface.addEventListener('pointercancel', cancelHold);
}
