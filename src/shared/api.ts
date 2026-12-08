export type LeaderboardEntry = {
  rank: number;
  username: string;
  moves: number;
  seconds: number;
};

export type MyResult = {
  moves: number;
  seconds: number;
  rank: number;
  shared: boolean;
};

export type PlayerStats = {
  streak: number;
  bestStreak: number;
  solvedDays: number;
};

export type InitResponse = {
  type: 'init';
  postId: string;
  dayKey: string;
  number: number;
  par: number;
  isToday: boolean;
  username: string | null;
  solvers: number;
  leaderboard: LeaderboardEntry[];
  mine: MyResult | null;
  stats: PlayerStats | null;
};

export type SolveRequest = {
  dayKey: string;
  moves: number[];
  seconds: number;
};

export type SolveResponse = {
  type: 'solve';
  improved: boolean;
  mine: MyResult;
  solvers: number;
  leaderboard: LeaderboardEntry[];
  stats: PlayerStats;
};

export type ShareRequest = {
  dayKey: string;
};

export type ShareResponse = {
  type: 'share';
  commentId: string;
};

export type ErrorResponse = {
  status: 'error';
  message: string;
};
