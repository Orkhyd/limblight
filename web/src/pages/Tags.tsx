import type { ApiArchive } from "../api";
import { SagaTabs, SectionHead } from "../components/ui";
import { formatDate, plural } from "../format";
import { href } from "../router";

export const Tags = ({
    archive,
    tag,
}: {
    archive: ApiArchive;
    tag: string | null;
}) => {
    const max = Math.max(1, ...archive.tags.map((t) => t.films.length));
    const selected = archive.tags.find((t) => t.name === tag) ?? null;

    return (
        <main className="page">
            <SagaTabs current="tags" />
            <section className="hero">
                <h1 className="hero__word">
                    Tags
                    <span className="hero__count">[{archive.tags.length}]</span>
                </h1>
                <div className="tag-cloud">
                    {archive.tags.length === 0 && (
                        <p
                            className="serif"
                            style={{
                                fontSize: 30,
                                fontStyle: "italic",
                                margin: 0,
                            }}
                        >
                            Aucun tag pour l'instant —{" "}
                            <span className="mono">/tag new</span> sur Discord.
                        </p>
                    )}
                    {archive.tags.map((t) => (
                        <a
                            key={t.name}
                            className="tag-word"
                            href={
                                selected?.name === t.name
                                    ? href.tags()
                                    : href.tags(t.name)
                            }
                            aria-current={selected?.name === t.name}
                            style={{
                                fontSize: `var(--tag-size, clamp(28px, ${3 + (t.films.length / max) * 6}vw, ${48 + (t.films.length / max) * 100}px))`,
                            }}
                        >
                            {t.name}
                            <sup>{t.films.length}</sup>
                        </a>
                    ))}
                </div>
            </section>

            {selected && (
                <>
                    <SectionHead
                        index="01"
                        title={<em>{selected.name}</em>}
                        aside={plural(selected.films.length, "flim", "flims")}
                    />
                    <div className="wall">
                        {selected.films.map((entry) => {
                            const film = archive.films[String(entry.tmdbId)];
                            const session = archive.sessions.find(
                                (s) => s.tmdbId === entry.tmdbId,
                            );
                            const title = film?.title ?? `TMDB ${entry.tmdbId}`;
                            return (
                                <a
                                    key={entry.tmdbId}
                                    className="tile"
                                    href={
                                        session
                                            ? href.session(session.id)
                                            : undefined
                                    }
                                    title={`Tagué par ${archive.people[entry.taggedBy]?.name ?? "?"} le ${formatDate(entry.taggedAt)}`}
                                >
                                    {film?.posterUrl ? (
                                        <img
                                            src={film.posterUrl.replace(
                                                "/w500/",
                                                "/w342/",
                                            )}
                                            alt={title}
                                            loading="lazy"
                                        />
                                    ) : (
                                        <span className="tile__fallback">
                                            {title}
                                        </span>
                                    )}
                                    <span className="tile__meta">
                                        <span className="mono accent">
                                            {session
                                                ? "Vu ensemble"
                                                : "Pas encore vu"}
                                        </span>
                                        <span
                                            className="tile__title"
                                            style={{ display: "block" }}
                                        >
                                            {title}
                                        </span>
                                    </span>
                                </a>
                            );
                        })}
                    </div>
                </>
            )}
        </main>
    );
};
