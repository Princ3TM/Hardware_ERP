// What a strong password is. The app, the sign-in helper and the database (app.weak) use the same rules.
export const RULES: [string, (p: string) => boolean][] = [['10 letters and numbers or more', (p) => p.length >= 10 && p.length <= 72], ['A small letter', (p) => /[a-z]/.test(p)], ['A capital letter', (p) => /[A-Z]/.test(p)], ['A number', (p) => /[0-9]/.test(p)]];
const EASY = /passw[o0]rd|qwerty|princemart|buildforge|letmein|welcome|zimbabwe|macheke|12345|(.)\1{3}/;
/** why this password is not good enough, or nothing when it is. `who`: their name, mobile and email */
export function weak(pw: unknown, who = ''): string {
  const p = typeof pw === 'string' ? pw : ''; const s = p.toLowerCase(); if (p.length < 10) return 'Use at least 10 letters and numbers'; if (p.length > 72) return 'Use 72 letters or fewer'; if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/[0-9]/.test(p)) return 'Use a small letter, a capital letter and a number';
  if (EASY.test(s)) return 'That password is too easy to guess'; if (who.toLowerCase().split(/[^a-z0-9]+/).some((x) => x.length >= 4 && s.includes(x))) return 'Do not use your name or phone number in the password'; return '';
}
