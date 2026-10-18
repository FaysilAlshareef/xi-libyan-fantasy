/**
 * Starter data transcribed from the league's own graphics (Round 06 results, Round 07 schedule,
 * standings). Managers are only known for MID and ARS — the rest are filled in by the admin.
 */
// AFC Wimbledon is not on the PL badge CDN; Wikipedia's 2020 crest.
const WIM_CREST = "https://upload.wikimedia.org/wikipedia/en/thumb/1/1b/AFC_Wimbledon_%282020%29_logo.svg/250px-AFC_Wimbledon_%282020%29_logo.svg.png";
const crest = (code: number) => `https://resources.premierleague.com/premierleague/badges/100/t${code}.png`;

// code, English, Arabic, PL crest code or a full image URL for clubs the PL CDN lacks (null = none)
type T = [string, string, string, number | string | null];

const PRIMARY_A: T[] = [
  ["BIR", "Birmingham City", "برمنغهام سيتي", 41], ["WAT", "Watford", "واتفورد", 57], ["SHU", "Sheffield United", "شيفيلد يونايتد", 49],
  ["WOL", "Wolves", "وولفرهامبتون", 39], ["PLY", "Plymouth Argyle", "بليموث أرغايل", 76], ["BRC", "Bristol City", "بريستول سيتي", 113],
  ["BOL", "Bolton Wanderers", "بولتون واندررز", 30], ["POR", "Portsmouth", "بورتسموث", 47], ["LEY", "Leyton Orient", "ليتون أورينت", 85],
  ["MCI", "Manchester City", "مانشستر سيتي", 43], ["CRY", "Crystal Palace", "كريستال بالاس", 31], ["REX", "Wrexham", "ريكسهام", 109],
  ["DER", "Derby County", "ديربي كاونتي", 24], ["EVE", "Everton", "إيفرتون", 11], ["SWA", "Swansea City", "سوانزي سيتي", 80],
  ["IPS", "Ipswich Town", "إبسويتش تاون", 40],
];
const PRIMARY_B: T[] = [
  ["CHE", "Chelsea", "تشيلسي", 8], ["LUT", "Luton Town", "لوتون تاون", 102], ["ARS", "Arsenal", "ارسنال", 3],
  ["BOU", "Bournemouth", "بورنموث", 91], ["QPR", "Queens Park Rangers", "كوينز بارك رينجرز", 52], ["STO", "Stoke City", "ستوك سيتي", 110],
  ["WBA", "West Bromwich Albion", "وست بروميتش ألبيون", 35], ["BRE", "Brentford", "برينتفورد", 94], ["BUR", "Burnley", "بيرنلي", 90],
  ["NFO", "Nottingham Forest", "نوتنغهام فورست", 17], ["AVL", "Aston Villa", "أستون فيلا", 7], ["HUL", "Hull City", "هال سيتي", 88],
  ["WIG", "Wigan Athletic", "ويغان أتلتيك", 111], ["MID", "Middlesbrough", "ميدلزبرة", 25], ["SOU", "Southampton", "ساوثهامبتون", 20],
  ["LIN", "Lincoln City", "لينكولن سيتي", 83],
];
const SECONDARY_A: T[] = [
  ["WHU", "West Ham United", "وست هام يونايتد", 21], ["MAN", "Manchester United", "مانشستر يونايتد", 1], ["SHW", "Sheffield Wednesday", "شيفيلد وينزداي", 19],
  ["OXU", "Oxford United", "أكسفورد يونايتد", 106], ["REA", "Reading", "ريدينغ", 108], ["NOR", "Norwich City", "نوريتش سيتي", 45],
  ["BLK", "Blackpool", "بلاكبول", 92], ["BAR", "Barnsley", "بارنسلي", 37], ["TOT", "Tottenham Hotspur", "توتنهام هوتسبير", 6],
  ["BHA", "Brighton", "برايتون", 36], ["HUD", "Huddersfield Town", "هدرسفيلد تاون", 38], ["CAR", "Cardiff City", "كارديف سيتي", 97],
];
const SECONDARY_B: T[] = [
  ["FUL", "Fulham", "فولهام", 54], ["COV", "Coventry City", "كوفنتري سيتي", 9], ["BRV", "Bristol Rovers", "بريستول روفرز", 96],
  ["MIL", "Millwall", "ميلوول", 103], ["PRS", "Preston North End", "بريستون نورث إند", 107], ["LEI", "Leicester City", "ليستر سيتي", 13],
  ["LEE", "Leeds United", "ليدز يونايتد", 2], ["LIV", "Liverpool", "ليفربول", 14], ["WIM", "AFC Wimbledon", "إيه إف سي ويمبلدون", WIM_CREST],
  ["SUN", "Sunderland", "سندرلاند", 56], ["CHA", "Charlton Athletic", "تشارلتون أثلتيك", 33], ["CAM", "Cambridge United", "كامبريدج يونايتد", 101],
];

const KNOWN_MANAGERS: Record<string, [string, string, string]> = {
  MID: ["2843791", "358665", "2775488"],
  ARS: ["2901969", "2894627", "3027644"],
};

export function teamsTemplateRows(): (string | null)[][] {
  const rows: (string | null)[][] = [];
  const add = (list: T[], comp: string, group: string) => {
    for (const [code, en, ar, c] of list) {
      const m = KNOWN_MANAGERS[code] ?? ["", "", ""];
      rows.push([code, en, ar, typeof c === "string" ? c : c ? crest(c) : "", comp, group, ...m]);
    }
  };
  add(PRIMARY_A, "primary-league", "A");
  add(PRIMARY_B, "primary-league", "B");
  add(SECONDARY_A, "secondary-league", "A");
  add(SECONDARY_B, "secondary-league", "B");
  return rows;
}

// Pairings from the "MATCH RESULTS · ROUND 06" and "MATCHES SCHEDULE · ROUND 07" posters.
// Gameweek assumed equal to the round number — adjust if your rounds started later.
const R6_A = [["BIR", "WAT"], ["SHU", "WOL"], ["PLY", "BRC"], ["BOL", "POR"], ["LEY", "MCI"], ["CRY", "REX"], ["DER", "EVE"], ["SWA", "IPS"]];
const R6_B = [["CHE", "LUT"], ["ARS", "BOU"], ["QPR", "STO"], ["WBA", "BRE"], ["BUR", "NFO"], ["AVL", "HUL"], ["WIG", "MID"], ["SOU", "LIN"]];
const R7_A = [["SWA", "BRC"], ["WAT", "POR"], ["BIR", "REX"], ["LEY", "EVE"], ["CRY", "WOL"], ["SHU", "PLY"], ["BOL", "MCI"], ["DER", "IPS"]];

export function fixturesTemplateRows(): (string | number)[][] {
  const rows: (string | number)[][] = [];
  const add = (pairs: string[][], round: number, group: string) => {
    for (const [h, a] of pairs) rows.push(["primary-league", "", round, round, group, h, a]);
  };
  add(R6_A, 6, "A");
  add(R6_B, 6, "B");
  add(R7_A, 7, "A");
  return rows;
}
