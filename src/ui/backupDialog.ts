import { exportSave, importSave } from '../core/meta';

/**
 * A plain HTML dialog over the game for the save backup code: a text box the player can copy
 * from (export) or paste into (import). HTML is used because copy and paste need a real text field.
 */
export function openBackupDialog(mode: 'export' | 'import', onClose: () => void): void {
  document.getElementById('ironline-backup')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'ironline-backup';
  wrap.style.cssText = 'position:fixed;inset:0;background:rgba(5,8,16,0.82);display:flex;align-items:center;justify-content:center;z-index:50;font-family:Inter,system-ui,sans-serif';
  const box = document.createElement('div');
  box.style.cssText = 'background:#1c2235;border:2px solid #3d4766;border-radius:14px;padding:22px;width:min(560px,92vw);color:#e9ecf5;box-shadow:0 12px 40px rgba(0,0,0,.5)';
  const title = document.createElement('div');
  title.style.cssText = 'font-size:22px;font-weight:700;margin-bottom:8px';
  const note = document.createElement('div');
  note.style.cssText = 'font-size:14px;color:#9aa3c0;margin-bottom:12px;line-height:1.4';
  const area = document.createElement('textarea');
  area.style.cssText = 'width:100%;height:140px;box-sizing:border-box;background:#0f1322;color:#e9ecf5;border:1px solid #3d4766;border-radius:8px;padding:10px;font:12px/1.4 monospace;resize:none';
  area.spellcheck = false;
  const msg = document.createElement('div');
  msg.style.cssText = 'font-size:14px;min-height:20px;margin:10px 0 4px';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;margin-top:8px';
  const button = (label: string, color: string, fn: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = `background:${color};color:#fff;border:0;border-radius:10px;padding:10px 18px;font-size:15px;font-weight:600;cursor:pointer`;
    b.onclick = fn;
    row.appendChild(b);
    return b;
  };
  const close = () => { wrap.remove(); onClose(); };

  if (mode === 'export') {
    title.textContent = 'Back up your save';
    note.textContent = 'This code holds your rank, coins, unlocked towers, perks, stats and map stars. Keep it somewhere safe, or paste it into Import on another device or browser.';
    area.value = exportSave();
    area.readOnly = true;
    button('Copy', '#3c7a4a', () => {
      area.select();
      const done = () => { msg.style.color = '#7ee08a'; msg.textContent = 'Copied.'; };
      if (navigator.clipboard) navigator.clipboard.writeText(area.value).then(done, () => { document.execCommand('copy'); done(); });
      else { document.execCommand('copy'); done(); }
    });
  } else {
    title.textContent = 'Restore a save';
    note.textContent = 'Paste a backup code. It replaces the progress on this device, then the game reloads.';
    area.placeholder = 'IRONLINE1:…';
    button('Restore', '#b5652b', () => {
      if (!importSave(area.value)) { msg.style.color = '#ff6b7f'; msg.textContent = 'That code is not a valid Ironline backup. Nothing was changed.'; return; }
      msg.style.color = '#7ee08a'; msg.textContent = 'Restored. Reloading…';
      setTimeout(() => location.reload(), 400);
    });
  }
  button('Close', '#3d4a78', close);
  wrap.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); });
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  box.append(title, note, area, msg, row);
  wrap.appendChild(box);
  document.body.appendChild(wrap);
  area.focus();
  if (mode === 'export') area.select();
}
