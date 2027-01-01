import {SHEET_TOOLS} from '@/lib/routine/sheet-script';
/**
 * The script the office pastes into the spreadsheet where it makes the exam routine, a tab for each month. It
 * works on the tab that is open, changes no tab by itself except the colours and notes of its own marks, and
 * sends; somebody presses "use" on the website.
 */
export interface ExamSheetWords{menu:string;fetch:string;check:string;send:string;askMonth:string;badMonth:string;old:string;ready:string;fetched:string;clean:string;found:string;sent:string;sentErrors:string;failed:string;token:string}

export const examSheetScript=({token,url,locale,words}:{token:string;url:string;locale:string;words:ExamSheetWords})=>`/** @OnlyCurrentDoc */
var TOKEN = ${JSON.stringify(token)};
var SITE = ${JSON.stringify(url)};
var LANG = ${JSON.stringify(locale)};
var T = ${JSON.stringify(words,null,2)};
${SHEET_TOOLS}
// Press Run once on this function: Google asks for permission for this one spreadsheet.
function start() {
  ScriptApp.getProjectTriggers().forEach(function (one) { ScriptApp.deleteTrigger(one); });
  ScriptApp.newTrigger('changed').forSpreadsheet(SpreadsheetApp.getActive()).onEdit().create();
  try { onOpen(); } catch (error) { /* the menu comes when the spreadsheet is opened again */ }
  say_(T.ready);
}
function onOpen() {
  SpreadsheetApp.getUi().createMenu(T.menu)
    .addItem(T.check, 'checkMonth').addItem(T.send, 'sendMonth').addSeparator().addItem(T.fetch, 'fetchMonth').addToUi();
}
function ask_(action, tab, month) {
  var grid = tab ? tab.getDataRange().getDisplayValues().map(function (row) { return row.map(function (text) { return text.slice(0, 1300); }); }) : [];
  var answer = UrlFetchApp.fetch(SITE, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ token: TOKEN, action: action, locale: LANG, month: month || '', grid: grid })
  });
  var code = answer.getResponseCode();
  if (code === 401) throw new Error(T.token);
  if (code === 422) throw new Error(T.badMonth);
  if (code !== 200) throw new Error(T.failed);
  return JSON.parse(answer.getContentText());
}
// Only a tab that came from the website or was checked once is looked at after every change; the old months are left alone.
function watch_(tab) { PropertiesService.getDocumentProperties().setProperty('tab:' + tab.getSheetId(), '1'); }
// A new tab for a month. A tab that has this name already is kept under another one.
function fetchMonth() {
  try {
    var ui = SpreadsheetApp.getUi(), box = ui.prompt(T.menu, T.askMonth, ui.ButtonSet.OK_CANCEL);
    if (box.getSelectedButton() !== ui.Button.OK) return;
    var book = SpreadsheetApp.getActive(), made = ask_('start', null, box.getResponseText().slice(0, 40)), had = book.getSheetByName(made.title);
    if (had) had.setName(made.title + ' ' + T.old + ' ' + Utilities.formatDate(new Date(), 'Asia/Dhaka', 'yyyy-MM-dd HH:mm:ss'));
    var tab = book.insertSheet(made.title, 0);
    fill_(tab, made.grid);
    tab.getRange(1, 1, tab.getMaxRows(), tab.getMaxColumns()).setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
    made.frames.forEach(function (frame) {
      var row = frame.row + 1, col = frame.col + 1;
      tab.getRange(row, col, frame.rows, 3).setBorder(true, true, true, true, true, true, '#b8c2cc', SpreadsheetApp.BorderStyle.SOLID);
      tab.getRange(row, col, 3, 3).mergeAcross().setFontWeight('bold');
      tab.getRange(row + 2, col, 1, 3).setFontSize(12).setBackground('#0b2545').setFontColor('#ffffff');
      tab.getRange(row + 3, col, 1, 3).setFontWeight('bold').setBackground('#e8eef7');
      tab.setColumnWidth(col, 90).setColumnWidth(col + 1, 130).setColumnWidth(col + 2, 210);
      if (col > 1) tab.setColumnWidth(col - 1, 24);
    });
    watch_(tab);
    book.setActiveSheet(tab);
    say_(T.fetched);
  } catch (error) { say_(String(error.message || error)); }
}
function changed(event) {
  var tab = event && event.range ? event.range.getSheet() : null, store = PropertiesService.getDocumentProperties();
  if (!tab || !store.getProperty('tab:' + tab.getSheetId())) return;
  var mine = Utilities.getUuid(), lock = LockService.getDocumentLock();
  store.setProperty('last', mine);
  if (!lock.tryLock(25000)) return;
  try { if (store.getProperty('last') === mine) paint_(tab, ask_('check', tab).marks); }
  catch (error) { console.error(error); }
  finally { lock.releaseLock(); }
}
function run_(action) {
  try {
    var tab = SpreadsheetApp.getActiveSheet(), answer = ask_(action, tab);
    paint_(tab, answer.marks);
    watch_(tab);
    if (action === 'check') return say_((answer.marks.length ? T.found : T.clean).replace('{count}', answer.marks.length).replace('{exams}', answer.lines).replace('{tables}', answer.tables));
    var box = HtmlService.createHtmlOutput('<p style="font:15px sans-serif">' + (answer.errors ? T.sentErrors : T.sent) + '</p><p style="font:15px sans-serif"><a target="_blank" href="' + answer.url + '">' + answer.url + '</a></p>').setWidth(460).setHeight(170);
    SpreadsheetApp.getUi().showModalDialog(box, T.menu);
  } catch (error) { say_(String(error.message || error)); }
}
function checkMonth() { run_('check'); }
function sendMonth() { run_('send'); }
`;
