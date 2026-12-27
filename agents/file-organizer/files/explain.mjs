// Puts an error into words that a person, or the model, can do something with.

const REASONS = {
  EACCES: 'you have no permission to read or move it',
  EPERM: 'it is locked',
  ENAMETOOLONG: 'its name is too long',
  ENOSPC: 'the disk is full',
};

// The system doesn't let this app at a file or folder. That is a problem with one item, not with the
// run.
export const isNoAccess = error => error.code === 'EACCES' || error.code === 'EPERM';

export function explain(error) {
  // Only errors from the file system have a code. Our own already say what is wrong.
  if (!error.code) return error.message;
  return REASONS[error.code] ?? `file system error ${error.code}`;
}
