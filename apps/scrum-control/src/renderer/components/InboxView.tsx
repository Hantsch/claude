/**
 * The Inbox view (CONCEPT §11): every card that waits on the user, across every known project -
 * the active ones and those of the repository folders. The list on the left, the selected card
 * on the right; answering writes into the card's file through main, and that is the only thing
 * this view changes in a project.
 *
 * The view holds what is on screen and nothing else: the list in view, the selection, the note
 * being typed and the steps ticked off. The cards come from `useAppData()`; a navigation target
 * (a project to filter by, a card to select - also one that is snoozed or answered) is applied
 * when it arrives. The order and the keyboard are `lib/inboxModel.ts`.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CardReply } from '../../shared/ipc.ts';
import { api } from '../api.ts';
import { useAppData } from '../data.tsx';
import {
  NO_FILTER,
  ageLabel,
  answerNote,
  answerSummary,
  applyFilter,
  cardSources,
  inboxCounts,
  inboxItems,
  inboxLists,
  inboxProjects,
  inlineParts,
  isFiltered,
  keyAction,
  nextSelection,
  replyLines,
  type InboxFilter,
  type InboxItem,
  type InboxViewId,
} from '../lib/inboxModel.ts';
import { Icon } from './ui/Icon.tsx';
import { ViewHeader } from './ui/ViewHeader.tsx';
import '../inbox.css';

const VIEWS: readonly (readonly [InboxViewId, string])[] = [
  ['open', 'Open'],
  ['later', 'Later'],
  ['answered', 'Answered'],
];

const KINDS: readonly (readonly [InboxFilter['kind'], string])[] = [
  ['', 'All'],
  ['decide', 'Decide'],
  ['do', 'Do'],
  ['look', 'Look'],
];

const EMPTY: Record<InboxViewId, string> = {
  open: 'Nothing waits on you.',
  later: 'Nothing snoozed. Later hides a card in the app only, until tomorrow.',
  answered: 'No answered card. An answered card stays here until the next workflow command closes it.',
};

const IMAGE = /\.(png|jpe?g|gif|webp)$/i;

/** One line saying what just happened, with the way back where there is one. */
interface LastAction {
  ok: boolean;
  text: string;
  undo: { type: 'answer' | 'later'; item: InboxItem } | null;
}

/** The filter outlives the view: a look at another view does not clear it. */
let rememberedFilter: InboxFilter = NO_FILTER;
/**
 * The project filter was set by a link (a card or "Open in Inbox" on a project page), not chosen
 * here. Such a filter ends with the next plain visit (the rail, Ctrl+1), so the Inbox shows every
 * card again - the ones the rail's count is about.
 */
let projectFromLink = false;

function Inline({ text, onCopy }: { text: string; onCopy?: (code: string) => void }): React.JSX.Element {
  return (
    <>
      {inlineParts(text).map((part, index) =>
        part.type === 'code' ? (
          onCopy ? (
            <code key={index} className="cmd" title="Click to copy" onClick={(event) => { event.stopPropagation(); onCopy(part.text); }}>
              {part.text}
            </code>
          ) : (
            <code key={index}>{part.text}</code>
          )
        ) : part.type === 'bold' ? (
          <b key={index}>{part.text}</b>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

function KindChip({ item }: { item: InboxItem }): React.JSX.Element {
  return <span className={`ib-kind ${item.card.kind}`}>{item.card.kind.toUpperCase()}</span>;
}

export function InboxView(): React.JSX.Element {
  const { projects, repo, later, now, target } = useAppData();
  // The lists are re-derived on the data's 5 s beat, so a snooze ends on its own.
  const all = useMemo(() => inboxItems(cardSources(projects, repo), later, now), [projects, repo, later, now]);
  const lists = useMemo(() => inboxLists(all), [all]);
  const counts = inboxCounts(lists);
  const cardProjects = useMemo(() => inboxProjects(all), [all]);

  const [filter, setFilterState] = useState<InboxFilter>(rememberedFilter);
  const setFilter = (next: InboxFilter): void => {
    rememberedFilter = next;
    setFilterState(next);
  };
  // A project whose last card was closed is no filter any more.
  const shownFilter: InboxFilter = cardProjects.some((project) => project.key === filter.project)
    ? filter
    : { ...filter, project: '' };
  const onFilter = (next: InboxFilter): void => {
    if (next.project !== rememberedFilter.project) projectFromLink = false;
    setFilter(next);
  };

  const [view, setView] = useState<InboxViewId>('open');
  const [pending, setPending] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [ticks, setTicks] = useState<Record<string, number[]>>({});
  const [preview, setPreview] = useState(false);
  const [last, setLast] = useState<LastAction | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  const [lightbox, setLightbox] = useState<{ src: string; path: string } | null>(null);
  const noteField = useRef<HTMLInputElement | null>(null);
  const rows = useRef<HTMLDivElement | null>(null);

  const visible = applyFilter(lists[view], shownFilter);
  const selectedKey = nextSelection(visible, selected, index);
  const position = visible.findIndex((item) => item.key === selectedKey);
  const current = position < 0 ? null : (visible[position] ?? null);
  const draft = current === null ? '' : (drafts[current.key] ?? '');
  const ticked = current === null ? [] : (ticks[current.key] ?? []);

  // A navigation target: filter by its project, and select its card once the card is known. The
  // view is mounted by the very navigation that names it, so the target present at mount counts.
  const seenTarget = useRef<typeof target | null>(null);
  useEffect(() => {
    if (target === seenTarget.current || target.tab !== 'inbox') return;
    seenTarget.current = target;
    if (target.cardKey !== null) {
      setFilter({ ...NO_FILTER, project: target.projectKey ?? '' });
      projectFromLink = target.projectKey !== null;
      setPending(target.cardKey);
    } else if (target.projectKey !== null) {
      setFilter({ ...rememberedFilter, project: target.projectKey });
      projectFromLink = true;
      setIndex(0);
      setSelected(null);
    } else if (projectFromLink) {
      setFilter({ ...rememberedFilter, project: '' });
      projectFromLink = false;
      setIndex(0);
    }
  }, [target]);

  // The card a target named, in whichever list it is in (open, snoozed or answered).
  useEffect(() => {
    if (pending === null) return;
    const list = (['open', 'later', 'answered'] as const).find((id) => lists[id].some((item) => item.key === pending));
    if (list === undefined) return;
    setPending(null);
    setView(list);
    setSelected(pending);
    setIndex(Math.max(0, lists[list].findIndex((item) => item.key === pending)));
  }, [pending, lists]);

  // A card that left the list hands the selection to the one that took its place.
  useEffect(() => {
    if (selectedKey !== selected) setSelected(selectedKey);
    if (position >= 0 && position !== index) setIndex(position);
  }, [selectedKey, selected, position, index]);

  useEffect(() => {
    rows.current?.querySelector('.ib-row.selected')?.scrollIntoView({ block: 'nearest' });
  }, [selectedKey]);

  // The screenshots of the card in view, loaded once each.
  useEffect(() => {
    if (current === null) return;
    current.card.evidence.forEach((path, at) => {
      const id = `${current.key}:${at}`;
      if (!IMAGE.test(path) || id in thumbs) return;
      setThumbs((known) => ({ ...known, [id]: null }));
      void api.getCardEvidence(current.projectKey, current.card.id, at).then((src) => {
        setThumbs((known) => ({ ...known, [id]: src }));
      });
    });
  }, [current, thumbs]);

  const show = (next: InboxViewId): void => {
    setView(next);
    setSelected(null);
    setIndex(0);
  };

  const select = (item: InboxItem | undefined): void => {
    if (item === undefined) return;
    setSelected(item.key);
    setIndex(Math.max(0, visible.findIndex((other) => other.key === item.key)));
  };

  const answer = async (item: InboxItem, reply: CardReply): Promise<void> => {
    const result = await api.answerCard(item.projectKey, item.card.id, reply);
    const summary = replyLines(item.card, reply)[0] ?? '';
    setLast({
      ok: result.ok,
      text: result.ok ? `${item.projectName} ${item.card.id} answered: ${summary} → ${item.card.path}` : result.message,
      undo: result.ok ? { type: 'answer', item } : null,
    });
    if (!result.ok) return;
    setDrafts(({ [item.key]: _sent, ...rest }) => rest);
    setTicks(({ [item.key]: _done, ...rest }) => rest);
  };

  const reopen = async (item: InboxItem): Promise<void> => {
    const result = await api.reopenCard(item.projectKey, item.card.id);
    setLast({
      ok: result.ok,
      text: result.ok ? `${item.projectName} ${item.card.id} is open again: the answer is removed from its file.` : result.message,
      undo: null,
    });
    if (!result.ok) return;
    setView('open');
    setSelected(item.key);
  };

  const snooze = async (item: InboxItem, isLater: boolean): Promise<void> => {
    await api.setCardLater(item.projectKey, item.card.id, isLater);
    setLast({
      ok: true,
      text: isLater
        ? `${item.projectName} ${item.card.id} snoozed until tomorrow, in the app only.`
        : `${item.projectName} ${item.card.id} is back in the open list.`,
      undo: isLater ? { type: 'later', item } : null,
    });
    if (!isLater) {
      setView('open');
      setSelected(item.key);
    }
  };

  const discuss = async (item: InboxItem): Promise<void> => {
    const result = await api.discussCard(item.projectKey, item.card.id);
    setLast({ ok: result.ok, text: result.message, undo: null });
  };

  const copy = (code: string): void => {
    void api.copyText(code);
    setLast({ ok: true, text: `Copied: ${code}`, undo: null });
  };

  const undoLast = (): void => {
    const undo = last?.undo ?? null;
    if (undo === null) return;
    if (undo.type === 'answer') void reopen(undo.item);
    else void snooze(undo.item, false);
  };

  const tick = (item: InboxItem, step: number): void => {
    setTicks((known) => {
      const on = known[item.key] ?? [];
      return { ...known, [item.key]: on.includes(step) ? on.filter((n) => n !== step) : [...on, step] };
    });
  };

  const openEvidence = async (item: InboxItem, at: number): Promise<void> => {
    const path = item.card.evidence[at];
    if (path === undefined) return;
    const src = thumbs[`${item.key}:${at}`];
    if (typeof src === 'string') {
      setLightbox({ src, path });
      return;
    }
    const result = await api.openCardEvidence(item.projectKey, item.card.id, at);
    setLast({ ok: result.ok, text: result.message, undo: null });
  };

  const send = (item: InboxItem): void => {
    if (draft.trim() !== '') void answer(item, { text: draft });
  };

  // The keys of the tab. Reads the latest state through a ref, so the listener is set up once.
  const onKey = useRef<(event: KeyboardEvent) => void>(() => undefined);
  onKey.current = (event) => {
    if (event.key === 'Escape' && lightbox !== null) {
      event.preventDefault();
      setLightbox(null);
      return;
    }
    const target = event.target;
    const typing = target instanceof HTMLElement && target.matches('input, textarea, select');
    if (typing || lightbox !== null || event.ctrlKey || event.metaKey || event.altKey) return;
    // A focused button keeps its own Enter.
    if (event.key === 'Enter' && target instanceof HTMLElement && target.closest('button, a') !== null) return;
    const action = keyAction(event.key, current, draft);
    if (action === null) return;
    if (action.type === 'undo') {
      if (current?.card.status === 'answered') void reopen(current);
      else if (last?.undo) undoLast();
      else return;
    } else if (action.type === 'move') {
      select(visible[Math.max(0, Math.min(visible.length - 1, Math.max(position, 0) + action.delta))]);
    } else if (current === null) {
      return;
    } else if (action.type === 'answer') {
      void answer(current, action.reply);
    } else if (action.type === 'tick') {
      tick(current, action.step);
    } else if (action.type === 'later') {
      void snooze(current, !current.isLater);
    } else if (action.type === 'discuss') {
      void discuss(current);
    } else if (action.type === 'evidence') {
      const image = current.card.evidence.findIndex((path) => IMAGE.test(path));
      void openEvidence(current, image < 0 ? 0 : image);
    } else {
      noteField.current?.focus();
    }
    event.preventDefault();
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent): void => onKey.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const holding = view === 'open' ? visible.filter((item) => item.card.holds !== null) : [];
  const rest = view === 'open' ? visible.filter((item) => item.card.holds === null) : visible;

  const row = (item: InboxItem): React.JSX.Element => {
    const card = item.card;
    const isAnswered = card.status === 'answered';
    const holds = card.holds !== null && !isAnswered;
    return (
      <div
        key={item.key}
        className={`ib-row${holds ? ' holds' : ''}${item.key === selectedKey ? ' selected' : ''}`}
        role="option"
        aria-selected={item.key === selectedKey}
        onClick={() => select(item)}
      >
        <KindChip item={item} />
        <span className="title"><Inline text={card.title} /></span>
        <span className="age" title={card.created === null ? undefined : `created ${card.created}`}>{ageLabel(item.ageDays)}</span>
        <span className="l2">
          <span>{item.projectName}</span>
          {holds ? (
            <><span className="sep">·</span><span className="holds-mark">⚠ {card.holds}</span></>
          ) : (
            <>
              {card.story !== null && <><span className="sep">·</span><span className="faint">story {card.story}</span></>}
              {card.sprint !== null && <><span className="sep">·</span><span className="faint">{card.sprint}</span></>}
            </>
          )}
          {isAnswered && (
            <>
              <span className="ok">✓</span>
              <span className="answer">{answerSummary(card)}</span>
              <button type="button" onClick={(event) => { event.stopPropagation(); void reopen(item); }}>Undo</button>
            </>
          )}
          {view === 'later' && (
            <button type="button" onClick={(event) => { event.stopPropagation(); void snooze(item, false); }}>Wake</button>
          )}
        </span>
      </div>
    );
  };

  return (
    <div className="view fill">
      <ViewHeader
        title="Inbox"
        subtitle={
          counts.open === 0
            ? 'Nothing waits on you'
            : `${counts.open} open card${counts.open === 1 ? '' : 's'}${counts.holding > 0 ? ` - ${counts.holding} hold${counts.holding === 1 ? 's' : ''} work` : ''}`
        }
      >
        {cardProjects.length > 1 && (
          <select
            aria-label="Project"
            value={shownFilter.project}
            onChange={(event) => { onFilter({ ...shownFilter, project: event.target.value }); setIndex(0); }}
          >
            <option value="">All projects</option>
            {cardProjects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.name}
              </option>
            ))}
          </select>
        )}
      </ViewHeader>
      <div className="view-body ib">
      <div className="ib-list">
        <div className="ib-head">
          <div className="seg" role="tablist" aria-label="Cards">
            {VIEWS.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => show(id)}>
                {label} <span className="n">{lists[id].length}</span>
              </button>
            ))}
          </div>
          <div className="ib-filters">
            {KINDS.map(([id, label]) => (
              <button key={id} type="button" className={shownFilter.kind === id ? 'on' : ''} onClick={() => { onFilter({ ...shownFilter, kind: id }); setIndex(0); }}>
                {label}
              </button>
            ))}
            <span className="spacer" />
            <button
              type="button"
              className={`ib-toggle${shownFilter.holdsOnly ? ' on' : ''}`}
              aria-pressed={shownFilter.holdsOnly}
              onClick={() => { onFilter({ ...shownFilter, holdsOnly: !shownFilter.holdsOnly }); setIndex(0); }}
            >
              <Icon name="alert" size={12} /> Holds work only
            </button>
          </div>
        </div>
        <div className="ib-rows" role="listbox" aria-label={`${view} cards`} ref={rows}>
          {visible.length === 0 ? (
            isFiltered(shownFilter) && lists[view].length > 0 ? (
              <div className="empty">
                No card matches the filter.
                <br />
                <br />
                <button type="button" onClick={() => onFilter(NO_FILTER)}>Show all</button>
              </div>
            ) : (
              <div className="empty">{EMPTY[view]}</div>
            )
          ) : (
            <>
              {holding.length > 0 && <div className="ib-group holds">⚠ Holds work · {holding.length}</div>}
              {holding.map(row)}
              {view === 'open' && rest.length > 0 && (
                <div className="ib-group">
                  Work goes on · {rest.length}
                  <span className="hint">nothing waits for these</span>
                </div>
              )}
              {rest.map(row)}
            </>
          )}
        </div>
        <div className={`ib-last${last === null ? ' quiet' : ''}`}>
          {last === null ? (
            <span className="txt">An answer is written into the card's file in the project. Nothing else is.</span>
          ) : (
            <>
              {last.ok && last.undo?.type === 'answer' && <span className="ok">✓</span>}
              <span className="txt" title={last.text}>{last.text}</span>
              <span className="spacer" />
              {last.undo !== null && (
                <button type="button" onClick={undoLast}>Undo <span className="kbd">Z</span></button>
              )}
            </>
          )}
        </div>
      </div>

      <div className="ib-pane">
        {current === null ? (
          <div className="empty" style={{ margin: 'auto' }}>{visible.length === 0 ? '' : 'No card selected.'}</div>
        ) : (
          <>
            <div className="ib-scroll">
              <CardPane
                item={current}
                draft={draft}
                ticked={ticked}
                preview={preview}
                thumbs={thumbs}
                noteField={noteField}
                onDraft={(text) => setDrafts((known) => ({ ...known, [current.key]: text }))}
                onAnswer={(reply) => void answer(current, reply)}
                onSend={() => send(current)}
                onReopen={() => void reopen(current)}
                onLater={() => void snooze(current, !current.isLater)}
                onDiscuss={() => void discuss(current)}
                onTick={(step) => tick(current, step)}
                onCopy={copy}
                onEvidence={(at) => void openEvidence(current, at)}
                onPreview={() => setPreview(!preview)}
              />
            </div>
            <div className="ib-card-keys">
              <span><span className="kbd">↑</span><span className="kbd">↓</span> card</span>
              {current.card.status === 'open' && (
                <>
                  <span>
                    <span className="kbd">1–9</span> {current.card.kind === 'decide' ? 'pick an option' : 'tick a step'}
                  </span>
                  <span><span className="kbd">⏎</span> {current.card.kind === 'decide' ? 'take the recommendation' : 'done'}</span>
                  <span><span className="kbd">N</span> note</span>
                </>
              )}
              {current.card.evidence.length > 0 && <span><span className="kbd">E</span> evidence</span>}
              <span><span className="kbd">Z</span> undo</span>
            </div>
          </>
        )}
      </div>

      {lightbox !== null && (
        <div className="lightbox" onClick={() => setLightbox(null)}>
          <figure>
            <img src={lightbox.src} alt={lightbox.path} />
            <figcaption>
              <span className="mono">{lightbox.path}</span>
              <span className="spacer" />
              <span><span className="kbd">Esc</span> closes</span>
            </figcaption>
          </figure>
        </div>
      )}
      </div>
    </div>
  );
}

interface CardPaneProps {
  item: InboxItem;
  draft: string;
  ticked: number[];
  preview: boolean;
  thumbs: Record<string, string | null>;
  noteField: React.RefObject<HTMLInputElement | null>;
  onDraft: (text: string) => void;
  onAnswer: (reply: CardReply) => void;
  onSend: () => void;
  onReopen: () => void;
  onLater: () => void;
  onDiscuss: () => void;
  onTick: (step: number) => void;
  onCopy: (code: string) => void;
  onEvidence: (at: number) => void;
  onPreview: () => void;
}

function CardPane(props: CardPaneProps): React.JSX.Element {
  const { item, draft, ticked } = props;
  const card = item.card;
  const isOpen = card.status === 'open';
  const note = draft.trim() === '' ? {} : { note: draft };
  // The file already has text under Answer but still says `status: open`.
  const found = isOpen ? card.answer : null;

  return (
    <article className={`ib-card ${card.kind}${isOpen ? '' : ' done'}`}>
      <header className="ib-card-head">
        <KindChip item={item} />
        <span className="proj">{item.projectName}</span>
        {card.story !== null && (
          <>
            <span className="sep">·</span>
            <span className="story">story {card.story}{card.storyTitle === null ? '' : ` ${card.storyTitle}`}</span>
          </>
        )}
        {card.sprint !== null && <><span className="sep">·</span><span>{card.sprint}</span></>}
        {item.ageDays !== null && (
          <><span className="sep">·</span><span title={`created ${card.created ?? ''}`}>{ageLabel(item.ageDays)}</span></>
        )}
        {item.isLater && <span className="ib-badge" title="Snoozed in the app only">later</span>}
        <span className="spacer" />
        <span className="id mono">{card.id}</span>
      </header>

      {card.holds !== null && (
        <div className="ib-card-holds">
          <b>⚠ Holds work</b>
          <span>{card.holds} until you answer</span>
        </div>
      )}

      <h2 className="ib-card-title"><Inline text={card.title} /></h2>

      <div className="ib-card-rows">
        <div className="sec">
          <div className="lbl">Context</div>
          <div className="val ib-card-ctx">
            {card.context.map((paragraph, at) => (
              <p key={at}><Inline text={paragraph} /></p>
            ))}
          </div>
        </div>

        <div className="sec">
          <div className="lbl">
            Task <small>{card.kind === 'decide' ? 'choose one' : card.kind === 'do' ? 'by hand' : 'by eye'}</small>
          </div>
          <div className="val">
            {card.kind === 'decide' ? (
              <div className="opts">
                {card.options.map((option) => {
                  const tag = (
                    <>
                      {option.number === 1 && <span className="tag">recommended</span>}
                      {card.assumed === option.number && <span className="tag"><i>work went on with this</i></span>}
                    </>
                  );
                  const body = (
                    <>
                      <span><span className="label"><Inline text={option.label} /></span>{tag}</span>
                      {isOpen && option.number === 1 && <span className="kbd enter" title="Enter takes the recommendation">⏎</span>}
                      {option.text !== '' && <span className="detail"><Inline text={option.text} /></span>}
                    </>
                  );
                  if (!isOpen) {
                    const chosen = card.answer?.option === option.number;
                    return (
                      <div key={option.number} className={`opt ${chosen ? 'chosen' : 'passed'}`}>
                        <span className="kbd">{chosen ? '✓' : option.number}</span>
                        {body}
                      </div>
                    );
                  }
                  return (
                    <button
                      key={option.number}
                      type="button"
                      className={`opt${option.number === 1 ? ' rec' : ''}`}
                      onClick={() => props.onAnswer({ option: option.number, ...note })}
                    >
                      <span className="kbd">{option.number}</span>
                      {body}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <ol className="steps">
                  {card.steps.map((step, at) => {
                    const on = ticked.includes(at + 1);
                    return (
                      <li
                        key={at}
                        className={`step${on ? ' on' : ''}`}
                        role="checkbox"
                        aria-checked={on}
                        onClick={() => isOpen && props.onTick(at + 1)}
                      >
                        <span className="kbd">{on ? '✓' : at + 1}</span>
                        <span className="text"><Inline text={step} onCopy={props.onCopy} /></span>
                      </li>
                    );
                  })}
                </ol>
                {card.expect !== null && (
                  <div className="expect">
                    <b>Expect</b>
                    <span><Inline text={card.expect} /></span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="sec">
          <div className="lbl">Evidence</div>
          <div className="val">
            <div className="ev">
              {card.evidence.length === 0 && <span className="none">none</span>}
              {card.evidence.map((path, at) => {
                const src = props.thumbs[`${item.key}:${at}`];
                return typeof src === 'string' ? (
                  <button key={at} type="button" className="thumb" title="Open larger (E)" onClick={() => props.onEvidence(at)}>
                    <img src={src} alt={path} />
                  </button>
                ) : (
                  <span key={at} className="ev-file mono" title="Open the file" onClick={() => props.onEvidence(at)}>{path}</span>
                );
              })}
            </div>
          </div>
        </div>

        <div className="sec">
          <div className="lbl">Answer</div>
          <div className="val">
            {isOpen ? (
              <>
                {found !== null && (
                  <div className="ib-found">
                    The file already has text under Answer, and still says <span className="mono">status: open</span>:
                    <div className="lines">{[answerSummary(card), ...answerNote(card)].join('\n')}</div>
                    <button
                      type="button"
                      onClick={() =>
                        props.onAnswer(
                          found.option !== null
                            ? { option: found.option, note: found.note.join('\n') }
                            : found.isDone
                              ? { isDone: true, note: found.note.join('\n') }
                              : { text: found.note.join('\n') },
                        )
                      }
                    >
                      Mark as answered
                    </button>
                  </div>
                )}
                <div className="ans">
                  {card.kind !== 'decide' && (
                    <button type="button" className="btn primary" onClick={() => props.onAnswer({ isDone: true, ...note })}>
                      Done <span className="kbd">⏎</span>
                    </button>
                  )}
                  <button
                    type="button"
                    title={item.isLater ? 'Back into the open list' : 'Snoozed in the app only, until tomorrow. Nothing is written to the project.'}
                    onClick={props.onLater}
                  >
                    {item.isLater ? 'Wake' : 'Later'} <span className="kbd">L</span>
                  </button>
                  <button
                    type="button"
                    title={
                      item.hasWindow
                        ? "Brings the project's VS Code window forward and copies a line that names this card, to paste into its session"
                        : "Starts VS Code on the project and copies a line that names this card, to paste into its session"
                    }
                    onClick={props.onDiscuss}
                  >
                    Discuss <span className="kbd">D</span>
                  </button>
                  <input
                    ref={props.noteField}
                    type="text"
                    placeholder="Note, or your own answer"
                    aria-label="Note, or your own answer"
                    value={draft}
                    onChange={(event) => props.onDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        props.onSend();
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                    }}
                  />
                  <button type="button" disabled={draft.trim() === ''} onClick={props.onSend}>Send</button>
                </div>
                <div className="dest">
                  {draft.trim() !== '' ? (
                    <>
                      Enter sends the text as your answer.{' '}
                      {card.kind === 'decide' ? 'Esc, then a number, sends it as a note with that option.' : 'Done sends it as a note.'}
                    </>
                  ) : (
                    <>
                      Writes <span className="mono">{card.path}</span> · <span className="mono">status: answered</span>
                    </>
                  )}
                  <button type="button" className="link" title="The lines the app writes into the card's file" onClick={props.onPreview}>
                    {props.preview ? 'hide' : 'show'}
                  </button>
                </div>
                {props.preview && (
                  <pre className="diff">
                    <span className="del">- status: open</span>{'\n'}
                    <span className="add">+ status: answered</span>{'\n'}
                    {'  ## Answer\n'}
                    {(draft.trim() === '' ? ['<your choice, Done, or your text>'] : replyLines(card, { text: draft })).map((line, at) => (
                      <span key={at} className="add">+ {line}{'\n'}</span>
                    ))}
                  </pre>
                )}
              </>
            ) : (
              <>
                <div className="answered">
                  <span className="ok">✓</span>
                  <span className="what">
                    <b>{answerSummary(card)}</b>
                    {answerNote(card).map((line, at) => (
                      <div key={at} className="note">{line}</div>
                    ))}
                  </span>
                  <button type="button" title="Sets the card back to status: open and removes the answer from its file" onClick={props.onReopen}>
                    Undo <span className="kbd">Z</span>
                  </button>
                </div>
                <div className="dest">
                  Written to <span className="mono">{card.path}</span> · <span className="mono">status: answered</span> · the next
                  workflow command closes it
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
