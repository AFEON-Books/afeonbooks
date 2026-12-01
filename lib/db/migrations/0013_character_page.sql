ALTER TABLE site_content
  ADD COLUMN IF NOT EXISTS characters_title text NOT NULL DEFAULT 'Meet the Characters';

ALTER TABLE site_content
  ADD COLUMN IF NOT EXISTS characters_subtitle text NOT NULL DEFAULT 'The detectives, friends, and foes behind the adventure.';

ALTER TABLE site_content
  ADD COLUMN IF NOT EXISTS characters text NOT NULL DEFAULT '[]';
