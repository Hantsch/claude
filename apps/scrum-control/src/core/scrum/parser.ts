/**
 * The one place the app reaches into the scrum-cockpit mod. ai-scrum's file formats are parsed
 * by `plugins/scrum-cockpit/hooks/scan.ts` and by nothing else (CONCEPT §4); everything in
 * `core/scrum` imports the parser and its types through this module, so the long relative
 * path exists once.
 */

export {
  cardAnswerLines,
  currentMilestone,
  intakeFile,
  isArchitectDue,
  orderText,
  parseOrder,
  withIntakeColumn,
  isDebtDue,
  isDone,
  isRunning,
  markdownSections,
  parseCard,
  parseIntake,
  parseDoneIndex,
  refineProgress,
  scan,
  scanDoneStories,
  scanFootprint,
  scanPrototypes,
  scanStory,
  scrumPaths,
  unplannedStories,
  updateHints,
  withCardAnswer,
  withoutCardAnswer,
} from '../../../../../plugins/scrum-cockpit/hooks/scan.ts';
export type { CardReply, IntakeIdea, Reader, TreeFile, TreeReader } from '../../../../../plugins/scrum-cockpit/hooks/scan.ts';
export type {
  Card,
  DoneStory,
  FiledStory,
  Footprint,
  FootprintItem,
  FootprintKind,
  IntakeItem,
  PlanResult,
  Prototype,
  Snapshot,
  Sprint,
  Story,
  StoryBlock,
  StoryDetail,
  StorySection,
} from '../../../../../plugins/scrum-cockpit/types/index';
