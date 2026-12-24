import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const readFileAsBuffer = (filePath) => {

  if (filePath.startsWith("@assets/")) {
    const relativePath = filePath.replace("@assets/", "");
    filePath = path.join(__dirname, "../database/assets", relativePath);
  } else if (!path.isAbsolute(filePath)) {

    filePath = path.join(__dirname, filePath);
  }

  if (!fs.existsSync(filePath)) {
    throw new Error(`File "${filePath}" tidak ditemukan!`);
  }

  return fs.readFileSync(filePath);
};

export { readFileAsBuffer };
