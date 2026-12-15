import { IAnalyticsRepository } from "../repositories/analytics.repo";
import { IEventRepository } from "../repositories/event.repo";
import { redis } from "../config/redis";
import logger from "../config/logger";
import { ForbiddenError, NotFoundError } from "../errors/http-errors";
import pLimit from "p-limit";
import { prisma } from "../config/db";
import { convertMinorUnitToMajor } from "../utils/currency";

export class AnalyticsService {

    constructor(
        private analyticsRepo: IAnalyticsRepository,
        private eventRepo: IEventRepository,
    ) { }
    /** 
     * Background job/corn
     * reads Redis counters & persists them to DB
     * should run every X minutes
    */
    async snapshotEvent(eventId: string): Promise<void> {

        const visitsKey = `analytics:event:${eventId}:visits:delta`;
        const startedKey = `analytics:event:${eventId}:started:delta`;
        const submittedKey = `analytics:event:${eventId}:submitted:delta`;

        const [visits, started, submitted] = await redis.mget(
            visitsKey,
            startedKey,
            submittedKey
        );

        const visitsDelta = Number(visits || 0);
        const startedDelta = Number(started || 0);
        const submittedDelta = Number(submitted || 0);

        const event = await this.eventRepo.findById(eventId);
        if (!event) {
            logger.warn("Snapshot skipped - Event not found during snapshot", { eventId });
            return;
        }

        try {
            // Drop the submitted delta BEFORE counting: a submit racing in between can only be
            // double-counted until the next snapshot (self-heals), never lost.
            await redis.del(submittedKey);
            const submittedTotal = await prisma.formSubmission.count({
                where: { eventId, organizationId: event.organizationId, isDeleted: false, status: "SUBMITTED" },
            });

            await this.analyticsRepo.incrementEventTotals({
                organizationId: event.organizationId,
                eventId,
                visitsDelta,
                startedDelta,
                submittedDelta,
                submittedTotal,
            });

            // Clear the remaining delta keys
            await redis.del(visitsKey, startedKey);

        } catch (err) {
            logger.error("Snapshot failed", { eventId, error: (err as Error).message });
            throw err;
        }

    }
    // snapshot all active events
    async snapshotAllEvents(): Promise<void> {
        const events = await this.eventRepo.findActiveEvents();

        const limit = pLimit(5);
        await Promise.allSettled(
            events.map(e => limit(() => this.snapshotEvent(e.id)))
        )
    }

    // Admin: get analytics for one event
    async getEventAnalytics(eventId: string, organizationId: string) {
        // check if event exist
        const event = await this.eventRepo.findById(eventId);
        if (!event) throw new NotFoundError("event not found");

        if (!event.organizationId || event.organizationId !== organizationId) {
            throw new ForbiddenError("Unauthorized");
        }

        const visitsKey = `analytics:event:${eventId}:visits:delta`;
        const startedKey = `analytics:event:${eventId}:started:delta`;
        const submittedKey = `analytics:event:${eventId}:submitted:delta`;

        // Run DB + Redis reads in parallel
        const [dbAnalytics, [visitsDelta, startedDelta, submittedDelta], paymentStats] =
            await Promise.all([
                this.analyticsRepo.getEventAnalytics(organizationId, eventId),
                redis.mget(visitsKey, startedKey, submittedKey),
                event.paymentEnabled
                    ? prisma.payment.aggregate({
                        where: { eventId, organizationId, status: "SUCCESS" },
                        _count: { id: true },
                        _sum: { amount: true },
                    })
                    : Promise.resolve(undefined),
            ]);

        const visits = (dbAnalytics?.totalVisits || 0) + Number(visitsDelta || 0);
        const started = (dbAnalytics?.totalStarted || 0) + Number(startedDelta || 0);
        const submitted = (dbAnalytics?.totalSubmitted || 0) + Number(submittedDelta || 0);

        const totalPaid = paymentStats?._count?.id;
        const dbRevenue = paymentStats?._sum?.amount || 0;
        const totalRevenue = convertMinorUnitToMajor(dbRevenue, event.paymentConfig?.currency || "INR");

        const conversionRate = started === 0 ? 0 : Number(((submitted / started) * 100).toFixed(2));

        return {
            eventId,
            totalVisits: visits,
            totalStarted: started,
            totalSubmitted: submitted,
            conversionRate,
            lastUpdated: dbAnalytics?.lastUpdated ?? null,
            /** Pending revenue not yet flushed to DB */
            pendingRevenue: 0,
            /** Count of SUCCESS payments — only present when paymentEnabled */
            ...(totalPaid !== undefined && { totalPaid }),
            /** Total revenue in major unit — only present when paymentEnabled */
            ...(paymentStats !== undefined && { totalRevenue }),
        }

    }

    // Admin: dashboard global stats
    async getGlobalStats(organizationId: string) {
        const stats = await this.analyticsRepo.getGlobalStats(organizationId);
        return {
            ...stats,
            totalRevenue: convertMinorUnitToMajor(stats.totalRevenue, "INR"),
        };
    }

    async getEventAnalyticsRange(eventId: string, organizationId: string, days: number) {
        const fromDate = new Date();
        fromDate.setDate(fromDate.getDate() - days);

        const event = await this.eventRepo.findById(eventId);
        if (!event) throw new NotFoundError("event not found");

        if (!event.organizationId || event.organizationId !== organizationId) {
            throw new ForbiddenError("Unauthorized");
        }

        const rows = await this.analyticsRepo.getDailyAnalytics(organizationId, eventId, fromDate);

        // Build a lookup from date string → row
        const rowMap = new Map<string, { visits: number; started: number; submitted: number }>();
        for (const r of rows) {
            const key = r.date.toISOString().slice(0, 10); // "YYYY-MM-DD"
            rowMap.set(key, {
                visits: r.visits,
                started: r.started,
                submitted: r.submitted,
            });
        }

        // Fill in zeros for every day in the range
        const timeline: { date: string; visits: number; started: number; submitted: number }[] = [];
        const cursor = new Date(fromDate);
        cursor.setHours(0, 0, 0, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        while (cursor <= today) {
            const key = cursor.toISOString().slice(0, 10);
            const existing = rowMap.get(key);
            timeline.push({
                date: key,
                visits: existing?.visits ?? 0,
                started: existing?.started ?? 0,
                submitted: existing?.submitted ?? 0,
            });
            cursor.setDate(cursor.getDate() + 1);
        }

        const totals = timeline.reduce(
            (acc, r) => {
                acc.visits += r.visits;
                acc.started += r.started;
                acc.submitted += r.submitted;
                return acc;
            },
            { visits: 0, started: 0, submitted: 0 }
        );

        return {
            ...totals,
            conversionRate: totals.started === 0
                ? 0
                : (totals.submitted / totals.started) * 100,
            timeline,
        };
    }


}