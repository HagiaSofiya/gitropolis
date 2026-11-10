import { useState } from 'react';
import { getToken, setToken } from '../data/token';

export function TokenField({ onChange }: { onChange: () => void }) {
  const [value, setValue] = useState(getToken() ?? '');
  const [saved, setSaved] = useState(getToken() !== null);

  const save = () => {
    setToken(value.trim() || null);
    setSaved(value.trim() !== '');
    onChange();
  };

  return (
    <details className="token">
      <summary>{saved ? 'Token on' : 'Add token'}</summary>
      <div className="token__body">
        <label htmlFor="token">GitHub personal access token</label>
        <input
          id="token"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="ghp_… (no scopes needed)"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <p>
          Raises the limit from 60 to 5,000 requests an hour. Stored only in this browser and sent only to
          api.github.com.
        </p>
        <div className="token__actions">
          <button type="button" onClick={save}>
            Save
          </button>
          {saved && (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setValue('');
                setToken(null);
                setSaved(false);
                onChange();
              }}
            >
              Remove
            </button>
          )}
        </div>
      </div>
    </details>
  );
}
