// Activity coloring — mirror of backend/app/analysis/classify.py semantics.
// solid blue = idle, white = uncertain, solid red = active.
// Confidence scales how far the color departs from neutral white.

const BLUE: [number, number, number] = [43, 108, 176];
const WHITE: [number, number, number] = [255, 255, 255];
const RED: [number, number, number] = [229, 62, 62];

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function mix(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/** RGB for a (score, confidence) pair. */
export function activityRGB(score: number, confidence: number): [number, number, number] {
  const signed = (clamp01(score) - 0.5) * 2; // -1 idle .. +1 active
  const mag = Math.abs(signed);
  const target = signed >= 0 ? RED : BLUE;
  const base = mix(WHITE, target, mag); // full activity color at high magnitude
  return mix(WHITE, base, clamp01(confidence)); // low confidence washes toward white
}

export function activityColor(score: number, confidence: number): string {
  const [r, g, b] = activityRGB(score, confidence);
  return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
}
