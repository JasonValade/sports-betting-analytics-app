export type ParlayLeg = {
  gameId: string;
  gameName: string;
  bookmaker: string;
  market: string;
  selection: string;
  odds: number;
};

export function impliedProbability(odds: number) {
  if (odds > 0) {
    return 100 / (odds + 100);
  }

  return Math.abs(odds) / (Math.abs(odds) + 100);
}

export function scorePick(leg: ParlayLeg) {
  let score = 0;

  const implied = impliedProbability(leg.odds);

  if (leg.odds >= -150 && leg.odds <= 120) {
    score += 5;
  }

  if (leg.odds < -200) {
    score -= 4;
  }

  if (leg.odds > 250) {
    score -= 4;
  }

  if (implied >= 0.45 && implied <= 0.65) {
    score += 2;
  }

  if (leg.market === "Spread") {
    score += 3;
  }

  if (leg.market === "Total") {
    score += 2;
  }

  if (leg.market === "Moneyline") {
    score += 1;
  }

  return score;
}

export function legsConflict(legA: ParlayLeg, legB: ParlayLeg) {
  if (legA.gameId !== legB.gameId) return false;

  if (legA.market === "Moneyline" && legB.market === "Moneyline") {
    return true;
  }

  if (legA.market === legB.market) {
    return true;
  }

  return false;
}

export function canAddLegToParlay(currentLegs: ParlayLeg[], newLeg: ParlayLeg) {
  return !currentLegs.some((existingLeg) => legsConflict(existingLeg, newLeg));
}

export function buildValidParlay(straights: ParlayLeg[], targetLegCount: number) {
  const parlay: ParlayLeg[] = [];

  for (const pick of straights) {
    if (parlay.length >= targetLegCount) break;

    if (canAddLegToParlay(parlay, pick)) {
      parlay.push(pick);
    }
  }

  return parlay.length === targetLegCount ? parlay : null;
}