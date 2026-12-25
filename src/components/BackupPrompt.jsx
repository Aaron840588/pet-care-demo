import { useRef, useState } from 'react';
import { useData } from '../store/DataContext';
import { reminderDue } from '../utils/backupCheck';

export default function BackupPrompt({ settings }) {
  const { backupInfo, verifyBackup } = useData();
  const picker = useRef(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState('');
  const due = reminderDue(backupInfo);
  async function verify(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setChecking(true);
    setResult('');
    try {
      const check = await verifyBackup(file);
      setResult(check.matches ? 'Latest backup verified · ' + check.total + ' records.'
        : check.matches === false ? 'Different file. Choose the latest export from Downloads.'
        : 'Valid file, but an exact match could not be confirmed. Export again in Settings.');
    } catch {
      setResult('Could not verify this file. Choose the original JSON from Downloads.');
    } finally {
      setChecking(false);
    }
  }
  if (due) return <button className="backup-reminder" onClick={settings}>
    <span>Weekly backup due</span><strong>Open settings →</strong>
  </button>;
  return <>
    {!backupInfo.verified && <>
      <input aria-label="Verify latest backup file" hidden type="file" accept=".json,application/json" ref={picker} onChange={verify} />
      <button className="backup-reminder" disabled={checking} onClick={() => picker.current.click()}>
        <span>{checking ? 'Checking…' : 'Backup unverified'}</span><strong>Verify latest file</strong>
      </button>
    </>}
    {result && <p className="backup-status" role="status">{result}</p>}
  </>;
}
