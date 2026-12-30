import { t } from '../../kernel/i18n.js';

const stepDefs = [
  ['.universe-name', 'tour.1.title', 'tour.1.body'],
  ['#btn-add-node', 'tour.2.title', 'tour.2.body'],
  [null, 'tour.3.title', 'tour.3.body'],
  [null, 'tour.4.title', 'tour.4.body'],
  ['#btn-connect', 'tour.5.title', 'tour.5.body'],
  ['#btn-auto-organize', 'tour.6.title', 'tour.6.body'],
  ['.menu-btn', 'tour.7.title', 'tour.7.body']
];

export class TourEngine {
  constructor() {
    this.overlay = document.getElementById('tour-overlay');
    this.next = document.getElementById('tour-btn-next');
    this.prev = document.getElementById('tour-btn-prev');
    this.next.addEventListener('click', () => {
      if (++this.index < stepDefs.length) this.show();
      else this.finish();
    });
    this.prev.addEventListener('click', () => { this.index--; this.show(); });
    document.getElementById('tour-btn-skip').addEventListener('click', () => this.finish());
  }

  start() {
    this.active = true;
    this.index = 0;
    this.overlay.classList.remove('hidden');
    this.show();
    this.next.focus({ preventScroll: true });
  }

  show() {
    const [target, titleKey, bodyKey] = stepDefs[this.index];
    document.querySelector('.spotlight')?.classList.remove('spotlight');
    if (target) document.querySelector(target)?.classList.add('spotlight');
    document.getElementById('tour-title').textContent = t(titleKey);
    document.getElementById('tour-content').textContent = t(bodyKey);
    document.getElementById('tour-progress').textContent = `${this.index + 1} / ${stepDefs.length}`;
    this.prev.hidden = !this.index;
    this.next.textContent = t(this.index === stepDefs.length - 1 ? 'common.finish' : 'common.next');
  }

  finish() {
    if (!this.active) return;
    this.active = false;
    this.overlay.classList.add('hidden');
    document.querySelector('.spotlight')?.classList.remove('spotlight');
  }
}
