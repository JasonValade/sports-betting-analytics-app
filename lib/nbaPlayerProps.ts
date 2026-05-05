export type PlayerPropMarket =
  | "points"
  | "rebounds"
  | "assists"
  | "points_rebounds_assists"
  | "threes"
  | "steals"
  | "blocks"
  | "turnovers";

export type PropSide = "over" | "under";

export type SportsbookPropLine = {
  sportsbook: string;
  market: PlayerPropMarket;
  line: number;
  overOdds: number;
  underOdds: number;
};

export type NBAPlayerPropInput = {
  playerName: string;
  teamName: string;
  opponentTeamName: string;
  market: PlayerPropMarket;

  sportsbookLines: SportsbookPropLine[];

  // Player baseline stats
  seasonAverage: number;
  last5Average: number;
  last10Average: number;

  // Opportunity
  projectedMinutes: number;
  seasonMinutesAverage: number;
  usageRate: number;
  seasonUsageRate: number;

  // Matchup/context
  teamPace: number;
  opponentPace: number;
  opponentDefensiveRating: number;

  // How opponent performs against this stat type.
  // Example: opponent allows a lot of rebounds to centers, or lots of assists to guards.
  opponentPropAllowedAverage: number;
  leagueAveragePropAllowed: number;

  // Rest/schedule
  daysRest: number;
  isBackToBack: boolean;

  // Injury/role context
  hasMajorTeammateOut: boolean;
  expectedRoleBoost: number; 
  // Example:
  // 0 = no change
  // 0.05 = small boost
  // 0.1 = meaningful boost
  // -0.05 = role reduction
};

export type PlayerPropModelResult = {
  playerName: string;
  market: PlayerPropMarket;
  projectedValue: number;
  bestLine: number | null;
  recommendedSide: PropSide | "none";
  modelProbability: number | null;
  bestOdds: number | null;
  impliedProbability: number | null;
  edge: number | null;
  expectedValue: number | null;
  grade: PropGrade;
  breakdown: {
    baselineProjection: number;
    recentFormAdjustment: number;
    minutesAdjustment: number;
    usageAdjustment: number;
    paceAdjustment: number;
    matchupAdjustment: number;
    restAdjustment: number;
    roleAdjustment: number;
  };
};

export type PropGrade =
  | "Strong Value"
  | "Good Value"
  | "Slight Value"
  | "Avoid";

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

function gradeProp(edge: number | null, expectedValue: number | null): PropGrade {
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

function calculateBaselineProjection(input: NBAPlayerPropInput): number {
  return (
    input.seasonAverage * 0.45 +
    input.last10Average * 0.3 +
    input.last5Average * 0.25
  );
}

function calculateMinutesAdjustment(input: NBAPlayerPropInput): number {
  if (input.seasonMinutesAverage <= 0) return 1;

  return clamp(
    input.projectedMinutes / input.seasonMinutesAverage,
    0.75,
    1.25
  );
}

function calculateUsageAdjustment(input: NBAPlayerPropInput): number {
  if (input.seasonUsageRate <= 0) return 1;

  return clamp(
    input.usageRate / input.seasonUsageRate,
    0.85,
    1.2
  );
}

function calculatePaceAdjustment(input: NBAPlayerPropInput): number {
  const averageGamePace = (input.teamPace + input.opponentPace) / 2;

  return clamp(averageGamePace / 100, 0.9, 1.1);
}

function calculateMatchupAdjustment(input: NBAPlayerPropInput): number {
  if (input.leagueAveragePropAllowed <= 0) return 1;

  return clamp(
    input.opponentPropAllowedAverage / input.leagueAveragePropAllowed,
    0.85,
    1.15
  );
}

function calculateRestAdjustment(input: NBAPlayerPropInput): number {
  let adjustment = 1;

  if (input.daysRest >= 2) {
    adjustment += 0.025;
  }

  if (input.isBackToBack) {
    adjustment -= 0.05;
  }

  return clamp(adjustment, 0.9, 1.05);
}

function calculateRoleAdjustment(input: NBAPlayerPropInput): number {
  let adjustment = 1 + input.expectedRoleBoost;

  if (input.hasMajorTeammateOut) {
    adjustment += 0.05;
  }

  return clamp(adjustment, 0.85, 1.2);
}

function getBestOverLine(lines: SportsbookPropLine[]) {
  if (lines.length === 0) return null;

  return lines.reduce((best, current) => {
    const currentValue = current.line;
    const bestValue = best.line;

    if (currentValue < bestValue) return current;
    if (currentValue === bestValue && current.overOdds > best.overOdds) {
      return current;
    }

    return best;
  });
}

function getBestUnderLine(lines: SportsbookPropLine[]) {
  if (lines.length === 0) return null;

  return lines.reduce((best, current) => {
    const currentValue = current.line;
    const bestValue = best.line;

    if (currentValue > bestValue) return current;
    if (currentValue === bestValue && current.underOdds > best.underOdds) {
      return current;
    }

    return best;
  });
}

function estimateProbabilityFromProjection(
  projectedValue: number,
  line: number,
  market: PlayerPropMarket,
  side: PropSide
): number {
  const difference = projectedValue - line;

  const volatilityByMarket: Record<PlayerPropMarket, number> = {
    points: 5.5,
    rebounds: 3.5,
    assists: 3.2,
    points_rebounds_assists: 7.5,
    threes: 1.7,
    steals: 1.1,
    blocks: 1.1,
    turnovers: 1.8,
  };

  const volatility = volatilityByMarket[market];

  const overProbability = sigmoid(difference / volatility);

  if (side === "over") {
    return overProbability;
  }

  return 1 - overProbability;
}

export function calculateNBAPlayerPropModel(
  input: NBAPlayerPropInput
): PlayerPropModelResult {
  const relevantLines = input.sportsbookLines.filter(
    (line) => line.market === input.market
  );

  const baselineProjection = calculateBaselineProjection(input);

  const recentFormAdjustment =
    baselineProjection === 0
      ? 1
      : clamp(
          (input.last5Average * 0.6 + input.last10Average * 0.4) /
            baselineProjection,
          0.85,
          1.15
        );

  const minutesAdjustment = calculateMinutesAdjustment(input);
  const usageAdjustment = calculateUsageAdjustment(input);
  const paceAdjustment = calculatePaceAdjustment(input);
  const matchupAdjustment = calculateMatchupAdjustment(input);
  const restAdjustment = calculateRestAdjustment(input);
  const roleAdjustment = calculateRoleAdjustment(input);

  const projectedValue =
    baselineProjection *
    recentFormAdjustment *
    minutesAdjustment *
    usageAdjustment *
    paceAdjustment *
    matchupAdjustment *
    restAdjustment *
    roleAdjustment;

  const bestOver = getBestOverLine(relevantLines);
  const bestUnder = getBestUnderLine(relevantLines);

  if (!bestOver || !bestUnder) {
    return {
      playerName: input.playerName,
      market: input.market,
      projectedValue,
      bestLine: null,
      recommendedSide: "none",
      modelProbability: null,
      bestOdds: null,
      impliedProbability: null,
      edge: null,
      expectedValue: null,
      grade: "Avoid",
      breakdown: {
        baselineProjection,
        recentFormAdjustment,
        minutesAdjustment,
        usageAdjustment,
        paceAdjustment,
        matchupAdjustment,
        restAdjustment,
        roleAdjustment,
      },
    };
  }

  const overProbability = estimateProbabilityFromProjection(
    projectedValue,
    bestOver.line,
    input.market,
    "over"
  );

  const underProbability = estimateProbabilityFromProjection(
    projectedValue,
    bestUnder.line,
    input.market,
    "under"
  );

  const overImpliedProbability = americanToImpliedProbability(bestOver.overOdds);
  const underImpliedProbability = americanToImpliedProbability(bestUnder.underOdds);

  const overEdge = overProbability - overImpliedProbability;
  const underEdge = underProbability - underImpliedProbability;

  const overExpectedValue = calculateExpectedValue(
    overProbability,
    bestOver.overOdds
  );

  const underExpectedValue = calculateExpectedValue(
    underProbability,
    bestUnder.underOdds
  );

  let recommendedSide: PropSide | "none" = "none";
  let modelProbability: number | null = null;
  let bestOdds: number | null = null;
  let impliedProbability: number | null = null;
  let edge: number | null = null;
  let expectedValue: number | null = null;
  let bestLine: number | null = null;

  if (overExpectedValue > underExpectedValue && overExpectedValue > 0) {
    recommendedSide = "over";
    modelProbability = overProbability;
    bestOdds = bestOver.overOdds;
    impliedProbability = overImpliedProbability;
    edge = overEdge;
    expectedValue = overExpectedValue;
    bestLine = bestOver.line;
  }

  if (underExpectedValue > overExpectedValue && underExpectedValue > 0) {
    recommendedSide = "under";
    modelProbability = underProbability;
    bestOdds = bestUnder.underOdds;
    impliedProbability = underImpliedProbability;
    edge = underEdge;
    expectedValue = underExpectedValue;
    bestLine = bestUnder.line;
  }

  const grade = gradeProp(edge, expectedValue);

  if (grade === "Avoid") {
    recommendedSide = "none";
  }

  return {
    playerName: input.playerName,
    market: input.market,
    projectedValue,
    bestLine,
    recommendedSide,
    modelProbability,
    bestOdds,
    impliedProbability,
    edge,
    expectedValue,
    grade,
    breakdown: {
      baselineProjection,
      recentFormAdjustment,
      minutesAdjustment,
      usageAdjustment,
      paceAdjustment,
      matchupAdjustment,
      restAdjustment,
      roleAdjustment,
    },
  };
}