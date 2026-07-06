import { Request, Response, NextFunction } from "express";
import { AuthService } from "../services/auth.service";
import logger from "../config/logger";
import { success } from "zod";
import { setAuthCookies, clearAuthCookies } from "../utils/cookies";

export class AuthController {

    constructor(private authService: AuthService) {}

    signup = async (req: Request, res: Response, next: NextFunction) => {
        try {
            logger.info(`[auth] Signup attempt: ${req.body.email}`);
            const result = await this.authService.signup(req.body);

            setAuthCookies(res, result.accessToken, result.refreshToken);

            res.status(201).json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    };

    login = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const result = await this.authService.login(req.body);

            setAuthCookies(res, result.accessToken, result.refreshToken);

            res.status(200).json({ success: true, data: result });
        } catch (error) {
            next(error);
        }
    };

    me = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const user = await this.authService.getMe(req.user!.id, req.user!.organizationId);
            res.status(200).json({ success: true, data: user });
        } catch (error) {
            next(error);
        }
    };

    // Lists every org the caller belongs to, for the org switcher UI
    myOrgs = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const orgs = await this.authService.listMyOrgs(req.user!.id, req.user!.organizationId);
            res.status(200).json({ success: true, data: orgs });
        } catch (error) {
            next(error);
        }
    };

    // Switches the caller's active session to a different org they belong to
    switchOrg = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const { organizationId } = req.body;
            if (!organizationId) {
                return res.status(400).json({ success: false, message: "organizationId is required" });
            }

            const tokens = await this.authService.switchOrg(req.user!.id, organizationId);
            setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

            res.status(200).json({ success: true, data: { organizationId } });
        } catch (error) {
            next(error);
        }
    };

    // Requires authMiddleware — userId is read from the verified JWT
    logout = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const result = await this.authService.logout(req.user!.id);

            clearAuthCookies(res);
            res.status(200).json({ success: true, message: result.message });
        } catch (error) {
            next(error);
        }
    };

    // No authMiddleware — the refresh token IS the credential
    refresh = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const incomingRefreshToken = req.cookies?.refreshToken ?? req.body?.refreshToken;
            
            if (!incomingRefreshToken) {
                return res.status(400).json({ success: false, message: "refreshToken is required" });
            }
            const tokens = await this.authService.refreshTokens(incomingRefreshToken);

            setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

            res.status(200).json({ success: true, data: tokens });
        } catch (error) {
            next(error);
        }
    };

    forgotPassword = async (req: Request, res: Response, next: NextFunction) => {
        try {
            const { email } = req.body;
            if(!email) {
                return res.status(400).json({
                    success: false,
                    message: "email is required"
                });
            }

            await this.authService.forgotPassword(email);
            res.status(200).json({ 
                success: true, 
                message: "If that email is registered, a reset link has been sent." 
            });
        } catch (error) {
            next(error);
            
        }

    }

    resetPassword = async(req: Request, res: Response, next: NextFunction) => {
        try{
            const { token, newPassword } = req.body;
            if(!token || !newPassword) {
                return res.status(400).json({
                    success: false,
                    message: "token and newPassword are required",
                });
            }

            await this.authService.resetPassword(token, newPassword);
            clearAuthCookies(res);
            res.status(200).json({
                success: true,
                message: "Password reset successfully. Please login"
            });

        } catch(error) {
            next(error);
        }
    }

}
