/**
 * Matches a contact's name, email, or phone against a search query.
 * Supports:
 * - Leading/trailing/extra whitespace
 * - Multi-word queries such as "First Last" even when a middle name is present
 * - Phone searches with spaces, dashes, or country codes (e.g. "+91 92724 03137")
 */
export function matchesContactQuery(
    contact: { name?: string | null; email?: string | null; phone?: string | null } | null | undefined,
    rawQuery: string
): boolean {
    const trimmed = rawQuery.trim();
    if (!trimmed) return true;
    if (!contact) return false;

    const name = (contact.name ?? "").toLowerCase();
    const email = (contact.email ?? "").toLowerCase();
    const phone = (contact.phone ?? "").toLowerCase();
    const phoneDigits = phone.replace(/\D/g, "");

    const fullDigits = trimmed.replace(/\D/g, "");
    const isPhoneLike = !/[a-zA-Z@]/.test(trimmed) && fullDigits.length >= 4;
    if (isPhoneLike && phoneDigits) {
        if (phoneDigits.includes(fullDigits)) return true;
        if (fullDigits.length > 10 && phoneDigits.includes(fullDigits.slice(-10))) return true;
    }

    const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
    return tokens.every((token) => {
        if (name.includes(token) || email.includes(token) || phone.includes(token)) {
            return true;
        }
        const tokenDigits = token.replace(/\D/g, "");
        if (tokenDigits.length >= 4 && phoneDigits) {
            if (phoneDigits.includes(tokenDigits)) return true;
            if (tokenDigits.length > 10 && phoneDigits.includes(tokenDigits.slice(-10))) return true;
        }
        return false;
    });
}

/**
 * Tokenized case-insensitive text search (e.g. for event titles).
 */
export function matchesTextQuery(text: string | null | undefined, rawQuery: string): boolean {
    const trimmed = rawQuery.trim().toLowerCase();
    if (!trimmed) return true;
    if (!text) return false;
    const haystack = text.toLowerCase();
    return trimmed.split(/\s+/).filter(Boolean).every((token) => haystack.includes(token));
}
