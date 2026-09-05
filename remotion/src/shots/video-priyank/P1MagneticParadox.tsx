import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  useVideoConfig,
  interpolate,
  Easing,
} from 'remotion';
import { Sparkles, Magnet } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P1MagneticParadox',
  durationInSeconds: 4.45,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P1MagneticParadox: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // Animations timed to narration cues
  // Cue 1 (2.10s -> local frame ~3): "magnetic person in the room"
  const pulseScale = interpolate(frame, [0, 45, 90, 134], [1, 1.04, 1, 1.03], { ...CLAMP });

  // Cue 2 (5.47s -> local frame ~104): "saying the least?"
  const highlightWidth = interpolate(frame, [90, 110], [0, 100], {
    ...CLAMP,
    easing: EASINGS.easeOut,
  });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.indigo} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            ...rise(4, 20),
            transform: `${rise(4, 20).transform} scale(${pulseScale})`,
            background: COLORS.paper,
            borderRadius: RADIUS.card,
            padding: '54px 72px',
            border: `1px solid ${COLORS.line}`,
            boxShadow: SHADOW.card,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 28,
            maxWidth: 1200,
            textAlign: 'center',
          }}
        >
          {/* Eyebrow Tag */}
          <div
            style={{
              ...rise(8, 12),
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              background: `${COLORS.indigo}14`,
              border: `1px solid ${COLORS.indigo}33`,
              borderRadius: RADIUS.pill,
              padding: '8px 24px',
            }}
          >
            <Magnet size={22} color={COLORS.indigo} />
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 20,
                color: COLORS.indigo,
                letterSpacing: 2,
                fontWeight: 600,
                textTransform: 'uppercase',
              }}
            >
              The Magnetic Paradox
            </span>
          </div>

          {/* Main Title */}
          <div
            style={{
              ...rise(16, 20),
              fontFamily: FONT_DISPLAY,
              fontWeight: 700,
              fontSize: 68,
              lineHeight: 1.15,
              color: COLORS.ink,
            }}
          >
            The Most Magnetic Person <br />
            Is Usually The One
          </div>

          {/* Highlighted Key Phrase */}
          <div
            style={{
              ...rise(24, 20),
              position: 'relative',
              display: 'inline-block',
              padding: '6px 18px',
            }}
          >
            {/* Highlight Wipe Background */}
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                bottom: 0,
                width: `${highlightWidth}%`,
                background: COLORS.indigo,
                borderRadius: 10,
                zIndex: 1,
              }}
            />
            <span
              style={{
                position: 'relative',
                zIndex: 2,
                fontFamily: FONT_DISPLAY,
                fontWeight: 800,
                fontSize: 76,
                letterSpacing: -1,
                color: highlightWidth > 50 ? '#ffffff' : COLORS.ink,
                transition: 'color 0.15s ease',
              }}
            >
              SAYING THE LEAST
            </span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P1MagneticParadox;
