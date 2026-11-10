import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { layoutCity } from '../city/layout';
import { NEUTRAL } from '../city/palette';
import { WEATHER_LABEL, WEATHERS, isWeather, weatherFor } from '../city/weather';
import { downloadBlob, screenshotName } from '../render/screenshot';
import { themeFor } from '../render/theme';
import { REPO_CAP } from '../data/fetchers';
import { GitHubError } from '../data/github';
import { loadUser, type LoadUpdate } from '../data/loadUser';
import { isSample, loadSample } from '../data/samples';
import { client, getQuota } from '../data/session';
import { CityCanvas, type CanvasHandle } from './CityCanvas';
import { ErrorState, type LoadError } from './ErrorState';
import { relativeTime } from './format';
import { QuotaBadge } from './QuotaBadge';
import { RepoList, type RepoListItem } from './RepoList';
import { RepoPanel } from './RepoPanel';
import { TokenField } from './TokenField';
import type { TooltipInfo } from './Tooltip';
import { useElementHeight } from './useElementHeight';
import { useMediaQuery } from './useMediaQuery';
import { useNight } from './useNight';
import type { Route } from './useRoute';
import { ZoomControls } from './ZoomControls';

/** Width of the side panel on desktop (px). Keep in sync with `.panel` in app.css. */
const PANEL_W = 360;
/** Height of the bottom sheet on narrow screens, as a fraction of the viewport. Keep in sync with `.panel` in app.css. */
const SHEET_FRACTION = 0.45;

interface Props {
  route: Route & { user: string };
  go: (r: Route) => void;
}

const fmt = new Intl.NumberFormat('en-US');

export function CityScreen({ route, go }: Props) {
  const [update, setUpdate] = useState<LoadUpdate | null>(null);
  const [error, setError] = useState<LoadError | null>(null);
  const [fallback, setFallback] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const ctl = new AbortController();
    setUpdate(null);
    setError(null);
    setFallback(null);
    const push = (u: LoadUpdate) => {
      if (!cancelled) setUpdate(u);
    };
    const snapshot = async (): Promise<LoadUpdate> => ({
      city: await loadSample(route.user),
      notice: null,
      progress: { done: 0, total: 0 },
    });

    (async () => {
      try {
        if (route.sample) {
          push(await snapshot());
          return;
        }
        await loadUser(route.user, {
          client,
          getQuota,
          includeForks: route.forks,
          onUpdate: push,
          signal: ctl.signal,
        });
      } catch (e) {
        if (cancelled) return;
        const err = e instanceof GitHubError ? e : null;
        // Offline or rate limited: a bundled snapshot keeps the app working.
        if (err && (err.kind === 'network' || err.kind === 'rate-limited') && isSample(route.user)) {
          try {
            const u = await snapshot();
            if (!cancelled) {
              setUpdate(u);
              setFallback(
                err.kind === 'network'
                  ? "Couldn't reach GitHub, so this is a bundled snapshot."
                  : 'GitHub rate limit reached, so this is a bundled snapshot.',
              );
            }
            return;
          } catch {
            // fall through to the error state
          }
        }
        setError({
          kind: err?.kind ?? 'network',
          message: err?.message ?? 'Something went wrong.',
          resetAt: err?.resetAt ?? null,
        });
      }
    })();

    return () => {
      cancelled = true;
      ctl.abort();
    };
  }, [route.user, route.forks, route.sample, nonce]);

  const city = update?.city ?? null;
  const layout = useMemo(() => (city ? layoutCity(city, Date.now()) : null), [city]);

  const headerRef = useRef<HTMLElement>(null);
  const footerRef = useRef<HTMLElement>(null);
  const top = useElementHeight(headerRef);
  const bottom = useElementHeight(footerRef);

  const [night, toggleNight] = useNight();
  const autoWeather = city ? weatherFor(city.activity) : 'sunny';
  const weather = route.weather ?? autoWeather;
  const theme = useMemo(() => themeFor(weather, night), [weather, night]);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [focusedId, setFocusedId] = useState<number | null>(null);
  const canvasHandle = useRef<CanvasHandle>(null);
  const opener = useRef<HTMLElement | null>(null);
  const narrow = useMediaQuery('(max-width: 820px)');

  const repoById = useMemo(() => new Map(city?.repos.map((r) => [r.id, r])), [city]);
  const colorById = useMemo(() => new Map(layout?.buildings.map((b) => [b.repoId, b.color])), [layout]);
  const selected = selectedId === null ? null : (repoById.get(selectedId) ?? null);

  const open = (id: number) => {
    // Remember what had focus so closing the panel can hand it back.
    if (selectedId === null) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelectedId(id);
  };
  const close = useCallback(() => {
    setSelectedId(null);
    const el = opener.current;
    opener.current = null;
    requestAnimationFrame(() => {
      if (el?.isConnected) el.focus({ preventScroll: true });
    });
  }, []);

  useEffect(() => {
    if (selectedId === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, close]);

  const tooltipFor = useCallback(
    (id: number): TooltipInfo | null => {
      const r = repoById.get(id);
      if (!r) return null;
      const c = city?.commits[id];
      return {
        name: r.name,
        language: r.language,
        color: colorById.get(id) ?? NEUTRAL,
        commits: c?.count ?? 0,
        exact: c?.exact ?? false,
        archived: r.archived,
      };
    },
    [repoById, colorById, city],
  );

  const listItems = useMemo<RepoListItem[]>(() => {
    if (!layout || !city) return [];
    const rank = new Map(layout.districts.map((d, i) => [d.name, i]));
    const ordered = [...layout.buildings].sort(
      (a, b) => (rank.get(a.district) ?? 0) - (rank.get(b.district) ?? 0) || a.y - b.y || a.x - b.x,
    );
    return ordered.flatMap((b) => {
      const r = repoById.get(b.repoId);
      if (!r) return [];
      const c = city.commits[r.id];
      const commits = c ? `${c.exact ? '' : 'about '}${c.count} commits` : 'commit count unknown';
      return [{
        id: r.id,
        label: `${r.name}, ${r.language ?? 'no language'}, ${commits}, last pushed ${relativeTime(r.pushedAt)}${r.archived ? ', archived' : ''}`,
      }];
    });
  }, [layout, city, repoById]);

  // The panel covers the right edge (desktop) or the bottom (narrow); the city re-centres in what is left.
  const panelOpen = selected !== null;
  const sheetHeight = Math.round(window.innerHeight * SHEET_FRACTION);
  const insets = {
    top,
    right: panelOpen && !narrow ? PANEL_W : 0,
    bottom: bottom + (panelOpen && narrow ? sheetHeight : 0),
    left: 0,
  };

  const stats = useMemo(() => {
    if (!city) return null;
    const counts = Object.values(city.commits);
    const total = counts.reduce((s, c) => s + c.count, 0);
    const estimated = counts.filter((c) => !c.exact).length;
    const capped = city.repos.length >= REPO_CAP;
    const scope = capped
      ? `showing ${fmt.format(city.repos.length)} of ${fmt.format(city.totalRepos)} repos, most recently pushed`
      : city.repos.length < city.totalRepos
        ? `${fmt.format(city.repos.length)} repos · forks hidden`
        : `${fmt.format(city.repos.length)} repos`;
    return { total, estimated, scope };
  }, [city]);

  const [shooting, setShooting] = useState(false);
  const [shotError, setShotError] = useState(false);
  const takeScreenshot = async () => {
    if (!city || !stats || shooting) return;
    setShooting(true);
    setShotError(false);
    try {
      const blob = await canvasHandle.current?.screenshot({
        login: city.login,
        repos: city.repos.length,
        totalRepos: city.totalRepos,
        commits: stats.total,
        estimated: stats.estimated > 0,
        weather: WEATHER_LABEL[weather],
        night,
      });
      if (blob) downloadBlob(blob, screenshotName(city.login));
    } catch {
      setShotError(true);
    } finally {
      setShooting(false);
    }
  };

  const notice = shotError ? "Couldn't create the screenshot." : fallback ?? update?.notice ?? (city?.source === 'sample' && !fallback ? 'Bundled snapshot, not live data.' : null);
  const loading = !city && !error;

  return (
    <div className="city">
      <header className="bar" ref={headerRef}>
        <button type="button" className="bar__brand" onClick={() => go({ user: null, forks: false, sample: false, weather: null })}>
          Gitropolis
        </button>
        <div className="bar__title">
          <h1>{city?.login ?? route.user}</h1>
          {stats && (
            <p>
              {stats.scope} · {fmt.format(stats.total)}
              {stats.estimated > 0 ? '+' : ''} commits
              {stats.estimated > 0 && <span title="Estimated from size, stars and age to stay inside the API limit"> ({stats.estimated} est.)</span>}
            </p>
          )}
        </div>
        <div className="bar__tools">
          <label className="switch">
            <input
              type="checkbox"
              checked={route.forks}
              disabled={route.sample}
              onChange={(e) => go({ ...route, forks: e.target.checked })}
            />
            <span>Forks</span>
          </label>
          <label className="select" title={city ? `${city.activity.events30d} public events and ${city.activity.pushes30d} pushes in the last 30 days` : undefined}>
            <span>Weather</span>
            <select
              value={route.weather ?? 'auto'}
              onChange={(e) => go({ ...route, weather: isWeather(e.target.value) ? e.target.value : null })}
            >
              <option value="auto">Auto · {WEATHER_LABEL[autoWeather]}</option>
              {WEATHERS.map((w) => (
                <option key={w} value={w}>
                  {WEATHER_LABEL[w]}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="ghost toggle" aria-pressed={night} aria-label="Night mode" onClick={toggleNight}>
            {night ? '☾ Night' : '☀ Day'}
          </button>
          <button type="button" className="ghost" disabled={!city || shooting} onClick={takeScreenshot}>
            {shooting ? 'Saving…' : 'Screenshot'}
          </button>
          <QuotaBadge />
          <TokenField onChange={() => setNonce((n) => n + 1)} />
        </div>
      </header>

      <CityCanvas
        ref={canvasHandle}
        interactive
        theme={theme}
        loading={loading}
        layout={layout}
        insets={insets}
        selectedId={selected ? selectedId : null}
        focusedId={focusedId}
        tooltipFor={tooltipFor}
        onSelect={(id) => (id === null ? close() : open(id))}
        label={city ? `Isometric city of ${city.login}'s ${city.repos.length} repositories` : 'Loading city'}
        className="city__canvas"
      />

      {listItems.length > 0 && <RepoList items={listItems} onOpen={open} onFocusItem={setFocusedId} />}

      {layout && <ZoomControls handle={canvasHandle} bottom={bottom} />}

      {selected && (
        <RepoPanel
          repo={selected}
          commits={city?.commits[selected.id]}
          color={colorById.get(selected.id) ?? NEUTRAL}
          onClose={close}
          style={narrow ? { bottom } : { top, bottom }}
        />
      )}

      {loading && (
        <p className="city__status" role="status" style={{ top: top + 12 }}>
          Surveying the land…
        </p>
      )}
      {error && <ErrorState error={error} user={route.user} go={go} onRetry={() => setNonce((n) => n + 1)} />}

      <footer className="dock" ref={footerRef}>
        {notice && (
          <p className="dock__notice" role="status">
            {notice}
          </p>
        )}
        {layout && (
          <ul className="legend" aria-label="Districts by language">
            {layout.districts.map((d) => (
              <li key={d.name}>
                <span className="legend__dot" style={{ background: d.color }} aria-hidden="true" />
                {d.name}
                <small>{d.count}</small>
              </li>
            ))}
          </ul>
        )}
      </footer>
    </div>
  );
}
