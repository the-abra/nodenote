export class GameEngine {
  constructor(nodeManager, constellationManager, onStateChanged) {
    this.nodeManager = nodeManager;
    this.constellationManager = constellationManager;
    this.onStateChanged = onStateChanged;

    this.auEnergy = 500; // Starting Thought Energy AU
    this.auRate = 0; // AU per second
    this.cosmicRank = 'Seviye 1: Zihin Keşifçisi';

    this.missions = [
      { id: 'm1', title: 'İlk Kıvılcım', desc: 'Uzayda 2 node oluştur ve birbirine bağla', reward: 400, completed: false },
      { id: 'm2', title: 'Düzenli Zihin', desc: 'Bir not içerisine kontrol listesi ekle (- [ ])', reward: 600, completed: false },
      { id: 'm3', title: 'Kozmik Mimar', desc: 'Bir gezegeni Seviye 2 yap (Terran Planet)', reward: 1000, completed: false },
      { id: 'm4', title: 'Galaktik Ağ', desc: 'Evrende toplam 5 bağlantı kur', reward: 2000, completed: false }
    ];

    this.initLoop();
  }

  initLoop() {
    // 1-second resource generation tick loop
    setInterval(() => {
      this.calculateRate();
      this.auEnergy += this.auRate;
      this.checkMissions();
      if (this.onStateChanged) this.onStateChanged();
    }, 1000);
  }

  calculateRate() {
    let rate = 10; // Base generation rate
    const nodes = this.nodeManager.getAllNodes();
    const connections = this.constellationManager.getAllConnections();

    nodes.forEach(n => {
      const lvl = n.level || 1;
      rate += lvl * 5;
    });

    rate += connections.length * 15;
    this.auRate = rate;

    // Rank Progression
    if (nodes.length >= 10 && connections.length >= 8) {
      this.cosmicRank = 'Seviye 4: Galaksi Hakimi';
    } else if (nodes.length >= 5 && connections.length >= 4) {
      this.cosmicRank = 'Seviye 3: Yıldız Sistem Mimarı';
    } else if (nodes.length >= 2) {
      this.cosmicRank = 'Seviye 2: Kozmik Zihin';
    } else {
      this.cosmicRank = 'Seviye 1: Zihin Keşifçisi';
    }
  }

  upgradeNode(id) {
    const node = this.nodeManager.nodes.get(id);
    if (!node) return { success: false, msg: 'Node bulunamadı' };

    const currentLvl = node.level || 1;
    if (currentLvl >= 4) return { success: false, msg: 'Maksimum seviyeye ulaşıldı!' };

    const upgradeCosts = { 1: 250, 2: 750, 3: 1800 };
    const cost = upgradeCosts[currentLvl] || 500;

    if (this.auEnergy < cost) {
      return { success: false, msg: `Yetersiz Enerji! Gerekli: ${cost} AU` };
    }

    this.auEnergy -= cost;
    const newLvl = currentLvl + 1;

    const textureMap = { 2: 'earth', 3: 'neptune', 4: 'white_dwarf' };
    this.nodeManager.updateNodeProperties(id, {
      level: newLvl,
      textureKey: textureMap[newLvl] || 'white_dwarf'
    });

    if (this.onStateChanged) this.onStateChanged();
    return { success: true, msg: `Gezegen Seviye ${newLvl}'e Yükseltildi!` };
  }

  checkMissions() {
    const nodes = this.nodeManager.getAllNodes();
    const connections = this.constellationManager.getAllConnections();

    // Mission 1: 2 connected nodes
    if (!this.missions[0].completed && nodes.length >= 2 && connections.length >= 1) {
      this.missions[0].readyToClaim = true;
    }

    // Mission 2: Checklist in note
    if (!this.missions[1].completed) {
      const hasChecklist = nodes.some(n => n.content.includes('- [ ]') || n.content.includes('- [x]'));
      if (hasChecklist) this.missions[1].readyToClaim = true;
    }

    // Mission 3: Upgrade 1 planet to Level 2
    if (!this.missions[2].completed) {
      const hasLvl2 = nodes.some(n => (n.level || 1) >= 2);
      if (hasLvl2) this.missions[2].readyToClaim = true;
    }

    // Mission 4: 5 connections
    if (!this.missions[3].completed && connections.length >= 5) {
      this.missions[3].readyToClaim = true;
    }
  }

  claimMission(missionId) {
    const m = this.missions.find(x => x.id === missionId);
    if (m && m.readyToClaim && !m.completed) {
      m.completed = true;
      m.readyToClaim = false;
      this.auEnergy += m.reward;
      if (this.onStateChanged) this.onStateChanged();
      return { success: true, msg: `${m.title} Tamamlandı! +${m.reward} AU Kazandınız!` };
    }
    return { success: false, msg: 'Görev henüz tamamlanmadı!' };
  }

  getActiveMission() {
    return this.missions.find(m => !m.completed) || this.missions[this.missions.length - 1];
  }
}
