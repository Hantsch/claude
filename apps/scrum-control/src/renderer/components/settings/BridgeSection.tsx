/**
 * Bridge to the court (CONCEPT §15): the address of the kingdom, the key, the switch, how the last
 * report went, and which projects are reported. Off until you switch it on, and no project is ticked. The key
 * is typed once, goes to the main process and is never shown again.
 */

import { useCallback, useEffect, useState } from 'react';
import type { BridgeView } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { Switch } from '../ui/Switch.tsx';
import { Row, Section } from './shared.tsx';

export function BridgeSection(): React.JSX.Element {
  const [view, setView] = useState<BridgeView | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    void api.getBridge().then(setView);
    return api.onBridgeChanged(setView);
  }, []);

  const change = useCallback((next: { address?: string; enabled?: boolean; key?: string | null }): void => {
    void api.changeBridge(next).then((result) => {
      setView(result.view);
      setNote(result.message);
      if (result.ok) {
        if (next.address !== undefined) setAddress(null);
        if (next.key !== undefined) setKey('');
      }
    });
  }, []);

  const fetchIdeas = useCallback((): void => {
    setFetching(true);
    void api
      .fetchBridgeIdeas()
      .then(setView)
      .finally(() => setFetching(false));
  }, []);

  if (view === null) {
    return (
      <Section id="bridge" title="Court bridge" lead="Reports the projects you choose to your kingdom.">
        <p className="st-note">Loading...</p>
      </Section>
    );
  }

  const ready = view.address !== '' && view.hasKey;
  const last =
    view.lastOkAt === null ? 'No report has arrived yet.' : `Last report arrived ${new Date(view.lastOkAt).toLocaleString()}.`;

  return (
    <Section
      id="bridge"
      title="Court bridge"
      lead="Reports the state of the projects you tick to your kingdom. Off until you switch it on; only these projects, only their state, never code or paths."
    >
      <Row label="Address of the kingdom" hint="Like https://kingdom.example:8420. Only this address is ever contacted; a new address forgets the key. With http the key travels unencrypted.">
        <input
          type="text"
          className="st-wide"
          aria-label="Address of the kingdom"
          spellCheck={false}
          value={address ?? view.address}
          onChange={(event) => setAddress(event.target.value)}
          onBlur={() => {
            if (address !== null && address !== view.address) change({ address });
            else setAddress(null);
          }}
        />
      </Row>
      <Row
        label="Bridge key"
        hint={
          view.canKeepKey
            ? view.hasKey
              ? 'A key is stored in this computer\'s protected storage and is not shown again. Enter a new one to replace it.'
              : 'Create the key in the kingdom (Hofkanzlei, bridge to the PC) and paste it here.'
            : 'This computer has no protected storage, so a key cannot be kept.'
        }
      >
        <span className="st-num">
          <input
            type="password"
            className="st-wide"
            aria-label="Bridge key"
            autoComplete="off"
            spellCheck={false}
            disabled={!view.canKeepKey}
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <button type="button" className="btn" disabled={key.trim() === ''} onClick={() => change({ key })}>
            Save
          </button>
          {view.hasKey && (
            <button type="button" className="btn" onClick={() => change({ key: null })}>
              Forget
            </button>
          )}
        </span>
      </Row>
      <Row
        label="Report to the kingdom"
        hint={ready ? 'Sends the ticked projects when they change, and at least every 5 minutes.' : 'Needs an address and a key first.'}
        extra={
          <>
            <div className="field-hint">{last}</div>
            {view.lastError !== null && <div className="field-hint st-bad">{view.lastError}</div>}
            {note !== null && <div className="field-hint st-bad">{note}</div>}
          </>
        }
        top
        dimmed={!ready}
      >
        <Switch label="Report to the kingdom" checked={view.enabled} disabled={!ready} onChange={(enabled) => change({ enabled })} />
      </Row>
      <Row
        label="Ideas from the kingdom"
        hint="The ideas the King or Queen released for a ticked project are written into its intake folder as new files, nothing else is changed. Fetched with every report; this button fetches now."
        extra={
          <>
            <div className="field-hint">
              {view.ideas.lastAt === null
                ? 'No fetch has reached the kingdom yet.'
                : `Last fetch ${new Date(view.ideas.lastAt).toLocaleString()}; ${view.ideas.arrived} written since Scrum Control started.`}
            </div>
            {view.ideas.error !== null && <div className="field-hint st-bad">{view.ideas.error}</div>}
            {view.ideas.problems.map((problem) => (
              <div className="field-hint st-bad" key={problem.project}>
                {problem.project}: {problem.reason}
              </div>
            ))}
          </>
        }
        top
        dimmed={!ready}
      >
        <button type="button" className="btn" disabled={!ready || !view.enabled || fetching} onClick={fetchIdeas}>
          {fetching ? 'Fetching...' : 'Fetch ideas now'}
        </button>
      </Row>
      {view.projects.length > 0 && (
        <ul className="st-roots">
          {view.projects.map((project) => (
            <li className="st-root" key={project.key}>
              <div className="st-root-text">
                <div className="st-root-path ellipsis" title={project.name}>
                  {project.name}
                </div>
                <label className="st-root-status">
                  <input
                    type="checkbox"
                    checked={project.sensitive}
                    onChange={(event) => void api.markBridgeProject(project.key, { sensitive: event.target.checked }).then(setView)}
                  />{' '}
                  Sensitive (for example an employer's repository)
                </label>
              </div>
              <Switch
                label={`Report ${project.name}`}
                checked={project.ticked}
                onChange={(ticked) => void api.markBridgeProject(project.key, { ticked }).then(setView)}
              />
            </li>
          ))}
        </ul>
      )}
      <p className="st-note">
        {view.projects.length === 0
          ? 'No project with ai-scrum found in your project folders yet.'
          : 'Which projects are reported, and which are sensitive, is decided here and kept on this computer only.'}{' '}
        For an https address, install the kingdom's CA certificate in this computer's certificate store; Scrum Control
        never switches certificate checks off.
      </p>
    </Section>
  );
}
