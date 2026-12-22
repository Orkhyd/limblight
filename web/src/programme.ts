// Hash navigation keeps the edition local to this tab.
export const programme =
    typeof location !== "undefined" &&
    location.pathname === "/" &&
    new URLSearchParams(location.search).get("edition") !== "classic";

export const alternateEditionHref = () => {
    const url = new URL(location.href);
    if (programme) url.searchParams.set("edition", "classic");
    else url.searchParams.delete("edition");
    return url.href;
};
