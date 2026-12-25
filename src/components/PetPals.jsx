import { useEffect, useId, useState } from 'react';

// Three made-up pets, drawn for this sample app: a dog, a rabbit and a cat.
const LINE = '#22281f';
const PALS = {
  biscuit: { fur: '#e3b27a', eye: '#7a4a22', nose: '#2b2224', paw: '#f6e3c8', round: true,
    head: 'M14 60V30Q14 9 36 9T58 30V60Z',
    marks: <><ellipse cx="46" cy="27" rx="10" ry="11" fill="#c98f52" /><ellipse cx="36" cy="40" rx="13" ry="9" fill="#fbeedb" /></>,
    ears: <path d="M19 13Q6 10 5 27Q5 41 13 41Q20 39 19 13ZM53 13Q66 10 67 27Q67 41 59 41Q52 39 53 13Z" fill="#a9713d" stroke={LINE} strokeWidth="1.6" strokeLinejoin="round" /> },
  clover: { fur: '#d9d4e6', eye: '#4b3f6b', nose: '#e08fa0', paw: '#fff', round: true,
    head: 'M15 60V40Q15 21 36 21T57 40V60Z',
    marks: <ellipse cx="36" cy="43" rx="11" ry="7" fill="#fff" />,
    ears: <><path d="M29 23Q17 14 20 2Q31 1 33 22ZM43 23Q55 14 52 2Q41 1 39 22Z" fill="#d9d4e6" stroke={LINE} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M29 18Q23 12 24 6Q29 8 31 18ZM43 18Q49 12 48 6Q43 8 41 18Z" fill="#f2bcc8" /></> },
  mango: { fur: '#8fa3ad', eye: '#f3cf5b', nose: '#d98c8c', paw: '#e7edf0',
    head: 'M13 60V27L11 6Q11 2 15 4L27 13Q36 10 45 13L57 4Q61 2 61 6L59 27V60Z',
    marks: <><path d="M12 33L20 34M12 39L20 38M60 33L52 34M60 39L52 38" stroke="#64767f" strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx="36" cy="40" rx="10" ry="6.5" fill="#dfe6e9" /></>,
    ears: <path d="M15.5 9L24 15 17 21ZM56.5 9L48 15 55 21Z" fill="#f0c3c0" /> },
};

export function PetPal({ name, asleep = false, width = 84 }) {
  const clip = useId();
  const pal = PALS[name];
  const low = name === 'clover' ? 6 : 0; // the rabbit's face sits below its ears
  return <svg className="pet-pal" data-pal={name} viewBox="0 0 72 60" width={width} height={Math.round(width * 5 / 6)} aria-hidden="true">
    <clipPath id={clip}><path d={pal.head} /></clipPath>
    {name === 'clover' && pal.ears}
    <path d={pal.head} fill={pal.fur} />
    <g clipPath={`url(#${clip})`}>{pal.marks}</g>
    <path d={pal.head} fill="none" stroke={LINE} strokeWidth="1.6" strokeLinejoin="round" />
    {name !== 'clover' && pal.ears}
    <g transform={`translate(0 ${low})`}>
      {asleep ? <path d="M22 28Q26.5 32 31 28M41 28Q45.5 32 50 28" fill="none" stroke={LINE} strokeWidth="1.8" strokeLinecap="round" />
        : <g className="pal-eyes">{[27, 45].map(x => pal.round
          ? <g key={x}><circle cx={x} cy="28" r="3.6" fill="#121413" /><circle cx={x + 1.2} cy="26.7" r="1.2" fill="#fff" /></g>
          : <g key={x}><ellipse cx={x} cy="28" rx="5" ry="5.2" fill={pal.eye} stroke={LINE} />
            <ellipse cx={x} cy="28" rx="1.7" ry="4" fill="#121413" /><circle cx={x + 1} cy="26.3" r=".9" fill="#fff" /></g>)}</g>}
      <path d={name === 'biscuit' ? 'M31.5 35Q36 32.5 40.5 35Q39 39 36 39T31.5 35Z' : 'M33.6 35.5H38.4L36 38.5Z'} fill={pal.nose} />
      <path d="M36 38.5Q33 42 30 40M36 38.5Q39 42 42 40" fill="none" stroke={LINE} strokeWidth="1.3" strokeLinecap="round" />
    </g>
    <path d="M14 60Q14 53 20.5 53T27 60ZM45 60Q45 53 51.5 53T58 60Z" fill={pal.paw} stroke={LINE} strokeWidth="1.3" />
  </svg>;
}

// The pet of one screen sits on the edge next to its title. It comes up the first time only.
const met = new Set();
export function HeadPal({ name, on }) {
  const [first] = useState(() => !met.has(on));
  useEffect(() => { met.add(on); }, [on]);
  return <span className={'head-pal' + (first ? ' first' : '')} aria-hidden="true"><PetPal name={name} width={40} /></span>;
}

// Pictures only: never read out and never in the way of a tap.
export default function PetPals({ names = Object.keys(PALS), asleep, width }) {
  return names.map(name => <PetPal key={name} name={name} asleep={asleep} width={width} />);
}
