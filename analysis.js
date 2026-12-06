const $ = (id) => document.getElementById(id);
const state = { root: null, index: null, url: null, group: null, selection: 0, playback: 0 };
const dash = "—";
const format = (value) => typeof value === "number" ? value.toLocaleString("ja-JP", { maximumFractionDigits: 4 }) : value ?? dash;
const policyTitles = { lesson: "レッスン", midterm: "中間試験", final: "最終試験", produce: "育成" };
const cases = { model: "保存点", selected: "採用", initial: "初期", random: "合法ランダム", "trained-end": "学習終了点", issue60: "#60 最終試験方策", issue65: "A · #65 最終試験方策" };
const cohorts = {
  "generated-validation": "直接生成・検証", "generated-test": "直接生成・独立最終テスト",
  "generated-issue71-test": "#71 直接生成・独立テスト",
  "issue60-stage-validation": "#60 試験単体・検証", "issue60-stage-test": "#60 試験単体・独立最終テスト",
  "issue60-produce-validation": "#60 育成由来・検証", "issue60-produce-test": "#60 育成由来・独立最終テスト",
};
const statuses = { disabled: "設定で省略", missing: "欠損", replay_mismatch: "元評価と不一致" };

function node(name, text) {
  const element = document.createElement(name);
  if (text !== undefined) element.textContent = text;
  return element;
}

function options(select, entries, old = select.value) {
  select.replaceChildren(...entries.map(([id, label]) => new Option(label, id)));
  if (entries.some(([id]) => id === old)) select.value = old;
}

function table(headers, rows) {
  const wrapper = node("div");
  wrapper.className = "table-scroll";
  if (!rows.length) {
    wrapper.textContent = "記録なし";
    return wrapper;
  }
  const result = node("table");
  const head = result.createTHead().insertRow();
  headers.forEach((label) => head.append(node("th", label)));
  const body = result.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const value of row) {
      const cell = tr.insertCell();
      cell.append(value instanceof Node ? value : node("span", format(value)));
    }
  }
  wrapper.append(result);
  return wrapper;
}

function details(label, data, open = false) {
  const result = node("details");
  result.open = open;
  result.append(node("summary", label), node("pre", JSON.stringify(data, null, 2)));
  return result;
}

async function get(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response;
}

async function getIndex(id) {
  const url = new URL(state.root.trace_indexes[id], new URL("./data/experiments.json", location.href));
  const index = await (await get(url)).json();
  if (index.schema_version !== 1 || index.experiment_id !== id) throw new Error("未対応の試行インデックス");
  return { index, url };
}

function groupTitle(group) {
  return [cohorts[group.cohort] ?? (group.evaluation === "holdout" ? "独立最終テスト" : "検証"),
    cases[group.case] ?? group.case, group.checkpoint_steps === null ? null : format(group.checkpoint_steps) + " 行動",
    group.trial_count + " 件"].filter(Boolean).join(" · ");
}

async function selectExperiment() {
  const request = ++state.selection;
  ++state.playback;
  for (const id of ["detail", "checkpoint", "play"]) $(id).hidden = true;
  $("status").textContent = "試行インデックスを取得中…";
  try {
    const loaded = await getIndex($("experiment").value);
    if (request !== state.selection) return;
    Object.assign(state, loaded);
    const experiment = state.index.experiment ?? {};
    const groups = state.index.sets ?? legacyGroups(state.index.trials);
    state.groups = groups;
    $("status").textContent = groups.length ? "" : "詳細ログの評価セットがありません。";
    $("title").textContent = experiment.title ?? state.index.experiment_id;
    $("summary").replaceChildren(...[experiment.purpose, experiment.change, experiment.conclusion].filter(Boolean)
      .map((text) => node("p", text)),
      details("条件・採用構成・評価指標", { ...experiment.conditions, 採用点: experiment.selection, 凍結ステージ: experiment.frozen_stage_steps, 評価指標: experiment.reward }));
    $("detail").hidden = false;
    $("checkpoint").hidden = !groups.length;
    options($("policy"), [...new Set(groups.map((group) => group.policy))].map((key) => [key, policyTitles[key] ?? key]));
    options($("peer"), [["", "比較なし"], ...[...new Set([...Object.keys(state.root.trace_indexes), ...state.root.experiments.map((row) => row.id)])].filter((id) => id !== state.index.experiment_id)
      .map((id) => [id, id])]);
    selectPolicy();
  } catch (error) {
    if (request === state.selection) {
      const retry = node("button", "再試行");
      retry.addEventListener("click", selectExperiment);
      $("status").replaceChildren(node("span", "取得失敗 · " + error.message + " "), retry);
    }
  }
}

function legacyGroups(trials) {
  const groups = new Map();
  for (const row of trials) {
    const id = row.policy + "-" + row.evaluation;
    if (!groups.has(id)) groups.set(id, { ...row, set_id: id, case: "selected", trial_count: 0 });
    groups.get(id).trial_count += 1;
  }
  return [...groups.values()];
}

function selectPolicy() {
  const policy = $("policy").value;
  const groups = state.groups.filter((g) => g.policy === policy);
  options($("set"), groups.map((g) => [g.set_id, groupTitle(g)]));
  const checkpoints = (state.index.experiment?.training ?? []).filter((c) => c.policy === policy);
  const validation = groups.filter((g) => g.evaluation === "validation" && g.case === "model");
  const chart = node("figure");
  const points = validation.filter((g) => Number.isFinite(g.summary?.value?.mean))
    .sort((a, b) => a.checkpoint_steps - b.checkpoint_steps);
  if (points.length > 1) {
    const maximumStep = Math.max(...points.map((g) => g.checkpoint_steps), 1);
    const values = points.map((g) => g.summary.value.mean);
    const low = Math.min(...values), high = Math.max(...values);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 640 145");
    svg.setAttribute("width", "100%");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "学習行動数と標準検証の平均評価値");
    const line = document.createElementNS(svg.namespaceURI, "polyline");
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", "currentColor");
    line.setAttribute("stroke-width", "3");
    line.setAttribute("points", points.map((g) => `${12 + 616 * g.checkpoint_steps / maximumStep},${130 - 115 * (g.summary.value.mean - low) / (high - low || 1)}`).join(" "));
    svg.append(line);
    chart.append(node("figcaption", "検証平均の推移 · 横軸は学習行動数"), svg);
  }
  $("training").replaceChildren(chart, table(["行動数", "学習秒", "学習エピソード", "検証平均", "評価秒"],
    checkpoints.map((c) => {
      const result = validation.find((g) => g.checkpoint_steps === c.steps)?.summary;
      const steps = c.requested_steps === undefined ? c.steps : format(c.steps) + "（指定 " + format(c.requested_steps) + "）";
      return [steps, c.training_seconds, c.episodes, result?.value?.mean, result?.seconds];
    })));
  selectSet();
  compare();
}

async function compare() {
  const peer = $("peer").value;
  const request = state.selection;
  const policy = $("policy").value;
  $("comparison").replaceChildren();
  if (!peer) return;
  try {
    const index = state.root.trace_indexes[peer] ? (await getIndex(peer)).index : null;
    if (request !== state.selection || peer !== $("peer").value || policy !== $("policy").value) return;
    const rows = [state.index, index].filter(Boolean).flatMap((item) => (item.sets ?? [])
      .filter((g) => g.policy === policy).map((g) =>
        [item.experiment?.title ?? item.experiment_id, groupTitle(g), g.summary?.value?.mean, g.summary?.value?.median]));
    if (!index) {
      const matched = state.root.evaluations.filter((row) => row.experiment === peer &&
        row.policy === (policy === "produce" ? "cultivation" : policy));
      for (const row of matched) rows.push([peer, [row.role, row.scale, row.case, format(row.steps)].filter(Boolean).join(" · "),
        row.mean, row.median]);
    }
    const sameTest = [state.index, index].every((item) => item?.sets?.some((g) => g.cohort === "generated-issue71-test"));
    const note = sameTest ? "#71 独立テストの条件IDは共通です。試行の詳細で同一条件の各方策を比較できます。"
      : policy === "lesson" || policy === "midterm"
      ? "詳細評価は学習目的値、従来の集計はステージ得点です。尺度も評価条件も異なります。"
      : "各実験の評価条件での参考比較です。試行間の対応差は計算しません。";
    $("comparison").append(node("p", note),
      table(["実験", "評価セット", "平均", "中央値"], rows));
  } catch (error) {
    if (request === state.selection && peer === $("peer").value) {
      $("comparison").textContent = "比較データを取得できません · " + error.message;
    }
  }
}

function selectSet() {
  ++state.playback;
  $("play").hidden = true;
  state.group = state.groups.find((item) => item.set_id === $("set").value);
  if (!state.group) return;
  const g = state.group;
  const summary = g.summary;
  const result = summary?.value ?? {};
  $("metrics").replaceChildren(node("p", `取得可能 ${format(g.available ?? g.trial_count)} / ${g.trial_count} 件`),
    table(["平均", "中央値", "最小", "P05", "P95", "最大", "合格率", "評価秒"],
      [[result.mean, result.median, result.min, result.p05, result.p95, result.max,
        summary?.pass_rate == null ? dash : format(100 * summary.pass_rate) + "%", summary?.seconds]]));
  const distribution = state.index.trials.filter((row) => row.set_id === g.set_id && Number.isFinite(row.value))
    .map((row) => row.value);
  if (distribution.length) {
    const low = Math.min(...distribution), high = Math.max(...distribution);
    const binCount = low === high ? 1 : 8;
    const width = (high - low) / binCount;
    const counts = Array(binCount).fill(0);
    for (const value of distribution) counts[width ? Math.min(binCount - 1, Math.floor((value - low) / width)) : 0]++;
    const histogram = node("details");
    histogram.append(node("summary", "評価値の分布"), table(["評価値の範囲", "試行数"],
      counts.map((count, i) => [format(low + width * i) + " ～ " + format(low + width * (i + 1)), count])));
    $("metrics").append(histogram);
  }
  if (summary?.admissions) $("metrics").append(details("合格率・到達時得点", summary.admissions));
  $("behavior").replaceChildren(table(["機会", "候補", "合法機会", "選択", "選択機会", "合法時選択率", "回数"],
    (g.behavior ?? []).map((row) => [row.kind, JSON.stringify(row.candidate), row.legal, row.selected ?? 0,
      row.opportunities, row.legal ? format(100 * (row.selected ?? 0) / row.legal) + "%" : dash, row.events ?? row.trials ?? row.copies])));
  renderTrials();
}

function renderTrials() {
  if (!state.group) return;
  const query = $("filter").value.trim().toLowerCase(), result = $("result").value;
  const minimum = $("minimum").value === "" ? -Infinity : Number($("minimum").value);
  const rows = state.index.trials.filter((row) => (row.set_id ?? row.policy + "-" + row.evaluation) === state.group.set_id &&
    [row.trial_id, row.condition_id, row.failed_at, row.end_reason].join(" ").toLowerCase().includes(query) &&
    (!result || (row.passed === undefined ? "unknown" : String(row.passed)) === result) &&
    (minimum === -Infinity || row.value >= minimum));
  const order = $("sort").value;
  if (order !== "ordinal") rows.sort((a, b) => {
    if (a.value == null) return b.value == null ? 0 : 1;
    if (b.value == null) return -1;
    return order === "low" ? a.value - b.value : b.value - a.value;
  });
  $("trials").replaceChildren(table(["試行", "条件ID", "評価値", "得点", "合否", "失敗・終了理由", "詳細"],
    rows.map((row) => {
      const button = node("button", "表示");
      button.setAttribute("aria-label", row.trial_id + " を表示");
      button.addEventListener("click", () => showTrial(row));
      return [row.trial_id, row.condition_id, row.value, row.score, row.passed == null ? dash : row.passed ? "合格" : "不合格",
        row.failed_at ?? row.end_reason, row.path ? button : statuses[row.status] ?? "欠損"];
    })));
}

async function showMatchedTrial(row, request) {
  if (row.cohort !== "generated-issue71-test") return;
  const panel = node("section");
  panel.append(node("h3", "同一条件 · " + row.condition_id));
  $("play-body").prepend(panel);
  try {
    const ids = Object.keys(state.root.trace_indexes).filter((id) => id.startsWith("phase-9-hakken-hand-"));
    const indexes = await Promise.all(ids.map((id) => id === state.index.experiment_id
      ? state.index : getIndex(id).then((loaded) => loaded.index)));
    if (request !== state.playback) return;
    const matches = indexes.flatMap((index) => index.trials
      .filter((trial) => trial.condition_id === row.condition_id)
      .map((trial) => [trial.case === "selected" ? index.experiment.title : cases[trial.case], trial.score,
        trial.rank, trial.passed == null ? dash : trial.passed ? "合格" : "不合格"]));
    panel.append(table(["方策", "得点", "順位", "合否"], matches));
  } catch (error) {
    if (request === state.playback) panel.append(node("p", "比較データを取得できません · " + error.message));
  }
}

async function showTrial(row) {
  const request = ++state.playback;
  $("play").hidden = false;
  $("play-title").textContent = row.trial_id;
  $("play-title").focus();
  $("play-status").textContent = "詳細ログを取得中…";
  $("play-body").replaceChildren();
  try {
    const response = await get(new URL(row.path, state.url));
    if (!response.body || !globalThis.DecompressionStream) throw new Error("このブラウザーは gzip 展開に未対応です");
    const unpacked = new Response(response.body.pipeThrough(new DecompressionStream("gzip")));
    const log = await unpacked.json();
    if (request !== state.playback) return;
    if (log.schema_version !== 1 || log.trial_id !== row.trial_id ||
        log.experiment_id !== state.index.experiment_id) throw new Error("未対応のスキーマまたは試行IDの不一致");
    $("play-status").textContent = "";
    showEvents(log);
    await showMatchedTrial(row, request);
  } catch (error) {
    if (request !== state.playback) return;
    const retry = node("button", "再試行");
    retry.addEventListener("click", () => showTrial(row));
    $("play-status").replaceChildren(node("span", "詳細取得失敗 · " + error.message + " "), retry);
  }
}

function showEvents(log) {
  const streams = [["育成・ステージの主履歴", log.events]];
  if (log.outcome?.lesson_traces?.length) streams.push(["育成内レッスン", log.outcome.lesson_traces]);
  for (const attempt of log.outcome?.admission_attempts ?? []) {
    if (attempt.trace?.length) streams.push([`${policyTitles[attempt.stage] ?? attempt.stage} · 試行 ${attempt.attempt}`, attempt.trace]);
  }
  const stream = node("select");
  stream.setAttribute("aria-label", "ステージ・再挑戦");
  options(stream, streams.map(([name], i) => [String(i), name]));
  const event = node("select");
  event.setAttribute("aria-label", "行動");
  const previous = node("button", "前へ"), next = node("button", "次へ");
  const steps = node("div");
  steps.className = "steps";
  steps.append(previous, event, next);
  const view = node("div");
  function render() {
    const events = streams[Number(stream.value)][1];
    const index = Number(event.value);
    previous.disabled = index === 0;
    next.disabled = index >= events.length - 1;
    const row = events[index];
    if (!row) return;
    const states = node("div");
    states.className = "trace-states";
    const { before, after, available, selected, ...rest } = row;
    if (before !== undefined) states.append(details("行動前", before, true));
    if (after !== undefined) states.append(details("行動後", after, true));
    view.replaceChildren(details("候補と選択", { available, selected }, true), states, details("イベント記録", rest, true));
  }
  function selectStream() {
    const events = streams[Number(stream.value)][1];
    options(event, events.map((row, index) => [String(index),
      [index + 1, row.week == null ? null : "週 " + row.week, row.turn == null ? null : "ターン " + row.turn, row.event].filter(Boolean).join(" · ")]), "0");
    render();
  }
  stream.addEventListener("change", selectStream);
  event.addEventListener("change", render);
  previous.addEventListener("click", () => { event.selectedIndex--; render(); });
  next.addEventListener("click", () => { event.selectedIndex++; render(); });
  const { events, lesson_traces, exam_trace, midterm_trace, admission_attempts, ...outcome } = log.outcome ?? {};
  const initial = log.loadout ?? log.events.find((row) => row.event === "produce_conditions") ?? {};
  $("play-body").append(details("初期条件", initial), stream, steps, view, details("終端結果", log.outcome ? outcome : log.events.at(-1)));
  selectStream();
}

async function start() {
  state.root = await (await get("./data/experiments.json")).json();
  const entries = Object.keys(state.root.trace_indexes ?? {});
  $("experiments").replaceChildren(table(["実験ID", "詳細ログ"], [
    ...entries.map((id) => [id, "あり"]),
    ...state.root.experiments.filter((row) => !entries.includes(row.id)).map((row) => [row.id, "従来の集計・代表事例"]),
  ]));
  options($("experiment"), entries.map((id) => [id, id]));
  if (!entries.length) {
    $("status").textContent = "詳細ログを公開した実験はありません。";
    return;
  }
  $("experiment").addEventListener("change", selectExperiment);
  $("peer").addEventListener("change", compare);
  $("policy").addEventListener("change", selectPolicy);
  $("set").addEventListener("change", selectSet);
  ["filter", "result", "minimum", "sort"].forEach((id) => $(id).addEventListener("input", renderTrials));
  await selectExperiment();
}

start().catch((error) => { $("status").textContent = "実験一覧の取得に失敗しました · " + error.message; });
