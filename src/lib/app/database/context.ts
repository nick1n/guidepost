import { createContext } from "svelte";
import type { DatabaseSession } from "./session.ts";

export const [getDatabaseSession, setDatabaseSession] = createContext<DatabaseSession>();
