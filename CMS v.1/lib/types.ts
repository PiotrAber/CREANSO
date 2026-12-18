export type User = {
  id: number;
  username: string;
  displayName: string;
  admin: boolean;
  officeManager: boolean;
  active: boolean;
};
export type Client = {
  id: number;
  name: string;
  logo: string;
  iconColor: string;
  contactName: string;
  phone: string;
  email: string;
  company: string;
  taxId: string;
  address: string;
  billingEmail: string;
  archivedAt: number | null;
  paymentTerms: string;
  notes: string;
};
export type Category = {
  id: number;
  code: string;
  name: string;
  color: string;
};
export type EntryNote = {
  id: number;
  entryId: number;
  body: string;
  authorId: number;
  author: string;
  createdAt: number;
  editor: string | null;
  updatedAt: number | null;
  version: number;
};
export type Entry = {
  taskCode: string;
  id: number;
  clientId: number;
  categoryId: number;
  title: string;
  date: string;
  amount: number;
  kind: "free" | "paid" | "estimate";
  authorId: number;
  author: string;
  notes: EntryNote[];
};
export type Cost = {
  author: string | null;
  title: string;
  notes: string;
  clientId: number | null;
  entryId: number | null;
  monthly: boolean;
  endDate: string | null;
  id: number;
  categoryId: number;
  date: string;
  amount: number;
};
export type Data = {
  user: User;
  users: User[];
  clients: Client[];
  categories: Category[];
  entries: Entry[];
  costs: Cost[];
};
