import { useMemo, useState } from 'react';
import { fmtShort } from '../utils/dates';
import { reportSlots, reportWeek } from '../utils/reportQueue';

import { ReportChecks } from './ReportChecks';

function Checks({ rows, owner, ...props }) {
  const slots = useMemo(() => rows.flatMap(({booking,date}) => reportSlots(owner,booking,date)),[rows,owner]);
  return <ReportChecks slots={slots} {...props} />;
}

export default function ReportReview({ progress, bookings, today, current, owner, go, onChange }) {
  const [page, setPage] = useState(0);
  const week = useMemo(() => reportWeek(bookings, today, page), [bookings, today, page]);
  const currentRows = useMemo(() => current.map(booking => ({ booking, date: today })), [current, today]);
  const open = ({booking, date, index, key}) => {
    const draftId = progress?.get(key)?.draftId;
    go('report-card', { visit: { id: booking.id, date, index }, ...(draftId ? { draftId } : {}) });
  };
  return <>
    <Checks progress={progress} onChange={onChange} title="Today's reports" owner={owner} rows={currentRows} open={open} />
    <details className="review-group">
      <summary>Earlier reports</summary>
      <div className="review-row">
        <button className="btn btn-ghost" onClick={() => setPage(n => n+1)}>Earlier week</button>
        <button className="btn btn-ghost" disabled={!page} onClick={() => setPage(n => n-1)}>Later week</button>
      </div>
      <Checks onChange={onChange} key={page} title={fmtShort(week.firstDate) + ' – ' + fmtShort(week.lastDate)} rows={week.rows} owner={owner} open={open} />
    </details>
    <small>Reports are optional. Check your messages before sending one again.</small>
  </>;
}
