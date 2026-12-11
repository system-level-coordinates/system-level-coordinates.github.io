// Predictive system-level synthesis for a small networked plant, solved exactly in the browser.
//
// This is an independent implementation written for the tutorial. It follows the
// localized problem and its causal/anticipatory split (Wu, Yu & Li, arXiv:2508.13475,
// Section 4 and Proposition 2); it is not the authors' code. Each column problem is
// an equality-constrained LQ problem, solved with a Riccati recursion after the
// boundary (localizability) constraint is eliminated.
//
// Conventions used throughout:
//   x_{t+1} = A x_t + B u_t + w_t,  x_0 = 0,  t = 0..T-1, with Q = R = I
//   cost J  = sum_{t<T} (|x_t|^2 + |u_t|^2) + x_T' P x_T,  P = stabilizing DARE solution
//   column (i, j) = unit disturbance at node i entering the state at time j + 1
// Matrices are row-major Float64Arrays.

// ---------- small dense linear algebra ----------
const zeros = n => new Float64Array(n);
function eye(n) { const M = zeros(n * n); for (let i = 0; i < n; i++) M[i * n + i] = 1; return M; }
function mul(A, B, n, k, m) { // (n x k)(k x m)
  const C = zeros(n * m);
  for (let i = 0; i < n; i++) for (let p = 0; p < k; p++) {
    const a = A[i * k + p]; if (!a) continue;
    for (let j = 0; j < m; j++) C[i * m + j] += a * B[p * m + j];
  }
  return C;
}
function transpose(A, n, m) { const T = zeros(n * m); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) T[j * n + i] = A[i * m + j]; return T; }
function add(A, B) { const C = zeros(A.length); for (let i = 0; i < A.length; i++) C[i] = A[i] + B[i]; return C; }
function matvec(A, x, n, m, out) { const y = out || zeros(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < m; j++) s += A[i * m + j] * x[j]; y[i] = s; } return y; }
function sub(A, rows, cols, ld) { const M = zeros(rows.length * cols.length); rows.forEach((r, a) => cols.forEach((c, b) => { M[a * cols.length + b] = A[r * ld + c]; })); return M; }

// Solve S X = Y for symmetric positive definite S (n x n), Y (n x m), via Cholesky.
function cholSolve(S, Y, n, m) {
  const L = zeros(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = S[i * n + j];
    for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
    if (i === j) { if (s <= 0) throw new Error('matrix is not positive definite'); L[i * n + i] = Math.sqrt(s); }
    else L[i * n + j] = s / L[j * n + j];
  }
  const X = Float64Array.from(Y);
  for (let c = 0; c < m; c++) {
    for (let i = 0; i < n; i++) { let s = X[i * m + c]; for (let k = 0; k < i; k++) s -= L[i * n + k] * X[k * m + c]; X[i * m + c] = s / L[i * n + i]; }
    for (let i = n - 1; i >= 0; i--) { let s = X[i * m + c]; for (let k = i + 1; k < n; k++) s -= L[k * n + i] * X[k * m + c]; X[i * m + c] = s / L[i * n + i]; }
  }
  return X;
}

// Cyclic Jacobi eigen-decomposition of a symmetric matrix: returns {values, vectors (columns)}.
function symEig(S, n) {
  const A = Float64Array.from(S), V = eye(n);
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p * n + q] ** 2;
    if (off < 1e-30) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      const apq = A[p * n + q]; if (Math.abs(apq) < 1e-300) continue;
      const theta = (A[q * n + q] - A[p * n + p]) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) {
        const akp = A[k * n + p], akq = A[k * n + q];
        A[k * n + p] = c * akp - s * akq; A[k * n + q] = s * akp + c * akq;
      }
      for (let k = 0; k < n; k++) {
        const apk = A[p * n + k], aqk = A[q * n + k];
        A[p * n + k] = c * apk - s * aqk; A[q * n + k] = s * apk + c * aqk;
      }
      for (let k = 0; k < n; k++) {
        const vkp = V[k * n + p], vkq = V[k * n + q];
        V[k * n + p] = c * vkp - s * vkq; V[k * n + q] = s * vkp + c * vkq;
      }
    }
  }
  return { values: Array.from({ length: n }, (_, i) => A[i * n + i]), vectors: V };
}

// ---------- plant ----------
export function makePlant({ topology = 'chain', n = 16, coupling = 0.5, actuation = 'coupled' } = {}) {
  const adj = zeros(n * n);
  for (let i = 0; i + 1 < n; i++) adj[i * n + i + 1] = adj[(i + 1) * n + i] = 1;
  if (topology === 'ring' && n > 2) adj[n - 1] = adj[(n - 1) * n] = 1;
  const A = eye(n); for (let k = 0; k < n * n; k++) A[k] += coupling * adj[k];
  const B = actuation === 'coupled' ? Float64Array.from(A) : eye(n);
  const dist = new Int32Array(n * n).fill(1e6);
  for (let s = 0; s < n; s++) {
    dist[s * n + s] = 0; let frontier = [s];
    while (frontier.length) {
      const next = [];
      for (const v of frontier) for (let w = 0; w < n; w++) if (adj[v * n + w] && dist[s * n + w] > dist[s * n + v] + 1) { dist[s * n + w] = dist[s * n + v] + 1; next.push(w); }
      frontier = next;
    }
  }
  let diameter = 0; for (const d of dist) diameter = Math.max(diameter, d);
  return { topology, n, coupling, actuation, A, B, dist, diameter };
}

// Stabilizing DARE solution with Q = R = I, by Riccati iteration; returns P and K = -(I + B'PB)^{-1} B'PA.
export function dare(plant, tol = 1e-13, maxIter = 20000) {
  const { n, A, B } = plant, At = transpose(A, n, n), Bt = transpose(B, n, n);
  let P = eye(n), K = zeros(n * n);
  for (let it = 0; it < maxIter; it++) {
    const PB = mul(P, B, n, n, n), PA = mul(P, A, n, n, n);
    const H = add(eye(n), mul(Bt, PB, n, n, n));
    K = cholSolve(H, mul(Bt, PA, n, n, n), n, n).map(v => -v);
    const Pn = add(add(eye(n), mul(At, PA, n, n, n)), mul(mul(At, PB, n, n, n), K, n, n, n));
    let diff = 0, scale = 0;
    for (let k = 0; k < n * n; k++) { diff = Math.max(diff, Math.abs(Pn[k] - P[k])); scale = Math.max(scale, Math.abs(Pn[k])); }
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) { const v = (Pn[i * n + j] + Pn[j * n + i]) / 2; Pn[i * n + j] = Pn[j * n + i] = v; }
    P = Pn;
    if (diff <= tol * Math.max(1, scale)) break;
  }
  return { P, K };
}

// ---------- localized column problem ----------
// For disturbance column i and range kappa: states live on the kappa-ball, inputs on the
// (kappa+1)-ball, and every state outside the kappa-ball must stay exactly zero. That last
// requirement is a linear constraint C x + D u = 0 on the boundary rows. When it can be met
// for every local state (localizability), u = F x + G v parameterizes all admissible inputs.
export function localParameterization(plant, i, kappa) {
  const { n, A, B, dist } = plant;
  const Sx = [], Su = [], O = [];
  for (let j = 0; j < n; j++) {
    const d = dist[i * n + j];
    if (d <= kappa) Sx.push(j); else O.push(j);
    if (d <= kappa + 1) Su.push(j);
  }
  const s = Sx.length, m = Su.length;
  const rows = O.filter(r => Sx.some(c => A[r * n + c]) || Su.some(c => B[r * n + c]));
  const C = sub(A, rows, Sx, n), D = sub(B, rows, Su, n), r = rows.length;
  let F = zeros(m * s), G = eye(m), q = m, localizable = true;
  if (r) {
    const { values, vectors } = symEig(mul(transpose(D, r, m), D, m, r, m), m);
    const maxEig = Math.max(...values, 1e-300), tol = 1e-12 * maxEig * m;
    const rangeIdx = [], nullIdx = [];
    values.forEach((v, k) => (v > tol ? rangeIdx : nullIdx).push(k));
    // D^+ = V_r diag(1/sigma^2) V_r' D'
    const Dt = transpose(D, r, m), pinv = zeros(m * r);
    for (const k of rangeIdx) {
      const vk = Array.from({ length: m }, (_, a) => vectors[a * m + k]);
      const proj = zeros(r); // (vk' D') as a row of length r
      for (let b = 0; b < r; b++) { let acc = 0; for (let a = 0; a < m; a++) acc += vk[a] * Dt[a * r + b]; proj[b] = acc / values[k]; }
      for (let a = 0; a < m; a++) for (let b = 0; b < r; b++) pinv[a * r + b] += vk[a] * proj[b];
    }
    F = mul(pinv, C, m, r, s).map(v => -v);
    // consistency: C x + D F x must vanish for every x
    const resid = add(C, mul(D, F, r, m, s));
    let worst = 0, scale = 1e-300; for (const v of resid) worst = Math.max(worst, Math.abs(v)); for (const v of C) scale = Math.max(scale, Math.abs(v));
    localizable = worst <= 1e-9 * Math.max(1, scale);
    q = nullIdx.length; G = zeros(m * q);
    nullIdx.forEach((k, c) => { for (let a = 0; a < m; a++) G[a * q + c] = vectors[a * m + k]; });
  }
  const BS = sub(B, Sx, Su, n);
  const Abar = add(sub(A, Sx, Sx, n), mul(BS, F, s, m, s));
  const Bbar = mul(BS, G, s, m, q);
  return { Sx, Su, s, m, q, F, G, Abar, Bbar, localizable, boundaryRows: rows };
}

// Backward Riccati recursion for the reduced problem (Q = R = I), terminal weight P restricted to Sx.
function reducedRiccati(lp, P, n, T) {
  const { Sx, s, m, q, F, G, Abar, Bbar } = lp;
  const Ft = transpose(F, m, s), Gt = transpose(G, m, q), Bt = transpose(Bbar, s, q), At = transpose(Abar, s, s);
  const Qb = add(eye(s), mul(Ft, F, s, m, s)), Sb = mul(Ft, G, s, m, q), Rb = mul(Gt, G, q, m, q);
  const Pt = new Array(T + 1), K = new Array(T), Hinv = new Array(T);
  Pt[T] = sub(P, Sx, Sx, n);
  for (let t = T - 1; t >= 0; t--) {
    const Pn = Pt[t + 1];
    if (!q) { K[t] = zeros(0); Hinv[t] = zeros(0); Pt[t] = add(Qb, mul(At, mul(Pn, Abar, s, s, s), s, s, s)); continue; }
    const PB = mul(Pn, Bbar, s, s, q);
    const H = add(Rb, mul(Bt, PB, q, s, q));
    const rhs = add(transpose(Sb, s, q), mul(Bt, mul(Pn, Abar, s, s, s), q, s, s));
    const Kt = cholSolve(H, rhs, q, s).map(v => -v);
    Hinv[t] = cholSolve(H, eye(q), q, q);
    K[t] = Kt;
    const Pnew = add(add(Qb, mul(At, mul(Pn, Abar, s, s, s), s, s, s)), mul(add(Sb, mul(At, PB, s, s, q)), Kt, s, q, s));
    for (let a = 0; a < s; a++) for (let b = 0; b < a; b++) { const v = (Pnew[a * s + b] + Pnew[b * s + a]) / 2; Pnew[a * s + b] = Pnew[b * s + a] = v; }
    Pt[t] = Pnew;
  }
  return { Pt, K, Hinv };
}

// All causal and anticipatory (noncausal) responses for disturbance column i.
// Returns local arrays indexed [j][t][local index]:
//   causal  : optimal localized causal response to e_i entering x_{j+1}            (Causal(i,j))
//   total   : optimal localized response when that disturbance is known in advance (Noncau(i,j))
// Proposition 2: Phi = causal, Phi_hat = total - causal.
export function predslsColumn(plant, P, T, i, kappa) {
  const lp = localParameterization(plant, i, kappa);
  if (!lp.localizable) return { ...lp, ok: false };
  const { s, m, q, F, G, Abar, Bbar, Sx } = lp;
  const { Pt, K, Hinv } = reducedRiccati(lp, P, plant.n, T);
  const li = Sx.indexOf(i), Bt = transpose(Bbar, s, q);
  const cx = new Float64Array(T * (T + 1) * s), cu = new Float64Array(T * T * m);
  const nx = new Float64Array(T * (T + 1) * s), nu = new Float64Array(T * T * m);
  const x = zeros(s), xn = zeros(s), v = zeros(q), u = zeros(m), g = zeros(s);
  const AclT = new Array(T);
  for (let t = 0; t < T; t++) AclT[t] = transpose(add(Abar, mul(Bbar, K[t], s, q, s)), s, s);
  const qvec = new Array(T + 1);
  for (let j = 0; j < T; j++) {
    // causal response: x_{j+1} = e_i, then optimal localized feedback
    x.fill(0); x[li] = 1;
    cx.set(x, (j * (T + 1) + j + 1) * s);
    for (let t = j + 1; t < T; t++) {
      matvec(K[t], x, q, s, v); matvec(F, x, m, s, u);
      for (let a = 0; a < m; a++) { let acc = u[a]; for (let b = 0; b < q; b++) acc += G[a * q + b] * v[b]; u[a] = acc; }
      cu.set(u, (j * T + t) * m);
      matvec(Abar, x, s, s, xn); for (let a = 0; a < s; a++) { let acc = xn[a]; for (let b = 0; b < q; b++) acc += Bbar[a * q + b] * v[b]; x[a] = acc; }
      cx.set(x, (j * (T + 1) + t + 1) * s);
    }
    // anticipatory response: backward affine term for the known impulse, then forward pass from x_0 = 0
    qvec[T] = zeros(s);
    for (let t = T - 1; t >= 0; t--) {
      const Pn = Pt[t + 1];
      for (let a = 0; a < s; a++) g[a] = (t === j ? Pn[a * s + li] : 0) + (t >= j + 1 ? 0 : qvec[t + 1][a]);
      if (t > j) { qvec[t] = qvec[t + 1]; continue; }
      qvec[t] = matvec(AclT[t], g, s, s);
    }
    x.fill(0);
    for (let t = 0; t < T; t++) {
      if (q) {
        matvec(K[t], x, q, s, v);
        if (t <= j) {
          const Pn = Pt[t + 1];
          for (let a = 0; a < s; a++) g[a] = (t === j ? Pn[a * s + li] : 0) + (t < j ? qvec[t + 1][a] : 0);
          const bg = matvec(Bt, g, q, s);
          for (let a = 0; a < q; a++) { let acc = 0; for (let b = 0; b < q; b++) acc += Hinv[t][a * q + b] * bg[b]; v[a] -= acc; }
        }
      }
      matvec(F, x, m, s, u);
      for (let a = 0; a < m; a++) { let acc = u[a]; for (let b = 0; b < q; b++) acc += G[a * q + b] * v[b]; u[a] = acc; }
      nu.set(u, (j * T + t) * m);
      matvec(Abar, x, s, s, xn);
      for (let a = 0; a < s; a++) { let acc = xn[a]; for (let b = 0; b < q; b++) acc += Bbar[a * q + b] * v[b]; x[a] = acc; }
      if (t === j) x[li] += 1;
      nx.set(x, (j * (T + 1) + t + 1) * s);
    }
  }
  return { ...lp, ok: true, T, causalX: cx, causalU: cu, totalX: nx, totalU: nu };
}

// ---------- truncated LQR baselines (TC, PTC, CC) ----------
// K* and L_tau = -(I + B'PB)^{-1} B' [(A + B K*)']^tau P, optionally masked to kappa hops.
export function lqrGains(plant, P, T) {
  const { n, A, B } = plant, Bt = transpose(B, n, n);
  const H = add(eye(n), mul(Bt, mul(P, B, n, n, n), n, n, n));
  const K = cholSolve(H, mul(Bt, mul(P, A, n, n, n), n, n, n), n, n).map(v => -v);
  const AclT = transpose(add(A, mul(B, K, n, n, n)), n, n);
  const M = cholSolve(H, Bt, n, n); // (I + B'PB)^{-1} B'
  const L = []; let W = Float64Array.from(P);
  for (let tau = 0; tau < T; tau++) { L.push(mul(M, W, n, n, n).map(v => -v)); W = mul(AclT, W, n, n, n); }
  return { K, L };
}
function masked(M, plant, kappa) {
  if (kappa == null) return M;
  const { n, dist } = plant, out = Float64Array.from(M);
  for (let k = 0; k < n * n; k++) if (dist[k] > kappa) out[k] = 0;
  return out;
}

// ---------- expected-cost summaries ----------
// A controller is summarized by sums of squared column responses (weighted by the cost):
//   tot          : sum over all columns of |response to w when the forecast is exact|^2
//   hat[i]       : sum over j of |response to a forecast error at (i, j)|^2   (random-error term)
//   biasOne/All  : |response to a unit constant forecast bias on node 0 / on every node|^2
// Expected cost with w ~ N(0, sigma2 I) and forecast error e:  sigma2 * tot + (error term).
function weightedNorm(xs, us, T, P, n, Sx, Su) {
  // xs: (T+1) x |Sx|, us: T x |Su| (local), P full n x n
  const s = Sx.length, m = Su.length; let c = 0;
  for (let t = 0; t < T; t++) { for (let a = 0; a < s; a++) c += xs[t * s + a] ** 2; for (let a = 0; a < m; a++) c += us[t * m + a] ** 2; }
  for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) c += xs[T * s + a] * P[Sx[a] * n + Sx[b]] * xs[T * s + b];
  return c;
}
const allIdx = n => Array.from({ length: n }, (_, k) => k);

export function predslsSummary(plant, P, T, kappa, keepMaps = false) {
  const { n } = plant, all = allIdx(n);
  let tot = 0; const hat = zeros(n);
  const bOneX = zeros((T + 1) * n), bOneU = zeros(T * n), bAllX = zeros((T + 1) * n), bAllU = zeros(T * n);
  const maps = keepMaps ? [] : null;
  for (let i = 0; i < n; i++) {
    const col = predslsColumn(plant, P, T, i, kappa);
    if (!col.ok) return { ok: false, node: i };
    const { s, m, Sx, Su, causalX, causalU, totalX, totalU } = col;
    const hx = new Float64Array(totalX.length), hu = new Float64Array(totalU.length);
    for (let k = 0; k < hx.length; k++) hx[k] = totalX[k] - causalX[k];
    for (let k = 0; k < hu.length; k++) hu[k] = totalU[k] - causalU[k];
    for (let j = 0; j < T; j++) {
      const xs = totalX.subarray(j * (T + 1) * s, (j + 1) * (T + 1) * s), us = totalU.subarray(j * T * m, (j + 1) * T * m);
      tot += weightedNorm(xs, us, T, P, n, Sx, Su);
      const hxs = hx.subarray(j * (T + 1) * s, (j + 1) * (T + 1) * s), hus = hu.subarray(j * T * m, (j + 1) * T * m);
      hat[i] += weightedNorm(hxs, hus, T, P, n, Sx, Su);
      for (let t = 0; t <= T; t++) for (let a = 0; a < s; a++) {
        const val = hxs[t * s + a]; bAllX[t * n + Sx[a]] += val; if (i === 0) bOneX[t * n + Sx[a]] += val;
      }
      for (let t = 0; t < T; t++) for (let a = 0; a < m; a++) {
        const val = hus[t * m + a]; bAllU[t * n + Su[a]] += val; if (i === 0) bOneU[t * n + Su[a]] += val;
      }
    }
    if (maps) maps.push(col);
  }
  return { ok: true, tot, hat, biasOne: weightedNorm(bOneX, bOneU, T, P, n, all, all), biasAll: weightedNorm(bAllX, bAllU, T, P, n, all, all), maps };
}

// Split of PredSLS's expected regret at range kappa into the three terms of Remark 3 of the extended
// paper, per unit disturbance variance (sub, comm) and per unit forecast-error variance (hat).
// With exact forecasts, the extra cost of the kappa-localized total response Phi^k over the clairvoyant
// response Phi* is the weighted squared distance ||Phi^k - Phi*||^2, because Phi* minimizes the quadratic
// cost over all achievable responses and Phi^k is achievable. Entries inside the kappa-hop region
// (kappa + 1 hops for inputs) give `sub` (sub-optimality); entries outside, where Phi^k is zero, give
// `comm` (localized communication), which also carries the small terminal-cost cross term. A forecast
// error reaches the plant only through Phi-hat: hat[i] is the expected extra cost per unit error
// variance when only subsystem i's forecasts are wrong (error propagation), as in predslsSummary.
// starCols: predslsColumn(plant, P, T, i, plant.diameter) for every i (the clairvoyant columns).
export function regretTerms(plant, P, T, kappa, starCols) {
  const { n, dist } = plant;
  let sub = 0, comm = 0; const hat = zeros(n);
  const dX = zeros((T + 1) * n), dU = zeros(T * n), inX = new Uint8Array(n), inU = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const col = predslsColumn(plant, P, T, i, kappa);
    if (!col.ok) return { ok: false, node: i };
    const star = starCols[i], { s, m, Sx, Su, causalX, causalU, totalX, totalU } = col;
    for (let q = 0; q < n; q++) { inX[q] = dist[i * n + q] <= kappa; inU[q] = dist[i * n + q] <= kappa + 1; }
    const hx = new Float64Array(totalX.length), hu = new Float64Array(totalU.length);
    for (let k = 0; k < hx.length; k++) hx[k] = totalX[k] - causalX[k];
    for (let k = 0; k < hu.length; k++) hu[k] = totalU[k] - causalU[k];
    for (let j = 0; j < T; j++) {
      hat[i] += weightedNorm(hx.subarray(j * (T + 1) * s, (j + 1) * (T + 1) * s), hu.subarray(j * T * m, (j + 1) * T * m), T, P, n, Sx, Su);
      dX.fill(0); dU.fill(0);
      for (let t = 0; t <= T; t++) {
        for (let a = 0; a < s; a++) dX[t * n + Sx[a]] += totalX[(j * (T + 1) + t) * s + a];
        for (let a = 0; a < star.s; a++) dX[t * n + star.Sx[a]] -= star.totalX[(j * (T + 1) + t) * star.s + a];
      }
      for (let t = 0; t < T; t++) {
        for (let a = 0; a < m; a++) dU[t * n + Su[a]] += totalU[(j * T + t) * m + a];
        for (let a = 0; a < star.m; a++) dU[t * n + star.Su[a]] -= star.totalU[(j * T + t) * star.m + a];
      }
      for (let t = 0; t < T; t++) for (let q = 0; q < n; q++) {
        const vx = dX[t * n + q] ** 2, vu = dU[t * n + q] ** 2;
        if (inX[q]) sub += vx; else comm += vx;
        if (inU[q]) sub += vu; else comm += vu;
      }
      for (let p = 0; p < n; p++) for (let q = 0; q < n; q++) {
        const v = dX[T * n + p] * P[p * n + q] * dX[T * n + q];
        if (inX[p] && inX[q]) sub += v; else comm += v;
      }
    }
  }
  return { ok: true, sub, comm, hat };
}

// Constants of Theorems 5.1-5.3 of the extended paper, estimated for one plant. The theorems only
// assert that such constants exist; here they are the tightest values for which the computed responses
// satisfy, for every range kappa, subsystem i and arrival time k,
//   Theorem 5.1: ||Phi_{t,k}||^2 + ||PhiHat_{t,k}||^2 <= C rho^|t-k|   (state and input blocks)
//   Theorem 5.2: sum_t ||Phi^kappa - Phi*||^2 <= D theta^kappa          (total response, one column)
// rho and theta are the decay rates of the worst case over windows of |t-k| and kappa; C and D are then
// the smallest constants that make the inequalities hold everywhere. rho0, C1, C2 and C3 follow the
// formulas of Theorem 5.3. The worst cases M[d] and G[kappa] are accumulated one range at a time, so a
// caller that already solves every range (the lab's worker) does not solve them twice.
export function boundEnvelope(plant, T) { return { M: zeros(T + 1), G: zeros(plant.diameter + 1) }; }
// Fold the columns of range kappa (predslsColumn for every subsystem) into the worst cases;
// starCols are the clairvoyant columns (range = diameter).
export function addToEnvelope(env, plant, T, kappa, cols, starCols) {
  const { n } = plant, { M, G } = env, dx = zeros((T + 1) * n), du = zeros(T * n);
  cols.forEach((c, i) => {
    const st = starCols[i], { s, m, Sx, Su, causalX, causalU, totalX, totalU } = c;
    for (let j = 0; j < T; j++) {
      const k = j + 1;
      for (let t = 0; t <= T; t++) {
        let v = 0;
        for (let a = 0; a < s; a++) { const cx = causalX[(j * (T + 1) + t) * s + a], hx = totalX[(j * (T + 1) + t) * s + a] - cx; v += cx * cx + hx * hx; }
        if (t < T) for (let a = 0; a < m; a++) { const cu = causalU[(j * T + t) * m + a], hu = totalU[(j * T + t) * m + a] - cu; v += cu * cu + hu * hu; }
        const d = Math.abs(t - k); if (v > M[d]) M[d] = v;
      }
      dx.fill(0); du.fill(0);
      for (let t = 0; t <= T; t++) {
        for (let a = 0; a < s; a++) dx[t * n + Sx[a]] += totalX[(j * (T + 1) + t) * s + a];
        for (let a = 0; a < st.s; a++) dx[t * n + st.Sx[a]] -= st.totalX[(j * (T + 1) + t) * st.s + a];
      }
      for (let t = 0; t < T; t++) {
        for (let a = 0; a < m; a++) du[t * n + Su[a]] += totalU[(j * T + t) * m + a];
        for (let a = 0; a < st.m; a++) du[t * n + st.Su[a]] -= st.totalU[(j * T + t) * st.m + a];
      }
      let g = 0; for (const v of dx) g += v * v; for (const v of du) g += v * v;
      if (g > G[kappa]) G[kappa] = g;
    }
  });
}
// The constants from the accumulated worst cases. Default windows: |t-k| from min(4, T/3) to min(12, T),
// kappa from min(3, diameter - 2) to min(12, diameter - 1).
export function constantsFromEnvelope(env, T, diameter, { rhoWindow, thetaWindow } = {}) {
  const { M, G } = env;
  rhoWindow = rhoWindow || [Math.min(4, Math.floor(T / 3)), Math.min(12, T)];
  thetaWindow = thetaWindow || [Math.max(1, Math.min(3, diameter - 2)), Math.min(12, diameter - 1)];
  const usable = ([d1, d2], arr) => d2 > d1 && arr[d1] > 0 && arr[d2] > 0;
  if (!usable(rhoWindow, M) || !usable(thetaWindow, G)) return { ok: false };
  const rate = (arr, [d1, d2]) => Math.pow(arr[d2] / arr[d1], 1 / (d2 - d1));
  const rho = rate(M, rhoWindow), theta = rate(G, thetaWindow);
  if (!(rho > 0 && rho < 1 && theta > 0 && theta < 1)) return { ok: false };
  let C = 0, D = 0;
  for (let d = 0; d <= T; d++) C = Math.max(C, M[d] / rho ** d);
  for (let kap = 1; kap < diameter; kap++) D = Math.max(D, G[kap] / theta ** kap);
  const rho0 = Math.max(Math.sqrt(rho), Math.sqrt(theta)), q = Math.max(rho ** 0.25, theta ** 0.25);
  const C1 = (C * (1 + rho) / (1 - rho)) ** 2;
  const C2 = 2 * Math.sqrt(C * D) * (1 + (1 + q) ** 2) / (1 - q) ** 2;
  const C3 = (C * (2 + rho) / (1 - rho)) ** 2;
  return { ok: true, rho, C, theta, D, rho0, C1, C2, C3, M: Array.from(M), G: Array.from(G) };
}
// All of the above for one plant, solving every range.
export function boundConstants(plant, P, T, windows = {}) {
  const { n, diameter } = plant, solve = k => Array.from({ length: n }, (_, i) => predslsColumn(plant, P, T, i, k));
  const starCols = solve(diameter), env = boundEnvelope(plant, T);
  for (let kap = 1; kap <= diameter; kap++) {
    const cols = kap === diameter ? starCols : solve(kap), bad = cols.findIndex(c => !c.ok);
    if (bad >= 0) return { ok: false, kappa: kap, node: bad };
    addToEnvelope(env, plant, T, kap, cols, starCols);
  }
  return constantsFromEnvelope(env, T, diameter, windows);
}

// Row-wise sparse form of a dense n x n matrix, for the banded truncated gains.
function sparseRows(M, n) {
  const rows = [];
  for (let a = 0; a < n; a++) { const idx = [], val = []; for (let b = 0; b < n; b++) if (M[a * n + b]) { idx.push(b); val.push(M[a * n + b]); } rows.push([Int32Array.from(idx), Float64Array.from(val)]); }
  return rows;
}
function spmv(rows, x, y) { for (let a = 0; a < rows.length; a++) { const [idx, val] = rows[a]; let s = 0; for (let k = 0; k < idx.length; k++) s += val[k] * x[idx[k]]; y[a] = s; } return y; }

// Closed-loop response of u_t = K x_t + sum_tau L_tau what_{t+tau} (L omitted for TC), K and L
// masked to kappa hops (kappa = null keeps the centralized gains).
// The response to a realized disturbance is time invariant, so one impulse response per node
// serves every column; only the forecast responses depend on the forecast time j.
export function truncatedSummary(plant, P, gains, T, kappa, predictive) {
  const { n, A, B } = plant, all = allIdx(n);
  const K = masked(gains.K, plant, kappa), Acl = add(A, mul(B, K, n, n, n));
  const Ks = sparseRows(K, n), Acls = sparseRows(Acl, n);
  // impulse responses: h[i][s] = state s steps after a unit disturbance enters node i
  const hx = [], hu = [];
  for (let i = 0; i < n; i++) {
    const X = zeros(T * n), U = zeros(T * n), x = zeros(n); x[i] = 1;
    for (let s = 0; s < T; s++) { X.set(x, s * n); const u = spmv(Ks, x, zeros(n)); U.set(u, s * n); x.set(spmv(Acls, x, zeros(n))); }
    hx.push(X); hu.push(U);
  }
  let tot = 0; const hat = zeros(n);
  const bOneX = zeros((T + 1) * n), bOneU = zeros(T * n), bAllX = zeros((T + 1) * n), bAllU = zeros(T * n);
  if (!predictive) {
    for (let i = 0; i < n; i++) for (let j = 0; j < T; j++) {
      const len = T - j - 1; // states x_{j+1..T}: s = 0..len, inputs u_{j+1..T-1}: s = 0..len-1
      for (let s = 0; s < len; s++) for (let a = 0; a < n; a++) tot += hx[i][s * n + a] ** 2 + hu[i][s * n + a] ** 2;
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) tot += hx[i][len * n + a] * P[a * n + b] * hx[i][len * n + b];
    }
    return { ok: true, tot, hat, biasOne: 0, biasAll: 0 };
  }
  const L = gains.L.map(M => masked(M, plant, kappa));
  const xs = zeros((T + 1) * n), us = zeros(T * n), ts = zeros((T + 1) * n), tu = zeros(T * n), x = zeros(n), y = zeros(n);
  for (let i = 0; i < n; i++) {
    const Li = L.map(M => Float64Array.from({ length: n }, (_, a) => M[a * n + i]));
    const BLi = Li.map(col => matvec(B, col, n, n));
    for (let j = 0; j < T; j++) {
      x.fill(0); xs.fill(0); us.fill(0);
      for (let t = 0; t < T; t++) {
        spmv(Ks, x, y); if (t <= j) { const c = Li[j - t]; for (let a = 0; a < n; a++) y[a] += c[a]; }
        us.set(y, t * n);
        spmv(Acls, x, y); if (t <= j) { const c = BLi[j - t]; for (let a = 0; a < n; a++) y[a] += c[a]; }
        x.set(y); xs.set(x, (t + 1) * n);
      }
      hat[i] += weightedNorm(xs, us, T, P, n, all, all);
      for (let k = 0; k < xs.length; k++) { bAllX[k] += xs[k]; if (i === 0) bOneX[k] += xs[k]; }
      for (let k = 0; k < us.length; k++) { bAllU[k] += us[k]; if (i === 0) bOneU[k] += us[k]; }
      // exact-forecast response = forecast response + shifted impulse response
      ts.set(xs); tu.set(us);
      for (let s = 0; j + 1 + s <= T; s++) for (let a = 0; a < n; a++) {
        ts[(j + 1 + s) * n + a] += hx[i][s * n + a];
        if (j + 1 + s < T) tu[(j + 1 + s) * n + a] += hu[i][s * n + a];
      }
      tot += weightedNorm(ts, tu, T, P, n, all, all);
    }
  }
  return { ok: true, tot, hat, biasOne: weightedNorm(bOneX, bOneU, T, P, n, all, all), biasAll: weightedNorm(bAllX, bAllU, T, P, n, all, all) };
}

// Expected cost for disturbances w_t^i ~ N(0, sigma2) and a forecast error of size err.
//   where: 'one' (node 1 only) or 'all';  kind: 'bias' (constant offset) or 'random' (independent, variance err^2)
export function expectedCost(summary, { sigma2, err, where, kind }) {
  let e = 0;
  if (err) {
    if (kind === 'bias') e = err * err * (where === 'one' ? summary.biasOne : summary.biasAll);
    else e = err * err * (where === 'one' ? summary.hat[0] : summary.hat.reduce((a, b) => a + b, 0));
  }
  return sigma2 * summary.tot + e;
}

// ---------- one sampled run ----------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function gaussianSampler(seed) {
  const rand = mulberry32(seed); let spare = null;
  return () => {
    if (spare !== null) { const v = spare; spare = null; return v; }
    let u = 0, v = 0; while (u === 0) u = rand(); v = rand();
    const r = Math.sqrt(-2 * Math.log(u)); spare = r * Math.sin(2 * Math.PI * v); return r * Math.cos(2 * Math.PI * v);
  };
}
// w and forecast error arrays: [t][node] flattened (T x n)
export function drawScenario(plant, T, { sigma2, err, where, kind }, seed) {
  const { n } = plant, g = gaussianSampler(seed), w = zeros(T * n), e = zeros(T * n), sd = Math.sqrt(sigma2);
  for (let k = 0; k < T * n; k++) w[k] = sd * g();
  for (let t = 0; t < T; t++) for (let i = 0; i < n; i++) {
    if (where === 'one' && i !== 0) continue;
    e[t * n + i] = kind === 'bias' ? err : err * g();
  }
  return { w, e };
}
// Simulate PredSLS from its response maps (x = (Phi + Phi_hat) w + Phi_hat (what - w)).
export function simulatePredsls(plant, P, T, summaryWithMaps, scen) {
  const { n } = plant, X = zeros((T + 1) * n), U = zeros(T * n);
  summaryWithMaps.maps.forEach((col, i) => {
    const { s, m, Sx, Su, causalX, causalU, totalX, totalU } = col;
    for (let j = 0; j < T; j++) {
      const w = scen.w[j * n + i], e = scen.e[j * n + i];
      for (let t = 0; t <= T; t++) for (let a = 0; a < s; a++) {
        const k = (j * (T + 1) + t) * s + a; X[t * n + Sx[a]] += totalX[k] * w + (totalX[k] - causalX[k]) * e;
      }
      for (let t = 0; t < T; t++) for (let a = 0; a < m; a++) {
        const k = (j * T + t) * m + a; U[t * n + Su[a]] += totalU[k] * w + (totalU[k] - causalU[k]) * e;
      }
    }
  });
  return { X, U, cost: weightedNorm(X, U, T, P, n, allIdx(n), allIdx(n)) };
}
// Simulate a (truncated) LQR controller directly in closed loop.
export function simulateTruncated(plant, P, gains, T, kappa, predictive, scen, exactForecast = false) {
  const { n, A, B } = plant, K = masked(gains.K, plant, kappa), L = predictive ? gains.L.map(M => masked(M, plant, kappa)) : null;
  const X = zeros((T + 1) * n), U = zeros(T * n); let x = zeros(n);
  const what = k => scen.w[k] + (exactForecast ? 0 : scen.e[k]);
  for (let t = 0; t < T; t++) {
    const u = matvec(K, x, n, n);
    if (predictive) for (let tau = 0; t + tau < T; tau++) { const Lt = L[tau]; for (let a = 0; a < n; a++) { let acc = 0; for (let b = 0; b < n; b++) acc += Lt[a * n + b] * what((t + tau) * n + b); u[a] += acc; } }
    U.set(u, t * n);
    const xn = add(matvec(A, x, n, n), matvec(B, u, n, n));
    for (let a = 0; a < n; a++) xn[a] += scen.w[t * n + a];
    x = xn; X.set(x, (t + 1) * n);
  }
  return { X, U, cost: weightedNorm(X, U, T, P, n, allIdx(n), allIdx(n)) };
}

// Spectral radius estimate (power iteration on A'A powers is unnecessary here; used for stability readouts).
export function spectralRadius(M, n, iters = 400) {
  let v = Float64Array.from({ length: n }, (_, k) => 1 + k / n), r = 0;
  // Gelfand estimate: |M^k v|^(1/k)
  let norm0 = Math.hypot(...v), logGrowth = 0;
  for (let k = 1; k <= iters; k++) {
    v = matvec(M, v, n, n); const nv = Math.hypot(...v);
    if (!nv) return 0;
    logGrowth += Math.log(nv / norm0); norm0 = 1; v = v.map(a => a / nv);
    r = Math.exp(logGrowth / k);
  }
  return r;
}

export const _internal = { mul, transpose, cholSolve, symEig };
