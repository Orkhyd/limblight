import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LiveOut } from "../../../src/web/live";
import { PING_NOTE_MAX } from "../../../src/web/pings";
import { type ApiPerson, sendPing, useMembers } from "../api";
import { programme } from "../programme";
import type { Route } from "../router";
import { Avatar } from "./ui";

// Pings (docs/features/website.md): call someone's attention to the page
// you're on -- "tu l'as vu, coche-le". The button sits in a corner of
// every page; what arrives shows as a toast on the recipient's open tabs
// (and in their inbox).

export type LivePing = Extract<LiveOut, { t: "ping" }>;

// What the page is, for the recipient: its title as shown, without the
// count some headings carry.
const pageLabel = (route: Route) => {
    if (route.page === "tags" && route.tag) return `#${route.tag}`;
    const title = document.querySelector(".page .detail__title, .page h1");
    const text = title
        ? [...title.childNodes]
              .filter(
                  (n) =>
                      !(
                          n instanceof Element &&
                          n.classList.contains("hero__count")
                      ),
              )
              .map((n) => n.textContent ?? "")
              .join("")
              .replace(/\s+/g, " ")
              .trim()
        : "";
    return text || "une page du site";
};

const PingSheet = ({
    meId,
    route,
    onClose,
}: {
    meId: string;
    route: Route;
    onClose: () => void;
}) => {
    const members = useMembers();
    const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
    const [note, setNote] = useState("");
    const [state, setState] = useState<
        | { readonly kind: "idle" }
        | { readonly kind: "sending" }
        | { readonly kind: "done"; readonly message: string }
        | { readonly kind: "error"; readonly message: string }
    >({ kind: "idle" });
    const label = useRef(pageLabel(route)).current;
    const sheet = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        const onDown = (e: PointerEvent) => {
            const target = e.target as Node;
            if (
                sheet.current &&
                !sheet.current.contains(target) &&
                !(target instanceof Element && target.closest(".ping-fab"))
            )
                onClose();
        };
        window.addEventListener("keydown", onKey);
        document.addEventListener("pointerdown", onDown);
        return () => {
            window.removeEventListener("keydown", onKey);
            document.removeEventListener("pointerdown", onDown);
        };
    }, [onClose]);

    const people: ReadonlyArray<ApiPerson> =
        members.state === "ready"
            ? members.data
                  .filter((p) => p.id !== meId)
                  .sort((a, b) => a.name.localeCompare(b.name, "fr"))
            : [];
    const toggle = (id: string) =>
        setPicked((s) => {
            const next = new Set(s);
            if (!next.delete(id)) next.add(id);
            return next;
        });
    const send = () => {
        setState({ kind: "sending" });
        sendPing({
            to: [...picked],
            route: location.hash || "#/",
            label,
            note,
        })
            .then(({ sent, skipped }) => {
                const names = people
                    .filter((p) => sent.includes(p.id))
                    .map((p) => p.name)
                    .join(", ");
                setState({
                    kind: "done",
                    message:
                        sent.length > 0
                            ? `Pingé : ${names}${skipped > 0 ? ` (déjà pingé il y a moins de 10 min : ${skipped})` : ""}`
                            : "Déjà pingé il y a moins de 10 min.",
                });
                setTimeout(onClose, 1800);
            })
            .catch((e: Error) =>
                setState({ kind: "error", message: e.message }),
            );
    };

    return (
        <div
            className="ping-sheet"
            ref={sheet}
            role="dialog"
            aria-label="Pinger quelqu'un"
        >
            <p className="ping-sheet__head mono">
                Pinger sur <strong>{label}</strong>
            </p>
            {members.state === "loading" && (
                <p className="mono muted">Chargement…</p>
            )}
            {members.state === "error" && (
                <p className="mono muted">{members.message}</p>
            )}
            <div className="ping-sheet__people">
                {people.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        className="ping-person"
                        aria-pressed={picked.has(p.id)}
                        onClick={() => toggle(p.id)}
                    >
                        <Avatar person={p} />
                        <span>{p.name}</span>
                    </button>
                ))}
            </div>
            <input
                className="ping-sheet__note"
                type="text"
                placeholder="Un mot (facultatif) : tu l'as vu, coche-le"
                maxLength={PING_NOTE_MAX}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === "Enter" && picked.size > 0) send();
                }}
            />
            <div className="ping-sheet__foot">
                <span className="mono muted" role="status">
                    {state.kind === "done" || state.kind === "error"
                        ? state.message
                        : "Notif sur le site et dans son inbox."}
                </span>
                <button
                    type="button"
                    className="ping-sheet__send mono"
                    disabled={picked.size === 0 || state.kind === "sending"}
                    onClick={send}
                >
                    {state.kind === "sending" ? "Envoi…" : "📣 Pinger"}
                </button>
            </div>
        </div>
    );
};

export const PingButton = ({ meId, route }: { meId: string; route: Route }) => {
    const [open, setOpen] = useState(false);
    // A new page closes it: the ping is about the page it was opened on.
    // biome-ignore lint/correctness/useExhaustiveDependencies: route is the trigger
    useEffect(() => setOpen(false), [route]);
    const trigger = (
        <button
            type="button"
            className="ping-fab mono"
            aria-label="Pinger quelqu’un"
            aria-expanded={open}
            title="Pinger quelqu'un sur cette page"
            onClick={() => setOpen((o) => !o)}
        >
            {programme ? (
                <svg
                    aria-hidden="true"
                    width="17"
                    height="17"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                >
                    <path d="M3 9h5l12-5v15L8 14H3zM8 9v5l2 7H6l-2-7" />
                </svg>
            ) : (
                "📣"
            )}
            <span className="ping-fab__word">Ping</span>
        </button>
    );
    return (
        <>
            {programme ? trigger : createPortal(trigger, document.body)}
            {open &&
                createPortal(
                    <PingSheet
                        meId={meId}
                        route={route}
                        onClose={() => setOpen(false)}
                    />,
                    document.body,
                )}
        </>
    );
};

const TOAST_MS = 20_000;

// Pings arriving while the site is open: a toast each, until opened,
// dismissed, or TOAST_MS later.
export const PingToasts = ({
    pings,
    onDismiss,
}: {
    pings: ReadonlyArray<LivePing>;
    onDismiss: (id: string) => void;
}) => {
    const onDismissRef = useRef(onDismiss);
    onDismissRef.current = onDismiss;
    const scheduled = useRef(new Set<string>());
    useEffect(() => {
        for (const p of pings) {
            if (scheduled.current.has(p.id)) continue;
            scheduled.current.add(p.id);
            setTimeout(() => onDismissRef.current(p.id), TOAST_MS);
        }
    }, [pings]);
    if (pings.length === 0) return null;
    return createPortal(
        <div className="ping-toasts" aria-live="polite">
            {pings.map((p) => (
                <div
                    key={p.id}
                    className="ping-toast"
                    style={{ "--who": p.from.color } as React.CSSProperties}
                >
                    <a
                        className="ping-toast__link"
                        href={p.route}
                        onClick={() => onDismiss(p.id)}
                    >
                        <Avatar person={p.from} />
                        <span>
                            <span className="mono ping-toast__head">
                                📣 <strong>{p.from.name}</strong> te pingue sur
                            </span>
                            <span className="ping-toast__label">{p.label}</span>
                            {p.note && (
                                <span className="ping-toast__note">
                                    « {p.note} »
                                </span>
                            )}
                        </span>
                    </a>
                    <button
                        type="button"
                        className="ping-toast__close"
                        aria-label="Fermer"
                        onClick={() => onDismiss(p.id)}
                    >
                        ✕
                    </button>
                </div>
            ))}
        </div>,
        document.body,
    );
};
