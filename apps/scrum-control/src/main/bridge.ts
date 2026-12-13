/**
 * The bridge to the court (CONCEPT §15): the app's third outbound request, and the only module
 * that talks to the kingdom. Out goes data only: a report of the projects the owner ticked, built
 * by the pure `buildReport` and checked against the contract before it leaves, and the
 * confirmation of an idea's file. In comes one thing the app acts on: the ideas the King released
 * for the ticked projects. Each is checked field by field and handed to the one writer
 * (`intake.ts`, passed in) as a new file in the project's intake folder; only then is it confirmed.
 *
 *  - Off by default, and nothing is sent while it is off or has no key or address.
 *  - The only URLs ever contacted are the configured origin plus the contract's report, ideas and
 *    confirm paths; redirects are refused, so an answer cannot lead the key elsewhere.
 *  - The transport is Chromium's (`net.fetch`), which trusts the operating system's certificates:
 *    a kingdom on HTTPS with its own CA works once the owner has installed that CA on this PC.
 *    Certificate checks are never switched off and the app has no setting that could.
 *  - A report goes out when the report changed (a few seconds after the change was read), and in
 *    any case every `BRIDGE_INTERVAL_MS` while the app runs. A failure changes nothing but the
 *    status line and is tried again after a growing pause.
 *  - Ideas are fetched after each report that arrived (so in the report's rhythm) and when the owner
 *    presses the button. Only an idea of a ticked project is written; a project whose ai-scrum does
 *    not know the intake gets no file and the idea stays released at court. A confirmation that
 *    fails is made again on the next fetch, which finds the file and writes nothing a second time.
 *  - The court's column of an idea (Konzept or Bereit) follows into its intake file: when an idea
 *    arrives whose file is already there, and for each id the court's order names, also after the
 *    idea was confirmed and is no longer handed out. Only the `column:` line of a file the app
 *    wrote ever changes (`intake.ts` decides that).
 *  - The key is read from the store for each request and put into one header. It is in no log,
 *    no message and no error text.
 */

import { answersConfirmUrl, confirmUrl, ideasUrl, reportUrl } from '../core/bridge/address.ts';
import { BRIDGE_LIMITS, checkBridgeAnswerConfirm, checkBridgeConfirm, checkBridgeReport, type BridgeIdeaColumn, type BridgeReport } from '../core/bridge/contract.ts';
import { readAnswers } from '../core/bridge/answers.ts';
import { confirmPathOf, intakeIdeaOf, intakeNameOf, readIdeas } from '../core/bridge/ideas.ts';
import { bridgeKeys, buildReport, reportFingerprint, type BridgeSource } from '../core/bridge/report.ts';
import type { IntakeIdea } from '../core/scrum/parser.ts';
import type { BridgeIdeaProblem } from '../shared/ipc.ts';
import type { BridgeStore } from './bridgeStore.ts';
import type { CourtAnswerResult } from './cards.ts';
import type { ColumnWrite, IntakeTarget, IntakeWrite, OrderEntry, OrderWrite } from './intake.ts';

/** At least one report in this time while the bridge is on (a constant, not a setting). */
export const BRIDGE_INTERVAL_MS = 5 * 60_000;
/** A change is sent this long after it was read, so a burst of edits is one report. */
export const BRIDGE_CHANGE_DELAY_MS = 3_000;
/** After a failure: 30 s, doubling, at most 15 minutes. */
export const BRIDGE_RETRY_FIRST_MS = 30_000;
export const BRIDGE_RETRY_MAX_MS = 15 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

export const backoffMs = (failures: number): number =>
  Math.min(BRIDGE_RETRY_FIRST_MS * 2 ** Math.max(failures - 1, 0), BRIDGE_RETRY_MAX_MS);

export interface CourtResponse {
  status: number;
  text(): Promise<string>;
}

export type CourtTransport = (
  url: string,
  init: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: string; signal: AbortSignal },
) => Promise<CourtResponse>;

/** Chromium's network stack, loaded when the first report goes out: it is what trusts the system's certificate store. */
export const electronTransport: CourtTransport = async (url, init) => {
  const { net } = await import('electron');
  const response = await net.fetch(url, { ...init, redirect: 'error' });
  return { status: response.status, text: () => readCappedText(response) };
};

/** The most the app reads from the court in one answer; a larger answer is refused, never buffered whole. */
export const COURT_RESPONSE_MAX_BYTES = 2 * 1024 * 1024;

export async function readCappedText(response: { headers: { get(name: string): string | null }; text(): Promise<string> }): Promise<string> {
  if (Number(response.headers.get('content-length')) > COURT_RESPONSE_MAX_BYTES) throw new Error('court answer too large');
  const text = await response.text();
  if (text.length > COURT_RESPONSE_MAX_BYTES) throw new Error('court answer too large');
  return text;
}

/** The words for what the court answered; never contains the key. */
export function refusalMessage(status: number, bodyText: string): string {
  let error = '';
  let reasons: string[] = [];
  try {
    const parsed = JSON.parse(bodyText) as { error?: unknown; reasons?: unknown };
    if (typeof parsed.error === 'string') error = parsed.error;
    if (Array.isArray(parsed.reasons)) reasons = parsed.reasons.filter((r): r is string => typeof r === 'string').slice(0, 3);
  } catch {
    /* not JSON: the status says what there is to say */
  }
  switch (error) {
    case 'no-key':
    case 'bad-key':
      return 'The court refused the key. Create a new one in the Hofkanzlei (bridge to the PC) and enter it here.';
    case 'unknown-contract':
      return 'The court does not understand this report version. Update Scrum Control or the kingdom.';
    case 'bad-report':
      return `The court refused the report: ${reasons.join('; ') || 'it does not fit the contract'}.`;
    case 'rate-limit':
      return 'The court asked to slow down; the report is tried again.';
    case '':
      return `The court answered with status ${status}.`;
    default:
      return `The court refused the report (${error}).`;
  }
}

function failureMessage(error: unknown, key: string): string {
  const text = (error instanceof Error ? error.message : String(error)).split(key).join('[key]');
  if (/CERT|SSL|TLS/i.test(text)) {
    return 'The kingdom\'s certificate is not trusted by this computer. Install the kingdom\'s CA certificate in the system\'s trust store.';
  }
  if (/abort/i.test(text)) return 'The court did not answer in time.';
  return `The court is not reachable (${text.replace(/\s+/g, ' ').slice(0, 120)}).`;
}

export interface BridgeTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const realTimers: BridgeTimers = {
  setTimeout: (fn, ms) => {
    const handle = setTimeout(fn, ms);
    handle.unref?.();
    return handle;
  },
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

/**
 * ORDER.md's entries: an older court's ids without columns stay one plain list; an id the court
 * has moved past Offen (done or accepted) needs no place in the order and is left out.
 */
function orderEntries(ids: readonly string[], columns: readonly BridgeIdeaColumn[] | null): OrderEntry[] {
  if (columns === null) return ids.map((id) => ({ id, column: null }));
  const out: OrderEntry[] = [];
  ids.forEach((id, i) => {
    const column = columns[i];
    if (column === 'bereit' || column === 'konzept' || column === 'offen') out.push({ id, column });
  });
  return out;
}

/** What fetching ideas needs from outside: the one writer, and where a project is on this disk. */
export interface IdeaIntake {
  write(target: IntakeTarget, idea: IntakeIdea): Promise<IntakeWrite>;
  /** Rewrites the project's ORDER.md (the folder is its `ideas-path`). */
  writeOrder?(target: IntakeTarget, entries: readonly OrderEntry[]): Promise<OrderWrite>;
  /** Sets the column line of the intake file the app wrote for this id (the folder is the intake). */
  setColumn?(target: IntakeTarget, id: string, column: 'konzept' | 'bereit'): Promise<ColumnWrite>;
  /** Writes the King's answer into the project's card (the folder is its `asks-path`). */
  answer?(input: { projectPath: string; asksFolder: string; cardId: string; text: string }): Promise<CourtAnswerResult>;
  /** The project root of a repository key, or null when it is not there any more. */
  locate(pathKey: string): string | null;
  /** A file was written into this project: read it again at once. */
  written?(projectPath: string): void;
}

export interface BridgeReporterOptions {
  store: BridgeStore;
  /**
   * The projects read so far, keyed by `pathKey` (the repository's project key); null until the
   * first full scan is done, so a report is never built from a half-read list. Which ones are
   * ticked is decided here, from the store.
   */
  sources: () => readonly BridgeSource[] | null;
  /** Without it no idea is fetched: the reporter only reports. */
  intake?: IdeaIntake;
  transport?: CourtTransport;
  now?: () => number;
  timers?: BridgeTimers;
}

export class BridgeReporter {
  private readonly store: BridgeStore;
  private readonly sources: BridgeReporterOptions['sources'];
  private readonly intake: IdeaIntake | null;
  private readonly transport: CourtTransport;
  private readonly now: () => number;
  private readonly timers: BridgeTimers;
  private lastSent: string | null = null;
  private failures = 0;
  private retryAt = 0;
  private sending = false;
  private collecting = false;
  private collectAgain = false;
  private ideaFailures = 0;
  private ideaRetry: unknown = null;
  private again: 'change' | 'config' | null = null;
  private tick: unknown = null;
  private delayed: unknown = null;
  private retry: unknown = null;
  private disposed = false;

  constructor(options: BridgeReporterOptions) {
    this.store = options.store;
    this.sources = options.sources;
    this.intake = options.intake ?? null;
    this.transport = options.transport ?? electronTransport;
    this.now = options.now ?? Date.now;
    this.timers = options.timers ?? realTimers;
  }

  /** Arms the interval and follows the owner's changes. The first report follows the first full scan (`changed`). */
  start(): void {
    const loop = (): void => {
      this.tick = this.timers.setTimeout(() => {
        void this.report('interval').finally(loop);
      }, BRIDGE_INTERVAL_MS);
    };
    loop();
    this.store.onChange((kind) => {
      if (kind === 'config') void this.report('config');
    });
  }

  /** The projects were read again: a report follows if they changed. */
  changed(): void {
    if (this.disposed || this.delayed !== null) return;
    this.delayed = this.timers.setTimeout(() => {
      this.delayed = null;
      void this.report('change');
    }, BRIDGE_CHANGE_DELAY_MS);
  }

  dispose(): void {
    this.disposed = true;
    for (const handle of [this.tick, this.delayed, this.retry, this.ideaRetry]) if (handle !== null) this.timers.clearTimeout(handle);
    this.tick = this.delayed = this.retry = this.ideaRetry = null;
  }

  /**
   * `interval`: always send. `change`: send when the report differs from the last one that arrived.
   * `config`: the owner changed something, so any wait after a failure ends and the report is sent.
   */
  async report(reason: 'interval' | 'change' | 'config'): Promise<void> {
    try {
      await this.run(reason);
    } catch {
      // Never an unhandled rejection: a fixed sentence, nothing from the error (it could hold the key).
      try {
        this.store.noteResult({ ok: false, error: 'The report could not be built.' });
      } catch {
        /* the status line is all that is lost */
      }
    }
  }

  private async run(reason: 'interval' | 'change' | 'config'): Promise<void> {
    if (this.disposed) return;
    const connection = this.store.connection();
    if (connection === null) {
      // Switched off, or no key or address: nothing leaves, and the next switch-on starts fresh.
      this.lastSent = null;
      this.failures = 0;
      this.retryAt = 0;
      return;
    }
    if (this.sending) {
      if (reason !== 'interval') this.again = reason;
      return;
    }
    if (reason === 'config') {
      this.failures = 0;
      this.retryAt = 0;
    }
    if (this.now() < this.retryAt) return;

    const read = this.sources();
    if (read === null) return;
    const marks = this.store.marks();
    const sources = read.filter((source) => marks[source.pathKey]?.ticked === true);
    const report = buildReport(
      sources.map((source) => ({ ...source, sensitive: marks[source.pathKey]?.sensitive === true })),
      read,
    );
    // Nothing ticked: say so only once, to clear what the court holds from before.
    if (report.projects.length === 0 && !this.store.wasReported()) return;
    const check = checkBridgeReport(report);
    if (!check.ok) {
      this.store.noteResult({ ok: false, error: `The report does not fit the contract: ${check.reasons.slice(0, 2).join('; ')}.` });
      return;
    }
    const print = reportFingerprint(report);
    if (reason === 'change' && print === this.lastSent) return;

    this.sending = true;
    const generation = this.store.generation();
    let reached = false;
    try {
      const error = await this.send(connection, report);
      if (generation !== this.store.generation()) {
        // The owner changed the address, key or switch meanwhile: this outcome belongs to the old setup.
      } else if (error === null) {
        this.lastSent = print;
        this.failures = 0;
        this.retryAt = 0;
        this.store.noteResult({ ok: true, at: this.now(), reported: report.projects.length > 0 });
        reached = true;
      } else {
        this.fail(error);
      }
    } finally {
      this.sending = false;
    }
    // The court only hands out ideas of the projects its latest report named, so ideas follow a report that arrived.
    if (reached) await this.collect();
    const again = this.again;
    this.again = null;
    if (again !== null && !this.disposed) await this.run(again);
  }

  /** The owner pressed the button: a report now (the court needs it first), and the ideas after it. */
  async fetchNow(): Promise<void> {
    await this.report('config');
  }

  /**
   * Fetches the released ideas of the ticked projects, writes each one into its project and
   * confirms it. Never throws. An idea that cannot be written stays released at court and is
   * returned again by the next fetch.
   */
  async collect(): Promise<void> {
    if (this.intake === null || this.disposed) return;
    // A request that arrives while one runs (a retry timer, the button) is not lost: it runs once more after.
    if (this.collecting) {
      this.collectAgain = true;
      return;
    }
    this.collecting = true;
    try {
      await this.collectIdeas(this.intake);
    } catch {
      try {
        this.store.noteIdeas({ ok: false, error: 'The ideas could not be fetched.' });
      } catch {
        /* the status line is all that is lost */
      }
    } finally {
      this.collecting = false;
      if (this.collectAgain) {
        this.collectAgain = false;
        void this.collect();
      }
    }
  }

  private async collectIdeas(intake: IdeaIntake): Promise<void> {
    const connection = this.store.connection();
    const read = this.sources();
    if (connection === null || read === null) return;
    const marks = this.store.marks();
    const ticked = read.filter((source) => marks[source.pathKey]?.ticked === true);
    if (ticked.length === 0) return;
    const keys = bridgeKeys(read);
    const generation = this.store.generation();

    const fetched = await this.call(connection, ideasUrl(connection.origin), 'GET', null);
    if (generation !== this.store.generation()) return;
    if (!fetched.ok) return this.ideasFailed(fetched.message);
    let answer: unknown;
    try {
      answer = JSON.parse(fetched.text);
    } catch {
      answer = null;
    }
    const list = readIdeas(answer);
    if (list === null) return this.ideasFailed('The court sent ideas in a form this version does not understand.');

    const problems = new Map<string, string>();
    let written = 0;
    let unconfirmed = 0;
    for (const idea of list.ideas) {
      const source = ticked.find((candidate) => keys.get(candidate.pathKey) === idea.project);
      if (source === undefined) {
        problems.set(idea.project, 'This project is not ticked here or is not found on this computer; its ideas stay at court.');
        continue;
      }
      const projectPath = intake.locate(source.pathKey);
      const folder = source.snapshot.intakeFolder;
      const path = typeof folder === 'string' ? confirmPathOf(folder, intakeNameOf(idea)) : null;
      if (projectPath === null || path === null) {
        problems.set(source.name, 'Its intake folder cannot be used; its ideas stay at court.');
        continue;
      }
      const outcome = await intake.write({ projectPath, folder }, intakeIdeaOf(idea));
      if (!outcome.ok) {
        problems.set(
          source.name,
          outcome.reason === 'unknown-intake'
            ? 'Its ai-scrum does not know the intake yet. Run /ai-scrum:setup in the project; its ideas stay at court until then.'
            : `${outcome.message} Its ideas stay at court.`,
        );
        continue;
      }
      if (outcome.written) {
        written += 1;
        intake.written?.(projectPath);
      } else if (intake.setColumn !== undefined) {
        // The file was there already: the idea may have moved between Konzept and Bereit since.
        const moved = await intake.setColumn({ projectPath, folder }, idea.id, idea.column ?? 'bereit');
        if (moved.ok && moved.changed) intake.written?.(projectPath);
      }
      if (generation !== this.store.generation()) return;
      const confirmed = await this.confirm(connection, idea.id, path);
      if (!confirmed) unconfirmed += 1;
    }
    for (const entry of list.order) {
      const source = ticked.find((candidate) => keys.get(candidate.pathKey) === entry.project);
      const projectPath = source === undefined ? null : intake.locate(source.pathKey);
      if (source === undefined || projectPath === null) continue;
      const ideasFolder = source.snapshot.ideasFolder;
      // A project without an ideas-path has no place for the order: nothing is written.
      if (typeof ideasFolder === 'string' && intake.writeOrder !== undefined) {
        await intake.writeOrder({ projectPath, folder: ideasFolder }, orderEntries(entry.ids, entry.columns));
      }
      // A confirmed idea is no longer among the ideas handed out: the order is where its later column comes from.
      const intakeFolder = source.snapshot.intakeFolder;
      if (typeof intakeFolder !== 'string' || entry.columns === null || intake.setColumn === undefined) continue;
      let changed = false;
      for (const [i, id] of entry.ids.entries()) {
        const column = entry.columns[i];
        if (column !== 'konzept' && column !== 'bereit') continue;
        const moved = await intake.setColumn({ projectPath, folder: intakeFolder }, id, column);
        if (moved.ok && moved.changed) changed = true;
      }
      if (changed) intake.written?.(projectPath);
    }
    const answerRows: BridgeIdeaProblem[] = [];
    if (intake.answer !== undefined) unconfirmed += await this.collectAnswers(intake.answer, connection, answer, ticked, keys, answerRows, generation);
    if (generation !== this.store.generation()) return;
    const rows: BridgeIdeaProblem[] = [...[...problems].map(([project, reason]) => ({ project, reason })), ...answerRows];
    this.store.noteIdeas({ ok: true, at: this.now(), written, problems: rows });
    if (unconfirmed > 0) this.retryIdeas();
    else this.ideaFailures = 0;
  }

  /** Writes each answer of a ticked project into its card and confirms it; returns how many confirmations failed. */
  private async collectAnswers(
    answer: NonNullable<IdeaIntake['answer']>,
    connection: { origin: string; key: string },
    raw: unknown,
    ticked: readonly BridgeSource[],
    keys: ReadonlyMap<string, string>,
    rows: BridgeIdeaProblem[],
    generation: number,
  ): Promise<number> {
    let unconfirmed = 0;
    for (const one of readAnswers(raw).answers) {
      const source = ticked.find((candidate) => keys.get(candidate.pathKey) === one.project);
      if (source === undefined) continue;
      const projectPath = this.intake?.locate(source.pathKey) ?? null;
      const asksFolder = source.snapshot.asksFolder;
      if (projectPath === null || typeof asksFolder !== 'string') {
        rows.push({ project: source.name, reason: `The answer to ${one.card} was not written: its asks folder cannot be used.` });
        continue;
      }
      const outcome = await answer({ projectPath, asksFolder, cardId: one.card, text: one.text });
      if (generation !== this.store.generation()) return unconfirmed;
      if (outcome.state === 'unknown' || outcome.state === 'refused') {
        rows.push({ project: source.name, reason: `The answer to ${one.card} was not written: ${outcome.message}` });
        continue;
      }
      if (outcome.state === 'written') this.intake?.written?.(projectPath);
      const check = checkBridgeAnswerConfirm({ project: one.project, card: one.card });
      const told = check.ok && (await this.call(connection, answersConfirmUrl(connection.origin), 'POST', JSON.stringify(check.confirm))).ok;
      if (!told) unconfirmed += 1;
    }
    return unconfirmed;
  }

  private ideasFailed(message: string): void {
    this.store.noteIdeas({ ok: false, error: message });
    this.retryIdeas();
  }

  /** A fetch or confirmation failed: the next try comes after a growing pause, and the file written meanwhile is found, not written again. */
  private retryIdeas(): void {
    this.ideaFailures += 1;
    if (this.ideaRetry !== null) this.timers.clearTimeout(this.ideaRetry);
    this.ideaRetry = this.timers.setTimeout(() => {
      this.ideaRetry = null;
      void this.collect();
    }, backoffMs(this.ideaFailures));
  }

  private async confirm(connection: { origin: string; key: string }, id: string, path: string): Promise<boolean> {
    const check = checkBridgeConfirm({ id, path });
    if (!check.ok) return false;
    const answer = await this.call(connection, confirmUrl(connection.origin), 'POST', JSON.stringify(check.confirm));
    return answer.ok;
  }

  private fail(message: string): void {
    this.failures += 1;
    const wait = backoffMs(this.failures);
    this.retryAt = this.now() + wait;
    this.store.noteResult({ ok: false, error: message });
    if (this.retry !== null) this.timers.clearTimeout(this.retry);
    this.retry = this.timers.setTimeout(() => {
      this.retry = null;
      void this.report('interval');
    }, wait);
  }

  /** The report. Null when the court accepted it, else the words for the status line. */
  private async send(connection: { origin: string; key: string }, report: BridgeReport): Promise<string | null> {
    const body = JSON.stringify(report);
    if (Buffer.byteLength(body, 'utf8') > BRIDGE_LIMITS.reportBytes) return 'The report is larger than the court takes.';
    const answer = await this.call(connection, reportUrl(connection.origin), 'POST', body);
    return answer.ok ? null : answer.message;
  }

  /** The one request of this module: every call to the court goes through here. A 200 is `ok`; anything else says why in words. */
  private async call(
    connection: { origin: string; key: string },
    url: string,
    method: 'GET' | 'POST',
    body: string | null,
  ): Promise<{ ok: true; text: string } | { ok: false; message: string }> {
    const controller = new AbortController();
    const timeout = this.timers.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await this.transport(url, {
        method,
        headers: { ...(body === null ? {} : { 'Content-Type': 'application/json' }), Authorization: `Bearer ${connection.key}` },
        ...(body === null ? {} : { body }),
        signal: controller.signal,
      });
      const text = await response.text().catch(() => '');
      return response.status === 200 ? { ok: true, text } : { ok: false, message: refusalMessage(response.status, text) };
    } catch (error) {
      return { ok: false, message: failureMessage(error, connection.key) };
    } finally {
      this.timers.clearTimeout(timeout);
    }
  }
}
