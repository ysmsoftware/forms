export const FIELD_ALIASES: Record<string, string[]> = {
    phone: [
        "phone",
        "mobile",
        "mobile number",
        "mobile no",
        "phone number",
        "phone no",
        "whatsapp",
        "whatsapp number",
        "whatsapp no",
        "contact",
        "contact number",
        "contact no",
        "cell",
        "cell phone",
        "cell no",
        "ph",
        "ph no",
        "ph number",
        "telephone",
        "tel",
        "mob",
        "mob no",
        "mob number",
        "mo",
        "mo no",
        "mo number",
    ],
    email: [
        "email",
        "email ad",
    ],
    name: [
        "name",
        "full name",
        "first name",
        "last name",
    ],
};

/**
 * Normalizes a field label or key by converting to lowercase and stripping 
 * non-alphanumeric characters (except spaces), then collapsing spaces.
 */
export function normalizeFieldLabel(label: string): string {
    return label
        .toLowerCase()
        .replace(/[^a-z0-9]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

/**
 * Resolves a label or key to a canonical field name ("phone", "email", "name") or null.
 */
export function resolveFieldAlias(label: string): string | null {
    const normalized = normalizeFieldLabel(label);
    for (const [canonical, variants] of Object.entries(FIELD_ALIASES)) {
        if (variants.includes(normalized)) {
            return canonical;
        }
    }
    return null;
}
