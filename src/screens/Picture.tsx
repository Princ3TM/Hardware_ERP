// The logo and the browser icon: the background comes off by itself, and the person sees it on light, dark and the menu colour before using it.
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Tick } from '../components/Kit';
import { cutOut, openPicture, toPng } from '../lib/cutout';

export const PictureCheck: React.FC<{ kind: 'logo' | 'icon'; src: File | string; onClose: () => void; onUse: (png: string, whole: HTMLCanvasElement) => void }> = ({ kind, src, onClose, onUse }) => {
  const [pic, setPic] = useState<HTMLCanvasElement | null>(null); const [bad, setBad] = useState(''); const [keep, setKeep] = useState(false); const [reach, setReach] = useState(36); const [inside, setInside] = useState(false); const what = kind === 'logo' ? 'Logo' : 'Icon';
  useEffect(() => { let on = true; openPicture(src).then((c) => on && setPic(c)).catch((e) => on && setBad((e as Error).message)); return () => { on = false; }; }, [src]);
  const cut = useMemo(() => (pic ? cutOut(pic, reach, inside) : null), [pic, reach, inside]); const use = !pic || !cut ? null : keep || !cut.ok ? pic : cut.canvas; const png = useMemo(() => (use ? toPng(use, kind) : ''), [use, kind]); const before = useMemo(() => (pic ? toPng(pic, kind) : ''), [pic, kind]);
  const show = (on: string, label: string, img = png) => <figure key={label} className="pic-show"><div style={{ background: on }}>{img && <img src={img} alt="" style={kind === 'icon' ? { width: 64, height: 64 } : undefined} />}</div><figcaption>{label}</figcaption></figure>;
  return <Modal title={kind === 'logo' ? 'Check the logo' : 'Check the browser icon'} wide own onClose={onClose} footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" disabled={!png} onClick={() => use && onUse(png, use)}>Use This {what}</button></>}>
    {bad ? <p role="alert">{bad}</p> : !pic || !cut ? <p>Opening the picture…</p> : <>
      <div className="pic-row">{show('repeating-conic-gradient(#dcdcdc 0% 25%, #ffffff 0% 50%) 0 0 / 18px 18px', 'Before', before)}{show('repeating-conic-gradient(#dcdcdc 0% 25%, #ffffff 0% 50%) 0 0 / 18px 18px', 'After. The squares show where it is clear')}</div>
      <div className="pic-row">{show('#ffffff', 'On paper')}{show('#171e26', kind === 'icon' ? 'On a dark tab' : 'On a dark screen')}</div>
      {!cut.ok ? <p className="rep-note" role="status">{cut.why}</p> : cut.already ? <p className="field-hint">This picture already has a clear background. Only the empty space around it was cut.</p> : <>
        <Tick on={!keep} set={(v) => setKeep(!v)} label="Remove the background" hint="Switch this off to keep the picture as it was" />
        {!keep && <><Tick on={inside} set={setInside} label="Also clear that colour inside the logo" hint="For example the middle of an O. Leave it off if parts of the logo are that colour" /><label className="field" style={{ maxWidth: 420, marginTop: 8 }}><span>How much to remove</span><input type="range" min={6} max={110} step={2} value={reach} aria-label="How much to remove" onChange={(e) => setReach(Number(e.target.value))} /><small className="field-hint">Move it left if parts of the logo vanish, or right if some background is left</small></label></>}</>}</>}
  </Modal>;
};
