ALTER TABLE calendar_events
  ADD COLUMN IF NOT EXISTS meeting_room_id integer
  REFERENCES chat_rooms(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS calendar_events_meeting_room_unique
  ON calendar_events (meeting_room_id);
