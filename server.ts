import express from "express";
import { createServer as createViteServer } from "vite";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VERSIONS = {
  main: "v2.2.3",
  detail: "v2.2.3 (2026/03/27)",
  mounjaro: "v3.1.2",
  tutor: "v1.0.0",
  car: "v1.1.0",
  accounting: "v0.0.0"
};

const DATA_DIR = path.join(__dirname, "KKjson");

async function ensureDataDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch (err) {
    // ignore
  }
}

async function readJson(filename: string, defaultData: any) {
  const filePath = path.join(DATA_DIR, filename);
  try {
    const content = await fs.readFile(filePath, "utf-8");
    return JSON.parse(content);
  } catch (err) {
    return defaultData;
  }
}

async function writeJson(filename: string, data: any) {
  const filePath = path.join(DATA_DIR, filename);
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function startServer() {
  await ensureDataDir();
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "50mb" }));

  // API Routes
  app.get("/api/config", (req, res) => {
    res.json(VERSIONS);
  });

  app.get("/api/data", async (req, res) => {
    const mounjaro = await readJson("mounjaro.json", { users: [], pens: [] });
    const tutor = await readJson("tutor.json", { currentStudentId: null, currentYearMonth: new Date().toISOString().slice(0, 7), config: { students: [] }, sessions: [], payments: [] });
    const car = await readJson("car.json", { vehicles: [], records: [] });
    
    res.json({ mounjaro, tutor, car });
  });

  app.post("/api/data", async (req, res) => {
    await sleep(1000); // Frequency limit: 1-second delay
    const { mounjaro, tutor, car } = req.body;
    try {
      if (mounjaro) await writeJson("mounjaro.json", mounjaro);
      if (tutor) await writeJson("tutor.json", tutor);
      if (car) await writeJson("car.json", car);
      res.json({ status: "OK" });
    } catch (err) {
      res.status(500).json({ error: "Failed to save data" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
