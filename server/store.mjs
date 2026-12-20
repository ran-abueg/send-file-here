import { mkdir, readdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';

export const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function createStore(dataDir, retentionHours = 24) {
  const root = path.resolve(dataDir);
  const jobsDir = path.join(root, 'jobs');
  const stagingDir = path.join(root, 'staging');
  const jobs = new Map();
  await mkdir(jobsDir, { recursive: true });
  await mkdir(stagingDir, { recursive: true });

  // Only application-owned UUID directories can be removed.
  async function removeDirectory(parent, id) {
    if (!ID_PATTERN.test(id)) throw new Error('Invalid submission ID');
    const target = path.resolve(parent, id);
    if (path.dirname(target) !== parent || !target.startsWith(root + path.sep)) {
      throw new Error('Invalid data path');
    }
    await rm(target, { recursive: true, force: true });
  }

  for (const entry of await readdir(stagingDir, { withFileTypes: true })) {
    if (entry.isDirectory() && ID_PATTERN.test(entry.name)) await removeDirectory(stagingDir, entry.name);
  }
  for (const entry of await readdir(jobsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !ID_PATTERN.test(entry.name)) continue;
    try {
      const job = JSON.parse(await readFile(path.join(jobsDir, entry.name, 'job.json'), 'utf8'));
      if (job.id === entry.name && Array.isArray(job.files) && Number.isFinite(Date.parse(job.createdAt))) jobs.set(job.id, job);
    } catch {
      console.warn('An unreadable submission was left untouched in the data folder.');
    }
  }

  const store = {
    retentionHours,
    get: (id) => jobs.get(id),
    list: () => [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    size: () => [...jobs.values()].reduce((sum, job) => sum + job.files.reduce((n, file) => n + file.size, 0), 0),
    async stage(id) {
      if (!ID_PATTERN.test(id)) throw new Error('Invalid submission ID');
      const dir = path.join(stagingDir, id);
      await mkdir(dir);
      return dir;
    },
    discard: (id) => removeDirectory(stagingDir, id),
    async commit(job) {
      await writeFile(path.join(stagingDir, job.id, 'job.json'), JSON.stringify(job), { flag: 'wx' });
      await rename(path.join(stagingDir, job.id), path.join(jobsDir, job.id));
      jobs.set(job.id, job);
      return job;
    },
    async update(id, status) {
      const job = jobs.get(id);
      if (!job) return undefined;
      const next = { ...job, status };
      const dir = path.join(jobsDir, id);
      await writeFile(path.join(dir, 'job.json.tmp'), JSON.stringify(next));
      await rename(path.join(dir, 'job.json.tmp'), path.join(dir, 'job.json'));
      jobs.set(id, next);
      return next;
    },
    async delete(id) {
      await removeDirectory(jobsDir, id);
      jobs.delete(id);
    },
    filePath(id, fileId) {
      const file = jobs.get(id)?.files.find((item) => item.id === fileId);
      if (!file || !ID_PATTERN.test(id) || !ID_PATTERN.test(file.id)) return undefined;
      return { file, path: path.join(jobsDir, id, file.id) };
    },
    async cleanup(now = Date.now()) {
      for (const job of jobs.values()) {
        if (now - Date.parse(job.createdAt) >= retentionHours * 60 * 60 * 1000) await store.delete(job.id);
      }
    },
  };
  await store.cleanup();
  return store;
}
