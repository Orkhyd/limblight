import type { ApiTvStatus } from "./api";
import { pad } from "./format";

// Shared by the series pages.
export const STATUS_ORDER: ReadonlyArray<ApiTvStatus> = [
    "watching",
    "planned",
    "completed",
    "dropped",
];

export const STATUS_LABELS: Readonly<Record<ApiTvStatus, string>> = {
    watching: "En cours",
    planned: "À voir",
    completed: "Terminées",
    dropped: "Abandonnées",
};

// Singular, for a member's own standing on a show.
export const STATUS_STANDING: Readonly<Record<ApiTvStatus, string>> = {
    watching: "En cours",
    planned: "À voir",
    completed: "Terminée",
    dropped: "Abandonnée",
};

// The shows of one status, as the series page lists them: the one watched
// most recently first.
export const followsOfStatus = <
    F extends {
        readonly status: ApiTvStatus;
        readonly lastWatchedAt: string | null;
        readonly followedAt: string;
    },
>(
    follows: ReadonlyArray<F>,
    status: ApiTvStatus,
): ReadonlyArray<F> =>
    follows
        .filter((f) => f.status === status)
        .sort((a, b) =>
            (b.lastWatchedAt ?? b.followedAt).localeCompare(
                a.lastWatchedAt ?? a.followedAt,
            ),
        );

// My shows in list order -- the order a swipe on a show's page walks.
export const showOrder = (
    follows: ReadonlyArray<{
        readonly tmdbId: number;
        readonly status: ApiTvStatus;
        readonly lastWatchedAt: string | null;
        readonly followedAt: string;
    }>,
): ReadonlyArray<number> =>
    STATUS_ORDER.flatMap((status) =>
        followsOfStatus(follows, status).map((f) => f.tmdbId),
    );

export const episodeLabel = (season: number, episode: number) =>
    `S${pad(season, 2)}E${pad(episode, 2)}`;
