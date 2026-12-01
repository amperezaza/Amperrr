/**
 * Balance audit (run with AUDIT=1): the spreadsheet-style checks tower defense designers use.
 * 1. Towers: DPS per cost, weighted by road coverage (range is the strongest stat).
 * 2. Enemies: a "danger" score (HP 2, speed 2, attack 1, adjusted for armor/shield) vs bounty.
 * 3. Waves: "live mass" (total effective HP) per wave vs cash the player has earned by then.
 * 4. Counters: every threat type should have at least two answers, one of them early.
 */
import { describe, it } from 'vitest';
import { DIFFICULTIES, ECONOMY, MODS, TOWER_COMBAT, waveHpScale } from '../src/config/game';
import { ENEMIES, type EnemyId } from '../src/config/enemies';
import { TOWERS, TOWER_ORDER, type TowerId } from '../src/config/towers';
import { modeWaves } from '../src/config/waves';
import { TOWER_RANKS, GEM_RANKS } from '../src/core/meta';
import { Economy } from '../src/sim/economy';
import { computeStats } from '../src/sim/upgrades';
import { wavesFor } from '../src/sim/World';

const run = process.env.AUDIT ? describe : describe.skip;
const pad = (s: string | number, n: number) => String(s).padStart(n);

export function towerValue(id: TowerId, tiers: [number, number]) {
  const d = TOWERS[id];
  const s = computeStats(d, tiers);
  const cost = d.cost + d.paths[0].tiers.slice(0, tiers[0]).reduce((a, u) => a + u.cost, 0) + d.paths[1].tiers.slice(0, tiers[1]).reduce((a, u) => a + u.cost, 0);
  const targets = Math.max(1, s.pellets ? Math.min(s.pellets, 3) : 1) * s.multishot * (s.chains > 1 ? 1 + (s.chains - 1) * 0.5 : 1) * (s.splash > 0 ? 1 + s.splash / 60 : 1);
  const single = s.damage * (s.pellets ? Math.ceil(s.pellets / 2) : 1) * s.fireRate + s.burn;
  const dps = single * targets;
  // Road coverage grows about linearly with range on a winding road; 135 (Rifle) = 1.
  const cover = s.range / 135;
  return { cost, single, dps, value: (dps * cover) / cost * 100, range: s.range, s };
}

run('balance audit', () => {
  it('towers: DPS x coverage per 100 cash, base and fully upgraded', () => {
    const rows: string[] = [];
    for (const id of TOWER_ORDER) {
      if (['support', 'income'].includes(TOWERS[id].kind)) continue;
      const b = towerValue(id, [0, 0]), a = towerValue(id, [4, 2]), c = towerValue(id, [2, 4]);
      rows.push(`${id.padEnd(9)} rank ${pad(TOWER_RANKS[id] ?? GEM_RANKS[id] ?? 1, 2)} | base $${pad(b.cost, 4)} dps ${pad(b.dps.toFixed(0), 4)} val ${pad(b.value.toFixed(1), 5)} | A $${pad(a.cost, 5)} dps ${pad(a.dps.toFixed(0), 5)} val ${pad(a.value.toFixed(1), 5)} | B $${pad(c.cost, 5)} dps ${pad(c.dps.toFixed(0), 5)} val ${pad(c.value.toFixed(1), 5)}`);
    }
    console.log('AUDIT towers\n' + rows.join('\n'));
  });

  it('enemies: danger vs bounty', () => {
    const base = ENEMIES.trooper;
    const danger = (id: EnemyId) => {
      const e = ENEMIES[id];
      const ehp = (e.hp + (e.shield ?? 0)) / (1 - e.armor) * (e.revive ? 1 + e.revive : 1) * (e.stealth ? 1.3 : 1) * (e.flying ? 1.15 : 1);
      const atk = e.attack ? e.attack.damage * e.attack.rate + (e.attack.pct ?? 0) * 150 * e.attack.rate : 0;
      const sp = e.speed || 20;
      return (2 * ehp / base.hp + 2 * sp / base.speed + (atk ? 1 + atk / 5 : 0)) / 4;
    };
    const d0 = danger('trooper'), r0 = base.reward;
    const rows = (Object.keys(ENEMIES) as EnemyId[]).map((id) => {
      const dz = danger(id) / d0, rw = ENEMIES[id].reward / r0;
      const ratio = rw / dz;
      return { id, line: `${id.padEnd(10)} danger x${dz.toFixed(2).padStart(6)}  bounty x${rw.toFixed(2).padStart(6)}  pay/danger ${ratio.toFixed(2)}${ratio < 0.6 ? '  << UNDERPAID' : ratio > 1.6 ? '  << OVERPAID' : ''}` };
    });
    console.log('AUDIT enemies\n' + rows.map((r) => r.line).join('\n'));
  });

  it('waves: live mass vs income, per mode', () => {
    for (const mode of ['regular', 'veteran', 'hardcore', 'nightmare'] as const) {
      const d = DIFFICULTIES[mode];
      const waves = wavesFor(modeWaves(mode, d.waves), d);
      let cash = Math.round(ECONOMY.startGold * d.startCash);
      const rows: string[] = [];
      let prev = 0;
      waves.forEach((wv, i) => {
        const n = i + 1;
        let mass = 0, bounty = 0;
        for (const g of wv.groups) {
          const e = ENEMIES[g.enemy], big = e.boss || e.miniBoss;
          const elite = g.mods?.includes('elite');
          const hp = e.hp * (big ? 1 : waveHpScale(n)) * (g.hpMul ?? 1) * d.enemyHp * (elite ? MODS.eliteHp : 1);
          const shield = (e.shield ?? 0) * hp / e.hp + (g.mods?.includes('shielded') ? hp * MODS.shield : 0);
          const armor = Math.min(0.8, e.armor + (g.mods?.includes('armored') ? MODS.armored : 0) + (elite ? MODS.eliteArmor : 0));
          mass += g.count * (hp / (1 - armor * 0.6) + shield) * (e.revive ? 1 + e.revive : 1);
          bounty += g.count * Math.round(e.reward * ECONOMY.rewardMul * d.rewardMul * (elite ? MODS.eliteReward : 1));
        }
        const jump = prev ? mass / prev : 1;
        rows.push(`w${pad(n, 2)} mass ${pad(Math.round(mass), 7)} cash-before ${pad(cash, 6)} mass/cash ${(mass / cash).toFixed(2).padStart(6)}${jump > 2.2 ? `  << SPIKE x${jump.toFixed(1)}` : ''}  ${wv.title ?? ''}`);
        prev = mass;
        cash += bounty + Economy.waveBonus(n);
      });
      console.log(`AUDIT waves ${mode}\n` + rows.join('\n'));
    }
  });

  it('counters: answers to each threat and the earliest rank', () => {
    const has = (pred: (s: ReturnType<typeof computeStats>) => boolean) => TOWER_ORDER.filter((id) => [[0, 0], [2, 0], [0, 2], [4, 2], [2, 4]].some((t) => pred(computeStats(TOWERS[id], t as [number, number]))));
    const threats: Record<string, TowerId[]> = {
      air: has((s) => s.hitsAir && s.damage > 0),
      stealth: has((s) => s.detect || s.auraDetect),
      armor: has((s) => s.armorPierce >= 0.3 || s.shredMax >= 0.3 || s.burn > 0),
      shields: has((s) => s.damageType === 'energy' && s.damage > 0),
      towerAttackers: has((s) => s.intercept > 0 || s.disarm > 0 || s.auraRepair > 0 || s.auraShield > 0),
      bosses: has((s) => s.bossBonus > 0),
    };
    const rk = (id: TowerId) => (id === 'rifle' ? 1 : TOWER_RANKS[id] ?? GEM_RANKS[id] ?? 1);
    console.log('AUDIT counters\n' + Object.entries(threats).map(([k, v]) => `${k.padEnd(15)} ${v.length} answers, earliest rank ${Math.min(...v.map(rk))}: ${v.join(', ')}`).join('\n'));
    void TOWER_COMBAT;
  });
});
