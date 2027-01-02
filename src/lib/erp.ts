import { createContext, useContext } from 'react';
import type { Erp } from '../hooks/useErpStore';
import type { CurrencyCode } from '../types';
import { formatMoney } from '../utils/format';

export interface Ctx { store: Erp; displayCurrency: CurrencyCode; notify: (m: string) => void; go: (tab: any) => void; /** shows one record in a window, over whatever is on the screen */ open: (kind: string, id: string) => void }
export const ErpContext = createContext<Ctx | null>(null);
/** the company's data, what this person may do, and how to show money */
export function useErp() {
  const c = useContext(ErpContext)!;
  return { ...c, s: c.store.settings, can: c.store.can, money: (v: number) => formatMoney(v, c.displayCurrency) };
}
