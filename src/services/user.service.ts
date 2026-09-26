import { prisma } from "../config/db";
import { formatPaginatedResponse, PaginationParams } from "../utils/pagination";

export class UserService {
  async listUsers(teamId: number, pagination: PaginationParams) {
    const where = { teamId };

    const [totalCount, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          email: true,
          name: true,
          phoneNumber: true,
          isVerified: true,
          isEnabled: true,
          teamId: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { id: "asc" },
      }),
    ]);

    return formatPaginatedResponse(users, totalCount, pagination);
  }

  async getUserById(id: number, teamId: number) {
    return prisma.user.findFirst({
      where: { id, teamId },
      select: {
        id: true,
        email: true,
        name: true,
        phoneNumber: true,
        isVerified: true,
        isEnabled: true,
        teamId: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async setUserStatus(id: number, isEnabled: boolean, requestingUserId: number, teamId: number) {
    const team = await prisma.team.findUnique({ where: { id: teamId } });
    if (!team || team.adminUserId !== requestingUserId) {
      throw new Error("Only the team administrator can change user status");
    }

    const targetUser = await prisma.user.findFirst({ where: { id, teamId } });
    if (!targetUser) {
      throw new Error("User not found in this team");
    }

    if (targetUser.id === requestingUserId) {
      throw new Error("Admin user cannot disable their own account");
    }

    return prisma.user.update({
      where: { id },
      data: { isEnabled },
      select: {
        id: true,
        email: true,
        name: true,
        isEnabled: true,
        isVerified: true,
        updatedAt: true,
      },
    });
  }
}

export const userService = new UserService();
