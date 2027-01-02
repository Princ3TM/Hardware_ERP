/** the records that open in a window when they are clicked */
export const OPENS = new Set(['sale', 'document', 'payment', 'creditNote', 'layby', 'po', 'bill', 'expense', 'collection', 'adjustment', 'stockTransfer', 'product', 'bankTx', 'journal', 'advance', 'payRun', 'shift', 'hqCash', 'recurring', 'contractor', 'supplier', 'employee']);
/** why stock went up or down */
const MOVED: Record<string, string> = { sale: 'Sold', return: 'Came back', void: 'Sale voided', received: 'Goods in', count: 'Counted', opening: 'Opening stock', transfer: 'Moved', unpack: 'Pack opened', 'written off': 'Written off', collected: 'Collected', cost: 'Cost changed', edit: 'Corrected' };
export const movedWord = (k: string) => MOVED[k] || k;
