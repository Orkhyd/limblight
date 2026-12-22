import { lazy, Suspense, useEffect, useId, useMemo, useState } from "react";
import { type ApiArchive, type ApiLiveChecks, liveChecks } from "../api";
import { Columns, HBars, Heatmap } from "../components/charts";
import { Avatar, SectionHead, Segmented } from "../components/ui";
import { computeStats, inScope, SCOPES, type Scope } from "../derive";
import { formatDate, genreFr, WEEKDAYS } from "../format";
import "./Stats.css";
import { href } from "../router";
import { useStickyState } from "../sticky";

// Its own chunk: the world outlines and d3-geo only load on this page.
const WorldMap = lazy(() =>
    import("../components/WorldMap").then((m) => ({ default: m.WorldMap })),
);

// Checks: two cursors meeting on the site (docs/features/live-presence.md)
// -- the total, each one's, and the pair that checks most.
const Checks = ({ archive }: { archive: ApiArchive }) => {
    const [checks, setChecks] = useState<ApiLiveChecks | null>(null);
    useEffect(() => {
        liveChecks()
            .then(setChecks)
            .catch(() => setChecks(null));
    }, []);
    if (!checks) return null;
    const personOf = (id: string) =>
        archive.people[id] ?? checks.profiles?.[id];
    const nameOf = (id: string) => personOf(id)?.name ?? id;
    const duo = checks.pairs[0];
    const top = checks.people[0];
    return (
        <>
            <SectionHead
                index="05"
                title="Checks"
                aside="Croisements de curseurs depuis le début"
            />
            {checks.total === 0 && (
                <p className="mono muted" style={{ marginTop: 32 }}>
                    Aucun check pour l'instant : croisez vos curseurs sur une
                    page.
                </p>
            )}
            {checks.total > 0 && (
                <div className="figures">
                    <div className="figure">
                        <div className="mono muted">Total des checks</div>
                        <div className="figure__value figure__value--hero">
                            {checks.total.toLocaleString("fr-FR")}
                        </div>
                    </div>
                    <div className="figure">
                        <div className="mono muted">Duos différents</div>
                        <div className="figure__value">
                            {checks.pairs.length}
                        </div>
                    </div>
                    {duo && (
                        <div className="figure">
                            <div className="mono muted">Duo le plus actif</div>
                            <div className="figure__value">{duo.count}</div>
                            <div className="figure__who mono">
                                <span className="figure__avatars">
                                    <Avatar person={personOf(duo.a)} />
                                    <Avatar person={personOf(duo.b)} />
                                </span>
                                {nameOf(duo.a)} & {nameOf(duo.b)}
                            </div>
                        </div>
                    )}
                    {top && (
                        <div className="figure">
                            <div className="mono muted">Le plus checké</div>
                            <div className="figure__value">{top.count}</div>
                            <div className="figure__who mono">
                                <Avatar person={personOf(top.id)} />
                                {nameOf(top.id)}
                            </div>
                        </div>
                    )}
                </div>
            )}
            {checks.people.length > 0 && (
                <div className="chart-grid">
                    <div style={{ gridColumn: "1 / -1" }}>
                        <h3 className="chart__title">Par personne</h3>
                        <p className="chart__sub mono muted">
                            Les checks auxquels chacun a pris part
                        </p>
                        <HBars
                            data={checks.people.map((p) => ({
                                label: nameOf(p.id),
                                value: p.count,
                                icon: <Avatar person={personOf(p.id)} />,
                                tip: (
                                    <>
                                        <strong>{nameOf(p.id)}</strong>
                                        <span>{p.count} checks</span>
                                    </>
                                ),
                            }))}
                            head={["Personne", "Checks"]}
                        />
                    </div>
                </div>
            )}
        </>
    );
};

export const Stats = ({ archive }: { archive: ApiArchive }) => {
    const [scope, setScope] = useStickyState<Scope>("stats.scope", "partagees");
    const sessions = useMemo(
        () => archive.sessions.filter((s) => inScope(s, scope)),
        [archive, scope],
    );
    const stats = useMemo(
        () => computeStats(archive, sessions),
        [archive, sessions],
    );
    const dates = useMemo(
        () => sessions.map((s) => new Date(s.watchedAt)),
        [sessions],
    );

    const [expanded, setExpanded] = useState(false);
    const [calendarToggled, setCalendarToggled] = useState(false);
    const calendarMoreId = useId();
    const latestYear = stats.last?.getFullYear();

    return (
        <main className="page stats-page">
            <section className="stats-summary">
                <div className="stats-heading">
                    <div>
                        <h1>Statistiques</h1>
                        {stats.first && stats.last && (
                            <p>
                                {formatDate(stats.first)} –{" "}
                                {formatDate(stats.last)}
                            </p>
                        )}
                    </div>
                    <Segmented
                        label="Séances"
                        options={SCOPES}
                        value={scope}
                        onChange={setScope}
                    />
                </div>

                <div className="figures">
                    <div className="figure">
                        <div className="mono muted">Séances</div>
                        <div className="figure__value figure__value--hero">
                            {stats.sessions}
                        </div>
                    </div>
                    <div className="figure">
                        <div className="mono muted">Heures de cinéma</div>
                        <div className="figure__value">
                            {stats.hours.toLocaleString("fr-FR")}
                        </div>
                    </div>
                    <div className="figure">
                        <div className="mono muted">Films différents</div>
                        <div className="figure__value">{stats.films}</div>
                    </div>
                    <div className="figure">
                        <div className="mono muted">Plus longue série</div>
                        <div className="figure__value">
                            {stats.streak} <small>sem.</small>
                        </div>
                    </div>
                </div>
            </section>

            <SectionHead
                index="01"
                title="Rythme des séances"
                aside="Une case par jour"
            />
            {dates.length ? (
                <Heatmap
                    dates={dates}
                    expanded={expanded}
                    moreId={calendarMoreId}
                />
            ) : (
                <p className="muted">Aucune séance pour cette sélection.</p>
            )}
            {stats.years.length > 1 && (
                <button
                    type="button"
                    className="calendar-toggle"
                    aria-expanded={expanded}
                    aria-controls={calendarMoreId}
                    data-toggled={calendarToggled || undefined}
                    onClick={() => {
                        setCalendarToggled(true);
                        setExpanded((v) => !v);
                    }}
                >
                    <span
                        key={expanded ? "collapse" : "expand"}
                        className="calendar-toggle__label"
                    >
                        {expanded
                            ? `Afficher uniquement ${latestYear}`
                            : `Afficher les ${stats.years.length} années`}
                    </span>
                    <span className="calendar-toggle__arrow" aria-hidden="true">
                        ↓
                    </span>
                </button>
            )}

            <div className="chart-grid">
                <div>
                    <h3 className="chart__title">Séances par année</h3>
                    <p className="chart__sub mono muted">
                        Nombre de séances par an
                    </p>
                    <Columns
                        data={stats.years.map(([y, n]) => ({
                            label: String(y),
                            value: n,
                        }))}
                        head={["Année", "Séances"]}
                    />
                </div>
                <div>
                    <h3 className="chart__title">Jour de la semaine</h3>
                    <p className="chart__sub mono muted">
                        Nombre de séances par jour
                    </p>
                    <Columns
                        data={stats.weekday.map((n, i) => ({
                            label: WEEKDAYS[i] ?? "",
                            value: n,
                        }))}
                        head={["Jour", "Séances"]}
                    />
                </div>
            </div>

            <SectionHead
                index="02"
                title="Films"
                aside={`${stats.films} titres`}
            />
            <div className="chart-grid">
                <div>
                    <h3 className="chart__title">Décennie de sortie</h3>
                    <p className="chart__sub mono muted">
                        Séances par décennie de sortie
                    </p>
                    <Columns
                        data={stats.decades.map(([d, n]) => ({
                            label: `${String(d).slice(2)}s`,
                            value: n,
                        }))}
                        head={["Décennie", "Séances"]}
                    />
                </div>
                <div>
                    <h3 className="chart__title">Genres</h3>
                    <p className="chart__sub mono muted">
                        Un film peut appartenir à plusieurs genres
                    </p>
                    <HBars
                        data={stats.genres.map(([g, n]) => ({
                            label: genreFr(g),
                            value: n,
                        }))}
                        head={["Genre", "Films"]}
                    />
                </div>
                {stats.directors.length > 0 && (
                    <div>
                        <h3 className="chart__title">
                            Réalisateurs récurrents
                        </h3>
                        <p className="chart__sub mono muted">
                            Au moins deux films différents
                        </p>
                        <ol className="ranked">
                            {stats.directors.map(([name, n]) => (
                                <li key={name}>
                                    <span className="ranked__name">{name}</span>
                                    <span className="mono muted">
                                        {n} films
                                    </span>
                                </li>
                            ))}
                        </ol>
                    </div>
                )}
                <div>
                    <h3 className="chart__title">Les mieux notés</h3>
                    <p className="chart__sub mono muted">
                        Note moyenne sur 10 et nombre de votes
                    </p>
                    {stats.topRated.length === 0 ? (
                        <p
                            className="serif"
                            style={{
                                fontSize: 28,
                                fontStyle: "italic",
                                margin: 0,
                            }}
                        >
                            Les premières notes arrivent après chaque séance.
                        </p>
                    ) : (
                        <ol className="ranked">
                            {stats.topRated.map(([id, r]) => {
                                const film = archive.films[String(id)];
                                const session = archive.sessions.find(
                                    (s) => s.tmdbId === id,
                                );
                                return (
                                    <li key={id}>
                                        <a
                                            className="ranked__name"
                                            href={
                                                session
                                                    ? href.session(session.id)
                                                    : undefined
                                            }
                                        >
                                            {film?.posterUrl && (
                                                <img
                                                    loading="lazy"
                                                    alt=""
                                                    src={film.posterUrl.replace(
                                                        "/w500/",
                                                        "/w92/",
                                                    )}
                                                />
                                            )}
                                            <span>
                                                {film?.title ?? session?.title}
                                            </span>
                                        </a>
                                        <span className="mono">
                                            <span className="accent">
                                                {r.average
                                                    .toFixed(1)
                                                    .replace(".", ",")}
                                            </span>
                                            <span className="muted">
                                                {" "}
                                                · {r.count}
                                            </span>
                                        </span>
                                    </li>
                                );
                            })}
                        </ol>
                    )}
                </div>
            </div>

            <SectionHead
                index="03"
                title="Origines des films"
                aside="Par pays d'origine"
            />
            <Suspense fallback={<div className="loader" />}>
                <WorldMap archive={archive} sessions={sessions} />
            </Suspense>

            <SectionHead
                index="04"
                title="Participation"
                aside={`${stats.people} personnes`}
            />
            <div className="chart-grid">
                <div style={{ gridColumn: "1 / -1" }}>
                    <h3 className="chart__title">Présences confirmées</h3>
                    <p className="chart__sub mono muted">
                        Séances où chacun a confirmé être là (/jévu,
                        enregistrement live)
                    </p>
                    <HBars
                        data={stats.attendance.map(([id, n]) => ({
                            label: archive.people[id]?.name ?? id,
                            value: n,
                            icon: <Avatar person={archive.people[id]} />,
                            tip: (
                                <>
                                    <strong>
                                        {archive.people[id]?.name ?? id}
                                    </strong>
                                    <span>
                                        {n} séances ·{" "}
                                        {Math.round(
                                            (n / Math.max(1, stats.sessions)) *
                                                100,
                                        )}{" "}
                                        %
                                    </span>
                                </>
                            ),
                        }))}
                        head={["Personne", "Séances"]}
                    />
                </div>
            </div>

            <Checks archive={archive} />
        </main>
    );
};
