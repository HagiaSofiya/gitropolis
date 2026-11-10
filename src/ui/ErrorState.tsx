import type { GitHubErrorKind } from '../data/github';
import { SAMPLE_LOGINS } from '../data/samples';
import type { Route } from './useRoute';

export interface LoadError {
  kind: GitHubErrorKind;
  message: string;
  resetAt: number | null;
}

interface Props {
  error: LoadError;
  user: string;
  go: (r: Route) => void;
  onRetry: () => void;
}

function copy(error: LoadError, user: string): { title: string; body: string } {
  switch (error.kind) {
    case 'not-found':
      return { title: 'No such user', body: `GitHub has no user or organisation called "${user}". Check the spelling.` };
    case 'rate-limited': {
      const when = error.resetAt
        ? ` It resets at ${new Date(error.resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
        : '';
      return {
        title: 'GitHub rate limit reached',
        body: `Unauthenticated requests are capped at 60 an hour.${when} Add a token, or look at a bundled snapshot meanwhile.`,
      };
    }
    case 'network':
      return { title: "Can't reach GitHub", body: 'Check your connection and try again. A bundled snapshot works offline.' };
    default:
      return { title: 'GitHub returned an error', body: error.message };
  }
}

export function ErrorState({ error, user, go, onRetry }: Props) {
  const { title, body } = copy(error, user);
  return (
    <div className="error" role="alert">
      <h2>{title}</h2>
      <p>{body}</p>
      <div className="error__actions">
        {error.kind !== 'not-found' && (
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        )}
        <button type="button" className="ghost" onClick={() => go({ user: null, forks: false, sample: false, weather: null })}>
          Back
        </button>
      </div>
      {error.kind !== 'not-found' && (
        <ul className="error__samples">
          {SAMPLE_LOGINS.map((s) => (
            <li key={s}>
              <button type="button" className="chip" onClick={() => go({ user: s, forks: false, sample: true, weather: null })}>
                <strong>{s}</strong>
                <small>snapshot</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
