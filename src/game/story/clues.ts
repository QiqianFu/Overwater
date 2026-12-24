import { lines, story, text } from './text';

export interface Clue { id: string; title: string; text: string; after?: string }

/** The papers of the story as the backpack knows them. The first is the letter from the wreck. */
export const clues: Clue[] = story.papers.map((p) => ({ id: p.id, title: text(`${p.id}.title`), text: p.pages.map((_, i) => lines(`${p.id}.${i}`).join('\n')).join('\n') }));
/** The page of notes that the player keeps by himself. */
export const NOTES = 'story.notes';
