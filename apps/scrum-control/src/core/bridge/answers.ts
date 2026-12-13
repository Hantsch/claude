/**
 * The King's answers to a plan's questions, as the court's ideas answer carries them (CONCEPT §15):
 * each is checked field by field; one that does not fit is dropped and counted, never written.
 * Nothing here touches a disk or the network.
 */

import { BRIDGE_LIMITS, type BridgePlanAnswer } from './contract.ts';

const CARD_ID = /^A\d+$/;
const chars = (text: string): number => [...text].length;

/** The answers that fit, in the order sent, the first per project and card only; `dropped` counts the rest. */
export function readAnswers(raw: unknown): { answers: BridgePlanAnswer[]; dropped: number } {
  const all = typeof raw === 'object' && raw !== null ? (raw as { answers?: unknown }).answers : undefined;
  if (!Array.isArray(all)) return { answers: [], dropped: 0 };
  const answers: BridgePlanAnswer[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  const id = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '' && chars(value) <= BRIDGE_LIMITS.id;
  for (const entry of all) {
    const o = typeof entry === 'object' && entry !== null && !Array.isArray(entry) ? (entry as Record<string, unknown>) : null;
    const fits =
      o !== null &&
      id(o.project) &&
      id(o.idea) &&
      typeof o.card === 'string' &&
      CARD_ID.test(o.card) &&
      typeof o.text === 'string' &&
      o.text.trim() !== '' &&
      chars(o.text) <= BRIDGE_LIMITS.answer;
    const key = fits ? `${o.project as string}\n${o.card as string}` : '';
    if (!fits || seen.has(key)) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    answers.push({ project: o.project as string, idea: o.idea as string, card: o.card as string, text: o.text as string });
  }
  return { answers, dropped };
}
