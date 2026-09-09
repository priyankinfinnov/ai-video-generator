import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';
import { Quote, RefreshCw, Eye } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P7Phrase1Flip',
  durationInSeconds: 8.48,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P7Phrase1Flip: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // Animation timing
  // Cue 1: frame 16 (30.87s) -> "Phrase #1"
  // Cue 2: frame 52 (32.08s) -> "Tell me more about that"
  // Cue 3: frame 108 (33.92s) -> "flips the script"
  // Cue 4: frame 180 (36.33s) -> "you listen"
  // Cue 5: frame 238 (38.27s) -> "suddenly you hold the attention"

  const quoteOp = interpolate(frame, [38, 52], [0, 1], { ...CLAMP });
  const quoteScale = interpolate(frame, [38, 52], [0.92, 1], { ...CLAMP, easing: EASINGS.easeOut });

  const flipProgress = interpolate(frame, [100, 128], [0, 1], { ...CLAMP, easing: EASINGS.easeInOut });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.indigo} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 36, maxWidth: 1100 }}>
          {/* Eyebrow Level Tag */}
          <div
            style={{
              ...rise(4, 12),
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              background: `${COLORS.indigo}14`,
              border: `1px solid ${COLORS.indigo}44`,
              borderRadius: RADIUS.pill,
              padding: '8px 24px',
            }}
          >
            <span style={{ fontFamily: FONT_MONO, fontSize: 18, color: COLORS.indigo, fontWeight: 700, letterSpacing: 2 }}>
              PHRASE NUMBER 1
            </span>
          </div>

          {/* Quote Card */}
          <div
            style={{
              opacity: quoteOp,
              transform: `scale(${quoteScale})`,
              background: COLORS.paper,
              borderRadius: RADIUS.card,
              padding: '40px 64px',
              border: `2px solid ${COLORS.indigo}`,
              boxShadow: SHADOW.card,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 18,
              textAlign: 'center',
              position: 'relative',
            }}
          >
            <Quote size={40} color={COLORS.indigo} style={{ opacity: 0.6 }} />
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 58, color: COLORS.ink, lineHeight: 1.1 }}>
              “Tell me more about that.”
            </div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 22, color: COLORS.muted }}>
              The magic unlock phrase that transforms conversations.
            </div>
          </div>

          {/* Flip The Script Balance Meter */}
          <div
            style={{
              ...rise(100, 16),
              width: 900,
              background: COLORS.paper,
              borderRadius: RADIUS.panel,
              padding: '24px 36px',
              border: `1.5px solid ${COLORS.line}`,
              boxShadow: SHADOW.soft,
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <RefreshCw
                  size={20}
                  color={COLORS.teal}
                  style={{ transform: `rotate(${flipProgress * 180}deg)` }}
                />
                <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 20, color: COLORS.ink }}>
                  IT FLIPS THE SCRIPT
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: COLORS.teal, fontFamily: FONT_MONO, fontSize: 16, fontWeight: 700 }}>
                <Eye size={18} />
                YOU HOLD ATTENTION (100%)
              </div>
            </div>

            {/* Split Progress Bar */}
            <div style={{ display: 'flex', height: 32, borderRadius: 10, overflow: 'hidden', border: `1px solid ${COLORS.line}` }}>
              {/* Them Talking (80%) */}
              <div
                style={{
                  width: `${interpolate(flipProgress, [0, 1], [30, 80])}%`,
                  background: COLORS.indigo,
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: FONT_MONO,
                  fontSize: 14,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  padding: '0 8px',
                }}
              >
                THEM TALKING ({Math.round(interpolate(flipProgress, [0, 1], [30, 80]))}%)
              </div>

              {/* You Listening (20%) */}
              <div
                style={{
                  width: `${interpolate(flipProgress, [0, 1], [70, 20])}%`,
                  background: `${COLORS.teal}`,
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: FONT_MONO,
                  fontSize: 13,
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  padding: '0 8px',
                }}
              >
                YOU LISTENING ({Math.round(interpolate(flipProgress, [0, 1], [70, 20]))}%)
              </div>
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P7Phrase1Flip;
