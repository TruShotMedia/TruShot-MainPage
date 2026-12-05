const dawn = 5 * 60;
const dusk = 20 * 60;
const night = 21 * 60;
const rampMinutes = 60;
const maxDim = 0.38;

export function getTvLighting(now: Date) {
  // Dimming follows the kiosk's wall clock, independently of the Brisbane agenda.
  const minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const isNight = minutes >= night || minutes < dawn;
  const progress = isNight ? 1
    : minutes < dawn + rampMinutes ? (dawn + rampMinutes - minutes) / rampMinutes
    : Math.max(0, (minutes - dusk) / rampMinutes);
  // Smoothstep starts and ends with a flat slope, including across midnight.
  const dim = maxDim * progress * progress * (3 - 2 * progress);
  return { theme: isNight ? "dark" : "light", dim } as const;
}
