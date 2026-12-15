'use client';

import { MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';

/** Alle Motion-animaties (panelen, segmentlens) volgen de systeeminstelling "minder beweging". */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
