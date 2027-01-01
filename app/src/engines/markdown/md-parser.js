// Zero-dependency, XSS-safe GFM Markdown parser (html: false, breaks: true).
// Preserves exact 0-based line indices for interactive task checkboxes.
const ESC_RE = /[&<>"']/g;
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = s => String(s ?? '').replace(ESC_RE, c => ESC_MAP[c]);

const FENCE_RE = /^( {0,3})(`{3,}|~{3,})([^\n]*)$/;
const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
const HR_RE = /^ {0,3}(?:([-*_])(?:[ \t]*\1){2,})[ \t]*$/;
const QUOTE_RE = /^ {0,3}> ?/;
const LIST_RE = /^([ \t]*)([-*+]|\d+[.)])[ \t]+(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const CALLOUT_RE = /^\[!(NOTE|TIP|WARNING|IMPORTANT)\]\s*/i;
const TASK_RE = /^\[([ xX])\](?:[ \t]+|$)/;
const SAFE_URL_RE = /^(?:https?:|mailto:|#|\/|\.\.?\/)/i;
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

function safeUrl(raw) {
  const url = raw.trim();
  if (!url) return null;
  if (SAFE_URL_RE.test(url)) return url;
  if (SCHEME_RE.test(url)) return null;
  return url;
}

function splitDest(inner) {
  const s = inner.trim();
  if (s.startsWith('<')) {
    const close = s.indexOf('>');
    if (close !== -1) return s.slice(1, close).trim();
  }
  const m = s.match(/^(\S+)/);
  return m ? m[1] : '';
}

function readParen(src, start) {
  let depth = 1, i = start;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === '\\' && i + 1 < src.length) { i += 2; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    i++;
  }
  return depth === 0 ? i - 1 : -1;
}

function formatEmphasis(text, hooks, inLink) {
  const re = /(\*\*\*|___)(?=\S)(.+?\S|\S)\1|(\*\*|__)(?=\S)(.+?\S|\S)\3|~~(?=\S)(.+?\S|\S)~~|\*(?=\S)([^*\n]+?\S|\S)\*|(?<![\p{L}\p{N}_])_(?=\S)([^_\n]+?\S|\S)_(?![\p{L}\p{N}_])/gu;
  let out = '', last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out += hooks.formatText(escapeHtml(text.slice(last, m.index)), inLink);
    if (m[1]) out += `<em><strong>${formatEmphasis(m[2], hooks, inLink)}</strong></em>`;
    else if (m[3]) out += `<strong>${formatEmphasis(m[4], hooks, inLink)}</strong>`;
    else if (m[5]) out += `<del>${formatEmphasis(m[5], hooks, inLink)}</del>`;
    else if (m[6]) out += `<em>${formatEmphasis(m[6], hooks, inLink)}</em>`;
    else out += `<em>${formatEmphasis(m[7], hooks, inLink)}</em>`;
    last = re.lastIndex;
  }
  if (last < text.length) out += hooks.formatText(escapeHtml(text.slice(last)), inLink);
  return out;
}

function renderInline(src, hooks, inLink = false) {
  let out = '', buf = '', i = 0;
  const flush = () => {
    if (!buf) return;
    out += formatEmphasis(buf, hooks, inLink);
    buf = '';
  };
  while (i < src.length) {
    const ch = src[i];
    if (ch === '\\' && i + 1 < src.length && /[\\`*_{}[\]()#+\-.!~|]/.test(src[i + 1])) {
      flush();
      out += escapeHtml(src[i + 1]);
      i += 2;
      continue;
    }
    if (ch === '`') {
      let ticks = 1;
      while (src[i + ticks] === '`') ticks++;
      const fence = src.slice(i, i + ticks);
      const close = src.indexOf(fence, i + ticks);
      if (close !== -1) {
        let code = src.slice(i + ticks, close);
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && /[^ ]/.test(code)) {
          code = code.slice(1, -1);
        }
        flush();
        out += `<code>${escapeHtml(code)}</code>`;
        i = close + ticks;
        continue;
      }
      buf += fence;
      i += ticks;
      continue;
    }
    if ((ch === '!' && src[i + 1] === '[') || ch === '[') {
      const isImg = ch === '!';
      const labelStart = isImg ? i + 2 : i + 1;
      let depth = 1, j = labelStart;
      while (j < src.length && depth > 0) {
        if (src[j] === '\\' && j + 1 < src.length) { j += 2; continue; }
        if (src[j] === '[') depth++;
        else if (src[j] === ']') depth--;
        j++;
      }
      if (depth === 0 && src[j] === '(') {
        const labelEnd = j - 1;
        const parenEnd = readParen(src, j + 1);
        if (parenEnd !== -1) {
          const label = src.slice(labelStart, labelEnd);
          const dest = splitDest(src.slice(j + 1, parenEnd));
          flush();
          if (isImg) {
            out += hooks.renderImage(label, dest);
          } else {
            const url = safeUrl(dest);
            if (url) {
              out += `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer noopener">${renderInline(label, hooks, true)}</a>`;
            } else {
              out += hooks.formatText(escapeHtml(label), inLink);
            }
          }
          i = parenEnd + 1;
          continue;
        }
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return out;
}

function splitTableRow(line) {
  const s = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') { cur += '|'; i++; }
    else if (s[i] === '|') { cells.push(cur.trim()); cur = ''; }
    else cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

function indentOf(s) {
  let n = 0;
  for (const ch of s) n += ch === '\t' ? 2 : 1;
  return n;
}

function parseList(lines, start, end, hooks, baseLine, baseIndent) {
  const firstMatch = LIST_RE.exec(lines[start]);
  const ordered = /\d/.test(firstMatch[2]);
  const tag = ordered ? 'ol' : 'ul';
  const items = [];
  let i = start;
  while (i < end) {
    const m = LIST_RE.exec(lines[i]);
    if (!m) break;
    const ind = indentOf(m[1]);
    if (ind < baseIndent) break;
    if (ind > baseIndent) break;
    if (/\d/.test(m[2]) !== ordered) break;
    const lineIdx = baseLine + i;
    let body = m[3];
    let cls = '', prefix = '';
    const task = TASK_RE.exec(body);
    if (task) {
      const done = task[1] !== ' ';
      cls = done ? ' class="task done"' : ' class="task"';
      prefix = `<input type="checkbox" aria-label="${escapeHtml(hooks.taskAria())}" data-line="${lineIdx}"${done ? ' checked' : ''}${hooks.standalone ? ' disabled' : ''}> `;
      body = body.slice(task[0].length);
    }
    i++;
    const subStart = i;
    while (i < end) {
      if (!lines[i].trim()) break;
      const nm = LIST_RE.exec(lines[i]);
      if (nm && indentOf(nm[1]) <= baseIndent) break;
      if (!nm && indentOf(lines[i].match(/^[ \t]*/)[0]) <= baseIndent) break;
      i++;
    }
    let inner = prefix + renderInline(body, hooks);
    if (subStart < i) {
      const subLines = lines.slice(subStart, i);
      const nested = parseBlocks(subLines, hooks, baseLine + subStart);
      if (nested) inner += '\n' + nested;
    }
    items.push(`<li${cls}>${inner}</li>`);
  }
  return { html: `<${tag}>\n${items.join('\n')}\n</${tag}>\n`, next: i };
}

function isBlockStart(lines, i, end) {
  const line = lines[i];
  if (!line.trim()) return true;
  if (FENCE_RE.test(line) || HEADING_RE.test(line) || HR_RE.test(line) || QUOTE_RE.test(line) || LIST_RE.test(line)) return true;
  if (i + 1 < end && line.includes('|') && TABLE_SEP_RE.test(lines[i + 1])) return true;
  return false;
}

function parseBlocks(lines, hooks, baseLine = 0) {
  const out = [];
  const end = lines.length;
  let i = 0;
  while (i < end) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const fence = FENCE_RE.exec(line);
    if (fence) {
      const marker = fence[2];
      const lang = fence[3].trim().split(/\s+/)[0];
      const closeRe = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`);
      const code = [];
      i++;
      while (i < end && !closeRe.test(lines[i])) code.push(lines[i++]);
      if (i < end) i++;
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      out.push(`<pre><code${cls}>${escapeHtml(code.join('\n'))}\n</code></pre>\n`);
      continue;
    }

    const head = HEADING_RE.exec(line);
    if (head) {
      const lvl = head[1].length;
      const text = (head[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '').trim();
      out.push(`<h${lvl}>${renderInline(text, hooks)}</h${lvl}>\n`);
      i++;
      continue;
    }

    if (HR_RE.test(line)) {
      out.push('<hr>\n');
      i++;
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const qStart = i;
      const inner = [];
      while (i < end && QUOTE_RE.test(lines[i])) inner.push(lines[i++].replace(QUOTE_RE, ''));
      const callout = inner.length ? CALLOUT_RE.exec(inner[0]) : null;
      if (callout) {
        const kind = callout[1].toUpperCase();
        const title = `<strong>${escapeHtml(hooks.calloutTitle(kind))}</strong> `;
        inner[0] = inner[0].slice(callout[0].length);
        const body = parseBlocks(inner, hooks, baseLine + qStart);
        const content = body.startsWith('<p>') ? `<p>${title}${body.slice(3)}` : `<p>${title}</p>\n${body}`;
        out.push(`<blockquote class="callout ${kind.toLowerCase()}">\n${content}</blockquote>\n`);
      } else {
        out.push(`<blockquote>\n${parseBlocks(inner, hooks, baseLine + qStart)}</blockquote>\n`);
      }
      continue;
    }

    if (i + 1 < end && line.includes('|') && TABLE_SEP_RE.test(lines[i + 1])) {
      const headers = splitTableRow(line);
      const aligns = splitTableRow(lines[i + 1]).map(c =>
        c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : ''
      );
      const alignAttr = idx => (aligns[idx] ? ` style="text-align:${aligns[idx]}"` : '');
      const thead = `<tr>${headers.map((h, idx) => `<th${alignAttr(idx)}>${renderInline(h, hooks)}</th>`).join('')}</tr>`;
      i += 2;
      const rows = [];
      while (i < end && lines[i].trim() && lines[i].includes('|')) {
        const cells = splitTableRow(lines[i++]);
        rows.push(`<tr>${headers.map((_, idx) => `<td${alignAttr(idx)}>${renderInline(cells[idx] ?? '', hooks)}</td>`).join('')}</tr>`);
      }
      out.push(`<table>\n<thead>\n${thead}\n</thead>\n<tbody>\n${rows.join('\n')}\n</tbody>\n</table>\n`);
      continue;
    }

    const listMatch = LIST_RE.exec(line);
    if (listMatch) {
      const res = parseList(lines, i, end, hooks, baseLine, indentOf(listMatch[1]));
      out.push(res.html);
      i = res.next;
      continue;
    }

    const para = [line];
    i++;
    while (i < end && !isBlockStart(lines, i, end)) para.push(lines[i++]);
    out.push(`<p>${para.map(l => renderInline(l.trimEnd(), hooks)).join('<br>\n')}</p>\n`);
  }
  return out.join('');
}

export function parseMarkdown(source, hooks) {
  const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
  return parseBlocks(lines, hooks, 0);
}
