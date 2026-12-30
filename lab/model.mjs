// Values on each row are sampled just after the rising edge. Detection uses
// the OLD baseline. The debug nibble on uio_out shows the updated baseline.
export function replay(samples, control) {
  let base = null,
    last = null,
    repeats = 0,
    run = 0,
    score = 0,
    latch = false;
  return samples.map((sample, i) => {
    if (!Number.isInteger(sample) || sample < 0 || sample > 255)
      throw new RangeError(`Sample ${i + 1} must be a byte.`);
    const pins = typeof control === "number" ? control : control[i];
    if (!Number.isInteger(pins) || pins < 0 || pins > 15)
      throw new RangeError(`Invalid controls at sample ${i + 1}.`);
    const strict = !!(pins & 2);
    const reference = base;
    const jump = last === null ? null : Math.abs(sample - last);
    const error = base === null ? null : Math.abs(sample - base);
    const spike = jump !== null && jump >= (strict ? 12 : 24);
    repeats = sample === last ? Math.min(15, repeats + 1) : 0;
    const stuck = repeats >= (strict ? 4 : 8);
    run =
      !spike && error !== null && error >= (strict ? 8 : 16)
        ? Math.min(15, run + 1)
        : 0;
    const drift = run >= (strict ? 2 : 4);
    const event = spike || stuck || drift;
    score = event ? Math.min(7, score + 2) : Math.max(0, score - 1);
    const alarm = event || score >= 4;
    latch = !(pins & 8) && (alarm || latch);
    if (pins & 1) {
      if (base === null) base = sample;
      else if (!(pins & 4) && error)
        base += Math.sign(sample - base) * Math.max(1, error >> 2);
    }
    if (base !== null) last = sample;
    const output =
      (latch << 7) |
      (score << 4) |
      (drift << 3) |
      (stuck << 2) |
      (spike << 1) |
      Number(alarm);
    return {
      cycle: i + 1,
      sample,
      pins,
      reference,
      base,
      jump,
      error,
      repeats,
      run,
      spike,
      stuck,
      drift,
      score,
      alarm,
      latch,
      output,
    };
  });
}

// End before we cross the other rail. Clamping could introduce a false
// repeat when the interval is not a multiple of the chosen step.
export function ramp(step, falling = false) {
  if (!Number.isInteger(step) || step < 1 || step > 30)
    throw new RangeError("Step must be 1–30.");
  return Array.from({ length: 1 + Math.floor(120 / step) }, (_, i) =>
    falling ? 200 - step * i : 80 + step * i,
  );
}

export const examples = {
  Ramp: ramp(3),
  Spike: [80, 81, 79, 80, 82, 81, 126, 80, 79, 82, 80, 81, 79, 80, 78, 79, 81],
  Stuck: [80, 81, 80, 82, 81, ...Array(13).fill(81), 82, 80, 81, 79, 82],
  Borderline: [
    80, 81, 82, 95, 94, 96, 97, 98, 100, 101, 99, 97, 93, 89, 85, 81, 80,
  ],
};

// Adjacent values differ, yet the first ten produce the same bus byte.
export const roundingExample = [
  72.1, 72.2, 71.9, 72.3, 72.1, 71.8, 72.2, 72.4, 72.1, 71.9, 73, 74, 75, 74,
  73,
];

export function parseSamples(text) {
  const parts = text.trim().split(/\s*,\s*|\s+/);
  if (parts.length > 4096 || parts.length < 2)
    throw Error("Enter 2 to 4,096 samples.");
  return parts.map((v, i) => {
    if (!/^\d+(?:\.\d{1,12})?$/.test(v) || Number(v) > 255)
      throw Error(
        `Sample ${i + 1} must be 0–255 with up to 12 decimal places.`,
      );
    return Number(v);
  });
}

// Host-side annotation for sources with finer resolution than the bus.
// Always return the original pin values and latch, even on disputed alarms.
export function audit(raw, pins) {
  if (![1, 3, 5, 7].includes(pins))
    throw Error("Expected fixed learning controls");
  const limit = pins & 2 ? 4 : 8;
  const bytes = raw.map((value) => {
    if (!Number.isFinite(value) || value < 0 || value > 255)
      throw new RangeError("Reading outside 0–255");
    return Math.round(value);
  });
  let identical = 0,
    hostScore = 0;
  return replay(bytes, pins).map((row, i) => {
    identical = raw[i] === raw[i - 1] ? identical + 1 : 0;
    const roundingOnly = row.stuck && identical < limit;
    const event = row.spike || row.drift || (row.stuck && !roundingOnly);
    hostScore = event ? Math.min(7, hostScore + 2) : Math.max(0, hostScore - 1);
    return {
      ...row,
      raw: raw[i],
      identical,
      roundingOnly,
      hostScore,
      hostAlarm: event || hostScore >= 4,
    };
  });
}
