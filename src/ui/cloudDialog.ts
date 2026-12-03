import { cloudConfigured } from '../core/cloudConfig';
import { cloudError, cloudStatus, cloudUser, lastSyncAt, onCloudStatus, prepareCloud, signIn, signOut, syncNow, type CloudStatus } from '../core/cloud';

/** Short status for the menu badge. */
export function cloudBadge(s: CloudStatus = cloudStatus()): { text: string; color: string } {
  switch (s) {
    case 'off': return { text: '', color: '#7d86a8' };
    case 'signed-out': return { text: 'Guest: progress saved on this device only', color: '#7d86a8' };
    case 'loading': case 'syncing': return { text: 'Cloud: syncing…', color: '#5ec8ff' };
    case 'synced': return { text: 'Cloud: saved', color: '#7ee08a' };
    case 'offline': return { text: 'Cloud: offline, will sync later', color: '#ffd34d' };
    case 'error': return { text: 'Cloud: sync problem (open Cloud Save)', color: '#ff6b7f' };
  }
}

function ago(t?: number): string {
  if (!t) return 'not yet';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s} seconds ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(t).toLocaleString();
}

/**
 * Cloud Save dialog (plain HTML over the game, like the backup dialog): Google sign-in, sync status,
 * Sync now and Sign out. Firebase starts loading as soon as the dialog opens so the sign-in popup can
 * open straight from the tap (Safari on iPad blocks popups that open later).
 */
export function openCloudDialog(onClose: () => void): void {
  document.getElementById('ironline-cloud')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'ironline-cloud';
  wrap.style.cssText = 'position:fixed;inset:0;background:rgba(5,8,16,0.82);display:flex;align-items:center;justify-content:center;z-index:50;font-family:Inter,system-ui,sans-serif';
  const box = document.createElement('div');
  box.style.cssText = 'background:#1c2235;border:2px solid #3d4766;border-radius:14px;padding:22px;width:min(520px,92vw);color:#e9ecf5;box-shadow:0 12px 40px rgba(0,0,0,.5)';
  const title = document.createElement('div');
  title.style.cssText = 'font-size:22px;font-weight:700;margin-bottom:8px';
  title.textContent = 'Cloud Save';
  const note = document.createElement('div');
  note.style.cssText = 'font-size:14px;color:#9aa3c0;margin-bottom:12px;line-height:1.45';
  const who = document.createElement('div');
  who.style.cssText = 'font-size:16px;font-weight:600;margin:6px 0';
  const msg = document.createElement('div');
  msg.style.cssText = 'font-size:14px;min-height:20px;margin:6px 0 4px';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px';
  const button = (label: string, color: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = `background:${color};color:#fff;border:0;border-radius:10px;padding:10px 18px;font-size:15px;font-weight:600;cursor:pointer`;
    b.onclick = fn;
    return b;
  };
  let off = () => {};
  const close = () => { off(); wrap.remove(); onClose(); };
  let ready = false;

  const render = () => {
    row.replaceChildren();
    const s = cloudStatus();
    const user = cloudUser();
    const err = cloudError();
    if (!cloudConfigured()) {
      note.textContent = 'Cloud save is not set up on this copy of the game yet. Progress is saved on this device; use Stats & Backup to move it with a code.';
      who.textContent = '';
      msg.textContent = '';
    } else if (!user) {
      note.textContent = 'Sign in with Google to keep your rank, coins, Gems, towers and map stars in the cloud, and play with the same progress on your iPad, phone or computer. Your progress on this device is kept and combined with the cloud save. You can still play without signing in.';
      who.textContent = '';
      msg.style.color = err ? '#ff6b7f' : '#9aa3c0';
      msg.textContent = err || (ready ? '' : 'Loading…');
      const b = button('Sign in with Google', '#2f6fa8', () => {
        msg.style.color = '#9aa3c0'; msg.textContent = 'Waiting for Google…';
        signIn().catch(() => render());
      });
      b.disabled = !ready; b.style.opacity = ready ? '1' : '0.5';
      row.appendChild(b);
    } else {
      note.textContent = 'Your progress is saved to the cloud automatically and loads on any device where you sign in with the same Google account. It also keeps working offline and syncs when you are back online.';
      who.textContent = `Signed in as ${user.name || user.email || 'Google account'}${user.name && user.email ? ` (${user.email})` : ''}`;
      const colors: Record<CloudStatus, string> = { off: '#9aa3c0', 'signed-out': '#9aa3c0', loading: '#5ec8ff', syncing: '#5ec8ff', synced: '#7ee08a', offline: '#ffd34d', error: '#ff6b7f' };
      msg.style.color = colors[s];
      msg.textContent = s === 'syncing' || s === 'loading' ? 'Syncing…'
        : s === 'offline' ? `Offline. Progress is saved on this device and will sync when you are online. Last sync: ${ago(lastSyncAt())}.`
          : s === 'error' ? (err || 'Sync failed. Try again.')
            : `Saved to the cloud. Last sync: ${ago(lastSyncAt())}.`;
      row.appendChild(button('Sync now', '#3c7a4a', () => { void syncNow(); }));
      row.appendChild(button('Sign out', '#7a3b3b', () => {
        msg.style.color = '#9aa3c0'; msg.textContent = 'Signing out…';
        signOut().catch(() => render());
      }));
    }
    row.appendChild(button('Close', '#3d4a78', close));
  };
  off = onCloudStatus(() => render());
  render();
  prepareCloud().then(() => { ready = true; render(); });

  wrap.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  box.append(title, note, who, msg, row);
  wrap.appendChild(box);
  document.body.appendChild(wrap);
}
