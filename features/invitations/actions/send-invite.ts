"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import crypto from "crypto";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendInvitationEmail } from "@/lib/resend";

import {
  sendInviteSchema,
  type SendInviteValues,
} from "../schemas/send-invite-schema";
import { createNotification } from "@/features/notifications/actions/create-notification";
import { logActivity } from "@/features/activity/utils/log-activity";

const INVITE_EXPIRY_DAYS = 7;

export async function sendInvite(values: SendInviteValues) {
  const parsed = sendInviteSchema.safeParse(values);

  if (!parsed.success) {
    return { error: "Invalid invite data." };
  }

  const { projectId, email, role } = parsed.data;

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    return { error: "Unauthorized." };
  }

  const membership = await prisma.projectMember.findUnique({
    where: {
      userId_projectId: {
        userId: session.user.id,
        projectId,
      },
    },
    include: { project: true },
  });

  if (!membership) {
    return { error: "You are not a member of this project." };
  }

  if (membership.role === "MEMBER") {
    return { error: "You don't have permission to invite members." };
  }

  if (membership.role === "ADMIN" && role === "ADMIN") {
    return { error: "Only the project owner can invite admins." };
  }

  const existingUser = await prisma.user.findUnique({ where: { email } });

  if (existingUser) {
    const alreadyMember = await prisma.projectMember.findUnique({
      where: {
        userId_projectId: {
          userId: existingUser.id,
          projectId,
        },
      },
    });

    if (alreadyMember) {
      return { error: "This person is already a member of the project." };
    }
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(
    Date.now() + INVITE_EXPIRY_DAYS * 24 * 60 * 60 * 1000
  );

  const existingInvitation = await prisma.invitation.findFirst({
    where: { projectId, email, status: "PENDING" },
  });

  const inviteLink = `${process.env.NEXT_PUBLIC_APP_URL}/invite/${token}`;

  try {
    await sendInvitationEmail({
      to: email,
      projectName: membership.project.name,
      inviteLink,
    });
  } catch {
    return {
      error:
        "Couldn't send the invitation email. Please check the email address and try again.",
    };
  }

  if (existingInvitation) {
    await prisma.invitation.update({
      where: { id: existingInvitation.id },
      data: { token, expiresAt, role },
    });
  } else {
    await prisma.invitation.create({
      data: {
        projectId,
        email,
        role,
        token,
        expiresAt,
        invitedById: session.user.id,
      },
    });
  }

  await logActivity({
    type: "MEMBER_INVITED",
    projectId,
    actorId: session.user.id,
    targetName: email,
    toValue: role,
  });

  if (existingUser) {
    try {
      await createNotification({
        userId: existingUser.id,
        type: "INVITATION_RECEIVED",
        title: "New project invitation",
        message: `${session.user.name} invited you to join "${membership.project.name}" as ${
          role === "ADMIN" ? "an admin" : "a member"
        }.`,
      });
    } catch (error) {
      console.error("Failed to create invitation notification:", error);
    }
  }

  return { success: true };
  revalidatePath(`/projects/${projectId}`);

  return { success: true };
}