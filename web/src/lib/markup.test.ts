import { expect, it } from "vitest";
import { escapeText } from "./markup";

it("escapes plain text once in SVG and HTML, including both attribute delimiters", () => {
  expect(escapeText(`"A&B" < 'B' > &amp;`)).toBe(
    "&quot;A&amp;B&quot; &lt; &apos;B&apos; &gt; &amp;amp;",
  );
});
