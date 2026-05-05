import {
  americanToImpliedProbability,
  MoneylineModelInput,
  PlayerPropModelInput,
  PropSide,
  PropType,
} from "./bettingMath";

export function createMockMoneylineModelInput(
  odds: number
): MoneylineModelInput {
  const marketProbability = americanToImpliedProbability(odds);

  return {
    availablePlayerAdjustedNetRating: randomScore(),
    venueAdjustedNetRating: randomScore(),
    restAdvantage: randomScore(),
    efgMatchupScore: randomScore(),
    tovMatchupScore: randomScore(),
    freeThrowPressureScore: randomScore(),
    marketNoVigProbability: marketProbability,
  };
}

export function createMockPlayerPropModelInput(params: {
  odds: number;
  propType: PropType;
  side: PropSide;
  line: number;
}): PlayerPropModelInput {
  const marketProbability = americanToImpliedProbability(params.odds);

  const projectedStat =
    params.side === "over"
      ? params.line * randomBetween(0.95, 1.18)
      : params.line * randomBetween(0.82, 1.05);

  return {
    propType: params.propType,
    side: params.side,
    projectedStat,
    line: params.line,
    recentFormScore: randomScore(),
    seasonAverageScore: randomScore(),
    minutesScore: randomScore(),
    usageScore: randomScore(),
    opponentMatchupScore: randomScore(),
    paceScore: randomScore(),
    injuryRoleScore: randomScore(),
    marketNoVigProbability: marketProbability,
  };
}

function randomScore(): number {
  return randomBetween(-0.75, 0.75);
}

function randomBetween(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}