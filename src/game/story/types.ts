export type Hour = 'noon' | 'sunset' | 'dusk' | 'night';
export type Places = Record<Hour, string | null>;
export interface PersonData { id: string; name: string; at: Places; after?: { when: string[]; at: Places }[]; pose?: Partial<Record<Hour, string>>; idle: string[] }
export interface PaperData { id: string; step: string; title: string; pages: string[][] }
export interface ThingData { id: string; step: string; place: string; name: string; when: string[]; times?: Hour[]; text: string[]; after?: string[]; gives?: string; sets?: string[] }
export interface HintData { delay: number }
export interface StepData { id: string; title: string; before: string[]; note: string[]; hint1: HintData & { by: string; lines: string[] }; hint2: HintData & { text: string } }
/** One thing to say: what the player chooses, what follows, and what can be asked next. */
export interface Line {
  id: string; option?: string; lines: string[]; when?: string[]; sets?: string[]; gives?: string; options?: Line[]; choice?: string; rotate?: boolean;
  /** What has to happen before a sentence, by its number. */ cues?: Record<string, string>;
  /** Not in the list: it starts by itself when this happens. */ auto?: string;
  /** The talk is over afterwards. */ end?: boolean;
}
export interface Root extends Line { step: string; person: string; place: string | string[]; times?: Hour[] }
export interface StoryData {
  places: { id: string; name: string }[]; persons: PersonData[]; steps: StepData[]; papers: PaperData[]; objects: ThingData[]; dialogues: Root[]; ui: Record<string, string>;
}
