import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useErp } from '../lib/erp';
export interface BackupBrief { lastOk?: string; since: string; failed?: string }
export const when = (t: string) => new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Harare' });
/** what is wrong with the backups, or '' when all is well */
export const backupTrouble = (b?: BackupBrief | null) => (!b ? '' : b.failed ? 'The last backup did not work.' : Date.now() - new Date(b.lastOk || b.since).getTime() > 24.5 * 36e5 ? (b.lastOk ? 'There has been no backup in the last 24 hours.' : 'This company has never been backed up.') : '');
export const BackupWarning: React.FC = () => {
  const { store, go } = useErp(); const b = (store.settings as unknown as { backup?: BackupBrief }).backup; const t = store.currentRole === 'owner' ? backupTrouble(b) : ''; if (!t) return null;
  return <div className="alert-banner" role="alert"><span><AlertTriangle size={15} style={{ verticalAlign: -3 }} /> <b>{t}</b>{b?.failed && ` ${b.failed}.`}{b?.lastOk && ` Last good backup: ${when(b.lastOk)}.`}</span><button type="button" className="btn btn-sm" onClick={() => go('backups')}>Open Backups</button></div>;
};
