import { timingSafeEqual } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { chatRoomMessagesTable, chatRoomsTable, db, usersTable } from "@workspace/db";
import { z } from "zod";
import { broadcastRoomMessage } from "./chat";

const router: IRouter = Router();
const payloadSchema = z.object({
  name: z.string().max(200).optional(),
  text: z.string().trim().min(1).max(10_000),
  policy_name: z.string().max(200).optional(),
  alert_type: z.string().max(200).optional(),
  alert_event: z.string().max(200).optional(),
  ts: z.number().finite().optional(),
}).passthrough();

function isValidSecret(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
}

router.post("/alerts/cloudflare", async (request, response): Promise<void> => {
  const expectedSecret = process.env.CLOUDFLARE_ALERT_WEBHOOK_SECRET;
  if (!expectedSecret) {
    response.status(503).json({ error: "Cloudflare alert webhook is not configured." });
    return;
  }
  if (!isValidSecret(request.get("cf-webhook-auth"), expectedSecret)) {
    response.status(401).json({ error: "Invalid webhook authentication." });
    return;
  }

  const parsed = payloadSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: "Invalid Cloudflare alert payload." });
    return;
  }

  const [actor] = await db.select({ id: usersTable.id })
    .from(usersTable)
    .where(sql`${usersTable.role} IN ('staff', 'admin')`)
    .orderBy(asc(usersTable.id))
    .limit(1);
  if (!actor) {
    response.status(503).json({ error: "No staff account is available for the alerts channel." });
    return;
  }

  await db.insert(chatRoomsTable)
    .values({ name: "alerts", type: "channel", createdBy: actor.id })
    .onConflictDoNothing();
  const [room] = await db.select({ id: chatRoomsTable.id })
    .from(chatRoomsTable)
    .where(and(
      eq(chatRoomsTable.type, "channel"),
      sql`lower(${chatRoomsTable.name}) = 'alerts'`,
    ))
    .limit(1);
  if (!room) {
    response.status(503).json({ error: "Unable to initialize the alerts channel." });
    return;
  }

  const payload = parsed.data;
  const heading = payload.name || payload.policy_name || "Cloudflare alert";
  const details = [
    payload.alert_type ? `Type: ${payload.alert_type}` : "",
    payload.alert_event ? `Event: ${payload.alert_event}` : "",
    payload.ts ? `Time: ${new Date(payload.ts * 1000).toISOString()}` : "",
  ].filter(Boolean).join("\n");
  const message = `Cloudflare alert: ${heading}\n${payload.text}${details ? `\n${details}` : ""}`.slice(0, 2_000);
  const [saved] = await db.insert(chatRoomMessagesTable)
    .values({ roomId: room.id, senderUserId: actor.id, message })
    .returning({
      id: chatRoomMessagesTable.id,
      senderUserId: chatRoomMessagesTable.senderUserId,
      message: chatRoomMessagesTable.message,
      createdAt: chatRoomMessagesTable.createdAt,
    });

  await broadcastRoomMessage(room.id, {
    ...saved!,
    senderName: "Cloudflare",
  });
  response.status(202).json({ received: true });
});

export default router;
