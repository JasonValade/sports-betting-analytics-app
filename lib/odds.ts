export function americanToDecimal(odds: number): number {
  if (odds > 0) {
    return 1 + odds / 100;
  }

  return 1 + 100 / Math.abs(odds);
}

export function calculateParlayPayout(stake: number, oddsList: number[]) {
  const totalDecimalOdds = oddsList
    .map(americanToDecimal)
    .reduce((total, odds) => total * odds, 1);

  const payout = stake * totalDecimalOdds;
  const profit = payout - stake;

  return {
    totalDecimalOdds,
    payout,
    profit,
  };
}