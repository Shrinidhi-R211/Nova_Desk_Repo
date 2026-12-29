import { useCallback } from "react";
import { useSearchParams } from "react-router";

// Keeps a list's filters in the address bar, like /tasks?status=To+Do&page=2.
// Refreshing keeps them, and other pages can link to a list that is already filtered.
// Example: const { filters, setFilter } = useFilters(["search", "status"]);
export default function useFilters(names) {
    const [searchParams, setSearchParams] = useSearchParams();

    const filters = { page: searchParams.get("page") || "" };
    for (const name of names) filters[name] = searchParams.get(name) || "";

    const setFilter = useCallback((name, value) => {
        setSearchParams((previous) => {
            const next = new URLSearchParams(previous);
            if (value) next.set(name, value);
            else next.delete(name);
            // A new filter gives a new list, so start again at its first page.
            if (name !== "page") next.delete("page");
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    return { filters, setFilter };
}
