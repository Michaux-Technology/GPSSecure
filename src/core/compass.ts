/**
 * Cap « vers le haut de l'écran » à partir du cap du haut physique de l'appareil.
 * rotation : rotation de l'écran Android (0, 90, 180 ou 270 degrés).
 */
export const screenHeading = (deviceHeading: number, rotation: number) => (deviceHeading + rotation + 360) % 360;

/** Lisse la boussole en tenant compte du passage 359° → 0° ; les petites variations sont ignorées. */
export function smoothHeading(previous: number | null, next: number): number {
  if (previous === null) return next;
  const delta = ((next - previous + 540) % 360) - 180;
  if (Math.abs(delta) < 3) return previous;
  return (previous + delta * 0.5 + 360) % 360;
}
