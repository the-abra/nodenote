import { opusDuration } from './ogg-writer.js';
import { t } from '../../kernel/i18n.js';
import { icon } from '../../kernel/icons.js';
import { codecName, formatBytes, formatDuration } from './wav-encoder.js';

const stamp = seconds => formatDuration(seconds * 1000);
const rates = [1, 1.25, 1.5, 1.75, 2, .75];

export function audioCard({ key, title, file, src, type, size }, escape) {
  const label = name => `title="${escape(t(name))}" aria-label="${escape(t(name))}"`;
  const heading = title.replace(/ · \d+:\d\d \([^()]*\)$/, '') || title;
  return `<span class="md-audio-card" role="group" aria-label="${escape(title)}" data-audio-key="${escape(key)}">
    <button type="button" class="note-play" ${label('app.play')}>${icon('play')}</button>
    <span class="md-audio-title" title="${escape(title)}">${escape(heading)}</span>
    <span class="note-time"><span class="elapsed">00:00</span> / <span class="total">−−:−−</span></span>
    <span class="note-ruler"><input type="range" value="0" min="0" max="1" step=".01" disabled ${label('voice.seek')}></span>
    <span class="note-encoding">${escape(codecName(type))} · ${formatBytes(size)}</span>
    <span class="note-controls">
      <button type="button" class="note-rewind" ${label('voice.rewind')}>${icon('rewind')}</button>
      <button type="button" class="note-rate" ${label('voice.rate')}>1×</button>
      <a class="md-audio-dl" href="${escape(src)}" download="${escape(file)}" ${label('voice.download')}>${icon('export')}</a>
    </span>
    <audio hidden preload="none" src="${escape(src)}"></audio>
  </span>`;
}

function bindPlayer(card, signal, notify, blob) {
  const find = selector => card.querySelector(selector);
  const audio = find('audio');
  const play = find('.note-play');
  const rate = find('.note-rate');
  const seek = find('input');
  const total = find('.total');
  const elapsed = find('.elapsed');
  const media = window.mediaPlayer;
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal });
  let rateIndex = 0, length = 0, probing = false, exact = 0;
  const hint = card.getAttribute('aria-label').match(/ · (\d+):(\d\d) \([^()]*\)$/);
  const fallback = hint ? Number(hint[1]) * 60 + Number(hint[2]) : 0;

  function showPlayState() {
    const paused = audio.paused;
    card.classList.toggle('playing', !paused);
    play.innerHTML = icon(paused ? 'play' : 'pause');
    play.title = t(paused ? 'app.play' : 'app.pause');
    play.setAttribute('aria-label', play.title);
    if (paused) media?.resume(audio);
    else {
      media?.suspend(audio);
      for (const other of document.querySelectorAll('.md-audio-card audio')) {
        if (other !== audio && !other.paused) other.pause();
      }
    }
  }

  function progress() {
    if (probing) return;
    const time = audio.currentTime || 0;
    seek.value = time;
    elapsed.textContent = stamp(time);
    seek.setAttribute('aria-valuetext', stamp(time) + ' / ' + total.textContent);
    card.style.setProperty('--played', (length ? Math.min(100, time * 100 / length) : 0) + '%');
  }

  function duration() {
    const native = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallback;
    if (!native && !exact) return;
    length = exact || native;
    total.textContent = stamp(length);
    seek.max = length;
    seek.disabled = false;
    progress();
  }

  on(audio, 'durationchange', duration);
  on(audio, 'loadedmetadata', () => {
    // Some MediaRecorder WebM files have no declared duration. Seek the
    // local blob once to discover its end without decoding PCM into memory.
    duration();
    if (blob?.type.startsWith('audio/ogg')) {
      opusDuration(blob).then(seconds => {
        if (signal.aborted || !seconds) return;
        exact = seconds;
        duration();
      }).catch(() => {});
    } else if (audio.duration === Infinity && audio.paused) {
      probing = true;
      try { audio.currentTime = 1e8; } catch { probing = false; }
    }
  });
  on(audio, 'seeked', () => {
    if (!probing) return progress();
    probing = false;
    audio.currentTime = 0;
    duration();
  });
  on(audio, 'timeupdate', progress);
  on(audio, 'play', showPlayState);
  on(audio, 'pause', showPlayState);
  on(audio, 'ended', showPlayState);
  on(audio, 'error', () => { media?.resume(audio); play.title = t('voice.playError'); });
  on(play, 'click', async () => {
    if (!audio.paused) return audio.pause();
    if (probing || audio.ended) { probing = false; audio.currentTime = 0; }
    try { await audio.play(); }
    catch (error) {
      if (!signal.aborted && error.name !== 'AbortError') notify(t('voice.playError'));
    }
  });
  on(rate, 'click', () => {
    rateIndex = (rateIndex + 1) % rates.length;
    audio.playbackRate = rates[rateIndex];
    rate.textContent = rates[rateIndex] + '×';
    rate.setAttribute('aria-label', t('voice.rate') + ' · ' + rate.textContent);
  });
  on(find('.note-rewind'), 'click', () => {
    audio.currentTime = Math.max(0, audio.currentTime - 10);
    progress();
  });
  on(seek, 'input', () => {
    probing = false;
    audio.currentTime = seek.valueAsNumber;
    progress();
  });
  signal.addEventListener('abort', () => {
    audio.pause();
    media?.resume(audio);
    audio.removeAttribute('src');
    audio.load();
  }, { once: true });
  return audio;
}

export function mountPlayers(output, signal, notify, media) {
  const cards = output.querySelectorAll('.md-audio-card');
  if (!cards.length) return;
  const observer = typeof IntersectionObserver === 'function' && new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || signal.aborted) continue;
      target.querySelector('audio').preload = 'metadata';
      observer.unobserve(target);
    }
  });
  for (const card of cards) {
    const audio = bindPlayer(card, signal, notify, media[card.dataset.audioKey]?.blob);
    if (observer) observer.observe(card);
    else audio.preload = 'metadata';
  }
  if (observer) signal.addEventListener('abort', () => observer.disconnect(), { once: true });
}

