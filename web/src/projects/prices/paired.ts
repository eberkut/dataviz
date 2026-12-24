import { observations, type Data, type State } from "./model";

// Both series use the same ordered Thursday index, including missing quotes.
export function pairedWeeks(data: Data, state: State) {
  const loose = observations(data, { ...state, pack: "vrac" }, state.month);
  const net = observations(data, { ...state, pack: "filet" }, state.month);
  const common = loose.flatMap((row, i) => {
    const other = net[i]!;
    if (row.gap === null || other.gap === null) return [];
    return [
      {
        date: row.date,
        loose: row.gap,
        net: other.gap,
        domestic: other.fr! - row.fr!,
      },
    ];
  });
  const gaps = common.flatMap((w) => [w.loose, w.net]);
  // Centre parity even when every observation falls on the same side.
  const max = Math.ceil(Math.max(10, ...gaps.map(Math.abs)) / 10) * 10;
  return {
    loose,
    net,
    common,
    withinBudget(premium: number) {
      const rows = (["loose", "net"] as const).map((key) => {
        const marks = common.map((week) => week[key] <= premium);
        return {
          label: key === "loose" ? "Vrac" : "Filet",
          marks,
          count: marks.filter(Boolean).length,
        };
      });
      const joined = rows[0]!.marks.map((met, i) => met && rows[1]!.marks[i]!);
      const both = joined.filter(Boolean).length;
      return { rows, joined, both };
    },
    min: -max,
    max,
    smaller: common.filter((w) => w.loose < w.net).length,
    opposite: common.filter((w) => w.loose * w.net < 0).length,
    cheaper: common.filter((w) => w.domestic < 0).length,
  };
}
