// What may be typed into a box, for every number and phone box in BuildForge at once. The database checks the same things again.
const clean = (v: string) => v.trim().replace(/[ ().-]/g, '');
function one(v: string): string { // the number as it is kept, or an error in plain words
  let s = clean(v); if (!/^\+?[0-9]+$/.test(s)) throw new Error('A phone number has only numbers in it, such as 0771234567'); if (s.startsWith('00')) s = '+' + s.slice(2);
  if (s.startsWith('+') && !s.startsWith('+263')) { if (s.length >= 9 && s.length <= 16) return s; throw new Error('That phone number is not right. Check how many numbers it has'); }
  let d = s.startsWith('+263') ? s.slice(4) : s.startsWith('0') ? s.slice(1) : s.startsWith('263') && s.length >= 12 ? s.slice(3) : /^7[0-9]{8}$/.test(s) ? s : ''; if (!d && !/^(\+263|0)/.test(s)) throw new Error('Start with 0 or with +263, such as 0771234567 or +263771234567'); d = d.replace(/^0/, '');
  if (d.length < 9) throw new Error('That phone number is too short. It has 10 numbers when it starts with 0, such as 0771234567'); if (d.length > (d.startsWith('7') ? 9 : 10)) throw new Error('That phone number is too long. It has 10 numbers when it starts with 0, such as 0771234567'); return '+263' + d;
}
/** 0771234567 becomes +263771234567. Two numbers may be written with a / between them */
export const phoneOf = (v: string): string => v.split(/\s*[/,;]\s*/).filter((x) => x.trim()).map(one).join(' / ');
export const phoneWrong = (v: string): string => { try { phoneOf(v || ''); return ''; } catch (e) { return (e as Error).message; } };
/** an amount copied from somewhere else: "US$1,250.50" is 1250.50. Nothing if it is not clearly a number */
export function amountOf(v: string): string | null { const s = v.trim().replace(/^(US)?\$|^(USD|ZWG|ZiG)|(USD|ZWG|ZiG)$/gi, '').replace(/\s/g, ''); if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return s.replace(/,/g, ''); return /^-?(\d+(\.\d*)?|\.\d+)$/.test(s) ? s : null; }

const put = (t: HTMLInputElement, v: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(t, v); t.dispatchEvent(new Event('input', { bubbles: true })); };
const below = (t: HTMLInputElement) => t.min === '' || Number(t.min) < 0; const whole = (t: HTMLInputElement) => t.step !== '' && t.step !== 'any' && Number.isInteger(Number(t.step)) && Number.isInteger(Number(t.min || 0)); // a box without a step takes whole numbers only
const say = (t: HTMLInputElement) => { const why = t.value ? phoneWrong(t.value) : ''; if (t.validationMessage !== why) t.setCustomValidity(why); };
export function watchTyping() {
  const box = (e: Event) => (e.target instanceof HTMLInputElement ? e.target : null);
  document.addEventListener('beforeinput', (e) => { const t = box(e), d = (e as InputEvent).data; if (!t || !d || !(e as InputEvent).inputType.startsWith('insert')) return; if (t.type === 'number' ? /[^0-9.-]/.test(d) || (d.includes('-') && !below(t)) || (d.includes('.') && whole(t)) : t.type === 'tel' ? /[^0-9+ ()\-./,]/.test(d) : t.inputMode === 'numeric' && /[^0-9]/.test(d)) e.preventDefault(); }, true);
  document.addEventListener('paste', (e) => { const t = box(e); if (!t || t.readOnly || t.disabled || t.type !== 'number') return; const v = amountOf(e.clipboardData?.getData('text') || ''); e.preventDefault(); if (v !== null && (below(t) || !v.startsWith('-'))) put(t, v); }, true);
  document.addEventListener('wheel', (e) => { const t = box(e); if (t?.type === 'number' && t === document.activeElement) t.blur(); }, { capture: true, passive: true }); // rolling over a box must not change an amount
  const all = () => document.querySelectorAll<HTMLInputElement>('input[type=tel]').forEach(say); document.addEventListener('input', (e) => { const t = box(e); if (t?.type === 'tel') say(t); }, true); document.addEventListener('click', all, true); document.addEventListener('keydown', (e) => { if (e.key === 'Enter') all(); }, true);
}
