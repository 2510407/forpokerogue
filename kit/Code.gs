// Experimental. Deploy with access restricted to yourself.
const PACK_FOLDER_ID = 'PASTE_FOLDER_ID_HERE';
function folder_() {
  if (PACK_FOLDER_ID === 'PASTE_FOLDER_ID_HERE') throw new Error('PACK_FOLDER_ID에 Drive 폴더 ID를 입력하세요.');
  return DriveApp.getFolderById(PACK_FOLDER_ID);
}
function read_(name) {
  const files = folder_().getFilesByName(name);
  if (!files.hasNext()) throw new Error('파일 없음: ' + name);
  const file = files.next();
  if (files.hasNext()) throw new Error('중복 파일: ' + name);
  return file.getBlob().getDataAsString('UTF-8');
}
function getManifest() { return read_('manifest.json'); }
function getPack(n) {
  if (!Number.isInteger(n) || n < 0 || n > 99999) throw new Error('잘못된 팩 번호');
  return read_('pack-' + String(n).padStart(5, '0') + '.txt');
}
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('PokéRogue GAS').addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover');
}
