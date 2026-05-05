export type BetGrade =
  | "Strong Value"
  | "Good Value"
  | "Slight Value"
  | "Avoid";

export type BetMarket =
  | "moneyline"
  | "player_prop"
  | string;

export type PropType =
  | "points"
  | "rebounds"
  | "assists";

export type PropSide =
  | "over"
  | "under";

export type MoneylineModelInput = {
  availablePlayerAdjustedNetRating: number;
  venueAdjustedNetRating: number;
  restAdvantage: number;
  efgMatchupScore: number;
  tovMatchupScore: number;
  freeThrowPressureScore: number;
  marketNoVigProbability: number;
};

export type PlayerPropModelInput = {
  propType: PropType;
  side: PropSide;
  projectedStat: number;
  line: number;

  recentFormScore: number;
  seasonAverageScore: number;
  minutesScore: number;
  usageScore: number;
  opponentMatchupScore: number;
  paceScore: number;
  injuryRoleScore: number;

  marketNoVigProbability?: number;
};

export type BetLeg = {
  id: string;
  gameId: string;
  sport: string;
  homeTeam: string;
  awayTeam: string;
  market: BetMarket;
  selection: string;
  sportsbook: string;
  odds: number;

  /**
   * Optional fields used for player props.
   * These will not exist on normal moneyline bets.
   */
  playerName?: string;
  propType?: PropType;
  line?: number;
  side?: PropSide;

  /**
   * Optional model inputs.
   * Moneyline bets should use moneylineModelInput.
   * Player props should use playerPropModelInput.
   */
  moneylineModelInput?: MoneylineModelInput;
  playerPropModelInput?: PlayerPropModelInput;
};

export type RecommendedBet = BetLeg & {
  decimalOdds: number;
  impliedProbability: number;
  modelProbability: number;
  edge: number;
  expectedValue: number;
  grade: BetGrade;
};

export type ParlayCandidate = {
  id: string;
  sportsbook: string;
  legs: RecommendedBet[];
  decimalOdds: number;
  americanOdds: number;
  modelProbability: number;
  expectedValue: number;
  payout: number;
  profit: number;
};

export function americanToDecimalOdds(odds: number): number {
  if (odds === 0) {
    throw new Error("American odds cannot be 0.");
  }

  if (odds > 0) {
    return odds / 100 + 1;
  }

  return 100 / Math.abs(odds) + 1;
}

export function americanToImpliedProbability(odds: number): number {
  if (odds === 0) {
    throw new Error("American odds cannot be 0.");
  }

  if (odds > 0) {
    return 100 / (odds + 100);
  }

  return Math.abs(odds) / (Math.abs(odds) + 100);
}

export function decimalToAmericanOdds(decimalOdds: number): number {
  if (decimalOdds <= 1) {
    throw new Error("Decimal odds must be greater than 1.");
  }

  if (decimalOdds >= 2) {
    return Math.round((decimalOdds - 1) * 100);
  }

  return Math.round(-100 / (decimalOdds - 1));
}

export function calculateExpectedValue(
  americanOdds: number,
  modelProbability: number
): number {
  const decimalOdds = americanToDecimalOdds(americanOdds);

  return modelProbability * decimalOdds - 1;
}

export function clampProbability(probability: number): number {
  return Math.min(Math.max(probability, 0.01), 0.99);
}

/**
 * Converts a model score into a probability from 0 to 1.
 */
function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

/**
 * Moneyline model.
 *
 * Priority list:
 * 1. Available-player adjusted net rating
 * 2. Home/away venue-adjusted net rating
 * 3. Rest and back-to-back situation
 * 4. eFG% matchup adjusted by pace
 * 5. TOV% matchup adjusted by opponent defense and pace
 * 6. Free throw pressure adjusted by pace
 * 7. Market no-vig probability blend
 */
export function calculateMoneylineModelProbability(
  input: MoneylineModelInput
): number {
  const modelScore =
    input.availablePlayerAdjustedNetRating * 0.25 +
    input.venueAdjustedNetRating * 0.18 +
    input.restAdvantage * 0.12 +
    input.efgMatchupScore * 0.13 +
    input.tovMatchupScore * 0.1 +
    input.freeThrowPressureScore * 0.07;

  const statsProbability = sigmoid(modelScore);

  const blendedProbability =
    statsProbability * 0.65 + input.marketNoVigProbability * 0.35;

  return clampProbability(blendedProbability);
}

/**
 * Player prop model.
 *
 * Opponent matchup is intentionally weighted heavily because that was one
 * of the main rules you wanted for points, rebounds, and assists.
 */
export function calculatePlayerPropModelProbability(
  input: PlayerPropModelInput
): number {
  const weights = getPlayerPropWeights(input.propType);

  const rawStatEdge =
    (input.projectedStat - input.line) / Math.max(input.line, 1);

  const statEdge =
    input.side === "over" ? rawStatEdge : rawStatEdge * -1;

  const modelScore =
    statEdge * 1.2 +
    input.recentFormScore * weights.recentForm +
    input.seasonAverageScore * weights.seasonAverage +
    input.minutesScore * weights.minutes +
    input.usageScore * weights.usage +
    input.opponentMatchupScore * weights.opponentMatchup +
    input.paceScore * weights.pace +
    input.injuryRoleScore * weights.injuryRole;

  const statsProbability = sigmoid(modelScore);

  if (input.marketNoVigProbability !== undefined) {
    return clampProbability(
      statsProbability * 0.7 + input.marketNoVigProbability * 0.3
    );
  }

  return clampProbability(statsProbability);
}

function getPlayerPropWeights(propType: PropType): {
  recentForm: number;
  seasonAverage: number;
  minutes: number;
  usage: number;
  opponentMatchup: number;
  pace: number;
  injuryRole: number;
} {
  if (propType === "points") {
    return {
      recentForm: 0.15,
      seasonAverage: 0.12,
      minutes: 0.15,
      usage: 0.18,
      opponentMatchup: 0.25,
      pace: 0.07,
      injuryRole: 0.08,
    };
  }

  if (propType === "rebounds") {
    return {
      recentForm: 0.14,
      seasonAverage: 0.14,
      minutes: 0.16,
      usage: 0.06,
      opponentMatchup: 0.3,
      pace: 0.08,
      injuryRole: 0.12,
    };
  }

  return {
    recentForm: 0.14,
    seasonAverage: 0.13,
    minutes: 0.15,
    usage: 0.14,
    opponentMatchup: 0.28,
    pace: 0.06,
    injuryRole: 0.1,
  };
}

/**
 * Starter model fallback.
 *
 * This is used only if a bet does not have moneylineModelInput
 * or playerPropModelInput yet.
 */
export function estimateModelProbability(
  impliedProbability: number,
  edgeAdjustment = 0
): number {
  return clampProbability(impliedProbability + edgeAdjustment);
}

export function getBetGrade(
  expectedValue: number,
  edge = 0
): BetGrade {
  if (edge >= 0.08 && expectedValue >= 0.08) return "Strong Value";
  if (edge >= 0.05 && expectedValue >= 0.05) return "Good Value";
  if (edge >= 0.02 && expectedValue > 0) return "Slight Value";

  return "Avoid";
}

export function analyzeBet(
  bet: BetLeg,
  edgeAdjustment = 0
): RecommendedBet {
  const decimalOdds = americanToDecimalOdds(bet.odds);
  const impliedProbability = americanToImpliedProbability(bet.odds);

  let modelProbability: number;

  if (bet.market === "moneyline" && bet.moneylineModelInput) {
    modelProbability = calculateMoneylineModelProbability(
      bet.moneylineModelInput
    );
  } else if (bet.market === "player_prop" && bet.playerPropModelInput) {
    modelProbability = calculatePlayerPropModelProbability(
      bet.playerPropModelInput
    );
  } else {
    modelProbability = estimateModelProbability(
      impliedProbability,
      edgeAdjustment
    );
  }

  const edge = modelProbability - impliedProbability;
  const expectedValue = calculateExpectedValue(bet.odds, modelProbability);
  const grade = getBetGrade(expectedValue, edge);

  return {
    ...bet,
    decimalOdds,
    impliedProbability,
    modelProbability,
    edge,
    expectedValue,
    grade,
  };
}

export function recommendBets(
  bets: BetLeg[],
  edgeAdjustment = 0.03
): RecommendedBet[] {
  return bets
    .map((bet) => analyzeBet(bet, edgeAdjustment))
    .filter((bet) => bet.grade !== "Avoid")
    .sort((a, b) => b.expectedValue - a.expectedValue);
}

export function scoreAllBets(
  bets: BetLeg[],
  edgeAdjustment = 0.03
): RecommendedBet[] {
  return bets
    .map((bet) => analyzeBet(bet, edgeAdjustment))
    .sort((a, b) => b.expectedValue - a.expectedValue);
}

export function calculateParlayProbability(
  legs: RecommendedBet[]
): number {
  return legs.reduce((total, leg) => {
    return total * leg.modelProbability;
  }, 1);
}

export function calculateParlayDecimalOdds(
  legs: BetLeg[]
): number {
  return legs.reduce((total, leg) => {
    return total * americanToDecimalOdds(leg.odds);
  }, 1);
}

export function calculateParlayPayout(
  legs: BetLeg[],
  wagerAmount: number
): number {
  return calculateParlayDecimalOdds(legs) * wagerAmount;
}

export function calculateParlayProfit(
  legs: BetLeg[],
  wagerAmount: number
): number {
  return calculateParlayPayout(legs, wagerAmount) - wagerAmount;
}

export function calculateParlayExpectedValue(
  legs: RecommendedBet[],
  wagerAmount: number
): number {
  const winProbability = calculateParlayProbability(legs);
  const payout = calculateParlayPayout(legs, wagerAmount);

  const profitIfWin = payout - wagerAmount;
  const lossIfLose = wagerAmount;

  return winProbability * profitIfWin - (1 - winProbability) * lossIfLose;
}

/**
 * Prevent impossible parlays.
 *
 * Blocks:
 * - Opposite moneylines from the same game
 * - Opposite sides of the same player prop
 * - Same prop duplicated across books
 * - Mixing sportsbooks in one parlay
 */
export function hasConflictingLeg(
  existingLegs: BetLeg[],
  newLeg: BetLeg
): boolean {
  return existingLegs.some((leg) => {
    const sameGame = leg.gameId === newLeg.gameId;
    const sameMarket = leg.market === newLeg.market;
    const differentSelection = leg.selection !== newLeg.selection;

    if (leg.id === newLeg.id) {
      return true;
    }

    /**
     * Real-life rule:
     * Do not build a parlay using multiple sportsbooks.
     */
    if (leg.sportsbook !== newLeg.sportsbook) {
      return true;
    }

    /**
     * Example:
     * Celtics ML + Knicks ML
     */
    if (
      sameGame &&
      leg.market === "moneyline" &&
      newLeg.market === "moneyline" &&
      differentSelection
    ) {
      return true;
    }

    /**
     * Example:
     * Jayson Tatum over 27.5 points +
     * Jayson Tatum under 27.5 points
     */
    if (
      sameGame &&
      leg.market === "player_prop" &&
      newLeg.market === "player_prop" &&
      leg.playerName &&
      newLeg.playerName &&
      leg.playerName === newLeg.playerName &&
      leg.propType === newLeg.propType &&
      leg.side !== newLeg.side
    ) {
      return true;
    }

    /**
     * Example:
     * Same player, same prop, same line from multiple books.
     */
    if (
      sameGame &&
      leg.market === "player_prop" &&
      newLeg.market === "player_prop" &&
      leg.playerName &&
      newLeg.playerName &&
      leg.playerName === newLeg.playerName &&
      leg.propType === newLeg.propType &&
      leg.line === newLeg.line
    ) {
      return true;
    }

    /**
     * General fallback:
     * Same game, same market, different selection.
     */
    return sameGame && sameMarket && differentSelection;
  });
}

export function buildParlayCandidates(
  bets: RecommendedBet[],
  wagerAmount: number,
  maxLegs = 3
): ParlayCandidate[] {
  const usableBets = bets.filter((bet) => {
    return bet.grade === "Strong Value" || bet.grade === "Good Value";
  });

  const parlays: ParlayCandidate[] = [];

  for (let i = 0; i < usableBets.length; i++) {
    const legs: RecommendedBet[] = [usableBets[i]];

    for (let j = 0; j < usableBets.length; j++) {
      if (i === j) continue;
      if (legs.length >= maxLegs) break;

      const candidate = usableBets[j];

      if (!hasConflictingLeg(legs, candidate)) {
        legs.push(candidate);
      }
    }

    if (legs.length >= 2) {
      parlays.push(createParlayCandidate(legs, wagerAmount));
    }
  }

  return removeDuplicateParlays(parlays)
    .filter((parlay) => parlay.expectedValue > 0)
    .sort((a, b) => b.expectedValue - a.expectedValue);
}

function createParlayCandidate(
  legs: RecommendedBet[],
  wagerAmount: number
): ParlayCandidate {
  const decimalOdds = calculateParlayDecimalOdds(legs);
  const americanOdds = decimalToAmericanOdds(decimalOdds);
  const modelProbability = calculateParlayProbability(legs);
  const expectedValue = modelProbability * decimalOdds - 1;
  const payout = decimalOdds * wagerAmount;
  const profit = payout - wagerAmount;

  return {
    id: legs
      .map((leg) => leg.id)
      .sort()
      .join("__"),
    sportsbook: legs[0].sportsbook,
    legs,
    decimalOdds,
    americanOdds,
    modelProbability,
    expectedValue,
    payout,
    profit,
  };
}

function removeDuplicateParlays(
  parlays: ParlayCandidate[]
): ParlayCandidate[] {
  const seen = new Set<string>();

  return parlays.filter((parlay) => {
    const key = parlay.legs
      .map((leg) => leg.id)
      .sort()
      .join("__");

    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function formatMoney(value: number): string {
  return `$${value.toFixed(2)}`;
}