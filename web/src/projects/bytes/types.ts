import type { z } from "zod";
import type { snapshot } from "./schema";

export type Data = z.infer<typeof snapshot>;
export type Device = Data["hardware"][number];
export type Observation = NonNullable<Data["places"][string][number]>;

export interface Print {
  title: string;
  subtitle: string;
  // SVG fragment drawn on graphite. Width 1080px. All text and fills explicit, no CSS or external dependencies.
  graphic: string;
  height: number;
  notes: string[];
}
export interface Experiment {
  // State is canonical URL params, excluding edition, digest, view. Throw on invalid values.
  normalize: (params: URLSearchParams, data: Data) => URLSearchParams;
  // SSR body excluding heading and shared navigation, default only
  initial: (data: Data) => string;
  // update DOM on restore. commit after control edits. continuous=true during slider movement.
  mount: (
    root: HTMLElement,
    data: Data,
    commit: (params: URLSearchParams, continuous?: boolean) => void,
  ) => {
    restore: (params: URLSearchParams) => void;
    print: () => Print;
    destroy?: () => void;
  };
}
