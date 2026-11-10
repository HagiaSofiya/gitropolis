import { useEffect, useRef, type CSSProperties } from 'react';
import type { CommitInfo, Repo } from '../types';
import { formatDate, formatSize, relativeTime } from './format';

interface Props {
  repo: Repo;
  commits: CommitInfo | undefined;
  color: string;
  onClose: () => void;
  /** Placement relative to the header and legend dock, decided by the parent per breakpoint. */
  style: CSSProperties;
}

/**
 * Non-modal details panel. Focus moves to its heading when it opens so keyboard
 * and screen-reader users land on the content; Escape (handled by the parent)
 * and the close button return them to where they were.
 */
export function RepoPanel({ repo, commits, color, onClose, style }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [repo.id]);

  const commitText = commits
    ? `${commits.exact ? '' : '~'}${commits.count.toLocaleString('en-US')}${commits.exact ? '' : ' (estimated)'}`
    : 'unknown';

  return (
    <aside className="panel" aria-labelledby="panel-title" style={style}>
      <div className="panel__head">
        <h2 id="panel-title" ref={heading} tabIndex={-1}>
          {repo.name}
        </h2>
        <button type="button" className="ghost panel__close" onClick={onClose} aria-label="Close repository details">
          Close
        </button>
      </div>

      <p className="panel__meta">
        <span className="panel__lang">
          <i style={{ background: color }} aria-hidden="true" />
          {repo.language ?? 'No language'}
        </span>
        {repo.archived && <span className="tag">Archived</span>}
        {repo.fork && <span className="tag">Fork</span>}
      </p>

      <p className="panel__desc">{repo.description ?? 'No description.'}</p>

      <dl className="panel__stats">
        <div>
          <dt>Commits</dt>
          <dd>{commitText}</dd>
        </div>
        <div>
          <dt>Stars</dt>
          <dd>{repo.stars.toLocaleString('en-US')}</dd>
        </div>
        <div>
          <dt>Forks</dt>
          <dd>{repo.forks.toLocaleString('en-US')}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd>{formatSize(repo.sizeKb)}</dd>
        </div>
        <div>
          <dt>Last push</dt>
          <dd>
            {relativeTime(repo.pushedAt)}
            <small>{formatDate(repo.pushedAt)}</small>
          </dd>
        </div>
        <div>
          <dt>Created</dt>
          <dd>{formatDate(repo.createdAt)}</dd>
        </div>
      </dl>

      {repo.topics.length > 0 && (
        <ul className="panel__topics" aria-label="Topics">
          {repo.topics.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}

      <a className="panel__link" href={repo.htmlUrl} target="_blank" rel="noopener noreferrer">
        View on GitHub<span className="visually-hidden"> (opens in a new tab)</span> ↗
      </a>
    </aside>
  );
}
