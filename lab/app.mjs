import {
  ramp,
  examples,
  parseSamples,
  audit,
  roundingExample,
} from "./model.mjs";
const $ = (id) => document.getElementById(id);
const slider = $("cycle"),
  chart = $("chart"),
  strict = $("strict");
let samples, raw, runs, name;
const labels = ["Learning", "Frozen"];
const presets = $("presets");
const step = $("step"),
  direction = $("direction");
let falling = false;
function changeRamp() {
  $("speed").textContent = step.value;
  direction.textContent = falling ? "↘ Falling" : "↗ Rising";
  direction.setAttribute("aria-pressed", falling);
  load("Ramp", ramp(step.valueAsNumber, falling));
}
step.oninput = changeRamp;
direction.onclick = () => {
  falling = !falling;
  changeRamp();
};
for (const [key, data] of Object.entries(examples)) {
  const b = document.createElement("button");
  b.textContent = key;
  b.onclick = key === "Ramp" ? changeRamp : () => load(key, data);
  presets.append(b);
}
function load(key, data) {
  name = key;
  $("ramp").hidden = name !== "Ramp";
  raw = data;
  samples = raw.map(Math.round);
  for (const b of presets.children)
    b.setAttribute("aria-pressed", b.textContent === name);
  $("rounding").setAttribute("aria-pressed", name === "Rounding");
  $("custom").textContent =
    name === "Custom" ? "Edit samples" : "Paste samples";
  $("custom").setAttribute("aria-pressed", name === "Custom");
  document.querySelector("form").hidden = true;
  slider.max = data.length;
  compare();
}
function compare() {
  runs = [1, 5].map((c) => audit(raw, c + (strict.checked ? 2 : 0)));
  const at = runs.map((run) => run.find((r) => r.alarm)?.cycle);
  slider.value = Math.min(...at.filter(Boolean), samples.length);
  $("summary").replaceChildren();
  labels.forEach((label, i) => {
    if (!at[i]) {
      $("summary").append(
        label + " stays quiet for all " + samples.length + " cycles. ",
      );
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "cycle " + at[i];
    button.setAttribute(
      "aria-label",
      "Inspect " + label + " alarm at cycle " + at[i],
    );
    button.onclick = () => {
      slider.value = at[i];
      inspect();
      slider.focus();
    };
    $("summary").append(label + " first triggers on ", button, ". ");
  });
  $("audit").hidden = raw.every(Number.isInteger);
  $("auditTotals").textContent = runs
    .map((run, j) => {
      const total = run.filter((r) => r.alarm).length;
      const kept = run.filter((r) => r.hostAlarm).length;
      return labels[j] + ": " + total + " → " + kept;
    })
    .join("   ·   ");
  $("rules").textContent =
    `Spike requires a jump of at least ${strict.checked ? 12 : 24}. Stuck requires ${strict.checked ? 4 : 8} repeats after the first matching sample. Drift requires an absolute error of at least ${strict.checked ? 8 : 16} on ${strict.checked ? 2 : 4} consecutive non-spiking cycles. A spike resets that count.`;
  draw();
}
let x, y, left, width;
function draw() {
  const w = chart.clientWidth;
  if (!w) return;
  left = 44;
  width = w - left - 18;
  const count = samples.length,
    dx = width / count;
  x = (i) => left + dx * (i + 0.5);
  const decimal = !$("audit").hidden;
  $("rawKey").hidden = !decimal;
  const lo = decimal
    ? Math.max(0, Math.min(...samples) - 2)
    : Math.max(0, Math.floor((Math.min(...samples) - 5) / 10) * 10);
  const hi = decimal
    ? Math.min(255, Math.max(...samples) + 2)
    : Math.min(255, Math.ceil((Math.max(...samples) + 5) / 10) * 10);
  y = (v) => 18 + (206 * (hi - v)) / (hi - lo);
  chart.setAttribute("viewBox", `0 0 ${w} 322`);
  let s = "";
  for (let i = 0; i <= 4; i++) {
    const value = lo + ((hi - lo) * i) / 4;
    s += `<path class="grid" d="M${left} ${y(value)}h${width}"/><text x="5" y="${y(value) + 4}">${value}</text>`;
  }
  const ticks = Math.min(count - 1, Math.max(2, Math.floor(width / 86)));
  for (let i = 0; i <= ticks; i++) {
    const n = Math.round(((count - 1) * i) / ticks);
    s += `<path class="grid" d="M${x(n)} 18V294"/><text text-anchor="middle" x="${x(n)}" y="315">${n + 1}</text>`;
  }
  const line = (values, c) =>
    `<polyline class="trace ${c}" points="${values.map((v, i) => x(i) + "," + y(v)).join(" ")}"/>`;
  s += line(samples, "signal");
  runs.forEach((run, j) => {
    const top = 242 + j * 28;
    const c = j ? "frozen" : "learning";
    s += line(
      run.map((r) => r.reference ?? samples[0]),
      c,
    );
    s += `<text x="4" y="${top + 14}">${j ? "FRZ" : "LRN"}</text><rect x="${left}" y="${top}" height="19" width="${width}" fill="#22292c"/>`;
    let rects = "";
    run.forEach((r, i) => {
      if (r.alarm) rects += `M${left + dx * i} ${top}h${dx}v19h-${dx}Z`;
    });
    s += `<path class="${c}" d="${rects}"/>`;
  });
  if (decimal) s += line(raw, "raw");
  chart.innerHTML = s + '<g id="cursor"></g>';
  inspect();
}
function inspect() {
  const i = slider.valueAsNumber - 1;
  $("prev").disabled = i === 0;
  $("next").disabled = i === samples.length - 1;
  $("readout").textContent =
    `Cycle ${i + 1} / ${samples.length}  ·  Input ${samples[i]}`;
  const row = runs[0][i];
  $("evidence").textContent =
    "Cycle " +
    (i + 1) +
    " · " +
    raw[i] +
    " → " +
    row.sample +
    " · " +
    row.repeats +
    " byte repeats, " +
    row.identical +
    " exact repeats" +
    (row.roundingOnly
      ? ". Rounding alone meets the stuck threshold."
      : row.stuck
        ? ". Stuck confirmed at source precision."
        : "");
  $("cursor").innerHTML =
    `<path d="M${x(i)} 8V295" stroke="#fff" stroke-opacity=".7"/><path d="M${x(i) - 5} 4h10l-5 7Z" fill="#fff"/><circle cx="${x(i)}" cy="${y(samples[i])}" r="5" fill="white" stroke="#0e1316" stroke-width="2"/>`;
  $("results").innerHTML = runs
    .map((run, j) => {
      const r = run[i],
        events = ["spike", "stuck", "drift"].filter((k) => r[k]);
      const reason =
        events.join(" + ") ||
        (r.alarm ? "score hold" : i ? "quiet" : "calibrating");
      const fields = {
        Reference: r.reference,
        Error: r.error,
        Drift: r.run + "/" + (strict.checked ? 2 : 4),
        Score: r.score + "/7",
        Latch: r.latch ? "Set" : "Off",
      };
      return `<article><div><h2>${labels[j]}</h2><b class="${r.alarm ? "on" : ""}">${reason}</b></div><dl>${Object.entries(
        fields,
      )
        .map(([k, v]) => `<div><dt>${k}</dt><dd>${v ?? "—"}</dd></div>`)
        .join("")}</dl></article>`;
    })
    .join("");
}
function seek(event) {
  slider.value =
    1 +
    Math.floor(
      ((event.clientX - chart.getBoundingClientRect().left - left) / width) *
        samples.length,
    );
  inspect();
}
chart.onpointerdown = (e) => {
  chart.setPointerCapture(e.pointerId);
  seek(e);
};
chart.onpointermove = (e) => {
  if (chart.hasPointerCapture(e.pointerId)) seek(e);
};
slider.oninput = inspect;
$("prev").onclick = () => {
  slider.stepDown();
  inspect();
};
$("next").onclick = () => {
  slider.stepUp();
  inspect();
};
strict.onchange = compare;
$("rounding").onclick = () => load("Rounding", roundingExample);
const form = document.querySelector("form");
$("custom").onclick = () => {
  form.hidden = false;
  $("error").textContent = "";
  $("input").value = raw.join(", ");
  $("input").select();
};
$("cancel").onclick = () => {
  form.hidden = true;
  $("custom").focus();
};
form.onsubmit = (e) => {
  e.preventDefault();
  try {
    load("Custom", parseSamples($("input").value));
    slider.focus();
  } catch (err) {
    $("error").textContent = err.message;
  }
};
$("export").onclick = () => {
  const csv = ["mode," + Object.keys(runs[0][0]).join(",")];
  runs.forEach((run, j) =>
    run.forEach((r) => csv.push([labels[j], ...Object.values(r)].join(","))),
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv.join("\n") + "\n"], { type: "text/csv" }),
  );
  a.download = `sentinel-${name.toLowerCase()}-${strict.checked ? "strict" : "normal"}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};
load("Ramp", examples.Ramp);
new ResizeObserver(draw).observe(chart);
