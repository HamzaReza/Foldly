/**
 * Animation timings (spec §9), initial values to tune on a device. Reduced motion multiplies every
 * duration by 0.4 and swaps the flap flip for a cross-fade.
 */
export const FOLD_MS = 420;
/** The fold sound starts when the flap lifts, not on the tap. */
export const FOLD_SOUND_START_MS = 40;
/** The punch tool travels down onto the paper. */
export const PUNCH_DOWN_MS = 140;
/** The tool rests on the paper; the hole appears at the start of this phase. */
export const PUNCH_CONTACT_MS = 110;
/** The tool lifts away again. */
export const PUNCH_LIFT_MS = 140;
/** Paper-dot particles fall away after contact. */
export const PARTICLE_MS = 520;
export const UNFOLD_STEP_MS = 360;
/** Life of one confetti burst (pieces fly out and fade). */
export const CONFETTI_MS = 900;
/** The revealed pattern stays on screen this long (confetti bursts around it) before the win overlay. */
export const WIN_HOLD_MS = 2000;
/** An unpunchable cell shakes. */
export const SHAKE_MS = 240;
/** Pause between the end of the reveal and the stars landing on the win overlay. */
export const STAR_STEP_MS = 260;

export const REDUCED_MOTION_SCALE = 0.4;

export const scaled = (ms: number, reducedMotion: boolean): number =>
  reducedMotion ? Math.round(ms * REDUCED_MOTION_SCALE) : ms;

export interface PunchTimeline {
  /** The tool touches the paper; the hole appears. */
  contact: number;
  /** The tool starts lifting. */
  lift: number;
  /** The tool is gone; input is accepted again. */
  end: number;
  /** Particles have landed. */
  particlesEnd: number;
}

export function punchTimeline(reducedMotion: boolean): PunchTimeline {
  const contact = scaled(PUNCH_DOWN_MS, reducedMotion);
  const lift = contact + scaled(PUNCH_CONTACT_MS, reducedMotion);
  const end = lift + scaled(PUNCH_LIFT_MS, reducedMotion);
  return { contact, lift, end, particlesEnd: contact + scaled(PARTICLE_MS, reducedMotion) };
}
