import { byMatch, duelRecord } from "../../../src/web/duels";
import type { ApiArchive, ApiDuel } from "../api";
import { Medal } from "../components/Duel";
import { RichText } from "../components/RichText";
import { Avatar, SectionHead } from "../components/ui";
import { filmOf } from "../derive";
import { formatDate, pad, plural } from "../format";
import { programme } from "../programme";
import { href } from "../router";

// The archive of duels (docs/features/duels.md): every cycle, its matches
// in order -- the winning tagline, the film it won, the losing one -- and
// who won the most. A Spécial (one member's three films on a theme) ends
// its cycle as "★".

const Match = ({ archive, duel }: { archive: ApiArchive; duel: ApiDuel }) => {
    const session = archive.sessions.find((s) => s.id === duel.sessionId);
    const film = session ? filmOf(archive, session) : undefined;
    const name = (id: string) => archive.people[id]?.name ?? id;
    // The opposing film stays secret. Only the winner has public artwork.
    if (
        programme &&
        duel.kind === "duel" &&
        duel.winnerId !== null &&
        duel.loserId !== null
    ) {
        const scored = duel.winnerVotes !== null && duel.loserVotes !== null;
        const player = (id: string, tagline: string | null, won: boolean) => (
            <div
                className={won ? "match-side match-side--winner" : "match-side"}
            >
                <a className="match-player" href={href.profile(id)}>
                    <Avatar person={archive.people[id]} />
                    <strong>{name(id)}</strong>
                </a>
                <p>
                    {tagline ? (
                        <>
                            « 
                            <RichText text={tagline} />
                             »
                        </>
                    ) : (
                        "Tagline perdue"
                    )}
                </p>
                {won && session ? (
                    <a className="match-film" href={href.session(session.id)}>
                        {session.title} ↗
                    </a>
                ) : (
                    <span className="match-film">
                        {won ? "Film retenu" : "Film secret"}
                    </span>
                )}
            </div>
        );
        return (
            <li className="match">
                <div className="match-meta mono">
                    <span>
                        Match {duel.match === null ? "—" : pad(duel.match, 2)}
                    </span>
                    {session && <span>{formatDate(session.watchedAt)}</span>}
                </div>
                <div className="match-stage">
                    <a
                        className="match-poster"
                        href={session ? href.session(session.id) : undefined}
                        aria-label={session?.title ?? "Film retenu"}
                    >
                        {film?.posterUrl ? (
                            <img
                                src={film.posterUrl.replace("/w500/", "/w342/")}
                                alt=""
                                loading="lazy"
                            />
                        ) : (
                            <span>{session?.title ?? "★"}</span>
                        )}
                    </a>
                    {player(duel.winnerId, duel.winnerTagline, true)}
                    <div className="match-result">
                        <span className="mono">
                            <span aria-hidden="true">← </span>
                            Victoire
                            <span className="sr-only">
                                {" "}
                                de {name(duel.winnerId)}
                            </span>
                        </span>
                        {scored ? (
                            <strong>
                                <b>{duel.winnerVotes}</b>
                                <span>–</span>
                                {duel.loserVotes}
                            </strong>
                        ) : (
                            <strong>VS</strong>
                        )}
                        <small>
                            {scored
                                ? "Votes"
                                : duel.winnerVotes !== null
                                  ? plural(duel.winnerVotes, "vote", "votes")
                                  : ""}
                        </small>
                    </div>
                    {player(duel.loserId, duel.loserTagline, false)}
                    <div
                        className="match-poster match-secret"
                        aria-hidden="true"
                    >
                        <span>?</span>
                        <small className="mono">Cycle {duel.cycle}</small>
                    </div>
                </div>
            </li>
        );
    }
    return (
        <li className="duel-row">
            <a
                className="duel-row__poster"
                href={session ? href.session(session.id) : undefined}
            >
                {film?.posterUrl ? (
                    <img
                        src={film.posterUrl.replace("/w500/", "/w185/")}
                        alt={session?.title ?? ""}
                        loading="lazy"
                    />
                ) : (
                    <span className="tile__fallback">{session?.title}</span>
                )}
            </a>
            <div className="duel-row__body">
                <div className="mono muted">
                    {duel.match === null
                        ? "★ Spécial"
                        : `Match ${pad(duel.match, 2)}`}
                    {session && ` · ${formatDate(session.watchedAt)}`}
                </div>
                {duel.winnerTagline !== null && (
                    <p className="duel-row__won serif">
                        {duel.kind === "special" ? (
                            <RichText text={duel.winnerTagline} />
                        ) : (
                            <>
                                « <RichText text={duel.winnerTagline} /> »
                            </>
                        )}
                    </p>
                )}
                <div className="duel-row__who mono">
                    {duel.winnerId !== null && (
                        <a href={href.profile(duel.winnerId)}>
                            <Avatar person={archive.people[duel.winnerId]} />
                            {name(duel.winnerId)}
                        </a>
                    )}
                    {duel.winnerVotes !== null && (
                        <span className="accent">
                            {duel.loserVotes === null
                                ? `${duel.winnerVotes} vote${duel.winnerVotes > 1 ? "s" : ""}`
                                : `${duel.winnerVotes} – ${duel.loserVotes}`}
                        </span>
                    )}
                    {session && (
                        <a className="muted" href={href.session(session.id)}>
                            → {session.title}
                        </a>
                    )}
                </div>
                {duel.kind === "special"
                    ? duel.otherFilms.length > 0 && (
                          <p className="duel-row__lost serif">
                              Contre {duel.otherFilms.join(" et ")}
                          </p>
                      )
                    : (duel.loserId !== null || duel.loserTagline !== null) && (
                          <>
                              <p className="duel-row__lost serif">
                                  {duel.loserTagline ? (
                                      <>
                                          «{" "}
                                          <RichText text={duel.loserTagline} />{" "}
                                          »
                                      </>
                                  ) : (
                                      "Tagline perdue"
                                  )}
                              </p>
                              {duel.loserId !== null && (
                                  <div className="duel-row__who mono muted">
                                      <a href={href.profile(duel.loserId)}>
                                          <Avatar
                                              person={
                                                  archive.people[duel.loserId]
                                              }
                                          />
                                          {name(duel.loserId)}
                                      </a>
                                  </div>
                              )}
                          </>
                      )}
            </div>
        </li>
    );
};

export const Duels = ({
    archive,
    medals,
}: {
    archive: ApiArchive;
    // on dev only for now (2026-10-30)
    medals: boolean;
}) => {
    const cycles = [...new Set(archive.duels.map((d) => d.cycle))].sort(
        (a, b) => b - a,
    );
    // who won the most, then lost the least (a Spécial counts for neither)
    const board = [
        ...new Set(
            archive.duels.flatMap((d) =>
                d.kind === "duel"
                    ? [d.winnerId, d.loserId].filter(
                          (id): id is string => id !== null,
                      )
                    : [],
            ),
        ),
    ]
        .map((id) => {
            const { wins, losses } = duelRecord(archive.duels, id);
            return { id, wins, losses: losses.length };
        })
        .sort(
            (a, b) =>
                b.wins.length - a.wins.length ||
                a.losses - b.losses ||
                (archive.people[a.id]?.name ?? "").localeCompare(
                    archive.people[b.id]?.name ?? "",
                    "fr",
                ),
        );

    const standings = (
        <ol className="duel-board">
            {board.map((p, rank) => (
                <li key={p.id}>
                    <span className="duel-board__rank mono muted">
                        {rank + 1}
                    </span>
                    <a className="duel-board__who" href={href.profile(p.id)}>
                        <Avatar person={archive.people[p.id]} />
                        <span className="duel-board__name">
                            {archive.people[p.id]?.name ?? p.id}
                        </span>
                    </a>
                    <span
                        className="duel-board__score mono"
                        title={`${plural(p.wins.length, "victoire", "victoires")}, ${plural(p.losses, "défaite", "défaites")}`}
                    >
                        <b>{p.wins.length}</b>
                        <span className="muted">–{p.losses}</span>
                    </span>
                    {medals && p.wins.length > 0 && (
                        <span className="medals duel-board__medals">
                            {p.wins.map((d) => (
                                <Medal key={d.sessionId} duel={d} />
                            ))}
                        </span>
                    )}
                </li>
            ))}
        </ol>
    );

    return (
        <main className="page">
            <section className="hero">
                <h1 className="hero__word">
                    Duels
                    <span className="hero__count">
                        [{archive.duels.length}]
                    </span>
                </h1>
                {archive.duels.length === 0 ? (
                    <p
                        className="serif"
                        style={{ fontSize: 30, fontStyle: "italic", margin: 0 }}
                    >
                        Aucun duel archivé pour l'instant.
                    </p>
                ) : programme && board.length > 3 ? (
                    <details className="duel-standings">
                        <summary>Classement · {board.length} joueurs</summary>
                        {standings}
                    </details>
                ) : (
                    standings
                )}
            </section>

            {cycles.map((cycle, i) => {
                const matches = archive.duels
                    .filter((d) => d.cycle === cycle)
                    .sort(byMatch);
                return (
                    <section key={cycle}>
                        <SectionHead
                            index={pad(i + 1, 2)}
                            title={<em>Cycle {cycle}</em>}
                            aside={plural(matches.length, "match", "matches")}
                        />
                        <ol className="duel-rows">
                            {matches.map((d) => (
                                <Match
                                    key={d.sessionId}
                                    archive={archive}
                                    duel={d}
                                />
                            ))}
                        </ol>
                    </section>
                );
            })}
        </main>
    );
};
