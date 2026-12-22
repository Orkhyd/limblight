import {
    closestCenter,
    DndContext,
    type DragEndEvent,
    KeyboardSensor,
    PointerSensor,
    TouchSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import {
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
    PROFILE_BRICKS,
    type ProfileBrick,
    type ProfileFixed,
    type ProfileLayout,
} from "../../../src/web/profileLayout";
import {
    type ApiProfile,
    type ApiProfileCurrentShow,
    type ApiProfileFilm,
    type ApiShowCandidate,
    type FilmCandidate,
    filmPosters,
    filmStills,
    saveProfile,
    searchFilms,
    searchShows,
    useProfile,
} from "../api";
import { cityFor, countryName } from "../cities";
import { Altar } from "../components/Altar";
import { BrickEditor, EyeToggle } from "../components/BrickEditor";
import { Divergent } from "../components/Divergent";
import { duelLabel, Medal } from "../components/Duel";
import { FilmCloud } from "../components/FilmCloud";
import { Panel } from "../components/FilmFixer";
import { filmLink } from "../components/filmLink";
import { HeaderArt, useFilmArt } from "../components/HeaderArt";
import { CommentTicket } from "../components/Minuit";
import { RatingWord } from "../components/RatingWord";
import { RichText } from "../components/RichText";
import { SentenceEditor } from "../components/SentenceEditor";
import { Avatar, Failure, Loading } from "../components/ui";
import { formatDate, plural } from "../format";
import {
    CUSTOM_SENTENCE,
    drawTraits,
    type Gender,
    holeText,
    newDraw,
    parseSentence,
    profileSentenceText,
    SENTENCES,
    sentenceById,
} from "../profileSentences";
import { programme } from "../programme";
import { plainRich } from "../richText";
import { href } from "../router";
import { episodeLabel } from "../shows";

// Its own chunk, like Stats' map: the world outlines load only when shown.
const TasteMap = lazy(() =>
    import("../components/TasteMap").then((m) => ({ default: m.TasteMap })),
);

// taste.ts's MIN_COMMON: below it, no match.
const MIN_COMMON_TASTE = 5;

const FAVORITES = 5;

// How long the films behind a hole take to fade out (styles.css's
// cloud-film-out).
const CLOUD_OUT_MS = 260;

// The sentence, its holes filled from the member's traits -- a hole with
// nothing for it yet shows as a blank line. With `films`, hovering a hole
// (or tapping it) shows the films behind it, floating around it.
const Sentence = ({
    text,
    traits,
    gender,
    films,
}: {
    text: string;
    traits: ApiProfile["traits"];
    gender: Gender;
    films?: ApiProfile["traitFilms"];
}) => {
    // The cloud shown, if any. Closing first marks it leaving, so it can
    // fade out the way it came in, then unmounts it.
    const [shown, setShown] = useState<{
        index: number;
        el: HTMLElement;
        leaving: boolean;
    } | null>(null);
    const leaveTimer = useRef(0);
    const openAt = (index: number, el: HTMLElement) => {
        clearTimeout(leaveTimer.current);
        setShown({ index, el, leaving: false });
    };
    const close = () => {
        setShown((s) => (s ? { ...s, leaving: true } : s));
        clearTimeout(leaveTimer.current);
        leaveTimer.current = window.setTimeout(
            () => setShown((s) => (s?.leaving ? null : s)),
            CLOUD_OUT_MS,
        );
    };
    useEffect(() => () => clearTimeout(leaveTimer.current), []);
    const open = shown && !shown.leaving ? shown : null;
    // a tap elsewhere closes it
    useEffect(() => {
        if (!open) return;
        const outside = (e: PointerEvent) => {
            if (!(e.target instanceof Node && open.el.contains(e.target)))
                close();
        };
        document.addEventListener("pointerdown", outside);
        return () => document.removeEventListener("pointerdown", outside);
    });
    const parts = parseSentence(text, gender);
    return (
        <>
            {parts.map((part, i) => {
                if (typeof part === "string")
                    // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed sentence
                    return <RichText key={i} text={part} />;
                const value = holeText(part, traits);
                const raw = traits[part.kind]?.[part.nth - 1];
                const behind =
                    raw === undefined ? [] : (films?.[part.kind]?.[raw] ?? []);
                const live = behind.length > 0;
                return (
                    <span
                        // biome-ignore lint/suspicious/noArrayIndexKey: parts of a fixed sentence
                        key={i}
                        className={
                            value === null
                                ? "hole hole--empty"
                                : live
                                  ? `hole hole--live${open?.index === i ? " is-open" : ""}`
                                  : "hole"
                        }
                        onPointerEnter={
                            live
                                ? (e) =>
                                      e.pointerType === "mouse" &&
                                      openAt(i, e.currentTarget)
                                : undefined
                        }
                        onPointerLeave={
                            live
                                ? (e) => e.pointerType === "mouse" && close()
                                : undefined
                        }
                        // touch and pen: a tap opens and closes it
                        onPointerUp={
                            live
                                ? (e) => {
                                      if (e.pointerType === "mouse") return;
                                      if (open?.index === i) close();
                                      else openAt(i, e.currentTarget);
                                  }
                                : undefined
                        }
                    >
                        {value ?? "______"}
                        {shown?.index === i && (
                            <FilmCloud
                                target={shown.el}
                                films={behind}
                                leaving={shown.leaving}
                            />
                        )}
                    </span>
                );
            })}
        </>
    );
};

// Where a favourite leads: the viewer's latest séance of it, else TMDB
// (any film can be a favourite) -- never the film's page here, empty
// without a séance; a custom flim off the archive, nowhere.
const favoriteLink = (film: ApiProfileFilm) =>
    film.sessionId || film.tmdbId > 0
        ? filmLink({ sessionId: film.sessionId, film })
        : null;

// A poster, a title, a year: one favourite (or a dashed empty slot).
const FilmSlot = ({
    film,
    show = false,
}: {
    film: ApiProfileFilm | undefined;
    // a show: leads to its page on the site
    show?: boolean;
}) => {
    if (!film) {
        return (
            <div className="fav fav--empty" aria-hidden>
                <div className="fav__poster" />
            </div>
        );
    }
    const figure = (
        <figure className="fav">
            <div className="fav__poster">
                {film.posterUrl ? (
                    <img
                        src={film.posterUrl.replace("/w500/", "/w342/")}
                        srcSet={
                            film.posterUrl.includes("/w500/")
                                ? `${film.posterUrl.replace("/w500/", "/w342/")} 342w, ${film.posterUrl} 500w`
                                : undefined
                        }
                        sizes="(max-width: 760px) 30vw, 200px"
                        alt=""
                        loading="lazy"
                    />
                ) : (
                    <span className="tile__fallback">{film.title}</span>
                )}
            </div>
            <figcaption>
                <span className="fav__title">{film.title}</span>
                <span className="mono muted">{film.year ?? ""}</span>
            </figcaption>
        </figure>
    );
    const link = show ? { href: href.show(film.tmdbId) } : favoriteLink(film);
    return link ? (
        <a className="fav__link" {...link}>
            {figure}
        </a>
    ) : (
        figure
    );
};

// Whose taste is closest (src/web/taste.ts): on my profile, my closest
// and whether I'm theirs; on someone else's, theirs, and me among them.
const TasteSection = ({ profile }: { profile: ApiProfile }) => {
    const { matches, closestOfClosest, withViewer } = profile.taste;
    const closest = matches[0];
    const first = profile.person.name;
    const me = profile.isMe;
    const youId = withViewer?.person.id ?? null;
    return (
        <>
            <h2 className="mono muted">Affinités</h2>
            {!closest ? (
                <p className="mono muted">
                    Pas encore assez de films notés en commun avec quelqu'un (
                    {MIN_COMMON_TASTE} minimum).
                </p>
            ) : (
                <>
                    <div className="soulmate">
                        <a
                            className="soulmate__who"
                            href={href.profile(closest.person.id)}
                        >
                            <Avatar person={closest.person} large />
                            <span>
                                <span className="mono muted">
                                    {me
                                        ? "Ton âme sœur cinéphile"
                                        : "Son âme sœur cinéphile"}
                                </span>
                                <span className="soulmate__name">
                                    {closest.person.id === youId
                                        ? "Toi"
                                        : closest.person.name}
                                </span>
                            </span>
                        </a>
                        <div className="soulmate__percent">
                            {closest.percent}
                            <span>%</span>
                        </div>
                        <p className="soulmate__note">
                            {plural(closest.common, "film noté", "films notés")}{" "}
                            en commun.{" "}
                            {closestOfClosest ===
                            null ? null : closestOfClosest.id ===
                              profile.person.id ? (
                                <span className="accent">
                                    Et c'est réciproque ✦
                                </span>
                            ) : (
                                <>
                                    Mais pas réciproque : son plus proche, c'est{" "}
                                    <a href={href.profile(closestOfClosest.id)}>
                                        {closestOfClosest.id === youId
                                            ? "toi"
                                            : closestOfClosest.name}
                                    </a>
                                    .
                                </>
                            )}
                        </p>
                    </div>
                    {!me && withViewer && (
                        <p className="taste__you">
                            <span className="mono muted">Toi et {first}</span>{" "}
                            <strong>{withViewer.percent} %</strong>
                            {" · "}
                            {withViewer.rank === 1
                                ? "tu es son âme sœur"
                                : `${withViewer.rank}e sur ${matches.length} de ses affinités`}
                            {" · "}
                            {plural(withViewer.common, "film", "films")} en
                            commun
                        </p>
                    )}
                    {!me && !withViewer && (
                        <p className="mono muted">
                            Toi et {first} : pas assez de films notés en commun
                            ({MIN_COMMON_TASTE} minimum).
                        </p>
                    )}
                    <ol className="taste">
                        {matches.map((m) => (
                            <li
                                key={m.person.id}
                                className={
                                    m.person.id === youId
                                        ? "taste__row is-you"
                                        : "taste__row"
                                }
                            >
                                <a
                                    className="taste__who"
                                    href={href.profile(m.person.id)}
                                >
                                    <Avatar person={m.person} />
                                    <span>
                                        {m.person.id === youId
                                            ? "Toi"
                                            : m.person.name}
                                    </span>
                                </a>
                                <span className="taste__bar" aria-hidden>
                                    <span style={{ width: `${m.percent}%` }} />
                                </span>
                                <span className="mono">{m.percent} %</span>
                                <span className="mono muted taste__common">
                                    {m.common}
                                </span>
                            </li>
                        ))}
                    </ol>
                </>
            )}
        </>
    );
};

// My name on the site: Discord's unless I choose another. Click it to
// change it; empty puts Discord's back.
const NameEditor = ({
    profile,
    onSaved,
}: {
    profile: ApiProfile;
    onSaved: () => void;
}) => {
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(profile.person.name);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const save = (displayName: string | null) => {
        setBusy(true);
        setError(null);
        saveProfile({ displayName })
            .then(() => {
                setEditing(false);
                onSaved();
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    if (!editing) {
        return (
            <h1 className="detail__title">
                <button
                    type="button"
                    className="profile__name"
                    title="Changer mon nom sur le site"
                    onClick={() => {
                        setValue(profile.person.name);
                        setEditing(true);
                    }}
                >
                    {profile.person.name}
                    <span className="profile__pen" aria-hidden>
                        ✎
                    </span>
                </button>
            </h1>
        );
    }
    return (
        <form
            className="profile__name-form"
            onSubmit={(e) => {
                e.preventDefault();
                save(value.trim() === "" ? null : value);
            }}
        >
            <input
                className="profile__name-input detail__title"
                value={value}
                maxLength={32}
                // biome-ignore lint/a11y/noAutofocus: opened by a click on the name, to type it
                autoFocus
                aria-label="Mon nom sur le site"
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
                disabled={busy}
            />
            <div className="share__buttons">
                <button
                    type="submit"
                    className="action action--primary"
                    disabled={busy}
                >
                    OK
                </button>
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={() => setEditing(false)}
                >
                    Annuler
                </button>
                {profile.customName && (
                    <button
                        type="button"
                        className="link-button mono"
                        disabled={busy}
                        onClick={() => save(null)}
                    >
                        Reprendre mon nom Discord
                    </button>
                )}
            </div>
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </form>
    );
};

// How my sentence is gendered: M, neither (the inclusive writing), F.
const GENDERS: ReadonlyArray<{ value: Gender; label: string; title: string }> =
    [
        { value: "m", label: "M", title: "Au masculin" },
        { value: null, label: "NG", title: "Écriture inclusive" },
        { value: "f", label: "F", title: "Au féminin" },
    ];

const GenderToggle = ({
    profile,
    onSaved,
}: {
    profile: ApiProfile;
    onSaved: () => void;
}) => {
    // Shown at once; the server catches up.
    const [gender, setGender] = useState<Gender>(profile.gender);
    useEffect(() => setGender(profile.gender), [profile.gender]);
    const choose = (value: Gender) => {
        if (value === gender) return;
        const before = gender;
        setGender(value);
        saveProfile({ gender: value })
            .then(onSaved)
            .catch(() => setGender(before));
    };
    return (
        <fieldset className="tri" aria-label="Accord de ta phrase">
            {GENDERS.map((g) => (
                <button
                    key={g.label}
                    type="button"
                    className="tri__option"
                    title={g.title}
                    aria-pressed={g.value === gender}
                    onClick={() => choose(g.value)}
                >
                    {g.label}
                </button>
            ))}
        </fieldset>
    );
};

// Pick the sentence: each shown filled with my own traits.
const SentencePicker = ({
    profile,
    canWrite,
    traits,
    onSaved,
}: {
    profile: ApiProfile;
    canWrite: boolean;
    traits: ApiProfile["traits"];
    onSaved: () => void;
}) => {
    const [open, setOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const custom = profile.template === CUSTOM_SENTENCE;
    const current = custom
        ? CUSTOM_SENTENCE
        : sentenceById(profile.template).id;
    const [writing, setWriting] = useState(false);
    const done = () => {
        setOpen(false);
        setWriting(false);
        onSaved();
    };
    return (
        <>
            <button
                type="button"
                className="action"
                onClick={() => setOpen(true)}
            >
                Changer de phrase
            </button>
            {open && (
                <Panel title="Ta phrase" onClose={() => setOpen(false)}>
                    {!canWrite ? null : writing || custom ? (
                        <SentenceEditor
                            initial={profile.customSentence ?? ""}
                            traits={traits}
                            gender={profile.gender}
                            preview={(text) => (
                                <Sentence
                                    text={text}
                                    traits={traits}
                                    gender={profile.gender}
                                />
                            )}
                            onSave={(text) =>
                                saveProfile({
                                    customSentence: text,
                                    template: CUSTOM_SENTENCE,
                                }).then(done)
                            }
                        />
                    ) : (
                        <button
                            type="button"
                            className="sentence-choice sentence-choice--write"
                            onClick={() => setWriting(true)}
                        >
                            ✎ Écrire la mienne
                        </button>
                    )}
                    {canWrite && (
                        <p
                            className="mono muted"
                            style={{ margin: "20px 0 8px" }}
                        >
                            Ou une toute faite
                        </p>
                    )}
                    <ul className="sentences">
                        {SENTENCES.map((s) => (
                            <li key={s.id}>
                                <button
                                    type="button"
                                    className="sentence-choice"
                                    aria-pressed={s.id === current}
                                    onClick={() =>
                                        saveProfile({ template: s.id })
                                            .then(() => {
                                                setOpen(false);
                                                onSaved();
                                            })
                                            .catch((e: Error) =>
                                                setError(e.message),
                                            )
                                    }
                                >
                                    <Sentence
                                        text={s.text}
                                        traits={traits}
                                        gender={profile.gender}
                                    />
                                </button>
                            </li>
                        ))}
                    </ul>
                    {error && (
                        <p className="share__error mono" role="alert">
                            {error}
                        </p>
                    )}
                </Panel>
            )}
        </>
    );
};

// Another of the film's TMDB posters, for my top 5 only.
const FavoritePosters = ({
    tmdbId,
    tv = false,
    current,
    onPick,
}: {
    tmdbId: number;
    // a show's posters
    tv?: boolean;
    current: string | null;
    onPick: (url: string | null) => void;
}) => {
    const [posters, setPosters] = useState<ReadonlyArray<string> | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        filmPosters(tmdbId, tv)
            .then(setPosters)
            .catch((e: Error) => setError(e.message));
    }, [tmdbId, tv]);
    return (
        <div className="fav-edit__posters">
            <p className="mono muted" style={{ margin: 0 }}>
                Seulement sur ton profil.{" "}
                <button
                    type="button"
                    className="link-button"
                    onClick={() => onPick(null)}
                >
                    Celle par défaut
                </button>
            </p>
            {error && <p className="share__error mono">{error}</p>}
            {posters === null ? (
                <div className="loader" />
            ) : posters.length === 0 ? (
                <p className="mono muted">TMDB n'a pas d'autre affiche.</p>
            ) : (
                <div className="picker">
                    {posters.map((url) => (
                        <button
                            type="button"
                            key={url}
                            className="picker__item"
                            aria-current={url === current}
                            onClick={() => onPick(url)}
                        >
                            <img
                                src={url.replace("/w500/", "/w185/")}
                                alt=""
                                loading="lazy"
                            />
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

// One of my five while editing them: a bar like the page layout's
// (BrickEditor), dragged by its handle -- mouse, finger, or keyboard
// (Espace then ↑ ↓) -- with its poster choice and its removal.
const FavoriteBar = ({
    film,
    rank,
    poster,
    tv,
    picking,
    onPicking,
    onPoster,
    onRemove,
}: {
    film: ApiProfileFilm;
    rank: number;
    poster: string | null;
    tv: boolean;
    picking: boolean;
    onPicking: () => void;
    onPoster: (url: string | null) => void;
    onRemove: () => void;
}) => {
    const {
        attributes,
        listeners,
        setNodeRef,
        setActivatorNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: String(film.tmdbId) });
    return (
        <li
            ref={setNodeRef}
            className={`brick-bar fav-bar${isDragging ? " is-dragging" : ""}`}
            style={{
                transform: CSS.Translate.toString(transform),
                transition,
            }}
        >
            <div className="fav-bar__row">
                <button
                    type="button"
                    className="brick-bar__handle"
                    ref={setActivatorNodeRef}
                    aria-label={`Déplacer « ${film.title} »`}
                    {...attributes}
                    {...listeners}
                >
                    ⠿
                </button>
                <span className="fav-bar__rank mono muted">{rank}</span>
                <span className="fav-edit__thumb">
                    {poster && (
                        <img src={poster.replace("/w500/", "/w92/")} alt="" />
                    )}
                </span>
                <span className="brick-bar__text">
                    <strong>{film.title}</strong>
                    <span className="mono muted">{film.year ?? ""}</span>
                </span>
                {film.tmdbId > 0 && (
                    <button
                        type="button"
                        className="brick-eye mono"
                        aria-pressed={picking}
                        onClick={onPicking}
                    >
                        Affiche
                    </button>
                )}
                <button
                    type="button"
                    className="brick-eye fav-bar__remove mono"
                    aria-pressed={false}
                    onClick={onRemove}
                    aria-label={`Retirer « ${film.title} »`}
                >
                    Retirer
                </button>
            </div>
            {picking && (
                <FavoritePosters
                    tmdbId={film.tmdbId}
                    tv={tv}
                    current={poster}
                    onPick={onPoster}
                />
            )}
        </li>
    );
};

// My five films (or shows) on my profile: the posters, and "Modifier"
// turning them in place into bars to drag, change or remove, a search
// for the free places, then Enregistrer.
const FavoritesSection = ({
    profile,
    kind = "film",
    editable,
    onSaved,
}: {
    profile: ApiProfile;
    // my five films, or my five shows
    kind?: "film" | "show";
    editable: boolean;
    onSaved: () => void;
}) => {
    const { isMe } = profile;
    const isFilm = kind === "film";
    const initial = isFilm ? profile.favorites : profile.favoriteShows;
    const [open, setOpen] = useState(false);
    const [films, setFilms] = useState<ReadonlyArray<ApiProfileFilm>>(initial);
    // Posters chosen, by film; the films' own otherwise.
    const chosenOf = (list: ReadonlyArray<ApiProfileFilm>) =>
        new Map(
            list.flatMap((f) =>
                f.chosenPoster && f.posterUrl
                    ? [[f.tmdbId, f.posterUrl] as const]
                    : [],
            ),
        );
    const [posters, setPosters] = useState<ReadonlyMap<number, string>>(() =>
        chosenOf(initial),
    );
    const [picking, setPicking] = useState<number | null>(null);
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ReadonlyArray<FilmCandidate>>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
        // a finger holds a moment first, so the page still scrolls
        useSensor(TouchSensor, {
            activationConstraint: { delay: 150, tolerance: 6 },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        }),
    );
    useEffect(() => {
        const q = query.trim();
        if (q.length < 2) {
            setResults([]);
            return;
        }
        let alive = true;
        const timer = setTimeout(() => {
            (isFilm
                ? searchFilms(q, null)
                : searchShows(q).then((found) =>
                      found.map(
                          (f) =>
                              ({
                                  ...f,
                                  originalTitle: f.title,
                              }) as FilmCandidate,
                      ),
                  )
            )
                .then((found) => alive && setResults(found.slice(0, 8)))
                .catch((e: Error) => alive && setError(e.message));
        }, 300);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [query, isFilm]);

    const onDragEnd = (e: DragEndEvent) => {
        if (!e.over || e.active.id === e.over.id) return;
        setFilms((list) => {
            const from = list.findIndex(
                (f) => String(f.tmdbId) === e.active.id,
            );
            const to = list.findIndex((f) => String(f.tmdbId) === e.over?.id);
            if (from < 0 || to < 0) return list;
            const next = [...list];
            const [moved] = next.splice(from, 1);
            if (moved) next.splice(to, 0, moved);
            return next;
        });
    };

    const postersOf = (list: ReadonlyArray<ApiProfileFilm>) =>
        list.flatMap((f) => {
            const url = posters.get(f.tmdbId);
            return url ? [{ tmdbId: f.tmdbId, url }] : [];
        });
    const save = () => {
        setBusy(true);
        setError(null);
        saveProfile(
            isFilm
                ? {
                      favorites: films.map((f) => f.tmdbId),
                      favoritePosters: postersOf(films),
                  }
                : {
                      favoriteShows: films.map((f) => f.tmdbId),
                      favoriteShowPosters: postersOf(films),
                  },
        )
            .then(() => {
                setOpen(false);
                onSaved();
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    const list = isFilm ? profile.favorites : profile.favoriteShows;
    const title = isFilm
        ? isMe
            ? "Mes 5 films"
            : "Ses 5 films"
        : isMe
          ? "Mes 5 séries"
          : "Ses 5 séries";

    if (!open)
        return (
            <>
                <h2 className="mono muted">{title}</h2>
                {list.length === 0 && !editable ? (
                    <p className="mono muted">
                        {isFilm
                            ? "Pas encore choisis."
                            : "Pas encore choisies."}
                    </p>
                ) : (
                    <div className="favs">
                        {Array.from({ length: FAVORITES }, (_, i) => (
                            <FilmSlot
                                // biome-ignore lint/suspicious/noArrayIndexKey: five fixed slots
                                key={i}
                                film={list[i]}
                                show={!isFilm}
                            />
                        ))}
                    </div>
                )}
                {editable && (
                    <div className="share__buttons" style={{ marginTop: 20 }}>
                        <button
                            type="button"
                            className="action"
                            onClick={() => {
                                setFilms(initial);
                                setPosters(chosenOf(initial));
                                setPicking(null);
                                setQuery("");
                                setError(null);
                                setOpen(true);
                            }}
                        >
                            {isFilm
                                ? "Modifier mes films"
                                : "Modifier mes séries"}
                        </button>
                    </div>
                )}
            </>
        );

    return (
        <>
            <h2 className="mono muted">{title}</h2>
            <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={onDragEnd}
            >
                <SortableContext
                    items={films.map((f) => String(f.tmdbId))}
                    strategy={verticalListSortingStrategy}
                >
                    <ol className="brick-bars">
                        {films.map((f, i) => (
                            <FavoriteBar
                                key={f.tmdbId}
                                film={f}
                                rank={i + 1}
                                poster={
                                    posters.get(f.tmdbId) ??
                                    (f.chosenPoster ? null : f.posterUrl)
                                }
                                tv={!isFilm}
                                picking={picking === f.tmdbId}
                                onPicking={() =>
                                    setPicking((p) =>
                                        p === f.tmdbId ? null : f.tmdbId,
                                    )
                                }
                                onPoster={(url) => {
                                    setPosters((m) => {
                                        const next = new Map(m);
                                        if (url === null) next.delete(f.tmdbId);
                                        else next.set(f.tmdbId, url);
                                        return next;
                                    });
                                    setPicking(null);
                                }}
                                onRemove={() =>
                                    setFilms((l) =>
                                        l.filter((x) => x.tmdbId !== f.tmdbId),
                                    )
                                }
                            />
                        ))}
                        {films.length < FAVORITES && (
                            <li className="brick-bar fav-bar fav-bar--free">
                                <div className="add-show">
                                    <input
                                        className="search"
                                        placeholder={
                                            isFilm
                                                ? `Ajouter un film (${FAVORITES - films.length} place${FAVORITES - films.length > 1 ? "s" : ""})…`
                                                : `Ajouter une série (${FAVORITES - films.length} place${FAVORITES - films.length > 1 ? "s" : ""})…`
                                        }
                                        value={query}
                                        onChange={(e) =>
                                            setQuery(e.target.value)
                                        }
                                        aria-label={
                                            isFilm
                                                ? "Chercher un film"
                                                : "Chercher une série"
                                        }
                                    />
                                    <ul className="add-show__results">
                                        {results
                                            .filter(
                                                (r) =>
                                                    !films.some(
                                                        (f) =>
                                                            f.tmdbId ===
                                                            r.tmdbId,
                                                    ),
                                            )
                                            .map((r) => (
                                                <li key={r.tmdbId}>
                                                    <button
                                                        type="button"
                                                        className="fav-pick"
                                                        onClick={() => {
                                                            setFilms((l) => [
                                                                ...l,
                                                                {
                                                                    tmdbId: r.tmdbId,
                                                                    title: r.title,
                                                                    year: r.year,
                                                                    posterUrl:
                                                                        r.posterUrl,
                                                                },
                                                            ]);
                                                            setQuery("");
                                                            setResults([]);
                                                        }}
                                                    >
                                                        {r.title}{" "}
                                                        <span className="mono muted">
                                                            {r.year ?? ""}
                                                        </span>
                                                    </button>
                                                </li>
                                            ))}
                                    </ul>
                                </div>
                            </li>
                        )}
                    </ol>
                </SortableContext>
            </DndContext>
            <div className="share__buttons" style={{ marginTop: 20 }}>
                <button
                    type="button"
                    className="action action--primary"
                    disabled={busy}
                    onClick={save}
                >
                    {busy ? "…" : "Enregistrer"}
                </button>
                <button
                    type="button"
                    className="action"
                    disabled={busy}
                    onClick={() => setOpen(false)}
                >
                    Annuler
                </button>
            </div>
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </>
    );
};

// The picture behind the top of my page: one of my top film's or top
// show's backdrops, picked while arranging the page.
const BackdropPicker = ({
    profile,
    current,
    onPick,
}: {
    profile: ApiProfile;
    current: string | null;
    onPick: (url: string | null) => void;
}) => {
    const film = profile.favorites[0];
    const show = profile.favoriteShows[0];
    const [stills, setStills] = useState<{
        readonly film: ReadonlyArray<string>;
        readonly show: ReadonlyArray<string>;
    } | null>(null);
    useEffect(() => {
        Promise.all([
            film && film.tmdbId > 0
                ? filmStills(film.tmdbId).catch(() => [])
                : Promise.resolve([]),
            show
                ? filmStills(show.tmdbId, true).catch(() => [])
                : Promise.resolve([]),
        ]).then(([f, s]) => setStills({ film: f, show: s }));
    }, [film, show]);
    const group = (title: string, paths: ReadonlyArray<string>) =>
        paths.length > 0 && (
            <>
                <h3 className="mono muted backdrop-pick__title">{title}</h3>
                <div className="art-picker art-picker--backdrop">
                    {paths.map((path) => {
                        const url = `https://image.tmdb.org/t/p/w1280${path}`;
                        return (
                            <button
                                type="button"
                                key={path}
                                className="art-picker__item"
                                aria-current={url === current}
                                onClick={() => onPick(url)}
                            >
                                <img
                                    src={`https://image.tmdb.org/t/p/w300${path}`}
                                    alt=""
                                    loading="lazy"
                                />
                            </button>
                        );
                    })}
                </div>
            </>
        );
    return (
        <>
            <p className="mono muted" style={{ marginTop: 0 }}>
                Parmi les images de ton film et de ta série en tête.{" "}
                <button
                    type="button"
                    className="link-button"
                    onClick={() => onPick(null)}
                >
                    Celle par défaut
                </button>
            </p>
            {stills === null ? (
                <div className="loader" />
            ) : stills.film.length + stills.show.length === 0 ? (
                <p className="mono muted">
                    Choisis d'abord un film ou une série en tête de tes 5.
                </p>
            ) : (
                <>
                    {film && group(film.title, stills.film)}
                    {show && group(show.title, stills.show)}
                </>
            )}
        </>
    );
};

// Choose my "binge watchage actuel": a search, a click saves it.
const CurrentShowPicker = ({
    profile,
    onSaved,
}: {
    profile: ApiProfile;
    onSaved: () => void;
}) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<ReadonlyArray<ApiShowCandidate>>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (open) searchRef.current?.focus();
    }, [open]);
    useEffect(() => {
        const q = query.trim();
        if (q.length < 2) {
            setResults([]);
            return;
        }
        let alive = true;
        const timer = setTimeout(() => {
            searchShows(q)
                .then((found) => alive && setResults(found.slice(0, 8)))
                .catch((e: Error) => alive && setError(e.message));
        }, 300);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [query]);

    const save = (currentShow: number | null) => {
        setBusy(true);
        setError(null);
        saveProfile({ currentShow })
            .then(() => {
                setOpen(false);
                onSaved();
            })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };
    const current = profile.currentShow?.card.tmdbId ?? null;

    return (
        <>
            <button
                type="button"
                className="binge__edit mono"
                onClick={() => {
                    setQuery("");
                    setResults([]);
                    setOpen(true);
                }}
                title={current === null ? undefined : "Changer de série"}
            >
                {current === null ? "+ Choisir une série" : "✎"}
            </button>
            {current !== null && (
                <button
                    type="button"
                    className="binge__edit mono"
                    disabled={busy}
                    onClick={() => save(null)}
                    title="Retirer"
                    aria-label="Retirer"
                >
                    ✕
                </button>
            )}
            {open && (
                <Panel
                    title="Binge watchage actuel"
                    onClose={() => setOpen(false)}
                >
                    <p className="mono muted">
                        La série que tu regardes ou rattrapes en ce moment.
                    </p>
                    <div className="add-show">
                        <input
                            ref={searchRef}
                            className="search"
                            placeholder="Chercher une série…"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            aria-label="Chercher une série"
                        />
                        <ul className="add-show__results">
                            {results
                                .filter((r) => r.tmdbId !== current)
                                .map((r) => (
                                    <li key={r.tmdbId}>
                                        <button
                                            type="button"
                                            className="fav-pick"
                                            disabled={busy}
                                            onClick={() => save(r.tmdbId)}
                                        >
                                            {r.title}{" "}
                                            <span className="mono muted">
                                                {r.year ?? ""}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                        </ul>
                    </div>
                    {error && (
                        <p className="share__error mono" role="alert">
                            {error}
                        </p>
                    )}
                </Panel>
            )}
        </>
    );
};

// "Binge watchage actuel", in the header: the show someone is in the
// middle of: titled poster and progress.
const CurrentShow = ({
    current,
    isMe,
}: {
    current: ApiProfileCurrentShow;
    isMe: boolean;
}) => {
    const { card, progress } = current;
    const total = card.totalEpisodes;
    const watched = progress?.watched ?? 0;
    return (
        <a className="binge__show" href={href.show(card.tmdbId)}>
            <span className="binge__poster">
                {card.posterUrl && (
                    <img
                        src={card.posterUrl.replace("/w500/", "/w92/")}
                        alt=""
                    />
                )}
            </span>
            <span className="binge__body">
                <span className="binge__title">{card.title}</span>
                {progress ? (
                    <>
                        <span
                            className="progress binge__progress"
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={total}
                            aria-valuenow={watched}
                        >
                            <i
                                style={{
                                    width: `${total === 0 ? 0 : (watched / total) * 100}%`,
                                }}
                            />
                        </span>
                        <span className="mono muted binge__count">
                            {watched} / {total}
                            {progress.next &&
                                ` · ${episodeLabel(progress.next.season, progress.next.episode)}`}
                        </span>
                    </>
                ) : (
                    isMe && (
                        <span className="mono muted binge__count">
                            Suis-la dans Séries pour la progression
                        </span>
                    )
                )}
            </span>
        </a>
    );
};

// Pin one of my public comments (or none).
const PinPicker = ({
    profile,
    onSaved,
}: {
    profile: ApiProfile;
    onSaved: () => void;
}) => {
    const [open, setOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const pin = (sessionId: string | null) =>
        saveProfile({ pinned: sessionId })
            .then(() => {
                setOpen(false);
                onSaved();
            })
            .catch((e: Error) => setError(e.message));
    return (
        <>
            <button
                type="button"
                className="action"
                onClick={() => setOpen(true)}
            >
                {profile.pinned
                    ? "Changer de commentaire"
                    : "Épingler un commentaire"}
            </button>
            {open && (
                <Panel
                    title="Ton commentaire épinglé"
                    onClose={() => setOpen(false)}
                >
                    {(profile.comments ?? []).length === 0 && (
                        <p className="mono muted">
                            Aucun commentaire public pour l'instant.
                        </p>
                    )}
                    <ul className="pin-list">
                        {(profile.comments ?? []).map((c) => (
                            <li key={c.sessionId}>
                                <button
                                    type="button"
                                    className="pin-choice"
                                    aria-pressed={
                                        profile.pinned?.sessionId ===
                                        c.sessionId
                                    }
                                    onClick={() => pin(c.sessionId)}
                                >
                                    <span className="mono muted">
                                        {c.film.title}
                                        {c.rating !== null &&
                                            ` · ${c.rating}/10`}
                                    </span>
                                    <q>
                                        <RichText text={c.comment} />
                                    </q>
                                </button>
                            </li>
                        ))}
                    </ul>
                    {profile.pinned && (
                        <button
                            type="button"
                            className="action"
                            onClick={() => pin(null)}
                        >
                            Ne plus épingler
                        </button>
                    )}
                    {error && (
                        <p className="share__error mono" role="alert">
                            {error}
                        </p>
                    )}
                </Panel>
            )}
        </>
    );
};

// Turned off: gone for everyone; while arranging, still there but faded,
// with its switch.
const Fixed = ({
    id,
    label,
    layout,
    editing,
    onToggle,
    children,
}: {
    id: ProfileFixed;
    label: string;
    layout: ProfileLayout;
    editing: boolean;
    onToggle: (id: ProfileFixed) => void;
    children: React.ReactNode;
}) => {
    const hidden = layout.hidden.includes(id);
    if (hidden && !editing) return null;
    if (!editing) return <>{children}</>;
    return (
        <div className={`fixed-bit${hidden ? " is-off" : ""}`}>
            <EyeToggle
                hidden={hidden}
                label={label}
                className="fixed-bit__eye"
                onToggle={() => onToggle(id)}
            />
            <div className="fixed-bit__body">{children}</div>
        </div>
    );
};

const ProfileBody = ({
    profile,
    dev,
    onSaved,
    onNameChanged,
}: {
    profile: ApiProfile;
    dev: boolean;
    onSaved: () => void;
    onNameChanged: () => void;
}) => {
    const { person, stats, isMe } = profile;
    // The first favourite's backdrop, else its poster blurred.
    const favourite = profile.favorites[0];
    const backdrop = profile.favorites.find((f) => f.posterUrl)?.posterUrl;
    const filmArt = useFilmArt("movie", favourite?.tmdbId);
    // The backdrop I picked (shown at once, the server catches up), over
    // my top film's own.
    const [picked, setPicked] = useState(profile.backdrop ?? null);
    useEffect(() => setPicked(profile.backdrop ?? null), [profile.backdrop]);
    const [pickingBackdrop, setPickingBackdrop] = useState(false);
    const art = picked ? { backdropUrl: picked, logoUrl: null } : filmArt;
    const sentenceText = profileSentenceText(profile);
    // Shown at once; the server catches up.
    const [draw, setDraw] = useState(profile.draw);
    useEffect(() => setDraw(profile.draw), [profile.draw]);
    const traits = drawTraits(profile.traits, draw);
    const redraw = (next: number) => {
        const before = draw;
        setDraw(next);
        saveProfile({ draw: next })
            .then(onSaved)
            .catch(() => setDraw(before));
    };
    // The page's arrangement: shown at once, saved behind.
    const [layout, setLayout] = useState(profile.layout);
    const savedLayout = JSON.stringify(profile.layout);
    // biome-ignore lint/correctness/useExhaustiveDependencies: the stored layout, by value
    useEffect(() => setLayout(profile.layout), [savedLayout]);
    const [editing, setEditing] = useState(false);
    const [layoutError, setLayoutError] = useState<string | null>(null);
    const saveLayout = (next: ProfileLayout) => {
        const before = layout;
        setLayout(next);
        setLayoutError(null);
        saveProfile({ layout: next }).catch((e: Error) => {
            setLayout(before);
            setLayoutError(e.message);
        });
    };
    const toggle = (id: ProfileBrick | ProfileFixed) =>
        saveLayout({
            ...layout,
            hidden: layout.hidden.includes(id)
                ? layout.hidden.filter((h) => h !== id)
                : [...layout.hidden, id],
        });
    const editable = isMe && (!programme || editing);
    const fixed = { layout, editing, onToggle: toggle };
    const home = profile.countries.home;
    const homeCity = home ? cityFor(person.id, home) : null;
    const best = profile.countries.list.find((c) => c.code === home);

    // The big bricks: what each shows, null when it has nothing here.
    const bricks: Record<
        ProfileBrick,
        { label: string; hint: string; node: React.ReactNode } | null
    > = {
        style:
            profile.ratingStyle || profile.viewerRole
                ? {
                      label: "Toi en deux mots",
                      hint: "Le rôle et la note en un mot",
                      node: (
                          <RatingWord
                              style={profile.ratingStyle}
                              role={profile.viewerRole}
                              gender={profile.gender}
                              isMe={isMe}
                          />
                      ),
                  }
                : null,
        // the medals: on dev only for now (2026-10-30)
        duels:
            dev && profile.duels.wins.length > 0
                ? {
                      label: "Duels gagnés",
                      hint: "Les médailles",
                      node: (
                          <>
                              <h2 className="mono muted">
                                  Duels gagnés · {profile.duels.wins.length}
                              </h2>
                              <div className="medals medals--profile">
                                  {profile.duels.wins.map((d) => (
                                      <a
                                          key={d.sessionId}
                                          href={href.session(d.sessionId)}
                                      >
                                          <Medal
                                              duel={d}
                                              title={`${duelLabel(d)} · ${d.title}${d.winnerTagline ? ` · « ${plainRich(d.winnerTagline)} »` : ""}`}
                                          />
                                      </a>
                                  ))}
                              </div>
                          </>
                      ),
                  }
                : null,
        films: {
            label: isMe ? "Mes 5 films" : "Ses 5 films",
            hint: "Les favoris",
            node: (
                <FavoritesSection
                    profile={profile}
                    editable={editable}
                    onSaved={onSaved}
                />
            ),
        },
        shows: {
            label: isMe ? "Mes 5 séries" : "Ses 5 séries",
            hint: "Les séries favorites",
            node: (
                <FavoritesSection
                    profile={profile}
                    kind="show"
                    editable={editable}
                    onSaved={onSaved}
                />
            ),
        },
        countries:
            profile.countries.list.length > 0
                ? {
                      label: isMe ? "Mes pays" : "Ses pays",
                      hint: "La carte des moyennes par pays",
                      node: (
                          <>
                              <h2 className="mono muted">
                                  {isMe ? "Mes pays" : "Ses pays"}
                              </h2>
                              <Suspense fallback={<div className="loader" />}>
                                  <TasteMap countries={profile.countries} />
                              </Suspense>
                          </>
                      ),
                  }
                : null,
        divergent:
            profile.divergent.more.length + profile.divergent.less.length > 0
                ? {
                      label: "Contre l'avis du groupe",
                      hint: "Les plus gros écarts avec les autres",
                      node: (
                          <>
                              <h2 className="mono muted">
                                  Contre l'avis du groupe
                              </h2>
                              <Divergent
                                  divergent={profile.divergent}
                                  isMe={isMe}
                              />
                          </>
                      ),
                  }
                : null,
        taste: {
            label: "Affinités",
            hint: "Les goûts en commun",
            node: <TasteSection profile={profile} />,
        },
        pinned: {
            label: "Commentaire épinglé",
            hint: "Le commentaire mis en avant",
            node: (
                <>
                    <h2 className="mono muted">Commentaire épinglé</h2>
                    {profile.pinned ? (
                        programme ? (
                            <CommentTicket
                                className="stub--pinned"
                                href={
                                    profile.pinned.solo
                                        ? href.film(profile.pinned.film.tmdbId)
                                        : href.session(profile.pinned.sessionId)
                                }
                                person={person}
                                film={profile.pinned.film}
                                comment={profile.pinned.comment}
                                rating={profile.pinned.rating}
                                date={formatDate(profile.pinned.reactedAt)}
                                posterSize="w342"
                            />
                        ) : (
                            <a
                                className="pinned"
                                href={
                                    profile.pinned.solo
                                        ? href.film(profile.pinned.film.tmdbId)
                                        : href.session(profile.pinned.sessionId)
                                }
                            >
                                <span className="pinned__film mono">
                                    {profile.pinned.film.title}
                                    {profile.pinned.film.year &&
                                        ` (${profile.pinned.film.year})`}
                                    {profile.pinned.rating !== null &&
                                        ` · ${profile.pinned.rating}/10`}
                                </span>
                                <q className="pinned__comment">
                                    <RichText
                                        text={profile.pinned.comment}
                                        inLink
                                    />
                                </q>
                                <span className="pinned__date mono">
                                    {formatDate(profile.pinned.reactedAt)}
                                </span>
                            </a>
                        )
                    ) : (
                        <p className="mono muted">
                            {isMe ? "Aucun pour l'instant." : "Aucun."}
                        </p>
                    )}
                    {editable && (
                        <div
                            className="share__buttons"
                            style={{ marginTop: 20 }}
                        >
                            <PinPicker profile={profile} onSaved={onSaved} />
                        </div>
                    )}
                    {!isMe && stats.rated > 0 && (
                        <p className="mono muted" style={{ marginTop: 24 }}>
                            {plural(
                                stats.rated,
                                "note publique",
                                "notes publiques",
                            )}{" "}
                            décrivent ce profil.
                        </p>
                    )}
                </>
            ),
        },
    };

    return (
        <main className="page profile-page" data-editing={editing}>
            {editing && (
                <div className="layout-bar mono" role="status">
                    <span>
                        Arrange ta page : glisse les blocs par ⠿, masque ce que
                        tu veux
                    </span>
                    {layoutError && (
                        <span className="share__error">{layoutError}</span>
                    )}
                    <button
                        type="button"
                        className="layout-bar__done"
                        onClick={() => setPickingBackdrop(true)}
                    >
                        Changer le fond
                    </button>
                    <button
                        type="button"
                        className="layout-bar__done"
                        onClick={() => setEditing(false)}
                    >
                        Terminer
                    </button>
                </div>
            )}
            {pickingBackdrop && (
                <Panel
                    title="Le fond de ta page"
                    onClose={() => setPickingBackdrop(false)}
                >
                    <BackdropPicker
                        profile={profile}
                        current={picked}
                        onPick={(url) => {
                            const before = picked;
                            setPicked(url);
                            setPickingBackdrop(false);
                            saveProfile({ backdrop: url })
                                .then(onSaved)
                                .catch((e: Error) => {
                                    setPicked(before);
                                    setLayoutError(e.message);
                                });
                        }}
                    />
                </Panel>
            )}
            <section className="detail profile">
                {isMe && (!programme || !editing) && (
                    <button
                        type="button"
                        className="layout-pen"
                        aria-pressed={editing}
                        title={editing ? "Terminer" : "Modifier mon profil"}
                        aria-label={
                            editing ? "Terminer" : "Modifier mon profil"
                        }
                        onClick={() => setEditing((e) => !e)}
                    >
                        {editing ? "✓" : "✎"}
                    </button>
                )}
                <HeaderArt
                    art={art}
                    poster={backdrop?.replace("/w500/", "/w342/")}
                />
                <div className="profile__top">
                    <div>
                        <div className="profile__id">
                            <span className="profile__avatar">
                                <Avatar person={person} large />
                            </span>
                            <div className="profile__name-col">
                                {editable ? (
                                    <NameEditor
                                        profile={profile}
                                        onSaved={onNameChanged}
                                    />
                                ) : (
                                    <h1 className="detail__title">
                                        {person.name}
                                    </h1>
                                )}
                                {home && (
                                    <Fixed
                                        id="home"
                                        label="La ville"
                                        {...fixed}
                                    >
                                        <p
                                            className="profile__home mono"
                                            title={
                                                best
                                                    ? `Le pays dont ${isMe ? "tu préfères" : "ce profil préfère"} les flims : ${best.average.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} de moyenne sur ${plural(best.films, "flim", "flims")}`
                                                    : undefined
                                            }
                                        >
                                            <span aria-hidden>📍</span>
                                            {homeCity ? `${homeCity}, ` : ""}
                                            {countryName(home)}
                                        </p>
                                    </Fixed>
                                )}
                            </div>
                        </div>
                        <Fixed id="sentence" label="La phrase" {...fixed}>
                            <p className="profile__bio">
                                <Sentence
                                    text={sentenceText}
                                    traits={traits}
                                    gender={profile.gender}
                                    films={profile.traitFilms}
                                />
                            </p>
                            {editable && (
                                <div className="share__buttons">
                                    <SentencePicker
                                        profile={profile}
                                        canWrite={dev}
                                        traits={traits}
                                        onSaved={onSaved}
                                    />
                                    <button
                                        type="button"
                                        className="action"
                                        title="D'autres tags parmi les tiens"
                                        onClick={() => redraw(newDraw())}
                                    >
                                        Piocher d'autres tags
                                    </button>
                                    {draw !== 0 && (
                                        <button
                                            type="button"
                                            className="action"
                                            onClick={() => redraw(0)}
                                        >
                                            Mes meilleurs tags
                                        </button>
                                    )}
                                    <GenderToggle
                                        profile={profile}
                                        onSaved={onSaved}
                                    />
                                </div>
                            )}
                        </Fixed>
                        {(editable || profile.currentShow) && (
                            <Fixed
                                id="binge"
                                label="Binge watchage actuel"
                                {...fixed}
                            >
                                <div className="binge">
                                    <div className="binge__head mono muted">
                                        Binge watchage actuel
                                        {editable && (
                                            <CurrentShowPicker
                                                profile={profile}
                                                onSaved={onSaved}
                                            />
                                        )}
                                    </div>
                                    {profile.currentShow && (
                                        <CurrentShow
                                            current={profile.currentShow}
                                            isMe={isMe}
                                        />
                                    )}
                                </div>
                            </Fixed>
                        )}
                    </div>
                    <Fixed id="altar" label="L'autel" {...fixed}>
                        <Altar
                            idol={profile.idol}
                            isMe={editable}
                            onSaved={onSaved}
                        />
                    </Fixed>
                </div>
                <Fixed id="facts" label="Les chiffres" {...fixed}>
                    <div className="facts">
                        {[
                            ["Séances ensemble", String(stats.seen)],
                            ["Films vus", String(stats.films)],
                            ["Notes", String(stats.rated)],
                            [
                                "Duels",
                                profile.duels.wins.length +
                                    profile.duels.losses >
                                0
                                    ? `${profile.duels.wins.length} V · ${profile.duels.losses} D`
                                    : null,
                            ],
                            [
                                "Moyenne",
                                stats.average === null
                                    ? null
                                    : `${stats.average.toLocaleString("fr-FR")} / 10`,
                            ],
                        ]
                            .filter(([, v]) => v)
                            .map(([label, value]) => (
                                <div className="fact" key={label}>
                                    <div className="mono muted">{label}</div>
                                    <div className="fact__value">{value}</div>
                                </div>
                            ))}
                    </div>
                </Fixed>
            </section>

            {editing ? (
                <>
                    <section className="show-section">
                        <BrickEditor
                            bars={PROFILE_BRICKS.flatMap((id) => {
                                const b = bricks[id];
                                return b
                                    ? [{ id, label: b.label, hint: b.hint }]
                                    : [];
                            })}
                            order={layout.order}
                            hidden={layout.hidden}
                            onOrder={(order) =>
                                saveLayout({ ...layout, order })
                            }
                            onToggle={toggle}
                        />
                    </section>
                    {programme &&
                        (["films", "shows", "pinned"] as const).map((id) => (
                            <section className="show-section" key={id}>
                                {bricks[id]?.node}
                            </section>
                        ))}
                </>
            ) : (
                layout.order.map((id) => {
                    const b = bricks[id];
                    return b && !layout.hidden.includes(id) ? (
                        <section key={id} className="show-section">
                            {b.node}
                        </section>
                    ) : null;
                })
            )}
        </main>
    );
};

export const ProfilePage = ({
    id,
    dev,
    onNameChanged,
}: {
    id: string;
    // Writing one's own sentence is on the dev site only, for now.
    dev: boolean;
    onNameChanged: () => void;
}) => {
    const [version, setVersion] = useState(0);
    const profile = useProfile(id, version);
    if (profile.state === "loading") return <Loading label="Profil" />;
    if (profile.state === "error") return <Failure message={profile.message} />;
    if (profile.data === null) {
        return (
            <main className="page">
                <section className="hero">
                    <p className="state__title">Profil introuvable.</p>
                </section>
            </main>
        );
    }
    return (
        <ProfileBody
            key={profile.data.person.id}
            profile={profile.data}
            dev={dev}
            onSaved={() => setVersion((v) => v + 1)}
            onNameChanged={() => {
                setVersion((v) => v + 1);
                onNameChanged();
            }}
        />
    );
};
