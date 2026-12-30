// From repo root: node test/replay.mjs (requires iverilog and vvp).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ramp, examples, parseSamples, replay } from "../lab/model.mjs";

assert.deepEqual(parseSamples("1, 2\n3  255"), [1, 2, 3, 255]);
for (const bad of [
  "",
  "1",
  "1,,2",
  "1,2,",
  "-2 8",
  "3.5 2",
  "2 256",
  "0 ".repeat(4097),
])
  assert.throws(() => parseSamples(bad));
for (let step = 1; step <= 30; step++) {
  const rise = ramp(step),
    fall = ramp(step, true);
  assert.equal(rise.length, 1 + Math.floor(120 / step));
  assert.deepEqual(
    fall,
    rise.map((v) => 280 - v),
  );
  assert.ok(rise.at(-1) <= 200 && rise.at(-1) + step > 200);
  for (const pins of [1, 3, 5, 7]) {
    assert.deepEqual(
      replay(rise, pins).map((r) => r.output),
      replay(fall, pins).map((r) => r.output),
    );
  }
}
for (const v of [0, 31, NaN, 1.5]) assert.throws(() => ramp(v));
const vectors = [],
  expected = [];
function check(samples, controls) {
  vectors.push("1000");
  const rows = replay(samples, controls);
  for (const r of rows) {
    vectors.push(((r.pins << 8) | r.sample).toString(16));
    expected.push(r);
  }
  return rows;
}
for (const [name, samples] of Object.entries(examples)) {
  const cycles = [1, 5, 3, 7].map(
    (pins) => check(samples, pins).find((r) => r.alarm)?.cycle ?? "-",
  );
  console.log(name, ...cycles);
  if (name === "Ramp") assert.deepEqual(cycles, ["-", 10, 6, 5]);
}
for (const strict of [0, 2]) {
  for (const delta of [
    0, 1, 7, 8, 9, 11, 12, 13, 15, 16, 17, 23, 24, 25, 255,
  ]) {
    for (const start of [0, 255])
      check([start, ...Array(20).fill(Math.abs(start - delta))], 5 | strict);
  }
}
// Sweep every nonzero integer slope in both directions. Stop at the last
// representable sample, before clipping would introduce artificial repeats.
for (const controls of [1, 5, 3, 7]) {
  const strict = Boolean(controls & 2);
  const freeze = Boolean(controls & 4);
  const firstDrift = freeze ? 1 : strict ? 2 : 4;
  const firstSpike = strict ? 12 : 24;
  for (let step = 1; step <= 255; step++) {
    const ramp = Array.from(
      { length: 1 + Math.floor(255 / step) },
      (_, i) => step * i,
    );
    const up = check(ramp, controls);
    const down = check(
      ramp.map((v) => 255 - v),
      controls,
    );
    assert.deepEqual(
      up.map((r) => r.output),
      down.map((r) => r.output),
    );
    const first = up.find((r) => r.alarm);
    const expectedType =
      step >= firstSpike ? "spike" : step >= firstDrift ? "drift" : "quiet";
    assert.equal(
      first
        ? first.spike
          ? "spike"
          : first.drift
            ? "drift"
            : "other"
        : "quiet",
      expectedType,
    );
  }
  console.log(
    strict ? "strict" : "normal",
    freeze ? "frozen" : "learning",
    "drift from",
    firstDrift,
    "spike from",
    firstSpike,
  );
}
let seed = 12345;
const rand = () =>
  (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24;
for (let trial = 0; trial < 100; trial++) {
  const samples = Array.from({ length: 256 }, rand);
  const pins = samples.map(() => rand() & 15);
  check(samples, pins);
}
const dir = mkdtempSync(join(tmpdir(), "sentinel-"));
try {
  const sim = join(dir, "sim");
  execFileSync("iverilog", [
    "-g2012",
    "-s",
    "replay_tb",
    "-o",
    sim,
    "test/replay_tb.v",
    ...[
      "baseline_tracker",
      "anomaly_detector",
      "score_accumulator",
      "tt_um_tazeem_tiny_sentinel",
    ].map((m) => "src/" + m + ".v"),
  ]);
  const lines = execFileSync("vvp", [sim], {
    input: vectors.join("\n") + "\n",
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .filter((line) => !line.includes("$finish"));
  assert.equal(lines.length, expected.length);
  expected.forEach((r, i) =>
    assert.deepEqual(
      lines[i].trim().split(/\s+/).map(Number),
      [r.output, r.base & 240, 240, r.base ?? 0],
      `vector ${i}: ${JSON.stringify(r)}`,
    ),
  );
  console.log(expected.length, "cycles match RTL");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
