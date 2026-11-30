import { ECONOMY } from '../config/game';

/** Tracks gold and lives. Pure logic, no rendering. */
export class Economy {
  gold: number;
  lives: number;
  totalEarned = 0;

  constructor(gold = ECONOMY.startGold, lives = ECONOMY.startLives) {
    this.gold = gold;
    this.lives = lives;
  }

  canAfford(cost: number): boolean { return this.gold >= cost; }

  spend(cost: number): boolean {
    if (cost < 0 || this.gold < cost) return false;
    this.gold -= cost;
    return true;
  }

  earn(amount: number): void {
    if (amount <= 0) return;
    this.gold += amount;
    this.totalEarned += amount;
  }

  loseLives(n: number): void { this.lives = Math.max(0, this.lives - n); }

  static waveBonus(wave: number): number { return ECONOMY.waveBonusBase + ECONOMY.waveBonusPerWave * wave; }
  static earlyBonus(wave: number): number { return ECONOMY.earlyCallBonusBase + ECONOMY.earlyCallBonusPerWave * wave; }
  static refund(invested: number, fresh: boolean): number {
    return fresh && ECONOMY.fullRefundBeforeWave ? invested : Math.floor(invested * ECONOMY.sellRefund);
  }
}
