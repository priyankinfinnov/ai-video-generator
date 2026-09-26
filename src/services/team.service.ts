import { prisma } from "../config/db";

export class TeamService {
  async getTeamDetails(teamId: number) {
    const team = await prisma.team.findUnique({
      where: { id: teamId },
      include: {
        adminUser: {
          select: {
            id: true,
            email: true,
            name: true,
            phoneNumber: true,
            isVerified: true,
            isEnabled: true,
          },
        },
        members: {
          select: {
            id: true,
            email: true,
            name: true,
            phoneNumber: true,
            isVerified: true,
            isEnabled: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            personas: true,
            projects: true,
            shortsProjects: true,
          },
        },
      },
    });

    if (!team) {
      throw new Error("Team not found");
    }

    return team;
  }

  async addMemberToTeam(teamId: number, memberEmail: string, requestingUserId: number) {
    const team = await prisma.team.findUnique({
      where: { id: teamId },
    });

    if (!team) {
      throw new Error("Team not found");
    }

    if (team.adminUserId !== requestingUserId) {
      throw new Error("Only the team administrator can add members to the team");
    }

    const user = await prisma.user.findUnique({
      where: { email: memberEmail.toLowerCase().trim() },
    });

    if (!user) {
      throw new Error(`User with email '${memberEmail}' not found. Please ask them to sign up first.`);
    }

    if (user.teamId === teamId) {
      throw new Error("User is already a member of this team");
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: { teamId },
      select: {
        id: true,
        email: true,
        name: true,
        phoneNumber: true,
        isVerified: true,
        isEnabled: true,
        teamId: true,
      },
    });

    return {
      message: `User ${updatedUser.email} successfully added to team ${team.name}`,
      member: updatedUser,
      teamId,
    };
  }
}

export const teamService = new TeamService();
