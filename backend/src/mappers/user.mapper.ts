import { User } from "@prisma/client";
import { UserResponseDTO } from "../dtos/user/user-response.dto";

export const toUserResponseDTO = (user: User, organizationId?: string): UserResponseDTO => {
    const dto: UserResponseDTO = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
    };
    if (organizationId !== undefined) {
        dto.organizationId = organizationId;
    }
    return dto;
};