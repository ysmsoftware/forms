import { IEventRepository } from "../repositories/event.repo";
import { EventInput, EventUpdate } from "../validators/event.schema";
import { createSlug, generateRandomString } from "../utils/slug";
import { EventResponseDTO } from "../dtos/event/event-response.dto";
import { toEventResponseDTO } from "../mappers/event.mapper";
import { ForbiddenError, NotFoundError } from "../errors/http-errors";
import { redis } from "../config/redis";

export class EventService {

    constructor(private eventRepository: IEventRepository) { }

    async createEvent(data: EventInput, userId: string, organizationId: string): Promise<EventResponseDTO> {
        let slug = createSlug(data.title);
        const isExisting = await this.eventRepository.findBySlug(slug);
        if (isExisting) {
            slug = `${slug}-${generateRandomString(4)}`;
        }

        const event = await this.eventRepository.createEvent({
            userId,
            organizationId,
            title: data.title,
            slug,
            description: data.description ?? undefined,
            status: data.status,
            ...(data.templateType && { templateType: data.templateType }),
            date: data.date ? new Date(data.date) : null,
            link: data.link ?? `${process.env.DOMAIN}/form/${slug}`,
            bannerUrl: data.bannerUrl ?? null,
            thankYouMessage: data.thankYouMessage ?? null,
            paymentEnabled: data.paymentEnabled,
            paymentConfig: data.paymentConfig ? {
                amount: data.paymentConfig.amount,
                currency: data.paymentConfig.currency,
                description: data.paymentConfig.description ?? null
            } : null
        });

        return toEventResponseDTO(event);
    }

    async updateEvent(id: string, organizationId: string, data: EventUpdate): Promise<EventResponseDTO> {
        const event = await this.eventRepository.findById(id);
        if (!event) throw new NotFoundError(`No Event found`);
        if (event.organizationId !== organizationId) throw new ForbiddenError("Unauthorized access");

        const updatedEvent = await this.eventRepository.update(id, {
            title: data.title ?? undefined,
            description: data.description ?? undefined,
            status: data.status ?? undefined,
            link: data.link ?? `${process.env.DOMAIN}/event/${event.slug}`,
            // Only include bannerUrl when explicitly provided — omitting it (undefined) means
            // "no change". Passing null means "intentionally clear the banner".
            ...(data.bannerUrl !== undefined && { bannerUrl: data.bannerUrl }),
            ...(data.thankYouMessage !== undefined && { thankYouMessage: data.thankYouMessage }),
            paymentEnabled: data.paymentEnabled ?? undefined,
            paymentConfig: data.paymentConfig ? {
                amount: data.paymentConfig.amount ?? undefined,
                currency: data.paymentConfig.currency ?? undefined,
                description: data.paymentConfig.description ?? undefined
            } : undefined
        });

        await redis.del(`public:form:${updatedEvent.slug}`);
        if (event.slug !== updatedEvent.slug) {
            await redis.del(`public:form:${event.slug}`);
        }

        return toEventResponseDTO(updatedEvent);
    }

    async findbySlug(slug: string): Promise<EventResponseDTO> {
        const event = await this.eventRepository.findBySlug(slug);
        if (!event) throw new NotFoundError(`No Event found by ${slug}`);
        return toEventResponseDTO(event);
    }

    async findbyId(id: string, organizationId: string): Promise<EventResponseDTO> {
        const event = await this.eventRepository.findById(id);
        if (!event) throw new NotFoundError(`No Event found by ${id}`);
        if (event.organizationId !== organizationId) throw new ForbiddenError("Unauthorized access");
        return toEventResponseDTO(event);
    }

    async findByOrganization(organizationId: string): Promise<EventResponseDTO[]> {
        const events = await this.eventRepository.findByOrganization(organizationId);
        return events.map(toEventResponseDTO);
    }

    async findByUser(userId: string): Promise<EventResponseDTO[]> {
        const events = await this.eventRepository.findByUser(userId);
        if (!events) return [];
        return events.map(toEventResponseDTO);
    }


    async publishEvent(id: string, organizationId: string): Promise<EventResponseDTO> {
        const event = await this.eventRepository.findById(id);
        if (!event) throw new NotFoundError("No Event found");
        if (event.organizationId !== organizationId) throw new ForbiddenError("Unauthorized access");
        const published = await this.eventRepository.publish(id);
        await redis.del(`public:form:${published.slug}`);
        return toEventResponseDTO(published);
    }

    async closeEvent(id: string, organizationId: string): Promise<EventResponseDTO> {
        const event = await this.eventRepository.findById(id);
        if (!event) throw new NotFoundError("No Event found");
        if (event.organizationId !== organizationId) throw new ForbiddenError("Unauthorized access");
        const closed = await this.eventRepository.close(id);
        await redis.del(`public:form:${closed.slug}`);
        return toEventResponseDTO(closed);
    }

    async deleteEvent(id: string, organizationId: string): Promise<EventResponseDTO> {
        const event = await this.eventRepository.findById(id);
        if (!event) throw new NotFoundError(`No Event found`);
        if (event.organizationId !== organizationId) throw new ForbiddenError("Unauthorized access");
        const deleted = await this.eventRepository.markAsDeleted(id);
        await redis.del(`public:form:${deleted.slug}`);
        return toEventResponseDTO(deleted);
    }

    async duplicateEvent(id: string, organizationId: string, newTitle: string): Promise<EventResponseDTO> {
        const event = await this.eventRepository.findById(id);
        if (!event) throw new NotFoundError(`No Event found`);
        if (event.organizationId !== organizationId) throw new ForbiddenError("Unauthorized access");

        // Generate a unique slug for the copy
        let slug = createSlug(newTitle);
        const isExisting = await this.eventRepository.findBySlug(slug);
        if (isExisting) {
            slug = `${slug}-${generateRandomString(4)}`;
        }

        const duplicated = await this.eventRepository.duplicateEvent(id, newTitle, slug);
        return toEventResponseDTO(duplicated);
    }
}