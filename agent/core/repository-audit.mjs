import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export async function walkFiles(root, directory = root, predicate = () => true) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      files.push(...await walkFiles(root, fullPath, predicate));
    } else if (entry.isFile() && predicate(fullPath.slice(root.length + 1).replace(/\\/g, '/'))) {
      files.push(fullPath);
    }
  }
  return files;
}

export async function readRepositoryFiles(root, predicate) {
  const files = await walkFiles(root, root, predicate);
  return Promise.all(files.map(async file => ({
    file: file.slice(root.length + 1).replace(/\\/g, '/'),
    content: await readFile(file, 'utf8')
  })));
}

export async function fileExists(root, file) {
  try {
    await stat(path.join(root, file));
    return true;
  } catch {
    return false;
  }
}
