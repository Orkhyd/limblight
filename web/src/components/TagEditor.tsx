import { useEffect, useId, useRef, useState } from "react";
import {
    type ApiSaga,
    addFilmTag,
    type CollectionSummary,
    createSaga,
    editSaga,
    filmCollection,
    removeFilmTag,
} from "../api";
import { href } from "../router";

type Choice =
    | { readonly kind: "tag"; readonly name: string }
    | { readonly kind: "saga"; readonly saga: ApiSaga }
    | { readonly kind: "collection"; readonly collection: CollectionSummary }
    | { readonly kind: "newTag"; readonly name: string }
    | { readonly kind: "newSaga"; readonly name: string };

// Case- and accent-blind, so "eveil" finds "Éveil".
const fold = (s: string) =>
    s
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase()
        .trim();

// Matches starting with what's typed come before matches inside.
const ranked = <A,>(
    items: ReadonlyArray<A>,
    name: (a: A) => string,
    q: string,
) =>
    items
        .filter((a) => fold(name(a)).includes(q))
        .sort(
            (a, b) =>
                Number(!fold(name(a)).startsWith(q)) -
                    Number(!fold(name(b)).startsWith(q)) ||
                name(a).localeCompare(name(b), "fr"),
        );

const label = (c: Choice) => {
    switch (c.kind) {
        case "tag":
            return c.name;
        case "saga":
            return c.saga.name;
        case "collection":
            return c.collection.name;
        case "newTag":
            return `Créer le tag « ${c.name} »`;
        case "newSaga":
            return `Créer la saga « ${c.name} »`;
    }
};

const hint = (c: Choice) => {
    switch (c.kind) {
        case "tag":
            return "Tag";
        case "saga":
            return `Saga · ${c.saga.films.length} flims`;
        case "collection":
            return "Saga TMDB · flims et ordre officiels";
        default:
            return "";
    }
};

// A film's tags and sagas on its session page. Each tag links to its
// page (× on the ones you added); each saga shows where the film sits in
// it. One field adds either: what you type filters existing tags and
// sagas in a dropdown, with the film's TMDB collection offered as a saga
// and "create" options when nothing matches exactly.
export const TagEditor = ({
    tmdbId,
    tags,
    taggedBy,
    allTags,
    sagas,
    viewerId,
    onChanged,
}: {
    tmdbId: number;
    tags: ReadonlyArray<string>;
    taggedBy: (name: string) => string | undefined;
    allTags: ReadonlyArray<string>;
    sagas: ReadonlyArray<ApiSaga>;
    viewerId: string | null;
    onChanged: () => void;
}) => {
    const [draft, setDraft] = useState("");
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [collection, setCollection] = useState<CollectionSummary | null>(
        null,
    );
    const listId = useId();
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (viewerId === null) return;
        let alive = true;
        filmCollection(tmdbId)
            .then((c) => alive && setCollection(c))
            .catch(() => {
                // no suggestion then
            });
        return () => {
            alive = false;
        };
    }, [tmdbId, viewerId]);

    const inSagas = sagas.filter((s) =>
        s.films.some((f) => f.tmdbId === tmdbId),
    );
    const q = fold(draft);
    const freeTags = allTags.filter((t) => !tags.includes(t));
    const freeSagas = sagas.filter((s) => !inSagas.includes(s));
    const offerCollection =
        collection !== null &&
        !sagas.some((s) => s.tmdbCollectionId === collection.id) &&
        fold(collection.name).includes(q);
    const exactTag = allTags.some((t) => fold(t) === q);
    const exactSaga = sagas.some((s) => fold(s.name) === q);
    const choices: ReadonlyArray<Choice> = [
        ...(offerCollection && collection
            ? [{ kind: "collection" as const, collection }]
            : []),
        ...ranked(freeSagas, (s) => s.name, q)
            .slice(0, q ? 5 : 3)
            .map((saga) => ({ kind: "saga" as const, saga })),
        ...ranked(freeTags, (t) => t, q)
            .slice(0, q ? 8 : 5)
            .map((name) => ({ kind: "tag" as const, name })),
        ...(q && !exactTag
            ? [{ kind: "newTag" as const, name: draft.trim() }]
            : []),
        ...(q && !exactSaga
            ? [{ kind: "newSaga" as const, name: draft.trim() }]
            : []),
    ];
    const shown = open && choices.length > 0;
    const activeIndex = Math.min(active, choices.length - 1);

    const run = (p: Promise<unknown>) => {
        setBusy(true);
        setError(null);
        p.then(() => {
            setDraft("");
            setActive(0);
            onChanged();
        })
            .catch((e: Error) => setError(e.message))
            .finally(() => setBusy(false));
    };

    const pick = (c: Choice) => {
        if (busy) return;
        switch (c.kind) {
            case "tag":
            case "newTag":
                return run(addFilmTag(tmdbId, c.name));
            case "saga":
                return run(editSaga(c.saga.id, { op: "add", tmdbId }));
            case "collection":
                return run(
                    createSaga({ tmdbCollectionId: c.collection.id }, tmdbId),
                );
            case "newSaga":
                return run(createSaga({ name: c.name }, tmdbId));
        }
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive(
                (activeIndex + step + choices.length) %
                    Math.max(1, choices.length),
            );
        } else if (e.key === "Enter") {
            e.preventDefault();
            const c = shown ? choices[activeIndex] : undefined;
            if (c) pick(c);
        } else if (e.key === "Escape") {
            if (shown) {
                setOpen(false);
            } else {
                inputRef.current?.blur();
            }
        }
    };

    return (
        <>
            <div className="mono muted" style={{ marginTop: 48 }}>
                Tags & sagas
            </div>
            <div className="chips">
                {inSagas.map((s) => (
                    <a
                        key={s.id}
                        className="chip chip--saga"
                        href={href.sagas(s.id)}
                        title={`Saga ${s.name}`}
                    >
                        ◆ {s.name}
                        <span className="muted">
                            {" "}
                            {s.films.findIndex((f) => f.tmdbId === tmdbId) + 1}/
                            {s.films.length}
                        </span>
                    </a>
                ))}
                {tags.map((t) => (
                    <span key={t} className="chip chip--tag">
                        <a href={href.tags(t)}>{t}</a>
                        {viewerId !== null && taggedBy(t) === viewerId && (
                            <button
                                type="button"
                                aria-label={`Retirer le tag ${t}`}
                                title="Retirer ce tag (tu l'as ajouté)"
                                disabled={busy}
                                onClick={() => run(removeFilmTag(tmdbId, t))}
                            >
                                ×
                            </button>
                        )}
                    </span>
                ))}
            </div>
            {viewerId !== null && (
                <div className="combo">
                    <input
                        ref={inputRef}
                        className="search"
                        role="combobox"
                        aria-expanded={shown}
                        aria-controls={listId}
                        aria-autocomplete="list"
                        aria-activedescendant={
                            shown ? `${listId}-${activeIndex}` : undefined
                        }
                        aria-label="Ajouter un tag ou une saga"
                        value={draft}
                        maxLength={60}
                        placeholder="Ajouter un tag ou une saga…"
                        // Never disabled while saving: a disabled field
                        // drops focus, and the page would then take the
                        // next Escape as "back to the list".
                        aria-busy={busy}
                        onChange={(e) => {
                            setDraft(e.target.value);
                            setActive(0);
                            setOpen(true);
                        }}
                        onFocus={() => setOpen(true)}
                        onBlur={() => setOpen(false)}
                        onKeyDown={onKeyDown}
                    />
                    {shown && (
                        <div className="combo__list" role="listbox" id={listId}>
                            {choices.map((c, i) => (
                                <div
                                    key={`${c.kind}-${label(c)}`}
                                    id={`${listId}-${i}`}
                                    role="option"
                                    tabIndex={-1}
                                    aria-selected={i === activeIndex}
                                    className={`combo__option combo__option--${c.kind}`}
                                    // mousedown, not click: the input's
                                    // blur would close the list first.
                                    onMouseDown={(e) => {
                                        e.preventDefault();
                                        pick(c);
                                    }}
                                    onMouseEnter={() => setActive(i)}
                                >
                                    <span>{label(c)}</span>
                                    <span className="mono muted">
                                        {hint(c)}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
        </>
    );
};
