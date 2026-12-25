import {
  geoBounds,
  geoConicConformal,
  geoContains,
  geoPath,
  type GeoProjection,
  pointer,
  select,
} from "d3";
import type {
  Feature,
  FeatureCollection,
  MultiPolygon,
  Polygon,
} from "geojson";
import { basePath } from "../../lib/base";

const outlines = basePath + "regions-100m.geojson.gz";

type Location = [number, number];
type Region = Feature<Polygon | MultiPolygon, { code: string; nom: string }>;
type Station = { id: string; name: string; lat: number; lon: number };
type Dot = Station & { x: number; y: number };

const metro = (region: Region) => /^[1-9]\d$/.test(region.properties.code);
const position = (site: Station): Location => [site.lon, site.lat];

async function loadRegions(root: HTMLElement): Promise<Region[]> {
  // On a phone the map follows the list. Leave bandwidth for commune search.
  await new Promise<void>((resolve) => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        resolve();
      },
      { rootMargin: "200px" },
    );
    observer.observe(root);
  });
  const response = await fetch(outlines, {
    priority: "low",
    mode: "same-origin",
    redirect: "error",
  });
  if (!response.ok) throw Error("Missing outlines");
  // Some servers set Content-Encoding for .gz files, so fetch may have decoded it.
  const data = new Uint8Array(await response.arrayBuffer());
  const source =
    data[0] === 0x1f && data[1] === 0x8b
      ? new Response(
          new Blob([data])
            .stream()
            .pipeThrough(new DecompressionStream("gzip")),
        )
      : new Response(data);
  return (await source.json()).features;
}

function placeLabel(
  label: SVGTextElement,
  site: Dot | undefined,
  dots: Dot[],
  width: number,
  height: number,
  hover: boolean,
) {
  label.textContent = site?.name ?? "";
  if (!site) return;
  const { x, y } = site;
  const box = label.getBBox();
  const half = box.width / 2;
  if (half > width / 2 - 5) {
    label.textContent = "";
    return;
  }
  // Try both sides as well as above and below. A label over Brest can
  // conceal both its sites at the scale of the Brittany map.
  const offset = box.height / 2 + 11;
  const center = Math.max(half + 5, Math.min(x, width - half - 5));
  const options: Location[] = [
    [center, y - offset],
    [x + half + 13, y],
    [x - half - 13, y],
    [center, y + offset],
    [x + half + 13, y + offset],
    [x - half - 13, y + offset],
    [x + half + 13, y - offset],
    [x - half - 13, y - offset],
  ];
  let best = Infinity;
  for (const [cx, cy] of options) {
    if (
      cx < half + 3 ||
      cx + half + 3 > width ||
      cy < box.height / 2 ||
      cy + box.height / 2 > height
    )
      continue;
    const covered = dots.filter(
      (p) =>
        p !== site &&
        Math.abs(p.x - cx) < half + 10 &&
        Math.abs(p.y - cy) < offset,
    ).length;
    if (covered >= best) continue;
    label.setAttribute("x", String(cx));
    label.setAttribute("y", String(cy));
    if (!covered) return;
    best = covered;
  }
  // On a dense map the key names the selection without obscuring other
  // sites. A deliberate hover can still reveal any individual name.
  if (!hover || best === Infinity) label.textContent = "";
}

export function createLocator(
  root: HTMLElement,
  sites: Station[],
  choose: (id: string) => void,
  onArea?: (visible: Set<string> | null, area: string, manual: boolean) => void,
) {
  root.classList.add("locator");
  root.innerHTML = `
    <div class="locator-actions">
      <select aria-label="Zone de la carte"><option value="">France métropolitaine</option></select>
      <button type="button">Recentrer</button>
    </div>
    <svg role="img"></svg>
    <div class="locator-neighbours" hidden></div>
    <p class="locator-key" role="status">Chargement de la carte…</p>
    <p class="locator-source">Contours 2026 · <a href="https://www.data.gouv.fr/datasets/contours-administratifs">data.gouv.fr</a> · IGN · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a></p>`;
  const zone = root.querySelector("select")!;
  const reset = root.querySelector("button")!;
  const canvas = root.querySelector("svg")!;
  const status = root.querySelector<HTMLElement>(".locator-key")!;
  const neighbours = root.querySelector<HTMLElement>(".locator-neighbours")!;
  const map = select(canvas);
  const land = map.append("g").attr("class", "locator-land");
  const marks = map.append("g");
  let active = "";
  let other: string | null = null;
  let focus: Location | undefined;
  let eligible: Set<string> | undefined;
  let regions: Region[] = [];
  let previous = "";
  let projection: GeoProjection;

  function recenter(manual = false) {
    const site = sites.find((s) => s.id === active);
    const target = focus ?? (site && position(site));
    // A coastal commune's centre can lie just outside a simplified outline.
    const area =
      target &&
      (regions.find((r) => geoContains(r, target)) ??
        regions.find((r) => {
          const [[west, south], [east, north]] = geoBounds(r);
          return (
            target[0] >= west &&
            target[0] <= east &&
            target[1] >= south &&
            target[1] <= north
          );
        }));
    zone.value = area?.properties.code ?? "";
    render(manual);
  }

  function render(manual = false) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!regions.length || !width || !height) return;
    const frame = [zone.value, width, height].join("/");
    const changed = frame !== previous;
    const region = regions.find((r) => r.properties.code === zone.value);
    if (changed) {
      const group: FeatureCollection = {
        type: "FeatureCollection",
        features: regions,
      };
      projection = geoConicConformal()
        .rotate([-3, 0])
        .center([0, 46.5])
        .parallels([44, 49]);
      projection.fitExtent(
        [
          [18, 22],
          [width - 18, height - 22],
        ],
        region ?? group,
      );
      projection.clipExtent([
        [0, 0],
        [width, height],
      ]);
      const path = geoPath(projection).digits(1);
      land
        .selectAll("path")
        .data(regions)
        .join("path")
        .attr("d", (r) => path(r))
        .attr("class", (r) =>
          !region || region === r ? "locator-area" : null,
        );
      previous = frame;
    }

    const inside = ([x, y]: Location) =>
      x >= 0 && x <= width && y >= 0 && y <= height;
    const dots = sites.flatMap((s) => {
      const xy = projection(position(s));
      return xy && inside(xy) ? [{ ...s, x: xy[0], y: xy[1] }] : [];
    });
    const center = focus && projection(focus);
    const showCenter = center && inside(center);
    const current = dots.find((s) => s.id === active);
    const comparison = dots.find((s) => s.id === other);
    const radius = dots.length > 100 ? 2.8 : 5;
    const area = zone.selectedOptions[0]!.text;
    const zoomOut = region && current;
    reset.textContent = !region
      ? "Voir la région"
      : zoomOut
        ? "Vue d’ensemble"
        : "Recentrer";
    reset.onclick = () => {
      focus = undefined;
      if (zoomOut) {
        zone.value = "";
        render(true);
      } else recenter(true);
    };
    if (changed || manual)
      onArea?.(
        zone.value ? new Set(dots.map((s) => s.id)) : null,
        region ? area + " et environs" : area,
        manual,
      );
    marks.selectAll("*").remove();
    marks
      .selectAll("circle")
      .data(dots)
      .join("circle")
      .attr("data-site", (s) => s.id)
      .classed("locator-sparse", (s) => !!eligible && !eligible.has(s.id))
      .attr("cx", (s) => s.x)
      .attr("cy", (s) => s.y)
      .attr("r", radius);
    if (comparison)
      marks
        .append("path")
        .attr("class", "locator-other")
        .attr("d", `M${comparison.x} ${comparison.y - 10}l10 10-10 10-10-10Z`);
    if (current)
      marks
        .append("rect")
        .attr("class", "locator-current")
        .attr("x", current.x - 8)
        .attr("y", current.y - 8)
        .attr("width", 16)
        .attr("height", 16);
    if (showCenter)
      marks
        .append("path")
        .attr("class", "locator-center")
        .attr("d", `M${center[0] - 8} ${center[1]}h16m-8 -8v16`);

    const count = dots.length;
    const note = count
      ? count === 1
        ? "1 site dans ce cadre"
        : `${count} sites dans ce cadre`
      : "Aucun site dans ce cadre.";
    status.replaceChildren(note);
    function key(shape: string, name: string) {
      const item = document.createElement("span");
      item.className = shape;
      item.textContent = name;
      status.append(item);
    }
    if (eligible && count) {
      key("locator-available", "Assez de relevés");
      key("locator-incomplete", "Trop peu de relevés");
    }
    if (current) key("locator-selected", current.name);
    if (comparison) key("locator-compared", comparison.name);
    if (showCenter) key("locator-place", "Centre de la commune");
    canvas.setAttribute(
      "aria-label",
      [
        area,
        note,
        current && "Station choisie : " + current.name,
        comparison && "Comparaison : " + comparison.name,
        "Utilisez la liste pour choisir une station.",
      ]
        .filter(Boolean)
        .join(" · "),
    );

    const label = marks.append("text").node()!;
    let shown: Dot | null | undefined = null;
    function annotate(hovered?: Dot) {
      if (shown === hovered) return;
      shown = hovered;
      const site = hovered ?? current;
      placeLabel(label, site, dots, width, height, !!hovered);
    }
    annotate();

    function hits(event: PointerEvent | MouseEvent) {
      const [x, y] = pointer(event, canvas);
      const distance = (dot: Dot) => Math.hypot(dot.x - x, dot.y - y);
      return dots
        .filter((dot) => distance(dot) <= 13)
        .sort((a, b) => distance(a) - distance(b));
    }
    canvas.onpointermove = (event) => {
      const site = hits(event)[0];
      canvas.style.cursor = site ? "pointer" : "";
      annotate(site);
    };
    canvas.onpointerleave = () => annotate();
    // Resizing the map must not dismiss a keyboard choice that still exists.
    if (
      manual ||
      !neighbours.contains(document.activeElement) ||
      Array.from(neighbours.querySelectorAll("button")).some(
        (button) => !dots.some((dot) => dot.id === button.value),
      )
    )
      neighbours.hidden = true;
    function pin(id: string) {
      neighbours.hidden = true;
      choose(id);
    }
    canvas.onclick = (event) => {
      const nearby = hits(event);
      neighbours.hidden = nearby.length < 2;
      if (nearby.length === 1) pin(nearby[0]!.id);
      if (nearby.length < 2) return;
      neighbours.replaceChildren("Quel site ?");
      for (const dot of nearby) {
        const button = document.createElement("button");
        button.type = "button";
        button.value = dot.id;
        button.textContent =
          dot.name +
          (eligible && !eligible.has(dot.id) ? " · Trop peu de relevés" : "");
        button.onclick = () => pin(dot.id);
        neighbours.append(button);
      }
    };
  }

  zone.onchange = () => {
    focus = undefined;
    render(true);
  };
  void loadRegions(root)
    .then((data) => {
      regions = data
        .filter(metro)
        .sort((a, b) => a.properties.nom.localeCompare(b.properties.nom, "fr"));
      for (const area of regions)
        zone.append(new Option(area.properties.nom, area.properties.code));
      const first = sites[0];
      const local =
        first && regions.find((r) => geoContains(r, position(first)));
      if (
        focus ||
        (local && sites.every((s) => geoContains(local, position(s))))
      )
        recenter();
      else render();
      const observer = new ResizeObserver(() => render());
      observer.observe(canvas);
      // The label width also changes when only the text size increases.
      observer.observe(zone);
    })
    .catch(() => {
      root.replaceChildren(
        "Carte indisponible. Choisissez une station dans la liste.",
      );
    });

  return {
    overview() {
      focus = undefined;
      zone.value = "";
      render();
    },
    update(
      primary: string,
      secondary: string | null,
      point?: Location,
      supported?: Set<string>,
    ) {
      const moved = active !== primary || focus?.join() !== point?.join();
      if (!moved && secondary === other && supported === eligible) return;
      eligible = supported;
      active = primary;
      other = secondary;
      focus = point;
      if (!regions.length) return;
      if (moved && (focus || zone.value)) recenter();
      else render();
    },
  };
}
