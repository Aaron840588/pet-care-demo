import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ImageDown } from 'lucide-react';
import { useData } from '../../store/DataContext';
import { Sheet } from '../../components/VisitTools';
import { useBackClose } from '../../utils/useBackClose';
import { periodSummary } from '../../utils/storyPeriod';
import { storyStats } from '../../utils/dayStory';
import { offsetDate } from '../../utils/visitPlanning';
import { calendarDate, fmtDate } from '../../utils/dates';
import { drawStory } from './storyArt';
import './dayStory.css';

export default function DayStory({ today, initialDate = today, synced }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useBackClose(open, close);
  return <>
    <button className="story-open" onClick={() => setOpen(true)}>
      <ImageDown size={19} /> Daily count & Story
    </button>
    {open && <Sheet title="Daily count & Story" close={close}>
      <DayDetails initialDate={initialDate} today={today} synced={synced} />
    </Sheet>}
  </>;
}

function DayDetails({ today, initialDate, synced }) {
  const { bookings, clients } = useData();
  const [date, setDate] = useState(initialDate);
  const [checkedOnly, setCheckedOnly] = useState(false);
  const [mode, setMode] = useState('Day');
  const valid = calendarDate(date);
  const summary = useMemo(() => valid && periodSummary(bookings, clients, valid, today, mode), [bookings, clients, valid, today, mode]);
  const move = next => { setDate(next); setCheckedOnly(false); };
  const achievement = mode === "Month" && checkedOnly ? summary?.achievement : undefined;
  const stats = summary && synced && storyStats(summary, summary.first || valid, checkedOnly);
  return <div className="story-day">
    <div className="story-mode" style={{ gridTemplateColumns:'repeat(3,1fr)' }} aria-label="Period" role="group">
      {['Day','Week','Month'].map(period => <button key={period} aria-pressed={period === mode}
        onClick={() => { setMode(period); setCheckedOnly(false); }}>{period}</button>)}
    </div>
    <div className="story-nav">
      <button aria-label={'Previous ' + mode.toLowerCase()} disabled={!valid} onClick={() => move(offsetDate(summary.first || valid,-1))}><ChevronLeft /></button>
      <input type="date" aria-label="Pet sitting date" value={date} onChange={e => move(e.target.value)} />
      <button aria-label={'Next ' + mode.toLowerCase()} disabled={!valid} onClick={() => move(summary.next || offsetDate(valid,1))}><ChevronRight /></button>
    </div>
    {date !== today && <button onClick={() => move(today)}>Back to today</button>}
    {!synced && <p role="status">Counts may be incomplete. Reconnect before sharing.</p>}
    {!summary ? <p>Choose a date.</p> : <>
      {summary.days && <strong>{fmtDate(summary.first)} – {fmtDate(summary.last)}</strong>}
      <div className="story-totals">
        <span><b>{summary.rows.length}</b>{summary.rows.length === 1 ? 'Booking' : 'Bookings'}</span>
        <span><b>{summary.visits}{summary.unknown > 0 && '+'}</b>{summary.visits === 1 && !summary.unknown ? 'Visit' : 'Visits'}</span>
        <span><b>{summary.checked}</b>Done</span>
      </div>
      <small>Bookings to confirm and cancelled ones are not counted.</small>
      {!summary.rows.length && synced && <p>No confirmed bookings in this selection.</p>}
      {summary.unknown > 0 && <p role="status">Some visit counts are missing or disagree. Check the bookings before sharing.</p>}
      {synced && !!summary.visits && !summary.unknown && <>
        <div className="story-mode" role="group" aria-label="Story count">
          <button aria-pressed={!checkedOnly} onClick={() => setCheckedOnly(false)}>Scheduled</button>
          <button aria-pressed={checkedOnly} disabled={!summary.checked} onClick={() => setCheckedOnly(true)}>{mode === 'Month' ? 'Achievements' : 'Done'}</button>
        </div>
        {achievement && (achievement.clients > 0
          ? <p>Checked visits only · {achievement.clients} linked {achievement.clients===1?'client':'clients'} · {achievement.pets} {achievement.pets===1?'pet':'pets'} on file. Individual pet attendance isn’t tracked.</p>
          : <p>Checked visits only. Individual pet attendance isn’t tracked.</p>)}
        {stats && <StoryImage achievement={achievement} end={summary.last} stats={stats} />}
      </>}
      {summary.days && summary.busiest && <>
        <h3>Private breakdown</h3>
        {summary.clients > 0 && <span>{summary.clients} linked {summary.clients === 1 ? 'client' : 'clients'} · {summary.pets} {summary.pets === 1 ? 'pet' : 'pets'} on their profiles</span>}
        {!summary.unknown && <strong>Busiest · {fmtDate(summary.busiest.day)} ({summary.busiest.visits} scheduled)</strong>}
        {summary.days.map(d => <button key={d.day} onClick={() => { setMode('Day'); move(d.day); }}>
          {fmtDate(d.day)} · {d.checked}/{d.unknown ? '?' : d.visits} checked
        </button>)}
      </>}
      {!summary.days && !!summary.rows.length && <h3>Private breakdown · {fmtDate(date)}</h3>}
      {!summary.days && summary.rows.map((row,i) => <article key={row.id || i}>
        <strong>{row.name}</strong>
        <div>{row.service} · {row.checks.length ? row.done + ' of ' + row.checks.length + ' checked off' : 'Check visit count'}</div>
        <div className="story-checks">{row.checks.map((done,index) =>
          <span key={index} data-checked={done}>Visit {index + 1}{done && ' ✓'}</span>)}</div>
      </article>)}
    </>}
  </div>;
}

function StoryImage({ stats, end, achievement }) {
  const {clients,pets} = achievement || {};
  const canvas = useRef(null);
  const { date, count, bookings, checkedOnly } = stats;
  const renderKey = [date, end, count, bookings, checkedOnly, clients, pets].join('/');
  const [result, setResult] = useState({ key: '', link: null, error: '' });
  const link = result.key === renderKey ? result.link : null;
  const error = result.key === renderKey ? result.error : '';
  useEffect(() => {
    let active = true, url;
    try {
      drawStory(canvas.current, { date, end, count, bookings, checkedOnly, clients, pets });
      canvas.current.toBlob(blob => {
        if (!active) return;
        if (!blob) return setResult({ key: renderKey, link: null, error: 'Could not prepare the image. Try again.' });
        url = URL.createObjectURL(blob);
        const name = 'pc-visits-' + date + (end ? '-' + end : '') + '.png';
        const files = [new File([blob], name, { type: 'image/png' })];
        setResult({ key: renderKey, link: { url, name, files }, error: '' });
      }, 'image/png');
    } catch {
      queueMicrotask(() => { if (active) setResult({ key: renderKey, link: null, error: 'Could not prepare the image. Try again.' }); });
    }
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [renderKey, date, end, count, bookings, checkedOnly, clients, pets]);
  let canShare = false;
  try { canShare = !!link && navigator.share && navigator.canShare?.({ files: link.files }); }
  catch { /* The download remains available when native sharing is restricted. */ }
  async function share() {
    try { await navigator.share({ files: link.files }); }
    catch (e) { if (e.name !== 'AbortError') setResult(prev => ({ ...prev, error: 'Save the image and share it from your gallery.' })); }
  }
  return <div className="story-output">
    <canvas ref={canvas} width="1080" height="1920" aria-label={count + (count === 1 ? ' visit ' : ' visits ') + (checkedOnly ? 'checked off' : 'scheduled')} />
    <div>
      <small>Only the date and counts appear on the image. Space is left for stickers.</small>
      {link && <>
        {canShare && <button onClick={share}>Share image</button>}
        <a href={link.url} download={link.name}>Save image</a>
      </>}
      {error && <p role="alert">{error}</p>}
    </div>
  </div>;
}
