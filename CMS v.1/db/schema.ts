import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const id = () => integer("id").primaryKey({ autoIncrement: true });

export const users = sqliteTable("cms_users", {
  id: id(),
  username: text("username").notNull().unique(),
  displayName: text("display_name"),
  passwordHash: text("password_hash").notNull(),
  admin: integer("admin").notNull().default(0),
  officeManager: integer("office_manager").notNull().default(0),
  active: integer("active").notNull().default(1),
});

export const sessions = sqliteTable("cms_sessions", {
  digest: text("digest").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id),
  expires: integer("expires").notNull(),
});

export const attempts = sqliteTable("cms_attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  expires: integer("expires").notNull(),
});

export const clients = sqliteTable("cms_clients", {
  id: id(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull().unique(),
  logo: text("logo").notNull().default(""),
  iconColor: text("icon_color").notNull().default(""),
  contactName: text("contact_name").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  company: text("company").notNull().default(""),
  taxId: text("tax_id").notNull().default(""),
  address: text("address").notNull().default(""),
  billingEmail: text("billing_email").notNull().default(""),
  archivedAt: integer("archived_at"),
  paymentTerms: text("payment_terms").notNull().default(""),
  notes: text("notes").notNull().default(""),
});

export const categories = sqliteTable("cms_categories", {
  id: id(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  color: text("color").notNull(),
});

export const entries = sqliteTable("cms_entries", {
  id: id(),
  clientId: integer("client_id")
    .notNull()
    .references(() => clients.id),
  categoryId: integer("category_id")
    .notNull()
    .references(() => categories.id),
  authorId: integer("author_id")
    .notNull()
    .references(() => users.id),
  title: text("title").notNull(),
  date: text("date").notNull(),
  amount: integer("amount").notNull(),
  kind: text("kind", { enum: ["free", "paid", "estimate"] }).notNull(),
});

// Keep the reservation after deletion. Entry IDs are AUTOINCREMENT and never reused.
export const taskCodes = sqliteTable(
  "cms_task_codes",
  {
    entryId: integer("entry_id").primaryKey(),
    prefix: text("prefix").notNull(),
    serial: integer("serial").notNull(),
  },
  (table) => [
    uniqueIndex("cms_task_codes_number").on(table.prefix, table.serial),
  ],
);

export const costs = sqliteTable(
  "cms_costs",
  {
    id: id(),
    createdBy: integer("created_by").references(() => users.id),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    date: text("date").notNull(),
    amount: integer("amount").notNull(),
    title: text("title").notNull().default("Koszt ogólny"),
    notes: text("notes").notNull().default(""),
    clientId: integer("client_id").references(() => clients.id, {
      onDelete: "cascade",
    }),
    entryId: integer("entry_id").references(() => entries.id, {
      onDelete: "cascade",
    }),
    monthly: integer("monthly").notNull().default(0),
    endDate: text("end_date"),
  },
  (table) => [
    index("cms_costs_client_idx").on(table.clientId),
    index("cms_costs_entry_idx").on(table.entryId),
  ],
);

export const imports = sqliteTable("cms_imports", {
  id: integer("id").primaryKey(),
  digest: text("digest").notNull(),
});

export const entryNotes = sqliteTable(
  "cms_entry_notes",
  {
    id: id(),
    entryId: integer("entry_id")
      .notNull()
      .references(() => entries.id, { onDelete: "cascade" }),
    authorId: integer("author_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
    editorId: integer("editor_id").references(() => users.id),
    updatedAt: integer("updated_at"),
    version: integer("version").notNull().default(1),
  },
  (table) => [index("cms_entry_notes_entry_idx").on(table.entryId)],
);
