/** The owner's own script, run against a pretend Google Drive that keeps everything in memory. */
import { createServer } from 'node:http';
import vm from 'node:vm';
import { driveScript } from '../src/lib/cloud/drive-script';

type File = { id: string; name: string; bytes: Buffer; folder: string; trashed: boolean };
export function fakeDrive(token: string) {
  const files = new Map<string, File>(); let folder = 0, next = 0;
  const once = <T,>(value: T | null) => ({ hasNext: () => value !== null, next: () => { const v = value; value = null; return v!; } });
  const home = { getId: () => 'home', getName: () => 'Diction Backup', createFile: (blob: { bytes: Buffer; name: string }) => { const id = `file${++next}`; files.set(id, { id, name: blob.name, bytes: blob.bytes, folder: 'home', trashed: false }); return handle(id); } };
  const handle = (id: string) => { const file = files.get(id); if (!file) throw Error('no such file'); return { getId: () => id, getParents: () => once({ getId: () => file.folder }), getBlob: () => ({ getBytes: () => file.bytes }), setTrashed: () => { file.trashed = true; files.delete(id); } }; };
  const context = vm.createContext({
    DriveApp: { getFoldersByName: () => once(folder ? home : null), createFolder: () => { folder++; return home; }, getFileById: handle, getStorageUsed: () => 1, getStorageLimit: () => 2 },
    Utilities: { base64Decode: (text: string) => Buffer.from(text, 'base64'), base64Encode: (bytes: Buffer) => bytes.toString('base64'), newBlob: (bytes: Buffer, _: string, name: string) => ({ bytes, name }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text: string) => ({ text, setMimeType() { return this; } }) },
    Logger: { log: () => {} },
  });
  const load = (secret: string) => vm.runInContext(driveScript(secret), context);
  load(token);
  const post = (body: string): string => { (context as { __e?: unknown }).__e = { postData: { contents: body } }; return (vm.runInContext('doPost(__e)', context) as { text: string }).text; };
  return { files, load, post, down: false, folders: () => folder };
}
export async function serveDrive(drive: ReturnType<typeof fakeDrive>) {
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk)).on('end', () => {
      if (drive.down) { response.writeHead(200, { 'Content-Type': 'text/html' }).end('<html>Sign in</html>'); return; }
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(drive.post(Buffer.concat(chunks).toString()));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${(server.address() as { port: number }).port}/exec`, close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }) };
}
