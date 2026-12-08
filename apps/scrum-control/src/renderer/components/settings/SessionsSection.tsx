/** Sessions: which live sessions reach the Active view at all. */

import { Switch } from '../ui/Switch.tsx';
import { Row, Section, type SectionProps } from './shared.tsx';

export function SessionsSection({ settings, apply }: SectionProps): React.JSX.Element {
  const { list } = settings;
  const set = (patch: Partial<typeof list>): void => void apply({ ...settings, list: { ...list, ...patch } });

  return (
    <Section id="sessions" title="Sessions" lead="Which Claude Code sessions count at all. Hidden ones come back when they do something new.">
      <Row label="Hide unused sessions" hint="A window with no prompt yet stays out of the Active view until its first message.">
        <Switch label="Hide unused sessions" checked={list.hideUnusedSessions} onChange={(checked) => set({ hideUnusedSessions: checked })} />
      </Row>
      <Row label="Hide abandoned sessions" hint="A session whose window is gone, while another one runs in the same folder, stays out of the Active view.">
        <Switch label="Hide abandoned sessions" checked={list.hideOrphanSessions} onChange={(checked) => set({ hideOrphanSessions: checked })} />
      </Row>
      <Row label="Hide sessions already done at start" hint="A turn that ended before Scrum Control started is not news: it stays out until it does something new.">
        <Switch label="Hide sessions already done at start" checked={list.hideDoneOnStart} onChange={(checked) => set({ hideDoneOnStart: checked })} />
      </Row>
    </Section>
  );
}
