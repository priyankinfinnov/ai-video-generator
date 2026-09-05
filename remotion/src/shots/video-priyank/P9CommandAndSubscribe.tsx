import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';
import { CheckCircle2, Crown, Bell, Play } from 'lucide-react';
import { COLORS, EASINGS, RADIUS, SHADOW } from '../../brand';
import { FONT_DISPLAY, FONT_BODY, FONT_MONO } from '../../fonts';
import { BrandBg, useRise, CLAMP } from '../../lib/kit';

export const compositionConfig = {
  id: 'P9CommandAndSubscribe',
  durationInSeconds: 8.8,
  fps: 30,
  width: 1920,
  height: 1080,
};

const P9CommandAndSubscribe: React.FC = () => {
  const frame = useCurrentFrame();
  const rise = useRise();

  // Animation timing
  // 51.05s ("Listen closely") -> local frame ~2
  // 52.52s ("Ask the follow-up") -> local frame ~45
  // 54.46s ("stopped chasing approval and started commanding it") -> local frame ~104
  // 57.15s ("Hit subscribe to keep building better habits") -> local frame ~185

  const step1Op = interpolate(frame, [5, 20], [0, 1], { ...CLAMP });
  const step2Op = interpolate(frame, [45, 60], [0, 1], { ...CLAMP });

  const crownOp = interpolate(frame, [100, 120], [0, 1], { ...CLAMP });
  const crownScale = interpolate(frame, [100, 120], [0.8, 1], { ...CLAMP, easing: EASINGS.overshoot });

  const subOp = interpolate(frame, [180, 200], [0, 1], { ...CLAMP });
  const subScale = interpolate(frame, [180, 200], [0.9, 1], { ...CLAMP, easing: EASINGS.easeOut });
  const bellRing = Math.sin(frame * 0.4) * (frame > 200 ? 15 : 0);

  return (
    <AbsoluteFill style={{ fontFamily: FONT_BODY }}>
      <BrandBg glow={COLORS.indigo} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28, maxWidth: 1050 }}>
          {/* Action Steps Checklist */}
          <div style={{ display: 'flex', gap: 24 }}>
            {/* Step 1 */}
            <div
              style={{
                opacity: step1Op,
                background: COLORS.paper,
                border: `1.5px solid ${COLORS.teal}`,
                borderRadius: RADIUS.panel,
                padding: '20px 32px',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                boxShadow: SHADOW.soft,
              }}
            >
              <CheckCircle2 size={28} color={COLORS.teal} />
              <div>
                <span style={{ fontFamily: FONT_MONO, fontSize: 14, color: COLORS.teal, fontWeight: 700 }}>
                  STEP 01
                </span>
                <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 24, color: COLORS.ink }}>
                  Listen Closely
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div
              style={{
                opacity: step2Op,
                background: COLORS.paper,
                border: `1.5px solid ${COLORS.indigo}`,
                borderRadius: RADIUS.panel,
                padding: '20px 32px',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                boxShadow: SHADOW.soft,
              }}
            >
              <CheckCircle2 size={28} color={COLORS.indigo} />
              <div>
                <span style={{ fontFamily: FONT_MONO, fontSize: 14, color: COLORS.indigo, fontWeight: 700 }}>
                  STEP 02
                </span>
                <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 24, color: COLORS.ink }}>
                  Ask The Follow-Up
                </div>
              </div>
            </div>
          </div>

          {/* Mindset Transformation Card */}
          <div
            style={{
              opacity: crownOp,
              transform: `scale(${crownScale})`,
              background: COLORS.paper,
              borderRadius: RADIUS.card,
              padding: '36px 54px',
              border: `2px solid ${COLORS.indigo}`,
              boxShadow: SHADOW.card,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 16,
              textAlign: 'center',
            }}
          >
            <Crown size={44} color={COLORS.indigo} />
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 44, color: COLORS.ink }}>
              Stopped Chasing Approval ➔ <span style={{ color: COLORS.indigo }}>Commanding Respect</span>
            </div>
          </div>

          {/* Subscribe CTA Banner */}
          <div
            style={{
              opacity: subOp,
              transform: `scale(${subScale})`,
              background: COLORS.ink,
              color: '#ffffff',
              borderRadius: RADIUS.pill,
              padding: '18px 48px',
              display: 'flex',
              alignItems: 'center',
              gap: 20,
              boxShadow: SHADOW.card,
            }}
          >
            <div
              style={{
                width: 44,
                height: 32,
                borderRadius: 8,
                background: '#FF0000',
                display: 'flex',
                alignItems: 'center',
                justify: 'center',
              }}
            >
              <Play size={20} color="#ffffff" fill="#ffffff" />
            </div>
            <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 28 }}>
              Hit Subscribe For Better Habits
            </span>
            <div
              style={{
                background: COLORS.indigo,
                borderRadius: '50%',
                width: 44,
                height: 44,
                display: 'flex',
                alignItems: 'center',
                justify: 'center',
                transform: `rotate(${bellRing}deg)`,
              }}
            >
              <Bell size={24} color="#ffffff" />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export default P9CommandAndSubscribe;
