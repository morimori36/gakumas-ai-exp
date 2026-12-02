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
const stepLabel = (steps, policy) => Number.isFinite(steps) && policy
  ? titles[policy] + "の追加学習 " + format(steps) + " 行動" : format(steps);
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
  context.fillText("学習行動数", width - 78, height - 4);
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
const actions = { vocal: "Voレッスン", dance: "Daレッスン", visual: "Viレッスン", lesson: "レッスン", class: "授業", supply: "支給", consult: "相談", outing: "おでかけ", rest: "休む" };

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

const name = (id) => id === "phase-7" ? "Phase 7" : id;
const scales = { intermediate: "途中", standard: "標準" };
const states = { completed: "完了", stopped: "停止", interrupted: "中断", failed: "異常終了" };
const differences = {
  policy: "方策種別", inputs_sha256: "設定・凍結方策", conditions_sha256: "ステージの入力条件",
  observation_signature: "観測仕様", engine_files_sha256: "エンジン",
  code_commit: "コード版", code_changes_sha256: "コードの差分",
  count: "試行数", seed_start: "評価セット", standard: "評価規模",
  historical: "Phase 7 の履歴評価", archived: "保存済み公開記録",
  no_shared_trials: "共通試行なし",
};
const metricHeaders = ["実験", "評価", "規模", "ケース", "行動数", "試行数", "平均", "中央値", "5%点", "95%点",
  "合格率", "CLEAR率", "PERFECT率", "目標", "目標到達率"];
const metricValues = (row) => [name(row.experiment), roles[row.role], scales[row.scale], cases[row.case],
  stepLabel(row.steps, row.steps_policy), format(row.n), format(row.mean), format(row.median), format(row.p05), format(row.p95),
  percent(row.pass_rate), percent(row.clear_rate), percent(row.perfect_rate), row.threshold, percent(row.threshold_rate)];
const seconds = (value) => Number.isFinite(value) ? format(value) + " 秒" : "—";
const environments = { standard: "標準", custom: "個別設定" };
const starts = { fresh: "新規学習", weights_only: "既存モデルから追加学習", resume: "保存点から再開" };

function latestBySeries(rows) {
  const latest = new Map();
  for (const row of rows) {
    const key = [row.experiment, row.role, row.scale, row.cohort, row.case].join("/");
    if (!latest.has(key) || row.steps >= latest.get(key).steps) latest.set(key, row);
  }
  return [...latest.values()];
}

function details(run) {
  const training = run.training_policy === null ? "評価のみ" :
    titles[run.training_policy ?? (run.settings?.steps !== undefined ? run.policies[0] : undefined)];
  const entries = [
    ["実験目的", run.purpose], ["変更点", run.change], ["終了理由・結果", run.conclusion],
    ["登録した比較元", run.compare_to ? name(run.compare_to) : null],
    ["評価対象", run.policies.map((policy) => titles[policy]).join("、")],
    ["学習対象", training],
    ...(run.evaluated_checkpoint ? [["評価に使った保存点",
      stepLabel(run.evaluated_checkpoint.steps, run.evaluated_checkpoint.policy)]] : []),
    ["学習予算（行動数）", format(run.settings?.steps)], ["検証間隔（行動数）", format(run.settings?.evaluation_interval)],
    ["学習の開始条件", starts[run.settings?.start]], ["育成ルート", environments[run.settings?.environment?.route]],
    ["相談の設定", environments[run.settings?.environment?.shops]],
    ["検証件数（途中 / 標準）", [run.settings?.validation_count, run.settings?.final_validation_count].map(format).join(" / ")],
    ["公開時点の状態", states[run.progress?.state]], ["記録済み学習行動数", format(run.progress?.steps)],
    ["学習時間", seconds(run.progress?.training_seconds)], ["評価時間", seconds(run.progress?.evaluation_seconds)],
    ["経過時間（今回の実行）", seconds(run.progress?.elapsed_seconds)],
    ["平均速度（行動/秒）", format(run.progress?.actions_per_second)],
  ];
  showTable("run-details", ["項目", "記録"], entries);
  showTable("ppo-settings", ["PPO設定", "値"], Object.entries(run.settings?.ppo ?? {}).map(([key, value]) => [key, format(value)]));
  const latest = run.progress?.ppo_updates?.at(-1);
  showTable("ppo", ["行動数", "PPO指標", "値"], Object.entries(latest ?? {})
    .filter(([key]) => key !== "steps").map(([key, value]) => [format(latest.steps), key, format(value)]));
}

const selectionLabels = { highest_success: "最高評価値の成功例", median_success: "中央値付近の成功例", low_failure: "低成績側の失敗例" };
const selectionPopulations = { success: "同じ検証評価・ケースの成功試行（評価値の高い順）",
  failure: "同じ検証評価・ケースの失敗試行（中間不合格、最終不合格の順）" };

function renderExamples(rows, evaluation) {
  const container = byId("examples");
  container.replaceChildren();
  if (evaluation?.pass_rate === 0) {
    container.append(element("p", "この検証評価では成功試行がありません。", "muted"));
  }
  if (!rows.length) {
    container.append(element("p", "この実験・ケースの代表事例は収録されていません。", "muted"));
    return;
  }
  for (const row of rows) {
    const disclosure = element("details");
    const outcome = row.outcome === "success" ? "成功" : "失敗・" + titles[row.failed_at];
    const labels = (row.selections ?? []).map(({ criterion }) => selectionLabels[criterion]);
    disclosure.append(element("summary", [cases[row.case], labels.join("・") || outcome, format(row.steps) + " 行動",
      row.rating === null ? null : format(row.rating) + " 点"].filter(Boolean).join(" · ")));
    if (labels.length) {
      const selection = element("ul");
      for (const item of row.selections) {
        selection.append(element("li", selectionLabels[item.criterion] + "。" + selectionPopulations[item.population] +
          "で " + format(item.n) + " 件中 " + format(item.rank) + " 位。"));
      }
      disclosure.append(selection);
    } else {
      disclosure.append(element("p", "この保存済み事例には選定時の順位が記録されていません。", "muted"));
    }
    const timeline = [
      ...row.decisions.map((step) => [step.week, actions[step.action], format(step.stamina), format(step.points),
        step.legal.map((action) => actions[action]).join("、"), null]),
      ...row.admissions.map((step) => [step.week, titles[step.stage], null, null, null,
        format(step.score) + " 点・" + step.rank + "位・" + (step.passed ? "合格" : "不合格")]),
    ].sort((left, right) => left[0] - right[0]);
    disclosure.append(table(["週", "選択・試験", "体力", "Pポイント", "選べた行動", "試験結果"], timeline));
    container.append(disclosure);
  }
}

async function start() {
  const response = await fetch("./data/experiments.json");
  if (!response.ok) throw new Error();
  const data = await response.json();
  if (![1, 2].includes(data.schema_version)) throw new Error();
  const updated = byId("updated");
  updated.dateTime = data.updated_at;
  updated.textContent = new Date(data.updated_at).toLocaleString("ja-JP", { timeZone: "UTC" }) + " UTC";
  const experiment = byId("experiment");
  const peer = byId("peer");
  const policy = byId("policy");
  const checkpoint = byId("checkpoint");
  const behaviorCase = byId("behavior-case");
  const labels = (row) => [name(row.experiment), roles[row.role], scales[row.scale], cases[row.case],
    row.steps_policy ? titles[row.steps_policy] + "の追加学習" : null,
    format(row.n) + " 件", row.cohort ? "評価セット " + row.cohort : null].filter(Boolean).join(" · ");

  function renderBehavior() {
    const selected = experiment.value;
    const rows = data.behavior.filter((row) => policy.value === "cultivation" && row.experiment === selected);
    const steps = [...new Set(rows.map((row) => row.steps))].sort((a, b) => b - a);
    const previous = checkpoint.value;
    populate(checkpoint, steps.map((step) => [step, format(step) + " 行動"]));
    if (steps.includes(Number(previous)) && previous !== "") checkpoint.value = previous;
    const watched = rows.filter((row) => row.steps === Number(checkpoint.value) && row.case === behaviorCase.value);
    showTable("behavior", ["週", "行動", "選択数", "選択機会数", "合法候補数", "機会あたり選択率", "合法時選択率"],
      watched.map((row) => [row.week, actions[row.action], format(row.selected), format(row.opportunities),
        format(row.legal), percent(row.opportunities ? row.selected / row.opportunities : null),
        percent(row.legal ? row.selected / row.legal : null)]));
    const evaluation = data.evaluations.filter((row) => row.experiment === selected && row.policy === "cultivation" &&
      row.case === behaviorCase.value && row.case.endsWith("-model") && row.role === "validation")
      .sort((a, b) => Number(b.scale === "standard") - Number(a.scale === "standard") || b.steps - a.steps)[0];
    renderExamples((data.examples ?? []).filter((row) => policy.value === "cultivation" &&
      row.experiment === selected && row.case === behaviorCase.value), policy.value === "cultivation" ? evaluation : null);
  }

  function renderCurve() {
    const rows = data.evaluations.filter((row) => row.policy === policy.value &&
      (row.experiment === experiment.value || row.experiment === peer.value));
    const curve = rows.filter((row) => row.role !== "holdout" && row.mean !== null);
    const series = new Map();
    for (const row of curve) {
      const label = labels(row);
      if (!series.has(label)) series.set(label, []);
      series.get(label).push(row);
    }
    byId("curve").replaceChildren();
    chart(byId("curve"), [...series].map(([label, points]) => ({
      name: label, points: points.sort((a, b) => a.steps - b.steps),
    })), policy.value === "cultivation" ? "失敗を0点とした評価値の平均（点）" : "生得点の平均（点）");
    showTable("points", ["系列", "行動数", "試行数", "平均（点）"], curve.map((row) =>
      [labels(row), stepLabel(row.steps, row.steps_policy), format(row.n), format(row.mean)]));
    showTable("metrics", metricHeaders, latestBySeries(rows.filter((row) => row.role !== "holdout")).map(metricValues));
    showTable("holdout", metricHeaders, rows.filter((row) => row.role === "holdout").map(metricValues));
    const declared = data.comparisons ?? [];
    const direct = declared.filter((row) => row.left === experiment.value && row.right === peer.value);
    const matches = direct.length ? direct : declared
      .filter((row) => row.right === experiment.value && row.left === peer.value)
      .map((row) => ({
        ...row, left_steps: row.right_steps, right_steps: row.left_steps,
        pairs: row.pairs.map((pair) => ({ ...pair, mean_difference: -pair.mean_difference,
          ci95: [-pair.ci95[1], -pair.ci95[0]] })),
      }));
    const match = matches[0];
    const comparisonText = {
      common_final_trials: "同じ到達状態と試験乱数で最終試験方策を比較しています。",
      verified_final_replacement: "最終試験直前までの状態・行動・乱数と、試験のNPC抽選の一致を確認しました。最終試験方策を差し替えています。",
    };
    byId("comparison-note").textContent = match
      ? (comparisonText[match.protocol] || match.differences.map((key) => differences[key]).join("、")
         || "記録された評価条件が一致しています。")
      : (peer.value ? "各実験の集計値を表示しています。この組み合わせの対応差は収録されていません。" : "");
    showTable("pairs", ["評価", "ケース", "選択実験の行動数", "比較元の行動数", "共通試行数", "平均差（点）", "95%区間（点）"],
      matches.flatMap((item) => item.pairs.map((row) => [roles[item.role], cases[row.case],
        stepLabel(item.left_steps, item.steps_policy), stepLabel(item.right_steps, item.steps_policy),
        format(row.n), format(row.mean_difference),
        row.ci95.map(format).join(" ～ ")])));
  }

  function selectPolicy(preferred) {
    const others = data.experiments.filter((run) => run.id !== experiment.value && run.policies.includes(policy.value));
    populate(peer, [["", "比較なし"], ...others.map(({ id }) => [id, name(id)])]);
    peer.value = others.some((run) => run.id === preferred) ? preferred :
      (others.some((run) => run.id === "phase-7") ? "phase-7" : "");
    renderCurve();
    renderBehavior();
  }

  function selectExperiment() {
    const current = data.experiments.find(({ id }) => id === experiment.value);
    populate(policy, current.policies.map((id) => [id, titles[id]]));
    details(current);
    selectPolicy(current.compare_to);
  }

  showTable("experiments", ["実験", "フェーズ", "評価対象", "目的"], data.experiments.map((run) =>
    [name(run.id), run.phase, run.policies.map((id) => titles[id]).join("、"), run.purpose]));
  populate(experiment, data.experiments.map(({ id }) => [id, name(id)]));
  populate(behaviorCase, Object.entries(cases).filter(([key]) => /^(rainbow|prism)-(model|random)$/.test(key)));
  experiment.value = data.experiments.at(-1).id;
  experiment.addEventListener("change", selectExperiment);
  policy.addEventListener("change", () => selectPolicy(peer.value));
  peer.addEventListener("change", renderCurve);
  checkpoint.addEventListener("change", renderBehavior);
  behaviorCase.addEventListener("change", renderBehavior);
  let previousWidth = 0;
  new ResizeObserver(([entry]) => {
    if (entry.contentRect.width !== previousWidth) {
      previousWidth = entry.contentRect.width;
      renderCurve();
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
