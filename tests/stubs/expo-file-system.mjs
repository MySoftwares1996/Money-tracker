// Stand-in for the newer expo-file-system API (File, Directory); tests inject their own pickers and file operations.
export class File { constructor(...parts) { this.uri = parts.join('/'); } }
export class Directory {
  constructor(...parts) { this.uri = parts.join('/'); }
  static async pickDirectoryAsync() { throw new Error('No folder picker in tests'); }
}
export const FileMode = { ReadOnly: 'r', WriteOnly: 'w', ReadWrite: 'rw' };
export default { File, Directory, FileMode };
