/**
 * The script the owner pastes into their own Google account (script.google.com). It runs as them, sees only
 * the one folder it makes, and answers only a caller that knows the token. Free: it uses their own 15 GB.
 */
export const DRIVE_FOLDER = 'Diction Backup';
export const DRIVE_URL = /^https:\/\/script\.google\.com\/(?:a\/)?macros\/s\/[\w-]{20,200}\/exec$/;

export const driveScript = (token: string) => `var TOKEN = '${token}';
var FOLDER = '${DRIVE_FOLDER}';

function folder_() {
  var found = DriveApp.getFoldersByName(FOLDER);
  return found.hasNext() ? found.next() : DriveApp.createFolder(FOLDER);
}
function mine_(id) {
  var file = DriveApp.getFileById(id), home = folder_().getId(), up = file.getParents();
  while (up.hasNext()) if (up.next().getId() === home) return file;
  throw new Error('not here');
}
function run_(ask) {
  if (ask.token !== TOKEN) return { ok: false, error: 'token' };
  if (ask.action === 'put') {
    var bytes = Utilities.base64Decode(ask.data);
    var file = folder_().createFile(Utilities.newBlob(bytes, 'application/octet-stream', ask.name));
    return { ok: true, id: file.getId() };
  }
  if (ask.action === 'get') return { ok: true, data: Utilities.base64Encode(mine_(ask.id).getBlob().getBytes()) };
  if (ask.action === 'remove') { mine_(ask.id).setTrashed(true); return { ok: true }; }
  if (ask.action === 'space') return { ok: true, used: DriveApp.getStorageUsed(), limit: DriveApp.getStorageLimit() };
  return { ok: false, error: 'action' };
}
function doPost(e) {
  var answer;
  try { answer = run_(JSON.parse(e.postData.contents)); }
  catch (error) { answer = { ok: false, error: String(error) }; }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}
// Press Run once on this function: Google asks for permission to use your Drive.
function start() { Logger.log('Ready: ' + folder_().getName()); }
`;
