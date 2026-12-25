import { useState } from 'react';
import { cellLabel, slotLabels } from '../../utils/planner';
import { fmtDayLabel } from '../../utils/dates';
import { useToast } from '../../components/Toast';

const pageSize = 18;

// Bounded canvas per page. Intentionally excludes addresses, notes, money and times.
function savePage(days, people, page, pages) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 270 + people.length * 78;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fafbf3';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#243222';
  ctx.font = 'bold 36px sans-serif';
  ctx.fillText('Private schedule  /  ' + days[0].date + '  –  ' + days[6].date, 38,60);
  ctx.font = '26px sans-serif';
  ctx.fillText('Visits     * to confirm     ✓ checked     ? verify count',38,109);
  const line = (name, values, y) => {
    ctx.textAlign = 'left';
    ctx.fillText(name, 38, y, 276);
    ctx.textAlign = 'center';
    values.forEach((v,i) => ctx.fillText(v,373+i*108,y,97));
  };
  ctx.font = 'bold 26px sans-serif';
  line('Client',days.map(d => fmtDayLabel(d.date).slice(0,-4)),172);
  people.forEach((person,i) => {
    ctx.fillStyle = i%2 ? '#edf2df' : '#fff';
    ctx.fillRect(22,192+i*78,1036,76);
    ctx.fillStyle = '#243222';
    line(person.name,days.map(d => cellLabel(person.cells.get(d.date))),241+i*78);
  });
  line(pages > 1 ? 'All clients · '+(page+1)+'/'+pages : 'Day total',days.map(d => d.visits + (d.unknown ? '+?' : '')),241+people.length*78);
  return new Promise((resolve,reject) => canvas.toBlob(blob => {
    if (!blob) return reject(new Error('No image'));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'Private-week-' + days[0].date + '-' + (page+1) + '.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
    resolve();
  }));
}

export default function WeekGrid({ owner, days, people, index, pick, synced }) {
  const preference = JSON.stringify(['pc-week-detail',owner]);
  const [detail, setDetail] = useState(()=>{
    try { return localStorage.getItem(preference)==='1'; } catch { return false; }
  });
  const [client,setClient] = useState(null);
  const selected = people.find(p=>p.id===client);
  function toggle() {
    setDetail(!detail);
    try { localStorage.setItem(preference,detail?'0':'1'); }
    catch { toast('View preference unavailable on this phone.','error'); }
  }
  const toast = useToast();
  return <>
    <p>Done / total · * to confirm · ✓ all done · ? check count</p>
    <div className="plan-scroll" tabIndex={0} aria-label="Visits by client and day">
      <table className={'plan-grid' + (detail?' detailed':' compact')}>
        <thead><tr><th>Client</th>{days.map((d,i) =>
          <th key={d.date} data-today={d.isToday}><button aria-current={d.isToday?"date":undefined} aria-pressed={i===index} aria-label={fmtDayLabel(d.date)}
            onClick={()=>pick(i)}>{new Date(d.date+'T12:00:00').toLocaleDateString('en',{weekday:'short'})}<br/>{Number(d.date.slice(-2))}</button></th>)}</tr></thead>
        <tbody>{people.map(p => <tr key={p.id}><th scope="row">
          <button aria-label={p.name+' schedule'} className="plan-name" aria-expanded={p===selected} onClick={()=>setClient(p===selected?null:p.id)}>{p.name} {p===selected?'▴':'▾'}</button>
        </th>
          {days.map((d,i) => {
            const cell = p.cells.get(d.date);
            const label = cellLabel(cell);
            return <td key={d.date} data-today={d.isToday}>{cell ? <button
              className={cell.held ? 'held' : label.endsWith('✓') ? 'checked' : ''}
              aria-label={p.name + ' · ' + fmtDayLabel(d.date) + ' · ' + label}
              onClick={()=>pick(i,p.id)}>{label}
              {detail && cell.rows.map(r => <small key={r.booking.id}>{slotLabels(r)}</small>)}
            </button> : '–'}</td>;
          })}</tr>)}</tbody>
        <tfoot><tr><th>Daily totals</th>{days.map(d=><td key={d.date}>{d.visits}{d.unknown ? '+?' : ''}</td>)}</tr></tfoot>
      </table>
    </div>
    {selected && <div className="client-week-panel" role="region" aria-label={selected.name + ' schedule details'}>
      <div className="pc-row">
        <strong>{selected.name}</strong>
        <button type="button" className="btn btn-xs btn-ghost" aria-label="Close client schedule" onClick={()=>setClient(null)}>Close</button>
      </div>
      <div className="client-week">{days.filter(d=>selected.cells.has(d.date)).map(d=>
        <button key={d.date} onClick={()=>pick(days.indexOf(d),selected.id)}>
          <span>{fmtDayLabel(d.date)} · {cellLabel(selected.cells.get(d.date))}</span>
          {selected.cells.get(d.date).rows.map(r=><small key={r.booking.id}>{r.day===1?'First · ':''}{r.day===r.of?'Last · ':''}{slotLabels(r)}</small>)}
        </button>)}</div>
    </div>}
    <div className="plan-actions">
      <button aria-pressed={detail} onClick={toggle}>{detail ? 'Compact grid' : 'Show times'}</button>
      {synced && !!people.length && <details>
        <summary>Save private image</summary>
        <p>Includes client names. Keep private.</p>
        {Array.from({length:Math.ceil(people.length/pageSize)},(_,i)=>
          <button key={i} onClick={()=>savePage(days,people.slice(i*pageSize,(i+1)*pageSize),i,Math.ceil(people.length/pageSize))
            .catch(()=>toast('Image unavailable. Try again.', 'error'))}>
            Save PNG{people.length>pageSize ? ' · page '+(i+1) : ''}
          </button>)}
      </details>}
    </div>
  </>;
}
