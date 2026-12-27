import type { Experiment } from "../types";
import {
  compare,
  duration,
  encode,
  opening,
  parse,
  type Mode,
  type Selection,
} from "./model";
import { initial, printView, specifications, table } from "./view";
import "./scan.css";

const experiment: Experiment = {
  normalize: (params, data) => encode(parse(params, data)),
  initial: (data) => initial(compare(opening, data)),
  mount(root, data, commit) {
    const tools = root.querySelector<HTMLElement>(".scan-tools")!;
    const family = tools.querySelector("select")!;
    const answer = root.querySelector<HTMLElement>(".scan-answer")!;
    const body = root.querySelector<HTMLElement>(".scan-body")!;
    const specs = root.querySelector<HTMLElement>(".scan details div")!;
    let state = { ...opening };
    function draw(continuous = false) {
      const view = compare(state, data);
      document.querySelector("#question")!.textContent = view.title;
      family.value = state.family;
      tools
        .querySelectorAll<HTMLButtonElement>("[data-mode]")
        .forEach((button) =>
          button.setAttribute(
            "aria-pressed",
            String(button.dataset.mode === state.mode),
          ),
        );
      tools.querySelectorAll<HTMLElement>("[data-control]").forEach((group) => {
        group.hidden = group.dataset.control !== state.mode;
        const input = group.querySelector("input")!;
        const timed = group.dataset.control === "time";
        input.value = String(timed ? state.minutes : state.gb);
        const value = timed ? duration(state.minutes) : state.gb + " GB";
        input.setAttribute("aria-valuetext", value);
        group.querySelector("span")!.textContent = value;
      });
      answer.setAttribute("aria-live", continuous ? "off" : "polite");
      answer.textContent = view.summary;
      body.innerHTML = table(view);
      specs.innerHTML = specifications(view);
    }
    function change(edit: Partial<Selection>, continuous = false) {
      state = { ...state, ...edit, pair: [] };
      draw(continuous);
      commit(encode(state), continuous);
    }
    family.onchange = () =>
      change({ family: family.value as Selection["family"] });
    tools.querySelectorAll("button").forEach(
      (button) =>
        (button.onclick = () => {
          const { mode, minutes, gb } = button.dataset;
          if (mode) {
            if (mode !== state.mode) change({ mode: mode as Mode });
          } else
            change(minutes ? { minutes: Number(minutes) } : { gb: Number(gb) });
        }),
    );
    tools.querySelectorAll("input").forEach((input) => {
      const update = (continuous: boolean) =>
        change(
          input.closest<HTMLElement>("[data-control]")!.dataset.control ===
            "time"
            ? { minutes: input.valueAsNumber }
            : { gb: input.valueAsNumber },
          continuous,
        );
      input.oninput = () => update(true);
      input.onchange = () => update(false);
    });
    tools.hidden = false;
    return {
      restore(params) {
        state = parse(params, data);
        draw();
      },
      print: () => printView(compare(state, data)),
    };
  },
};
export default experiment;
