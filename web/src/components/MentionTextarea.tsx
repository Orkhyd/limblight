import {
    type ClipboardEvent,
    type KeyboardEvent,
    type TextareaHTMLAttributes,
    useEffect,
    useRef,
    useState,
} from "react";
import { type FilmCandidate, searchFilms } from "../api";
import {
    attachedLength,
    composeAttached,
    embedKind,
    pastedEmbeds,
    trailingEmbeds,
    typedText,
} from "../attachments";
import { insertMention, mentionAt } from "../richText";

// A textarea where typing { (or {{) then a title offers matching flims,
// as the Demandes search does: ↑ ↓ to move, Entrée or Tab to pick, Échap
// to close. Picking writes {Title (year)}, which RichText links to the
// flim's page.
//
// With `attachments`, pasting a YouTube or GIF link doesn't write it in
// the box: a chip under it says the video or GIF is in, and one click
// takes it out. The value handed to the form is still plain text (the
// links after what's typed, src/attachments.ts); RichText draws them.
// Only where RichText plays or shows them (comments and replies).
type Props = Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    "value" | "onChange"
> & {
    readonly value: string;
    readonly onValueChange: (value: string) => void;
    readonly attachments?: boolean;
};

const SHOWN = 6;

export const MentionTextarea = ({
    value,
    onValueChange,
    onKeyDown,
    onBlur,
    attachments = false,
    maxLength,
    ...rest
}: Props) => {
    const ref = useRef<HTMLTextAreaElement>(null);
    // The links shown as chips. A value that comes in from outside (a saved
    // comment loaded into the box, the form emptied after sending) has its
    // trailing video and GIF links turned into chips; what this box sent
    // itself (`sent`) is left as it is.
    const [attached, setAttached] = useState<ReadonlyArray<string>>(() =>
        attachments ? trailingEmbeds(value) : [],
    );
    const sent = useRef(value);
    useEffect(() => {
        if (!attachments || value === sent.current) return;
        sent.current = value;
        setAttached(trailingEmbeds(value));
    }, [value, attachments]);
    // what's typed in the box: the value less the links shown as chips
    const typed = attachments ? (typedText(value, attached) ?? value) : value;
    const send = (text: string, links: ReadonlyArray<string>) => {
        sent.current = composeAttached(text, links);
        onValueChange(sent.current);
    };
    const [mention, setMention] = useState<{
        start: number;
        query: string;
    } | null>(null);
    const [results, setResults] = useState<ReadonlyArray<FilmCandidate>>([]);
    const [active, setActive] = useState(0);
    // where the caret goes once React has put the picked title in
    const caretAfter = useRef<number | null>(null);

    const look = (text: string) => {
        const el = ref.current;
        const caret = el?.selectionStart ?? text.length;
        const found =
            el && el.selectionStart === el.selectionEnd
                ? mentionAt(text, caret)
                : null;
        setMention((m) =>
            m?.start === found?.start && m?.query === found?.query ? m : found,
        );
    };

    const query = mention?.query ?? null;
    useEffect(() => {
        if (query === null) {
            setResults([]);
            return;
        }
        let alive = true;
        const timer = setTimeout(() => {
            searchFilms(query, null)
                .then((found) => {
                    if (!alive) return;
                    setResults(found.slice(0, SHOWN));
                    setActive(0);
                })
                .catch(() => alive && setResults([]));
        }, 250);
        return () => {
            alive = false;
            clearTimeout(timer);
        };
    }, [query]);

    useEffect(() => {
        const el = ref.current;
        if (el && caretAfter.current !== null) {
            el.setSelectionRange(caretAfter.current, caretAfter.current);
            caretAfter.current = null;
        }
    });

    const pick = (film: FilmCandidate) => {
        if (!mention) return;
        const caret = ref.current?.selectionStart ?? typed.length;
        const next = insertMention(typed, caret, mention.start, film);
        caretAfter.current = next.caret;
        send(next.text, attached);
        setMention(null);
        setResults([]);
        ref.current?.focus();
    };

    // A pasted video or GIF link becomes a chip, if there's room for it
    // under the comment's limit (a link cut short would be no link);
    // otherwise the paste goes in as text.
    const paste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
        if (!attachments) return;
        const links = pastedEmbeds(e.clipboardData.getData("text"));
        const next = [
            ...attached,
            ...links.filter((l) => !attached.includes(l)),
        ];
        if (links.length === 0) return;
        if (
            maxLength !== undefined &&
            typed.length + attachedLength(next) > maxLength
        )
            return;
        e.preventDefault();
        setAttached(next);
        send(typed, next);
    };

    const open = mention !== null && results.length > 0;
    const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (open) {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const step = e.key === "ArrowDown" ? 1 : -1;
                setActive((i) => (i + step + results.length) % results.length);
                return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
                const film = results[active];
                if (film) {
                    e.preventDefault();
                    pick(film);
                    return;
                }
            }
            if (e.key === "Escape") {
                // closes the list, not the form around it
                e.preventDefault();
                e.stopPropagation();
                setMention(null);
                return;
            }
        }
        onKeyDown?.(e);
    };

    return (
        <div className="mention-box">
            <textarea
                {...rest}
                ref={ref}
                value={typed}
                maxLength={
                    maxLength === undefined
                        ? undefined
                        : Math.max(0, maxLength - attachedLength(attached))
                }
                onPaste={paste}
                onChange={(e) => {
                    send(e.target.value, attached);
                    look(e.target.value);
                }}
                onKeyDown={keys}
                onKeyUp={(e) => {
                    if (e.key.startsWith("Arrow") && !open) look(typed);
                }}
                onClick={() => look(typed)}
                onBlur={(e) => {
                    setMention(null);
                    onBlur?.(e);
                }}
            />
            {attached.length > 0 && (
                <ul className="attachments">
                    {attached.map((link, i) => (
                        <li
                            // biome-ignore lint/suspicious/noArrayIndexKey: the same link can be attached twice
                            key={`${i}-${link}`}
                            className="attachment"
                            title={link}
                        >
                            <span>
                                {embedKind(link) === "youtube"
                                    ? "YouTube"
                                    : "GIF"}
                            </span>
                            <button
                                type="button"
                                aria-label="Retirer"
                                onClick={() => {
                                    const rest = attached.filter(
                                        (l) => l !== link,
                                    );
                                    setAttached(rest);
                                    send(typed, rest);
                                    ref.current?.focus();
                                }}
                            >
                                ✕
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {open && (
                <ul className="mention-list">
                    {results.map((film, i) => (
                        <li key={film.tmdbId}>
                            <button
                                type="button"
                                tabIndex={-1}
                                className={
                                    i === active
                                        ? "mention-list__item mention-list__item--on"
                                        : "mention-list__item"
                                }
                                // mousedown, not click: the textarea keeps
                                // its focus, so blur doesn't close the list
                                // first
                                onMouseDown={(e) => {
                                    e.preventDefault();
                                    pick(film);
                                }}
                                onMouseEnter={() => setActive(i)}
                            >
                                <span className="mention-list__poster">
                                    {film.posterUrl && (
                                        <img src={film.posterUrl} alt="" />
                                    )}
                                </span>
                                <span className="mention-list__title">
                                    {film.title}
                                </span>
                                <span className="mono muted">
                                    {film.year ?? ""}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};
