import { href, projectById } from "../../lib/registry";
export const project = projectById("bytes");
export const chapters = [
  {
    id: "same",
    name: "Same bytes",
    title: "Can the faster connection finish last?",
    kind: "Model · two connections",
    description:
      "Split a download into more requests. Where does the extra time go?",
  },
  {
    id: "race",
    name: "The race",
    title: "When does tape beat a hard drive?",
    kind: "Model · storage and bandwidth",
    description: "Give a hard drive a head start. Can magnetic tape catch up?",
  },
  {
    id: "scan",
    name: "Reading everything",
    title: "How much can you read in one hour?",
    kind: "Calculated · device specifications",
    description: "Read for an hour. Which drive gets closest to the end?",
  },
  {
    id: "film",
    name: "Making room",
    title: "How do you fit another ten terabytes inside?",
    kind: "Specifications · tape geometry",
    description:
      "Find out how much tape fits in a cartridge the size of your palm.",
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
