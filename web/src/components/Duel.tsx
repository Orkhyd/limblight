import { useEffect, useState } from "react";
import { duelTag, nextMatch } from "../../../src/web/duels";
import {
    type ApiArchive,
    type ApiDuel,
    type ApiSession,
    type DuelInput,
    deleteDuel,
    duelForEdit,
    saveDuel,
} from "../api";
import { plainRich } from "../richText";
import { href } from "../router";
import { Panel } from "./FilmFixer";
import { MentionTextarea } from "./MentionTextarea";
import { RichText } from "./RichText";
import { Avatar } from "./ui";

// Duels (docs/features/duels.md): the two taglines of the duel a séance
// came from, the winner's on top. The loser's film is never shown -- the
// site doesn't even have it. Or a Spécial: one member's three films on a
// theme, the most voted watched.

export { duelTag };

export const duelLabel = (d: Pick<ApiDuel, "cycle" | "match">) =>
    d.match === null
        ? `Cycle ${d.cycle} · Spécial`
        : `Cycle ${d.cycle} · Match ${d.match}`;

// A medal for one won duel, with its cycle. Drawn in CSS until the real
// ones exist.
export const Medal = ({ duel, title }: { duel: ApiDuel; title?: string }) => (
    <span
        className="medal"
        title={
            title ??
            `${duelLabel(duel)}${duel.winnerTagline ? ` · « ${plainRich(duel.winnerTagline)} »` : ""}`
        }
    >
        <span className="medal__ribbon" aria-hidden />
        <span className="medal__disc">
            <span className="medal__cycle mono">C{duel.cycle}</span>
        </span>
    </span>
);

const Side = ({
    archive,
    personId,
    tagline,
    votes,
    won,
}: {
    archive: ApiArchive;
    personId: string | null;
    tagline: string | null;
    votes: number | null;
    won: boolean;
}) => {
    const person = personId === null ? undefined : archive.people[personId];
    return (
        <div className={won ? "duel__side duel__side--won" : "duel__side"}>
            {(personId !== null || tagline !== null) && (
                <p className="duel__tagline serif">
                    {tagline ? (
                        <>
                            « <RichText text={tagline} /> »
                        </>
                    ) : (
                        "Tagline perdue"
                    )}
                </p>
            )}
            {personId !== null ? (
                <a className="duel__who mono" href={href.profile(personId)}>
                    <Avatar person={person} />
                    {person?.name ?? personId}
                    {votes !== null && (
                        <span className="duel__votes">
                            {votes} vote{votes > 1 ? "s" : ""}
                        </span>
                    )}
                    {won && <span className="duel__crown">Vainqueur</span>}
                </a>
            ) : (
                (votes !== null || won) && (
                    <div className="duel__who mono">
                        {votes !== null && (
                            <span className="duel__votes">
                                {votes} vote{votes > 1 ? "s" : ""}
                            </span>
                        )}
                        {won && <span className="duel__crown">Vainqueur</span>}
                    </div>
                )
            )}
        </div>
    );
};

const SpecialCard = ({
    archive,
    duel,
}: {
    archive: ApiArchive;
    duel: ApiDuel;
}) => {
    const person =
        duel.winnerId === null ? undefined : archive.people[duel.winnerId];
    return (
        <section className="duel" aria-label="Spécial">
            <div className="mono accent duel__head">
                Spécial · Cycle {duel.cycle}
            </div>
            <div className="duel__side duel__side--won">
                {duel.winnerTagline !== null && (
                    <p className="duel__tagline serif">
                        <RichText text={duel.winnerTagline} />
                    </p>
                )}
                {duel.winnerId !== null ? (
                    <a
                        className="duel__who mono"
                        href={href.profile(duel.winnerId)}
                    >
                        <Avatar person={person} />
                        Proposé par {person?.name ?? duel.winnerId}
                        {duel.winnerVotes !== null && (
                            <span className="duel__votes">
                                {duel.winnerVotes} vote
                                {duel.winnerVotes > 1 ? "s" : ""}
                            </span>
                        )}
                    </a>
                ) : (
                    duel.winnerVotes !== null && (
                        <div className="duel__who mono">
                            <span className="duel__votes">
                                {duel.winnerVotes} vote
                                {duel.winnerVotes > 1 ? "s" : ""}
                            </span>
                        </div>
                    )
                )}
            </div>
            {duel.otherFilms.length > 0 && (
                <p className="duel__others mono muted">
                    Contre {duel.otherFilms.join(" et ")}
                </p>
            )}
        </section>
    );
};

export const DuelCard = ({
    archive,
    duel,
}: {
    archive: ApiArchive;
    duel: ApiDuel;
}) =>
    duel.kind === "special" ? (
        <SpecialCard archive={archive} duel={duel} />
    ) : (
        <section className="duel" aria-label="Duel">
            <div className="mono accent duel__head">
                Duel · {duelLabel(duel)}
            </div>
            <Side
                archive={archive}
                personId={duel.winnerId}
                tagline={duel.winnerTagline}
                votes={duel.winnerVotes}
                won
            />
            <div className="duel__vs mono muted" aria-hidden>
                contre
            </div>
            <Side
                archive={archive}
                personId={duel.loserId}
                tagline={duel.loserTagline}
                votes={duel.loserVotes}
                won={false}
            />
        </section>
    );

// ---- The admin's tool -------------------------------------------------

const numberOrNull = (v: string) =>
    v.trim() === "" || !/^\d+$/.test(v.trim()) ? null : Number(v.trim());

const DuelForm = ({
    archive,
    session,
    onDone,
}: {
    archive: ApiArchive;
    session: ApiSession;
    onDone: (changed: boolean) => void;
}) => {
    const existing = archive.duels.find((d) => d.sessionId === session.id);
    const suggested = nextMatch(archive.duels);
    const [kind, setKind] = useState<"duel" | "special">(
        existing?.kind ?? "duel",
    );
    const special = kind === "special";
    const [others, setOthers] = useState<ReadonlyArray<string>>([
        existing?.otherFilms[0] ?? "",
        existing?.otherFilms[1] ?? "",
    ]);
    const [loaded, setLoaded] = useState(existing === undefined);
    const [cycle, setCycle] = useState(
        String(existing?.cycle ?? suggested.cycle),
    );
    const [match, setMatch] = useState(
        String(existing?.match ?? suggested.match),
    );
    // the winner is most likely one of those in the room
    const [winnerId, setWinnerId] = useState(existing?.winnerId ?? "");
    const [loserId, setLoserId] = useState(existing?.loserId ?? "");
    const [winnerTagline, setWinnerTagline] = useState(
        existing?.winnerTagline ?? "",
    );
    const [loserTagline, setLoserTagline] = useState(
        existing?.loserTagline ?? "",
    );
    const [winnerVotes, setWinnerVotes] = useState(
        existing?.winnerVotes?.toString() ?? "",
    );
    const [loserVotes, setLoserVotes] = useState(
        existing?.loserVotes?.toString() ?? "",
    );
    const [loserFilm, setLoserFilm] = useState("");
    const [busy, setBusy] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // The loser's film only comes from the server, for the admin.
    useEffect(() => {
        if (existing === undefined) return;
        duelForEdit(session.id)
            .then((d) => setLoserFilm(d?.loserFilm ?? ""))
            .catch((e: Error) => setError(e.message))
            .finally(() => setLoaded(true));
    }, [existing, session.id]);

    const people = Object.values(archive.people).sort(
        (a, b) =>
            Number(session.viewerIds.includes(b.id)) -
                Number(session.viewerIds.includes(a.id)) ||
            a.name.localeCompare(b.name, "fr"),
    );
    const select = (
        value: string,
        onChange: (v: string) => void,
        label: string,
    ) => (
        <label>
            <span className="mono muted">{label}</span>
            <select
                className="search"
                value={value}
                onChange={(e) => onChange(e.target.value)}
            >
                <option value="">—</option>
                {people.map((p) => (
                    <option key={p.id} value={p.id}>
                        {p.name}
                    </option>
                ))}
            </select>
        </label>
    );

    const valid =
        numberOrNull(cycle) !== null &&
        winnerId !== "" &&
        winnerTagline.trim() !== "" &&
        (special ||
            (numberOrNull(match) !== null &&
                loserId !== "" &&
                winnerId !== loserId));

    const submit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!valid) return;
        const input: DuelInput = {
            sessionId: session.id,
            kind,
            cycle: numberOrNull(cycle) ?? 1,
            match: special ? null : (numberOrNull(match) ?? 1),
            winnerId,
            loserId: special ? null : loserId,
            winnerTagline: winnerTagline.trim(),
            loserTagline: special ? null : loserTagline.trim() || null,
            winnerVotes: numberOrNull(winnerVotes),
            loserVotes: special ? null : numberOrNull(loserVotes),
            loserFilm: special ? null : loserFilm.trim() || null,
            otherFilms: special
                ? others.map((f) => f.trim()).filter((f) => f !== "")
                : [],
        };
        setBusy(true);
        setError(null);
        saveDuel(input)
            .then(() => onDone(true))
            .catch((err: Error) => setError(err.message))
            .finally(() => setBusy(false));
    };

    const remove = () => {
        setBusy(true);
        setError(null);
        deleteDuel(session.id)
            .then(() => onDone(true))
            .catch((err: Error) => setError(err.message))
            .finally(() => setBusy(false));
    };

    return (
        <form className="custom-film__fields duel-form" onSubmit={submit}>
            <fieldset className="seg mono" aria-label="Type">
                <button
                    type="button"
                    aria-pressed={!special}
                    onClick={() => setKind("duel")}
                >
                    Duel
                </button>
                <button
                    type="button"
                    aria-pressed={special}
                    onClick={() => setKind("special")}
                >
                    Spécial
                </button>
            </fieldset>
            <p className="mono muted">
                {special
                    ? `Le flim choisi est celui de la séance : ${session.title}.`
                    : `Le flim gagnant est celui de la séance : ${session.title}.`}
            </p>
            <div className="custom-film__row">
                <label>
                    <span className="mono muted">Cycle</span>
                    <input
                        className="search"
                        inputMode="numeric"
                        value={cycle}
                        onChange={(e) => setCycle(e.target.value)}
                    />
                </label>
                {!special && (
                    <label>
                        <span className="mono muted">Match</span>
                        <input
                            className="search"
                            inputMode="numeric"
                            value={match}
                            onChange={(e) => setMatch(e.target.value)}
                        />
                    </label>
                )}
            </div>
            {special ? (
                <>
                    {select(winnerId, setWinnerId, "Proposé par")}
                    <label>
                        <span className="mono muted">Thème</span>
                        <MentionTextarea
                            className="search"
                            rows={2}
                            value={winnerTagline}
                            onValueChange={setWinnerTagline}
                        />
                    </label>
                    <div className="custom-film__row">
                        {[0, 1].map((i) => (
                            <label key={i}>
                                <span className="mono muted">
                                    Autre flim proposé {i + 1}
                                </span>
                                <input
                                    className="search"
                                    value={others[i]}
                                    onChange={(e) =>
                                        setOthers(
                                            others.map((f, j) =>
                                                j === i ? e.target.value : f,
                                            ),
                                        )
                                    }
                                />
                            </label>
                        ))}
                    </div>
                    <label>
                        <span className="mono muted">Votes du flim choisi</span>
                        <input
                            className="search"
                            inputMode="numeric"
                            value={winnerVotes}
                            onChange={(e) => setWinnerVotes(e.target.value)}
                        />
                    </label>
                </>
            ) : (
                <>
                    <div className="custom-film__row">
                        {select(winnerId, setWinnerId, "Vainqueur")}
                        {select(loserId, setLoserId, "Perdant·e")}
                    </div>
                    <label>
                        <span className="mono muted">Tagline gagnante</span>
                        <MentionTextarea
                            className="search"
                            rows={2}
                            value={winnerTagline}
                            onValueChange={setWinnerTagline}
                        />
                    </label>
                    <label>
                        <span className="mono muted">Tagline perdante</span>
                        <MentionTextarea
                            className="search"
                            rows={2}
                            value={loserTagline}
                            onValueChange={setLoserTagline}
                        />
                    </label>
                    <div className="custom-film__row">
                        <label>
                            <span className="mono muted">Votes vainqueur</span>
                            <input
                                className="search"
                                inputMode="numeric"
                                value={winnerVotes}
                                onChange={(e) => setWinnerVotes(e.target.value)}
                            />
                        </label>
                        <label>
                            <span className="mono muted">Votes perdant·e</span>
                            <input
                                className="search"
                                inputMode="numeric"
                                value={loserVotes}
                                onChange={(e) => setLoserVotes(e.target.value)}
                            />
                        </label>
                    </div>
                    <label>
                        <span className="mono muted">
                            Flim perdant (secret, jamais affiché)
                        </span>
                        <input
                            className="search"
                            value={loserFilm}
                            disabled={!loaded}
                            placeholder={loaded ? "Si tu l'as" : "…"}
                            onChange={(e) => setLoserFilm(e.target.value)}
                        />
                    </label>
                </>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
            <div className="duel-form__actions">
                <button
                    type="submit"
                    className="action"
                    disabled={busy || !valid || !loaded}
                >
                    {busy
                        ? "…"
                        : special
                          ? "Enregistrer le Spécial"
                          : "Enregistrer le duel"}
                </button>
                {existing &&
                    (confirmDelete ? (
                        <button
                            type="button"
                            className="link-button mono"
                            disabled={busy}
                            onClick={remove}
                        >
                            Vraiment détacher ?
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="link-button mono"
                            onClick={() => setConfirmDelete(true)}
                        >
                            Détacher ce duel
                        </button>
                    ))}
            </div>
        </form>
    );
};

export const DuelEditor = ({
    archive,
    session,
    onChanged,
}: {
    archive: ApiArchive;
    session: ApiSession;
    onChanged: () => void;
}) => {
    const [open, setOpen] = useState(false);
    const existing = archive.duels.some((d) => d.sessionId === session.id);
    return (
        <>
            <button
                type="button"
                className="link-button mono duel-editor__open"
                onClick={() => setOpen(true)}
            >
                {existing ? "Modifier le duel" : "Rattacher un duel"}
            </button>
            {open && (
                <Panel title="Duel de la séance" onClose={() => setOpen(false)}>
                    <DuelForm
                        archive={archive}
                        session={session}
                        onDone={(changed) => {
                            setOpen(false);
                            if (changed) onChanged();
                        }}
                    />
                </Panel>
            )}
        </>
    );
};
