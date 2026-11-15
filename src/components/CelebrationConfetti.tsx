'use client';

import { useEffect, useRef, useState } from 'react';

interface Particle {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  rotation: number;
  vRot: number;
  color: string;
  shape: 'rect' | 'circle' | 'star';
  opacity: number;
}

const COLORS = [
  '#00897B', // Primary Teal
  '#FFB74D', // Gold Accent
  '#7B5FA8', // Tertiary Purple
  '#26A69A', // Emerald
  '#FF7043', // Coral
  '#42A5F5', // Sky Blue
  '#EC407A', // Pink
];

export default function CelebrationConfetti() {
  const [active, setActive] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const shouldCelebrate = localStorage.getItem('sc_show_celebration');
    if (shouldCelebrate === 'true') {
      localStorage.removeItem('sc_show_celebration');
      queueMicrotask(() => {
        setActive(true);
      });
    }
  }, []);

  useEffect(() => {
    if (!active) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    const width = (canvas.width = window.innerWidth);
    const height = (canvas.height = window.innerHeight);

    // Create 120 colorful confetti particles
    const particles: Particle[] = Array.from({ length: 120 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 4 + Math.random() * 8;
      return {
        x: width / 2 + (Math.random() - 0.5) * 200,
        y: height / 3 + (Math.random() - 0.5) * 100,
        w: 8 + Math.random() * 8,
        h: 12 + Math.random() * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 4, // Upward initial burst
        rotation: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.2,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        shape: Math.random() > 0.3 ? 'rect' : Math.random() > 0.5 ? 'circle' : 'star',
        opacity: 1,
      };
    });

    let startTime: number | null = null;
    const duration = 3500; // 3.5 seconds

    const render = (time: number) => {
      if (!startTime) startTime = time;
      const elapsed = time - startTime;

      ctx.clearRect(0, 0, width, height);

      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.15; // Gravity
        p.vx *= 0.98; // Air resistance
        p.rotation += p.vRot;

        if (elapsed > 2500) {
          p.opacity = Math.max(0, 1 - (elapsed - 2500) / 1000);
        }

        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'rect') {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        } else if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Draw star
          ctx.beginPath();
          for (let i = 0; i < 5; i++) {
            ctx.lineTo(Math.cos(((18 + i * 72) * Math.PI) / 180) * p.w, -Math.sin(((18 + i * 72) * Math.PI) / 180) * p.w);
            ctx.lineTo(Math.cos(((54 + i * 72) * Math.PI) / 180) * (p.w / 2), -Math.sin(((54 + i * 72) * Math.PI) / 180) * (p.w / 2));
          }
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      });

      if (elapsed < duration) {
        animId = requestAnimationFrame(render);
      } else {
        setActive(false);
      }
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
    };
  }, [active]);

  if (!active) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'flex-start',
        paddingTop: '60px',
      }}
      aria-live="polite"
    >
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />

      {/* Celebration Banner Card */}
      <div
        style={{
          position: 'relative',
          zIndex: 10000,
          backgroundColor: 'var(--color-roles-surface)',
          color: 'var(--color-roles-primary)',
          padding: '16px 28px',
          borderRadius: '16px',
          boxShadow: 'var(--effect-hard-shadow)',
          border: '2px solid var(--color-roles-primary-container)',
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          animation: 'celebrationBannerSlide 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <span style={{ fontSize: '28px' }} role="img" aria-label="Party Popper">
          🎉
        </span>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>Welcome to Sickle Care+!</h3>
          <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--color-roles-on-surface-variant)' }}>
            Your account is set up and ready to go.
          </p>
        </div>
      </div>

      <style>{`
        @keyframes celebrationBannerSlide {
          from {
            opacity: 0;
            transform: translateY(-20px) scale(0.95);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
      `}</style>
    </div>
  );
}
