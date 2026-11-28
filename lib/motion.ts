// Motion tokens. Motion takes SECONDS; CSS takes milliseconds. Mirror of styles/tokens.css.
export const dur = { press: 0.1, fast: 0.16, base: 0.24, slow: 0.42 };
export const ease = { out: [0.23, 1, 0.32, 1], inOut: [0.77, 0, 0.175, 1], in: [0.55, 0, 1, 0.45] } as const;
export const spring = {
  snappy: { type: 'spring', stiffness: 520, damping: 34 },              // the waterline under a finger: no bounce
  settle: { type: 'spring', stiffness: 220, damping: 22 },              // water finding its level: a few px of overshoot
  thud: { type: 'spring', stiffness: 700, damping: 28, mass: 0.9 },     // the lien clamp snapping shut
} as const;
