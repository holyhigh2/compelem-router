import { readdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"

const root = path.resolve("dist")

async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await walk(file)
    } else if (entry.name.endsWith(".d.ts")) {
      const source = await readFile(file, "utf8")
      const target = file.replace(/\.d\.ts$/, ".d.cts")
      const content = source.replace(/(from\s+['"])(\.[^'"]+)\.js(['"])/g, "$1$2.cjs$3")
      await writeFile(target, content)
    }
  }
}

await walk(root)
