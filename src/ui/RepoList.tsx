export interface RepoListItem {
  id: number;
  /** Full spoken description, e.g. "foo, TypeScript, 120 commits, last pushed 3 days ago". */
  label: string;
}

interface Props {
  items: readonly RepoListItem[];
  onOpen: (id: number) => void;
  onFocusItem: (id: number | null) => void;
}

/**
 * Visually hidden mirror of the canvas. Every building is a real button in
 * district order, so screen-reader and keyboard users get the same content;
 * focusing one highlights it on the map and scrolls the map to it.
 */
export function RepoList({ items, onOpen, onFocusItem }: Props) {
  return (
    <nav aria-labelledby="repo-list-title" className="visually-hidden">
      <h2 id="repo-list-title">Repositories ({items.length})</h2>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onOpen(item.id)}
              onFocus={() => onFocusItem(item.id)}
              onBlur={() => onFocusItem(null)}
            >
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
