/**
 * The script the office pastes into its own routine spreadsheet (Extensions, Apps Script). It reads and writes
 * that one spreadsheet only, and knows one address: this website. It cannot change the routine by itself; it
 * sends the tab, and somebody presses "use" on the website. Free.
 */
/** What both spreadsheets share: a word to the person, a tab filled with text, and boxes coloured with a note. */
export const SHEET_TOOLS=`var SIGN = '\\u26A0 ';
function say_(text) { SpreadsheetApp.getActive().toast(text, T.menu, 12); }
function fill_(tab, rows) {
  var wide = rows.reduce(function (most, row) { return Math.max(most, row.length); }, 1);
  if (tab.getMaxRows() < rows.length) tab.insertRowsAfter(tab.getMaxRows(), rows.length - tab.getMaxRows());
  if (tab.getMaxColumns() < wide) tab.insertColumnsAfter(tab.getMaxColumns(), wide - tab.getMaxColumns());
  tab.getRange(1, 1, tab.getMaxRows(), tab.getMaxColumns()).setNumberFormat('@');
  if (rows.length) tab.getRange(1, 1, rows.length, wide).setValues(rows);
}
// A box gets its own colour back when it is corrected.
function paint_(tab, marks) {
  var range = tab.getDataRange(), notes = range.getNotes(), old = [], red = [], yellow = [], byCell = {};
  var store = PropertiesService.getDocumentProperties(), key = 'colour:' + tab.getSheetId(), colours = JSON.parse(store.getProperty(key) || '{}');
  notes.forEach(function (line, row) { line.forEach(function (note, col) { if (note.indexOf(SIGN) === 0) old.push(tab.getRange(row + 1, col + 1).getA1Notation()); }); });
  if (old.length) tab.getRangeList(old).setBackground(null).clearNote();
  old.forEach(function (name) { if (colours[name]) tab.getRange(name).setBackground(colours[name]); });
  colours = {};
  marks.forEach(function (mark) {
    var box = tab.getRange(mark.row + 1, mark.col + 1), name = box.getA1Notation(), colour;
    if (!byCell[name]) {
      byCell[name] = []; (mark.kind === 'clash' ? red : yellow).push(name);
      colour = box.getBackground();
      if (colour && colour !== '#ffffff') colours[name] = colour;
    }
    byCell[name].push(SIGN + mark.note);
  });
  try { store.setProperty(key, JSON.stringify(colours)); } catch (error) { console.error(error); }
  if (red.length) tab.getRangeList(red).setBackground('#f4b6b6');
  if (yellow.length) tab.getRangeList(yellow).setBackground('#ffe08a');
  Object.keys(byCell).forEach(function (name) { tab.getRange(name).setNote(byCell[name].join('\\n')); });
}
`;
export interface SheetWords{menu:string;fetch:string;check:string;send:string;tab:string;names:string;old:string;fetched:string;clean:string;found:string;sent:string;sentErrors:string;failed:string;token:string;noTab:string;
  head:[string,string,string,string,string,string]}

export const sheetScript=({token,url,locale,words}:{token:string;url:string;locale:string;words:SheetWords})=>`/** @OnlyCurrentDoc */
var TOKEN = ${JSON.stringify(token)};
var SITE = ${JSON.stringify(url)};
var LANG = ${JSON.stringify(locale)};
var T = ${JSON.stringify(words,null,2)};
${SHEET_TOOLS}
// Press Run once on this function: Google asks for permission for this one spreadsheet.
function start() {
  ScriptApp.getProjectTriggers().forEach(function (one) { ScriptApp.deleteTrigger(one); });
  var book = SpreadsheetApp.getActive();
  ScriptApp.newTrigger('changed').forSpreadsheet(book).onEdit().create();
  try { onOpen(); } catch (error) { /* the menu comes when the spreadsheet is opened again */ }
  if (!book.getSheetByName(T.tab)) fetchRoutine();
}
function onOpen() {
  SpreadsheetApp.getUi().createMenu(T.menu)
    .addItem(T.check, 'checkRoutine').addItem(T.send, 'sendRoutine').addSeparator().addItem(T.fetch, 'fetchRoutine').addToUi();
}
function values_(name) {
  var tab = SpreadsheetApp.getActive().getSheetByName(name);
  return tab ? tab.getDataRange().getDisplayValues() : [];
}
function ask_(action) {
  var answer = UrlFetchApp.fetch(SITE, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ token: TOKEN, action: action, locale: LANG, grid: action === 'start' ? [] : values_(T.tab), names: values_(T.names) })
  });
  var code = answer.getResponseCode();
  if (code === 401) throw new Error(T.token);
  if (code !== 200) throw new Error(T.failed);
  return JSON.parse(answer.getContentText());
}
function names_(rows) {
  var book = SpreadsheetApp.getActive(), tab = book.getSheetByName(T.names) || book.insertSheet(T.names, book.getNumSheets());
  tab.clearContents();
  fill_(tab, [[T.head[0], T.head[1], T.head[2], '', T.head[3], T.head[4], T.head[5]]].concat(rows));
  tab.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#e8eef7');
  tab.getRange(1, 3, tab.getMaxRows(), 1).setFontColor('#9aa5b1');
  tab.setFrozenRows(1);
}
// A new tab with the routine the website has now. The tab you had is kept under another name.
function fetchRoutine() {
  try {
    var book = SpreadsheetApp.getActive(), made = ask_('start'), old = book.getSheetByName(T.tab);
    if (old) old.setName(T.old + ' ' + Utilities.formatDate(new Date(), 'Asia/Dhaka', 'yyyy-MM-dd HH:mm:ss'));
    var tab = book.insertSheet(T.tab, 0);
    fill_(tab, made.grid);
    tab.getRange(1, 1, tab.getMaxRows(), tab.getMaxColumns()).setHorizontalAlignment('center').setVerticalAlignment('middle').setWrap(true);
    tab.setColumnWidths(1, tab.getMaxColumns(), 105);
    made.frames.forEach(function (frame) {
      var row = frame.row + 1, col = frame.col + 1;
      tab.getRange(row, col, 10, frame.cols).setBorder(true, true, true, true, true, true, '#b8c2cc', SpreadsheetApp.BorderStyle.SOLID);
      tab.getRange(row, col, 1, frame.cols).merge().setFontWeight('bold').setFontSize(12).setBackground('#0b2545').setFontColor('#ffffff');
      tab.getRange(row + 2, col, 1, frame.cols).setFontWeight('bold').setBackground('#e8eef7');
      tab.getRange(row + 1, col, 9, 1).setFontWeight('bold');
      if (col > 1) tab.setColumnWidth(col - 1, 24);
    });
    names_(made.names);
    book.setActiveSheet(tab);
    say_(T.fetched);
  } catch (error) { say_(String(error.message || error)); }
}
// After every change: a teacher in two classes at once turns red, a name nobody knows turns yellow.
function changed(event) {
  var name = event && event.range ? event.range.getSheet().getName() : '';
  if (name !== T.tab && name !== T.names) return;
  var store = PropertiesService.getDocumentProperties(), mine = Utilities.getUuid(), lock = LockService.getDocumentLock();
  store.setProperty('last', mine);
  if (!lock.tryLock(25000)) return;
  try { if (store.getProperty('last') === mine && SpreadsheetApp.getActive().getSheetByName(T.tab)) paint_(SpreadsheetApp.getActive().getSheetByName(T.tab), ask_('check').marks); }
  catch (error) { console.error(error); }
  finally { lock.releaseLock(); }
}
function run_(action) {
  try {
    if (!SpreadsheetApp.getActive().getSheetByName(T.tab)) return say_(T.noTab);
    var answer = ask_(action);
    paint_(SpreadsheetApp.getActive().getSheetByName(T.tab), answer.marks);
    names_(answer.names);
    if (action === 'check') return say_(answer.marks.length ? T.found.replace('{count}', answer.marks.length) : T.clean);
    var box = HtmlService.createHtmlOutput('<p style="font:15px sans-serif">' + (answer.errors ? T.sentErrors : T.sent) + '</p><p style="font:15px sans-serif"><a target="_blank" href="' + answer.url + '">' + answer.url + '</a></p>').setWidth(460).setHeight(170);
    SpreadsheetApp.getUi().showModalDialog(box, T.menu);
  } catch (error) { say_(String(error.message || error)); }
}
function checkRoutine() { run_('check'); }
function sendRoutine() { run_('send'); }
`;
