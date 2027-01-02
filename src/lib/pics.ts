// Pictures of stock items. Made small on this device first, then kept in the open shop-pictures store that the website uses too.
import { isOnline, NetError, PRACTICE, practiceTools, supabase } from './db';
export interface ItemPic { url: string; thumb?: string; path?: string; small?: string }
async function draw(file: File, max: number, q: number): Promise<Blob> {
  let bmp: ImageBitmap; try { bmp = await createImageBitmap(file); } catch { throw new Error('That picture could not be opened. Use a JPG or PNG photo'); } const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, cv.width, cv.height); const b = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', q)); if (!b) throw new Error('That picture could not be used'); return b;
}
/** sends one picture and its small copy. The place and time a phone hides inside a photo are not sent */
export async function sendPic(org: string, file: File): Promise<{ path: string }> {
  if (!isOnline()) throw new NetError('Add the picture when the internet is back'); if (!file.type.startsWith('image/')) throw new Error('Choose a picture (JPG or PNG)'); const path = `items/${org}/${crypto.randomUUID()}.jpg`; const two: [string, Blob][] = [[path, await draw(file, 1200, 0.8)], [path.replace('.jpg', '-s.jpg'), await draw(file, 360, 0.75)]];
  for (const [p, b] of two) if (PRACTICE) await practiceTools().putFile(p, b, 'media'); else { const { error } = await supabase().storage.from('media').upload(p, b, { contentType: 'image/jpeg', cacheControl: '31536000' }); if (error) throw new Error('The picture could not be sent. Try again'); } return { path };
}
export async function dropPics(paths: string[]) { if (!paths.length) return; if (PRACTICE) for (const p of paths) await practiceTools().dropFile(p); else await supabase().storage.from('media').remove(paths); }
export const picUrl = (u: string): Promise<string> => (PRACTICE && !/^(https?|blob|data):/.test(u) ? practiceTools().fileUrl(u) : Promise.resolve(u));
