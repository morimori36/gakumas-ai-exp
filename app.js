"use strict";

const byId = (id) => document.getElementById(id);
const titles = { cultivation: "育成", lesson: "レッスン", midterm: "中間試験", final: "最終試験" };
// Table and chart rendering adapted from the Phase 8-A local dashboard.
const colors = ["#146558", "#b16431", "#4965a0", "#843b70", "#57662d", "#613a29"];

function element(name, text, className) {
  const result = document.createElement(name);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
}

function table(headers, rows) {
  const table = element("table");
  const head = table.createTHead().insertRow();
  for (const key of headers) head.append(element("th", key));
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const value of row) {
      const td = tr.insertCell();
      if (value instanceof Node) td.append(value);
      else td.textContent = value ?? "—";
    }
  }
  const wrapper = element("div", undefined, "scroll");
  wrapper.append(table);
  return wrapper;
}

const format = (value) => Number.isFinite(value) ? value.toLocaleString("ja-JP", { maximumFractionDigits: 3 }) : "—";
const tickFormat = new Intl.NumberFormat("ja-JP", { notation: "compact", maximumFractionDigits: 1 });
const percent = (value) => Number.isFinite(value) ? format(100 * value) + "%" : "—";

function chart(parent, series, ordinate) {
  series = series.filter((entry) => entry.points.length);
  if (!series.length) {
    parent.append(element("p", "表示できる曲線データがありません。", "muted"));
    return;
  }
  const canvas = element("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", ordinate + "の学習曲線。数値は表または詳細に表示します。");
  parent.append(canvas);
  const legend = element("div", undefined, "legend");
  series.forEach((entry, index) => {
    const swatch = element("span", entry.name);
    swatch.style.setProperty("--series-color", colors[index % colors.length]);
    legend.append(swatch);
  });
  parent.append(legend);
  if (canvas.clientWidth === 0) return;
  const width = canvas.clientWidth, height = canvas.clientHeight, resolution = window.devicePixelRatio || 1;
  canvas.width = width * resolution;
  canvas.height = height * resolution;
  const context = canvas.getContext("2d");
  context.scale(resolution, resolution);
  const points = series.flatMap((entry) => entry.points);
  const maxX = Math.max(1, ...points.map((point) => point.steps));
  const minY = Math.min(0, ...points.map((point) => point.mean));
  const maxY = Math.max(minY + 1, ...points.map((point) => point.mean)) * 1.035;
  const x = (value) => 62 + value * (width - 80) / maxX;
  const y = (value) => height - 39 - (value - minY) * (height - 62) / (maxY - minY);
  context.font = "11px system-ui";
  for (let tick = 0; tick <= 4; tick++) {
    const value = minY + (maxY - minY) * tick / 4;
    context.strokeStyle = "#dce4db";
    context.beginPath();
    context.moveTo(x(0), y(value));
    context.lineTo(x(maxX), y(value));
    context.stroke();
    context.fillStyle = "#536763";
    context.fillText(tickFormat.format(value), 2, y(value) + 4);
    const step = Math.round(maxX * tick / 4);
    const label = tickFormat.format(step);
    context.fillText(label, x(step) - context.measureText(label).width / 2, height - 21);
  }
  context.fillText("累積行動数", width - 78, height - 4);
  series.forEach((entry, i) => {
    context.strokeStyle = context.fillStyle = colors[i % colors.length];
    context.lineWidth = 2;
    context.beginPath();
    entry.points.forEach((point, j) => {
      if (j === 0) context.moveTo(x(point.steps), y(point.mean));
      else context.lineTo(x(point.steps), y(point.mean));
    });
    context.stroke();
    for (const point of entry.points) {
      context.beginPath();
      context.arc(x(point.steps), y(point.mean), 3.1, 0, 2 * Math.PI);
      context.fill();
    }
  });
}

const roles = {
  validation: "途中・標準評価", holdout: "最終テスト",
  historical_validation: "Phase 7 途中評価", historical_main: "Phase 7 主評価",
  historical_diagnostic: "Phase 7 凍結モデル診断",
};
const cases = {
  model: "学習方策", random: "合法ランダム", "mixed-model": "虹・虹＋混合",
  "rainbow-model": "虹・学習方策", "rainbow-random": "虹・ランダム",
  "prism-model": "虹＋・学習方策", "prism-random": "虹＋・ランダム",
  "rainbow-frozen": "虹・凍結方策", "prism-frozen": "虹＋・凍結方策",
};
const actions = { lesson: "レッスン", class: "授業", supply: "支給", consult: "相談", outing: "おでかけ", rest: "休む" };

function populate(select, options) {
  select.replaceChildren(...options.map(([value, label]) => {
    const option = element("option", label);
    option.value = value;
    return option;
  }));
}

function showTable(id, headers, rows) {
  if (!rows.length) {
    byId(id).replaceChildren(element("p", "表示できる集計がありません。", "muted"));
    return;
  }
  const wrapper = table(headers, rows);
  wrapper.tabIndex = 0;
  wrapper.setAttribute("role", "region");
  wrapper.setAttribute("aria-label", byId(id).closest("article").querySelector("h2").textContent + "の表");
  byId(id).replaceChildren(wrapper);
}

function lastBySeries(rows) {
  const latest = new Map();
  for (const row of rows) latest.set([row.experiment, row.role, row.case].join("/"), row);
  return [...latest.values()];
}

async function start() {
  const response = await fetch("./data/experiments.json");
  if (!response.ok) throw new Error();
  const data = await response.json();
  if (data.schema_version !== 1) throw new Error();
  const updated = byId("updated");
  updated.dateTime = data.updated_at;
  updated.textContent = new Date(data.updated_at).toLocaleString("ja-JP", { timeZone: "UTC" }) + " UTC";
  const experiment = byId("experiment");
  const policy = byId("policy");
  const name = (id) => id === "phase-7" ? "Phase 7" : id;
  const seriesName = (row) => [row.experiment === "phase-7" ? roles[row.role] : name(row.experiment),
    cases[row.case]].join(" · ");

  function render() {
    const selected = experiment.value;
    const rows = data.evaluations.filter((row) => row.policy === policy.value &&
      (row.experiment === selected || row.experiment === "phase-7"));
    const curve = rows.filter((row) => row.role !== "holdout" && row.mean !== null);
    const series = new Map();
    for (const row of curve) {
      const label = seriesName(row);
      if (!series.has(label)) series.set(label, []);
      series.get(label).push(row);
    }
    byId("local-curve").replaceChildren();
    const localSeries = [...series].filter(([, points]) => points[0].experiment !== "phase-7");
    if (localSeries.length) {
      byId("local-curve").append(element("h3", "選択した実験の学習曲線"));
      chart(byId("local-curve"), localSeries.map(([name, points]) => ({ name, points })), "実験の評価平均（点）");
    }
    byId("curve").replaceChildren();
    byId("curve").append(element("h3", "Phase 7 との比較"));
    chart(byId("curve"), [...series].map(([name, points]) => ({ name, points })), "評価平均（点）");
    byId("comparison-note").textContent = policy.value === "cultivation"
      ? "不合格を 0 点として集計します。Phase 7 の途中評価は虹と虹＋の混合、主評価は各条件 384 試行です。比較は評価条件の異なる参考値です。"
      : "試験・レッスンの生得点です。Phase 7 と試行条件が異なるため、参考値として比較します。";
    showTable("points", ["系列", "行動数", "試行数", "平均（点）"], curve.map((row) =>
      [seriesName(row), format(row.steps), format(row.n), format(row.mean)]));
    showTable("metrics", ["実験", "評価", "規模", "ケース", "行動数", "試行数", "平均", "中央値", "95%点", "合格率", "CLEAR率", "PERFECT率"],
      lastBySeries(rows).map((row) => [name(row.experiment), roles[row.role],
        { intermediate: "途中", standard: "標準" }[row.scale], cases[row.case],
        format(row.steps), format(row.n), format(row.mean), format(row.median), format(row.p95),
        percent(row.pass_rate), percent(row.clear_rate), percent(row.perfect_rate)]));
    showTable("behavior", ["実験", "行動数", "ケース", "週", "行動", "選択数", "合法候補数", "選択率"],
      data.behavior.filter((row) => policy.value === "cultivation" &&
        (row.experiment === selected || row.experiment === "phase-7"))
        .map((row) => [name(row.experiment), format(row.steps), cases[row.case], row.week, actions[row.action],
          format(row.selected), format(row.legal), percent(row.legal ? row.selected / row.legal : null)]));
  }

  function selectExperiment() {
    const current = data.experiments.find(({ id }) => id === experiment.value);
    populate(policy, current.policies.map((id) => [id, titles[id]]));
    render();
  }

  showTable("experiments", ["実験", "フェーズ", "方策"], data.experiments.map((run) =>
    [name(run.id), run.phase, run.policies.map((id) => titles[id]).join("、")]));
  populate(experiment, data.experiments.map(({ id }) => [id, name(id)]));
  experiment.value = data.experiments.at(-1).id;
  experiment.addEventListener("change", selectExperiment);
  policy.addEventListener("change", render);
  let previousWidth = 0;
  new ResizeObserver(([entry]) => {
    if (entry.contentRect.width !== previousWidth) {
      previousWidth = entry.contentRect.width;
      render();
    }
  }).observe(byId("curve"));
  byId("dashboard").hidden = false;
  selectExperiment();
  byId("message").hidden = true;
}

start().catch(() => {
  byId("message").textContent = "実験データを読み込めませんでした。JSON へのリンクを確認してください。";
  byId("message").className = "error";
});
