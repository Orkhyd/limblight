import type { ApiDuel } from "./duels";
import type { ProfileLayout } from "./profileLayout";
import type { RatingStyle } from "./ratingStyle";
import type { ViewerRole } from "./viewerRole";

export type { ApiDuel } from "./duels";
export type { RatingStyle, RatingStyleKey } from "./ratingStyle";
export type { ViewerRole } from "./viewerRole";

// The JSON contract between ApiServer and the web/ frontend. web/ imports
// this file type-only, so the two sides can't drift apart silently --
// keep it free of runtime imports for that reason. Dates are ISO strings
// (that's what crosses the wire).

export interface ApiPerson {
    readonly id: string;
    readonly name: string;
    readonly avatarUrl: string | null;
}

export interface ApiFilm {
    readonly tmdbId: number;
    readonly title: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
    readonly overview: string | null;
    readonly runtimeMinutes: number | null;
    readonly genres: ReadonlyArray<string>;
    readonly director: string | null;
    readonly tmdbRating: number | null;
    readonly trailerUrl: string | null;
    readonly tags: ReadonlyArray<string>;
    // ISO 3166-1 alpha-2 (historical codes included: SU, XC, YU, DD).
    // Empty while not known yet.
    readonly countries: ReadonlyArray<string>;
    // Entered by hand on the site, not from TMDB (negative tmdbId).
    readonly custom: boolean;
    // The language picked for title and overview ("Changer la langue",
    // TMDB's language-region code), null for TMDB's default.
    readonly language: string | null;
}

export interface ApiSession {
    // `${source}_${position}` -- the same composite key watch_sessions
    // rows are stored under, so it's stable across rebuilds.
    readonly id: string;
    readonly source: string;
    readonly title: string;
    readonly year: number | null;
    readonly tmdbId: number | null;
    readonly watchedAt: string;
    readonly shared: boolean;
    // Chronological ordinal among shared sessions (1 = the first movie
    // ever watched together), null for solo ones -- the same counting
    // /session history's footer uses.
    readonly number: number | null;
    readonly viewerIds: ReadonlyArray<string>;
    // Moved into the group history by its viewer ("Passer en Ensemble")
    // rather than shared by its source or viewer count -- the only kind
    // that can be moved back.
    readonly markedShared: boolean;
    // On an Ensemble session: who also saw this film on their own ("vu
    // à part") -- each solo of it, on the group session closest in date,
    // with its date and id. Shown to everyone; the solo itself stays
    // visible to its owner only.
    readonly apart: ReadonlyArray<{
        readonly personId: string;
        readonly watchedAt: string;
        readonly sessionId: string;
    }>;
    // false while the film was stopped before the end and not picked
    // back up yet (shown dashed); `progress` is how far it got, 0-1.
    readonly finished: boolean;
    readonly progress: number | null;
    // A viewing spread over several days: when its earlier sittings
    // began, oldest first. watchedAt is the latest -- the day it was
    // finished, once it was.
    readonly sittings: ReadonlyArray<string>;
}

export interface ApiReaction {
    readonly sessionId: string;
    readonly tmdbId: number;
    readonly personId: string;
    readonly rating: number | null;
    readonly comment: string | null;
    readonly favoriteCharacter: string | null;
    // The face on it: someone of the cast or crew, or an own image.
    readonly characterPick: ApiCharacterPick | null;
    readonly reactedAt: string;
    // On a solo session (so not counted in the server's rating). Others
    // only ever see one when its author made it public -- then the avis
    // shows, never the session (sessionId points nowhere for them).
    readonly fromSolo: boolean;
    readonly public: boolean;
}

export interface ApiCharacterPick {
    readonly kind: "person" | "image";
    // TMDB person (kind "person")
    readonly personId: number | null;
    readonly name: string | null;
    // the character they play, or their job
    readonly role: string | null;
    readonly photoUrl: string | null;
}

// GET /api/tmdb/credits?tmdbId=: who can be one's favourite character.
export interface ApiFilmCredit {
    readonly personId: number;
    readonly name: string;
    readonly role: string | null;
    readonly photoPath: string | null;
}
export interface ApiFilmCredits {
    readonly cast: ReadonlyArray<ApiFilmCredit>;
    readonly crew: ReadonlyArray<ApiFilmCredit>;
}

export interface ApiTag {
    readonly name: string;
    readonly films: ReadonlyArray<{
        readonly tmdbId: number;
        readonly taggedBy: string;
        readonly taggedAt: string;
    }>;
}

// An ordered list of films (a TMDB collection to start with, or built by
// hand), any member can edit. Films nobody has watched are in it too.
export interface ApiSaga {
    readonly id: string;
    readonly name: string;
    readonly tmdbCollectionId: number | null;
    readonly createdBy: string;
    readonly films: ReadonlyArray<{
        readonly tmdbId: number;
        readonly addedBy: string;
    }>;
}

// A reply under someone's avis (its session + author identify it).
export interface ApiReply {
    readonly id: string;
    readonly sessionId: string;
    readonly avisAuthorId: string;
    readonly authorId: string;
    readonly body: string;
    readonly createdAt: string;
    // when its author last changed it, null if never
    readonly editedAt: string | null;
}

// One of the four reactions on an avis or a reply; target is
// avisTarget / replyTarget (src/web/social.ts).
export interface ApiEmoji {
    readonly target: string;
    readonly sessionId: string;
    readonly personId: string;
    readonly emoji: string;
    readonly at: string;
}

export interface ApiArchive {
    readonly generatedAt: string;
    // Most recent first, dated sessions only (see listDatedWatchSessions).
    readonly sessions: ReadonlyArray<ApiSession>;
    readonly films: Readonly<Record<string, ApiFilm>>;
    readonly people: Readonly<Record<string, ApiPerson>>;
    readonly reactions: ReadonlyArray<ApiReaction>;
    readonly tags: ReadonlyArray<ApiTag>;
    readonly sagas: ReadonlyArray<ApiSaga>;
    // Oldest first.
    readonly replies: ReadonlyArray<ApiReply>;
    readonly emojis: ReadonlyArray<ApiEmoji>;
    // Duels (src/web/duels.ts): the one each séance came from, if any.
    readonly duels: ReadonlyArray<ApiDuel>;
}

// GET /api/event/hotte: films inside the seasonal "La Hotte de la Sorcière
// Verte" sack (from a configured Plex playlist, or empty to fall back to an
// Effectbot saga on the client).
export interface ApiEventFilm {
    readonly key: string;
    readonly tmdbId: number | null;
    readonly title: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
    readonly overview: string | null;
    readonly runtimeMinutes: number | null;
    readonly director: string | null;
    readonly genres: ReadonlyArray<string>;
    readonly rating: number | null;
    // The member who dropped it in the sack themselves, absent on a film
    // that only comes from the Plex playlist.
    readonly addedBy?: string | null;
    // Why it belongs in the sack although TMDB doesn't call it a
    // Christmas film -- shown on the Post-it inside its DVD case.
    readonly justification?: string | null;
    // The DVD box this flim wears, decided and locked by the server
    // (`event_hotte_boxes`) so it is the same case in every browser and
    // tab: `boxIndex` is the one in force (a member's choice, else the
    // matched default), `defaultBoxIndex` what its poster's colour
    // matched, `boxColorHex` that sampled colour. Optional only so the
    // stand-in saga and the demo site, which have no stored box, keep
    // working off the browser's own match.
    readonly boxIndex?: number | null;
    readonly defaultBoxIndex?: number | null;
    readonly boxColorHex?: string | null;
}

export interface ApiEventHotte {
    // "hotte": the films members added themselves, with no Plex playlist
    // configured; "plex": that playlist (members' additions merged in).
    readonly source: "plex" | "hotte" | "fallback";
    readonly playlistTitle: string | null;
    readonly films: ReadonlyArray<ApiEventFilm>;
}

// POST /api/event/hotte/films: a film TMDB doesn't call a Christmas one
// is not stored until the member says why it belongs in the sack, so the
// first call answers with what to ask them about.
export type ApiEventHotteAddResult =
    | {
          readonly needsJustification: true;
          readonly film: {
              readonly tmdbId: number;
              readonly title: string;
              readonly year: number | null;
              readonly posterUrl: string | null;
          };
      }
    | {
          readonly needsJustification: false;
          readonly film: ApiEventFilm;
      };

// POST /api/event/hotte/box: the box now in force for that flim, as the
// server stored it. `boxIndex` back to `defaultBoxIndex` means the
// override was cleared.
export interface ApiEventHotteBoxResult {
    readonly ok: true;
    readonly key: string;
    readonly boxIndex: number;
    readonly defaultBoxIndex: number;
    readonly boxColorHex: string;
}

// GET /api/me/inbox: what others did on your avis and replies, newest
// first. unread counts items after readAt.
export type ApiInboxItem =
    | {
          readonly kind: "emoji";
          readonly at: string;
          readonly by: string;
          readonly emoji: string;
          readonly sessionId: string;
          // null: on your avis itself.
          readonly replyId: string | null;
      }
    | {
          readonly kind: "reply";
          readonly at: string;
          readonly by: string;
          readonly sessionId: string;
          readonly replyId: string;
          readonly avisAuthorId: string;
          readonly body: string;
      }
    | {
          // someone called your attention to a page (src/web/pings.ts)
          readonly kind: "ping";
          readonly id: string;
          readonly at: string;
          readonly by: string;
          readonly route: string;
          readonly label: string;
          readonly note: string | null;
      };

// ---- Séries (docs/features/tv-shows.md) ------------------------------

export type ApiTvStatus = "watching" | "planned" | "completed" | "dropped";

export interface ApiShowSeason {
    readonly number: number;
    readonly name: string;
    readonly episodeCount: number;
    readonly airDate: string | null;
}

// What the lists need to draw a show.
export interface ApiShowCard {
    readonly tmdbId: number;
    readonly title: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
    // TMDB's own word for it ("Returning Series", "Ended"...).
    readonly airing: string | null;
    // When the next episode airs (YYYY-MM-DD), if TMDB knows.
    readonly nextAir: string | null;
    // Episodes aired so far, across real seasons (specials excluded).
    readonly totalEpisodes: number;
    readonly seasons: number;
}

// One member's standing with one show. Someone else's private show never
// reaches the viewer (filtered server-side).
export interface ApiShowFollow {
    readonly personId: string;
    readonly tmdbId: number;
    // "watching" reads "completed" once every episode of a show that has
    // ended is seen (computed, not stored).
    readonly status: ApiTvStatus;
    readonly private: boolean;
    readonly watched: number;
    readonly rating: number | null;
    readonly comment: string | null;
    readonly followedAt: string;
    readonly lastWatchedAt: string | null;
    // The first aired episode not ticked yet, null when caught up.
    readonly next: { readonly season: number; readonly episode: number } | null;
}

// GET /api/shows
// GET /api/shows: the viewer's own shows (the others' are on each show's
// page, not here).
export interface ApiShows {
    // The viewer's Plex side: whether an account is linked (the bot's
    // /history links it) and the automatic sync is on.
    // `imported`: the full history import has been run to the end once
    // (the page then stops offering it; Réglages keeps it).
    readonly plex: {
        readonly linked: boolean;
        readonly auto: boolean;
        readonly imported: boolean;
    };
    readonly shows: Readonly<Record<string, ApiShowCard>>;
    readonly follows: ReadonlyArray<ApiShowFollow>;
}

export interface ApiShowEpisode {
    readonly number: number;
    readonly name: string;
    readonly airDate: string | null;
    readonly runtimeMinutes: number | null;
    // Not aired yet: shown, can't be ticked.
    readonly upcoming: boolean;
}

// GET /api/shows/detail?tmdbId=
export interface ApiShowDetail {
    readonly card: ApiShowCard;
    readonly overview: string | null;
    readonly genres: ReadonlyArray<string>;
    readonly tmdbRating: number | null;
    readonly seasons: ReadonlyArray<{
        readonly number: number;
        readonly name: string;
        readonly airDate: string | null;
        readonly episodes: ReadonlyArray<ApiShowEpisode>;
    }>;
    // The viewer's own ticks, as "season x episode" pairs.
    readonly watched: ReadonlyArray<readonly [number, number]>;
    readonly follows: ReadonlyArray<ApiShowFollow>;
    readonly people: Readonly<Record<string, ApiPerson>>;
}

export interface ApiShowLogEntry {
    readonly tmdbId: number;
    // Everything of the show ticked that day: one episode, a run, several
    // seasons (one line, not dozens).
    readonly seasons: ReadonlyArray<{
        readonly season: number;
        readonly episodes: ReadonlyArray<number>;
        // These episodes are the whole season as aired so far.
        readonly complete: boolean;
    }>;
    readonly watchedAt: string;
    // "plex" (a real play, so the time is real), "manual" (ticked on the
    // site: the moment of the click), or "mixed" for a day with both.
    readonly source: string;
}

// GET /api/shows/log -- the viewer's whole journal, newest first. Whole,
// so the page can search and page it without asking again; the episodes'
// names come separately (ApiSeasonNames), for the lines on screen only.
export interface ApiShowLog {
    readonly entries: ReadonlyArray<ApiShowLogEntry>;
    readonly shows: Readonly<Record<string, ApiShowCard>>;
}

// GET /api/shows/names?seasons=100:1,100:2 -- episode names, by "show:season".
export type ApiSeasonNames = Readonly<
    Record<string, Readonly<Record<string, string>>>
>;

export interface ApiShowCandidate {
    readonly tmdbId: number;
    readonly title: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
}

// ---- Profiles (docs/features/profiles.md) ----------------------------

export interface ApiProfileFilm {
    readonly tmdbId: number;
    readonly title: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
    // A favourite: where a click leads -- the viewer's latest séance of
    // it, else its page on the site (a film of their archive), else TMDB.
    readonly sessionId?: string | null;
    readonly onSite?: boolean;
    // A favourite whose poster its owner chose (posterUrl is that one).
    readonly chosenPoster?: boolean;
}

// GET /api/live/checks: cursors meeting on the site, counted.
export interface ApiLiveChecks {
    readonly total: number;
    readonly people: ReadonlyArray<{
        readonly id: string;
        readonly count: number;
    }>;
    readonly pairs: ReadonlyArray<{
        readonly a: string;
        readonly b: string;
        readonly count: number;
    }>;
}

// A TMDB person: GET /api/tmdb/people?q=, and a profile's altar.
export interface ApiTmdbPerson {
    readonly id: number;
    readonly name: string;
    readonly department: string | null;
    // TMDB's: 1 female, 2 male, 3 non-binary, 0 unknown.
    readonly gender: number;
    readonly photoUrl: string | null;
    readonly knownFor: ReadonlyArray<string>;
}

// Whose taste is closest to whose (src/web/taste.ts), from every rating.
export interface ApiTasteMatch {
    readonly person: ApiPerson;
    // 0-100.
    readonly percent: number;
    // Films both rated.
    readonly common: number;
}
export interface ApiProfileTaste {
    // Everyone with enough films in common with this member, closest
    // first.
    readonly matches: ReadonlyArray<ApiTasteMatch>;
    // For the closest: who *their* closest is (null: not enough films in
    // common with anyone), so the page can say whether it's mutual.
    readonly closestOfClosest: ApiPerson | null;
    // On someone else's profile, the viewer next to them: the match, and
    // its rank among this member's matches (1 = their closest). Null on
    // one's own profile, signed out, or without enough films in common.
    readonly withViewer: (ApiTasteMatch & { readonly rank: number }) | null;
}

// One of a member's comments: the pinned one, or a choice for it.
export interface ApiProfileComment {
    readonly sessionId: string;
    // On a solo (made public): its séance isn't anyone else's to open, so
    // the link goes to the film's page.
    readonly solo: boolean;
    readonly film: ApiProfileFilm;
    readonly comment: string;
    readonly rating: number | null;
    readonly reactedAt: string;
}

// GET /api/me/undated-seen: a film I've seen with no date to put on it.
export interface ApiUndatedSeen {
    readonly tmdbId: number | null;
    readonly title: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
    readonly source: "letterboxd" | "manual";
    readonly markedAt: string;
    readonly rating: number | null;
}

// The show on a profile's "binge watchage actuel" slot. Progress comes from the
// member's own ticks on the Séries pages, so it's there only when they
// follow the show -- and, for anyone else, only when that follow isn't
// private: the show itself they chose to put on display, the episodes
// they've seen not.
export interface ApiProfileCurrentShow {
    readonly card: ApiShowCard;
    readonly progress: {
        readonly status: ApiTvStatus;
        readonly watched: number;
        readonly next: ApiShowFollow["next"];
        readonly lastWatchedAt: string | null;
    } | null;
}

// GET /api/profile?id= -- "null" when there's no such member.
export interface ApiProfile {
    readonly person: ApiPerson;
    readonly isMe: boolean;
    // Whether person.name is one they chose here rather than Discord's.
    readonly customName: boolean;
    // The sentence chosen (the site's id for it), null = the default;
    // "custom" = customSentence, their own.
    readonly template: string | null;
    readonly customSentence: string | null;
    // How it's gendered: "m", "f", null = inclusive writing.
    readonly gender: "m" | "f" | null;
    // Which values fill the holes: 0 the best of each kind, otherwise the
    // seed of a draw among them ("Piocher d'autres tags").
    readonly draw: number;
    // What can fill the sentence's holes, most characteristic first, by
    // kind (genre, theme, director, decade, country), up to TRAIT_POOL
    // each. From all their ratings.
    readonly traits: Readonly<Record<string, ReadonlyArray<string>>>;
    // The films behind each value, by kind then value, best rated first:
    // shown on hovering a hole. Only films whose rating is public, except
    // on one's own profile.
    readonly traitFilms: Readonly<
        Record<string, Readonly<Record<string, ReadonlyArray<ApiProfileFilm>>>>
    >;
    readonly favorites: ReadonlyArray<ApiProfileFilm>;
    // Their five shows (links to the show's page).
    readonly favoriteShows: ReadonlyArray<ApiProfileFilm>;
    // How their page is arranged (src/web/profileLayout.ts).
    readonly layout: ProfileLayout;
    // The show they're in the middle of ("Binge watchage actuel").
    readonly currentShow: ApiProfileCurrentShow | null;
    // The person on their altar (an actor, a director...), if any.
    readonly idol: ApiTmdbPerson | null;
    // The picture behind the top of their page, picked among their top
    // film's or top show's backdrops; none: their top film's own.
    readonly backdrop?: string | null;
    // Their duels (src/web/duels.ts): a medal per win, oldest first.
    readonly duels: {
        readonly wins: ReadonlyArray<
            ApiDuel & {
                // the film it won (the séance's)
                readonly title: string;
                readonly posterUrl: string | null;
            }
        >;
        readonly losses: number;
    };
    readonly taste: ApiProfileTaste;
    // Their countries (src/web/countryTaste.ts), from every rating: how
    // much they like each one's films, best first, for the map; `home`
    // the first with enough films, for the pin under their name.
    readonly countries: {
        readonly mean: number | null;
        readonly list: ReadonlyArray<{
            readonly code: string;
            readonly films: number;
            readonly average: number;
            readonly score: number;
        }>;
        readonly home: string | null;
        // The films behind each country, best rated first: every one of
        // theirs on their own profile, else those rated publicly.
        readonly films: Readonly<Record<string, ReadonlyArray<ApiRatedFilm>>>;
    };
    // "Contre l'avis du groupe" (src/web/divergence.ts): their ratings
    // furthest above and below the others'. Public ratings only, theirs
    // and the others' -- every rating of theirs on their own profile.
    readonly divergent: {
        readonly more: ReadonlyArray<ApiDivergentFilm>;
        readonly less: ReadonlyArray<ApiDivergentFilm>;
    };
    // "Sa note en un mot", from public ratings (src/web/ratingStyle.ts);
    // null below MIN_RATINGS_FOR_STYLE.
    readonly ratingStyle: RatingStyle | null;
    // ...and the role next to it, from how they watch
    // (src/web/viewerRole.ts): "Binge-watcheuse impitoyable".
    readonly viewerRole: ViewerRole | null;
    readonly pinned: ApiProfileComment | null;
    // Their comments that can be pinned (public ones) -- on one's own
    // profile only, null on anyone else's.
    readonly comments: ReadonlyArray<ApiProfileComment> | null;
    readonly stats: {
        // Séances of the Ensemble they were at.
        readonly seen: number;
        // Films they've seen, all told (solos, films seen with no date).
        readonly films: number;
        // Public ratings given, and their average.
        readonly rated: number;
        readonly average: number | null;
    };
}

// A film on a profile with their rating, and the séance a click opens
// (theirs the viewer can see, else the viewer's own; null: none, TMDB).
export interface ApiRatedFilm {
    readonly film: ApiProfileFilm;
    readonly rating: number;
    readonly sessionId: string | null;
}

export interface ApiDivergentFilm {
    readonly film: ApiProfileFilm;
    readonly mine: number;
    readonly group: number;
    readonly raters: number;
    readonly sessionId: string | null;
}

export interface ApiInbox {
    readonly readAt: string | null;
    readonly unread: number;
    readonly items: ReadonlyArray<ApiInboxItem>;
}

// Where a request stands: "available" once its file is in, else what
// Radarr/Sonarr say right now.
export type ApiRequestState =
    | { readonly state: "available" }
    | { readonly state: "downloading"; readonly percent: number }
    // some of a season's episodes in already
    | { readonly state: "partial"; readonly have: number; readonly of: number }
    | { readonly state: "searching" }
    // the file there isn't in French: kept, the French audio still to add
    | { readonly state: "kept"; readonly vf?: MuxState }
    // a season nobody could have: not one episode has aired yet
    | { readonly state: "unaired"; readonly airs: string | null }
    | { readonly state: "missing" };

export interface ApiRequest {
    readonly kind: "movie" | "series";
    readonly tmdbId: number;
    // a series' (what cancelling it names); null for a flim
    readonly tvdbId: number | null;
    readonly title: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
    readonly seasonNumber: number | null;
    readonly requesterId: string;
    readonly requestedAt: string;
    // notified flips once the file landed in Plex and the requester was
    // DMed -- i.e. "available".
    readonly available: boolean;
    readonly status: ApiRequestState;
}

// GET /api/requests: the viewer's own requests, everyone's for an admin.
export interface ApiRequests {
    readonly generatedAt: string;
    readonly requests: ReadonlyArray<ApiRequest>;
    readonly people: Readonly<Record<string, ApiPerson>>;
    readonly everyone: boolean;
    // French audio being added (docs/features/french-audio-mux.md): for an
    // admin only, who may start one when this says it can run.
    readonly mux: {
        readonly available: boolean;
        // a French request starts its own job: no button to offer
        readonly automatic: boolean;
        readonly jobs: ReadonlyArray<ApiMuxJob>;
    } | null;
}

// src/frenchMux.ts
export type MuxState =
    | "downloading"
    | "preparing"
    | "ready"
    | "refused"
    | "failed"
    | "applying"
    | "applied"
    | "purged"
    | "restoring"
    | "edit-review";

export interface ApiMuxJob {
    // a film's TMDB id, or a season's "s<tvdbId>-<season>"
    readonly key: string;
    readonly release: string;
    readonly state: MuxState;
    readonly note: string | null;
    readonly offsetSeconds: number | null;
}

// GET /api/requests/search?q=: flims and series in one list.
export interface ApiRequestCandidate {
    readonly kind: "movie" | "series";
    readonly tmdbId: number;
    readonly title: string;
    readonly originalTitle: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
    // the original language's flag, as /req shows it
    readonly flag: string;
}

// GET /api/auth/me. 200 = signed in (or auth off), 401 = no session,
// 403 = signed in but no longer a member of the server.
export interface ApiMe {
    readonly authEnabled: boolean;
    // false when auth is on but DISCORD_CLIENT_SECRET isn't set -- the
    // API then refuses everyone.
    readonly configured?: boolean;
    readonly error?: "not_member" | "plex_no_access";
    readonly user: ApiPerson | null;
    // Signed in with Plex, not Discord (src/web/plexAuth.ts): the Demandes
    // and nothing else.
    readonly guest?: boolean;
    // The dev deployment (tower-dev), so the site can say so.
    readonly dev?: boolean;
    // Holds the Discord admin role: the site's admin tools (attaching an
    // old duel to its séance).
    readonly admin?: boolean;
    // The household's own tools, for admins only (both are behind
    // Pangolin, a friend would only get its login page): limb-rum's host
    // page, where rooms are started, and c-limb's clip editor.
    readonly tools?: {
        readonly limbRum: string;
        readonly cLimb: string;
    };
}

// GET /api/salle (docs/features/c-limb.md): limb-rum's watch rooms.
export interface ApiOpenRoom {
    readonly id: string;
    readonly title: string;
    readonly year: number | null;
    // effectbot's film, when the title matched one (poster, link)
    readonly tmdbId: number | null;
    readonly posterUrl: string | null;
    // seconds
    readonly durationSeconds: number;
    readonly positionSeconds: number;
    readonly playing: boolean;
    readonly startedAt: string;
    readonly viewers: ReadonlyArray<{
        readonly person: ApiPerson;
        readonly status: "ready" | "catching-up" | "stalled" | "lobby";
    }>;
    // effectbot's ticket door: /room/<id>
    readonly joinUrl: string;
}

export interface ApiRoomNight {
    readonly roomId: string;
    // the séance it was recorded under (ApiSession.id); null when it
    // couldn't be (no film match), or the viewer can't see it (a solo)
    readonly sessionId: string | null;
    readonly title: string;
    readonly year: number | null;
    readonly tmdbId: number | null;
    readonly startedAt: string;
    readonly endedAt: string;
    readonly viewerIds: ReadonlyArray<string>;
}

export interface ApiSalle {
    // false: INTERNAL_API_TOKEN isn't set, rooms aren't connected
    readonly enabled: boolean;
    // limb-rum didn't answer (open is then empty, not "nobody")
    readonly unreachable: boolean;
    readonly open: ReadonlyArray<ApiOpenRoom>;
    // most recent first
    readonly recent: ReadonlyArray<ApiRoomNight>;
}

// GET /api/sessions/moments?id=<session id>: the marks made in the
// room(s) of a séance, in film order.
export interface ApiMoment {
    readonly id: number;
    readonly positionSeconds: number;
    readonly person: ApiPerson;
    readonly createdAt: string;
    // c-limb's editor at this frame -- admins only (it's behind Pangolin)
    readonly editUrl: string | null;
}

// POST /api/import/preview: what importing a member's Letterboxd diary
// would do (see src/web/diaryImport.ts for the rules).
export interface PlannedPresence {
    readonly sessionId: string;
    readonly source: string;
    readonly position: number;
    readonly title: string;
    readonly sessionDate: string;
    readonly diaryDate: string;
    // Matched by film alone: the entry sat on a bulk-logged day.
    readonly dateIgnored: boolean;
}

export interface PlannedSolo {
    readonly name: string;
    readonly year: number | null;
    readonly tmdbId: number | null;
    readonly watchedDate: string;
    readonly position: number;
    // Its only date is the day the diary was caught up, not the viewing.
    readonly bulkLogged: boolean;
}

export interface DiaryImportPlan {
    readonly entries: number;
    readonly bulkDays: ReadonlyArray<{
        readonly date: string;
        readonly count: number;
    }>;
    readonly presences: ReadonlyArray<PlannedPresence>;
    // Entries matched to a session they were already confirmed on.
    readonly alreadyPresent: number;
    readonly solos: ReadonlyArray<PlannedSolo>;
    // Diary entries for a film that IS in Ensemble, but logged far from
    // any of its group sessions -- a separate viewing, or the group one
    // logged late? Only the member knows: the preview lists them, solo by
    // default, and each one ticked becomes a presence instead.
    readonly otherDate: ReadonlyArray<OtherDateMatch>;
    // From watched.csv: films marked "seen" but never logged in the diary,
    // so with no viewing date. Both lists are proposed ticked; the member
    // unticks what's wrong.
    readonly undatedEnsemble: ReadonlyArray<UndatedEnsembleMatch>;
    // Each of undatedSolos is, as the member chooses, marked seen with no
    // date (the default), logged as a solo the day it was marked, or left.
    readonly undatedSolos: ReadonlyArray<UndatedSolo>;
    // Solos an earlier import dated the day a film was marked seen, which
    // can become undated seen films instead (proposed ticked).
    readonly convertible: ReadonlyArray<ConvertibleSolo>;
    // Star ratings to apply after the import (diary entries', then
    // ratings.csv's for films without one), each only where the member
    // hasn't rated that session on Limblight already.
    readonly ratings: ReadonlyArray<PlannedRating>;
    readonly skipped: {
        readonly alreadySolo: number;
        readonly recordedLive: number;
        readonly sameDay: number;
        // Films of watched.csv already seen with no date.
        readonly alreadySeen: number;
    };
}

export interface ConvertibleSolo {
    readonly sessionId: string;
    readonly position: number;
    readonly title: string;
    readonly year: number | null;
    readonly tmdbId: number | null;
    readonly markedDate: string;
}

export interface OtherDateMatch {
    readonly sessionId: string;
    readonly source: string;
    readonly position: number;
    readonly title: string;
    readonly sessionDate: string;
    readonly diaryDate: string;
    // What ticking it replaces: the solo this import would add (its
    // position), or one an earlier import already added (its session id).
    readonly plannedSoloPosition: number | null;
    readonly existingSoloId: string | null;
}

export interface UndatedEnsembleMatch {
    readonly sessionId: string;
    readonly source: string;
    readonly position: number;
    readonly title: string;
    readonly sessionDate: string;
    readonly markedDate: string;
}

export interface UndatedSolo {
    readonly name: string;
    readonly year: number | null;
    readonly tmdbId: number | null;
    // The day it was marked seen on Letterboxd -- the only date there is.
    readonly markedDate: string;
    readonly position: number;
}

export interface PlannedRating {
    readonly name: string;
    readonly tmdbId: number | null;
    readonly date: string;
    readonly stars: number;
}
