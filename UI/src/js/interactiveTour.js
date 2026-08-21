export class InteractiveTourController {
  constructor(nodeManager, sceneManager, markdownModal) {
    this.nodeManager = nodeManager;
    this.sceneManager = sceneManager;
    this.markdownModal = markdownModal;

    this.overlayEl = document.getElementById('tour-overlay');
    this.cardEl = document.getElementById('tour-card');
    this.currentStep = 0;

    this.steps = [
      {
        targetId: 'btn-add-node',
        title: '🪐 Create 3D Kinetic Nodes',
        content: 'Click "New Node" or press [N] to spawn glowing 3D kinetic nodes into the universe. Left-drag any node or label to reposition it freely in 3D space.',
        position: 'bottom'
      },
      {
        targetId: null,
        title: '📝 Markdown Drawer & Core Customization',
        content: 'Click any 3D node or title label to open the Right Drawer. Write rich Markdown, task checklists (- [ ]), and customize your core color in the Settings tab.',
        position: 'center'
      },
      {
        targetId: null,
        title: '🔗 3D Constellation Connections',
        content: 'Middle-click (wheel click) any node to activate 3D Connection Mode, then click any other node to link them with flowing neural energy lines!',
        position: 'center'
      },
      {
        targetId: 'btn-auto-organize',
        title: '🌌 3D Galaxy Auto-Organize',
        content: 'Click "Organize 3D" or press [O] to auto-arrange your notes into a harmonious Fibonacci spherical galaxy with smooth 3D physics.',
        position: 'bottom'
      },
      {
        targetId: 'universe-search-input',
        title: '🔍 Quick Note Search & Finder',
        content: 'Press [Ctrl + K] or type here to quickly find notes. Press Enter or click any result to focus the camera in 3D and open the editor drawer.',
        position: 'bottom'
      },

      {
        targetId: 'media-player-wrapper',
        title: '🎵 Continuous Music & Video Player',
        content: 'Enjoy continuous background music from 偽リノ城塞 with play/pause, volume adjustment (+/-), and infinite video looping at the bottom-left!',
        position: 'bottom'
      }
    ];



    this.initListeners();
  }

  initListeners() {
    document.getElementById('tour-btn-next')?.addEventListener('click', () => this.next());
    document.getElementById('tour-btn-prev')?.addEventListener('click', () => this.prev());
    document.getElementById('tour-btn-skip')?.addEventListener('click', () => this.finish());
  }

  autoStartIfFirstTime() {
    const hasSeen = localStorage.getItem('has_completed_interactive_tour');
    if (!hasSeen) {
      setTimeout(() => this.start(), 1200);
    }
  }

  start() {
    this.currentStep = 0;
    this.overlayEl?.classList.remove('hidden');
    this.renderStep();
  }

  renderStep() {
    const step = this.steps[this.currentStep];
    if (!step) return;

    const titleEl = document.getElementById('tour-title');
    const contentEl = document.getElementById('tour-content');
    const progressEl = document.getElementById('tour-progress');
    const prevBtn = document.getElementById('tour-btn-prev');
    const nextBtn = document.getElementById('tour-btn-next');

    if (titleEl) titleEl.textContent = step.title;
    if (contentEl) contentEl.textContent = step.content;
    if (progressEl) progressEl.textContent = `Step ${this.currentStep + 1} of ${this.steps.length}`;

    if (prevBtn) prevBtn.style.display = this.currentStep === 0 ? 'none' : 'inline-block';
    if (nextBtn) nextBtn.textContent = this.currentStep === this.steps.length - 1 ? 'Finish' : 'Next →';

    // Position spotlight over target element
    const spotlight = document.getElementById('tour-spotlight');
    if (step.targetId && spotlight) {
      const target = document.getElementById(step.targetId);
      if (target) {
        const rect = target.getBoundingClientRect();
        spotlight.style.top = `${rect.top - 6}px`;
        spotlight.style.left = `${rect.left - 6}px`;
        spotlight.style.width = `${rect.width + 12}px`;
        spotlight.style.height = `${rect.height + 12}px`;
        spotlight.style.display = 'block';
      } else {
        spotlight.style.display = 'none';
      }
    } else if (spotlight) {
      spotlight.style.display = 'none';
    }
  }

  next() {
    if (this.currentStep < this.steps.length - 1) {
      this.currentStep++;
      this.renderStep();
    } else {
      this.finish();
    }
  }

  prev() {
    if (this.currentStep > 0) {
      this.currentStep--;
      this.renderStep();
    }
  }

  finish() {
    localStorage.setItem('has_completed_interactive_tour', 'true');
    this.overlayEl?.classList.add('hidden');
    const spotlight = document.getElementById('tour-spotlight');
    if (spotlight) spotlight.style.display = 'none';
  }
}
