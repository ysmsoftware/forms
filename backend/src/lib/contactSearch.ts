import { Prisma } from "@prisma/client";

/**
 * Builds a Prisma `ContactWhereInput` filter for searching contacts by:
 * - Name (full, partial, or multi-word e.g. "First Last" skipping middle name)
 * - Email (partial, case-insensitive)
 * - Phone / contact number (with or without country code, spaces, or dashes)
 *
 * Returns `undefined` when the trimmed query is empty.
 */
export function buildContactSearchWhere(rawSearch?: string): Prisma.ContactWhereInput | undefined {
    const trimmed = rawSearch?.trim();
    if (!trimmed) return undefined;

    const tokens = trimmed.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return undefined;

    const tokenConditions: Prisma.ContactWhereInput[] = tokens.map((token) => {
        const digits = token.replace(/\D/g, "");
        const orClauses: Prisma.ContactWhereInput[] = [
            { name: { contains: token, mode: "insensitive" } },
            { email: { contains: token, mode: "insensitive" } },
            { phone: { contains: token, mode: "insensitive" } },
        ];

        if (digits.length >= 4 && digits !== token) {
            orClauses.push({ phone: { contains: digits, mode: "insensitive" } });
        }
        if (digits.length > 10) {
            orClauses.push({ phone: { contains: digits.slice(-10), mode: "insensitive" } });
        }

        return { OR: orClauses };
    });

    const tokenAndQuery: Prisma.ContactWhereInput =
        tokenConditions.length === 1 ? tokenConditions[0]! : { AND: tokenConditions };

    // Handle formatted phone queries like "+91 92724 03137" or "92724-03137"
    // where spaces or country-code prefixes would otherwise split across tokens.
    const fullDigits = trimmed.replace(/\D/g, "");
    const isPhoneLike = !/[a-zA-Z@]/.test(trimmed) && fullDigits.length >= 4;

    if (isPhoneLike) {
        const phoneClauses: Prisma.ContactWhereInput[] = [
            tokenAndQuery,
            { phone: { contains: fullDigits, mode: "insensitive" } },
        ];
        if (fullDigits.length > 10) {
            phoneClauses.push({ phone: { contains: fullDigits.slice(-10), mode: "insensitive" } });
        }
        return { OR: phoneClauses };
    }

    return tokenAndQuery;
}
