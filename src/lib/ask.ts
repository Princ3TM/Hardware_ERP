// "Are you sure?" in the app's own window. The browser's own question is blocked in some places, and then nothing would happen.
import { _t } from './text';
/** `changes` lists what is different: name, old value, new value. `danger` is for things that cannot be undone. */
export function askFirst(message: string, yes = 'Yes', more: { title?: string; danger?: boolean; changes?: [string, string, string][]; no?: string } = {}): Promise<boolean> {
  return new Promise((ok) => {
    const back = document.createElement('div'); back.className = 'modal-backdrop ask-first'; back.style.zIndex = '130';
    const card = document.createElement('div'); card.className = 'modal-card'; card.style.maxWidth = '420px'; card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-modal', 'true');
    const body = document.createElement('div'); body.className = 'modal-body'; body.style.fontSize = '15px'; const p = document.createElement('p'); p.style.margin = '0'; p.style.whiteSpace = 'pre-line'; p.textContent = message; if (message) body.appendChild(p);
    if (more.title) { const h = document.createElement('div'); h.className = 'modal-header'; const t = document.createElement('h3'); t.style.cssText = 'margin:0;font-size:16px'; t.textContent = more.title; h.appendChild(t); card.appendChild(h); card.setAttribute('aria-label', more.title); }
    if (more.changes?.length) { card.style.maxWidth = '640px'; const w = document.createElement('div'); w.className = 'table-wrap'; w.style.marginTop = message ? '12px' : '0'; const tb = document.createElement('table'); tb.className = 'erp-table'; const row = (c: string[], tag: 'th' | 'td') => { const r = document.createElement('tr'); c.forEach((x) => { const d = document.createElement(tag); if (/^data:image\/(png|jpeg|webp);base64,/.test(x)) { const m = document.createElement('img'); m.src = x; m.alt = _t('Picture'); m.className = 'ask-pic'; d.appendChild(m); r.appendChild(d); return; } d.textContent = x || _t('Empty'); d.style.whiteSpace = 'pre-line'; d.style.overflowWrap = 'anywhere'; if (!x) d.style.opacity = '0.65'; r.appendChild(d); }); tb.appendChild(r); }; const fresh = !/Change/.test(yes) && more.changes.every((c) => !c[1]); row(fresh ? [_t('What'), _t('Detail')] : [_t('What'), _t('Was'), _t('Will be')], 'th'); more.changes.forEach((c) => row(fresh ? [c[0], c[2]] : c, 'td')); // nothing was there before, so only the new side is shown
 w.appendChild(tb); body.appendChild(w); }
    const foot = document.createElement('div'); foot.className = 'modal-footer';
    const old = document.activeElement as HTMLElement | null; const end = (v: boolean) => { document.removeEventListener('keydown', key, true); back.remove(); old?.focus?.(); ok(v); }; const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } };
    const mk = (t: string, c: string, v: boolean) => { const b = document.createElement('button'); b.type = 'button'; b.className = c; b.textContent = t; b.onclick = () => end(v); foot.appendChild(b); return b; };
    const n = mk(_t(more.no || 'Cancel'), 'btn', false); const y = mk(_t(yes), more.danger ? 'btn btn-danger' : 'btn btn-primary', true); card.append(body, foot); back.appendChild(card); document.body.appendChild(back); document.addEventListener('keydown', key, true); (more.danger ? n : y).focus();
  });
}
