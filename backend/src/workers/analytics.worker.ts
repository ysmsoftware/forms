import cron from "node-cron";
import { AnalyticsService } from "../services/analytics.service";
import logger from "../config/logger";
import { redis } from "../config/redis";
import { prisma } from "../config/db";
import { workerRegistry } from "./worker.registry";
import { Worker } from "node:worker_threads";
import { EventRepository } from "../repositories/event.repo";
import { AnalyticsRepository } from "../repositories/analytics.repo";


export class AnalyticsWorker {

    name = "analytics-worker";

    constructor(
        private analyticService: AnalyticsService
    ) {}

    // Flush redis deltas for all active events
    async flushAllEvents() {
        const lock = await redis.set(
            "analytics:worker:lock",
            "1",
            "EX",
            14 *60,
            "NX"
        );

        if(!lock) {
            logger.info("Analytics woker skipped (lock exists)");
            return;
        }

        logger.info("Analytics worker started snapshot");

        try {
            const eventIds = await redis.smembers("analytics:activeEvents");

            if(!eventIds.length) {
                logger.info("No active analytics events");
                return;
            }

            for(const eventId of eventIds) {
                try {
                    await this.analyticService.snapshotEvent(eventId);

                    await redis.srem("analytics:activeEvents", eventId);
                } catch(err) {
                    logger.error("Snapshot failed for event", { eventId, error: (err as Error).message });
                }
            }

            logger.info("Analytics snapshot completed");
        } catch(err) {
            logger.error("Analytics worker failed", err);
        } finally {
            await redis.del("analytics:worker:lock");
        }
    }

    // On boot, queue every event with analytics for one reconcile so idle events
    // with drifted totals are corrected too (the worker otherwise only visits events with activity).
    async queueAllEventsForReconcile() {
        try {
            const rows = await prisma.eventAnalytics.findMany({ select: { eventId: true } });
            if (rows.length) await redis.sadd("analytics:activeEvents", ...rows.map(r => r.eventId));
        } catch (err) {
            logger.error("Analytics boot reconcile queue failed", err);
        }
    }

    start(){
        void this.queueAllEventsForReconcile();

        cron.schedule("*/15 * * * *", async() => {
            await this.flushAllEvents();
        });

        logger.info("Analytics worker scheduled (every 15 mintues)");
    }

}


// add Worker self regiter
// i.e call workerRegistry.register()
workerRegistry.register(
    new AnalyticsWorker(new AnalyticsService(new AnalyticsRepository(), new EventRepository()))
);