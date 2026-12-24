import { createContext } from "svelte";
import type { DatabaseSession } from "./database-session.ts";

export const [getDatabaseSession, setDatabaseSession] = createContext<DatabaseSession>();
