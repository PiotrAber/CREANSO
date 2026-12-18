CREATE TABLE `cms_task_codes` (
	`entry_id` integer PRIMARY KEY NOT NULL,
	`prefix` text NOT NULL,
	`serial` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cms_task_codes_number` ON `cms_task_codes` (`prefix`,`serial`);--> statement-breakpoint
ALTER TABLE `cms_costs` ADD `title` text DEFAULT 'Koszt ogólny' NOT NULL;--> statement-breakpoint
ALTER TABLE `cms_costs` ADD `notes` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `cms_costs` ADD `client_id` integer REFERENCES cms_clients(id) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE `cms_costs` ADD `entry_id` integer REFERENCES cms_entries(id) ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE `cms_costs` ADD `monthly` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cms_costs` ADD `end_date` text;--> statement-breakpoint
CREATE INDEX `cms_costs_client_idx` ON `cms_costs` (`client_id`);--> statement-breakpoint
CREATE INDEX `cms_costs_entry_idx` ON `cms_costs` (`entry_id`);
