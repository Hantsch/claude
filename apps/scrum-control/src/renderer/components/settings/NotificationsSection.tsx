/** Notifications: the master switch, the session toasts and the seven sprint events. */

import { SCRUM_NOTIFICATION_KINDS, type ScrumNotificationKind } from '../../../core/scrum/types.ts';
import { Switch } from '../ui/Switch.tsx';
import { NumberField, Row, Section, type SectionProps } from './shared.tsx';
import { isMac } from '../../lib/platform.ts';

/** What each scrum notification toggle is called (CONCEPT section 8). */
const SCRUM_NOTIFICATION_LABEL: Record<ScrumNotificationKind, string> = {
  sprintStarted: 'Sprint started',
  storyDone: 'Story done',
  sprintReview: 'Sprint reached review',
  sprintDone: 'Sprint done',
  stalled: 'Sprint stalled',
  blocked: 'Story blocked',
  releaseVerdict: 'Release verdict written',
};

export function NotificationsSection({ settings, apply }: SectionProps): React.JSX.Element {
  const { notifications } = settings;
  const off = !notifications.enabled;
  const setNotifications = (patch: Partial<typeof notifications>): void =>
    void apply({ ...settings, notifications: { ...notifications, ...patch } });

  return (
    <Section id="notifications" title="Notifications" lead={`${isMac ? 'Notifications' : 'Windows toasts'} for sessions and for sprint events. Clicking one brings the project's window forward.`}>
      <Row label="Notifications" hint="The master switch for every toast below.">
        <Switch label="Notifications" checked={notifications.enabled} onChange={(checked) => setNotifications({ enabled: checked })} />
      </Row>
      <Row dimmed={off} label="Session finished" hint="A session ended its turn and waits for your next prompt.">
        <Switch label="Session finished" disabled={off} checked={notifications.onDone} onChange={(checked) => setNotifications({ onDone: checked })} />
      </Row>
      <Row dimmed={off} label="Session needs you" hint="A tool call has run suspiciously long: likely a permission prompt.">
        <Switch label="Session needs you" disabled={off} checked={notifications.onWaiting} onChange={(checked) => setNotifications({ onWaiting: checked })} />
      </Row>
      <Row dimmed={off} label="Per-session cooldown" hint="Minimum time between two toasts for the same session.">
        <NumberField
          label="Per-session cooldown in seconds"
          unit="s"
          min={0}
          disabled={off}
          value={Math.round(notifications.cooldownMs / 1000)}
          onCommit={(seconds) => setNotifications({ cooldownMs: seconds * 1000 })}
        />
      </Row>
      <div className={`st-events${off ? ' dimmed' : ''}`}>
        <h3 className="st-subhead">Sprint events</h3>
        <div className="st-toggles">
          {SCRUM_NOTIFICATION_KINDS.map((kind) => (
            <div className="st-toggle" key={kind}>
              <span>{SCRUM_NOTIFICATION_LABEL[kind]}</span>
              <Switch
                label={SCRUM_NOTIFICATION_LABEL[kind]}
                disabled={off}
                checked={settings.scrumNotifications[kind]}
                onChange={(checked) =>
                  void apply({ ...settings, scrumNotifications: { ...settings.scrumNotifications, [kind]: checked } })
                }
              />
            </div>
          ))}
        </div>
        <p className="st-note">One toast per event. The first scan after a start announces nothing.</p>
      </div>
    </Section>
  );
}
