import {
  americanToImpliedProbability,
  clampProbability,
  type BetLeg,
} from "./bettingMath";

export type TeamStats = {
  team: string;
  winPct: number;
  pointsPerGame: number;
  pointsAllowedPerGame: number;
  last10WinPct: number;
  homeWinPct: number;
  awayWinPct: number;
};

export type ModelInput = {
  bet: BetLeg;
  homeStats?: TeamStats;
  awayStats?: TeamStats;
};

/**
 * First real model.
 *
 * This estimates the chance that a bet wins.
 * Right now, it only really works for Moneyline-style team picks.
 */
export function estimateBetProbability({
  bet,
  homeStats,
  awayStats,
}: ModelInput): number {
  const impliedProbability = americanToImpliedProbability(bet.odds);

  if (!homeStats || !awayStats) {
    return clampProbability(impliedProbability);
  }

  const selectedTeamStats =
    bet.selection === bet.homeTeam ? homeStats : awayStats;

  const opponentStats =
    bet.selection === bet.homeTeam ? awayStats : homeStats;

  let adjustment = 0;

  const winPctEdge = selectedTeamStats.winPct - opponentStats.winPct;
  const recentFormEdge =
    selectedTeamStats.last10WinPct - opponentStats.last10WinPct;
  const scoringEdge =
    selectedTeamStats.pointsPerGame - opponentStats.pointsAllowedPerGame;

  adjustment += winPctEdge * 0.08;
  adjustment += recentFormEdge * 0.05;
  adjustment += scoringEdge * 0.002;

  if (bet.selection === bet.homeTeam) {
    adjustment += 0.025;
  }

  return clampProbability(impliedProbability + adjustment);
}