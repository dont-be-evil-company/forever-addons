import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'

export const gameInstall = sqliteTable(
  'GameInstall',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    label: text('label').notNull(),
    flavor: text('flavor').notNull(),
    rootPath: text('rootPath').notNull(),
    addonsPath: text('addonsPath').notNull(),
    gameVersion: text('gameVersion'),
    interfaceVersion: integer('interfaceVersion'),
    gameVersionTypeId: integer('gameVersionTypeId').notNull(),
    product: text('product'),
    detectedAt: text('detectedAt').notNull(),
  },
  table => ({
    addonsPathUnique: uniqueIndex('GameInstall_addonsPath_key').on(
      table.addonsPath,
    ),
  }),
)

export const installedAddon = sqliteTable(
  'InstalledAddon',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    gameInstallId: integer('gameInstallId')
      .notNull()
      .references(() => gameInstall.id, { onDelete: 'cascade' }),
    folderName: text('folderName').notNull(),
    title: text('title').notNull(),
    version: text('version'),
    authors: text('authors'),
    interfaceVersion: integer('interfaceVersion'),
    curseProjectId: integer('curseProjectId'),
    curseFileId: integer('curseFileId'),
    fingerprint: integer('fingerprint'),
    source: text('source').notNull(),
    ignored: integer('ignored', { mode: 'boolean' }).notNull().default(false),
    summary: text('summary'),
    installedAt: text('installedAt').notNull(),
    updatedAt: text('updatedAt').notNull(),
  },
  table => ({
    installFolderUnique: uniqueIndex('InstalledAddon_install_folder_key').on(
      table.gameInstallId,
      table.folderName,
    ),
  }),
)

export const installedAddonFolder = sqliteTable(
  'InstalledAddonFolder',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    addonId: integer('addonId')
      .notNull()
      .references(() => installedAddon.id, { onDelete: 'cascade' }),
    folderName: text('folderName').notNull(),
  },
  table => ({
    addonFolderUnique: uniqueIndex('InstalledAddonFolder_addon_folder_key').on(
      table.addonId,
      table.folderName,
    ),
  }),
)

export const categoryCache = sqliteTable('CategoryCache', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  parentCategoryId: integer('parentCategoryId'),
  classId: integer('classId'),
  isClass: integer('isClass', { mode: 'boolean' }).notNull().default(false),
})
