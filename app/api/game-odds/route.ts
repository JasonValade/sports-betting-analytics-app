import { NextResponse } from "next/server";

const API_KEY = process.env.ODDS_API_KEY;
const BOOKMAKERS = "betmgm,draftkings,fanduel";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const sportKey = searchParams.get("sportKey");
  const eventId = searchParams.get("eventId");

  if (!sportKey || !eventId) {
    return NextResponse.json(
      { error: "Missing sportKey or eventId" },
      { status: 400 }
    );
  }

  if (!API_KEY) {
    return NextResponse.json(
      { error: "Missing ODDS_API_KEY in .env.local" },
      { status: 500 }
    );
  }

  const markets = [
  "h2h",
  "spreads",
  "totals",

  // NBA player props
  "player_points",
  "player_rebounds",
  "player_assists",
  "player_threes",
  "player_blocks",
  "player_steals",
  "player_turnovers",
  "player_points_rebounds_assists",
  "player_points_rebounds",
  "player_points_assists",
  "player_rebounds_assists",
].join(",");

  const url = new URL(
    `https://api.the-odds-api.com/v4/sports/${sportKey}/events/${eventId}/odds`
  );

  url.searchParams.set("apiKey", API_KEY);
url.searchParams.set("regions", "us");
url.searchParams.set("bookmakers", BOOKMAKERS);
url.searchParams.set("markets", markets);
url.searchParams.set("oddsFormat", "american");

  const response = await fetch(url.toString(), {
    cache: "no-store",
  });

  const data = await response.json();

  if (!response.ok) {
    return NextResponse.json(data, { status: response.status });
  }

  return NextResponse.json(data);
}