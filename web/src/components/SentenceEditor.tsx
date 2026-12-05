import { type ReactNode, useRef, useState } from "react";
import {
    CUSTOM_SENTENCE_MAX,
    type Gender,
    openBraceAt,
    suggestHoles,
    unknownBraces,
} from "../profileSentences";

// Writing one's own profile sentence (docs/features/profiles.md): a "{"
// opens the list of holes that can go there, each shown filled with one's
// own traits; ↑ ↓ to move, Entrée or Tab to insert, Échap to close.
export const SentenceEditor = ({
    initial,
    traits,
    gender,
    preview,
    onSave,
}: {
    initial: string;
    traits: Readonly<Record<string, ReadonlyArray<string>>>;
    gender: Gender;
    // The sentence as it will read.
    preview: (text: string) => ReactNode;
    onSave: (text: string) => Promise<void>;
}) => {
    const [text, setText] = useState(initial);
    const [caret, setCaret] = useState(initial.length);
    const [active, setActive] = useState(0);
    const [dismissed, setDismissed] = useState<number | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const ref = useRef<HTMLTextAreaElement>(null);

    const brace = openBraceAt(text, caret);
    const suggestions =
        brace && dismissed !== brace.start
            ? suggestHoles(brace.query, traits, gender)
            : [];
    const shownIndex = Math.min(active, suggestions.length - 1);

    const insert = (token: string) => {
        if (!brace) return;
        // swallow a "}" already typed right after the caret
        const after = text.slice(caret).replace(/^[^{}\s]*\}/, "");
        const next = text.slice(0, brace.start) + token + after;
        const at = brace.start + token.length;
        setText(next);
        setCaret(at);
        setActive(0);
        requestAnimationFrame(() => {
            ref.current?.focus();
            ref.current?.setSelectionRange(at, at);
        });
    };

    const bad = unknownBraces(text);
    const tooLong = text.length > CUSTOM_SENTENCE_MAX;

    return (
        <div className="sentence-editor">
            <div className="sentence-editor__field">
                <textarea
                    ref={ref}
                    className="sentence-editor__input"
                    value={text}
                    rows={3}
                    placeholder="Accro {de:genre}, {g:fasciné|fascinée|fasciné·e} par {theme}…"
                    aria-label="Ma phrase"
                    onChange={(e) => {
                        setText(e.target.value.replace(/\n/g, " "));
                        setCaret(e.target.selectionStart);
                        setActive(0);
                        setDismissed(null);
                    }}
                    onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
                    onKeyDown={(e) => {
                        if (suggestions.length === 0) {
                            if (e.key === "Enter") e.preventDefault();
                            return;
                        }
                        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                            e.preventDefault();
                            const n = suggestions.length;
                            setActive(
                                (shownIndex +
                                    (e.key === "ArrowDown" ? 1 : -1) +
                                    n) %
                                    n,
                            );
                        } else if (e.key === "Enter" || e.key === "Tab") {
                            const pick = suggestions[shownIndex];
                            if (pick) {
                                e.preventDefault();
                                insert(pick.token);
                            }
                        } else if (e.key === "Escape") {
                            e.preventDefault();
                            e.stopPropagation();
                            setDismissed(brace?.start ?? null);
                        }
                    }}
                />
                {suggestions.length > 0 && (
                    <ul className="holes-menu">
                        {suggestions.map((s, i) => (
                            <li key={s.token}>
                                <button
                                    type="button"
                                    aria-current={i === shownIndex}
                                    className="holes-menu__item"
                                    // keep the textarea's focus and caret
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => insert(s.token)}
                                    onMouseEnter={() => setActive(i)}
                                >
                                    <span className="mono">{s.token}</span>
                                    <span className="muted">{s.label}</span>
                                    <span className="holes-menu__preview">
                                        {s.preview ?? "—"}
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
            <p className="mono muted sentence-editor__hint">
                Tape <strong>{"{"}</strong> pour un trou : genre, thème,
                réalisation, décennie, pays, ou un mot accordé.{" "}
                <span className={tooLong ? "accent" : undefined}>
                    {text.length} / {CUSTOM_SENTENCE_MAX}
                </span>
            </p>
            {text.trim() !== "" && (
                <p className="sentence-choice sentence-editor__preview">
                    {preview(text)}
                </p>
            )}
            {bad && (
                <p className="share__error mono">
                    Une accolade ne correspond à aucun trou connu.
                </p>
            )}
            {error && (
                <p className="share__error mono" role="alert">
                    {error}
                </p>
            )}
            <div className="share__buttons">
                <button
                    type="button"
                    className="action action--primary"
                    disabled={busy || bad || tooLong || text.trim() === ""}
                    onClick={() => {
                        setBusy(true);
                        setError(null);
                        onSave(text)
                            .catch((e: Error) => setError(e.message))
                            .finally(() => setBusy(false));
                    }}
                >
                    {busy ? "…" : "Utiliser ma phrase"}
                </button>
            </div>
        </div>
    );
};
