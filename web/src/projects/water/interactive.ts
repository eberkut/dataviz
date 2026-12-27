import { createNavigation } from "../../lib/navigation";
import { bindViewTools } from "../../lib/view-tools";
import { chart } from "./export";
import {
  parseSnapshot,
  select,
  share,
  format,
  basinName,
  shareComparison,
} from "./model";
import {
  defaults,
  months,
  uses,
  parameters,
  parseState,
  type State,
} from "./state";
import { answer, monthly } from "./view";

function get<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
const snapshot = get("snapshot");
const digest = snapshot.dataset.sha256!;
const notice = get("notice");
function read() {
  try {
    return parseSnapshot(JSON.parse(snapshot.textContent));
  } catch (cause) {
    notice.hidden = false;
    notice.textContent =
      "Données illisibles. Seule la vue de départ est disponible.";
    throw Error("Invalid water snapshot", { cause });
  }
}
const data = read();
const nav = createNavigation(history);
const result = get("answer");
let selection: ReturnType<typeof select>;
const fields = ["basin", "month", "use"] as const;
function url(state: State) {
  const params = parameters(state);
  params.set("edition", data.edition);
  params.set("sha256", digest);
  return location.pathname + "?" + params.toString();
}
const link = () => location.origin + url(selection.state);
const clear = bindViewTools(link, () => chart(selection, link(), digest), {
  filename: () => "eau-2020-" + selection.state.view,
  png: get("png"),
  notice: get("feedback"),
  failure:
    "Impossible d’enregistrer l’image. Les chiffres restent disponibles sous le graphique.",
});
function render(state: State) {
  clear();
  notice.hidden = true;
  selection = select(data, state);
  for (const key of fields)
    get<HTMLSelectElement>(key).value = String(state[key]);
  for (const button of get("views").querySelectorAll("button"))
    button.setAttribute("aria-pressed", String(button.id === state.view));
  const expanded = !!result.querySelector("#seasons[open]");
  result.innerHTML = answer(selection);
  if (expanded && state.view === "bassins")
    get<HTMLDetailsElement>("seasons").open = true;
  for (const button of result.querySelectorAll("button"))
    button.disabled = false;
  get("monthly").innerHTML = monthly(selection);
  const { current, counts } = selection;
  const { higher, eligible } = counts[state.month - 1];
  const scope = [
    basinName(state.basin),
    months[state.month - 1],
    uses[state.use],
  ];
  if (current.withdrawn === null) scope.push("Usage non renseigné");
  else if (state.view === "partage")
    scope.push(
      current.litres === null
        ? "Prélèvement nul"
        : `${format(current.litres)} L consommés sur 100 litres prélevés`,
    );
  else
    scope.push(
      "Consommation " + share(current.consumptionShare),
      "Prélèvements " + share(current.withdrawalShare),
      shareComparison(current),
    );
  if (state.view !== "partage")
    scope.push(
      `Bassins où la part de la consommation est supérieure, ${higher} sur ${eligible}`,
    );
  get("summary").textContent = scope.filter(Boolean).join(" · ");
}
function change(changes: Partial<State>) {
  const state = { ...selection.state, ...changes };
  if (url(state) === url(selection.state) && notice.hidden) return;
  nav.push(url(state));
  render(state);
}
function restore() {
  const params = new URLSearchParams(location.search);
  const state = parseState(params, data);
  render(state);
  const canonical = new URLSearchParams(url(state).split("?")[1]);
  canonical.set("mois", String(state.month));
  canonical.set("vue", state.view);
  if (
    [...params].some(([key, value]) => (canonical.get(key) ?? "") !== value)
  ) {
    notice.hidden = false;
    notice.textContent =
      "Ce lien ne correspond pas entièrement à l’édition de 2020. Vérifiez la sélection.";
  }
}
for (const key of fields) {
  const control = get<HTMLSelectElement>(key);
  control.onchange = () =>
    change(
      key === "month"
        ? { month: Number(control.value) }
        : { [key]: control.value },
    );
}
for (const view of ["partage", "almanach", "bassins"] as const)
  get(view).onclick = () => change({ view });
result.onclick = (e) => {
  const button = (e.target as Element).closest("button");
  if (!button) return;
  const { month, use, basin, view } = button.dataset;
  if (month && button.closest("#calendar")) {
    change({ month: Number(month) });
    result
      .querySelector<HTMLElement>('#calendar [aria-pressed="true"]')!
      .focus({ preventScroll: true });
  } else {
    if (view === "almanach" || view === "bassins") change({ view });
    else if (month && basin) change({ month: Number(month), basin });
    else if (basin !== undefined) change({ basin, view: "almanach" });
    else change({ use: use! });
    result.focus();
    get("views").scrollIntoView({ block: "start" });
  }
};
get("reset").onclick = () => {
  change(defaults);
  get("partage").focus();
};
window.addEventListener("popstate", () => {
  if (nav.selectionChanged()) {
    nav.cancel();
    restore();
  }
});
nav.bindSections();
restore();
get("controls").inert = false;
get("tools").hidden = false;
document.body.dataset.ready = "true";
performance.mark("chart-ready");
