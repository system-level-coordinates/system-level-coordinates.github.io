// Computes, off the main thread, the Predict chapter's split of PredSLS's expected regret into the
// three terms of Remark 3 and the constants of the Theorem 5.3 bound, for the paper's Section 6 plant
// (chain of 16 subsystems, A = B with diagonal 1 and adjacent entries 0.5, Q = R = I).
// Message in:  { id, T }
// Messages out: { id, progress: [done, total] } ... then { id, result: { rows, constants, diameter } } or { id, error }
// rows[k]: { kappa, sub, comm, hat1 } per unit disturbance variance (sub, comm) and per unit
// forecast-error variance at subsystem 1 (hat1); see regretTerms and boundConstants in the engine.
import { makePlant, dare, predslsColumn, regretTerms, boundConstants } from './predsls-engine.mjs';

self.onmessage = ({ data }) => {
  const { id, T } = data;
  try {
    const plant = makePlant({ topology: 'chain', n: 16, coupling: 0.5, actuation: 'coupled' });
    const { P } = dare(plant), total = plant.diameter + 1;
    const starCols = Array.from({ length: plant.n }, (_, i) => predslsColumn(plant, P, T, i, plant.diameter));
    const rows = [];
    for (let kappa = 1; kappa <= plant.diameter; kappa++) {
      const r = regretTerms(plant, P, T, kappa, starCols);
      if (!r.ok) throw new Error(`range ${kappa} is not localizable at subsystem ${r.node + 1}`);
      rows.push({ kappa, sub: r.sub, comm: r.comm, hat1: r.hat[0] });
      self.postMessage({ id, progress: [kappa, total] });
    }
    const c = boundConstants(plant, P, T);
    if (!c.ok) throw new Error('the constants of the bound could not be estimated');
    self.postMessage({ id, progress: [total, total] });
    const constants = { rho: c.rho, C: c.C, theta: c.theta, D: c.D, rho0: c.rho0, C1: c.C1, C2: c.C2, C3: c.C3 };
    self.postMessage({ id, result: { rows, constants, diameter: plant.diameter } });
  } catch (error) {
    self.postMessage({ id, error: String(error && error.message || error) });
  }
};
