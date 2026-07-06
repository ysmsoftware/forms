import { Response } from "express";

const IS_PROD = process.env.NODE_ENV === "production";

export const ACCESS_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax" as const,
    maxAge: 30 * 60 * 1000,     // 30 min TTL
    path: "/",
};

export const REFRESH_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax" as const,
    maxAge: 7 * 24 * 60 * 60 * 1000,     // 7 days TTL
    path: "/api/auth/refresh",
};

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
    res.cookie("accessToken", accessToken, ACCESS_COOKIE_OPTIONS);
    res.cookie("refreshToken", refreshToken, REFRESH_COOKIE_OPTIONS);
}

export function clearAuthCookies(res: Response) {
    res.clearCookie("accessToken", { path: "/" });
    res.clearCookie("refreshToken", { path: "/api/auth/refresh" });
}
