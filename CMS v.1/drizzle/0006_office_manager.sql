ALTER TABLE `cms_costs` ADD `created_by` integer REFERENCES cms_users(id);--> statement-breakpoint
ALTER TABLE `cms_users` ADD `office_manager` integer DEFAULT 0 NOT NULL;