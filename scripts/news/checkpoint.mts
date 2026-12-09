import { mkdir, open, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { formatLockConflict } from "../catalog/locks.mts";
import { publicationBytes, publishFiles } from "../catalog/publication.mts";
import { csv, newReport, parseReport, type Report } from "./report.mts";

export async function withOutputLock<T>(output: string, run: () => Promise<T>): Promise<T> {
  await mkdir(output, { recursive: true });
  const path = join(output, "shop-links-export.lock");
  const lock = await open(path, "wx").catch(async (cause: NodeJS.ErrnoException) => {
    if (cause.code === "EEXIST") throw new Error(await formatLockConflict(path, "news export"), { cause });
    throw cause;
  });
  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }) + "\n", "utf8");
    return await run();
  } finally {
    try {
      await lock.close();
    } finally {
      await unlink(path);
    }
  }
}

function readBytes(path: string) {
  return readFile(path).catch((cause: NodeJS.ErrnoException) => {
    if (cause.code === "ENOENT") return undefined;
    throw cause;
  });
}

function checkpointPaths(output: string) {
  return { jsonPath: join(output, "shop-links.json"), csvPath: join(output, "shop-links.csv") };
}

export async function loadReport(output: string): Promise<Report> {
  const { jsonPath, csvPath } = checkpointPaths(output);
  const json = await readBytes(jsonPath);
  return readReport(json, json === undefined && (await readBytes(csvPath)) !== undefined);
}

function readReport(json: Buffer | undefined, hasCsv: boolean): Report {
  if (json !== undefined) return parseReport(json.toString("utf8"));
  // A CSV alone cannot identify successfully processed posts with zero links.
  if (hasCsv) {
    throw new Error("CSV exists without its JSON checkpoint. Restore the JSON or choose a new --output directory.");
  }
  return newReport();
}

async function checkpointWriter(output: string) {
  const { jsonPath, csvPath } = checkpointPaths(output);
  let [json, csvBytes] = await Promise.all([readBytes(jsonPath), readBytes(csvPath)]);
  return {
    json,
    hasCsv: csvBytes !== undefined,
    async save(report: Report) {
      const nextJson = await publicationBytes({ path: jsonPath, json: report });
      const nextCsv = Buffer.from(csv(report), "utf8");
      await publishFiles(
        [
          { path: jsonPath, bytes: nextJson },
          { path: csvPath, bytes: nextCsv },
        ],
        {
          baselines: [
            {
              path: jsonPath,
              bytes: json,
              message: "News JSON checkpoint changed during the export. Rerun to resume from the saved JSON.",
            },
            { path: csvPath, bytes: csvBytes, message: "News CSV changed during the export. Rerun to regenerate it from the saved JSON." },
          ],
        },
      );
      json = nextJson;
      csvBytes = nextCsv;
    },
  };
}

export async function readCheckpoint(output: string) {
  const { json, hasCsv, save } = await checkpointWriter(output);
  return { report: readReport(json, hasCsv), save };
}

export async function saveReport(report: Report, output: string) {
  await withOutputLock(output, async () => {
    const { save } = await checkpointWriter(output);
    await save(report);
  });
}
