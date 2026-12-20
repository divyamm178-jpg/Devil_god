import { useEffect, useRef } from 'react';
import type { AssistantConnectionState, AssistantVoiceState } from '../types/assistant.ts';

interface AcousticOrbProps {
  connectionState: AssistantConnectionState;
  voiceState: AssistantVoiceState;
  audioLevel: number;
  isMicMuted: boolean;
}

export function AcousticOrb({
  connectionState,
  voiceState,
  audioLevel,
  isMicMuted,
}: AcousticOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({ connectionState, voiceState, audioLevel, isMicMuted });
  const smoothedLevelRef = useRef(0);

  useEffect(() => {
    stateRef.current = { connectionState, voiceState, audioLevel, isMicMuted };
  }, [connectionState, voiceState, audioLevel, isMicMuted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.min(canvas.parentElement?.clientWidth || 260, 280);
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
        canvas.style.width = `${size}px`;
        canvas.style.height = `${size}px`;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const { connectionState: conn, voiceState: voice, audioLevel: level, isMicMuted: muted } =
        stateRef.current;

      const targetLevel =
        conn === 'connected' && !muted
          ? voice === 'speaking'
            ? Math.max(0.28, level)
            : level
          : voice === 'speaking'
            ? Math.max(0.28, level)
            : 0;

      smoothedLevelRef.current += (targetLevel - smoothedLevelRef.current) * 0.14;
      const amp = smoothedLevelRef.current;

      if (!prefersReducedMotion) {
        phase += voice === 'speaking' ? 0.055 : voice === 'thinking' ? 0.04 : 0.018;
      }

      const baseRadius = size * 0.27;

      // Ambient warm radial field
      const glowRadius = baseRadius * (1.85 + amp * 0.65);
      const glow = ctx.createRadialGradient(cx, cy, baseRadius * 0.2, cx, cy, glowRadius);
      if (voice === 'speaking') {
        glow.addColorStop(0, `rgba(226, 88, 62, ${0.32 + amp * 0.28})`);
        glow.addColorStop(0.55, `rgba(226, 88, 62, ${0.09 + amp * 0.08})`);
        glow.addColorStop(1, 'rgba(226, 88, 62, 0)');
      } else if (conn === 'connected' && voice === 'listening' && !muted) {
        glow.addColorStop(0, `rgba(245, 243, 238, ${0.14 + amp * 0.18})`);
        glow.addColorStop(0.55, `rgba(226, 88, 62, ${0.06 + amp * 0.1})`);
        glow.addColorStop(1, 'rgba(226, 88, 62, 0)');
      } else if (voice === 'thinking') {
        glow.addColorStop(0, 'rgba(240, 122, 98, 0.2)');
        glow.addColorStop(1, 'rgba(240, 122, 98, 0)');
      } else {
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
        glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle outer harmonic rings
      const ringCount = 3;
      for (let r = 0; r < ringCount; r++) {
        const ringBase = baseRadius + 16 + r * 14 + amp * (10 + r * 8);
        ctx.beginPath();
        const steps = 96;
        for (let i = 0; i <= steps; i++) {
          const angle = (i / steps) * Math.PI * 2;
          const wave =
            prefersReducedMotion || conn !== 'connected'
              ? 0
              : voice === 'speaking'
                ? Math.sin(angle * (4 + r) + phase * (1.2 + r * 0.2)) * (2.5 + amp * 9) +
                  Math.cos(angle * 3 - phase * 0.9) * (1.5 + amp * 4)
                : Math.sin(angle * (3 + r) + phase) * (1 + amp * 7);
          const rad = ringBase + wave;
          const x = cx + Math.cos(angle) * rad;
          const y = cy + Math.sin(angle) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        const alpha =
          voice === 'speaking'
            ? 0.34 - r * 0.09
            : conn === 'connected'
              ? 0.2 - r * 0.05
              : 0.09 - r * 0.025;
        ctx.strokeStyle =
          voice === 'speaking'
            ? `rgba(240, 122, 98, ${Math.max(0.04, alpha)})`
            : `rgba(245, 243, 238, ${Math.max(0.03, alpha)})`;
        ctx.lineWidth = r === 0 ? 1.4 : 1;
        ctx.stroke();
      }

      // Thinking arc indicator
      if (voice === 'thinking') {
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius + 12, phase * 2.2, phase * 2.2 + Math.PI * 0.75);
        ctx.strokeStyle = '#F07A62';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Core obsidian acoustic disc
      const coreScale = 1 + (prefersReducedMotion ? 0 : Math.sin(phase) * 0.015 + amp * 0.06);
      const coreRadius = baseRadius * coreScale;
      const coreGrad = ctx.createRadialGradient(
        cx - coreRadius * 0.25,
        cy - coreRadius * 0.3,
        coreRadius * 0.1,
        cx,
        cy,
        coreRadius
      );
      if (voice === 'speaking') {
        coreGrad.addColorStop(0, '#F07A62');
        coreGrad.addColorStop(0.55, '#E2583E');
        coreGrad.addColorStop(1, '#5A1F16');
      } else if (conn === 'connected' && !muted) {
        coreGrad.addColorStop(0, '#322926');
        coreGrad.addColorStop(0.6, '#1C1A1B');
        coreGrad.addColorStop(1, '#121215');
      } else {
        coreGrad.addColorStop(0, '#24242B');
        coreGrad.addColorStop(1, '#141418');
      }

      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
      ctx.fillStyle = coreGrad;
      ctx.fill();

      ctx.lineWidth = 1;
      ctx.strokeStyle =
        voice === 'speaking'
          ? 'rgba(240, 122, 98, 0.75)'
          : conn === 'connected'
            ? 'rgba(245, 243, 238, 0.22)'
            : 'rgba(255, 255, 255, 0.1)';
      ctx.stroke();

      // Subtle inner horizontal waveform bars driven by actual audio level
      const barCount = 7;
      const barSpacing = 7;
      const totalWidth = (barCount - 1) * barSpacing;
      for (let i = 0; i < barCount; i++) {
        const distFromCenter = Math.abs(i - (barCount - 1) / 2);
        const envelope = 1 - distFromCenter / ((barCount - 1) / 2 + 0.8);
        const dynamicHeight =
          conn === 'connected' && !muted
            ? 5 +
              envelope *
                (voice === 'speaking'
                  ? 28 * (0.35 + amp) + Math.abs(Math.sin(phase * 2.2 + i * 0.9)) * 12
                  : 18 * amp + (prefersReducedMotion ? 0 : Math.abs(Math.sin(phase + i * 0.7)) * 3))
            : 4;
        const x = cx - totalWidth / 2 + i * barSpacing;
        ctx.beginPath();
        ctx.moveTo(x, cy - dynamicHeight / 2);
        ctx.lineTo(x, cy + dynamicHeight / 2);
        ctx.strokeStyle =
          voice === 'speaking'
            ? 'rgba(255, 248, 245, 0.95)'
            : conn === 'connected' && !muted
              ? 'rgba(245, 243, 238, 0.75)'
              : 'rgba(155, 151, 143, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="relative flex items-center justify-center w-full max-w-[280px] aspect-square mx-auto select-none">
      <canvas ref={canvasRef} className="block" aria-hidden="true" />
    </div>
  );
}
