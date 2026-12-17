export type User = {
  id: number;
  username: string;
  admin: boolean;
  active: boolean;
};
export type Client = {
  id: number;
  name: string;
  contactName: string;
  phone: string;
  email: string;
  company: string;
  taxId: string;
  address: string;
  billingEmail: string;
  paymentTerms: string;
  notes: string;
};
export type Category = {
  id: number;
  code: string;
  name: string;
  color: string;
};
export type Entry = {
  id: number;
  clientId: number;
  categoryId: number;
  title: string;
  date: string;
  amount: number;
  kind: "free" | "paid" | "estimate";
  author: string;
};
export type Cost = {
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
