import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ImagePlus, Package, Trash2 } from 'lucide-react';
import type { Product } from '../types';
import { picUrl, type ItemPic } from '../lib/pics';
import { Camera } from '../components/Kit';

/** the main picture of an item, or nothing at all when `quiet` and there is none */
export const Pic: React.FC<{ p?: Pick<Product, 'name' | 'pics'>; size?: number; quiet?: boolean }> = ({ p, size = 40, quiet }) => {
  const u = p?.pics?.[0]?.thumb || p?.pics?.[0]?.url || ''; const [src, setSrc] = useState(/^(https?|blob):/.test(u) ? u : ''); const [bad, setBad] = useState(false); useEffect(() => { let on = true; setBad(false); if (!u) setSrc(''); else void picUrl(u).then((x) => on && setSrc(x)).catch(() => on && setBad(true)); return () => { on = false; }; }, [u]);
  if (!src || bad) return quiet ? null : <span className="pic pic-none" style={{ width: size, height: size }} aria-hidden="true"><Package size={size / 2.4} /></span>; return <img className="pic" src={src} alt="" loading="lazy" style={{ width: size, height: size }} onError={() => setBad(true)} />; // without internet the picture is simply left out
};
export type Staged = ItemPic | File;
const One: React.FC<{ x: Staged; n: number; first: () => void; drop: () => void }> = ({ x, n, first, drop }) => {
  const [src, setSrc] = useState(''); useEffect(() => { if (x instanceof File) { const u = URL.createObjectURL(x); setSrc(u); return () => URL.revokeObjectURL(u); } void picUrl(x.thumb || x.url).then(setSrc).catch(() => undefined); return undefined; }, [x]);
  return <div className="pic-card">{src ? <img className="pic" src={src} alt={`Picture ${n + 1}`} /> : <span className="pic pic-none" style={{ width: 112, height: 112 }} />}<div>{n === 0 ? <b>Main picture</b> : <button type="button" className="btn btn-sm" title="Make this the main picture" aria-label={`Make picture ${n + 1} the main one`} onClick={first}><ArrowLeft size={12} /> Main</button>}<button type="button" className="btn btn-sm btn-danger-ghost" aria-label={`Remove picture ${n + 1}`} onClick={drop}><Trash2 size={12} /></button></div></div>;
};
/** up to six pictures of an item. Nothing is sent until the item is saved */
export const PicBox: React.FC<{ list: Staged[]; set: (l: Staged[]) => void; web?: boolean }> = ({ list, set, web }) => {
  const box = useRef<HTMLInputElement>(null); const add = (f: File[]) => set([...list, ...f.filter((x) => x.type.startsWith('image/'))].slice(0, 6));
  return <div className="field" style={{ gridColumn: '1 / -1' }}><span className="field-name">Pictures</span><div className="pic-row">{list.map((x, n) => <One key={x instanceof File ? `${x.name}${x.lastModified}${x.size}` : x.url} x={x} n={n} first={() => set([x, ...list.filter((y) => y !== x)])} drop={() => set(list.filter((y) => y !== x))} />)}</div>
    {list.length < 6 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: list.length ? 8 : 0 }}><input ref={box} type="file" hidden multiple accept="image/*" aria-label="Choose pictures" onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ''; if (l.length) add(l); }} /><button type="button" className="btn" onClick={() => box.current?.click()}><ImagePlus size={14} /> {list.length ? 'Add another' : 'Add a picture'}</button><Camera big onShot={(f) => add([f])} /></div>}
    <small className="field-hint">Up to 6, made smaller by BuildForge. {web ? 'The website shows the same pictures.' : 'Shown in the stock list and at the till.'} Use your own photos or ones you may use, not pictures taken from another shop’s website.</small></div>;
};
