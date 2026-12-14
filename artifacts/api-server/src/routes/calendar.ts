import { and, eq, gt, lt, or } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { calendarEventsTable, chatRoomsTable, db, usersTable } from "@workspace/db";
import { requireStaffAccess, requireUser } from "../lib/auth";

const router: IRouter = Router();
const MAX_TITLE_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 2_000;
const MAX_RANGE_MS = 93 * 24 * 60 * 60 * 1_000;

function meetingRoomName(title: string, eventId: number): string {
  const suffix = `-${eventId}`;
  const slugLimit = 50 - "meeting-".length - suffix.length;
  const slug = title.toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, slugLimit)
    .replace(/-+$/g, "") || "event";
  return `meeting-${slug}${suffix}`;
}

function parseId(value: unknown): number | undefined {
  const id = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function parseDate(value: unknown): Date | undefined {
  if (typeof value !== "string" || value.length > 50) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function parseEventInput(body: unknown) {
  if (!body || typeof body !== "object") return undefined;
  const input = body as Record<string, unknown>;
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const startsAt = parseDate(input.startsAt);
  const endsAt = parseDate(input.endsAt);
  const isMeeting = input.isMeeting;
  if (
    title.length < 1 ||
    title.length > MAX_TITLE_LENGTH ||
    description.length > MAX_DESCRIPTION_LENGTH ||
    !startsAt ||
    !endsAt ||
    endsAt <= startsAt ||
    (isMeeting !== undefined && typeof isMeeting !== "boolean")
  ) return undefined;
  return { title, description, startsAt, endsAt, isMeeting };
}

router.use("/calendar", (_request, response, next) => {
  response.setHeader("Cache-Control", "private, no-store");
  next();
});

router.get("/calendar/events", requireUser, requireStaffAccess("staff", "admin"), async (request, response): Promise<void> => {
  const start = parseDate(request.query.start);
  const end = parseDate(request.query.end);
  if (!start || !end || end <= start || end.getTime() - start.getTime() > MAX_RANGE_MS) {
    response.status(400).json({ error: "Choose a calendar date range of up to 93 days." });
    return;
  }
  const events = await db.select({
    id: calendarEventsTable.id,
    title: calendarEventsTable.title,
    description: calendarEventsTable.description,
    startsAt: calendarEventsTable.startsAt,
    endsAt: calendarEventsTable.endsAt,
    createdBy: calendarEventsTable.createdBy,
    meetingRoomId: calendarEventsTable.meetingRoomId,
    createdAt: calendarEventsTable.createdAt,
    updatedAt: calendarEventsTable.updatedAt,
    creatorName: usersTable.name,
  })
    .from(calendarEventsTable)
    .leftJoin(usersTable, eq(calendarEventsTable.createdBy, usersTable.id))
    .where(and(
      gt(calendarEventsTable.endsAt, start),
      lt(calendarEventsTable.startsAt, end),
    ))
    .orderBy(calendarEventsTable.startsAt);
  response.json({
    events,
    currentUserId: request.user!.id,
    currentUserRole: request.user!.role,
  });
});

router.post("/calendar/events", requireUser, requireStaffAccess("staff", "admin"), async (request, response): Promise<void> => {
  const input = parseEventInput(request.body);
  if (!input) {
    response.status(400).json({ error: `Enter a title of 1 to ${MAX_TITLE_LENGTH} characters, a description of at most ${MAX_DESCRIPTION_LENGTH} characters, valid event times, and a valid meeting setting.` });
    return;
  }
  const { isMeeting, ...eventInput } = input;
  const event = await db.transaction(async (tx) => {
    const [created] = await tx.insert(calendarEventsTable)
      .values({ ...eventInput, createdBy: request.user!.id })
      .returning();
    if (!created) throw new Error("Unable to create the calendar event.");
    if (!isMeeting) return created;

    const [room] = await tx.insert(chatRoomsTable)
      .values({
        name: meetingRoomName(created.title, created.id),
        type: "channel",
        createdBy: request.user!.id,
      })
      .returning({ id: chatRoomsTable.id });
    if (!room) throw new Error("Unable to create the meeting room.");

    const [eventWithRoom] = await tx.update(calendarEventsTable)
      .set({ meetingRoomId: room.id })
      .where(eq(calendarEventsTable.id, created.id))
      .returning();
    if (!eventWithRoom) throw new Error("Unable to attach the meeting room to the event.");
    return eventWithRoom;
  });
  response.status(201).json({ event });
});

router.put("/calendar/events/:id", requireUser, requireStaffAccess("staff", "admin"), async (request, response): Promise<void> => {
  const id = parseId(request.params.id);
  const input = parseEventInput(request.body);
  if (!id || !input) {
    response.status(400).json({ error: "Choose a valid event and enter its title, description, and times." });
    return;
  }
  const where = request.user!.role === "admin"
    ? eq(calendarEventsTable.id, id)
    : and(
      eq(calendarEventsTable.id, id),
      eq(calendarEventsTable.createdBy, request.user!.id),
    );
  const { isMeeting, ...eventInput } = input;
  const event = await db.transaction(async (tx) => {
    const [existing] = await tx.select({
      id: calendarEventsTable.id,
      meetingRoomId: calendarEventsTable.meetingRoomId,
    })
      .from(calendarEventsTable)
      .where(where)
      .for("update")
      .limit(1);
    if (!existing) return undefined;

    const shouldHaveMeeting = isMeeting ?? existing.meetingRoomId !== null;
    let meetingRoomId = existing.meetingRoomId;
    if (shouldHaveMeeting && meetingRoomId === null) {
      const [room] = await tx.insert(chatRoomsTable)
        .values({
          name: meetingRoomName(eventInput.title, existing.id),
          type: "channel",
          createdBy: request.user!.id,
        })
        .returning({ id: chatRoomsTable.id });
      if (!room) throw new Error("Unable to create the meeting room.");
      meetingRoomId = room.id;
    } else if (!shouldHaveMeeting && meetingRoomId !== null) {
      await tx.delete(chatRoomsTable).where(eq(chatRoomsTable.id, meetingRoomId));
      meetingRoomId = null;
    } else if (shouldHaveMeeting && meetingRoomId !== null) {
      await tx.update(chatRoomsTable)
        .set({ name: meetingRoomName(eventInput.title, existing.id) })
        .where(eq(chatRoomsTable.id, meetingRoomId));
    }

    const [updated] = await tx.update(calendarEventsTable)
      .set({ ...eventInput, meetingRoomId, updatedAt: new Date() })
      .where(where)
      .returning();
    if (!updated) throw new Error("Unable to update the calendar event.");
    return updated;
  });
  if (!event) {
    response.status(404).json({ error: "Calendar event not found." });
    return;
  }
  response.json({ event });
});

router.delete("/calendar/events/:id", requireUser, requireStaffAccess("staff", "admin"), async (request, response): Promise<void> => {
  const id = parseId(request.params.id);
  if (!id) {
    response.status(400).json({ error: "Choose a valid calendar event." });
    return;
  }
  const where = request.user!.role === "admin"
    ? eq(calendarEventsTable.id, id)
    : and(
      eq(calendarEventsTable.id, id),
      eq(calendarEventsTable.createdBy, request.user!.id),
    );
  const deleted = await db.transaction(async (tx) => {
    const [event] = await tx.select({ meetingRoomId: calendarEventsTable.meetingRoomId })
      .from(calendarEventsTable)
      .where(where)
      .for("update")
      .limit(1);
    if (!event) return false;
    if (event.meetingRoomId !== null) {
      await tx.delete(chatRoomsTable).where(eq(chatRoomsTable.id, event.meetingRoomId));
    }
    const [removed] = await tx.delete(calendarEventsTable)
      .where(where)
      .returning({ id: calendarEventsTable.id });
    return Boolean(removed);
  });
  if (!deleted) {
    response.status(404).json({ error: "Calendar event not found." });
    return;
  }
  response.status(204).end();
});

export default router;
