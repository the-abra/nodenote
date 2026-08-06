export class GameHudController {
  constructor(gameEngine, exportImportManager) {
    this.gameEngine = gameEngine;
    this.exportImportManager = exportImportManager;

    this.hudContainerEl = null;
    this.missionContainerEl = null;

    this.initHUDDOM();
    this.initLoop();
  }

  initHUDDOM() {
    // 1. Top-Left Resource & Rank HUD
    this.hudContainerEl = document.createElement('div');
    this.hudContainerEl.className = 'game-hud-bar';
    this.hudContainerEl.innerHTML = `
      <div class="hud-item energy-box">
        <svg class="lucide-icon text-amber" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
        <span class="hud-val" id="game-au-energy">500 AU</span>
        <span class="hud-rate text-green" id="game-au-rate">+10/s</span>
      </div>
      <div class="hud-item rank-box">
        <span class="hud-rank" id="game-rank-badge">Seviye 1: Zihin Keşifçisi</span>
      </div>
    `;
    document.body.appendChild(this.hudContainerEl);

    // 2. Top-Right Mission Tracker Widget
    this.missionContainerEl = document.createElement('div');
    this.missionContainerEl.className = 'game-mission-panel';
    this.missionContainerEl.innerHTML = `
      <div class="mission-header">
        <span>Kozmik Görevler</span>
        <span class="badge" id="mission-status-badge">Aktif</span>
      </div>
      <div class="mission-body">
        <div class="mission-title" id="active-mission-title">İlk Kıvılcım</div>
        <div class="mission-desc" id="active-mission-desc">Uzayda 2 node oluştur ve birbirine bağla</div>
        <button class="btn btn-sm btn-primary hidden" id="btn-claim-mission">Ödülü Al (+400 AU)</button>
      </div>
    `;
    document.body.appendChild(this.missionContainerEl);

    document.getElementById('btn-claim-mission')?.addEventListener('click', () => {
      const activeM = this.gameEngine.getActiveMission();
      if (activeM) {
        const res = this.gameEngine.claimMission(activeM.id);
        if (this.exportImportManager) {
          this.exportImportManager.showToast(res.msg, !res.success);
        }
      }
    });
  }

  initLoop() {
    const updateTick = () => {
      requestAnimationFrame(updateTick);
      this.updateHUD();
    };
    requestAnimationFrame(updateTick);
  }

  updateHUD() {
    const energyEl = document.getElementById('game-au-energy');
    const rateEl = document.getElementById('game-au-rate');
    const rankEl = document.getElementById('game-rank-badge');

    if (energyEl) energyEl.textContent = `${Math.floor(this.gameEngine.auEnergy)} AU`;
    if (rateEl) rateEl.textContent = `+${this.gameEngine.auRate}/s`;
    if (rankEl) rankEl.textContent = this.gameEngine.cosmicRank;

    // Mission Widget Update
    const activeM = this.gameEngine.getActiveMission();
    const titleEl = document.getElementById('active-mission-title');
    const descEl = document.getElementById('active-mission-desc');
    const claimBtn = document.getElementById('btn-claim-mission');
    const statusBadge = document.getElementById('mission-status-badge');

    if (activeM) {
      if (titleEl) titleEl.textContent = activeM.title;
      if (descEl) descEl.textContent = activeM.desc;

      if (activeM.readyToClaim && !activeM.completed) {
        if (claimBtn) {
          claimBtn.textContent = `Ödülü Al (+${activeM.reward} AU)`;
          claimBtn.classList.remove('hidden');
        }
        if (statusBadge) {
          statusBadge.textContent = 'Hazır!';
          statusBadge.style.color = 'var(--accent-green)';
        }
      } else if (activeM.completed) {
        if (claimBtn) claimBtn.classList.add('hidden');
        if (statusBadge) {
          statusBadge.textContent = 'Tamamlandı';
          statusBadge.style.color = 'var(--accent-blue)';
        }
      } else {
        if (claimBtn) claimBtn.classList.add('hidden');
        if (statusBadge) {
          statusBadge.textContent = 'Aktif';
          statusBadge.style.color = 'var(--text-secondary)';
        }
      }
    }
  }
}
