import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';
import { Volume2, VolumeX, CheckCircle, XCircle } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P3WeightOfSilence',
  durationInSeconds: 4.65,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P3WeightOfSilence: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // Animation timing
  // Cue 1: frame 51 (15.66s) -> "weight doesn't come from being louder"
  // Cue 2: frame 123 (18.05s) -> "comes from knowing when to shut up"
  const col1Scale = interpolate(frame, [4, 18], [0.92, 1], { ...CLAMP, easing: EASINGS.easeOut });
  const col1Op = interpolate(frame, [4, 18], [0, 1], { ...CLAMP });

  const col2Scale = interpolate(frame, [50, 68], [0.92, 1], { ...CLAMP, easing: EASINGS.easeOut });
  const col2Op = interpolate(frame, [50, 68], [0, 1], { ...CLAMP });

  const stampOp = interpolate(frame, [115, 125], [0, 1], { ...CLAMP });
  const stampScale = interpolate(frame, [115, 125], [1.3, 1], { ...CLAMP, easing: EASINGS.overshoot });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.indigo} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 36 }}>
          {/* Header */}
          <div style={{ ...rise(2, 14), textAlign: 'center' }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 20, color: COLORS.indigo, letterSpacing: 2, fontWeight: 600 }}>
              THE CORE TRUTH
            </span>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 56, color: COLORS.ink, marginTop: 6 }}>
              Where Does Real Gravitas Come From?
            </div>
          </div>

          {/* 2-Column Comparison */}
          <div style={{ display: 'flex', gap: 32 }}>
            {/* Column 1: Being Louder (Wrong) */}
            <div
              style={{
                width: 480,
                background: COLORS.paper,
                borderRadius: RADIUS.card,
                padding: '36px 32px',
                border: `1.5px solid ${COLORS.line}`,
                boxShadow: SHADOW.soft,
                opacity: col1Op,
                transform: `scale(${col1Scale})`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 20,
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: '50%',
                  background: '#FFF1F2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Volume2 size={32} color={COLORS.pink} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <XCircle size={22} color={COLORS.pink} />
                <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 26, color: COLORS.pink }}>
                  BEING LOUDER
                </span>
              </div>
              <p style={{ fontSize: 20, color: COLORS.muted, lineHeight: 1.4, margin: 0 }}>
                Raises volume, fills every gap, creates friction and fatigue.
              </p>
              <div style={{ fontFamily: FONT_MONO, fontSize: 16, color: COLORS.pink, fontWeight: 600 }}>
                WEIGHT: 0%
              </div>
            </div>

            {/* Column 2: Knowing When to Shut Up (Right) */}
            <div
              style={{
                width: 480,
                background: COLORS.paper,
                borderRadius: RADIUS.card,
                padding: '36px 32px',
                border: `2px solid ${COLORS.indigo}`,
                boxShadow: SHADOW.card,
                opacity: col2Op,
                transform: `scale(${col2Scale})`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 20,
                textAlign: 'center',
                position: 'relative',
              }}
            >
              <div
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: '50%',
                  background: `${COLORS.indigo}15`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <VolumeX size={32} color={COLORS.indigo} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle size={22} color={COLORS.teal} />
                <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 26, color: COLORS.indigo }}>
                  TIMED SILENCE
                </span>
              </div>
              <p style={{ fontSize: 20, color: COLORS.ink, fontWeight: 500, lineHeight: 1.4, margin: 0 }}>
                Knowing when to stop talking and let the point land.
              </p>
              <div style={{ fontFamily: FONT_MONO, fontSize: 16, color: COLORS.teal, fontWeight: 700 }}>
                WEIGHT: 100%
              </div>

              {/* Victory Stamp */}
              <div
                style={{
                  position: 'absolute',
                  bottom: -20,
                  opacity: stampOp,
                  transform: `scale(${stampScale})`,
                  background: COLORS.teal,
                  color: '#ffffff',
                  fontFamily: FONT_DISPLAY,
                  fontWeight: 800,
                  fontSize: 18,
                  letterSpacing: 1.5,
                  padding: '8px 24px',
                  borderRadius: RADIUS.pill,
                  boxShadow: SHADOW.soft,
                }}
              >
                COMMANDS RESPECT
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P3WeightOfSilence;
