/**
 * The live sessions of one project, one row each, most urgent first (the list arrives sorted):
 * status dot, title, status with its age, WSL badge, subagent count, context bar and Jump.
 * Jump brings the session's VS Code window forward; a click on the row or on Jump acknowledges
 * a session that waits unseen.
 */

import { useState } from 'react';
import type { SessionView } from '../../../shared/ipc.ts';
import { api } from '../../api.ts';
import { sessionRow, type SessionRowModel } from '../../lib/projectRows.ts';
import { ContextBar } from '../ContextBar.tsx';
import { StatusDot } from '../StatusDot.tsx';
import { Chip } from '../ui/Chip.tsx';
import { Icon } from '../ui/Icon.tsx';

interface JumpFailure {
  message: string;
  cwd: string;
}

function SessionLine({ session, row }: { session: SessionView; row: SessionRowModel }): React.JSX.Element {
  const [failure, setFailure] = useState<JumpFailure | null>(null);
  const [copied, setCopied] = useState(false);

  const acknowledge = (): void => {
    if (row.unseen) void api.acknowledge(row.id);
  };
  const jump = (): void => {
    setFailure(null);
    setCopied(false);
    acknowledge();
    void api.focusSession(row.id).then((result) => {
      if (!result.ok) setFailure({ message: result.message, cwd: result.cwd });
    });
  };

  return (
    <li className={`sr${row.attention ? ' attention' : ''}${row.unseen ? ' unseen' : ''}`}>
      <div
        className="sr-line"
        tabIndex={0}
        aria-label={`${row.title}, ${row.statusLabel}`}
        onClick={acknowledge}
        onKeyDown={(event) => {
          // Enter on the row itself; a key on the Jump button is that button's own.
          if (event.target === event.currentTarget && event.key === 'Enter') {
            event.preventDefault();
            jump();
          }
        }}
      >
        <StatusDot status={row.status} />
        <span className="sr-title ellipsis" title={row.title}>
          {row.title}
        </span>
        <span className="sr-status" title={session.statusReason}>
          <span className="sr-label">{row.statusLabel}</span>
          <span className="sr-since tabular">{row.since}</span>
        </span>
        <span className="sr-badges">
          {row.distro !== null && (
            <Chip tone="muted" title={`Runs in WSL: ${row.distro}`}>
              WSL
            </Chip>
          )}
          {row.subagents > 0 && (
            <Chip tone="info" title={`${row.subagents} subagent${row.subagents === 1 ? '' : 's'} running`}>
              {row.subagents} subagent{row.subagents === 1 ? '' : 's'}
            </Chip>
          )}
        </span>
        <span className="sr-ctx">
          <ContextBar context={session.context} />
        </span>
        <button
          type="button"
          className="btn small"
          title="Bring this session's VS Code window forward"
          onClick={(event) => {
            event.stopPropagation();
            jump();
          }}
        >
          <Icon name="vscode" size={12} />
          Jump
        </button>
      </div>
      {failure && (
        <div className="sr-message" role="alert">
          <span className="ellipsis" title={failure.message}>
            {failure.message}
          </span>
          {failure.cwd && (
            <button
              type="button"
              className="btn ghost small"
              title={failure.cwd}
              onClick={() => {
                void api.copyText(failure.cwd).then(() => setCopied(true));
              }}
            >
              <Icon name={copied ? 'check' : 'copy'} size={12} />
              {copied ? 'Copied' : 'Copy folder path'}
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export function SessionRows({ sessions, now }: { sessions: SessionView[]; now: number }): React.JSX.Element | null {
  if (sessions.length === 0) return null;
  return (
    <ul className="sr-list" aria-label="Sessions">
      {sessions.map((session) => (
        <SessionLine key={session.sessionId} session={session} row={sessionRow(session, now)} />
      ))}
    </ul>
  );
}
