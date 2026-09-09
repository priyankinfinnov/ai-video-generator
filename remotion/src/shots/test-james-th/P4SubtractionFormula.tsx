import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';
import { Minus, Plus, Sparkles, ArrowRight } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P4SubtractionFormula',
  durationInSeconds: 3.98,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P4SubtractionFormula: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // Animation timing
  // Cue 1: frame 53 (20.57s) -> "isn't about addition" (cross out addition)
  // Cue 2: frame 92 (21.85s) -> "it's about subtraction" (reveal subtraction)
  const additionOp = interpolate(frame, [4, 18], [0, 1], { ...CLAMP });
  const additionX = interpolate(frame, [4, 18], [-30, 0], { ...CLAMP, easing: EASINGS.easeOut });

  const morphProgress = interpolate(frame, [60, 92], [0, 1], { ...CLAMP, easing: EASINGS.easeInOut });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.teal} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            ...rise(4, 16),
            background: COLORS.paper,
            borderRadius: RADIUS.card,
            padding: '54px 72px',
            border: `1.5px solid ${COLORS.line}`,
            boxShadow: SHADOW.card,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 32,
            maxWidth: 1100,
            textAlign: 'center',
          }}
        >
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Sparkles size={26} color={COLORS.teal} />
            <span style={{ fontFamily: FONT_MONO, fontSize: 20, color: COLORS.teal, letterSpacing: 2, fontWeight: 600 }}>
              THE CHARISMA FORMULA
            </span>
          </div>

          {/* Title */}
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 44, color: COLORS.ink }}>
            Real Connection Rule
          </div>

          {/* Dynamic Equation Cards */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
            {/* Phase 1: Addition (Crossed out) */}
            <div
              style={{
                opacity: 1 - morphProgress * 0.85,
                transform: `translateX(${additionX}px)`,
                background: morphProgress > 0.5 ? '#F4F4F5' : '#FFF1F2',
                border: `1.5px solid ${morphProgress > 0.5 ? COLORS.line : COLORS.pink}`,
                borderRadius: RADIUS.panel,
                padding: '24px 36px',
                display: 'flex',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <Plus size={28} color={COLORS.pink} />
              <span
                style={{
                  fontFamily: FONT_DISPLAY,
                  fontWeight: 700,
                  fontSize: 32,
                  color: morphProgress > 0.5 ? COLORS.muted : COLORS.pink,
                  textDecoration: morphProgress > 0.3 ? 'line-through' : 'none',
                }}
              >
                ADDITION (More Talk)
              </span>
            </div>

            <ArrowRight size={32} color={COLORS.muted} />

            {/* Phase 2: Subtraction (Revealed) */}
            <div
              style={{
                opacity: morphProgress,
                transform: `scale(${interpolate(morphProgress, [0, 1], [0.85, 1])})`,
                background: `${COLORS.teal}14`,
                border: `2px solid ${COLORS.teal}`,
                borderRadius: RADIUS.panel,
                padding: '24px 36px',
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                boxShadow: SHADOW.soft,
              }}
            >
              <Minus size={28} color={COLORS.teal} />
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 36, color: COLORS.teal }}>
                SUBTRACTION (Less Noise)
              </span>
            </div>
          </div>

          {/* Subtext */}
          <div
            style={{
              fontFamily: FONT_BODY,
              fontSize: 24,
              color: COLORS.muted,
              marginTop: 8,
            }}
          >
            {morphProgress > 0.5 ? (
              <span style={{ color: COLORS.teal, fontWeight: 600 }}>
                ✨ Remove the clutter to let your message carry weight.
              </span>
            ) : (
              <span>Adding more words dilutes your presence.</span>
            )}
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P4SubtractionFormula;
