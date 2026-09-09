import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';
import { AlertCircle, Key } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P5Principle4Tease',
  durationInSeconds: 4.43,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P5Principle4Tease: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // Animation timing
  // Cue 1: frame 22 (23.92s) -> "Principle 4"
  // Cue 2: frame 80 (25.86s) -> "skip it"
  // Cue 3: frame 122 (27.27s) -> "rest won't matter"
  const badgeOp = interpolate(frame, [10, 24], [0, 1], { ...CLAMP });
  const badgeScale = interpolate(frame, [10, 24], [0.9, 1], { ...CLAMP, easing: EASINGS.easeOut });

  const alertOp = interpolate(frame, [65, 80], [0, 1], { ...CLAMP });
  const alertY = interpolate(frame, [65, 80], [16, 0], { ...CLAMP, easing: EASINGS.easeOut });

  const warningGlow = interpolate(frame, [90, 122, 133], [0, 0.45, 0.2], { ...CLAMP });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.yellow} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            ...rise(4, 16),
            transform: `${rise(4, 16).transform} scale(${badgeScale})`,
            background: COLORS.paper,
            borderRadius: RADIUS.card,
            padding: '54px 72px',
            border: `2px solid ${COLORS.yellow}`,
            boxShadow: SHADOW.card,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 28,
            maxWidth: 1000,
            textAlign: 'center',
            position: 'relative',
          }}
        >
          {/* Warning Halo */}
          <div
            style={{
              position: 'absolute',
              inset: -10,
              borderRadius: RADIUS.card + 10,
              background: `radial-gradient(circle, ${COLORS.yellow}66 0%, transparent 70%)`,
              opacity: warningGlow,
              zIndex: -1,
            }}
          />

          {/* Eyebrow Tag */}
          <div
            style={{
              ...rise(8, 12),
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: '#FEFCE8',
              border: `1px solid ${COLORS.yellow}`,
              borderRadius: RADIUS.pill,
              padding: '8px 24px',
            }}
          >
            <Key size={20} color="#CA8A04" />
            <span style={{ fontFamily: FONT_MONO, fontSize: 18, color: '#CA8A04', letterSpacing: 2, fontWeight: 700 }}>
              THE NON-NEGOTIABLE RULE
            </span>
          </div>

          {/* Big Principle Number */}
          <div style={{ ...rise(16, 20), opacity: badgeOp }}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 100, color: COLORS.ink, lineHeight: 0.9 }}>
              PRINCIPLE 4
            </div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 26, color: COLORS.muted, marginTop: 12 }}>
              Coming up in a minute...
            </div>
          </div>

          {/* Alert Callout */}
          <div
            style={{
              opacity: alertOp,
              transform: `translateY(${alertY}px)`,
              background: '#FFFBEB',
              border: '1.5px dashed #F59E0B',
              borderRadius: RADIUS.panel,
              padding: '16px 28px',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <AlertCircle size={24} color="#D97706" />
            <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 22, color: '#B45309' }}>
              “If you skip this, the rest won’t matter.”
            </span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P5Principle4Tease;
