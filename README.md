# Tiny Sentinel

**An 8-bit sensor watchdog in one Tiny Tapeout tile.** Synthesizable Verilog detects sudden jumps, repeated readings and sustained deviation from a reference. A three-bit score tracks recent events and a latch remembers an alarm.

[Replay a sensor trace](https://taz33m.github.io/tiny-sentinel/lab/) · [Open the 3D chip](https://taz33m.github.io/tiny-sentinel/) · [Pin map](#pin-map) · [Verification](#verification)

[![Tiny Sentinel compares the same rising input at clock 10. A frozen reference flags drift while the learning reference stays quiet.](docs/assets/replay.png)](https://taz33m.github.io/tiny-sentinel/lab/)

## When does learning hide a fault?

Start at 80 and add three counts per clock until the input reaches 200. At cycle 10 the sample is **107**. A frozen reference still reads 80. The learning reference has already reached 95. Only the frozen run has exceeded the drift threshold for four consecutive clocks.

| Same 41 samples | Normal mode | Strict mode |
| --- | --- | --- |
| Keep learning | No alarm | First alarm at cycle 6 |
| Freeze after calibration | First alarm at cycle 10 | First alarm at cycle 5 |

[Try the ramp](https://taz33m.github.io/tiny-sentinel/lab/) and step back from cycle 10 to see the drift counter change. Toggle **Strict mode** to find the first alarm under the lower thresholds. Change **Step** from 3 to 4 counts per clock in normal mode. Learning now raises drift on cycle 12. Select a cycle in **First alarm** to inspect it, then switch from **Rising** to **Falling** to replay the same rate in reverse. Ramps start at 80 or 200 and stop before crossing the opposite endpoint.

**Paste samples** accepts 2–4,096 readings from 0 to 255, including decimals, separated by commas or whitespace. **Export CSV** saves both runs with per-cycle control bits, counters and output bytes. Samples stay in the browser.

Both runs learn on the first clock. The frozen run also asserts freeze, which takes effect after initialization. The traces show the reference used **before** the clock edge. The physical debug pins expose only the high nibble **after** the update. These are digital simulations, not measurements from fabricated silicon.

## Can rounding imitate a stuck sensor?

[Choose **Rounding**](https://taz33m.github.io/tiny-sentinel/lab/) and turn on **Strict mode**. The purple trace moves while the byte stays at 72. At cycle 5, the chip sees four repeats and the original readings show zero. The host check uses the original values and keeps the hardware alarm visible.

Across two NAB temperature traces, the strict learning alarm was active for **641 cycles outside labeled windows**. The host check reduced that to **93**, but it also lost three of six labeled windows. On a separate UCI humidity trace it barely helped. [See the full benchmark, limitations and reproduction steps](benchmark/README.md).

## Pin Map

| Pin | Direction | Meaning |
| --- | --- | --- |
| `ui_in[7:0]` | input | Current 8-bit sensor sample |
| `uo_out[0]` | output | Any anomaly |
| `uo_out[1]` | output | Spike / sudden jump detected |
| `uo_out[2]` | output | Stuck-at sample detected |
| `uo_out[3]` | output | Slow drift detected |
| `uo_out[6:4]` | output | Saturating anomaly score |
| `uo_out[7]` | output | Latched alert |
| `uio_in[0]` | input | Learn/adapt baseline enable |
| `uio_in[1]` | input | Strict mode |
| `uio_in[2]` | input | Freeze baseline |
| `uio_in[3]` | input | Clear latched alert |
| `uio_out[7:4]` | output | Baseline high nibble |
| `uio_out[3:0]` | output | Tied low |

`uio_oe` is fixed to `8'b11110000`, so `uio[3:0]` are controls and `uio[7:4]` are debug outputs.

## Detection Logic

The baseline tracker initializes on the first learned sample. After that, when learning is enabled and freeze is low, it moves toward the current sample by a power-of-two fraction of the difference. If the shifted difference is zero but the sample differs, the baseline still moves by one count.

The detector uses two distances:

```text
abs_diff  = |sample - baseline|
jump_diff = |sample - previous_sample|
```

Normal mode thresholds:

| Detector | Threshold |
| --- | --- |
| Spike | `jump_diff >= 24` |
| Stuck | same sample for 8 repeats |
| Drift | `abs_diff >= 16` for 4 non-spiking cycles |

Strict mode thresholds:

| Detector | Threshold |
| --- | --- |
| Spike | `jump_diff >= 12` |
| Stuck | same sample for 4 repeats |
| Drift | `abs_diff >= 8` for 2 non-spiking cycles |

During a demo, use learn mode for calibration. For detection, deassert learn mode or assert freeze mode. If learn remains enabled, the detector still works, but slow-drift detection becomes less sensitive because the baseline tracks the signal.

## Verification

Run the [replay model](lab/model.mjs) against the actual Verilog with Node.js 22 and Icarus Verilog on your path. From the repository root, run

```sh
node test/replay.mjs
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local replay](http://127.0.0.1:8000/lab/). The [comparison](test/replay.mjs) checks **40,948 clocks** across the four examples, threshold boundaries, a ramp sweep and 100 seeded 256-clock traces with changing controls. It compares the entire output byte, debug and direction pins, and internal baseline after every edge. This checks agreement with RTL. It does not measure accuracy on real sensor faults.

### How slow is too slow?

The test sweeps all 255 nonzero integer step sizes upward from 0 and downward from 255. Each sequence ends before it would overflow. The table gives the **first alarm type** by step size in counts per clock. Rising and falling runs produced identical output bytes at every cycle.

| Mode | No alarm | Drift first | Spike first |
| --- | --- | --- | --- |
| Normal, learning | 1–3 | 4–23 | 24–255 |
| Normal, frozen | None | 1–23 | 24–255 |
| Strict, learning | 1 | 2–11 | 12–255 |
| Strict, frozen | None | 1–11 | 12–255 |

These boundaries apply to uninterrupted integer ramps with calibration on the first sample. Shorter traces can stop before the persistence counter fills. Noise, clipping or a different starting reference can change the result.

### Hardware tests

The cocotb testbench covers:

- Reset and initialization.
- Baseline learning and debug output.
- Normal mild variation.
- Spike detection.
- Stuck detection, including repeated `8'd0`.
- Drift detection with exact threshold-cycle timing.
- Strict-mode thresholds.
- Frozen baseline behavior.
- Alert latch clear priority.
- Score decay.
- Fixed `uio_oe` mapping.

With Python 3.11 and Icarus Verilog installed, run

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r test/requirements.txt
cd test
make -B
```

The passing simulation writes `test/tb.fst` for waveform inspection.

## Implementation Notes

The design is fully synchronous to `clk` with active-low reset through `rst_n`. It uses synthesizable Verilog only: no delays, no initial blocks in source, no implicit wires, and all outputs are assigned. It is designed to fit within a standard 1x1 TinyTapeout tile using simple counters, comparators, shift-based averaging, and saturating arithmetic.

## Screenshots

Passing RTL waveform:

![Tiny Sentinel RTL waveform](docs/assets/waveform.png)

GDS render from the TinyTapeout GDS workflow:

![Tiny Sentinel GDS render](docs/assets/gds_render.png)

The deployed TinyTapeout viewer is available at [taz33m.github.io/tiny-sentinel](https://taz33m.github.io/tiny-sentinel/).

## Limitations

Tiny Sentinel expects an 8-bit digital sample stream and does not digitize analog signals. The baseline is intentionally simple, so it is easy to synthesize and explain, but it is not a statistical model. Thresholds are fixed in hardware except for normal versus strict mode.
