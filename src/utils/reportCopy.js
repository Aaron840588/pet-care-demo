import { calendarDate } from './dates.js';
import { offsetDate } from './visitPlanning.js';

const fields = ['energy','social','appetite','potty','condition','mood'];
const textFields = [...fields, ...fields.map(k=>k+'_other'), 'observations','message','sitterName'];
const templateKey = (owner,form) => JSON.stringify(['pc-report-copy-v1',owner,form.clientId,form.petNames,form.visitIndex ?? 1]);
export function canCopy(owner,form) {
  return !!(owner && form.clientId && form.petNames?.trim() && calendarDate(form.visitDate));
}
function template(form) {
  return Object.fromEntries(textFields.filter(k=>typeof form[k]==='string').map(k=>[k,form[k]]));
}

// Only explicitly saved/shared text is eligible. Never inherit a completion,
// photograph, delivery check, or a different owner's/client's draft.
export function rememberReport(storage,owner,form) {
  if (!canCopy(owner,form)) return;
  const key = templateKey(owner,form);
  const date = calendarDate(form.visitDate);
  let saved = [];
  try {
    const parsed = JSON.parse(storage.getItem(key) || '[]');
    if (Array.isArray(parsed)) saved = parsed;
  } catch {
    saved = [];
  }
  const entries = [{date,values:template(form)},...saved.filter(item=>item?.date !== date)];
  storage.setItem(key,JSON.stringify(entries.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4)));
}
export function recentReport(storage,owner,form,maxDays = 3) {
  if (!canCopy(owner,form)) return null;
  const today = calendarDate(form.visitDate);
  let saved = [];
  try {
    const parsed = JSON.parse(storage.getItem(templateKey(owner,form)) || '[]');
    if (Array.isArray(parsed)) saved = parsed;
  } catch {
    return null;
  }
  for (let d = 1; d <= maxDays; d++) {
    const target = offsetDate(today, -d);
    const entry = saved.find(item => item?.date === target);
    if (entry) {
      return { ...template(entry.values), clientId:form.clientId, petNames:form.petNames,
        visitDate:form.visitDate, visitIndex:form.visitIndex ?? 1, checkedTasks:{}, copiedFrom:target };
    }
  }
  return null;
}
export function yesterdayReport(storage,owner,form) {
  return recentReport(storage,owner,form,1);
}
