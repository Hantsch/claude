/**
 * The bridge between the PC and the court: the PC (Scrum Control) reports the state of the projects
 * the King ticked there. Only the PC connects; nothing travels back except data. This file is the
 * one contract both sides are tested against. It exists twice, byte for byte: here is the source,
 * Scrum Control's `apps/scrum-control/src/core/bridge/contract.ts` is the copy, and both sides'
 * tests pin the sha256 of the LF-normalised file, so a change on one side alone turns a test red.
 * The examples under `examples/` are shared the same way.
 *
 * Pure: no imports, no DOM, no Node, so it can be used as it is.
 */

export const BRIDGE_CONTRACT_VERSION = 3;
/** A report of any of these versions is accepted; the fields added later are refused in the older ones. */
export const BRIDGE_CONTRACTS_ACCEPTED: readonly number[] = [1, 2, 3];

/** Routes outside the session gate, by bridge key as bearer token. */
export const BRIDGE_API_PREFIX = "/api/bridge";
export const BRIDGE_REPORT_PATH = `${BRIDGE_API_PREFIX}/report`;
/** GET: the ideas the King released for the projects this key reported (616). */
export const BRIDGE_IDEAS_PATH = `${BRIDGE_API_PREFIX}/ideas`;
/** POST `{ id, path }`: the PC wrote the idea into the project's intake. */
export const BRIDGE_IDEAS_CONFIRM_PATH = `${BRIDGE_API_PREFIX}/ideas/confirm`;
/** POST `{ project, card }`: the PC wrote the King's answer into the plan's file (version 3). */
export const BRIDGE_ANSWERS_CONFIRM_PATH = `${BRIDGE_API_PREFIX}/answers/confirm`;
/** The King's side (session gate): list, create (POST with a name) and revoke (DELETE `<path>/<id>`) the keys. */
export const BRIDGE_KEYS_PATH = "/api/bridge-keys";

export const BRIDGE_LIMITS = {
  /** The whole request body, in bytes. */
  reportBytes: 256 * 1024,
  projects: 30,
  sprints: 20,
  stories: 200,
  cards: 100,
  intake: 200,
  /** Characters of a key, a project key, a story, sprint, card or intake id. */
  id: 80,
  name: 120,
  title: 200,
  /** Characters of a stage, milestone or status word. */
  word: 60,
  techDebt: 100000,
  /** Reports one key may send per minute; a wrong key counts against `refusedPerMinute` instead. */
  reportsPerMinute: 6,
  /** Requests per minute of one key on every other route (fetching ideas, confirming one). */
  requestsPerMinute: 60,
  /** Characters of the path the PC confirms. */
  path: 300,
  /** Requests with no or a wrong key the route answers per minute, all callers together. */
  refusedPerMinute: 30,
  keys: 8,
  keyName: 60,
  /** Stories of one intake item (version 2). */
  ideaStories: 20,
  /** Idea files of one project (version 2). */
  ideaFiles: 50,
  /** Characters of an idea file's summary. */
  summary: 300,
  /** Plan results of one project (version 3). */
  plans: 50,
  planStories: 20,
  planPhases: 10,
  /** Assumptions and questions of one plan, each. */
  planLines: 20,
  /** Characters of a plan's why, a story's sentence and an assumption. */
  sentence: 300,
  phaseText: 600,
  question: 500,
  /** Characters of one answer the King gave to a plan's question. */
  answer: 4000,
} as const;

export const BRIDGE_RELEASE_VERDICTS = ["yes", "NO", "UNVERIFIED", "unknown"] as const;
export type BridgeReleaseVerdict = (typeof BRIDGE_RELEASE_VERDICTS)[number];
/** The columns of the court's idea board (version 3); the first two are where a released idea can stand. */
export const BRIDGE_IDEA_COLUMNS = ["bereit", "konzept", "offen", "umgesetzt", "abgenommen"] as const;
export type BridgeIdeaColumn = (typeof BRIDGE_IDEA_COLUMNS)[number];
export const BRIDGE_CARD_KINDS = ["decide", "do", "look"] as const;
export type BridgeCardKind = (typeof BRIDGE_CARD_KINDS)[number];

export type BridgeSprint = { id: string; title: string; status: string; storiesDone: number; storiesTotal: number };
export type BridgeStory = { id: string; title: string; status: string };
export type BridgeCard = { id: string; kind: BridgeCardKind; title: string; holdsWork: boolean };
/** A story that grew out of an idea (version 2); `doneOn` is when its sprint was done, a moment (`BRIDGE_MOMENT`). */
export type BridgeIdeaStory = { id: string; title: string; status: string; sprint: string | null; doneOn: string | null };
/** An idea the court released, as the project's intake holds it: `story` names the story that took it, once there is one. `stories` is version 2. */
export type BridgeIntakeItem = { id: string; status: string; story: string | null; stories?: BridgeIdeaStory[] };
/** The project's last release (version 2); `date` is when it was cut, a moment (`BRIDGE_MOMENT`), null when the PC does not know it. */
export type BridgeLastRelease = { version: string; date: string | null };

/**
 * A moment: a day `YYYY-MM-DD`, or a day and the PC's local clock time `YYYY-MM-DDTHH:MM`. Both moments of one
 * report come from the same PC clock, so they compare as text without a time zone.
 */
export const BRIDGE_MOMENT = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;

/**
 * Released means: done, and its sprint was done before the release was cut. With a clock time on both sides the
 * exact order decides (a sprint done after a release of the same day is not in it); with only a day known, the
 * same day counts.
 */
export function isStoryReleased(story: Pick<BridgeIdeaStory, "status" | "doneOn">, lastRelease: BridgeLastRelease | null | undefined): boolean {
  if (story.status !== "done" || story.doneOn === null || !lastRelease || lastRelease.date === null) return false;
  const done = story.doneOn;
  const cut = lastRelease.date;
  if (done.length > 10 && cut.length > 10) return done <= cut;
  return done.slice(0, 10) <= cut.slice(0, 10);
}

/** An idea file of the project, as the PC read it: no path and no body, only what the court shows. `date` is `YYYY-MM-DD`. */
export type BridgeIdeaFile = { id: string; title: string; summary: string; date: string | null; stories: BridgeIdeaStory[]; intake: string | null };

export type BridgeProject = {
  /** Stable on the PC, chosen there; the register's key. */
  key: string;
  name: string;
  sensitive: boolean;
  stage: string;
  milestone: string | null;
  sprints: BridgeSprint[];
  stories: BridgeStory[];
  cards: BridgeCard[];
  techDebt: number;
  release: BridgeReleaseVerdict;
  /** When the PC read the repository, ISO 8601. */
  readAt: string;
  /** Optional from contract version 1 on: the state of the ideas released to this project. Absent means not reported, not empty. */
  intake?: BridgeIntakeItem[];
  /** Version 2 only. Absent means not reported; null means the project has no release yet. */
  lastRelease?: BridgeLastRelease | null;
  /** Version 2 only. The idea files the project holds; absent means not reported. */
  ideas?: BridgeIdeaFile[];
  /** Version 3 only. The result of the PC's planning of each card; absent means not reported. */
  plans?: BridgePlan[];
};

export type BridgePlanStory = { id: string; title: string; sentence: string };
export type BridgePlanPhase = { number: number; title: string; text: string };
/** `card` is the question's own card when the PC made one for it, else null. */
export type BridgePlanQuestion = { text: string; card: string | null };
/** What the PC planned for a card: stories, or a concept (then `concept` is the path of its file). */
export type BridgePlan = {
  card: string;
  from: "intake" | "idea";
  choice: "stories" | "concept";
  why: string;
  stories: BridgePlanStory[];
  phases: BridgePlanPhase[];
  assumptions: string[];
  questions: BridgePlanQuestion[];
  concept: string | null;
};

export type BridgeReport = { contract: number; projects: BridgeProject[] };

/** The register's row: a project as last reported, and when it arrived. */
export type RegisteredProject = BridgeProject & {
  receivedAt: string;
  /** True once a later report of the same key left the project out. */
  notReported: boolean;
};

export type BridgeKeyInfo = { id: string; name: string; createdAt: string; lastReportAt: string | null };
export type BridgeKeyList = { keys: BridgeKeyInfo[] };
export type BridgeKeyCreated = BridgeKeyInfo & { key: string };

export type BridgeRefusal = "no-key" | "bad-key" | "wrong-method" | "too-large" | "invalid-json" | "unknown-contract" | "bad-report" | "rate-limit" | "unwritable" | "bad-confirm" | "unknown-idea" | "not-released" | "unknown-answer";

/**
 * An idea the King released, as the PC fetches it. Only this travels: never the conversation it came from.
 * `place` is its 1-based place among the court's not discarded ideas of the same project, in the King's order.
 */
export type BridgeIdea = {
  id: string;
  project: string;
  title: string;
  text: string;
  /** Who told it; null for a proposal of the Projektmeister (then `proposal` is true). */
  teller: "king" | "queen" | null;
  proposal: boolean;
  /** When the idea was told, ISO 8601. */
  at: string;
  /** The column the card stands in (version 3); absent in an older answer. */
  column?: "bereit" | "konzept";
  /** When the idea was released, ISO 8601; null for a card in Konzept (version 3), which is not released yet. */
  releasedAt: string | null;
  place: number;
};
/**
 * `order` is the King's order of each reported project's open ideas, first place first: a court idea by its id (`idee-N`),
 * an idea file by its bare slug, as the project knows it. Absent in an older answer.
 * `columns` (version 3) has the length of `ids`: the column of each id at the same index; absent in an older answer.
 */
export type BridgeIdeaOrder = { project: string; ids: string[]; columns?: BridgeIdeaColumn[] };
/** The King's answer to a question of a plan, as the PC fetches it (version 3); `card` is an answer card `A<number>`. */
export type BridgePlanAnswer = { project: string; idea: string; card: string; text: string };
export type BridgeIdeaList = { ideas: BridgeIdea[]; order?: BridgeIdeaOrder[]; answers?: BridgePlanAnswer[] };
/** What the PC sends after writing the idea's file: `path` is where, relative to the repository. */
export type BridgeIdeaConfirm = { id: string; path: string };
/** `changed` is false when the idea was confirmed before; the stored path is then the first one. */
export type BridgeIdeaConfirmed = { id: string; state: "im Projekt" | "übernommen" | "im Projekt verworfen"; path: string; changed: boolean };

export type BridgeConfirmCheck = { ok: true; confirm: BridgeIdeaConfirm } | { ok: false; reasons: string[] };

export function checkBridgeConfirm(raw: unknown): BridgeConfirmCheck {
  if (!isObject(raw)) return { ok: false, reasons: ["the confirmation is not an object"] };
  const reasons: string[] = [];
  for (const k of Object.keys(raw)) if (k !== "id" && k !== "path") reasons.push(`unknown field "${k}"`);
  const text = (name: string, v: unknown, max: number): void => {
    if (typeof v !== "string" || v.trim() === "" || length(v) > max) reasons.push(`${name}: a text of 1 to ${max} characters expected`);
  };
  text("id", raw.id, BRIDGE_LIMITS.id);
  text("path", raw.path, BRIDGE_LIMITS.path);
  // Relative to the repository: the court shows it and never opens it, but an absolute or climbing path is a wrong one.
  if (typeof raw.path === "string" && (/^([/\\]|[A-Za-z]:)/.test(raw.path) || raw.path.split(/[/\\]/).includes("..") || raw.path.includes("\0"))) reasons.push("path: relative to the repository, without \"..\" expected");
  return reasons.length === 0 ? { ok: true, confirm: { id: raw.id as string, path: raw.path as string } } : { ok: false, reasons };
}
/** What the PC sends after writing the answer into the plan's file. */
export type BridgeAnswerConfirm = { project: string; card: string };
export type BridgeAnswerConfirmCheck = { ok: true; confirm: BridgeAnswerConfirm } | { ok: false; reasons: string[] };

export function checkBridgeAnswerConfirm(raw: unknown): BridgeAnswerConfirmCheck {
  if (!isObject(raw)) return { ok: false, reasons: ["the confirmation is not an object"] };
  const reasons: string[] = [];
  for (const k of Object.keys(raw)) if (k !== "project" && k !== "card") reasons.push(`unknown field "${k}"`);
  for (const name of ["project", "card"] as const) {
    const v = raw[name];
    if (typeof v !== "string" || v.trim() === "" || length(v) > BRIDGE_LIMITS.id) reasons.push(`${name}: a text of 1 to ${BRIDGE_LIMITS.id} characters expected`);
  }
  return reasons.length === 0 ? { ok: true, confirm: { project: raw.project as string, card: raw.card as string } } : { ok: false, reasons };
}
export type BridgeError = { error: BridgeRefusal; reasons?: string[] };
export type BridgeAccepted = { receivedAt: string; projects: number };
export type BridgeKeyRouteError = { error: "not-king" | "bad-name" | "too-many-keys" | "unknown-key" | "bad-request" };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const length = (s: string): number => [...s].length;

export type BridgeCheck = { ok: true; report: BridgeReport } | { ok: false; error: "unknown-contract" | "bad-report"; reasons: string[] };

/** Strict: a field the contract does not name is refused, so a typo on the PC shows up on the first report. */
export function checkBridgeReport(raw: unknown): BridgeCheck {
  if (!isObject(raw)) return { ok: false, error: "bad-report", reasons: ["the report is not an object"] };
  if (typeof raw.contract !== "number" || !BRIDGE_CONTRACTS_ACCEPTED.includes(raw.contract)) {
    return { ok: false, error: "unknown-contract", reasons: [`contract: version ${BRIDGE_CONTRACTS_ACCEPTED.join(" or ")} expected, got ${typeof raw.contract === "number" ? raw.contract : "none"}`] };
  }
  const reasons: string[] = [];
  const L = BRIDGE_LIMITS;
  const only = (where: string, o: Record<string, unknown>, allowed: readonly string[]): void => {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) reasons.push(`${where}: unknown field "${k}"`);
  };
  const text = (where: string, v: unknown, max: number): v is string => {
    if (typeof v !== "string" || v.trim() === "" || length(v) > max) {
      reasons.push(`${where}: a text of 1 to ${max} characters expected`);
      return false;
    }
    return true;
  };
  const count = (where: string, v: unknown, max: number): v is number => {
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > max) {
      reasons.push(`${where}: a whole number from 0 to ${max} expected`);
      return false;
    }
    return true;
  };
  const time = (where: string, v: unknown): v is string => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) || Number.isNaN(Date.parse(v))) {
      reasons.push(`${where}: an ISO 8601 time expected`);
      return false;
    }
    return true;
  };
  const day = (where: string, v: unknown): v is string => {
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
      reasons.push(`${where}: a day as YYYY-MM-DD expected`);
      return false;
    }
    return true;
  };
  const moment = (where: string, v: unknown): void => {
    if (typeof v !== "string" || !BRIDGE_MOMENT.test(v) || Number.isNaN(Date.parse(v))) reasons.push(`${where}: a moment as YYYY-MM-DD or YYYY-MM-DDTHH:MM expected`);
  };
  const v2 = raw.contract >= 2;
  const v3 = raw.contract >= 3;
  const list = (where: string, v: unknown, max: number, each: (row: Record<string, unknown>, at: string) => void): void => {
    if (!Array.isArray(v)) return void reasons.push(`${where}: a list expected`);
    if (v.length > max) return void reasons.push(`${where}: at most ${max} entries`);
    v.forEach((row, i) => (isObject(row) ? each(row, `${where}[${i}]`) : reasons.push(`${where}[${i}]: an object expected`)));
  };

  only("report", raw, ["contract", "projects"]);
  const keys = new Set<string>();
  list("projects", raw.projects, L.projects, (p, at) => {
    only(at, p, ["key", "name", "sensitive", "stage", "milestone", "sprints", "stories", "cards", "techDebt", "release", "readAt", "intake", ...(v2 ? ["lastRelease", "ideas"] : []), ...(v3 ? ["plans"] : [])]);
    if (text(`${at}.key`, p.key, L.id)) {
      // The register is a plain object keyed by this value.
      if (p.key === "__proto__") reasons.push(`${at}.key: "__proto__" is not allowed`);
      if (keys.has(p.key)) reasons.push(`${at}.key: "${p.key}" appears twice`);
      keys.add(p.key);
    }
    text(`${at}.name`, p.name, L.name);
    if (typeof p.sensitive !== "boolean") reasons.push(`${at}.sensitive: true or false expected`);
    text(`${at}.stage`, p.stage, L.word);
    if (p.milestone !== null) text(`${at}.milestone`, p.milestone, L.word);
    list(`${at}.sprints`, p.sprints, L.sprints, (s, sat) => {
      only(sat, s, ["id", "title", "status", "storiesDone", "storiesTotal"]);
      text(`${sat}.id`, s.id, L.id);
      text(`${sat}.title`, s.title, L.title);
      text(`${sat}.status`, s.status, L.word);
      const done = count(`${sat}.storiesDone`, s.storiesDone, L.stories);
      const total = count(`${sat}.storiesTotal`, s.storiesTotal, L.stories);
      if (done && total && (s.storiesDone as number) > (s.storiesTotal as number)) reasons.push(`${sat}: storiesDone is above storiesTotal`);
    });
    list(`${at}.stories`, p.stories, L.stories, (s, sat) => {
      only(sat, s, ["id", "title", "status"]);
      text(`${sat}.id`, s.id, L.id);
      text(`${sat}.title`, s.title, L.title);
      text(`${sat}.status`, s.status, L.word);
    });
    list(`${at}.cards`, p.cards, L.cards, (c, cat) => {
      only(cat, c, ["id", "kind", "title", "holdsWork"]);
      text(`${cat}.id`, c.id, L.id);
      if (!(BRIDGE_CARD_KINDS as readonly unknown[]).includes(c.kind)) reasons.push(`${cat}.kind: one of ${BRIDGE_CARD_KINDS.join(", ")} expected`);
      text(`${cat}.title`, c.title, L.title);
      if (typeof c.holdsWork !== "boolean") reasons.push(`${cat}.holdsWork: true or false expected`);
    });
    count(`${at}.techDebt`, p.techDebt, L.techDebt);
    if (!(BRIDGE_RELEASE_VERDICTS as readonly unknown[]).includes(p.release)) reasons.push(`${at}.release: one of ${BRIDGE_RELEASE_VERDICTS.join(", ")} expected`);
    time(`${at}.readAt`, p.readAt);
    const ideaStories = (where: string, v: unknown): void => {
      list(where, v, L.ideaStories, (st, sat) => {
        only(sat, st, ["id", "title", "status", "sprint", "doneOn"]);
        text(`${sat}.id`, st.id, L.id);
        text(`${sat}.title`, st.title, L.title);
        text(`${sat}.status`, st.status, L.word);
        if (st.sprint !== null) text(`${sat}.sprint`, st.sprint, L.id);
        if (st.doneOn !== null) moment(`${sat}.doneOn`, st.doneOn);
      });
    };
    if (p.intake !== undefined) {
      list(`${at}.intake`, p.intake, L.intake, (i, iat) => {
        only(iat, i, ["id", "status", "story", ...(v2 ? ["stories"] : [])]);
        text(`${iat}.id`, i.id, L.id);
        text(`${iat}.status`, i.status, L.word);
        if (i.story !== null) text(`${iat}.story`, i.story, L.id);
        if (i.stories !== undefined) {
          ideaStories(`${iat}.stories`, i.stories);
        }
      });
    }
    if (p.ideas !== undefined) {
      list(`${at}.ideas`, p.ideas, L.ideaFiles, (f, fat) => {
        only(fat, f, ["id", "title", "summary", "date", "stories", "intake"]);
        if (text(`${fat}.id`, f.id, L.id) && !/^[a-z0-9][a-z0-9-]*$/.test(f.id)) reasons.push(`${fat}.id: lower-case letters, digits and hyphens expected`);
        text(`${fat}.title`, f.title, L.name);
        text(`${fat}.summary`, f.summary, L.summary);
        if (f.date !== null) day(`${fat}.date`, f.date);
        ideaStories(`${fat}.stories`, f.stories);
        if (f.intake !== null) text(`${fat}.intake`, f.intake, L.id);
      });
    }
    if (p.plans !== undefined) {
      list(`${at}.plans`, p.plans, L.plans, (pl, pat) => {
        only(pat, pl, ["card", "from", "choice", "why", "stories", "phases", "assumptions", "questions", "concept"]);
        text(`${pat}.card`, pl.card, L.id);
        if (pl.from !== "intake" && pl.from !== "idea") reasons.push(`${pat}.from: intake or idea expected`);
        if (pl.choice !== "stories" && pl.choice !== "concept") reasons.push(`${pat}.choice: stories or concept expected`);
        text(`${pat}.why`, pl.why, L.sentence);
        list(`${pat}.stories`, pl.stories, L.planStories, (st, sat) => {
          only(sat, st, ["id", "title", "sentence"]);
          text(`${sat}.id`, st.id, L.id);
          text(`${sat}.title`, st.title, L.title);
          text(`${sat}.sentence`, st.sentence, L.sentence);
        });
        list(`${pat}.phases`, pl.phases, L.planPhases, (ph, hat) => {
          only(hat, ph, ["number", "title", "text"]);
          if (typeof ph.number !== "number" || !Number.isInteger(ph.number) || ph.number < 1) reasons.push(`${hat}.number: a whole number from 1 expected`);
          text(`${hat}.title`, ph.title, L.title);
          text(`${hat}.text`, ph.text, L.phaseText);
        });
        const lines = (where: string, v: unknown, each: (s: unknown, sat: string) => void): void => {
          if (!Array.isArray(v)) return void reasons.push(`${where}: a list expected`);
          if (v.length > L.planLines) return void reasons.push(`${where}: at most ${L.planLines} entries`);
          v.forEach((x, i) => each(x, `${where}[${i}]`));
        };
        lines(`${pat}.assumptions`, pl.assumptions, (x, xat) => void text(xat, x, L.sentence));
        lines(`${pat}.questions`, pl.questions, (x, xat) => {
          if (!isObject(x)) return void reasons.push(`${xat}: an object expected`);
          only(xat, x, ["text", "card"]);
          text(`${xat}.text`, x.text, L.question);
          if (x.card !== null) text(`${xat}.card`, x.card, L.id);
        });
        if (pl.concept !== null) text(`${pat}.concept`, pl.concept, L.path);
      });
    }
    if (p.lastRelease !== undefined && p.lastRelease !== null) {
      const lr = p.lastRelease;
      if (!isObject(lr)) reasons.push(`${at}.lastRelease: an object or null expected`);
      else {
        only(`${at}.lastRelease`, lr, ["version", "date"]);
        text(`${at}.lastRelease.version`, lr.version, L.word);
        if (lr.date !== null) moment(`${at}.lastRelease.date`, lr.date);
      }
    }
  });
  return reasons.length === 0 ? { ok: true, report: raw as unknown as BridgeReport } : { ok: false, error: "bad-report", reasons: reasons.slice(0, 20) };
}
