CREATE TABLE `GameInstall` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`label` text NOT NULL,
	`flavor` text NOT NULL,
	`rootPath` text NOT NULL,
	`addonsPath` text NOT NULL,
	`gameVersion` text,
	`interfaceVersion` integer,
	`gameVersionTypeId` integer NOT NULL,
	`product` text,
	`detectedAt` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `GameInstall_addonsPath_key` ON `GameInstall` (`addonsPath`);
--> statement-breakpoint
CREATE TABLE `InstalledAddon` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`gameInstallId` integer NOT NULL,
	`folderName` text NOT NULL,
	`title` text NOT NULL,
	`version` text,
	`authors` text,
	`interfaceVersion` integer,
	`curseProjectId` integer,
	`curseFileId` integer,
	`fingerprint` integer,
	`source` text NOT NULL,
	`ignored` integer NOT NULL DEFAULT 0,
	`summary` text,
	`installedAt` text NOT NULL,
	`updatedAt` text NOT NULL,
	FOREIGN KEY (`gameInstallId`) REFERENCES `GameInstall`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `InstalledAddon_install_folder_key` ON `InstalledAddon` (`gameInstallId`,`folderName`);
--> statement-breakpoint
CREATE TABLE `InstalledAddonFolder` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`addonId` integer NOT NULL,
	`folderName` text NOT NULL,
	FOREIGN KEY (`addonId`) REFERENCES `InstalledAddon`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `InstalledAddonFolder_addon_folder_key` ON `InstalledAddonFolder` (`addonId`,`folderName`);
--> statement-breakpoint
CREATE TABLE `CategoryCache` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`slug` text NOT NULL,
	`parentCategoryId` integer,
	`classId` integer,
	`isClass` integer NOT NULL DEFAULT 0
);
