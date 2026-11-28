// ============================================================
// AnimationDefinition — Data model for a single animation
// ============================================================

export interface AnimationDefinition {
  /** Internal name matching folder/animation key (e.g. "IDLE") */
  name: string;
  /** Ordered list of texture frame keys */
  frames: string[];
  /** Frames per second */
  frameRate: number;
  /** -1 = loop forever, 0 = play once */
  repeat: number;
  /** Whether this animation is available (assets loaded) */
  available: boolean;
  /** Pose range matching the active combat window (end exclusive). */
  impactStart?: number;
  impactEnd?: number;
  /** Last entry drawing to play while crouch is held, before its authored rise. */
  holdFrame?: number;
}
