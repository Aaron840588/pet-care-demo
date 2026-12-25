import { useEffect, useState } from 'react';
import { localDrafts } from './useDraft';

// Resolve progress hints against the draft index without loading report images.
export function useReportDrafts(owner) {
  const [drafts,setDrafts] = useState(new Set());
  useEffect(()=>{
    let active = true;
    localDrafts(owner).then(rows=>{
      if (active) setDrafts(new Set(rows.filter(d=>d.kind==='report').map(d=>d.id)));
    }).catch(()=>{ /* The draft hub handles unavailable storage. */ });
    return ()=>{ active=false; };
  },[owner]);
  return drafts;
}
