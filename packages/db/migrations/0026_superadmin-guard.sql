-- Roadmap 01, item 11.3: the SuperAdmin role can neither be deleted nor renamed, and the last
-- SuperAdmin assignment cannot be removed. Plain SQLite triggers only (D1 compatible).
CREATE TRIGGER `roles_superadmin_delete_guard`
BEFORE DELETE ON `roles`
WHEN OLD.`code` = 'SuperAdmin'
BEGIN
	SELECT RAISE(ABORT, 'SUPERADMIN_PROTECTED');
END;--> statement-breakpoint
CREATE TRIGGER `roles_superadmin_update_guard`
BEFORE UPDATE OF `code`, `is_system` ON `roles`
WHEN OLD.`code` = 'SuperAdmin'
BEGIN
	SELECT RAISE(ABORT, 'SUPERADMIN_PROTECTED');
END;--> statement-breakpoint
CREATE TRIGGER `admin_role_assignments_last_superadmin_guard`
BEFORE DELETE ON `admin_role_assignments`
WHEN OLD.`role_id` = (SELECT `id` FROM `roles` WHERE `code` = 'SuperAdmin')
	AND (SELECT COUNT(*) FROM `admin_role_assignments` WHERE `role_id` = OLD.`role_id` AND `id` <> OLD.`id`) = 0
BEGIN
	SELECT RAISE(ABORT, 'LAST_SUPERADMIN');
END;
