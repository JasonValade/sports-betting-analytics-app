import { NextResponse } from "next/server";

const API_KEY = process.env.ODDS_API_KEY;
const BOOKMAKERS = "betmgm,draftkings,fanduel";

export async function GET() {
  if (!API_KEY) {
    return NextResponse.json(
      { error: "Missing ODDS_API_KEY in .env.local" },
      { status: 500 }
    );
  }

  const sport = "basketball_nba";

  const url = new URL(
    `https://api.the-odds-api.com/v4/sports/${sport}/odds`
  );

url.searchParams.set("apiKey", API_KEY);
url.searchParams.set("regions", "us");
url.searchParams.set("bookmakers", BOOKMAKERS);
url.searchParams.set("markets", "h2h");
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