/**
 * What the app reads out of the session logs: how much was worked on which project and when
 * (the Statistics view), and when a project was last worked on (the Projects view). Type-only,
 * so the renderer's TS project may import it (`tsconfig.web.json`); everything that reads the
 * disk lives next to it in `core/activity`.
 *
 * Only times, counts and token numbers are kept. No prompt, no answer and no tool output ever
 * leaves the transcript.
 */

/** One project on one day. */
export interface ActivityCell {
  /**
   * How long at least one session of the project was at work, in ms. Per project: two projects
   * at work at the same moment both count it, so the cells of a day can add up to more than a day.
   */
  activeMs: number;
  /** Sessions started on that day. */
  sessions: number;
  /** Prompts the owner sent. */
  prompts: number;
  /** Output tokens of the sessions themselves; a subagent's own tokens are not in a session's log. */
  tokensOut: number;
}

export interface ActivityDay {
  /** Local date, `YYYY-MM-DD`. */
  day: string;
  /** By project key. */
  projects: Record<string, ActivityCell>;
  /**
   * By local hour of the day (24 entries): the ms in which at least one session of any project
   * was at work. Time on the clock, so never more than an hour per entry.
   */
  hours: number[];
  /** Output tokens by model. */
  models: Record<string, number>;
}

/** A project that has session logs: a known project, or the folder a session ran in. */
export interface ActivityProject {
  /** `normalizePathKey(path)`: the same id space as `ProjectView.key` and `RepoProject.key`. */
  key: string;
  name: string;
  path: string;
  /** The newest record of any of its sessions (ms). */
  lastActivityAt: number | null;
}

/** Everything the UI needs of the session logs. Structured-clone safe. */
export interface ActivityReport {
  /** Session logs are being read right now. */
  indexing: boolean;
  /** Progress of the pass in flight: logs read, logs to read. */
  filesDone: number;
  filesTotal: number;
  /** Sessions with at least one record. */
  sessions: number;
  /** When the logs were last looked at (ms); null before the first pass ended. */
  scannedAt: number | null;
  /** Most recently worked on first. */
  projects: ActivityProject[];
  /** Ascending by day; a day without any activity is left out. */
  days: ActivityDay[];
}
