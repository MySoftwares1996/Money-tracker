/** The "Total" row of Gains and losses: the gains, the losses and the net of every category listed above it. rows: [{ profit, loss, gain }]. */
export function gainsTotal(rows = []) {
  let profit = 0; let loss = 0; let gain = 0;
  for (const r of rows) { profit += Number(r.profit) || 0; loss += Number(r.loss) || 0; gain += Number(r.gain) || 0; }
  return { profit, loss, gain };
}
