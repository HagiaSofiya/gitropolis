import type { Repo, UserCity } from '../types';
import { estimateCommits } from './estimate';
import { depthOrder } from './iso';
import { floorsFor, footprintFor, isLit, OTHER_DISTRICT } from './mapping';
import { assignLanguageColors, NEUTRAL } from './palette';

/** Empty tiles between buildings inside a district. */
const GAP = 1;
/** Empty tiles between a district's edge and its buildings. */
const PAD = 1;
/** Tiles of road between districts, and the margin around the whole city. */
const ROAD = 2;
const MIN_CITY = 12;

export interface Rect {
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Building extends Rect {
  repoId: number;
  /** Height in floors, from commit count (log scale). */
  floors: number;
  color: string;
  /** Pushed within the last 30 days. */
  lit: boolean;
  archived: boolean;
  district: string;
}

export interface District extends Rect {
  name: string;
  color: string;
  count: number;
}

export interface CityLayout {
  /** In painter's order, back to front. */
  buildings: Building[];
  districts: District[];
  roads: Rect[];
  bounds: { w: number; d: number };
  maxFloors: number;
}

interface Placed<T> {
  item: T;
  x: number;
  y: number;
  row: number;
}

interface Packed<T> {
  placed: Placed<T>[];
  rows: { y: number; d: number }[];
  width: number;
  depth: number;
}

/** Left-to-right, top-to-bottom shelf packing on an integer grid. Input order is kept. */
function shelfPack<T extends { w: number; d: number }>(items: readonly T[], maxWidth: number, gap: number): Packed<T> {
  const placed: Placed<T>[] = [];
  const rows: { y: number; d: number }[] = [];
  let x = 0;
  let y = 0;
  let rowD = 0;
  let width = 0;
  for (const item of items) {
    if (x > 0 && x + item.w > maxWidth) {
      rows.push({ y, d: rowD });
      y += rowD + gap;
      x = 0;
      rowD = 0;
    }
    placed.push({ item, x, y, row: rows.length });
    x += item.w + gap;
    rowD = Math.max(rowD, item.d);
    width = Math.max(width, x - gap);
  }
  if (placed.length > 0) rows.push({ y, d: rowD });
  return { placed, rows, width, depth: placed.length > 0 ? y + rowD : 0 };
}

/** Target row width that gives a roughly square arrangement. */
function targetWidth(items: readonly { w: number; d: number }[], gap: number): number {
  const area = items.reduce((sum, it) => sum + (it.w + gap) * (it.d + gap), 0);
  const widest = items.reduce((m, it) => Math.max(m, it.w), 0);
  return Math.max(widest, Math.ceil(Math.sqrt(area)));
}

interface Lot {
  repo: Repo;
  w: number;
  d: number;
}

/**
 * Pure, deterministic city layout. Repos are grouped into one district per
 * primary language (biggest first), buildings are shelf-packed inside each
 * district, and districts are shelf-packed into the city with roads between
 * them. Positions depend only on language, size and push date, never on
 * commit counts, so buildings do not move while exact counts stream in.
 */
export function layoutCity(city: UserCity, now: number): CityLayout {
  const commitsOf = (r: Repo): number => city.commits[r.id]?.count ?? estimateCommits(r);
  const maxCommits = city.repos.reduce((m, r) => Math.max(m, commitsOf(r)), 1);

  const groups = new Map<string, Repo[]>();
  for (const repo of city.repos) {
    const name = repo.language ?? OTHER_DISTRICT;
    const list = groups.get(name);
    if (list) list.push(repo);
    else groups.set(name, [repo]);
  }

  // Biggest district first; "Other" always last so it never claims the prime spot.
  const names = [...groups.keys()].sort(
    (a, b) =>
      Number(a === OTHER_DISTRICT) - Number(b === OTHER_DISTRICT) ||
      groups.get(b)!.length - groups.get(a)!.length ||
      a.localeCompare(b),
  );
  const colors = assignLanguageColors(names.filter((n) => n !== OTHER_DISTRICT));

  interface DistrictPlan {
    name: string;
    color: string;
    w: number;
    d: number;
    packed: Packed<Lot>;
  }
  const plans: DistrictPlan[] = names.map((name) => {
    const lots: Lot[] = groups
      .get(name)!
      .map((repo) => {
        const edge = footprintFor(repo.sizeKb);
        return { repo, w: edge, d: edge };
      })
      .sort(
        (a, b) =>
          b.w - a.w ||
          Date.parse(b.repo.pushedAt) - Date.parse(a.repo.pushedAt) ||
          a.repo.name.localeCompare(b.repo.name),
      );
    const packed = shelfPack(lots, targetWidth(lots, GAP), GAP);
    return {
      name,
      color: name === OTHER_DISTRICT ? NEUTRAL : (colors.get(name) ?? NEUTRAL),
      w: packed.width + 2 * PAD,
      d: packed.depth + 2 * PAD,
      packed,
    };
  });

  const cityPack = shelfPack(plans, targetWidth(plans, ROAD), ROAD);
  const cityW = Math.max(MIN_CITY, cityPack.width + 2 * ROAD);
  const cityD = Math.max(MIN_CITY, cityPack.depth + 2 * ROAD);

  const buildings: Building[] = [];
  const districts: District[] = [];
  const roads: Rect[] = [];

  for (const p of cityPack.placed) {
    const plan = p.item;
    const ox = p.x + ROAD;
    const oy = p.y + ROAD;
    districts.push({
      name: plan.name,
      color: plan.color,
      x: ox,
      y: oy,
      w: plan.w,
      d: plan.d,
      count: plan.packed.placed.length,
    });
    for (const lot of plan.packed.placed) {
      const { repo } = lot.item;
      buildings.push({
        repoId: repo.id,
        x: ox + PAD + lot.x,
        y: oy + PAD + lot.y,
        w: lot.item.w,
        d: lot.item.d,
        floors: floorsFor(commitsOf(repo), maxCommits),
        color: plan.color,
        lit: isLit(repo.pushedAt, now),
        archived: repo.archived,
        district: plan.name,
      });
    }
    // Vertical road to the right of a district that has a neighbour in its row.
    const next = cityPack.placed.find((q) => q.row === p.row && q.x > p.x && q.x === p.x + plan.w + ROAD);
    const row = cityPack.rows[p.row];
    if (next && row) roads.push({ x: ox + plan.w, y: row.y + ROAD, w: ROAD, d: row.d });
  }
  // Horizontal roads between rows, full city width.
  for (let r = 0; r + 1 < cityPack.rows.length; r++) {
    const row = cityPack.rows[r]!;
    roads.push({ x: 0, y: row.y + row.d + ROAD, w: cityW, d: ROAD });
  }

  const ordered = depthOrder(buildings);
  const maxFloors = ordered.reduce((m, b) => Math.max(m, b.floors), 0);
  return { buildings: ordered, districts, roads, bounds: { w: cityW, d: cityD }, maxFloors };
}
