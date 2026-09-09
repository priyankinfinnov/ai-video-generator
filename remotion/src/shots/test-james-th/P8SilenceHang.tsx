import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';
import { VolumeX, ShieldAlert } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P8SilenceHang',
  durationInSeconds: 6.55,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P8SilenceHang: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // Animation timing
  // Cue 1: frame 84 (41.70s) -> "They jump right back in"
  // Cue 2: frame 118 (42.84s) -> "Don't do that"
  // Cue 3: frame 163..187 (44.35s - 45.16s) -> "Let the silence hang"

  const errorOp = interpolate(frame, [70, 84], [0, 1], { ...CLAMP });
  const errorScale = interpolate(frame, [70, 84], [0.92, 1], { ...CLAMP, easing: EASINGS.easeOut });

  const silenceOp = interpolate(frame, [145, 165], [0, 1], { ...CLAMP });
  const silenceScale = interpolate(frame, [145, 165], [0.92, 1], { ...CLAMP, easing: EASINGS.easeOut });

  // Waveform amplitude shrinking as silence hangs
  const waveAmp = interpolate(frame, [150, 185], [36, 4], { ...CLAMP, easing: EASINGS.easeOut });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.yellow} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 32, maxWidth: 1000 }}>
          {/* Top Title */}
          <div style={{ ...rise(2, 14), textAlign: 'center' }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 20, color: COLORS.pink, letterSpacing: 2, fontWeight: 700 }}>
              CRITICAL MISTAKE TO AVOID
            </span>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 54, color: COLORS.ink, marginTop: 6 }}>
              Where Most People Mess It Up
            </div>
          </div>

          {/* Error Banner: Jumping Right Back In */}
          <div
            style={{
              opacity: errorOp,
              transform: `scale(${errorScale})`,
              width: 850,
              background: '#FFF1F2',
              border: `2px solid ${COLORS.pink}`,
              borderRadius: RADIUS.panel,
              padding: '24px 36px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <ShieldAlert size={36} color={COLORS.pink} />
              <div>
                <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 26, color: '#9F1239' }}>
                  Jumping Right Back In ❌
                </div>
                <div style={{ fontSize: 18, color: '#9F1239', opacity: 0.85, marginTop: 2 }}>
                  Fills the space out of anxiety, killing the moment.
                </div>
              </div>
            </div>
          </div>

          {/* Hero Recommendation Card: Let The Silence Hang */}
          <div
            style={{
              opacity: silenceOp,
              transform: `scale(${silenceScale})`,
              width: 850,
              background: COLORS.paper,
              border: `2px solid ${COLORS.teal}`,
              borderRadius: RADIUS.card,
              padding: '36px 44px',
              boxShadow: SHADOW.card,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 20,
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <VolumeX size={32} color={COLORS.teal} />
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 40, color: COLORS.teal }}>
                LET THE SILENCE HANG
              </span>
            </div>

            {/* Flat Waveform Visualizer */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, height: 50 }}>
              {Array.from({ length: 24 }).map((_, i) => {
                const height = Math.sin(frame * 0.2 + i) * waveAmp + 12;
                return (
                  <div
                    key={i}
                    style={{
                      width: 6,
                      height: Math.max(6, height),
                      borderRadius: 3,
                      background: COLORS.teal,
                    }}
                  />
                );
              })}
            </div>

            <div style={{ fontFamily: FONT_BODY, fontSize: 22, color: COLORS.ink, fontWeight: 500 }}>
              “Silence builds anticipation and shows total composure.”
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P8SilenceHang;
