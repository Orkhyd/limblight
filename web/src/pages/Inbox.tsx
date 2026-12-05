import { useEffect, useRef } from "react";
import {
    type ApiArchive,
    type ApiInboxItem,
    markInboxRead,
    useInbox,
} from "../api";
import { Emoji } from "../components/Emoji";
import { RichEmbeds, RichText } from "../components/RichText";
import { Avatar, Failure, Loading } from "../components/ui";
import { linkForSession, titleForSession } from "../derive";
import { formatDate } from "../format";
import { textWithoutEmbeds } from "../richText";

// What others did on your comments and replies. Opening it marks
// everything read; what was new on arrival stays highlighted meanwhile.
export const Inbox = ({
    archive,
    onRead,
}: {
    archive: ApiArchive;
    onRead: () => void;
}) => {
    const inbox = useInbox();
    const marked = useRef(false);
    const onReadRef = useRef(onRead);
    onReadRef.current = onRead;
    useEffect(() => {
        if (inbox.state !== "ready" || marked.current) return;
        marked.current = true;
        if (inbox.data.unread > 0)
            markInboxRead()
                .then(() => onReadRef.current())
                .catch(() => {
                    // stays unread until next time
                });
    }, [inbox]);

    if (inbox.state === "loading") return <Loading label="Inbox" />;
    if (inbox.state === "error") return <Failure message={inbox.message} />;
    const { items, readAt } = inbox.data;
    const name = (id: string) => archive.people[id]?.name ?? "Quelqu'un";
    const titleOf = (sessionId: string) => titleForSession(archive, sessionId);
    const text = (i: ApiInboxItem) =>
        i.kind === "ping" ? (
            <>
                t'a pingé sur <strong>{i.label}</strong>
            </>
        ) : i.kind === "emoji" ? (
            <>
                a réagi <Emoji name={i.emoji} /> à{" "}
                {i.replyId === null ? "ton commentaire" : "ta réponse"} sur{" "}
                {titleOf(i.sessionId)}
            </>
        ) : (
            `a répondu ${i.avisAuthorId === i.by ? "sous son commentaire" : "à ton commentaire"} sur ${titleOf(i.sessionId)}`
        );

    return (
        <main className="page">
            <section className="hero">
                <h1 className="hero__word">
                    Inbox
                    <span className="hero__count">[{inbox.data.unread}]</span>
                </h1>
                <p className="mono muted">
                    Pings, réactions et réponses à tes commentaires.
                </p>
            </section>
            <ol className="feed">
                {items.length === 0 && (
                    <p className="mono muted">
                        Rien encore : quand quelqu'un te pingue, réagit ou
                        répond à tes commentaires, ça arrive ici.
                    </p>
                )}
                {items.map((i) => {
                    const unread = readAt === null || i.at > readAt;
                    return (
                        <li
                            key={
                                i.kind === "ping"
                                    ? i.id
                                    : i.kind === "emoji"
                                      ? `${i.by}-${i.emoji}-${i.replyId}-${i.at}`
                                      : i.replyId
                            }
                            className={
                                unread ? "feed__item is-unread" : "feed__item"
                            }
                        >
                            <a
                                href={
                                    i.kind === "ping"
                                        ? i.route
                                        : linkForSession(archive, i.sessionId)
                                }
                            >
                                <div className="feed__head mono muted">
                                    <Avatar person={archive.people[i.by]} />
                                    <span>
                                        <strong className="feed__who">
                                            {name(i.by)}
                                        </strong>{" "}
                                        {text(i)}
                                    </span>
                                    <span className="feed__date">
                                        {formatDate(i.at)}
                                    </span>
                                </div>
                                {i.kind === "reply" &&
                                    textWithoutEmbeds(i.body) !== "" && (
                                        <p className="feed__body">
                                            <RichText
                                                text={i.body}
                                                inLink
                                                withoutEmbeds
                                            />
                                        </p>
                                    )}
                                {i.kind === "ping" && i.note && (
                                    <p className="feed__body">
                                        <RichText text={i.note} inLink />
                                    </p>
                                )}
                            </a>
                            {i.kind === "reply" && <RichEmbeds text={i.body} />}
                        </li>
                    );
                })}
            </ol>
        </main>
    );
};
