import { TOWER_COMBAT } from '../config/game';
import { DEFAULT_STATS, type NumericStat, type TowerDef, type TowerStats, type UpgradeDef } from '../config/towers';

/** Tiers per path. */
export const MAX_TIER = 4;
/** Both paths may reach this tier; only one path may go beyond it. */
export const LOCK_TIER = 2;

export type Tiers = [number, number];
export type UpgradeStatus = 'ok' | 'max' | 'locked';

/** Whether path `p` can take its next tier, ignoring cash. */
export function upgradeStatus(tiers: Tiers, p: 0 | 1): UpgradeStatus {
  const next = tiers[p] + 1;
  if (next > MAX_TIER) return 'max';
  if (next > LOCK_TIER && tiers[1 - p] > LOCK_TIER) return 'locked';
  return 'ok';
}

/** True if a tier pair is reachable under the path rule. */
export function validTiers(t: Tiers): boolean {
  return t[0] >= 0 && t[1] >= 0 && t[0] <= MAX_TIER && t[1] <= MAX_TIER && !(t[0] > LOCK_TIER && t[1] > LOCK_TIER);
}

export function nextUpgrade(def: TowerDef, tiers: Tiers, p: 0 | 1): UpgradeDef | null {
  return tiers[p] < MAX_TIER ? def.paths[p].tiers[tiers[p]] : null;
}

/** Applies every owned tier: all adds, then all multipliers, then overrides. Order-independent. */
export function computeStats(def: TowerDef, tiers: Tiers): TowerStats {
  const s: TowerStats = { ...DEFAULT_STATS, ...def.base };
  const owned: UpgradeDef[] = [];
  for (const p of [0, 1] as const) for (let i = 0; i < tiers[p]; i++) owned.push(def.paths[p].tiers[i]);
  const num = s as unknown as Record<NumericStat, number>;
  for (const u of owned) for (const [k, v] of Object.entries(u.add ?? {})) num[k as NumericStat] += v as number;
  for (const u of owned) for (const [k, v] of Object.entries(u.mul ?? {})) num[k as NumericStat] *= v as number;
  for (const u of owned) Object.assign(s, u.set ?? {});
  // Every tier also reinforces the tower.
  s.hp *= 1 + TOWER_COMBAT.hpPerTier * (tiers[0] + tiers[1]);
  s.slow = Math.max(0.1, Math.min(1, s.slow));
  // Global tower power dial (see TOWER_COMBAT.damageMul).
  s.damage *= TOWER_COMBAT.damageMul;
  s.burn *= TOWER_COMBAT.damageMul;
  if ('unitDamage' in s) (s as { unitDamage: number }).unitDamage *= TOWER_COMBAT.damageMul;
  return s;
}

/** Cash spent on a tower with these tiers (purchase + upgrades). */
export function totalCost(def: TowerDef, tiers: Tiers): number {
  let c = def.cost;
  for (const p of [0, 1] as const) for (let i = 0; i < tiers[p]; i++) c += def.paths[p].tiers[i].cost;
  return c;
}

// ------------------------------------------------------------------ display helpers (pure, used by the UI and tests)

const pct = (v: number) => `${Math.round(v * 100)}%`;
const r0 = (v: number) => `${Math.round(v)}`;
const r1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** Numbers shown in the tower panel, with labels and formatting. Generic over every tower. */
const NUMERIC_LABELS: { key: NumericStat; label: string; fmt: (v: number) => string; show?: (s: TowerStats) => boolean }[] = [
  { key: 'hp', label: 'HP', fmt: r0 },
  { key: 'damage', label: 'Damage', fmt: r0, show: (s) => s.damage > 0 },
  { key: 'range', label: 'Range', fmt: r0, show: (s) => s.auraRadius === 0 || s.damage > 0 },
  { key: 'fireRate', label: 'Rate', fmt: (v) => `${r1(v)}/s`, show: (s) => s.damage > 0 },
  { key: 'pellets', label: 'Pellets', fmt: r0 },
  { key: 'splash', label: 'Splash', fmt: r0 },
  { key: 'multishot', label: 'Targets', fmt: r0, show: (s) => s.multishot > 1 },
  { key: 'chains', label: 'Chain', fmt: r0 },
  { key: 'armorPierce', label: 'Armor pierce', fmt: (v) => (v >= 1 ? 'all' : pct(v)) },
  { key: 'slow', label: 'Slow', fmt: (v) => pct(1 - v), show: (s) => s.slow < 1 },
  { key: 'slowDuration', label: 'Slow time', fmt: (v) => `${r1(v)}s`, show: (s) => s.slow < 1 },
  { key: 'critChance', label: 'Crit', fmt: pct },
  { key: 'burn', label: 'Burn', fmt: (v) => `${r0(v)}/s` },
  { key: 'stunChance', label: 'Stun', fmt: pct },
  { key: 'mark', label: 'Mark', fmt: (v) => `+${pct(v)}` },
  { key: 'shred', label: 'Shred', fmt: (v) => `${pct(v)}/hit` },
  { key: 'knockback', label: 'Knockback', fmt: r0 },
  { key: 'disarm', label: 'Disarm', fmt: (v) => `${r1(v)}s` },
  { key: 'airBonus', label: 'vs air', fmt: (v) => `${v >= 0 ? '+' : ''}${pct(v)}` },
  { key: 'bossBonus', label: 'vs boss', fmt: (v) => `+${pct(v)}` },
  { key: 'debuffBonus', label: 'vs slowed', fmt: (v) => `+${pct(v)}` },
  { key: 'intercept', label: 'Intercept', fmt: (v) => `${r1(v)}/s` },
  { key: 'armor', label: 'Toughness', fmt: pct },
  { key: 'thorns', label: 'Thorns', fmt: r0 },
  { key: 'selfRepair', label: 'Self-repair', fmt: (v) => `${r0(v)}/s` },
  { key: 'auraRadius', label: 'Aura', fmt: r0 },
  { key: 'auraDamage', label: 'Aura dmg', fmt: (v) => `+${pct(v)}` },
  { key: 'auraRate', label: 'Aura rate', fmt: (v) => `+${pct(v)}` },
  { key: 'auraRange', label: 'Aura range', fmt: (v) => `+${pct(v)}` },
  { key: 'auraRepair', label: 'Aura repair', fmt: (v) => `${r0(v)}/s` },
  { key: 'auraArmor', label: 'Aura armor', fmt: pct },
  { key: 'income', label: 'Cash per wave', fmt: (v) => `$${r0(v)}` },
  { key: 'bounty', label: 'Kill bonus', fmt: (v) => `+${pct(v)}` },
  { key: 'unitMax', label: 'Units', fmt: r0 },
  { key: 'unitHp', label: 'Unit HP', fmt: r0 },
  { key: 'unitEvery', label: 'Deploy every', fmt: (v) => `${r1(v)}s` },
  { key: 'unitRam', label: 'Ram', fmt: (v) => `${r0(v)}/s` },
  { key: 'unitRange', label: 'Gun range', fmt: r0, show: () => false },
  { key: 'unitSpeed', label: 'Flight speed', fmt: r0, show: (s) => s.unitSpeed > 0 && s.unitHp === 0 },
];
const FLAG_LABELS: { key: keyof TowerStats; on: string; off?: string }[] = [
  { key: 'hitsAir', on: 'Hits air', off: 'Can’t hit air' },
  { key: 'hitsGround', on: 'Hits ground', off: 'Air only' },
  { key: 'detect', on: 'Sees stealth' },
  { key: 'taunt', on: 'Draws enemy fire' },
  { key: 'auraDetect', on: 'Aura: stealth detection' },
  { key: 'auraEmpImmune', on: 'Aura: EMP immunity' },
];

/** Short stat summary lines for a tower's current stats. */
export function describeStats(s: TowerStats, kind: TowerDef['kind']): string[] {
  const parts: string[] = [];
  for (const l of NUMERIC_LABELS) {
    if (l.key === 'hp') continue;
    const v = s[l.key];
    if (l.show ? !l.show(s) : !v) continue;
    if (kind === 'support' && (l.key === 'damage' || l.key === 'fireRate')) continue;
    parts.push(`${l.label} ${l.fmt(v)}`);
  }
  const flags: string[] = [];
  if (kind !== 'support' && kind !== 'income') {
    if (!s.hitsGround) flags.push('Air only');
    else flags.push(s.hitsAir ? 'Hits air' : 'Ground only');
    if (s.detect) flags.push('Sees stealth');
  }
  if (s.taunt) flags.push('Draws fire');
  if (s.auraDetect) flags.push('Stealth aura');
  if (s.auraEmpImmune) flags.push('EMP-proof aura');
  return [...parts, ...flags];
}

/** Human-readable differences between two stat sets, e.g. "Damage 10 → 15", "+ Sees stealth". */
export function statDiff(a: TowerStats, b: TowerStats): string[] {
  const out: string[] = [];
  for (const l of NUMERIC_LABELS) {
    const x = a[l.key], y = b[l.key];
    if (Math.abs(x - y) < 1e-6) continue;
    if (l.key === 'slowDuration' && b.slow >= 1) continue;
    const fx = l.key === 'slow' && x >= 1 ? 'none' : l.fmt(x);
    out.push(`${l.label} ${fx} → ${l.fmt(y)}`);
  }
  for (const f of FLAG_LABELS) {
    if (a[f.key] === b[f.key]) continue;
    out.push(b[f.key] ? `+ ${f.on}` : `- ${f.off ?? f.on}`);
  }
  if (a.damageType !== b.damageType) out.push(`Damage type: ${b.damageType}`);
  return out;
}
