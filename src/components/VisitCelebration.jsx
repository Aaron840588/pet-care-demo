import React, { useEffect, useRef, useState } from 'react';
import { PawPrint } from 'lucide-react';

const CONFETTI_COLORS = ['#d4e84a', '#36784e', '#ffb830', '#ff6b8b', '#5ea8ff', '#a78bfa'];
const DURATION_MS = 3200;
const STAY_MS = 9000;

function prefersReducedMotion() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return true;
  if (document.documentElement.dataset.motion === 'off') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

export default function VisitCelebration({ count, clients, pendingReports = 0, onReviewReports, onClose }) {
  const canvasRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [showConfetti] = useState(() => !prefersReducedMotion());

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // A notification, not a pop-up: nothing to answer, the page stays usable, and it leaves by itself.
  useEffect(() => {
    const timer = setTimeout(() => onCloseRef.current?.(), STAY_MS);
    const onKeyDown = event => { if (event.key === 'Escape') onCloseRef.current?.(); };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!showConfetti) return undefined;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext?.('2d');
    if (!canvas || !ctx) return undefined;

    let width = 0;
    let height = 0;
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);

    const origins = [0.18 * width, 0.5 * width, 0.82 * width];
    const pieces = Array.from({ length: 64 }, (_, i) => {
      const originX = origins[i % origins.length];
      return {
        x: originX + (Math.random() - 0.5) * 44,
        y: -14 - Math.random() * 60,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 1.8 + Math.random() * 2.8,
        gravity: 0.085 + Math.random() * 0.045,
        swayAmp: 0.7 + Math.random() * 1.1,
        swaySpeed: 0.045 + Math.random() * 0.04,
        swayPhase: Math.random() * Math.PI * 2,
        w: 6 + Math.random() * 6,
        h: 5 + Math.random() * 8,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.2,
        circle: i % 5 === 0,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      };
    });

    const start = performance.now();
    let last = start;
    let frameId = 0;

    const draw = (now) => {
      const elapsed = Math.max(0, now - start);
      const dt = Math.min(Math.max((now - last) / 16.6667, 0.1), 2.5);
      last = now;
      ctx.clearRect(0, 0, width, height);
      if (elapsed >= DURATION_MS) return;

      const fade = elapsed > 2200 ? Math.max(0, 1 - (elapsed - 2200) / 1000) : 1;
      for (const p of pieces) {
        p.vy += p.gravity * dt;
        p.x += (p.vx + Math.sin(elapsed * 0.005 * p.swaySpeed * 60 + p.swayPhase) * p.swayAmp) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        if (p.y > height + 30) continue;

        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        if (p.circle) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w * 0.4, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        }
        ctx.restore();
      }
      frameId = window.requestAnimationFrame(draw);
    };

    frameId = window.requestAnimationFrame(draw);
    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      window.cancelAnimationFrame(frameId);
      ctx.clearRect(0, 0, width, height);
    };
  }, [showConfetti]);

  return (
    <>
      {showConfetti && <canvas ref={canvasRef} className="visit-celebration-canvas" aria-hidden="true" />}
      <div className="glass-note" role="status">
        <button type="button" className="glass-note-main" onClick={onClose} aria-label="Close congratulations">
          <span className="glass-note-icon" aria-hidden="true"><PawPrint size={24} /></span>
          <span className="glass-note-text">
            <span className="glass-note-top"><strong>Congratulations!</strong><small>now</small></span>
            <span>You completed <b>{count} {count === 1 ? 'visit' : 'visits'}</b> today!</span>
            {clients > 0 && <span>{clients} {clients === 1 ? 'client' : 'clients'} cared for · Great work today!</span>}
          </span>
        </button>
        {pendingReports > 0 && onReviewReports && (
          <button type="button" className="glass-note-action" onClick={() => { onClose(); onReviewReports(); }}>
            Finish your {pendingReports === 1 ? 'report' : `reports (${pendingReports})`}
          </button>
        )}
      </div>
    </>
  );
}
