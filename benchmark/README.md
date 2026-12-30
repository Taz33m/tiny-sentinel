# When a changing sensor looks stuck

Five consecutive values can all round to 72 while the source changes at every clock. Strict mode correctly flags a repeated bus value. The flag alone cannot tell us whether the sensor froze.

[Try **Rounding** in the replay](https://taz33m.github.io/tiny-sentinel/lab/) · [All 16 results](results.csv) · [Runner](run.mjs)

[![An illustrative decimal signal, the rounded bus value and the two alarm counts](../docs/assets/rounding.png)](https://taz33m.github.io/tiny-sentinel/lab/)

## What changed

The host keeps the original readings. It counts exact consecutive repeats before rounding, applies the same four- or eight-repeat limit and recomputes the score and live alarm. Spikes and drift always count. This is a second interpretation for review. The chip, its latch and its reported alarm are unchanged. You cannot reconstruct this distinction from bytes alone.

## What it cost

The [Numenta Anomaly Benchmark](https://github.com/numenta/NAB/blob/ea702d75cc2258d9d7dd35ca8e5e2539d71f3140/data/README.md) has four labeled windows for machine temperature and two for office temperature. These cover system events, including a planned shutdown. They do not establish when a sensor physically failed.

| Learning mode | Cycles outside windows | Chip alarm on | Host alarm on | Windows touched, chip → host |
|---|---:|---:|---:|---:|
| Machine · normal | 20,427 | 8 | 5 | 2/4 → 2/4 |
| Machine · strict | 20,427 | 474 | 93 | 4/4 → 3/4 |
| Office · normal | 6,541 | 0 | 0 | 1/2 → 0/2 |
| Office · strict | 6,541 | 167 | 0 | 2/2 → 0/2 |

Strict learning produced 471 outside-window stuck flags. All 471 depended on rounding. Removing that evidence also reduced score carryover, so the live alarm dropped from 641 to 93 cycles. The host lost the third machine window and both office windows. **Keep the hardware signal visible.** A change too small to cross a byte boundary may itself be interesting.

A window counts once if the live alarm is high anywhere inside it, even if an alarm began earlier. The windows can span days. Outside-window counts measure alarm burden, not proven false positives. These are descriptive comparisons, not official NAB scores. Frozen strict mode illustrates the danger of optimizing coverage alone. It touches every machine window but is also active for 11,224 of 20,427 background cycles.

## Independent sensor channels

After identifying the rounding issue on NAB, we applied the same rule without fitting parameters to the [UCI Air Quality dataset](https://archive.ics.uci.edu/dataset/360/air+quality) by S. De Vito, [DOI 10.24432/C59K5F](https://doi.org/10.24432/C59K5F). Neither channel supplies fault windows. Each has 8,991 usable hourly readings.

| Learning mode | Chip alarm on | Host alarm on | Rounding-only stuck flags | Drift flags |
|---|---:|---:|---:|---:|
| Temperature · normal | 47 | 0 | 34 | 0 |
| Temperature · strict | 677 | 212 | 341 | 165 |
| Humidity · normal | 189 | 189 | 0 | 136 |
| Humidity · strict | 4,982 | 4,980 | 2 | 3,072 |

Humidity is the clearest remaining problem. Strict learning still asserts the host alarm on 55% of samples. The same numerical threshold means different things in percentage points and degrees. A useful next test would compare per-channel scales on a separate time period with independently labeled faults.

### Controlled freezes

Every 128th reading within a continuous segment was held for 12 more samples in a separate copy. We skipped incomplete tails and cases already stuck at the test clock. On the UCI channels, strict learning preserved all 116 eligible inserted holds at the expected fourth repeat. These are controlled software checks. They do not establish recall on naturally occurring failures.

## Reproduce

From the repository root, use Python 3, Node.js 22 and Icarus Verilog. The downloader verifies SHA-256 digests before accepting new or cached data. Only the aggregate report is committed.

```sh
python3 benchmark/fetch.py /tmp/sentinel-data
node benchmark/run.mjs /tmp/sentinel-data > /tmp/sentinel.csv
diff -u benchmark/results.csv /tmp/sentinel.csv
```

- Use file order, one reading per clock. Reset at missing data or a timestamp step other than five minutes for the machine and one hour elsewhere. Compare local clock labels as written, including resets at backward jumps. Discard empty UCI rows and mark −200 missing. This yields 2 machine, 11 office and 17 segments per UCI channel.
- Use one count per source unit. Add 10 to UCI temperature before encoding to keep negative values in range. Round to nearest integer, ties upward. Reject overflow. No scaling uses future extrema.
- Run each segment from reset with control words 1 (learn), 3 (strict learn), 5 (freeze), 7 (strict freeze). The first reading initializes the reference in all modes. The same 47,944 real readings generate **191,776 Verilog comparisons**. The [oracle](../test/oracle.mjs) checks output byte, debug bits, direction and internal baseline after every clock. The host check is software only.
- In the CSV, background means outside the inclusive [NAB windows](https://github.com/numenta/NAB/blob/ea702d75cc2258d9d7dd35ca8e5e2539d71f3140/labels/combined_windows.json) or all valid UCI rows. Detector counts are background cycles and may overlap. Window columns list one-based window IDs. A dash means none. Freeze trials across modes reuse traces.
