-- Better Auth needs session.ip_address and session.user_agent to exist, but AltPress never stores
-- an IP address or a device description (CLAUDE.md, Hard rules 4). These triggers refuse any value,
-- so the two columns stay empty even if code tries to fill them. See D-022.
CREATE TRIGGER `session_no_ip_insert` BEFORE INSERT ON `session`
WHEN NEW.`ip_address` IS NOT NULL OR NEW.`user_agent` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'session.ip_address and session.user_agent must stay empty');
END;--> statement-breakpoint
CREATE TRIGGER `session_no_ip_update` BEFORE UPDATE ON `session`
WHEN NEW.`ip_address` IS NOT NULL OR NEW.`user_agent` IS NOT NULL
BEGIN
	SELECT RAISE(ABORT, 'session.ip_address and session.user_agent must stay empty');
END;
