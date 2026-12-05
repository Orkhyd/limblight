import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { type ApiArchive, type ApiLiveChecks, liveChecks } from "../api";
import { Columns, HBars, Heatmap } from "../components/charts";
import { Avatar, SectionHead, Segmented } from "../components/ui";
import { computeStats, inScope, SCOPES, type Scope } from "../derive";
import { formatDate, genreFr, WEEKDAYS } from "../format";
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
    const nameOf = (id: string) => archive.people[id]?.name ?? id;
    const duo = checks.pairs[0];
    const top = checks.people[0];
    return (
        <>
            <SectionHead
                index="05"
                title={
                    <>
                        Les <em>checks</em>
                    </>
                }
                aside="Quand deux curseurs se croisent sur le site · depuis le début"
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
                        <div className="mono muted">Checks en tout</div>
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
                            <div className="mono muted">Le duo</div>
                            <div className="figure__value">{duo.count}</div>
                            <div className="figure__who mono">
                                <span className="figure__avatars">
                                    <Avatar person={archive.people[duo.a]} />
                                    <Avatar person={archive.people[duo.b]} />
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
                                <Avatar person={archive.people[top.id]} />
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
                                icon: <Avatar person={archive.people[p.id]} />,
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

    const favoriteDay = stats.weekday.indexOf(Math.max(...stats.weekday));

    return (
        <main className="page">
            <section className="hero">
                <h1 className="hero__word">
                    Chiffres
                    <span className="hero__count">
                        [{stats.first ? stats.first.getFullYear() : "—"}–
                        {stats.last ? stats.last.getFullYear() : "—"}]
                    </span>
                </h1>
                <div
                    className="controls mono"
                    style={{
                        position: "static",
                        marginTop: 32,
                        background: "none",
                        backdropFilter: "none",
                    }}
                >
                    <Segmented
                        label="Séances"
                        options={SCOPES}
                        value={scope}
                        onChange={setScope}
                    />
                    {stats.first && stats.last && (
                        <span className="muted">
                            {formatDate(stats.first)} → {formatDate(stats.last)}
                        </span>
                    )}
                </div>

                <div className="figures">
                    <div className="figure">
                        <div className="mono muted">Séances</div>
                        <div className="figure__value figure__value--hero">
                            {stats.sessions}
                        </div>
                    </div>
                    <div className="figure">
                        <div className="mono muted">Heures de flim</div>
                        <div className="figure__value">
                            {stats.hours.toLocaleString("fr-FR")}
                        </div>
                    </div>
                    <div className="figure">
                        <div className="mono muted">Flims différents</div>
                        <div className="figure__value">{stats.films}</div>
                    </div>
                    <div className="figure">
                        <div className="mono muted">Plus longue série</div>
                        <div className="figure__value">
                            {stats.streak}
                            <span
                                className="mono muted"
                                style={{
                                    fontSize: 13,
                                    letterSpacing: 0,
                                    marginLeft: 8,
                                }}
                            >
                                sem.
                            </span>
                        </div>
                    </div>
                </div>
            </section>

            <SectionHead
                index="01"
                title={
                    <>
                        Le <em>rythme</em>
                    </>
                }
                aside="Une case = un jour"
            />
            <Heatmap dates={dates} />

            <div className="chart-grid">
                <div>
                    <h3 className="chart__title">Séances par année</h3>
                    <p className="chart__sub mono muted">Volume annuel</p>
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
                        Le {WEEKDAYS[favoriteDay]?.toLowerCase()}. est le soir
                        de cinéma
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
                title={
                    <>
                        Les <em>flims</em>
                    </>
                }
                aside={`${stats.films} titres`}
            />
            <div className="chart-grid">
                <div>
                    <h3 className="chart__title">Décennie de sortie</h3>
                    <p className="chart__sub mono muted">
                        Année de sortie des flims vus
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
                        Un flim compte dans chacun de ses genres
                    </p>
                    <HBars
                        data={stats.genres.map(([g, n]) => ({
                            label: genreFr(g),
                            value: n,
                        }))}
                        head={["Genre", "Séances"]}
                    />
                </div>
                {stats.directors.length > 0 && (
                    <div>
                        <h3 className="chart__title">
                            Réalisateurs récurrents
                        </h3>
                        <p className="chart__sub mono muted">
                            Vus au moins deux fois
                        </p>
                        <ol className="ranked">
                            {stats.directors.map(([name, n]) => (
                                <li key={name}>
                                    <span className="ranked__name">{name}</span>
                                    <span className="mono muted">
                                        {n} flims
                                    </span>
                                </li>
                            ))}
                        </ol>
                    </div>
                )}
                <div>
                    <h3 className="chart__title">Les mieux notés</h3>
                    <p className="chart__sub mono muted">
                        Moyenne des notes du serveur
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
                                            {archive.films[String(id)]?.title}
                                        </a>
                                        <span className="mono">
                                            <span className="accent">
                                                {r.average.toFixed(1)}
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
                title={
                    <>
                        Le <em>monde</em>
                    </>
                }
                aside="Par pays d'origine"
            />
            <Suspense fallback={<div className="loader" />}>
                <WorldMap archive={archive} sessions={sessions} />
            </Suspense>

            <SectionHead
                index="04"
                title={
                    <>
                        La <em>troupe</em>
                    </>
                }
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
