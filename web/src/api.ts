import { useEffect, useState } from "react";
import type {
    ApiArchive,
    ApiEventHotte,
    ApiEventHotteAddResult,
    ApiEventHotteBoxResult,
    ApiFilm,
    ApiFilmCredits,
    ApiInbox,
    ApiLiveChecks,
    ApiMe,
    ApiMoment,
    ApiPerson,
    ApiProfile,
    ApiRequest,
    ApiRequestCandidate,
    ApiRequests,
    ApiSalle,
    ApiSeasonNames,
    ApiShowCandidate,
    ApiShowDetail,
    ApiShowLog,
    ApiShows,
    ApiTmdbPerson,
    ApiTvStatus,
    ApiUndatedSeen,
    DiaryImportPlan,
} from "../../src/web/apiTypes";
import type { ProfileLayout } from "../../src/web/profileLayout";
import { resilientFetch } from "./resilient";

export type * from "../../src/web/apiTypes";

// Always same-origin: the session cookie is SameSite=Lax + httpOnly, so
// /api has to be served from the site's own origin (Vite's proxy in dev,
// a reverse proxy in prod).
export type Loadable<A> =
    | { readonly state: "loading" }
    | { readonly state: "error"; readonly message: string }
    | {
          readonly state: "ready";
          readonly data: A;
          // A refetch (after an edit) is in flight; data is the previous copy.
          readonly refreshing?: boolean;
      };

// `version` refetches when it changes, keeping the current data on screen
// meanwhile -- a reload after an edit shouldn't flash the loading page.
const useJson = <A>(path: string, version = 0): Loadable<A> => {
    const [value, setValue] = useState<Loadable<A>>({ state: "loading" });
    // biome-ignore lint/correctness/useExhaustiveDependencies: version is the refetch trigger itself
    useEffect(() => {
        let alive = true;
        setValue((current) =>
            current.state === "ready"
                ? { ...current, refreshing: true }
                : current,
        );
        resilientFetch(path)
            .then((res) => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.json() as Promise<A>;
            })
            .then((data) => alive && setValue({ state: "ready", data }))
            .catch(
                (error: Error) =>
                    alive &&
                    setValue({ state: "error", message: error.message }),
            );
        return () => {
            alive = false;
        };
    }, [path, version]);
    return value;
};

// Unlike useJson, 401/403 are expected answers here (they still carry a
// body describing why), not errors.
export const useMe = (version = 0): Loadable<ApiMe> => {
    const [value, setValue] = useState<Loadable<ApiMe>>({ state: "loading" });
    // biome-ignore lint/correctness/useExhaustiveDependencies: version is the refetch trigger itself
    useEffect(() => {
        let alive = true;
        resilientFetch("/api/auth/me")
            .then((res) => {
                if (![200, 401, 403].includes(res.status)) {
                    throw new Error(`HTTP ${res.status}`);
                }
                return res.json() as Promise<ApiMe>;
            })
            .then((data) => alive && setValue({ state: "ready", data }))
            .catch(
                (error: Error) =>
                    alive &&
                    setValue({ state: "error", message: error.message }),
            );
        return () => {
            alive = false;
        };
    }, [version]);
    return value;
};

export const useArchive = (version = 0) =>
    useJson<ApiArchive>("/api/archive", version);

export const useEventHotte = (version = 0) =>
    useJson<ApiEventHotte>("/api/event/hotte", version);

const SHARE_ERRORS: Record<string, string> = {
    not_your_session: "Seule la personne qui a vu ce flim peut le déplacer.",
    others_confirmed:
        "D'autres ont confirmé leur présence depuis : la séance reste dans l'Ensemble.",
};

// "Passer en Ensemble" (shared = true) or its undo. Resolves once saved;
// rejects with a message ready to show.
// "Supprimer ce flim": one of your own solos, with your avis on it.
export const deleteSoloSession = (id: string) =>
    postJson(
        "/api/sessions/delete",
        JSON.stringify({ id }),
        "application/json",
    );

export const setSessionShared = async (id: string, shared: boolean) => {
    const res = await resilientFetch("/api/sessions/shared", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, shared }),
    });
    if (res.ok) return;
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(
        SHARE_ERRORS[body.error ?? ""] ??
            `Échec de l'enregistrement (${res.status}).`,
    );
};
export const useRequests = (version = 0) =>
    useJson<ApiRequests>("/api/requests", version);

// null: no such member.
export const useProfile = (id: string, version = 0) =>
    useJson<ApiProfile | null>(
        `/api/profile?id=${encodeURIComponent(id)}`,
        version,
    );

// Changes only what's given; pinned null unpins, template null is the
// default sentence, gender null the inclusive writing.
export const saveProfile = (patch: {
    readonly favorites?: ReadonlyArray<number>;
    // one of the top film's or top show's backdrops; null: the default
    readonly backdrop?: string | null;
    readonly pinned?: string | null;
    readonly template?: string | null;
    readonly gender?: "m" | "f" | null;
    readonly draw?: number;
    readonly displayName?: string | null;
    readonly customSentence?: string | null;
    readonly idol?: number | null;
    readonly favoriteShows?: ReadonlyArray<number>;
    readonly currentShow?: number | null;
    readonly layout?: ProfileLayout;
    readonly favoriteShowPosters?: ReadonlyArray<{
        readonly tmdbId: number;
        readonly url: string;
    }>;
    readonly favoritePosters?: ReadonlyArray<{
        readonly tmdbId: number;
        readonly url: string;
    }>;
}) => postJson("/api/me/profile", JSON.stringify(patch), "application/json");

// ---- Vus sans date -----------------------------------------------------
export const useUndatedSeen = (version = 0) =>
    useJson<ReadonlyArray<ApiUndatedSeen>>("/api/me/undated-seen", version);

// "Je l'ai déjà vu" on a film's page, or taking it back.
export const setUndatedSeen = (tmdbId: number, seen: boolean) =>
    postJson(
        "/api/me/undated-seen",
        JSON.stringify({ tmdbId, seen }),
        "application/json",
    );

// ---- Séries ------------------------------------------------------------
export const useShows = (version = 0) =>
    useJson<ApiShows>("/api/shows", version);

// The journal: every episode I watched, newest first, all at once -- the
// page searches and pages it itself. `manual: false` leaves out what was
// ticked by hand.
export const useShowLog = (manual = true) =>
    useJson<ApiShowLog>(`/api/shows/log?manual=${manual ? 1 : 0}`);

// Episode names for the given "show:season" pairs, as they're needed.
export const getSeasonNames = async (
    pairs: ReadonlyArray<string>,
): Promise<ApiSeasonNames> => {
    const res = await resilientFetch(
        `/api/shows/names?seasons=${encodeURIComponent(pairs.join(","))}`,
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as ApiSeasonNames;
};

// null: TMDB doesn't know that show.
export const useShowDetail = (tmdbId: number, version = 0) =>
    useJson<ApiShowDetail | null>(
        `/api/shows/detail?tmdbId=${tmdbId}`,
        version,
    );

// The seasonal event's sack (Event.tsx): the picker already marks what is
// in it, so a refused "already there" only happens in a race -- said with
// the same words as the picker's badge, and recognised by the page.
export const ALREADY_IN_HOTTE = "Déjà dans la hotte";

const ERRORS: Record<string, string> = {
    bad_ping: "Ping impossible : choisis au moins une personne.",
    not_admin: "Réservé aux admins.",
    bad_url: "Ce lien n'est pas une adresse https valable.",
    blocked: "Cette adresse n'est pas accessible d'ici.",
    bad_redirect: "Ce lien redirige trop, ou vers une adresse refusée.",
    not_found: "Rien à cette adresse.",
    not_an_image: "Ce lien ne mène pas à une image.",
    too_big: "Image trop lourde (5 Mo au plus).",
    unreachable: "Impossible de récupérer cette image.",
    bad_image: "Image refusée : trop lourde ou d'un format inconnu.",
    bad_pick: "Ce choix de personnage n'est pas valable.",
    bad_file: "Ce fichier est vide ou trop gros pour être un diary.",
    not_a_diary:
        "Ce fichier n'a pas l'air d'être un diary Letterboxd (colonnes Name, Year, Watched Date).",
    no_preview: "L'aperçu a expiré : relance l'analyse.",
    not_ensemble: "Seules les séances de l'Ensemble se partagent.",
    bad_tag: "Un tag fait entre 1 et 40 caractères.",
    not_your_tag: "Seule la personne qui a mis ce tag peut l'enlever.",
    bad_solo: "Choisis une date passée (et un flim).",
    too_many_titles:
        "Cet export nomme plus de 4000 flims différents : envoie seulement diary.csv, ou contacte Marius.",
    import_busy:
        "Une analyse de ton export est déjà en cours : attends qu'elle se termine.",
    bad_letterboxd: "Ce pseudo Letterboxd n'a pas l'air valide.",
    letterboxd_unreachable:
        "Impossible de lire ce profil Letterboxd : vérifie le pseudo, et que ton profil est public.",
    unknown_film: "TMDB ne connaît pas ce flim.",
    unknown_collection: "TMDB ne connaît pas cette collection.",
    bad_custom_film:
        "Il faut au moins un titre ; l'année, la durée ou l'affiche ne vont pas.",
    bad_saga: "Une saga a un nom de 1 à 60 caractères.",
    not_your_saga: "Seule la personne qui a créé cette saga peut la supprimer.",
    bad_reply: "Ce commentaire n'existe plus, ou ta réponse est vide.",
    not_your_reply:
        "Seul·e l'auteur·ice d'une réponse peut la modifier ou la supprimer.",
    bad_emoji: "Cette réaction n'est plus possible ici.",
    unknown_show: "TMDB ne connaît pas cette série.",
    not_following: "Suis d'abord cette série pour la noter.",
    no_plex:
        "Aucun compte Plex n'est lié : lie le tien avec /history sur Discord.",
    bad_pin: "Ce commentaire ne peut pas être épinglé (il doit être public).",
    plex_import_busy:
        "Un import Plex est déjà en cours : attends qu'il se termine.",
    radarr_failed: "Impossible d'ajouter ce flim à Radarr.",
    sonarr_failed: "Impossible d'ajouter cette série à Sonarr.",
    no_tvdb: "Aucune correspondance TheTVDB pour cette série.",
    library_read_only: "La bibliothèque est en lecture seule pour le bot.",
    mux_not_ready: "Ce fichier n'est plus prêt à être validé.",
    request_gone: "Cette demande n'est plus en attente.",
    already_in_hotte: ALREADY_IN_HOTTE,
};

const postJson = async <A>(path: string, body: BodyInit, type: string) => {
    const res = await resilientFetch(path, {
        method: "POST",
        headers: { "Content-Type": type },
        body,
    });
    const data = (await res.json().catch(() => ({}))) as A & { error?: string };
    if (!res.ok) {
        throw new Error(
            ERRORS[data.error ?? ""] ?? `Échec (${res.status}), réessaie.`,
        );
    }
    return data;
};

// "Pas fini" (finished = false) / "Fini" on a séance you were at.
export const setSessionFinished = (id: string, finished: boolean) =>
    postJson(
        "/api/sessions/finished",
        JSON.stringify({ id, finished }),
        "application/json",
    );

// "J'étais là" (present) / "Je n'y étais pas" on an Ensemble session.
export const setPresence = (id: string, present: boolean) =>
    postJson(
        "/api/sessions/presence",
        JSON.stringify({ id, present }),
        "application/json",
    );

// The diary's CSV text in, what importing it would do out. The server
// keeps that plan; applyDiaryImport writes exactly it.
// A bare diary.csv as text, or the export's relevant files from the zip.
export type DiaryFiles =
    | string
    | {
          readonly diary: string;
          readonly watched?: string;
          readonly ratings?: string;
      };
export const previewDiaryImport = (files: DiaryFiles) =>
    typeof files === "string"
        ? postJson<DiaryImportPlan>(
              "/api/import/preview",
              files,
              "text/csv; charset=utf-8",
          )
        : postJson<DiaryImportPlan>(
              "/api/import/preview",
              JSON.stringify(files),
              "application/json",
          );

// otherDate: the "noté à une autre date" matches ticked as the group
// viewing (their session ids, checked server-side against the plan).
// What was ticked in the preview: "autre date" matches and undated
// Ensemble matches (session ids), undated solos (positions).
export const applyDiaryImport = (choices: {
    otherDate: ReadonlyArray<string>;
    undatedEnsemble: ReadonlyArray<string>;
    undatedSolos: ReadonlyArray<number>;
    undatedSeen: ReadonlyArray<number>;
    convert: ReadonlyArray<string>;
}) =>
    postJson<{
        presences: number;
        solos: number;
        undatedSeen: number;
        converted: number;
        ratings: number;
        keptSolos: number;
    }>("/api/import/apply", JSON.stringify(choices), "application/json");

export interface FilmCandidate {
    readonly tmdbId: number;
    readonly title: string;
    readonly originalTitle: string;
    readonly year: number | null;
    readonly posterUrl: string | null;
}

const getJson = async <A>(path: string): Promise<A> => {
    const res = await resilientFetch(path);
    if (!res.ok) throw new Error(`Échec (${res.status}), réessaie.`);
    return (await res.json()) as A;
};

// ---- Duels (admin): attaching an old duel to its séance ----------------
export interface DuelInput {
    readonly sessionId: string;
    // a Spécial: winnerId proposed, winnerTagline is the theme
    readonly kind: "duel" | "special";
    readonly cycle: number;
    readonly match: number | null;
    readonly winnerId: string;
    readonly loserId: string | null;
    readonly winnerTagline: string;
    readonly loserTagline: string | null;
    readonly winnerVotes: number | null;
    readonly loserVotes: number | null;
    // kept secret: only the admin's form ever gets it back
    readonly loserFilm: string | null;
    readonly otherFilms: ReadonlyArray<string>;
}
export const duelForEdit = (sessionId: string) =>
    getJson<{ duel: DuelInput | null }>(
        `/api/duels/edit?session=${encodeURIComponent(sessionId)}`,
    ).then((r) => r.duel);
export const saveDuel = (duel: DuelInput) =>
    postJson("/api/duels", JSON.stringify(duel), "application/json");
export const deleteDuel = (sessionId: string) =>
    postJson(
        "/api/duels/delete",
        JSON.stringify({ sessionId }),
        "application/json",
    );

export const searchFilms = (q: string, year: number | null) =>
    getJson<ReadonlyArray<FilmCandidate>>(
        `/api/tmdb/search?q=${encodeURIComponent(q)}${year ? `&year=${year}` : ""}`,
    );

// A flim named in a member's text ({Election (1999)}, see richText.ts),
// asked once per page load whatever the number of places it's shown in.
export interface MentionedFilm {
    readonly tmdbId: number;
    readonly title: string;
    readonly year: number | null;
}
const mentions = new Map<string, Promise<MentionedFilm | null>>();
export const resolveMentionedFilm = (title: string, year: number | null) => {
    const key = `${title.toLowerCase()}|${year ?? ""}`;
    let found = mentions.get(key);
    if (!found) {
        found = getJson<MentionedFilm | null>(
            `/api/films/resolve?title=${encodeURIComponent(title)}${year ? `&year=${year}` : ""}`,
        ).catch(() => {
            // a failure isn't kept: the next page asks again
            mentions.delete(key);
            return null;
        });
        mentions.set(key, found);
    }
    return found;
};

// Any flim's card, for the page of one nobody here has seen.
export const filmDetail = (tmdbId: number) =>
    getJson<ApiFilm | null>(`/api/films/detail?tmdbId=${tmdbId}`);

// Frames from the film's file on Plex: their URLs (made on request).
export const plexFrames = (tmdbId: number, draw: number) =>
    getJson<{
        frames: ReadonlyArray<{ readonly t: number; readonly url: string }>;
    }>(`/api/plex/frames?tmdbId=${tmdbId}&draw=${draw}`);

export const liveChecks = () => getJson<ApiLiveChecks>("/api/live/checks");

// A film's backdrops (or a show's), as TMDB paths, textless first.
export const filmStills = (tmdbId: number, tv = false) =>
    getJson<ReadonlyArray<string>>(
        `/api/tmdb/stills?tmdbId=${tmdbId}${tv ? "&tv=1" : ""}`,
    );

// A film's or show's header art (Tmdb.getArt): a textless backdrop and
// the title logo, either missing.
export interface ApiFilmArt {
    // "" when "no backdrop" was picked: not even the poster blur
    readonly backdropUrl: string | null;
    readonly logoUrl: string | null;
    // a film's: TMDB's code for its original language, and VO or VF
    readonly originalLanguage?: string | null;
    readonly version?: "vo" | "vf";
}

export const filmArt = (kind: "movie" | "tv", tmdbId: number) =>
    getJson<ApiFilmArt>(`/api/tmdb/art?kind=${kind}&tmdbId=${tmdbId}`);

export const filmCredits = (tmdbId: number) =>
    getJson<ApiFilmCredits>(`/api/tmdb/credits?tmdbId=${tmdbId}`);

// An image someone linked to, through the server (it can read it, the
// page can't across origins) -- to scale it down like an upload.
export const fetchLinkedImage = async (url: string): Promise<Blob> => {
    const res = await resilientFetch(
        `/api/image-proxy?url=${encodeURIComponent(url)}`,
    );
    if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
            error?: string;
        };
        throw new Error(
            ERRORS[data.error ?? ""] ?? "Impossible de récupérer cette image.",
        );
    }
    return res.blob();
};

export const searchPeople = (q: string) =>
    getJson<ReadonlyArray<ApiTmdbPerson>>(
        `/api/tmdb/people?q=${encodeURIComponent(q)}`,
    );

export const filmPosters = (tmdbId: number, tv = false) =>
    getJson<ReadonlyArray<string>>(
        `/api/tmdb/posters?tmdbId=${tmdbId}${tv ? "&tv=1" : ""}`,
    );

// "Changer la langue": the languages TMDB has the film's title and
// synopsis in, the original one first.
export interface FilmTranslation {
    readonly code: string;
    readonly name: string;
    readonly title: string;
    readonly overview: string | null;
}
export const filmTranslations = (tmdbId: number) =>
    getJson<ReadonlyArray<FilmTranslation>>(
        `/api/tmdb/translations?tmdbId=${tmdbId}`,
    );

// "Changer la langue": one of those, or null for TMDB's default. Applies
// to the film, so every session of it.
export const setFilmLanguage = (tmdbId: number, language: string | null) =>
    postJson(
        "/api/films/language",
        JSON.stringify({ tmdbId, language }),
        "application/json",
    );

// "Mauvais film ?": re-points this session (and its reactions) at another
// TMDB film.
export const setSessionFilm = (id: string, tmdbId: number) =>
    postJson(
        "/api/sessions/film",
        JSON.stringify({ id, tmdbId }),
        "application/json",
    );

// "Personnaliser" → Logo: the film's TMDB logos.
export const filmLogos = (tmdbId: number) =>
    getJson<ReadonlyArray<string>>(`/api/tmdb/logos?tmdbId=${tmdbId}`);

// "Personnaliser" → Logo or Fond: the image the film's page header shows
// -- a URL, "" for none (no logo: the title typed out), null for TMDB's
// first.
export const setFilmArt = (
    tmdbId: number,
    part: "logo" | "backdrop",
    url: string | null,
) =>
    postJson(
        "/api/films/art",
        JSON.stringify({ tmdbId, part, url }),
        "application/json",
    );

// "Personnaliser" → VO/VF: the film's poster, logo and title in its
// original language or in French, the server setting each to that
// version's default.
export const setFilmVersion = (tmdbId: number, version: "vo" | "vf") =>
    postJson(
        "/api/films/version",
        JSON.stringify({ tmdbId, version }),
        "application/json",
    );

// "Changer l'affiche": one of the film's TMDB posters, or null for the
// default. Applies to the film, so every session of it.
export const setFilmPoster = (tmdbId: number, posterUrl: string | null) =>
    postJson(
        "/api/films/poster",
        JSON.stringify({ tmdbId, posterUrl }),
        "application/json",
    );

// "Ton avis": the viewer's rating (1-10), comment and favourite character
// on a session they were at -- the same record as the Discord DM's.
export const setReaction = (
    id: string,
    reaction: {
        rating: number | null;
        comment: string | null;
        favoriteCharacter: string | null;
        // Solo only: show the avis to everyone (not the session).
        public?: boolean;
        // The face on the character: a person of the credits, null to
        // remove it; or characterImage, an own image as a data URL.
        characterPick?: {
            kind: "person";
            personId: number;
            name: string;
            role: string | null;
            photoPath: string | null;
        } | null;
        characterImage?: string;
    },
) =>
    postJson(
        "/api/sessions/reaction",
        JSON.stringify({ id, ...reaction }),
        "application/json",
    );

export interface DmSettings {
    readonly ensembleDm: boolean;
    readonly soloDm: boolean;
    readonly plexLinked: boolean;
    // When the full Plex history import last ran to the end (null: never).
    readonly tvPlexImportedAt: string | null;
    readonly letterboxdUsername: string | null;
    readonly letterboxdSync: boolean;
    // The language Demander starts on (Réglages; Standard by default).
    readonly requestLanguage: "standard" | "french";
}

export interface LetterboxdSyncResult {
    readonly presences: number;
    readonly solos: number;
    readonly ratings: number;
}

// The two feedback DMs, each an opt-in (off by default).
export const getDmSettings = () => getJson<DmSettings>("/api/me/settings");
export const setDmSetting = (dm: "ensemble" | "solo", enabled: boolean) =>
    postJson<DmSettings>(
        "/api/me/settings",
        JSON.stringify({ dm, enabled }),
        "application/json",
    );

// The language Demandes starts on: members set it in Réglages or on
// Demandes, Plex guests (Limblight squared) on Demandes only.
export type RequestLanguage = DmSettings["requestLanguage"];
export const getRequestLanguage = () =>
    getJson<{ requestLanguage: RequestLanguage }>("/api/me/request-language");
export const setRequestLanguage = (requestLanguage: RequestLanguage) =>
    postJson<{ requestLanguage: RequestLanguage }>(
        "/api/me/request-language",
        JSON.stringify({ requestLanguage }),
        "application/json",
    );

// Tags on a film: an existing name (any case) or a new one; removal only
// of a tag you added.
export const addFilmTag = (tmdbId: number, name: string) =>
    postJson<{ name: string }>(
        "/api/films/tags",
        JSON.stringify({ tmdbId, name }),
        "application/json",
    );
export const removeFilmTag = (tmdbId: number, name: string) =>
    postJson(
        "/api/films/tags/remove",
        JSON.stringify({ tmdbId, name }),
        "application/json",
    );

// "+ Ajouter un film": one of your solos, added by hand. Resolves with
// the new session's id.
// An own solo of the film within a day of that date is kept rather than
// doubled (the Letterboxd sync may have filed it already).
export const addSolo = (tmdbId: number, date: string) =>
    postJson<{ id: string }>(
        "/api/sessions/solo",
        JSON.stringify({ tmdbId, date }),
        "application/json",
    );

// Letterboxd RSS sync settings; saving with sync on also runs a first pull.
export const setLetterboxd = (username: string | null, sync: boolean) =>
    postJson<DmSettings & { result: LetterboxdSyncResult | null }>(
        "/api/me/letterboxd",
        JSON.stringify({ username, sync }),
        "application/json",
    );

// Asks the bot to pull this member's Letterboxd feed now (it also does so
// every 15 min on its own). result null = skipped, too soon after the last.
export const pullLetterboxd = () =>
    postJson<{ configured: boolean; result?: LetterboxdSyncResult | null }>(
        "/api/letterboxd/sync",
        "{}",
        "application/json",
    );

// ---- Sagas ------------------------------------------------------------
export interface CollectionSummary {
    readonly id: number;
    readonly name: string;
}

// The film's TMDB collection, if it has one (offered as a saga).
export const filmCollection = (tmdbId: number) =>
    getJson<CollectionSummary | null>(`/api/films/collection?tmdbId=${tmdbId}`);
export const searchCollections = (q: string) =>
    getJson<ReadonlyArray<CollectionSummary>>(
        `/api/tmdb/collections?q=${encodeURIComponent(q)}`,
    );

// From a TMDB collection (its films, in release order) or a bare name;
// tmdbId also puts that film in it. Reuses a saga that already exists.
export const createSaga = (
    from: { tmdbCollectionId: number } | { name: string },
    tmdbId?: number,
) =>
    postJson<{ id: string }>(
        "/api/sagas",
        JSON.stringify({ ...from, tmdbId }),
        "application/json",
    );
export const editSaga = (
    id: string,
    edit:
        | { op: "add"; tmdbId: number; index?: number }
        | { op: "remove"; tmdbId: number }
        | { op: "move"; tmdbId: number; index: number },
) =>
    postJson(
        "/api/sagas/edit",
        JSON.stringify({ id, ...edit }),
        "application/json",
    );
export const deleteSaga = (id: string) =>
    postJson("/api/sagas/delete", JSON.stringify({ id }), "application/json");

// ---- The seasonal event's sack ------------------------------------------
// Adding a flim TMDB doesn't call a Christmas one answers
// `needsJustification`, and nothing is stored until the same call comes
// back with the member's reason.
export const addHotteFilm = (tmdbId: number, justification?: string) =>
    postJson<ApiEventHotteAddResult>(
        "/api/event/hotte/films",
        JSON.stringify({ tmdbId, justification }),
        "application/json",
    );

export const removeHotteFilm = (tmdbId: number) =>
    postJson(
        "/api/event/hotte/films/remove",
        JSON.stringify({ tmdbId }),
        "application/json",
    );

// The box a flim's case wears, for everybody: `boxIndex` null puts the
// poster's own matched box back (docs/features/event-hotte.md).
export const setHotteFilmBox = (key: string, boxIndex: number | null) =>
    postJson<ApiEventHotteBoxResult>(
        "/api/event/hotte/box",
        JSON.stringify({ key, boxIndex }),
        "application/json",
    );

// ---- Replies, reactions, inbox ------------------------------------------
// Same list as src/web/social.ts (the server refuses any other).
export const AVIS_EMOJIS = ["icant", "❓", "greg"] as const;

export const addReply = (
    sessionId: string,
    avisAuthorId: string,
    body: string,
) =>
    postJson(
        "/api/avis/reply",
        JSON.stringify({ sessionId, avisAuthorId, body }),
        "application/json",
    );
export const editReply = (id: string, body: string) =>
    postJson(
        "/api/avis/reply/edit",
        JSON.stringify({ id, body }),
        "application/json",
    );
export const deleteReply = (id: string) =>
    postJson(
        "/api/avis/reply/delete",
        JSON.stringify({ id }),
        "application/json",
    );
export const setEmoji = (
    on: { sessionId: string; avisAuthorId: string } | { replyId: string },
    emoji: string,
    enabled: boolean,
) =>
    postJson(
        "/api/avis/emoji",
        JSON.stringify({ ...on, emoji, on: enabled }),
        "application/json",
    );

export const useInbox = (version = 0) =>
    useJson<ApiInbox>("/api/me/inbox", version);
export const markInboxRead = () =>
    postJson("/api/me/inbox/read", "{}", "application/json");

// ---- Pings (src/web/pings.ts) -------------------------------------------
export const useMembers = () =>
    useJson<ReadonlyArray<ApiPerson>>("/api/members");
// Resolves with whom it reached; `skipped`: already pinged about this page
// lately.
export const sendPing = (ping: {
    readonly to: ReadonlyArray<string>;
    readonly route: string;
    readonly label: string;
    readonly note: string;
}) =>
    postJson<{ sent: ReadonlyArray<string>; skipped: number }>(
        "/api/ping",
        JSON.stringify(ping),
        "application/json",
    );

// ---- Custom flims -------------------------------------------------------
// A flim TMDB doesn't have, entered by hand. poster: a data URL, null to
// remove it, left out to keep it. Resolves with its (negative) id.
export interface CustomFilmInput {
    readonly title: string;
    readonly year: number | null;
    readonly director: string | null;
    readonly runtimeMinutes: number | null;
    readonly genres: ReadonlyArray<string>;
    readonly countries: ReadonlyArray<string>;
    readonly overview: string | null;
    readonly poster?: string | null;
}
export const saveCustomFilm = (film: CustomFilmInput & { id?: number }) =>
    postJson<{ id: number }>(
        "/api/films/custom",
        JSON.stringify(film),
        "application/json",
    );

// ---- Séries: writes ------------------------------------------------------
const postShows = (path: string, body: object) =>
    postJson(`/api/shows/${path}`, JSON.stringify(body), "application/json");

export const searchShows = async (q: string): Promise<ApiShowCandidate[]> => {
    const res = await resilientFetch(
        `/api/shows/search?q=${encodeURIComponent(q)}`,
    );
    if (!res.ok) throw new Error(`Échec (${res.status}), réessaie.`);
    return (await res.json()) as ApiShowCandidate[];
};

export const followShow = (
    tmdbId: number,
    patch: { status?: ApiTvStatus; private?: boolean } = {},
) => postShows("follow", { tmdbId, ...patch });

export const unfollowShow = (tmdbId: number) =>
    postShows("unfollow", { tmdbId });

// What to tick (or untick): single episodes, a whole season, everything up
// to an episode, or everything aired.
export type EpisodePick =
    | { readonly episodes: ReadonlyArray<readonly [number, number]> }
    | { readonly season: number }
    | { readonly upTo: readonly [number, number] }
    | { readonly all: true };

export const markEpisodes = (
    tmdbId: number,
    seen: boolean,
    pick: EpisodePick,
) =>
    postShows("episodes", {
        tmdbId,
        seen,
        ...("episodes" in pick
            ? {
                  episodes: pick.episodes.map(([season, episode]) => ({
                      season,
                      episode,
                  })),
              }
            : "upTo" in pick
              ? { upTo: { season: pick.upTo[0], episode: pick.upTo[1] } }
              : pick),
    });

export const reviewShow = (
    tmdbId: number,
    rating: number | null,
    comment: string,
) => postShows("review", { tmdbId, rating, comment });

export const setPlexSync = (enabled: boolean) =>
    postShows("plex-sync", { enabled });

export interface PlexImportResult {
    readonly episodes: number;
    readonly shows: number;
    // False when TMDB failing stopped it short: worth running again.
    readonly complete: boolean;
    // Show titles Plex has that TMDB couldn't place.
    readonly unmatched: ReadonlyArray<string>;
}

export const importPlexHistory = () =>
    postJson<PlexImportResult>(
        "/api/shows/plex-import",
        "{}",
        "application/json",
    );

// ---- Demandes ------------------------------------------------------------
export const searchRequestable = (q: string) =>
    getJson<ApiRequestCandidate[]>(
        `/api/requests/search?q=${encodeURIComponent(q)}`,
    );

export const requestableSeasons = (tmdbId: number) =>
    getJson<{ seasons: number[] }>(`/api/requests/seasons?tmdbId=${tmdbId}`);

// What /req would have answered ("**Alien** ajouté à Radarr…").
export const makeRequest = (
    input:
        | { kind: "movie"; tmdbId: number; profile: "french" | null }
        | {
              kind: "series";
              tmdbId: number;
              seasonNumber: number;
              profile: "french" | null;
          },
) =>
    postJson<{ message: string }>(
        "/api/requests",
        JSON.stringify(input),
        "application/json",
    );

// An admin's "Préparer la VF": fetches a release, prepares a file beside it.
export const startMux = (key: string) =>
    postJson("/api/requests/mux", JSON.stringify({ key }), "application/json");

// An admin's go: the prepared file takes the film's place. `keep`: the
// streams ticked on #/encodages, the others left out.
export const applyMux = (key: string, keep?: ReadonlyArray<number>) =>
    postJson(
        "/api/requests/mux/apply",
        JSON.stringify(keep ? { key, keep } : { key }),
        "application/json",
    );

// An admin's no: the prepared file goes, and the next try skips its release.
export const discardMux = (key: string) =>
    postJson(
        "/api/requests/mux/discard",
        JSON.stringify({ key }),
        "application/json",
    );

// An admin's way back: the original takes its place again.
export const restoreMux = (key: string) =>
    postJson(
        "/api/requests/mux/restore",
        JSON.stringify({ key }),
        "application/json",
    );

export const cancelRequest = (r: ApiRequest) =>
    postJson(
        "/api/requests/cancel",
        JSON.stringify(
            r.kind === "movie"
                ? {
                      kind: "movie",
                      tmdbId: r.tmdbId,
                      requesterId: r.requesterId,
                  }
                : {
                      kind: "series",
                      tvdbId: r.tvdbId,
                      seasonNumber: r.seasonNumber,
                      requesterId: r.requesterId,
                  },
        ),
        "application/json",
    );

// ---- The Salle tab and the séance's moments (docs/features/c-limb.md) ---
export const useSalle = (version = 0) =>
    useJson<ApiSalle>("/api/salle", version);
export const sessionMoments = (sessionId: string) =>
    getJson<ReadonlyArray<ApiMoment>>(
        `/api/sessions/moments?id=${encodeURIComponent(sessionId)}`,
    );
