import { useMemo, useState, type FormEvent } from 'react';
import { layoutCity } from '../city/layout';
import { loadSample } from '../data/samples';
import { CityCanvas } from './CityCanvas';
import { normalizeLogin } from './useRoute';
import { useAsync } from './useAsync';

const SAMPLES = [
  { login: 'garrytan', label: 'garrytan', note: 'small town' },
  { login: 'poteto', label: 'poteto', note: 'a mid-size city' },
  { login: 'yetone', label: 'yetone', note: 'capped at 150' },
] as const;

interface Props {
  onSubmit: (login: string) => void;
  onSample: (login: string) => void;
}

export function Landing({ onSubmit, onSample }: Props) {
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);

  const preview = useAsync(() => loadSample('poteto'), []);
  const layout = useMemo(() => (preview ? layoutCity(preview, Date.now()) : null), [preview]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const login = normalizeLogin(value);
    setInvalid(login === null);
    if (login) onSubmit(login);
  };

  return (
    <main className="landing">
      <section className="landing__copy">
        <p className="eyebrow">Gitropolis</p>
        <h1>
          Every repo is
          <br />
          a <em>building</em>.
        </h1>
        <p className="lede">
          Paste a GitHub username and watch their public work rise into an isometric city. Height is commits,
          neighbourhoods are languages, lit windows mean a recent push.
        </p>

        <form className="landing__form" onSubmit={submit} noValidate>
          <label htmlFor="user" className="visually-hidden">
            GitHub username
          </label>
          <input
            id="user"
            name="user"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            placeholder="github username, e.g. torvalds"
            value={value}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'user-error' : undefined}
            onChange={(e) => {
              setValue(e.target.value);
              setInvalid(false);
            }}
          />
          <button type="submit">Build city</button>
        </form>
        {invalid && (
          <p id="user-error" role="alert" className="landing__error">
            That doesn't look like a GitHub username.
          </p>
        )}

        <div className="landing__samples">
          <span>No quota to spare? Try a bundled snapshot:</span>
          <ul>
            {SAMPLES.map((s) => (
              <li key={s.login}>
                <button type="button" className="chip" onClick={() => onSample(s.login)}>
                  <strong>{s.label}</strong>
                  <small>{s.note}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <p className="landing__fine">
          Runs entirely in your browser. Data comes straight from GitHub's public API; nothing is stored on a server.
        </p>
      </section>

      <section className="landing__scene" aria-label="Preview of a Gitropolis city">
        <CityCanvas
          layout={layout}
          loading={!layout}
          label="Preview: an isometric city of poteto's repositories"
        />
      </section>
    </main>
  );
}
