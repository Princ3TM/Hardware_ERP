// Pages with typed work that has not been saved. Changing page asks first.
import { useEffect, useRef } from 'react';
import { askFirst } from './ask';
const open = new Set<object>();
export const LEAVE = ['What you typed has not been saved.', 'Leave Without Saving', { title: 'Leave without saving?', no: 'Keep Editing' }] as const;
export async function mayLeave(): Promise<boolean> { if (!open.size) return true; const y = await askFirst(...LEAVE); if (y) open.clear(); return y; }
/** for a page (not a window on top of it) that holds typed work */
export function useDirty(dirty: boolean) {
  const me = useRef({}); useEffect(() => { if (!dirty) return; const k = me.current; open.add(k); const f = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; }; window.addEventListener('beforeunload', f); return () => { open.delete(k); window.removeEventListener('beforeunload', f); }; }, [dirty]);
}
