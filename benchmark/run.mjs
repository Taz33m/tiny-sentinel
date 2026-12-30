// Usage: node benchmark/run.mjs /path/to/verified/data
import { audit } from "../lab/model.mjs";
import { verifyRTL } from "../test/oracle.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const read = (file) =>
  readFileSync(join(process.argv[2], file), "utf8").trim().split(/\r?\n/);
const windows = JSON.parse(read("combined_windows.json").join("\n"));
const datasets = [];
for (const name of ["machine", "ambient"]) {
  const file = name + "_temperature_system_failure.csv";
  const rows = read(file)
    .slice(1)
    .map((line) => {
      const [t, v] = line.split(",");
      return {
        time: Date.parse(t.replace(" ", "T") + "Z"),
        value: Number(v),
        window: windows["realKnownCause/" + file].findIndex(
          ([a, b]) => t >= a.slice(0, 19) && t <= b.slice(0, 19),
        ),
      };
    });
  datasets.push({ name, rows, interval: name === "machine" ? 5 : 60 });
}
const air = read("AirQualityUCI.csv")
  .slice(1)
  .map((line) => line.split(";"))
  .filter((r) => r[0]);
for (const j of [12, 13]) {
  const rows = air.map((r) => {
    const [d, m, y] = r[0].split("/").map(Number);
    const v = Number(r[j].replace(",", "."));
    return {
      time: Date.UTC(y, m - 1, d, Number(r[1].split(".")[0])),
      value: v === -200 ? null : v + (j === 12 ? 10 : 0),
      window: -1,
    };
  });
  datasets.push({
    name: j === 12 ? "temperature" : "humidity",
    rows,
    interval: 60,
  });
}
const vectors = [],
  expected = [];
const count = (arr, key) => arr.filter((r) => r[key]).length;
const report = [
  "channel,mode,segments,rows,background,chip_on,host_on,stuck,rounding_only,spikes,drifts,chip_windows,host_windows,freeze_trials,freeze_detected",
];
for (const { name, rows, interval } of datasets) {
  const segments = [];
  let prev;
  for (const r of rows) {
    if (r.value === null) {
      prev = undefined;
      continue;
    }
    if (!prev || r.time - prev.time !== interval * 60000) segments.push([]);
    segments.at(-1).push(r);
    prev = r;
  }
  for (const pins of [1, 3, 5, 7]) {
    const background = [],
      all = [],
      hits = { alarm: new Set(), hostAlarm: new Set() };
    let trials = 0,
      detected = 0;
    for (const segment of segments) {
      const raw = segment.map((r) => r.value);
      const trace = audit(raw, pins);
      vectors.push("1000");
      trace.forEach((r, i) => {
        const w = segment[i].window;
        all.push(r);
        vectors.push(((pins << 8) | r.sample).toString(16));
        expected.push(r);
        if (w === -1) background.push(r);
        else for (const k of Object.keys(hits)) if (r[k]) hits[k].add(w + 1);
        assert.ok(!r.hostAlarm || r.alarm);
      });
      // Controlled positive: hold every 128th reading for 12 additional clocks.
      // Only score positions where the unmodified trace didn't already trip.
      const edited = raw.slice(),
        starts = [];
      const delay = pins & 2 ? 4 : 8;
      for (let i = 127; i + 12 < raw.length; i += 128) {
        if (trace[i + delay].stuck) continue;
        starts.push(i);
        edited.fill(raw[i], i + 1, i + 13);
      }
      if (starts.length) {
        const frozen = audit(edited, pins);
        for (const i of starts) {
          trials++;
          const r = frozen[i + delay];
          if (r.stuck && !r.roundingOnly) detected++;
        }
      }
    }
    assert.equal(trials, detected);
    const hit = (k) => [...hits[k]].join("+") || "-";
    report.push(
      [
        name,
        pins,
        segments.length,
        all.length,
        background.length,
        count(background, "alarm"),
        count(background, "hostAlarm"),
        count(background, "stuck"),
        count(background, "roundingOnly"),
        count(background, "spike"),
        count(background, "drift"),
        hit("alarm"),
        hit("hostAlarm"),
        trials,
        detected,
      ].join(","),
    );
  }
}
verifyRTL(vectors, expected);
console.log(report.join("\n"));
