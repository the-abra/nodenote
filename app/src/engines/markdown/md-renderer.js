import { collectImages, isAudio, isImage } from '../../kernel/storage.js';
import { audioExtension } from '../audio/wav-encoder.js';
import { audioCard } from '../audio/note-player.js';
import { t } from '../../kernel/i18n.js';
import { escapeHtml, parseMarkdown } from './md-parser.js';

export const escape = escapeHtml;

const CALLOUT_KEYS = {
  NOTE: 'md.calloutNote',
  TIP: 'md.calloutTip',
  WARNING: 'md.calloutWarning',
  IMPORTANT: 'md.calloutImportant'
};
const UNSAFE_IMG_RE = /^(?:javascript|vbscript):/i;
const WIKI_TAG_RE = /\[\[([^\[\]\n]+)\]\]|(^|\s)(#[\p{L}\p{M}\d_-]+)/gu;

function renderImage(alt, src, media, standalone) {
  if (/^(localmedia:|media:\/\/)/.test(src)) {
    const key = src.replace(/^(localmedia:|media:\/\/)/, '');
    const value = media[key];
    const url = standalone ? value : value?.src;
    if (key.startsWith('media_audio_')) {
      if (!url || (standalone && !isAudio(value))) return `<em>${escape(t('md.missingAudio'))}</em>`;
      if (standalone) return `<audio controls preload="none" src="${escape(url)}"></audio>`;
      const title = alt.trim() || t('voice.defaultName');
      const file = (title.replace(/[^a-zA-Z0-9\p{L}_-]+/gu, '-').replace(/^-|-$/g, '') || 'voice-note') +
        '.' + audioExtension(value.type);
      return audioCard({ key, title, file, ...value }, escape);
    }
    if (!url || (standalone && !isImage(value))) return `<em>${escape(t('md.missingImage'))}</em>`;
    return `<img src="${escape(url)}" alt="${escape(alt)}" loading="lazy">`;
  }
  if (UNSAFE_IMG_RE.test(src.trim())) return escape(alt);
  return `<img src="${escape(src)}" alt="${escape(alt)}" loading="lazy">`;
}

export async function renderMarkdown(content, standalone = true, media = null) {
  const resolved = media ?? await collectImages(content);
  return parseMarkdown(content, {
    standalone,
    renderImage: (alt, src) => renderImage(alt, src, resolved, standalone),
    calloutTitle: kind => t(CALLOUT_KEYS[kind]),
    taskAria: () => t('md.taskAria'),
    formatText: (text, inLink) => {
      if (inLink || standalone) return text;
      return text.replace(WIKI_TAG_RE, (_, wiki, gap, tag) =>
        wiki ? `<button class="wiki" data-wiki="${wiki}">${wiki}</button>`
          : `${gap}<button class="md-tag-badge" data-tag="${tag}">${tag}</button>`
      );
    }
  });
}
