import { WitchHat } from "../../components/WitchHat";

// What a flim seen during the event wears (docs/features/event-hotte.md,
// "Seen during the event"): a seal on the front of its case, and inside
// it, a sheet with who saw it and when. Both are shared by the 3D case,
// the floor, the 2D grid and the flat showcase, so the views can't drift
// apart.
//
// The seal is a mark of its own: no case design wears a seal any more
// (the "wax-seal" front accent was taken out of the catalogue for it), so
// a seal on a case only ever means "seen".

/** The seal: gold holographic wax struck with the witch's hat, centred.
 *  Sized in em off its parent's font-size (TombDvdCase.css). Purely
 *  decorative -- the names are on the sheet. */
export const SeenSeal = ({ className }: { readonly className?: string }) => (
    <span
        className={className ? `tomb-seen-seal ${className}` : "tomb-seen-seal"}
        aria-hidden="true"
    >
        <span className="tomb-seen-seal__dish" />
        <WitchHat className="tomb-seen-seal__hat" />
        <span className="tomb-seen-seal__holo" />
    </span>
);

export interface SeenSheetData {
    /** The days it was seen, "12·12", oldest first. */
    readonly days: ReadonlyArray<string>;
    readonly viewers: ReadonlyArray<{
        readonly id: string;
        readonly name: string;
        readonly day: string;
    }>;
}

/** The sheet: the day(s) and the names, nothing else. Each name gets its
 *  own day only when they don't all share one, and only while the names
 *  fit in one column: in two, a day beside each name left room for three
 *  letters of it (checked in headless Chromium), so the days stay in the
 *  heading alone. */
export const SeenSheet = ({
    data,
    className,
}: {
    readonly data: SeenSheetData;
    readonly className?: string;
}) => {
    const count = data.viewers.length;
    const perName = data.days.length > 1 && count <= 4;
    return (
        <div
            className={
                className ? `tomb-seen-sheet ${className}` : "tomb-seen-sheet"
            }
            data-layout={count > 8 ? "dense" : count > 4 ? "two" : "one"}
        >
            <span className="tomb-seen-sheet__head">
                <SeenSeal className="tomb-seen-seal--mini" />
                <span className="tomb-seen-sheet__days">
                    {data.days.join(" · ")}
                </span>
            </span>
            <ul className="tomb-seen-sheet__names">
                {data.viewers.map((v) => (
                    <li key={v.id}>
                        <span className="tomb-seen-sheet__name">{v.name}</span>
                        {perName ? (
                            <span className="tomb-seen-sheet__day">
                                {v.day}
                            </span>
                        ) : null}
                    </li>
                ))}
            </ul>
        </div>
    );
};
