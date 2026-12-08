import type { SessionStatus } from '../../shared/ipc.ts';
import { STATUS_COLOR_VAR, STATUS_HINT, STATUS_LABEL } from '../../shared/presentation.ts';

export function StatusDot({
  status,
  size,
}: {
  status: SessionStatus;
  /** `sm` re-states a status next to its own text and must not compete with a full-size dot. */
  size?: 'sm';
}): React.JSX.Element {
  return (
    <span
      className={`dot${size ? ` ${size}` : ''}${status === 'working' ? ' pulse' : ''}${status === 'waiting' ? ' halo' : ''}`}
      style={{ background: `var(${STATUS_COLOR_VAR[status]})` }}
      title={`${STATUS_LABEL[status]} — ${STATUS_HINT[status]}`}
    />
  );
}
