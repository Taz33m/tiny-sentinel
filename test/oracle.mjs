import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
export function verifyRTL(vectors, expected) {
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
      maxBuffer: 64 * 1024 * 1024,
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
    console.error(expected.length, "cycles match RTL");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
