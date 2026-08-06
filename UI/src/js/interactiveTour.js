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
        title: 'Create 3D Nodes',
        content: 'Click "New Node" or press [N] on your keyboard to create glowing 3D note spheres in 3D space.',
        position: 'bottom'
      },
      {
        targetId: 'universe-search-input',
        title: 'Command Palette & Search',
        content: 'Press [Ctrl + K] or type here to instantly search nodes, #tags, or run universe commands.',
        position: 'bottom'
      },
      {
        targetId: 'btn-auto-organize',
        title: '3D Galaxy Auto-Organize',
        content: 'Click "Organize 3D" or press [O] to switch layout between Sphere, Tree Pyramid, Orbital Clusters, and 3D Force Physics!',
        position: 'bottom'
      },
      {
        targetId: 'btn-analytics',
        title: 'Mind Map Analytics',
        content: 'View real-time note metrics, total word count, 3D connection density, and completed task progress.',
        position: 'bottom'
      },
      {
        targetId: null,
        title: 'Middle-Click 3D Connections',
        content: 'Middle-click (wheel click) any 3D node to activate 3D Connection Mode, then click a target node to connect them with 3D neural energy cables!',
        position: 'center'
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
