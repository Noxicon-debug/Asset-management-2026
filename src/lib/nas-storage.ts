import { mkdir, realpath } from 'fs/promises';
import path from 'path';
import { ProjectAssetType } from '@/lib/project-types';

const DEFAULT_NAS_ROOT = '/mnt/hybrid-nas/projects';

export const getNasRootPath = (settingsRootPath?: string | null) => {
  const source = settingsRootPath || process.env.NAS_ROOT_PATH || DEFAULT_NAS_ROOT;
  return path.resolve(source);
};

export const normalizeNasRelativePath = (input: string) => {
  const raw = input.trim().replace(/\\/g, '/');
  if (!raw) throw new Error('nasRelativePath is required');
  if (raw.startsWith('/') || /[:\u0000-\u001f]/.test(raw)) {
    throw new Error('nasRelativePath must be relative');
  }
  const normalized = path.posix.normalize(raw);
  if (normalized.startsWith('../') || normalized === '..' || normalized.includes('/../')) {
    throw new Error('Path traversal is not allowed');
  }
  return normalized;
};

export const resolveExistingNasPath = async (rootPath: string, relativePath: string) => {
  const { absolutePath, safeRelative } = resolveWithinNasRoot(rootPath, relativePath);
  const [realRoot, realTarget] = await Promise.all([realpath(rootPath), realpath(absolutePath)]);
  const relative = path.relative(realRoot, realTarget);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('Path resolves outside configured NAS root');
  }
  return { absolutePath: realTarget, safeRelative };
};

export const resolveWithinNasRoot = (rootPath: string, relativePath: string) => {
  const safeRelative = normalizeNasRelativePath(relativePath);
  const absolutePath = path.resolve(rootPath, safeRelative);
  const normalizedRoot = path.resolve(rootPath);
  if (absolutePath !== normalizedRoot && !absolutePath.startsWith(`${normalizedRoot}${path.sep}`)) {
    throw new Error('Path resolves outside configured NAS root');
  }
  return { absolutePath, safeRelative };
};

const folderByAssetType: Record<ProjectAssetType, string> = {
  raw: 'raw',
  select: 'selects',
  edit: 'edits',
  final: 'delivery',
  doc: 'docs',
  preview: 'docs',
};

export const getNasFolderForAssetType = (assetType: ProjectAssetType) => folderByAssetType[assetType];

export const ensureProjectNasTree = async (options: {
  rootPath: string;
  projectCode: string;
  createdAt?: Date | null;
}) => {
  const createdAt = options.createdAt || new Date();
  const year = String(createdAt.getUTCFullYear());
  const baseRelative = path.posix.join(year, options.projectCode);
  const folders = ['raw', 'selects', 'edits', 'delivery', 'docs'];

  for (const folder of folders) {
    const rel = path.posix.join(baseRelative, folder);
    const { absolutePath } = resolveWithinNasRoot(options.rootPath, rel);
    await mkdir(absolutePath, { recursive: true });
  }

  return {
    year,
    baseRelative,
    folders: {
      raw: path.posix.join(baseRelative, 'raw'),
      selects: path.posix.join(baseRelative, 'selects'),
      edits: path.posix.join(baseRelative, 'edits'),
      delivery: path.posix.join(baseRelative, 'delivery'),
      docs: path.posix.join(baseRelative, 'docs'),
    },
  };
};
