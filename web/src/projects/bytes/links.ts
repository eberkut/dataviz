import { href, projectById } from "../../lib/registry";
export const project = projectById("bytes");
export const chapters = [
  {
    id: "same",
    name: "Same bytes",
    title: "Can the faster connection finish last?",
    description:
      "One download, split into requests that each wait for a reply.",
  },
  {
    id: "race",
    name: "The race",
    title: "When does tape beat a hard drive?",
    description: "A hard disk starts first. Magnetic tape reads faster.",
  },
  {
    id: "scan",
    name: "Reading everything",
    title: "How much can you read in one hour?",
    description:
      "A full read takes under two hours on some drives and over a day on others.",
  },
  {
    id: "film",
    name: "Making room",
    title: "How do you fit another ten terabytes inside?",
    description:
      "Thinner tape leaves room for hundreds of extra metres in the same shell.",
  },
] as const;
export type Chapter = (typeof chapters)[number]["id"];
export function experimentLink(id: Chapter, params?: URLSearchParams) {
  const index = chapters.findIndex((c) => c.id === id);
  return (
    href(project.slug + project.experiments[index]) +
    (params ? "?" + params.toString() : "")
  );
}
