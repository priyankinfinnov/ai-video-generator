import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';
import { AlertTriangle, MessageSquare, LogOut } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P2ChatterTrap',
  durationInSeconds: 3.92,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P2ChatterTrap: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // Speech bubble staggered arrivals
  // Cue 1: frame 3 (8.69s) -> "talk too much"
  // Cue 2: frame 49 (10.21s) -> "fill every pause"
  // Cue 3 & Alert: frame 90..108 (12.20s) -> "search for the exit"
  const bubble1Op = interpolate(frame, [0, 12], [0, 1], { ...CLAMP });
  const bubble1Y = interpolate(frame, [0, 12], [20, 0], { ...CLAMP, easing: EASINGS.easeOut });

  const bubble2Op = interpolate(frame, [35, 49], [0, 1], { ...CLAMP });
  const bubble2Y = interpolate(frame, [35, 49], [20, 0], { ...CLAMP, easing: EASINGS.easeOut });

  const bubble3Op = interpolate(frame, [65, 80], [0, 1], { ...CLAMP });
  const bubble3Y = interpolate(frame, [65, 80], [20, 0], { ...CLAMP, easing: EASINGS.easeOut });

  // Warning Alert pop at exit cue (~frame 90..108)
  const alertOp = interpolate(frame, [90, 108], [0, 1], { ...CLAMP });
  const alertScale = interpolate(frame, [90, 108], [0.85, 1], { ...CLAMP, easing: EASINGS.overshoot });

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.pink} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div
          style={{
            ...rise(4, 16),
            width: 900,
            background: COLORS.paper,
            borderRadius: RADIUS.card,
            padding: '36px 44px',
            border: `1px solid ${COLORS.line}`,
            boxShadow: SHADOW.card,
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: `1px solid ${COLORS.line}`,
              paddingBottom: 16,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <MessageSquare size={24} color={COLORS.pink} />
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 26, color: COLORS.ink }}>
                The Chatter Trap
              </span>
            </div>
            <span style={{ fontFamily: FONT_MONO, fontSize: 16, color: COLORS.muted }}>
              OVERTALKING = ZERO EFFECT
            </span>
          </div>

          {/* Chat Bubbles Stack */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Bubble 1 */}
            <div
              style={{
                alignSelf: 'flex-end',
                background: COLORS.ink,
                color: '#ffffff',
                padding: '14px 22px',
                borderRadius: '18px 18px 4px 18px',
                fontSize: 22,
                opacity: bubble1Op,
                transform: `translateY(${bubble1Y}px)`,
                boxShadow: SHADOW.soft,
              }}
            >
              “I’d talk too much and over-explain everything…”
            </div>

            {/* Bubble 2 */}
            <div
              style={{
                alignSelf: 'flex-end',
                background: COLORS.ink,
                color: '#ffffff',
                padding: '14px 22px',
                borderRadius: '18px 18px 4px 18px',
                fontSize: 22,
                opacity: bubble2Op,
                transform: `translateY(${bubble2Y}px)`,
                boxShadow: SHADOW.soft,
              }}
            >
              “Filling every awkward pause with noise…”
            </div>

            {/* Bubble 3 */}
            <div
              style={{
                alignSelf: 'flex-end',
                background: `${COLORS.pink}18`,
                border: `1px solid ${COLORS.pink}`,
                color: COLORS.ink,
                padding: '14px 22px',
                borderRadius: '18px 18px 4px 18px',
                fontSize: 22,
                fontWeight: 600,
                opacity: bubble3Op,
                transform: `translateY(${bubble3Y}px)`,
              }}
            >
              “Desperately trying to hold their interest!”
            </div>
          </div>

          {/* Red Exit Alert Banner */}
          <div
            style={{
              opacity: alertOp,
              transform: `scale(${alertScale})`,
              marginTop: 10,
              background: '#FFF1F2',
              border: `1.5px solid ${COLORS.pink}`,
              borderRadius: RADIUS.panel,
              padding: '16px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <AlertTriangle size={28} color={COLORS.pink} />
              <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 24, color: '#9F1239' }}>
                RESULT: Audience searching for the exit
              </span>
            </div>
            <LogOut size={24} color="#9F1239" />
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P2ChatterTrap;
