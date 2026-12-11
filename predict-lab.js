// Interactive figures for the Predict chapter. Every number shown here is computed in the
// browser by predsls-engine.mjs (an independent implementation, not the authors' code).
import { makePlant, dare, lqrGains, localParameterization, predslsColumn } from './predsls-engine.mjs';

const NS = 'http://www.w3.org/2000/svg';
const COLORS = { ink: '#172f3a', rust: '#b75c43', ochre: '#c38b3b', gray: '#8f9696', accent: '#315f72', light: '#e0e5e4', grid: '#e3e5e4', axis: '#53616a' };

function svg(tag, attrs = {}, parent) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.appendChild(el);
  return el;
}
function pressed(group, button) { group.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button))); }
function fmt(v) {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < 1e-12) return '≈ 0';
  if (Math.abs(v) >= 0.01 && Math.abs(v) < 1000) return v.toPrecision(3).replace(/\.?0+$/, '');
  const [m, e] = v.toExponential(1).split('e');
  return `${m} × 10${superscript(e)}`;
}
function superscript(e) { const map = { '-': '⁻', '+': '', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' }; return String(+e).split('').map(c => map[c]).join(''); }
// Heatmap color: white (small) to ink (large), on a log scale between 10^lo and 1.
function heat(v, lo = -6) {
  if (!(v > 0)) return '#ffffff';
  const s = Math.max(0, Math.min(1, (Math.log10(v) - lo) / -lo));
  const a = [255, 255, 255], b = [23, 47, 58];
  return `rgb(${a.map((x, k) => Math.round(x + (b[k] - x) * Math.pow(s, 0.9))).join(',')})`;
}

// ---------------------------------------------------------------------------------------------
// 1. Locality explorer: a PredSLS response is contained in the kappa-ball; a truncated gain is not.
function localityExplorer() {
  const root = document.getElementById('predictLocality');
  if (!root) return;
  const N = 16, T = 12;
  const chain = root.querySelector('[data-locality-chain]'), kappaInput = root.querySelector('#localityKappa');
  const nodeLabel = root.querySelector('[data-locality-node-label]'), kappaLabel = root.querySelector('[data-locality-kappa-label]');
  const maps = { pred: root.querySelector('[data-locality-map="pred"]'), trunc: root.querySelector('[data-locality-map="trunc"]') };
  const reading = root.querySelector('[data-locality-reading]'), detail = root.querySelector('[data-locality-detail]');
  const cache = {};
  let actuation = 'coupled', selected = 7;
  // The disturbed subsystem is chosen by clicking a numbered button, or a column of either map.
  const buttons = Array.from({ length: N }, (_, j) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = j + 1; b.setAttribute('aria-label', `Subsystem ${j + 1}`);
    b.addEventListener('click', () => { selected = j; render(); });
    return b;
  });
  chain.replaceChildren(...buttons);
  function model() {
    if (!cache[actuation]) {
      const plant = makePlant({ topology: 'chain', n: N, coupling: 0.5, actuation });
      const { P } = dare(plant);
      cache[actuation] = { plant, P, gains: lqrGains(plant, P, 1) };
    }
    return cache[actuation];
  }
  function render() {
    const i = selected, kappa = Number(kappaInput.value);
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    nodeLabel.textContent = `i = ${i + 1}`;
    kappaLabel.textContent = `κ = ${kappa} ${kappa === 1 ? 'hop' : 'hops'}`;
    const { plant, P, gains } = model();
    const lp = localParameterization(plant, i, kappa);
    const col = predslsColumn(plant, P, T, i, kappa);
    // System-level coordinates: the optimal response with kappa-locality imposed, x_t = Phi^x_t e_i (disturbance entering x_1)
    const pred = Array.from({ length: T }, (_, t) => { const row = new Float64Array(N); if (col.ok) col.Sx.forEach((node, a) => { row[node] = col.causalX[(t + 1) * col.s + a]; }); return row; });
    // Direct coordinates: the LQR gain with entries beyond kappa hops set to zero, x_{t+1} = (A + B K_kappa) x_t, x_1 = e_i
    const K = gains.K.map((v, k) => (plant.dist[k] <= kappa ? v : 0));
    const trunc = []; let x = new Float64Array(N); x[i] = 1;
    for (let t = 0; t < T; t++) {
      trunc.push(x);
      const u = new Float64Array(N);
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) u[a] += K[a * N + b] * x[b];
      const xn = new Float64Array(N);
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) xn[a] += plant.A[a * N + b] * x[b] + plant.B[a * N + b] * u[b];
      x = xn;
    }
    const inside = j => plant.dist[i * N + j] <= kappa;
    const outside = Array.from({ length: N }, (_, j) => j).filter(j => !inside(j)).length;
    const leak = rows => { let worst = 0; const hit = new Set(); rows.forEach(r => r.forEach((v, j) => { if (!inside(j) && Math.abs(v) > 1e-15) { hit.add(j); worst = Math.max(worst, Math.abs(v)); } })); return { worst, count: hit.size }; };
    const lt = leak(trunc);
    drawMap(maps.pred, pred, i, kappa, 'Locality imposed on the response');
    drawMap(maps.trunc, trunc, i, kappa, 'Locality imposed on the gain');
    const left = lp.localizable
      ? 'With the limit on the response, no subsystem outside the dotted lines is ever disturbed (largest value exactly 0). '
      : 'This region is not localizable: its boundary equations cannot be met for every local state, so no response satisfies the limit. ';
    const right = outside === 0 ? `With κ = ${kappa} every subsystem is within range, so nothing lies outside the lines.`
      : lt.count ? `With the limit on the gain, the disturbance reaches ${lt.count} of the ${outside} subsystems outside.`
      : `Within ${T} steps the gain-limited closed loop does not leave the region either.`;
    reading.textContent = left + right;
    detail.textContent = `Subsystem ${i + 1}'s local problem: ${lp.s} states and ${lp.m} inputs. ${lp.boundaryRows.length} boundary equations hold the next ring of states at zero (${lp.localizable ? 'solvable' : 'not solvable'}), leaving ${lp.q} free input directions.`;
  }
  // One space-time map: subsystem j across, time t down, |x_t[j]| on the shared white-to-ink log scale.
  // Dotted lines bound the kappa-hop region; the triangle marks the disturbed subsystem i.
  function drawMap(container, rows, i, kappa, name) {
    const width = Math.max(240, Math.min(440, container.clientWidth || 400));
    const left = 34, top = 16, bottom = 36, cw = (width - left - 8) / N, ch = 13, w = N * cw, h = T * ch;
    container.replaceChildren();
    const box = svg('svg', { viewBox: `${-left} ${-top} ${w + left + 8} ${h + top + bottom}`, width: w + left + 8, role: 'img',
      'aria-label': `${name}: state of each subsystem over ${T} steps after a unit disturbance at subsystem ${i + 1}` }, container);
    rows.forEach((row, t) => row.forEach((v, j) => {
      const cell = svg('rect', { x: j * cw, y: t * ch, width: cw - 1, height: ch - 1, fill: heat(Math.abs(v)), class: 'locality-cell' }, box);
      cell.addEventListener('click', () => { selected = j; render(); });
    }));
    svg('rect', { x: -0.5, y: -0.5, width: w, height: h, class: 'locality-frame' }, box);
    const lo = Math.max(0, i - kappa), hi = Math.min(N - 1, i + kappa);
    for (const x of [lo * cw - 0.5, (hi + 1) * cw - 0.5]) svg('line', { x1: x, x2: x, y1: -4, y2: h + 3, class: 'locality-region' }, box);
    const cx = i * cw + (cw - 1) / 2;
    svg('path', { d: `M${cx - 5} -13 L${cx + 5} -13 L${cx} -5 Z`, class: 'locality-marker' }, box);
    const label = (x, y, anchor, s) => { const tx = svg('text', { x, y, 'text-anchor': anchor, class: 'predict-axis' }, box); tx.textContent = s; };
    for (const t of [1, 6, 12]) label(-8, (t - 1) * ch + ch / 2 + 4, 'end', `t=${t}`);
    for (const j of [1, 8, 16]) label((j - 1) * cw + (cw - 1) / 2, h + 15, 'middle', String(j));
    label(w / 2, h + 31, 'middle', 'subsystem j');
  }
  root.querySelectorAll('[data-locality-actuation]').forEach(b => b.addEventListener('click', () => { actuation = b.dataset.localityActuation; pressed(b.parentElement, b); render(); }));
  kappaInput.addEventListener('input', render);
  let resizeTimer = 0, lastWidth = maps.pred.clientWidth;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (maps.pred.clientWidth !== lastWidth) { lastWidth = maps.pred.clientWidth; render(); } }, 150); });
  render();
}

// ---------------------------------------------------------------------------------------------
// 2. Response maps over time for one disturbance column (computed, replaces the published excerpt).
function responseHeatmap() {
  const root = document.getElementById('predictHeatmap');
  if (!root) return;
  const N = 16, T = 30, node = 7, kFixed = 15;
  const plant = makePlant({ topology: 'chain', n: N, coupling: 0.5, actuation: 'coupled' }), { P } = dare(plant);
  const stage = root.querySelector('[data-heatmap-stage]');
  const reading = root.querySelector('[data-heatmap-reading]');
  const slider = root.querySelector('[data-heatmap-time]'), timeLabel = root.querySelector('[data-heatmap-time-label]');
  const kappaInput = root.querySelector('#heatmapKappa'), kappaLabel = root.querySelector('[data-heatmap-kappa-label]');
  const play = root.querySelector('[data-heatmap-play]');
  const title = root.querySelector('[data-heatmap-title]');
  const descriptions = {
    causal: 'A realized disturbance reaches the controller only when it arrives, so its response is zero before then: the cells above the diagonal are empty. After it arrives, the feedback damps the response at every step, here by roughly a factor of 3 per step.',
    forecast: 'Because the forecast is available before the disturbance arrives, the controller can act ahead of time. In the plot, these early actions are the cells above the diagonal. The feedback damps an early action by roughly a factor of 3 per step before the disturbance arrives, so acting far ahead achieves little and the controller acts mostly in the last few steps.'
  };
  // size of an effect relative to its size at the arrival time: "29% of …", "1/280 of …", "2.1 × 10⁻⁵ of …"
  const relative = r => r >= 1 ? `${r.toPrecision(2)} times its effect at arrival` : r >= 0.1 ? `${Math.round(r * 100)}% of its effect at arrival`
    : r >= 1e-4 ? `1/${Number((1 / r).toPrecision(2)).toLocaleString('en-US')} of its effect at arrival` : r >= 1e-12 ? `${fmt(r)} of its effect at arrival` : 'essentially zero';
  let channel = 'forecast', row = 'state', frame = 0, last = 0, data = null, cachedKappa = null;
  function compute() {
    const kappa = Number(kappaInput.value);
    if (kappa === cachedKappa) return;
    cachedKappa = kappa;
    const col = predslsColumn(plant, P, T, node, kappa);
    const { s, m } = col;
    // norms[channel][output][t][k], k = arrival time j + 1 (1..T), t = 0..T
    const make = () => Array.from({ length: T + 1 }, () => new Float64Array(T + 1));
    data = { causal: { state: make(), control: make() }, forecast: { state: make(), control: make() }, total: { state: make(), control: make() } };
    for (let j = 0; j < T; j++) {
      const k = j + 1;
      for (let t = 0; t <= T; t++) {
        let c = 0, n = 0, f = 0;
        for (let a = 0; a < s; a++) { const cx = col.causalX[(j * (T + 1) + t) * s + a], nx = col.totalX[(j * (T + 1) + t) * s + a]; c += cx * cx; n += nx * nx; f += (nx - cx) ** 2; }
        data.causal.state[t][k] = Math.sqrt(c); data.total.state[t][k] = Math.sqrt(n); data.forecast.state[t][k] = Math.sqrt(f);
        if (t < T) {
          c = 0; n = 0; f = 0;
          for (let a = 0; a < m; a++) { const cu = col.causalU[(j * T + t) * m + a], nu = col.totalU[(j * T + t) * m + a]; c += cu * cu; n += nu * nu; f += (nu - cu) ** 2; }
          data.causal.control[t][k] = Math.sqrt(c); data.total.control[t][k] = Math.sqrt(n); data.forecast.control[t][k] = Math.sqrt(f);
        }
      }
    }
  }
  function render() {
    compute();
    const kappa = Number(kappaInput.value), t = Number(slider.value);
    kappaLabel.textContent = `κ = ${kappa} ${kappa === 1 ? 'hop' : 'hops'}`;
    timeLabel.textContent = `t = ${t}`;
    const avail = Math.max(260, Math.min(560, stage.clientWidth || 500));
    const grid = data[channel][row], c = (avail - 52) / T, w = T * c, h = T * c;
    stage.replaceChildren();
    const box = svg('svg', { viewBox: `-42 -10 ${w + 52} ${h + 46}`, role: 'img', 'aria-labelledby': 'predictHeatmapTitle' }, stage);
    const names = { causal: 'disturbance channel Φ', forecast: 'forecast channel Φ̂' };
    title.textContent = `${row === 'state' ? 'State' : 'Input'} response, ${names[channel]}, κ = ${kappa}, disturbance at subsystem ${node + 1}`;
    const rows = row === 'state' ? [1, T] : [0, T - 1];
    for (let tt = rows[0]; tt <= rows[1]; tt++) for (let k = 1; k <= T; k++) {
      svg('rect', { x: (k - 1) * c, y: (tt - rows[0]) * c, width: c - 0.6, height: c - 0.6, fill: heat(grid[tt][k], -8) }, box);
    }
    // cells with t = k lie on this line; cells above it act before the disturbance arrives
    const off = (1 - rows[0]) * c;
    svg('line', { x1: Math.max(0, -off), y1: Math.max(0, off), x2: w - Math.max(0, off), y2: h - Math.max(0, -off), class: 'heatmap-diagonal' }, box);
    const y = (t - rows[0]) * c + c / 2, x = (kFixed - 1) * c + c / 2;
    svg('line', { x1: x, x2: x, y1: 0, y2: h, stroke: COLORS.rust, 'stroke-width': 2, 'stroke-dasharray': '5 5' }, box);
    svg('line', { x1: 0, x2: w, y1: y, y2: y, stroke: COLORS.accent, 'stroke-width': 2 }, box);
    svg('circle', { cx: x, cy: y, r: 6, fill: 'none', stroke: COLORS.rust, 'stroke-width': 3 }, box);
    for (const k of [1, 10, 20, 30]) { const tx = svg('text', { x: (k - 1) * c + c / 2, y: h + 16, 'text-anchor': 'middle', class: 'predict-axis' }, box); tx.textContent = k; }
    const kx = svg('text', { x: w / 2, y: h + 33, 'text-anchor': 'middle', class: 'predict-axis' }, box); kx.textContent = 'arrival time k of the disturbance';
    for (const tt of [rows[0], 10, 20, rows[1]]) { const tx = svg('text', { x: -8, y: (tt - rows[0]) * c + c / 2 + 4, 'text-anchor': 'end', class: 'predict-axis' }, box); tx.textContent = tt; }
    const tt = Math.min(Math.max(t, rows[0]), rows[1]);
    const value = grid[tt][kFixed], atArrival = grid[kFixed][kFixed], lead = kFixed - tt;
    // what the marked cell means: the effect of the disturbance at node 8 (or of its forecast) on the
    // state or input across the network, |t − k| steps before or after the disturbance arrives
    const what = row === 'state' ? 'state' : 'control input', at = `subsystem ${node + 1}`, rel = relative(value / atArrival);
    const steps = document.createElement('strong'); steps.textContent = `${Math.abs(lead)} ${Math.abs(lead) === 1 ? 'step' : 'steps'}`;
    let parts;
    if (lead === 0) parts = [channel === 'causal'
      ? `At t = ${tt} the disturbance at ${at} arrives; its effect on the ${what} across the network has norm ${fmt(value)}.`
      : `At t = ${tt} the disturbance at ${at} arrives; the forecast's effect on the ${what} across the network has norm ${fmt(value)}.`];
    else if (channel === 'causal') parts = lead > 0
      ? [`At t = ${tt}, `, steps, ` before the disturbance at ${at} arrives (k = ${kFixed}), it has not happened yet, so it has no effect on the ${what} anywhere in the network.`]
      : [`At t = ${tt}, `, steps, ` after the disturbance at ${at} arrived, its effect on the ${what} across the network is ${rel}. In this closed loop, the effect of each disturbance decays over time.`];
    else parts = lead > 0
      ? [`At t = ${tt}, `, steps, ` before the disturbance at ${at} arrives, the controller is already acting on its forecast. The forecast's effect on the ${what} across the network is ${rel}. The forecast of a disturbance far in the future barely changes what the controller does now.`]
      : [`At t = ${tt}, `, steps, ` after the disturbance at ${at} arrived, the forecast's effect on the ${what} across the network is ${rel}.`];
    reading.replaceChildren(`${descriptions[channel]} `, ...parts);
  }
  function stop() { cancelAnimationFrame(frame); frame = 0; play.textContent = 'Scan response time'; play.setAttribute('aria-pressed', 'false'); }
  root.querySelectorAll('[data-heatmap-channel]').forEach(b => b.addEventListener('click', () => { channel = b.dataset.heatmapChannel; pressed(b.parentElement, b); render(); }));
  root.querySelectorAll('[data-heatmap-row]').forEach(b => b.addEventListener('click', () => { row = b.dataset.heatmapRow; pressed(b.parentElement, b); render(); }));
  slider.addEventListener('input', () => { stop(); render(); });
  kappaInput.addEventListener('input', render);
  play.addEventListener('click', () => {
    if (frame) { stop(); return; }
    last = 0; play.textContent = 'Pause scan'; play.setAttribute('aria-pressed', 'true');
    if (Number(slider.value) >= T - 1) slider.value = 1;
    const step = now => {
      if (!last) last = now;
      if (now - last > 180) { slider.value = Number(slider.value) + 1; last = now; render(); }
      if (Number(slider.value) >= T - 1) { stop(); return; }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  let resizeTimer = 0, lastWidth = stage.clientWidth;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (stage.clientWidth !== lastWidth) { lastWidth = stage.clientWidth; render(); } }, 150); });
  render();
}

// ---------------------------------------------------------------------------------------------
// 3. The three terms of the Theorem 5.3 bound for the paper's Section 6 plant and their sum, on a linear
// scale, with two marks: kappa-hat*, the minimizer of the bound, and kappa*, the range with the lowest
// regret in simulation. The bound uses p(kappa) = 2(kappa + 1), epsbar = T eps^2 and W = sqrt(3) sigma
// (a uniform disturbance with the same variance), with constants estimated for this plant
// (boundConstants). epsbar is summed over the horizon, and so are the disturbances behind the W^2 terms,
// so the bound is compared per unit T W^2: epsbar / (T W^2) = eps^2 / (3 sigma^2). The simulated regret is exact: sigma^2 (sub + comm) + eps^2 hat1 (regretTerms),
// with independent forecast errors of standard deviation eps at subsystem 1.
const TERM_SERIES = [
  { key: 'err', label: 'Error propagation', color: '#b75c43', dash: 'none', width: 2 },
  { key: 'sub', label: 'Sub-optimality', color: '#315f72', dash: '7 4', width: 2 },
  { key: 'comm', label: 'Localized communication', color: '#8f9696', dash: '2 4', width: 2 },
  { key: 'total', label: 'Sum (the bound)', color: '#172f3a', dash: 'none', width: 3 }
];
function swatch(s) {
  const box = svg('svg', { width: 24, height: 8, class: 'terms-swatch', 'aria-hidden': 'true' });
  svg('line', { x1: 1, x2: 23, y1: 4, y2: 4, stroke: s.color, 'stroke-width': s.width, 'stroke-dasharray': s.dash }, box);
  return box;
}
function niceMax(v) { const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; }
function shortNumber(v) { return v === 0 ? '0' : v >= 1e6 ? `${+(v / 1e6).toPrecision(3)}M` : v >= 1e3 ? `${+(v / 1e3).toPrecision(3)}k` : String(+v.toPrecision(3)); }
function boundTerms() {
  const root = document.getElementById('predictLab');
  if (!root) return;
  const T = 20, SIGMA2 = 0.25;
  const status = root.querySelector('[data-check-status]'), chart = root.querySelector('[data-check-chart]'), reading = root.querySelector('[data-check-reading]');
  root.querySelector('[data-check-legend]').replaceChildren(...TERM_SERIES.map(s => { const span = document.createElement('span'); span.append(swatch(s), s.label); return span; }));
  const errInput = root.querySelector('#termsError'), errLabel = root.querySelector('[data-check-error-label]');
  let eps = Number(errInput.value), data = null;
  function draw() {
    if (!data) return;
    const { rows, constants: c, diameter } = data, ks = rows.map(r => r.kappa), p = k => 2 * (k + 1), pd = p(diameter);
    const r = eps * eps / (3 * SIGMA2); // epsbar / (T W^2): both sides summed over the horizon; drawn per unit T W^2
    const values = {
      err: ks.map(k => c.C1 * p(k) ** 2 * r),
      sub: ks.map(k => c.C2 * p(k) ** 2 * c.rho0 ** k),
      comm: ks.map(k => c.C3 * (pd - p(k)) ** 2)
    };
    values.total = ks.map((_, idx) => values.err[idx] + values.sub[idx] + values.comm[idx]);
    const sim = rows.map(row => SIGMA2 * (row.sub + row.comm) + eps * eps * row.hat1);
    const kHat = ks[values.total.indexOf(Math.min(...values.total))], kStar = ks[sim.indexOf(Math.min(...sim))];
    // chart
    chart.replaceChildren();
    const W = Math.max(300, Math.min(760, Math.round(chart.clientWidth || 640))), H = W < 480 ? 260 : 310;
    const m = { l: 58, r: 18, t: 24, b: 46 }, yMax = niceMax(Math.max(...values.total));
    const X = k => m.l + (k - ks[0]) / (ks[ks.length - 1] - ks[0]) * (W - m.l - m.r);
    const Y = v => H - m.b - v / yMax * (H - m.t - m.b);
    const box = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Theorem 5.3 bound terms and their sum versus communication range for forecast error ${eps}; bound minimized at kappa ${kHat}; lowest simulated regret at kappa ${kStar}` }, chart);
    const text = (x, y, anchor, str, extra = {}) => { const el = svg('text', { x, y, 'text-anchor': anchor, class: 'predict-axis', ...extra }, box); el.textContent = str; return el; };
    for (let i = 0; i <= 4; i++) { const v = yMax * i / 4; svg('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: 'predict-grid' }, box); text(m.l - 8, Y(v) + 4, 'end', shortNumber(v)); }
    // kappa is an integer: a tick at every range, labels on every range where there is room
    const every = (X(2) - X(1)) >= 30 ? 1 : 2;
    ks.forEach(k => { svg('line', { x1: X(k), x2: X(k), y1: H - m.b, y2: H - m.b + 4, class: 'predict-grid' }, box); if ((k - ks[0]) % every === 0) text(X(k), H - m.b + 18, 'middle', String(k)); });
    text((W + m.l - m.r) / 2, H - 8, 'middle', 'communication range κ (hops)');
    const yMid = (H - m.b + m.t) / 2; text(14, yMid, 'middle', 'bound term (per T·W²)', { transform: `rotate(-90 14 ${yMid})` });
    // values exist only at integer ranges: a point at each, joined by straight segments (the sum underneath)
    const order = [...TERM_SERIES].reverse();
    order.forEach(sr => svg('path', { d: ks.map((k, idx) => `${idx ? 'L' : 'M'}${X(k).toFixed(1)} ${Y(values[sr.key][idx]).toFixed(1)}`).join(''), fill: 'none', stroke: sr.color, 'stroke-width': sr.width, 'stroke-dasharray': sr.dash, 'stroke-linejoin': 'round' }, box));
    order.forEach(sr => ks.forEach((k, idx) => svg('circle', { cx: X(k), cy: Y(values[sr.key][idx]), r: sr.key === 'total' ? 4.5 : 3.5, fill: sr.color, stroke: '#fff', 'stroke-width': 1.5 }, box)));
    // marks: kappa-hat* on the bound's sum, kappa* from simulation
    // each label sits on the outer side of its own line, and moves inside (one row lower) only at the edges
    const mark = (k, cls, label, side) => {
      svg('line', { x1: X(k), x2: X(k), y1: m.t, y2: H - m.b, class: cls }, box);
      const room = label.length * 6.4;
      let right = side === 'right', row = 0;
      if (right && X(k) + 6 + room > W) { right = false; row = 1; }
      if (!right && X(k) - 6 - room < 0) { right = true; row = 1; }
      text(X(k) + (right ? 6 : -6), m.t - 9 + row * 18, right ? 'start' : 'end', label);
    };
    mark(kStar, 'terms-best', `κ* = ${kStar} (simulation)`, kStar >= kHat ? 'right' : 'left');
    mark(kHat, 'bound-marker', `κ̂* = ${kHat} (bound)`, kStar >= kHat ? 'left' : 'right');
    svg('circle', { cx: X(kHat), cy: Y(values.total[kHat - 1]), r: 7, fill: 'none', stroke: '#172f3a', 'stroke-width': 2 }, box);
    // hover: a crosshair at the nearest kappa and a tooltip listing the terms and their sum
    const cross = svg('line', { y1: m.t, y2: H - m.b, class: 'terms-cross', visibility: 'hidden' }, box);
    const hit = svg('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, box);
    const tip = document.createElement('div'); tip.className = 'terms-tooltip'; chart.append(tip);
    hit.addEventListener('pointermove', e => {
      const rect = box.getBoundingClientRect(), sx = (e.clientX - rect.left) * W / rect.width;
      const k = Math.min(ks[ks.length - 1], Math.max(ks[0], Math.round(ks[0] + (sx - m.l) / (W - m.l - m.r) * (ks[ks.length - 1] - ks[0])))), idx = k - ks[0];
      cross.setAttribute('x1', X(k)); cross.setAttribute('x2', X(k)); cross.setAttribute('visibility', 'visible');
      const head = document.createElement('strong'); head.textContent = `κ = ${k}`;
      tip.replaceChildren(head, ...TERM_SERIES.map(sr => { const row = document.createElement('div'); row.append(swatch(sr), `${sr.label}: ${shortNumber(values[sr.key][idx])}`); return row; }));
      tip.style.display = 'block';
      const px = X(k) * rect.width / W, w = tip.offsetWidth;
      tip.style.left = `${px + 12 + w > rect.width ? Math.max(0, px - 12 - w) : px + 12}px`;
    });
    hit.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); tip.style.display = 'none'; });
    reading.textContent = `The bound is smallest at κ̂* = ${kHat}; in simulation the regret is lowest at κ* = ${kStar}.`;
  }
  errInput.addEventListener('input', () => { eps = Number(errInput.value); errLabel.textContent = `ε = ${eps.toFixed(2)}`; draw(); });
  let timer = 0, lastWidth = chart.clientWidth;
  window.addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { if (chart.clientWidth !== lastWidth) { lastWidth = chart.clientWidth; draw(); } }, 150); });
  status.textContent = 'Computing the 15 ranges in your browser…';
  try {
    const source = document.getElementById('predict-worker-source').textContent;
    const workerUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    let worker;
    try {
      worker = new Worker(workerUrl, { type: 'module' });
    } catch (error) {
      URL.revokeObjectURL(workerUrl);
      throw error;
    }
    const finish = () => { worker.terminate(); URL.revokeObjectURL(workerUrl); };
    const fail = text => { status.textContent = text; finish(); };
    worker.onerror = () => fail('The browser could not load the regret computation.');
    worker.onmessage = ({ data: msg }) => {
      if (msg.progress) status.textContent = `Computing the 15 ranges in your browser… ${msg.progress[0]} of ${msg.progress[1]}`;
      else if (msg.result) {
        if (!msg.result.rows || !msg.result.constants) return fail('An older copy of this computation is cached. Reload the page, bypassing the cache.');
        data = msg.result; status.textContent = ''; finish();
        const k = data.constants, f3 = v => v.toPrecision(3);
        root.querySelector('[data-check-constants]').textContent = `ρ = ${f3(k.rho)}, C = ${f3(k.C)}, ϑ = ${f3(k.theta)}, D = ${f3(k.D)}, giving ρ₀ = ${f3(k.rho0)}, C₁ = ${f3(k.C1)}, C₂ = ${f3(k.C2)}, C₃ = ${f3(k.C3)}`;
        draw();
      } else if (msg.error) fail(`The computation failed: ${msg.error}`);
    };
    worker.postMessage({ id: 1, T });
  } catch (error) {
    status.textContent = 'This browser cannot run the computation in the background.';
  }
}

localityExplorer();
responseHeatmap();
boundTerms();
