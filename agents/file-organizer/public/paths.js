// Takes paths apart. They are always relative to the folder being organized, such as
// "Bills/march.pdf".

export function fileName(path) {
  return path.slice(path.lastIndexOf('/') + 1);
}

// Empty for a file that lies loose in the main folder.
export function topFolder(path) {
  return path.includes('/') ? path.slice(0, path.indexOf('/')) : '';
}

// The AI may write the same path as "./Bills/" or "Bills".
export function cleanPath(path) {
  return String(path ?? '')
    .replace(/^(\.\/)+/, '')
    .replace(/\/+$/, '');
}
