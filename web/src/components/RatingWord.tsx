import type { RatingStyle, RatingStyleKey, ViewerRole } from "../api";
import type { Gender } from "../profileSentences";

// "Sa note en un mot" (docs/features/profiles.md): the word, agreeing
// with the member's chosen gender, why, and their marks from 1 to 10.

const WORDS: Readonly<
    Record<RatingStyleKey, readonly [m: string, f: string, n: string]>
> = {
    ruthless: ["Impitoyable", "Impitoyable", "Impitoyable"],
    enthusiast: ["Enthousiaste", "Enthousiaste", "Enthousiaste"],
    unpredictable: ["Imprévisible", "Imprévisible", "Imprévisible"],
    harsh: ["Sévère", "Sévère", "Sévère"],
    generous: ["Généreux", "Généreuse", "Généreux·se"],
    steady: ["Constant", "Constante", "Constant·e"],
    measured: ["Mesuré", "Mesurée", "Mesuré·e"],
};

const fr = (x: number) => x.toLocaleString("fr-FR");

const WHY: Readonly<Record<RatingStyleKey, (s: RatingStyle) => string>> = {
    ruthless: (s) =>
        `${Math.round((s.histogram.slice(0, 4).reduce((a, b) => a + b, 0) / total(s)) * 100)} % de ses notes sont sous 5.`,
    enthusiast: (s) =>
        `Un 10 dans ${Math.round(((s.histogram[9] ?? 0) / total(s)) * 100)} % des cas.`,
    unpredictable: (s) =>
        `Ses notes s'écartent de ${fr(s.spread)} points en moyenne : tout peut arriver.`,
    harsh: (s) =>
        `${fr(s.mean)} de moyenne, contre ${fr(s.groupMean)} pour le groupe.`,
    generous: (s) =>
        `${fr(s.mean)} de moyenne, contre ${fr(s.groupMean)} pour le groupe.`,
    steady: (s) =>
        `Presque toujours autour de ${fr(s.mean)}, à ${fr(s.spread)} point près.`,
    measured: (s) =>
        `${fr(s.mean)} de moyenne, ni plus ni moins que le groupe (${fr(s.groupMean)}).`,
};

const total = (s: RatingStyle) => s.histogram.reduce((a, b) => a + b, 0);

export const RatingWord = ({
    style,
    role,
    gender,
    isMe,
}: {
    // how they rate: the adjective
    style: RatingStyle | null;
    // how they watch: the role (src/web/viewerRole.ts), in its own colour
    role: ViewerRole | null;
    gender: Gender;
    isMe: boolean;
}) => {
    const pick = (w: readonly [string, string, string]) =>
        gender === "m" ? w[0] : gender === "f" ? w[1] : w[2];
    const adjective = style ? pick(WORDS[style.key]) : null;
    const most = style ? Math.max(...style.histogram, 1) : 1;
    const two = adjective !== null && role !== null;
    return (
        <div
            className={style ? "rating-word" : "rating-word rating-word--alone"}
        >
            <div>
                <div className="mono muted">
                    {isMe
                        ? two
                            ? "Toi en deux mots"
                            : "Ta note en un mot"
                        : two
                          ? "En deux mots"
                          : "Sa note en un mot"}
                </div>
                <div className="rating-word__word">
                    {role && (
                        <span className="rating-word__role">
                            {pick(role.word)}
                        </span>
                    )}
                    {two && " "}
                    {adjective && (two ? adjective.toLowerCase() : adjective)}
                </div>
                {role && (
                    <p className="rating-word__why rating-word__why--role">
                        {role.why}
                    </p>
                )}
                {style && (
                    <p className="rating-word__why">{WHY[style.key](style)}</p>
                )}
            </div>
            {style && (
                <div
                    className="rating-word__bars"
                    role="img"
                    aria-label={style.histogram
                        .map((count, i) => `${i + 1} : ${count}`)
                        .join(", ")}
                >
                    {style.histogram.map((count, i) => (
                        <div
                            // biome-ignore lint/suspicious/noArrayIndexKey: the ten marks
                            key={i}
                            className="rating-word__col"
                            title={`${count} × ${i + 1}`}
                        >
                            <span
                                className={
                                    count === most
                                        ? "rating-word__bar is-top"
                                        : "rating-word__bar"
                                }
                                style={{
                                    height: `${(count / most) * 100}%`,
                                    animationDelay: `${i * 40}ms`,
                                }}
                            />
                            <span className="mono muted">{i + 1}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};
