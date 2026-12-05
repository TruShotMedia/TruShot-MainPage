export const TV_TIME_ZONE = "Australia/Brisbane";

const minute = 60_000;
const day = 1_440 * minute;
const offset = 600 * minute; // Brisbane stays on AEST.
const startsAtHour = 22;
const latitude = -27.4698;
const longitude = 153.0251;
const toRadians = Math.PI / 180;
const sin = (degrees: number) => Math.sin(degrees * toRadians);
const cos = (degrees: number) => Math.cos(degrees * toRadians);

// Apparent sunrise, using the NOAA solar equations (the sun's centre is 0.833°
// below the horizon). Iterate at the estimated time of rise rather than at noon.
function sunriseOn(brisbaneMidnight: number) {
  let estimate = brisbaneMidnight + 6 * 60 * minute;
  for (let pass = 0; pass < 2; pass++) {
    const century = (estimate / day + 2_440_587.5 - 2_451_545) / 36_525;
    const meanLong = (280.46646 + century * (36_000.76983 + century * 0.0003032)) % 360;
    const anomaly = 357.52911 + century * (35_999.05029 - 0.0001537 * century);
    const eccentricity = 0.016708634 - century * (0.000042037 + 0.0000001267 * century);
    const centre = sin(anomaly) * (1.914602 - century * (0.004817 + 0.000014 * century))
      + sin(2 * anomaly) * (0.019993 - 0.000101 * century) + sin(3 * anomaly) * 0.000289;
    const omega = 125.04 - 1_934.136 * century;
    const obliquity = 23 + (26 + (21.448 - century * (46.815 + century * (0.00059 - 0.001813 * century))) / 60) / 60
      + 0.00256 * cos(omega);
    const declination = Math.asin(sin(obliquity) * sin(meanLong + centre - 0.00569 - 0.00478 * sin(omega)));
    const y = Math.tan(obliquity * toRadians / 2) ** 2;
    const equationOfTime = (4 / toRadians) * (y * sin(2 * meanLong) - 2 * eccentricity * sin(anomaly)
      + 4 * eccentricity * y * sin(anomaly) * cos(2 * meanLong)
      - 0.5 * y ** 2 * sin(4 * meanLong) - 1.25 * eccentricity ** 2 * sin(2 * anomaly));
    const hourAngle = Math.acos((cos(90.833) - sin(latitude) * Math.sin(declination)) / (cos(latitude) * Math.cos(declination))) / toRadians;
    estimate = brisbaneMidnight + offset + (720 - 4 * (longitude + hourAngle) - equationOfTime) * minute;
  }
  return new Date(Math.round(estimate / minute) * minute);
}

export function getOvernightWindow(now: Date) {
  const instant = now.getTime();
  const midnight = Math.floor((instant + offset) / day) * day - offset;
  const startsTonight = midnight + startsAtHour * 60 * minute;
  if (instant >= startsTonight) return { sunrise: sunriseOn(midnight + day) };
  // Even in winter, Brisbane sunrise is well before 8 am.
  if (instant >= midnight + 8 * 60 * minute) return null;
  const sunrise = sunriseOn(midnight);
  return instant < sunrise.getTime() ? { sunrise } : null;
}
