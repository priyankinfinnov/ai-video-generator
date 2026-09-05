import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';
import { HelpCircle, Sparkles } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P6LeanInQuestion',
  durationInSeconds: 2.5,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P6LeanInQuestion: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // 32.28s ("lean in") -> frame 38
  const zoomScale = interpolate(frame, [0, 75], [0.95, 1.05], { ...CLAMP });

  const highlightWipe = interpolate(frame, [30, 48], [0, 100], {
    ...CLAMP,
    easing: EASINGS.easeOut,
  });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.indigo} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            ...rise(2, 14),
            transform: `${rise(2, 14).transform} scale(${zoomScale})`,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 28,
            textAlign: 'center',
            maxWidth: 1200,
          }}
        >
          {/* Eyebrow Icon */}
          <div
            style={{
              ...rise(4, 10),
              width: 72,
              height: 72,
              borderRadius: '50%',
              background: `${COLORS.indigo}18`,
              border: `2px solid ${COLORS.indigo}`,
              display: 'flex',
              alignItems: 'center',
              justify: 'center',
              boxShadow: SHADOW.soft,
            }}
          >
            <HelpCircle size={40} color={COLORS.indigo} />
          </div>

          {/* Main Question */}
          <div
            style={{
              ...rise(8, 16),
              fontFamily: FONT_DISPLAY,
              fontWeight: 800,
              fontSize: 72,
              lineHeight: 1.1,
              color: COLORS.ink,
            }}
          >
            So How Do You Get Them To <br />
            <span style={{ position: 'relative', display: 'inline-block', padding: '0 12px' }}>
              <span
                style={{
                  position: 'absolute',
                  bottom: 6,
                  left: 0,
                  width: `${highlightWipe}%`,
                  height: 18,
                  background: `${COLORS.indigo}40`,
                  borderRadius: 6,
                  zIndex: 1,
                }}
              />
              <span style={{ position: 'relative', zIndex: 2, color: COLORS.indigo }}>
                LEAN IN INSTANTLY?
              </span>
            </span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P6LeanInQuestion;
