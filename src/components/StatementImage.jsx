import { useRef, useEffect, useState } from 'react';
import { pageCount, statementPage, statementMonth } from '../utils/statementPages';

const safeClientName = (name) =>
  String(name || 'client')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'client';

export default function StatementImage({ name, bill }) {
  const [page,setPage] = useState(null);
  if (page === null) return <button type="button" className="btn btn-ghost" onClick={()=>setPage(0)}>Picture to save or share</button>;
  const pages = pageCount(bill);
  const index = Math.min(page,pages-1);
  const rows = statementPage(bill,index);
  const title = statementMonth(bill.month) + ' · Page ' + (index+1) + ' of ' + pages;
  return <>
    <p>{title} · Check the client and recipient before sharing each page.</p>
    <Page key={JSON.stringify([name,title,rows])} name={name} title={title} rows={rows}
      filename={`statement-${safeClientName(name)}-${bill.month}-${index+1}.png`} />
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
      {pages>1 && <>
        <button type="button" className="btn btn-ghost" disabled={!index} onClick={()=>setPage(index-1)}>Previous page</button>
        <button type="button" className="btn btn-ghost" disabled={index===pages-1} onClick={()=>setPage(index+1)}>Next page</button>
      </>}
      <button type="button" className="btn btn-ghost" onClick={()=>setPage(null)}>Hide image</button>
    </div>
  </>;
}

function Page({name,title,rows,filename}) {
  const ref = useRef();
  const [link,setLink] = useState(null);
  const [error,setError] = useState('');
  // Rows are immutable for this page's key.
  const content = useRef(rows);
  useEffect(()=>{
    let active=true, url;
    const canvas=ref.current;
    const ctx=canvas.getContext('2d');
    if (!ctx) { queueMicrotask(()=>active && setError('Use Save text file on this device.')); return; }
    const band = (y,h,color) => { ctx.fillStyle=color; ctx.fillRect(0,y,1080,h); };
    const text = (value,x,y,size,width,color='#194232')=>{
      ctx.fillStyle=color;
      ctx.font='600 '+size+'px sans-serif';
      ctx.fillText(value,x,y,width);
    };
    band(0,1400,'#fffdf6');
    band(0,268,'#194232');
    text('PET CARE OPERATIONS    /    STATEMENT',48,70,32,980,'#dbfa97');
    text(name,48,155,62,980,'white');
    text(title,48,227,36,980,'white');
    content.current.forEach((row,i)=>{
      const y=297+i*79;
      if (!i) band(y,79,'#e2f3df');
      else if (i===content.current.length-1) band(y,79,'#dbfa97');
      else if (i%2===0) band(y,79,'#f3f2e9');
      row.forEach((cell,j)=>{
        ctx.textAlign=j?'right':'left';
        text(cell,j?245+j*197:36,y+50,31,j?182:210);
      });
    });
    ctx.textAlign='left';
    text('Totals cover all pages. Paid amounts reflect payments to date.',36,1320,29,1000);
    text('Grouped by invoice date · Philippine pesos',36,1366,26,1000);
    canvas.toBlob(blob=>{
      if (!active) return;
      if (!blob) return setError('Use Save text file on this device.');
      url=URL.createObjectURL(blob);
      const files=[new File([blob],filename,{type:'image/png'})];
      let share=false;
      try { share=navigator.share && navigator.canShare?.({files}); } catch { /* Download available */ }
      setLink({url,files,share});
    });
    return ()=>{active=false; if(url) URL.revokeObjectURL(url);};
  },[name,title,filename]);
  async function share(){
    try { await navigator.share({files:link.files}); }
    catch(e){ if(e.name!=='AbortError') setError('Save the image to share from your gallery.'); }
  }
  return <>
    <canvas ref={ref} width="1080" height="1400" style={{width:'100%',height:'auto'}} aria-label={title} />
    {link && (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
        <a className="btn btn-lime" href={link.url} download={filename}>Save page image</a>
        {link.share && <button type="button" className="btn btn-ghost" onClick={share}>Share page</button>}
      </div>
    )}
    {error && <p role="alert">{error}</p>}
  </>;
}
