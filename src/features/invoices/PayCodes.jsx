import React from 'react';
import { fmtGcash } from '../../utils/dates';
import { SAMPLE_CODES } from './payCodes';

// The white border is part of the code: scanners need four clear squares around it.
const EDGE = 4;

// "Scan to pay" on the client's invoice: only the squares, the app name and the number.
export default function PayCodes({ gcash, ownGcash }) {
  const codes = SAMPLE_CODES
    // The GCash square always pays the sitter's usual number, so it never sits beside another one.
    .filter(code => code.id !== 'gcash' || gcash === ownGcash);
  return (
    <div className="inv-pay">
      <div className="inv-pay-title">Scan to pay (sample codes)</div>
      <div className="inv-pay-codes">
        {codes.map(code => (
          <div key={code.id} className="inv-pay-code">
            <svg viewBox={`${-EDGE} ${-EDGE} ${code.size + EDGE * 2} ${code.size + EDGE * 2}`}
              shapeRendering="crispEdges" role="img" aria-label={`${code.name} QR code`}>
              <rect x={-EDGE} y={-EDGE} width={code.size + EDGE * 2} height={code.size + EDGE * 2} fill="#fff" />
              <path d={code.path} fill="#000" />
            </svg>
            <strong>{code.name}</strong>
            <span>{code.id === 'gcash' ? fmtGcash(gcash) : code.number}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
