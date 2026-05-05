export type TeamSide = "home" | "away";

export type MoneylineOdds = {
  sportsbook: string;
  homeOdds: number;
  awayOdds: number;
};

export type NBATeamModelInput = {
  teamName: string;
  side: TeamSide;

  // Priority 1: net rating adjusted for injuries / available players
  availablePlayerAdjustedNetRating: number;

  // Priority 2: venue strength
  homeNetRating: number;
  awayNetRating: number;

  // Priority 3: rest / back-to-back
  daysRest: number;
  isBackToBack: boolean;

  // Priority 4: shooting efficiency
  efgPercentage: number;
  opponentEfgAllowed: number;

  // Pace
  pace: number;
  opponentPace: number;

  // Priority 5: turnovers
  turnoverPercentage: number;
  opponentDefensiveRating: number;

  // Priority 6: free throws
  freeThrowRate: number;
};

export type NBAGameModelInput = {
  homeTeam: NBATeamModelInput;
  awayTeam: NBATeamModelInput;
  odds: MoneylineOdds[];
};

export type TeamModelBreakdown = {
  teamName: string;
  rawScore: number;
  modelProbability: number;
  averageMarketProbability: number | null;
  bestOdds: number | null;
  impliedProbability: number | null;
  edge: number | null;
  expectedValue: number | null;
  grade: BetGrade;
  factors: {
    availableNetRating: number;
    venueNetRating: number;
    rest: number;
    efg: number;
    turnover: number;
    freeThrow: number;
    market: number;
  };
};

export type MoneylineModelResult = {
  home: TeamModelBreakdown;
  away: TeamModelBreakdown;
  recommendedSide: "home" | "away" | "none";
};

export type BetGrade =
  | "Strong Value"
  | "Good Value"
  | "Slight Value"
  | "Avoid";

const WEIGHTS = {
  availableNetRating: 0.3,
  venueNetRating: 0.18,
  rest: 0.1,
  efg: 0.14,
  turnover: 0.1,
  freeThrow: 0.08,
  market: 0.1,
};

export function americanToDecimalOdds(odds: number): number {
  if (odds > 0) {
    return odds / 100 + 1;
  }

  return 100 / Math.abs(odds) + 1;
}

export function americanToImpliedProbability(odds: number): number {
  if (odds > 0) {
    return 100 / (odds + 100);
  }

  return Math.abs(odds) / (Math.abs(odds) + 100);
}

export function calculateExpectedValue(
  modelProbability: number,
  americanOdds: number
): number {
  const decimalOdds = americanToDecimalOdds(americanOdds);

  return modelProbability * (decimalOdds - 1) - (1 - modelProbability);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function getBestOdds(odds: number[]): number | null {
  if (odds.length === 0) return null;

  return odds.reduce((best, current) => {
    const bestDecimal = americanToDecimalOdds(best);
    const currentDecimal = americanToDecimalOdds(current);

    return currentDecimal > bestDecimal ? current : best;
  });
}

function getNoVigProbabilities(homeOdds: number, awayOdds: number) {
  const homeImplied = americanToImpliedProbability(homeOdds);
  const awayImplied = americanToImpliedProbability(awayOdds);

  const total = homeImplied + awayImplied;

  return {
    home: homeImplied / total,
    away: awayImplied / total,
  };
}

function calculateAverageNoVigMarketProbabilities(odds: MoneylineOdds[]) {
  const homeProbabilities: number[] = [];
  const awayProbabilities: number[] = [];

  odds.forEach((book) => {
    const noVig = getNoVigProbabilities(book.homeOdds, book.awayOdds);

    homeProbabilities.push(noVig.home);
    awayProbabilities.push(noVig.away);
  });

  return {
    home: average(homeProbabilities),
    away: average(awayProbabilities),
  };
}

function calculatePaceAdjustment(team: NBATeamModelInput): number {
  const averageGamePace = (team.pace + team.opponentPace) / 2;

  // NBA pace is usually around the high 90s to low 100s.
  // This keeps the pace adjustment from becoming too extreme.
  return clamp(averageGamePace / 100, 0.9, 1.1);
}

function calculateTeamFactorScores(
  team: NBATeamModelInput,
  opponent: NBATeamModelInput,
  marketProbability: number | null
) {
  const paceAdjustment = calculatePaceAdjustment(team);

  const venueNetRating =
    team.side === "home" ? team.homeNetRating : team.awayNetRating;

  const restScore =
    team.daysRest * 0.35 -
    (team.isBackToBack ? 1.25 : 0) -
    (opponent.daysRest - team.daysRest) * 0.15;

  const efgScore =
    ((team.efgPercentage - opponent.opponentEfgAllowed) * 100) *
    paceAdjustment;

  const turnoverScore =
    (opponent.turnoverPercentage - team.turnoverPercentage) *
    (opponent.opponentDefensiveRating / 115) *
    paceAdjustment;

  const freeThrowScore = team.freeThrowRate * 10 * paceAdjustment;

  // Market probability gets centered around 50%.
  // A team with 60% no-vig market probability gets +1.
  // A team with 40% gets -1.
  const marketScore =
    marketProbability === null ? 0 : (marketProbability - 0.5) * 10;

  return {
    availableNetRating: team.availablePlayerAdjustedNetRating,
    venueNetRating,
    rest: restScore,
    efg: efgScore,
    turnover: turnoverScore,
    freeThrow: freeThrowScore,
    market: marketScore,
  };
}

function calculateRawScore(factors: TeamModelBreakdown["factors"]): number {
  return (
    factors.availableNetRating * WEIGHTS.availableNetRating +
    factors.venueNetRating * WEIGHTS.venueNetRating +
    factors.rest * WEIGHTS.rest +
    factors.efg * WEIGHTS.efg +
    factors.turnover * WEIGHTS.turnover +
    factors.freeThrow * WEIGHTS.freeThrow +
    factors.market * WEIGHTS.market
  );
}

function gradeBet(edge: number | null, expectedValue: number | null): BetGrade {
  if (edge === null || expectedValue === null) return "Avoid";

  if (edge >= 0.08 && expectedValue >= 0.08) {
    return "Strong Value";
  }

  if (edge >= 0.05 && expectedValue >= 0.04) {
    return "Good Value";
  }

  if (edge >= 0.025 && expectedValue > 0) {
    return "Slight Value";
  }

  return "Avoid";
}

export function calculateNBAMoneylineModel(
  game: NBAGameModelInput
): MoneylineModelResult {
  const marketProbabilities = calculateAverageNoVigMarketProbabilities(
    game.odds
  );

  const homeFactors = calculateTeamFactorScores(
    game.homeTeam,
    game.awayTeam,
    marketProbabilities.home
  );

  const awayFactors = calculateTeamFactorScores(
    game.awayTeam,
    game.homeTeam,
    marketProbabilities.away
  );

  const homeRawScore = calculateRawScore(homeFactors);
  const awayRawScore = calculateRawScore(awayFactors);

  const scoreDifference = homeRawScore - awayRawScore;

  // Dividing by 6 keeps probabilities realistic instead of always becoming 90%+.
  const homeModelProbability = sigmoid(scoreDifference / 6);
  const awayModelProbability = 1 - homeModelProbability;

  const homeOddsList = game.odds.map((book) => book.homeOdds);
  const awayOddsList = game.odds.map((book) => book.awayOdds);

  const bestHomeOdds = getBestOdds(homeOddsList);
  const bestAwayOdds = getBestOdds(awayOddsList);

  const homeImpliedProbability =
    bestHomeOdds === null ? null : americanToImpliedProbability(bestHomeOdds);

  const awayImpliedProbability =
    bestAwayOdds === null ? null : americanToImpliedProbability(bestAwayOdds);

  const homeEdge =
    homeImpliedProbability === null
      ? null
      : homeModelProbability - homeImpliedProbability;

  const awayEdge =
    awayImpliedProbability === null
      ? null
      : awayModelProbability - awayImpliedProbability;

  const homeExpectedValue =
    bestHomeOdds === null
      ? null
      : calculateExpectedValue(homeModelProbability, bestHomeOdds);

  const awayExpectedValue =
    bestAwayOdds === null
      ? null
      : calculateExpectedValue(awayModelProbability, bestAwayOdds);

  const homeGrade = gradeBet(homeEdge, homeExpectedValue);
  const awayGrade = gradeBet(awayEdge, awayExpectedValue);

  let recommendedSide: MoneylineModelResult["recommendedSide"] = "none";

  if (
    homeExpectedValue !== null &&
    awayExpectedValue !== null &&
    homeGrade !== "Avoid" &&
    homeExpectedValue > awayExpectedValue
  ) {
    recommendedSide = "home";
  }

  if (
    homeExpectedValue !== null &&
    awayExpectedValue !== null &&
    awayGrade !== "Avoid" &&
    awayExpectedValue > homeExpectedValue
  ) {
    recommendedSide = "away";
  }

  return {
    home: {
      teamName: game.homeTeam.teamName,
      rawScore: homeRawScore,
      modelProbability: homeModelProbability,
      averageMarketProbability: marketProbabilities.home,
      bestOdds: bestHomeOdds,
      impliedProbability: homeImpliedProbability,
      edge: homeEdge,
      expectedValue: homeExpectedValue,
      grade: homeGrade,
      factors: homeFactors,
    },
    away: {
      teamName: game.awayTeam.teamName,
      rawScore: awayRawScore,
      modelProbability: awayModelProbability,
      averageMarketProbability: marketProbabilities.away,
      bestOdds: bestAwayOdds,
      impliedProbability: awayImpliedProbability,
      edge: awayEdge,
      expectedValue: awayExpectedValue,
      grade: awayGrade,
      factors: awayFactors,
    },
    recommendedSide,
  };
}