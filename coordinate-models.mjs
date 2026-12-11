// Zero initial state; w[t] enters x[t+1] = x[t] + u[t] + w[t].
export function directResponse(k, w) {
  const x = Array(w.length).fill(0), u = Array(w.length).fill(0);
  for (let t = 0; t < w.length; t++) {
    u[t] = k * x[t];
    if (t + 1 < w.length) x[t + 1] = x[t] + u[t] + w[t];
  }
  return {x, u};
}

export function youlaResponse(q, a, w) {
  // Y(w)=z^-1 w; s=Q Y(w); B reconstructs both trajectories.
  const x = [], u = [], s = [];
  for (let t = 0; t < w.length; t++) {
    const delayedW = w[t - 1] ?? 0, delayedS = s[t - 1] ?? 0;
    s[t] = q * delayedW + a * delayedS;
    x[t] = delayedW - delayedS;
    u[t] = -delayedW - s[t] + delayedS;
  }
  return {x, u};
}

export function slsController(c, d) {
  // Coefficients in ascending powers of z^-1, after canceling one delay.
  return {numerator:[c-1,d-c,-d],denominator:[1,c,d]};
}

export function slsResponse(c, d, w) {
  // Q=[Phi_x;Phi_u], Y=I, B duplicates x as the measured output y.
  const x = [], u = [];
  for (let t = 0; t < w.length; t++) {
    const w1=w[t-1]??0, w2=w[t-2]??0, w3=w[t-3]??0;
    x[t]=w1+c*w2+d*w3;
    u[t]=(c-1)*w1+(d-c)*w2-d*w3;
  }
  return {x,u};
}
