export type SortValue = string | number | undefined | null;
export type Direction = "ascending" | "descending";
const collator = new Intl.Collator("pl", {
  numeric: true,
  sensitivity: "base",
});

// Compare raw dates and amounts, never the localized labels displayed to users.
export function ordered<T>(
  items: readonly T[],
  getValue: (row: T) => SortValue,
  direction: Direction,
) {
  const sign = direction === "ascending" ? 1 : -1;
  return items
    .map((row) => ({ row, value: getValue(row) }))
    .sort((a, b) => {
      const x = a.value,
        y = b.value;
      if (x === null || x === undefined || x === "")
        return y === null || y === undefined || y === "" ? 0 : 1;
      if (y === null || y === undefined || y === "") return -1;
      return (
        sign *
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : collator.compare(String(x), String(y)))
      );
    })
    .map(({ row }) => row);
}
