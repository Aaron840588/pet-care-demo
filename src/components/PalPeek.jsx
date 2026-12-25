import { useEffect, useRef, useState } from 'react';
import PetPals from './PetPals';

const PEEK = 'pet-pal';
const TURNS = ['biscuit', 'clover', 'mango'];
const LEAVE = ['pointerdown', 'keydown'];
const STAY_MS = 1900;
const TALL = 74;
const ALL_STAY_MS = 3200; // as long as the confetti
// A small pet says hello when something is finished. `who` is the pet of that part of the app:
// Clover for bookings and reports, Biscuit for clients, pets and keys, Mango for money and errands.
// Without it they take turns (ticked visits). All three come for the day's last visit ('all').
// eslint-disable-next-line react-refresh/only-export-components
export const peekPal = who => window.dispatchEvent(new CustomEvent(PEEK, { detail: { who } }));

const still = () => document.documentElement.dataset.motion === 'off'
  || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// They only look: taps go through them, and they leave by themselves or at the next touch,
// so they are never in the way of what the sitter does next.
export default function PalPeek() {
  const [peek, setPeek] = useState(null);
  const timers = useRef([]);
  const up = useRef(false);
  const asked = useRef(0);
  useEffect(() => { up.current = !!peek; }, [peek]);
  const turn = useRef(new Date().getDate() % TURNS.length);
  useEffect(() => {
    const list = timers.current;
    const show = event => {
      if (still()) return;
      const { who } = event.detail, all = who === 'all';
      const names = all ? TURNS : [who || TURNS[turn.current++ % TURNS.length]];
      asked.current = Date.now();
      list.splice(0).forEach(clearTimeout);
      setPeek(null);
      // One moment later the page has settled, so the pet can hide behind what is there.
      list.push(setTimeout(() => {
        const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect();
        const floor = nav?.height ? nav.top : window.innerHeight;
        const edges = [...document.querySelectorAll('.bottom-nav,.today-notices,.payment-undo,.report-heading .ph-actions,.inv-mobile-action-bar')]
          .map(el => [getComputedStyle(el).position, el.getBoundingClientRect()])
          // The invoice's buttons stick above the bottom bar only while the page is long enough.
          .filter(([kind, box]) => box.height && (kind === 'fixed' || (kind === 'sticky' && box.top < floor && box.bottom > floor - 30)))
          .map(([, box]) => window.innerHeight - box.top);
        const bottom = Math.max(0, ...edges);
        // Undo sits on the right. The pets keep to the left when it is where they would be.
        const undo = document.querySelector('.tick-undo button')?.getBoundingClientRect();
        const left = !!undo && undo.bottom > window.innerHeight - bottom - TALL && undo.top < window.innerHeight - bottom;
        setPeek({ names, all, bottom, left });
        list.push(setTimeout(() => setPeek(null), all ? ALL_STAY_MS : STAY_MS));
      }, 120));
    };
    const leave = () => { list.splice(0).forEach(clearTimeout); setPeek(null); };
    // Saving closes its form with Back around the moment the pet comes. That is no reason to go.
    const leaveOnBack = () => { if (up.current && Date.now() - asked.current > 600) leave(); };
    window.addEventListener(PEEK, show);
    window.addEventListener('popstate', leaveOnBack);
    for (const type of LEAVE) window.addEventListener(type, leave, true);
    return () => {
      list.splice(0).forEach(clearTimeout);
      window.removeEventListener(PEEK, show);
      window.removeEventListener('popstate', leaveOnBack);
      for (const type of LEAVE) window.removeEventListener(type, leave, true);
    };
  }, []);
  if (!peek) return null;
  return <div className={'pal-peek' + (peek.all ? ' all' : '') + (peek.left ? ' left' : '')} style={{ bottom: peek.bottom }} aria-hidden="true">
    <PetPals names={peek.names} />
  </div>;
}
