import MarkdownIt from 'markdown-it';
import { collectImages, isAudio, isImage } from '../../kernel/storage.js';
import { audioExtension } from '../audio/wav-encoder.js';
import { icon } from '../../kernel/icons.js';
import { t } from '../../kernel/i18n.js';

const md = new MarkdownIt({ html:false, breaks:true });
export const escape = md.utils.escapeHtml;
const standardImage = md.renderer.rules.image;

md.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const image = tokens[index];
  const src = image.attrGet('src');
  if (/^(localmedia:|media:\/\/)/.test(src)) {
    const key = src.replace(/^(localmedia:|media:\/\/)/,'');
    const value = env.media[key];
    if (key.startsWith('media_audio_')) {
      if (!isAudio(value)) return `<em>${escape(t('md.missingAudio'))}</em>`;
      const alt = renderer.renderInlineAsText(image.children || [], options, env) || t('voice.defaultName');
      const dlName = `${alt.replace(/[^a-zA-Z0-9\p{L}_-]+/gu, '-').replace(/^-|-$/g, '') || 'voice-note'}.${audioExtension(value)}`;
      return `<div class="md-audio-card" data-audio-key="${escape(key)}"><div class="md-audio-head"><span class="md-audio-title">${escape(alt)}</span><a class="md-audio-dl" href="${value}" download="${escape(dlName)}" title="${escape(t('voice.download'))}" aria-label="${escape(t('voice.download'))}">${icon('export')}</a></div><audio controls preload="metadata" src="${value}"></audio></div>`;
    }
    if (!isImage(value)) return `<em>${escape(t('md.missingImage'))}</em>`;
    image.attrSet('src',value);
  }
  image.attrSet('loading','lazy');
  return standardImage(tokens,index,options,env,renderer);
};

md.renderer.rules.link_open = (tokens,index,options,env,renderer) => {
  env.link = true;
  tokens[index].attrSet('target','_blank');
  tokens[index].attrSet('rel','noreferrer noopener');
  return renderer.renderToken(tokens,index,options);
};
md.renderer.rules.link_close = (tokens,index,options,env,renderer) => {
  env.link = false;
  return renderer.renderToken(tokens,index,options);
};

// Extend only text tokens. Code, link targets, alt text and HTML attributes
// are never processed as wiki links or tags.
md.renderer.rules.text = (tokens, index, options, env) => {
  const text = escape(tokens[index].content);
  if (env.link || env.standalone) return text;
  return text.replace(/\[\[([^\[\]\n]+)\]\]|(^|\s)(#[\p{L}\p{M}\d_-]+)/gu, (all,wiki,gap,tag) => {
    if (wiki) return `<button class="wiki" data-wiki="${wiki}">${wiki}</button>`;
    return `${gap}<button class="md-tag-badge" data-tag="${tag}">${tag}</button>`;
  });
};

md.core.ruler.after('inline','tasks', state => {
  for (let i=1; i<state.tokens.length; i++) {
    const token = state.tokens[i];
    if (token.type !== 'inline' || token.children[0]?.type !== 'text') continue;
    const first = token.children[0];
    if (state.tokens[i-2]?.type === 'list_item_open') {
      const check = first.content.match(/^\[([ xX])\](?:\s|$)/);
      if (check) {
        first.content = first.content.slice(check[0].length);
        const done = check[1] !== ' ';
        state.tokens[i-2].attrSet('class',done ? 'task done' : 'task');
        const task = new state.Token('html_inline','',0);
        task.content = `<input type="checkbox" aria-label="${escape(t('md.taskAria'))}" data-line="${token.map[0]}"${done?' checked':''}${state.env.standalone?' disabled':''}> `;
        token.children.unshift(task);
      }
    }
    if (state.tokens[i-2]?.type === 'blockquote_open') {
      const titles = {
        NOTE: t('md.calloutNote'),
        TIP: t('md.calloutTip'),
        WARNING: t('md.calloutWarning'),
        IMPORTANT: t('md.calloutImportant')
      };
      const match = first.content.match(/^\[!(NOTE|TIP|WARNING|IMPORTANT)\]\s*/i);
      if (match) {
        const kind = match[1].toUpperCase();
        first.content = first.content.slice(match[0].length);
        state.tokens[i-2].attrSet('class','callout '+kind.toLowerCase());
        const title = new state.Token('html_inline','',0);
        title.content = `<strong>${titles[kind]}</strong> `;
        token.children.unshift(title);
      }
    }
  }
});

export async function renderMarkdown(content,standalone=false) {
  const media = await collectImages(content);
  return md.render(content,{media,standalone});
}

