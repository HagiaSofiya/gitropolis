export interface Repo {
  id: number;
  name: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  sizeKb: number;
  archived: boolean;
  fork: boolean;
  pushedAt: string;
  createdAt: string;
  topics: string[];
  htmlUrl: string;
}

/** `exact: false` means the count is an estimate from size/stars/age. */
export interface CommitInfo {
  count: number;
  exact: boolean;
}

export interface Activity {
  /** Public events in the last 30 days. */
  events30d: number;
  /** PushEvents in the last 30 days. */
  pushes30d: number;
}

export interface Quota {
  remaining: number;
  limit: number;
  /** Unix epoch milliseconds when the window resets. */
  resetAt: number;
}

export type DataSource = 'live' | 'sample';

export interface UserCity {
  login: string;
  avatarUrl: string | null;
  /** Public repos on the account, before forks are filtered and the cap applied. */
  totalRepos: number;
  repos: Repo[];
  commits: Record<number, CommitInfo>;
  activity: Activity;
  source: DataSource;
}

export type Weather = 'sunny' | 'cloudy' | 'fog' | 'rain';
