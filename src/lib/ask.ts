// "Are you sure?" in the app's own window. The browser's own question is blocked in some places, and then nothing would happen.
import { _t } from './text';
export function askFirst(message: string, yes = 'Yes'): Promise<boolean> {
  return new Promise((ok) => {
    const back = document.createElement('div'); back.className = 'modal-backdrop ask-first'; back.style.zIndex = '130';
    const card = document.createElement('div'); card.className = 'modal-card'; card.style.maxWidth = '420px'; card.setAttribute('role', 'alertdialog'); card.setAttribute('aria-modal', 'true');
    const body = document.createElement('div'); body.className = 'modal-body'; body.style.fontSize = '15px'; body.textContent = message; const foot = document.createElement('div'); foot.className = 'modal-footer';
    const old = document.activeElement as HTMLElement | null; const end = (v: boolean) => { document.removeEventListener('keydown', key, true); back.remove(); old?.focus?.(); ok(v); }; const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); end(false); } };
    const mk = (t: string, c: string, v: boolean) => { const b = document.createElement('button'); b.type = 'button'; b.className = c; b.textContent = t; b.onclick = () => end(v); foot.appendChild(b); return b; };
    mk(_t('Cancel'), 'btn', false); const y = mk(_t(yes), 'btn btn-primary', true); card.append(body, foot); back.appendChild(card); document.body.appendChild(back); document.addEventListener('keydown', key, true); y.focus();
  });
}
