"use client";

import { useEffect, useMemo, useState } from "react";

import {
  analyzeBet,
  calculateParlayExpectedValue,
  calculateParlayPayout,
  calculateParlayProbability,
  formatMoney,
  formatPercent,
  hasConflictingLeg,
  recommendBets,
  type BetLeg,
  type RecommendedBet,
} from "../lib/bettingMath";

type Outcome = {
  name: string;
  price: number;
  point?: number;
  description?: string;
};

type Market = {
  key: string;
  outcomes: Outcome[];
};

type Bookmaker = {
  key: string;
  title: string;
  markets: Market[];
};

type Game = {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: Bookmaker[];
};

type ParlayLeg = {
  gameId: string;
  gameName: string;
  bookmaker: string;
  market: string;
  selection: string;
  odds: number;
};

const marketTabs = [
  { key: "h2h", label: "Moneyline" },
  { key: "spreads", label: "Spread" },
  { key: "totals", label: "Total" },

  // NBA player props
  { key: "player_points", label: "Points" },
  { key: "player_rebounds", label: "Rebounds" },
  { key: "player_assists", label: "Assists" },
  { key: "player_threes", label: "Threes" },
  { key: "player_blocks", label: "Blocks" },
  { key: "player_steals", label: "Steals" },
  { key: "player_turnovers", label: "Turnovers" },
  { key: "player_points_rebounds_assists", label: "Pts + Reb + Ast" },
  { key: "player_points_rebounds", label: "Pts + Reb" },
  { key: "player_points_assists", label: "Pts + Ast" },
  { key: "player_rebounds_assists", label: "Reb + Ast" },
];

function americanToDecimal(odds: number) {
  if (odds > 0) {
    return odds / 100 + 1;
  }

  return 100 / Math.abs(odds) + 1;
}

function decimalToAmerican(decimalOdds: number) {
  if (decimalOdds >= 2) {
    return Math.round((decimalOdds - 1) * 100);
  }

  return Math.round(-100 / (decimalOdds - 1));
}

function formatAmericanOdds(odds: number) {
  return odds > 0 ? `+${odds}` : `${odds}`;
}

function getMarketLabel(marketKey: string) {
  return marketTabs.find((market) => market.key === marketKey)?.label ?? marketKey;
}

function parlayLegToBetLeg(leg: ParlayLeg): BetLeg {
  return {
    id: `${leg.gameId}-${leg.market}-${leg.selection}-${leg.bookmaker}`,
    gameId: leg.gameId,
    sport: "basketball_nba",
    homeTeam: leg.gameName.split(" vs ")[1] ?? "",
    awayTeam: leg.gameName.split(" vs ")[0] ?? "",
    market: leg.market,
    selection: leg.selection,
    sportsbook: leg.bookmaker,
    odds: leg.odds,
  };
}

function betLegToParlayLeg(bet: BetLeg): ParlayLeg {
  return {
    gameId: bet.gameId,
    gameName: `${bet.awayTeam} vs ${bet.homeTeam}`,
    bookmaker: bet.sportsbook,
    market: bet.market,
    selection: bet.selection,
    odds: bet.odds,
  };
}

function outcomeToBetLeg({
  game,
  bookmaker,
  market,
  outcome,
}: {
  game: Game;
  bookmaker: Bookmaker;
  market: Market;
  outcome: Outcome;
}): BetLeg | null {
  const price = Number(outcome.price);

  if (!price || Number.isNaN(price)) return null;

  const pointText = outcome.point !== undefined ? ` ${outcome.point}` : "";
  const propDescription = outcome.description ?? "";

  const selectionText = propDescription
    ? `${propDescription}: ${outcome.name}${pointText}`
    : `${outcome.name}${pointText}`;

  return {
    id: `${game.id}-${bookmaker.key}-${market.key}-${selectionText}`,
    gameId: game.id,
    sport: game.sport_key,
    homeTeam: game.home_team,
    awayTeam: game.away_team,
    market: getMarketLabel(market.key),
    selection: selectionText,
    sportsbook: bookmaker.title,
    odds: price,
  };
}

export default function Home() {
  const [games, setGames] = useState<Game[]>([]);
  const [parlayLegs, setParlayLegs] = useState<ParlayLeg[]>([]);
  const [wagerAmount, setWagerAmount] = useState<number>(10);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<"games" | "recommendations">(
    "games"
  );

  const [expandedGameId, setExpandedGameId] = useState<string | null>(null);
  const [selectedMarkets, setSelectedMarkets] = useState<Record<string, string>>(
    {}
  );
  const [gameDetails, setGameDetails] = useState<Record<string, Game>>({});
  const [loadingDetails, setLoadingDetails] = useState<string | null>(null);

  useEffect(() => {
    async function loadOdds() {
      try {
        const res = await fetch("/api/odds");
        const data = await res.json();

        if (!res.ok) {
          console.error("Failed to load odds:", data);
          return;
        }

        setGames(data);
      } catch (error) {
        console.error("Failed to load odds:", error);
      } finally {
        setLoading(false);
      }
    }

    loadOdds();
  }, []);

  const parlayDecimalOdds = useMemo(() => {
    if (parlayLegs.length === 0) return 0;

    return parlayLegs.reduce((total, leg) => {
      return total * americanToDecimal(leg.odds);
    }, 1);
  }, [parlayLegs]);

  const parlayAmericanOdds = useMemo(() => {
    if (parlayDecimalOdds === 0) return 0;
    return decimalToAmerican(parlayDecimalOdds);
  }, [parlayDecimalOdds]);

  const totalPayout = useMemo(() => {
    if (parlayLegs.length === 0) return 0;

    return calculateParlayPayout(
      parlayLegs.map(parlayLegToBetLeg),
      wagerAmount
    );
  }, [parlayLegs, wagerAmount]);

  const profit = totalPayout - wagerAmount;

  const analyzedParlayLegs = useMemo(() => {
    return parlayLegs.map((leg) => analyzeBet(parlayLegToBetLeg(leg), 0.03));
  }, [parlayLegs]);

  const parlayModelProbability = useMemo(() => {
    if (analyzedParlayLegs.length === 0) return 0;

    return calculateParlayProbability(analyzedParlayLegs);
  }, [analyzedParlayLegs]);

  const parlayExpectedValue = useMemo(() => {
    if (analyzedParlayLegs.length === 0) return 0;

    return calculateParlayExpectedValue(analyzedParlayLegs, wagerAmount);
  }, [analyzedParlayLegs, wagerAmount]);

  function addLeg(leg: ParlayLeg) {
    const alreadyAdded = parlayLegs.some(
      (existingLeg) =>
        existingLeg.gameId === leg.gameId &&
        existingLeg.market === leg.market &&
        existingLeg.selection === leg.selection
    );

    if (alreadyAdded) return;

    const existingBetLegs = parlayLegs.map(parlayLegToBetLeg);
    const newBetLeg = parlayLegToBetLeg(leg);

    if (hasConflictingLeg(existingBetLegs, newBetLeg)) {
      alert("This pick conflicts with another leg already in your parlay.");
      return;
    }

    setParlayLegs((currentLegs) => [...currentLegs, leg]);
  }

  function deleteLeg(indexToDelete: number) {
    setParlayLegs((currentLegs) =>
      currentLegs.filter((_, index) => index !== indexToDelete)
    );
  }

  async function toggleGameDetails(game: Game) {
    if (expandedGameId === game.id) {
      setExpandedGameId(null);
      return;
    }

    setExpandedGameId(game.id);

    setSelectedMarkets((current) => ({
      ...current,
      [game.id]: current[game.id] ?? "h2h",
    }));

    if (gameDetails[game.id]) {
      return;
    }

    try {
      setLoadingDetails(game.id);

      const res = await fetch(
        `/api/game-odds?sportKey=${game.sport_key}&eventId=${game.id}`
      );

      const data = await res.json();

      if (!res.ok) {
        console.error("Failed to load game details:", data);
        return;
      }

      setGameDetails((current) => ({
        ...current,
        [game.id]: data,
      }));
    } catch (error) {
      console.error("Failed to load game details:", error);
    } finally {
      setLoadingDetails(null);
    }
  }

  function changeSelectedMarket(gameId: string, marketKey: string) {
    setSelectedMarkets((current) => ({
      ...current,
      [gameId]: marketKey,
    }));
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-gray-950 p-6 text-white">
        <p className="text-lg">Loading odds...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-950 p-6 text-white">
      <div className="mx-auto max-w-7xl">
        <h1 className="mb-6 text-3xl font-bold">Parlay Builder</h1>

        <div className="mb-6 flex gap-2">
          <button
            onClick={() => setActiveTab("games")}
            className={`rounded-lg border px-4 py-2 ${
              activeTab === "games"
                ? "border-blue-500 bg-blue-600 text-white"
                : "border-gray-700 bg-gray-900 text-gray-300"
            }`}
          >
            Games
          </button>

          <button
            onClick={() => setActiveTab("recommendations")}
            className={`rounded-lg border px-4 py-2 ${
              activeTab === "recommendations"
                ? "border-blue-500 bg-blue-600 text-white"
                : "border-gray-700 bg-gray-900 text-gray-300"
            }`}
          >
            Recommendations
          </button>
        </div>

        <p className="mb-8 text-gray-400">
          Add legs from games, open more markets, and calculate your estimated
          payout.
        </p>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="space-y-4 lg:col-span-2">
            {activeTab === "recommendations" ? (
              <RecommendationsTab games={games} addLeg={addLeg} />
            ) : (
              <>
                <h2 className="text-2xl font-bold">Available Games</h2>

                {games.length === 0 && (
                  <div className="rounded-xl border border-gray-800 bg-gray-900 p-5">
                    <p>No games found.</p>
                  </div>
                )}

                {games.map((game) => {
                  const mainBookmaker = game.bookmakers?.[0];
                  const h2hMarket = mainBookmaker?.markets?.find(
                    (market) => market.key === "h2h"
                  );

                  const selectedMarket = selectedMarkets[game.id] ?? "h2h";
                  const detailedGame = gameDetails[game.id];

                  const selectedMarketGroups =
                    detailedGame?.bookmakers?.flatMap((bookmaker) =>
                      bookmaker.markets
                        ?.filter((market) => market.key === selectedMarket)
                        .map((market) => ({
                          bookmaker,
                          market,
                        }))
                    ) ?? [];

                  return (
                    <div
                      key={game.id}
                      className="rounded-xl border border-gray-800 bg-gray-900 p-5"
                    >
                      <div className="mb-4">
                        <p className="text-sm text-gray-400">
                          {game.sport_title}
                        </p>
                        <h3 className="text-xl font-semibold">
                          {game.away_team} vs {game.home_team}
                        </h3>
                        <p className="text-sm text-gray-500">
                          {new Date(game.commence_time).toLocaleString()}
                        </p>
                      </div>

                      {!mainBookmaker || !h2hMarket ? (
                        <p className="text-gray-400">
                          No moneyline odds available.
                        </p>
                      ) : (
                        <div>
                          <p className="mb-2 text-sm text-gray-400">
                            Book: {mainBookmaker.title}
                          </p>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            {h2hMarket.outcomes.map((outcome) => (
                              <button
                                key={outcome.name}
                                onClick={() =>
                                  addLeg({
                                    gameId: game.id,
                                    gameName: `${game.away_team} vs ${game.home_team}`,
                                    bookmaker: mainBookmaker.title,
                                    market: "Moneyline",
                                    selection: outcome.name,
                                    odds: outcome.price,
                                  })
                                }
                                className="rounded-lg border border-gray-700 bg-gray-800 p-4 text-left transition hover:bg-gray-700"
                              >
                                <p className="font-semibold">{outcome.name}</p>
                                <p className="text-2xl font-bold">
                                  {formatAmericanOdds(outcome.price)}
                                </p>
                                <p className="text-sm text-gray-400">Add leg</p>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <button
                        onClick={() => toggleGameDetails(game)}
                        className="mt-4 rounded-lg bg-blue-600 px-4 py-2 font-semibold transition hover:bg-blue-700"
                      >
                        {expandedGameId === game.id ? "Hide" : "More"}
                      </button>

                      {expandedGameId === game.id && (
                        <div className="mt-5 rounded-xl border border-gray-700 bg-gray-950 p-4">
                          {loadingDetails === game.id ? (
                            <p className="text-gray-400">
                              Loading more markets...
                            </p>
                          ) : (
                            <>
                              <div className="mb-4 flex flex-wrap gap-2">
                                {marketTabs.map((market) => (
                                  <button
                                    key={market.key}
                                    onClick={() =>
                                      changeSelectedMarket(game.id, market.key)
                                    }
                                    className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                                      selectedMarket === market.key
                                        ? "bg-blue-600 text-white"
                                        : "bg-gray-800 text-gray-300 hover:bg-gray-700"
                                    }`}
                                  >
                                    {market.label}
                                  </button>
                                ))}
                              </div>

                              {!detailedGame ? (
                                <p className="text-gray-400">
                                  No detailed odds loaded for this game.
                                </p>
                              ) : selectedMarketGroups.length === 0 ? (
                                <p className="text-gray-400">
                                  {getMarketLabel(selectedMarket)} is not
                                  available for this game.
                                </p>
                              ) : (
                                <div className="space-y-5">
                                  {selectedMarketGroups.map(
                                    ({ bookmaker, market }) => (
                                      <div key={`${bookmaker.key}-${market.key}`}>
                                        <h4 className="mb-2 font-bold">
                                          {bookmaker.title}
                                        </h4>

                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                          {market.outcomes.map(
                                            (outcome, index) => {
                                              const pointText =
                                                outcome.point !== undefined
                                                  ? ` ${outcome.point}`
                                                  : "";

                                              const propDescription =
                                                outcome.description ?? "";

                                              const selectionText =
                                                propDescription
                                                  ? `${propDescription}: ${outcome.name}${pointText}`
                                                  : `${outcome.name}${pointText}`;

                                              return (
                                                <button
                                                  key={`${outcome.name}-${outcome.description}-${outcome.point}-${index}`}
                                                  onClick={() =>
                                                    addLeg({
                                                      gameId: game.id,
                                                      gameName: `${game.away_team} vs ${game.home_team}`,
                                                      bookmaker:
                                                        bookmaker.title,
                                                      market: getMarketLabel(
                                                        market.key
                                                      ),
                                                      selection: selectionText,
                                                      odds: outcome.price,
                                                    })
                                                  }
                                                  className="rounded-lg border border-gray-700 bg-gray-800 p-4 text-left transition hover:bg-gray-700"
                                                >
                                                  {propDescription && (
                                                    <p className="text-sm text-gray-400">
                                                      {propDescription}
                                                    </p>
                                                  )}

                                                  <p className="font-semibold">
                                                    {outcome.name}
                                                    {pointText}
                                                  </p>

                                                  <p className="text-2xl font-bold">
                                                    {formatAmericanOdds(
                                                      outcome.price
                                                    )}
                                                  </p>

                                                  <p className="text-sm text-gray-400">
                                                    Add leg
                                                  </p>
                                                </button>
                                              );
                                            }
                                          )}
                                        </div>
                                      </div>
                                    )
                                  )}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </section>

          <aside className="lg:col-span-1">
            <div className="sticky top-6 rounded-xl border border-gray-800 bg-gray-900 p-5">
              <h2 className="mb-4 text-2xl font-bold">Current Parlay</h2>

              {parlayLegs.length === 0 ? (
                <p className="mb-5 text-gray-400">
                  No legs added yet. Click odds to build your parlay.
                </p>
              ) : (
                <div className="mb-5 space-y-3">
                  {parlayLegs.map((leg, index) => (
                    <div
                      key={`${leg.gameId}-${leg.selection}-${index}`}
                      className="rounded-lg border border-gray-700 bg-gray-800 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold">{leg.selection}</p>
                          <p className="text-sm text-gray-400">
                            {leg.gameName}
                          </p>
                          <p className="text-sm text-gray-400">{leg.market}</p>
                          <p className="text-sm text-gray-500">
                            {leg.bookmaker}
                          </p>
                          <p className="mt-1 text-lg font-bold">
                            {formatAmericanOdds(leg.odds)}
                          </p>
                        </div>

                        <button
                          onClick={() => deleteLeg(index)}
                          className="rounded-md bg-red-600 px-3 py-1 text-sm font-semibold transition hover:bg-red-700"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-4 border-t border-gray-800 pt-4">
                <div>
                  <label className="mb-1 block text-sm text-gray-400">
                    Wager Amount
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={wagerAmount}
                    onChange={(event) =>
                      setWagerAmount(Number(event.target.value))
                    }
                    className="w-full rounded-lg border border-gray-700 bg-gray-950 px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </div>

                <div className="space-y-2 rounded-lg bg-gray-950 p-4">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Legs</span>
                    <span className="font-semibold">{parlayLegs.length}</span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-gray-400">Parlay Odds</span>
                    <span className="font-semibold">
                      {parlayLegs.length === 0
                        ? "-"
                        : formatAmericanOdds(parlayAmericanOdds)}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-gray-400">Model Win Chance</span>
                    <span className="font-semibold">
                      {parlayLegs.length === 0
                        ? "-"
                        : formatPercent(parlayModelProbability)}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-gray-400">Expected Value</span>
                    <span
                      className={`font-semibold ${
                        parlayExpectedValue > 0
                          ? "text-green-400"
                          : "text-red-400"
                      }`}
                    >
                      {parlayLegs.length === 0
                        ? "-"
                        : formatMoney(parlayExpectedValue)}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-gray-400">Estimated Profit</span>
                    <span className="font-semibold">
                      ${profit > 0 ? profit.toFixed(2) : "0.00"}
                    </span>
                  </div>

                  <div className="flex justify-between border-t border-gray-800 pt-2 text-xl">
                    <span className="font-bold">Total Payout</span>
                    <span className="font-bold">
                      ${totalPayout > 0 ? totalPayout.toFixed(2) : "0.00"}
                    </span>
                  </div>
                </div>

                <button
                  onClick={() => setParlayLegs([])}
                  className="w-full rounded-lg bg-gray-800 px-4 py-3 font-semibold transition hover:bg-gray-700"
                >
                  Clear Parlay
                </button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

function getRecommendedStraights(games: Game[]) {
  const availableBets: BetLeg[] = [];

  for (const game of games) {
    for (const bookmaker of game.bookmakers ?? []) {
      for (const market of bookmaker.markets ?? []) {
        for (const outcome of market.outcomes ?? []) {
          const bet = outcomeToBetLeg({
            game,
            bookmaker,
            market,
            outcome,
          });

          if (!bet) continue;

          // Avoid very heavy favorites and very long-shot picks for now.
          if (bet.odds < -220 || bet.odds > 220) continue;

          availableBets.push(bet);
        }
      }
    }
  }

  return recommendBets(availableBets, 0.03).slice(0, 10);
}

function legsConflict(legA: ParlayLeg, legB: ParlayLeg) {
  const sameGame = legA.gameId === legB.gameId;
  const sameMarket = legA.market === legB.market;

  if (!sameGame) return false;

  // Never allow both sides of the same moneyline.
  if (sameMarket && legA.market === "Moneyline") {
    return true;
  }

  // Avoid multiple picks from the same exact market in one game.
  // This blocks things like both sides of a spread or both sides of a total.
  if (sameMarket) {
    return true;
  }

  return false;
}

function canAddLegToParlay(currentLegs: ParlayLeg[], newLeg: ParlayLeg) {
  return !currentLegs.some((existingLeg) => legsConflict(existingLeg, newLeg));
}

function buildValidParlay(straights: RecommendedBet[], targetLegCount: number) {
  const parlay: RecommendedBet[] = [];

  for (const pick of straights) {
    if (parlay.length >= targetLegCount) break;

    const currentParlayLegs = parlay.map(betLegToParlayLeg);
    const nextParlayLeg = betLegToParlayLeg(pick);

    if (canAddLegToParlay(currentParlayLegs, nextParlayLeg)) {
      parlay.push(pick);
    }
  }

  return parlay.length === targetLegCount ? parlay : null;
}

function getRecommendedParlays(straights: RecommendedBet[]) {
  const parlays = [];

  const twoLegParlay = buildValidParlay(straights, 2);

  if (twoLegParlay) {
    parlays.push({
      id: "parlay-2-leg-safe",
      title: "2-Leg Safer Parlay",
      legs: twoLegParlay,
      reason:
        "Uses two positive-EV picks while avoiding conflicting legs from the same game.",
    });
  }

  const threeLegParlay = buildValidParlay(straights, 3);

  if (threeLegParlay) {
    parlays.push({
      id: "parlay-3-leg-value",
      title: "3-Leg Value Parlay",
      legs: threeLegParlay,
      reason:
        "Adds more payout upside using positive-EV picks while avoiding impossible same-game conflicts.",
    });
  }

  return parlays;
}

function RecommendationsTab({
  games,
  addLeg,
}: {
  games: Game[];
  addLeg: (leg: ParlayLeg) => void;
}) {
  const straights = getRecommendedStraights(games);
  const parlays = getRecommendedParlays(straights);

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-3 text-2xl font-bold">Recommended Parlays</h2>

        {parlays.length === 0 && (
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-5">
            <p className="text-gray-400">
              Not enough good picks available to build a recommended parlay.
            </p>
          </div>
        )}

        <div className="grid gap-4">
          {parlays.map((parlay) => {
            const parlayProbability = calculateParlayProbability(parlay.legs);
            const parlayPayout = calculateParlayPayout(parlay.legs, 10);
            const parlayEV = calculateParlayExpectedValue(parlay.legs, 10);

            return (
              <div
                key={parlay.id}
                className="rounded-xl border border-gray-800 bg-gray-900 p-5"
              >
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-lg font-semibold">{parlay.title}</h3>
                  <span className="text-sm text-gray-400">
                    {parlay.legs.length} legs
                  </span>
                </div>

                <p className="mb-3 text-sm text-gray-400">{parlay.reason}</p>

                <div className="mb-4 grid grid-cols-1 gap-2 rounded-lg bg-gray-950 p-3 text-sm sm:grid-cols-3">
                  <div>
                    <p className="text-gray-500">Win Chance</p>
                    <p className="font-semibold">
                      {formatPercent(parlayProbability)}
                    </p>
                  </div>

                  <div>
                    <p className="text-gray-500">$10 Payout</p>
                    <p className="font-semibold">
                      {formatMoney(parlayPayout)}
                    </p>
                  </div>

                  <div>
                    <p className="text-gray-500">EV</p>
                    <p
                      className={`font-semibold ${
                        parlayEV > 0 ? "text-green-400" : "text-red-400"
                      }`}
                    >
                      {formatMoney(parlayEV)}
                    </p>
                  </div>
                </div>

                <div className="mb-4 space-y-2">
                  {parlay.legs.map((leg, index) => (
                    <div
                      key={`${leg.gameId}-${leg.selection}-${index}`}
                      className="rounded-lg border border-gray-700 bg-gray-800 p-3 text-sm"
                    >
                      <div className="font-semibold">{leg.selection}</div>
                      <div className="text-gray-400">
                        {leg.awayTeam} vs {leg.homeTeam}
                      </div>
                      <div className="text-gray-300">
                        {leg.market} · {leg.sportsbook} ·{" "}
                        {formatAmericanOdds(leg.odds)}
                      </div>
                      <div className="mt-1 text-gray-500">
                        Model: {formatPercent(leg.modelProbability)} · EV:{" "}
                        {formatPercent(leg.expectedValue)} · {leg.grade}
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => {
                    parlay.legs.forEach((leg) =>
                      addLeg(betLegToParlayLeg(leg))
                    );
                  }}
                  className="w-full rounded-lg bg-blue-600 py-3 font-semibold text-white transition hover:bg-blue-700"
                >
                  Add Parlay
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-2xl font-bold">Recommended Straights</h2>

        {straights.length === 0 && (
          <div className="rounded-xl border border-gray-800 bg-gray-900 p-5">
            <p className="text-gray-400">
              No straight recommendations available right now.
            </p>
          </div>
        )}

        <div className="grid gap-4">
          {straights.map((pick, index) => (
            <div
              key={`${pick.gameId}-${pick.selection}-${index}`}
              className="rounded-xl border border-gray-800 bg-gray-900 p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{pick.selection}</h3>

                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${
                        pick.grade === "Strong Value"
                          ? "bg-green-600 text-white"
                          : pick.grade === "Good Value"
                          ? "bg-blue-600 text-white"
                          : "bg-gray-700 text-gray-200"
                      }`}
                    >
                      {pick.grade}
                    </span>
                  </div>

                  <p className="text-sm text-gray-400">
                    {pick.awayTeam} vs {pick.homeTeam}
                  </p>

                  <p className="mt-1 text-sm text-gray-300">
                    {pick.market} · {pick.sportsbook} ·{" "}
                    {formatAmericanOdds(pick.odds)}
                  </p>

                  <div className="mt-3 grid grid-cols-1 gap-2 text-sm text-gray-400 sm:grid-cols-3">
                    <p>Book: {formatPercent(pick.impliedProbability)}</p>
                    <p>Model: {formatPercent(pick.modelProbability)}</p>
                    <p>EV: {formatPercent(pick.expectedValue)}</p>
                  </div>
                </div>

                <button
                  onClick={() => addLeg(betLegToParlayLeg(pick))}
                  className="whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white transition hover:bg-blue-700"
                >
                  Add
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}