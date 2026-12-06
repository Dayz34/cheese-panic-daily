import type { Action, Level, MouseClass } from './game';

export type BestRun = {
  points: number;
  ticks: number;
  cls: MouseClass;
  caught: boolean;
};

export type LeaderEntry = {
  rank: number;
  username: string;
  points: number;
  ticks: number;
  cls: MouseClass;
  me: boolean;
};

export type Colony = {
  today: number; // food the whole community delivered on this heist
  goal: number; // the next milestone
  thieves: number; // players on this heist
  allTime: number;
};

/** Today's best route, to race against. */
export type Ghost = { username: string; cls: MouseClass; points: number; ticks: number; actions: Action[] };

export type InitResponse = {
  type: 'init';
  postId: string;
  day: string;
  today: string; // the server's UTC day, so an old post knows it is an archive
  level: Level;
  username: string | null;
  streak: number;
  bestStreak: number;
  best: BestRun | null;
  rank: number | null;
  colony: Colony;
  top: LeaderEntry[];
  commented: boolean;
  ghost: Ghost | null;
  /** where thieves were caught today: x, y, how many times */
  fallen: [number, number, number][];
};

export type SubmitRequest = { cls: MouseClass; actions: Action[] };

export type SubmitResponse = {
  type: 'submit';
  points: number;
  ticks: number;
  caught: boolean;
  improved: boolean;
  best: BestRun | null;
  rank: number | null;
  streak: number;
  bestStreak: number;
  colony: Colony;
  top: LeaderEntry[];
  loggedIn: boolean;
  /** the thief's new subreddit flair, when this run changed it */
  flair: string | null;
  /** today's #1 route after this run, to watch */
  ghost: Ghost | null;
};

export type CommentRequest = { text: string };
export type OkResponse = { ok: boolean; message?: string };

export const COLONY_MILESTONES = [25, 60, 120, 250, 500, 1000, 2000, 5000, 10000];

export function colonyGoal(today: number): number {
  for (const m of COLONY_MILESTONES) if (today < m) return m;
  return Math.ceil((today + 1) / 5000) * 5000;
}
