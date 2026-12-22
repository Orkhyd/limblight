import { type CSSProperties, useState, useSyncExternalStore } from "react";
import {
    getNavYear,
    initialYearRoll,
    nextYearRoll,
    subscribeNavYear,
    type YearRoll,
} from "../navYear";

export const NavYear = () => {
    const year = useSyncExternalStore(subscribeNavYear, getNavYear);
    const [roll, setRoll] = useState<YearRoll>(() => initialYearRoll(year));
    if (year !== roll.year) setRoll(nextYearRoll(roll, year));

    const chars = roll.shown === null ? [] : [...String(roll.shown)];
    const prevChars =
        roll.prev !== null && String(roll.prev).length === chars.length
            ? [...String(roll.prev)]
            : null;
    let changedCount = 0;

    return (
        <span className="nav-year-slot" aria-hidden="true">
            <span
                className="nav-year"
                data-visible={roll.visible}
                data-dir={roll.dir > 0 ? "up" : "down"}
            >
                {chars.map((char, index) => {
                    const place = chars.length - index;
                    const prev = prevChars?.[index];
                    const changed = prev !== undefined && prev !== char;
                    const delay = changed ? changedCount++ * 28 : 0;
                    const style =
                        delay > 0
                            ? ({ "--delay": `${delay}ms` } as CSSProperties)
                            : undefined;
                    return (
                        <span className="nav-year__digit" key={place}>
                            <span className="nav-year__spacer">{char}</span>
                            {changed && (
                                <span
                                    key={`out-${roll.step}-${place}`}
                                    className="nav-year__out"
                                    style={style}
                                >
                                    {prev}
                                </span>
                            )}
                            <span
                                key={
                                    changed
                                        ? `in-${roll.step}-${place}`
                                        : `stay-${place}`
                                }
                                className={
                                    changed ? "nav-year__in" : "nav-year__stay"
                                }
                                style={style}
                            >
                                {char}
                            </span>
                        </span>
                    );
                })}
            </span>
        </span>
    );
};
