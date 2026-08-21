import { storageDB } from './storageDB.js';

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('localmedia:') || url.startsWith('media://')) {
    const key = url.replace('localmedia:', '').replace('media://', '');
    const stored = localStorage.getItem(key);
    return stored || url;
  }
  return url;
}


export class MarkdownModalController {
  constructor(nodeManager, constellationManager) {
    this.nodeManager = nodeManager;
    this.constellationManager = constellationManager;

    this.modalEl = document.getElementById('markdown-modal');
    this.activeNodeId = null;

    this.initUI();
    this.initToolbar();
    this.initTemplates();
    this.initMediaUpload();
    this.initImageLightbox();
    this.initVoiceDictation();
    this.initBookmarks();
    this.initWhiteboardCanvas();
  }



  initImageLightbox() {
    const overlay = document.getElementById('image-lightbox-overlay');
    const imgEl = document.getElementById('lightbox-img');
    const closeBtn = document.getElementById('btn-close-lightbox');

    if (!overlay || !imgEl) return;

    closeBtn?.addEventListener('click', () => overlay.classList.add('hidden'));
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.classList.add('hidden');
    });

    document.getElementById('markdown-preview-output')?.addEventListener('click', (e) => {
      if (e.target.tagName === 'IMG') {
        const rawSrc = e.target.getAttribute('src');
        imgEl.src = resolveMediaUrl(rawSrc);
        overlay.classList.remove('hidden');
      }
    });
  }

  // Automatic Garbage Collector for LocalStorage Media Payloads
  cleanupOrphanedMedia() {
    const allNodes = this.nodeManager.getAllNodes();
    const activeMediaKeys = new Set();

    allNodes.forEach(node => {
      if (node.content) {
        const matches = node.content.matchAll(/localmedia:(media_img_[a-zA-Z0-9_]+)/g);
        for (const match of matches) {
          activeMediaKeys.add(match[1]);
        }
      }
    });

    // Also check current active text in editor textarea
    const textarea = document.getElementById('markdown-textarea');
    if (textarea && textarea.value) {
      const matches = textarea.value.matchAll(/localmedia:(media_img_[a-zA-Z0-9_]+)/g);
      for (const match of matches) {
        activeMediaKeys.add(match[1]);
      }
    }

    // Scan LocalStorage and purge unreferenced media
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith('media_img_')) {
        if (!activeMediaKeys.has(key)) {
          console.log(`[Media Garbage Collector] Purging deleted media payload: ${key}`);
          localStorage.removeItem(key);
        }
      }
    }
  }

  initUI() {
    const closeBtn = document.getElementById('btn-close-modal');
    closeBtn?.addEventListener('click', () => this.close());

    // Split-Screen Mode Toggle
    document.getElementById('btn-split-view')?.addEventListener('click', () => {
      this.modalEl.classList.toggle('split-view-active');
      const isSplit = this.modalEl.classList.contains('split-view-active');
      const splitPane = document.getElementById('split-preview-pane');
      if (splitPane) {
        splitPane.classList.toggle('hidden', !isSplit);
        if (isSplit) this.renderSplitPreview();
      }
    });

    // Tabs
    this.modalEl?.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.modalEl.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        this.modalEl.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));

        btn.classList.add('active');
        const tabId = 'tab-' + btn.dataset.tab;
        const targetTab = document.getElementById(tabId);
        targetTab?.classList.add('active');

        if (btn.dataset.tab === 'preview') {
          this.renderPreview();
        }
      });
    });

    // Node Color Accent Picker
    document.querySelectorAll('#node-color-picker .color-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        if (!this.activeNodeId) return;
        const color = chip.dataset.color;
        document.querySelectorAll('#node-color-picker .color-chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        this.nodeManager.updateNodeProperties(this.activeNodeId, { color });
      });
    });

    // Manual Title Input change
    document.getElementById('modal-node-title')?.addEventListener('input', (e) => {
      if (this.activeNodeId) {
        this.nodeManager.updateNodeProperties(this.activeNodeId, { title: e.target.value });
      }
    });

    // Auto-extract Title from Markdown Header (# Heading) & Live Stats
    document.getElementById('markdown-textarea')?.addEventListener('input', (e) => {
      if (!this.activeNodeId) return;

      const content = e.target.value;
      this.updateDocStats(content);

      if (this.modalEl.classList.contains('split-view-active')) {
        this.renderSplitPreview();
      }

      // Auto save indicator feedback
      const badge = document.getElementById('auto-save-badge');
      if (badge) {
        badge.textContent = '● Saving...';
        badge.classList.add('saving');
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => {
          badge.textContent = '● Saved';
          badge.classList.remove('saving');
        }, 400);
      }

      const headingMatch = content.match(/^#+\s+(.*$)/m);
      if (headingMatch && headingMatch[1].trim()) {
        const extractedTitle = headingMatch[1].trim();
        const titleInput = document.getElementById('modal-node-title');
        if (titleInput) titleInput.value = extractedTitle;

        this.nodeManager.updateNodeProperties(this.activeNodeId, { title: extractedTitle, content });
      } else {
        this.nodeManager.updateNodeProperties(this.activeNodeId, { content });
      }
    });

    document.getElementById('modal-btn-connect')?.addEventListener('click', () => {
      if (this.activeNodeId) {
        const sourceId = this.activeNodeId;
        this.close();
        this.constellationManager.startConnecting(sourceId);
      }
    });

    document.getElementById('modal-btn-focus-cam')?.addEventListener('click', () => {
      if (this.activeNodeId) {
        this.nodeManager.focusNode(this.activeNodeId);
      }
    });

    document.getElementById('modal-btn-delete')?.addEventListener('click', () => {
      if (this.activeNodeId) {
        this.nodeManager.deleteNode(this.activeNodeId);
        this.cleanupOrphanedMedia();
        this.close();
      }
    });

    document.getElementById('modal-btn-save')?.addEventListener('click', () => {
      this.cleanupOrphanedMedia();
      if (this.nodeManager.onStateChanged) this.nodeManager.onStateChanged();
      this.close();
    });
  }

  updateDocStats(content) {
    const words = (content || '').trim().split(/\s+/).filter(Boolean).length;
    const chars = (content || '').length;
    const readTime = Math.max(1, Math.ceil(words / 200));

    const statWords = document.getElementById('stat-doc-words');
    const statChars = document.getElementById('stat-doc-chars');
    const statRead = document.getElementById('stat-doc-readtime');

    if (statWords) statWords.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
    if (statChars) statChars.textContent = `${chars} chars`;
    if (statRead) statRead.textContent = `${readTime} min read`;
  }

  renderSplitPreview() {
    const splitOut = document.getElementById('split-preview-output');
    const textarea = document.getElementById('markdown-textarea');
    if (splitOut && textarea) {
      const rawMd = textarea.value || '';
      splitOut.innerHTML = this.parseMarkdown(rawMd);
      this.attachTagListeners(splitOut);
    }
  }


  initTemplates() {
    const templates = {
      task: '# Proje Görev Listesi\n\n- [ ] Ana mimariyi belirle\n- [ ] UI/UX tasarımını tamamla\n- [ ] Test senaryolarını çalıştır',
      idea: '# Yeni Fikir & Beyin Fırtınası\n\n> **Açıklama:** Bu fikir zihin haritası için ilham verici bir adımdır.\n\n### Önemli Noktalar:\n- Esnek 3D uzay kontrolü\n- Canlı verimlilik takibi',
      arch: '# Sistem Mimarisi\n\n```javascript\n// Modüler Yapı\nconst system = {\n  engine: "Three.js WebGL",\n  ui: "Glassmorphic Flat UI"\n};\n```',
      meeting: '# Toplantı Notları\n\n**Tarih:** ' + new Date().toLocaleDateString('tr-TR') + '\n**Katılımcılar:** Ekip\n\n### Alınan Kararlar:\n1. 3D Mind Universe canlı sürümü yayınlanacak.'
    };

    const textarea = document.getElementById('markdown-textarea');

    this.modalEl?.querySelectorAll('.preset-chip[data-tpl]').forEach(chip => {
      chip.addEventListener('click', () => {
        const tplKey = chip.dataset.tpl;
        if (templates[tplKey] && textarea) {
          textarea.value = templates[tplKey];
          textarea.dispatchEvent(new Event('input'));
          this.renderPreview();
        }
      });
    });
  }

  initToolbar() {
    const textarea = document.getElementById('markdown-textarea');
    if (!textarea) return;

    this.modalEl?.querySelectorAll('.tb-btn[data-md]').forEach(btn => {
      btn.addEventListener('click', () => {
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const text = textarea.value;

        const prefix = btn.dataset.md || '';
        const suffix = btn.dataset.mdEnd || '';

        const selectedText = text.substring(start, end);
        const replacement = prefix + selectedText + suffix;

        textarea.value = text.substring(0, start) + replacement + text.substring(end);
        textarea.focus();
        textarea.selectionStart = start + prefix.length;
        textarea.selectionEnd = start + prefix.length + selectedText.length;

        if (this.activeNodeId) {
          textarea.dispatchEvent(new Event('input'));
        }
      });
    });
  }

  initMediaUpload() {
    const fileInput = document.getElementById('media-file-input');
    const textarea = document.getElementById('markdown-textarea');

    const handleFile = (file) => {
      if (!file || !file.type.startsWith('image/')) return;

      const reader = new FileReader();
      reader.onload = async (e) => {
        const rawDataUrl = e.target.result;
        const mediaKey = 'media_img_' + Date.now() + '_' + Math.floor(Math.random() * 1000);

        await storageDB.setItem(mediaKey, rawDataUrl);
        try {
          localStorage.setItem(mediaKey, rawDataUrl);
        } catch (err) {
          console.warn('LocalStorage quota limit reached, stored in IndexedDB:', err);
        }

        const imageMarkdown = `\n![${file.name}](localmedia:${mediaKey})\n`;

        const start = textarea.selectionStart;
        textarea.value = textarea.value.substring(0, start) + imageMarkdown + textarea.value.substring(start);

        if (this.activeNodeId) {
          textarea.dispatchEvent(new Event('input'));
          this.renderPreview();
        }
      };
      reader.readAsDataURL(file);
    };

    fileInput?.addEventListener('change', (e) => {
      if (e.target.files[0]) handleFile(e.target.files[0]);
    });

    textarea?.addEventListener('dragover', (e) => e.preventDefault());
    textarea?.addEventListener('drop', (e) => {
      e.preventDefault();
      if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    });
  }

  initWhiteboardCanvas() {
    const canvas = document.getElementById('sketch-canvas');
    const clearBtn = document.getElementById('sketch-btn-clear');
    const saveBtn = document.getElementById('sketch-btn-save');
    const textarea = document.getElementById('markdown-textarea');
    if (!canvas || !clearBtn || !saveBtn || !textarea) return;

    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#64d2ff';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';

    let isDrawing = false;

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      const clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return { x: clientX - rect.left, y: clientY - rect.top };
    };

    const startDraw = (e) => {
      isDrawing = true;
      const pos = getPos(e);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
    };

    const draw = (e) => {
      if (!isDrawing) return;
      const pos = getPos(e);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    };

    const stopDraw = () => { isDrawing = false; };

    canvas.addEventListener('mousedown', startDraw);
    canvas.addEventListener('mousemove', draw);
    canvas.addEventListener('mouseup', stopDraw);
    canvas.addEventListener('mouseleave', stopDraw);

    canvas.addEventListener('touchstart', startDraw);
    canvas.addEventListener('touchmove', draw);
    canvas.addEventListener('touchend', stopDraw);

    clearBtn.addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });

    saveBtn.addEventListener('click', async () => {
      const dataUrl = canvas.toDataURL('image/png');
      const mediaKey = 'media_sketch_' + Date.now();
      await storageDB.setItem(mediaKey, dataUrl);
      try {
        localStorage.setItem(mediaKey, dataUrl);
      } catch (err) {}

      const sketchMd = `\n![Sketch Drawing](localmedia:${mediaKey})\n`;
      textarea.value += sketchMd;
      textarea.dispatchEvent(new Event('input'));
      if (this.nodeManager?.exportImportManager) {
        this.nodeManager.exportImportManager.showToast('Sketch Drawing Attached to Note!');
      }
    });
  }


  initVoiceDictation() {
    const dictateBtn = document.getElementById('btn-voice-dictate');
    const textarea = document.getElementById('markdown-textarea');
    if (!dictateBtn || !textarea) return;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      dictateBtn.style.display = 'none';
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'tr-TR';

    let isRecording = false;

    dictateBtn.addEventListener('click', () => {
      if (!isRecording) {
        try {
          recognition.start();
          isRecording = true;
          dictateBtn.classList.add('voice-rec-active');
          if (this.nodeManager?.exportImportManager) {
            this.nodeManager.exportImportManager.showToast('Listening... Speak your notes!');
          }
        } catch (err) {
          console.warn(err);
        }
      } else {
        recognition.stop();
        isRecording = false;
        dictateBtn.classList.remove('voice-rec-active');
      }
    });

    recognition.onresult = (e) => {
      const transcript = e.results[0][0].transcript;
      if (transcript) {
        const start = textarea.selectionStart;
        textarea.value = textarea.value.substring(0, start) + ' ' + transcript + ' ' + textarea.value.substring(start);
        textarea.dispatchEvent(new Event('input'));
      }
      isRecording = false;
      dictateBtn.classList.remove('voice-rec-active');
    };

    recognition.onerror = () => {
      isRecording = false;
      dictateBtn.classList.remove('voice-rec-active');
    };
  }

  initBookmarks() {
    const bmBtn = document.getElementById('btn-bookmark-node');
    bmBtn?.addEventListener('click', () => {
      if (!this.activeNodeId) return;
      const node = this.nodeManager.nodes.get(this.activeNodeId);
      if (!node) return;

      const isBookmarked = !node.isBookmarked;
      this.nodeManager.updateNodeProperties(this.activeNodeId, { isBookmarked });
      bmBtn.textContent = isBookmarked ? 'Bookmarked' : 'Bookmark';
      if (this.nodeManager.onStateChanged) this.nodeManager.onStateChanged();
    });
  }

  open(nodeId) {
    if (this.constellationManager) {
      this.constellationManager.clearHighlight();
    }

    const node = this.nodeManager.nodes.get(nodeId);
    if (!node || !this.modalEl) return;

    this.activeNodeId = nodeId;
    this.modalEl.classList.remove('hidden');

    const titleInput = document.getElementById('modal-node-title');
    const textarea = document.getElementById('markdown-textarea');

    if (titleInput) titleInput.value = node.title || '';
    if (textarea) textarea.value = node.content || '';

    const bmBtn = document.getElementById('btn-bookmark-node');
    if (bmBtn) bmBtn.textContent = node.isBookmarked ? 'Bookmarked' : 'Bookmark';

    // Set Color Accent Picker state
    const color = node.color || 'default';
    document.querySelectorAll('#node-color-picker .color-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.color === color);
    });

    this.updateDocStats(node.content || '');
    this.renderRelationshipInspector(nodeId);
    this.renderPreview();
    if (this.modalEl.classList.contains('split-view-active')) {
      this.renderSplitPreview();
    }
  }


  renderRelationshipInspector(nodeId) {
    const container = document.getElementById('relationship-inspector');
    if (!container) return;

    const connections = this.constellationManager.getAllConnections();
    const relatedConns = connections.filter(c => c.fromId === nodeId || c.toId === nodeId);

    if (relatedConns.length === 0) {
      container.innerHTML = '<em>No connected notes yet.</em>';
      return;
    }

    let html = '<div class="rel-chips-list">';
    relatedConns.forEach(c => {
      const otherId = c.fromId === nodeId ? c.toId : c.fromId;
      const otherNode = this.nodeManager.nodes.get(otherId);
      if (otherNode) {
        html += `<button type="button" class="rel-chip" data-id="${otherNode.id}">Link: ${otherNode.title}</button>`;
      }
    });
    html += '</div>';

    container.innerHTML = html;

    container.querySelectorAll('.rel-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.id;
        this.nodeManager.focusNode(targetId);
        this.open(targetId);
      });
    });
  }


  close() {
    this.cleanupOrphanedMedia();
    this.modalEl?.classList.add('hidden');
    this.activeNodeId = null;
    this.nodeManager.selectedNodeId = null;
    if (this.constellationManager) {
      this.constellationManager.clearHighlight();
    }
  }


  renderPreview() {
    const outputEl = document.getElementById('markdown-preview-output');
    const textarea = document.getElementById('markdown-textarea');
    if (!outputEl || !textarea) return;

    const rawMd = textarea.value || '';
    if (!rawMd.trim()) {
      outputEl.innerHTML = '<p class="empty-msg">No content entered yet.</p>';
      return;
    }

    outputEl.innerHTML = this.parseMarkdown(rawMd);
    this.attachTagListeners(outputEl);
  }

  attachTagListeners(container) {
    if (!container) return;
    container.querySelectorAll('.md-tag-badge').forEach(tagEl => {
      tagEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const tag = tagEl.dataset.tag;
        if (tag && this.nodeManager) {
          this.nodeManager.filterByTag(tag);
        }
      });
    });
  }

  parseMarkdown(md) {
    let html = md
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    html = html.replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>');

    // GitHub-Style Callout Blocks
    html = html.replace(/^&gt;\s+\[!NOTE\]\s*(.*$)/gim, '<div class="callout-box callout-note"><strong class="callout-title">ℹ️ Note</strong>$1</div>');
    html = html.replace(/^&gt;\s+\[!TIP\]\s*(.*$)/gim, '<div class="callout-box callout-tip"><strong class="callout-title">💡 Tip</strong>$1</div>');
    html = html.replace(/^&gt;\s+\[!WARNING\]\s*(.*$)/gim, '<div class="callout-box callout-warning"><strong class="callout-title">⚠️ Warning</strong>$1</div>');
    html = html.replace(/^&gt;\s+\[!IMPORTANT\]\s*(.*$)/gim, '<div class="callout-box callout-important"><strong class="callout-title">🚨 Important</strong>$1</div>');

    html = html.replace(/^### (.*$)/gim, '<h3>$1</h3>');
    html = html.replace(/^## (.*$)/gim, '<h2>$1</h2>');
    html = html.replace(/^# (.*$)/gim, '<h1>$1</h1>');

    // Parse image references (including localmedia: references resolved from LocalStorage)
    html = html.replace(/!\[(.*?)\]\((.*?)\)/g, (match, altText, srcUrl) => {
      const resolvedSrc = resolveMediaUrl(srcUrl);
      return `<img src="${resolvedSrc}" alt="${altText}" data-raw-src="${srcUrl}" />`;
    });

    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

    // Hashtags like #dev, #design
    html = html.replace(/(^|\s)#([a-zA-Z0-9_-]+)/g, '$1<span class="md-tag-badge" data-tag="#$2">#$2</span>');

    html = html.replace(/^&gt; (.*$)/gim, '<blockquote>$1</blockquote>');

    // Clean html checklist without emojis
    html = html.replace(/^- \[x\] (.*$)/gim, '<li class="done"><span class="check-box checked">✓</span> $1</li>');
    html = html.replace(/^- \[ \] (.*$)/gim, '<li><span class="check-box"></span> $1</li>');
    html = html.replace(/^- (.*$)/gim, '<li><span class="bullet-dot">•</span> $1</li>');

    html = html.replace(/(<li>.*<\/li>)/gi, '<ul>$1</ul>');
    html = html.replace(/\n\n/g, '</p><p>');

    return `<p>${html}</p>`;
  }
}

