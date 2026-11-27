import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Builds the reader data from the public-domain Chinese Union Version (traditional)
// USFX file kept in assets-src/. Output is plain text per chapter.
//
// The shelves land outside web/ on purpose: they are uploaded to the private
// Storage bucket and only the Function can read them, so a person who has not
// registered as a member cannot fetch the text from the browser. One shelf per
// category keeps the upload to ten files instead of sixty-six.
//
//   node dev/build-bible.mjs

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(HERE, '..', 'assets-src', 'chi-cuv.usfx.xml');
const OUT = join(HERE, '..', 'assets-src', 'bible-shelves');

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };

function clean(value) {
  return value
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (match) => ENTITIES[match] ?? match)
    .replace(/\s+/g, ' ')
    .trim();
}

const TESTAMENT = (index) => (index < 39 ? 'old' : 'new');

// The source file spells two book titles the way other traditions print them.
// 教會 uses the 和合本 titles, so the reader shows 創世記 and 腓立比書.
const NAME_FIXES = { GEN: '創世記', PHP: '腓立比書' };

// The reader shows a gold short-name badge, the English title and a category chip
// next to every Chinese book name, so the book list can be scanned the way the
// church's own Bible app does it. Order follows the 66 books, so a missing entry
// is caught by the check below instead of silently shipping a blank badge.
const CATEGORIES = ['律法書', '歷史書', '詩歌智慧書', '大先知書', '小先知書',
  '四福音書', '教會歷史', '保羅書信', '普通書信', '啟示錄'];

const BOOK_META = {
  GEN: ['創', 'Genesis', '律法書'],
  EXO: ['出', 'Exodus', '律法書'],
  LEV: ['利', 'Leviticus', '律法書'],
  NUM: ['民', 'Numbers', '律法書'],
  DEU: ['申', 'Deuteronomy', '律法書'],
  JOS: ['書', 'Joshua', '歷史書'],
  JDG: ['士', 'Judges', '歷史書'],
  RUT: ['得', 'Ruth', '歷史書'],
  '1SA': ['撒上', '1 Samuel', '歷史書'],
  '2SA': ['撒下', '2 Samuel', '歷史書'],
  '1KI': ['王上', '1 Kings', '歷史書'],
  '2KI': ['王下', '2 Kings', '歷史書'],
  '1CH': ['代上', '1 Chronicles', '歷史書'],
  '2CH': ['代下', '2 Chronicles', '歷史書'],
  EZR: ['拉', 'Ezra', '歷史書'],
  NEH: ['尼', 'Nehemiah', '歷史書'],
  EST: ['斯', 'Esther', '歷史書'],
  JOB: ['伯', 'Job', '詩歌智慧書'],
  PSA: ['詩', 'Psalms', '詩歌智慧書'],
  PRO: ['箴', 'Proverbs', '詩歌智慧書'],
  ECC: ['傳', 'Ecclesiastes', '詩歌智慧書'],
  SNG: ['歌', 'Song of Songs', '詩歌智慧書'],
  ISA: ['賽', 'Isaiah', '大先知書'],
  JER: ['耶', 'Jeremiah', '大先知書'],
  LAM: ['哀', 'Lamentations', '大先知書'],
  EZK: ['結', 'Ezekiel', '大先知書'],
  DAN: ['但', 'Daniel', '大先知書'],
  HOS: ['何', 'Hosea', '小先知書'],
  JOL: ['珥', 'Joel', '小先知書'],
  AMO: ['摩', 'Amos', '小先知書'],
  OBA: ['俄', 'Obadiah', '小先知書'],
  JON: ['拿', 'Jonah', '小先知書'],
  MIC: ['彌', 'Micah', '小先知書'],
  NAM: ['鴻', 'Nahum', '小先知書'],
  HAB: ['哈', 'Habakkuk', '小先知書'],
  ZEP: ['番', 'Zephaniah', '小先知書'],
  HAG: ['該', 'Haggai', '小先知書'],
  ZEC: ['亞', 'Zechariah', '小先知書'],
  MAL: ['瑪', 'Malachi', '小先知書'],
  MAT: ['太', 'Matthew', '四福音書'],
  MRK: ['可', 'Mark', '四福音書'],
  LUK: ['路', 'Luke', '四福音書'],
  JHN: ['約', 'John', '四福音書'],
  ACT: ['徒', 'Acts', '教會歷史'],
  ROM: ['羅', 'Romans', '保羅書信'],
  '1CO': ['林前', '1 Corinthians', '保羅書信'],
  '2CO': ['林後', '2 Corinthians', '保羅書信'],
  GAL: ['加', 'Galatians', '保羅書信'],
  EPH: ['弗', 'Ephesians', '保羅書信'],
  PHP: ['腓', 'Philippians', '保羅書信'],
  COL: ['西', 'Colossians', '保羅書信'],
  '1TH': ['帖前', '1 Thessalonians', '保羅書信'],
  '2TH': ['帖後', '2 Thessalonians', '保羅書信'],
  '1TI': ['提前', '1 Timothy', '保羅書信'],
  '2TI': ['提後', '2 Timothy', '保羅書信'],
  TIT: ['多', 'Titus', '保羅書信'],
  PHM: ['門', 'Philemon', '保羅書信'],
  HEB: ['來', 'Hebrews', '普通書信'],
  JAS: ['雅', 'James', '普通書信'],
  '1PE': ['彼前', '1 Peter', '普通書信'],
  '2PE': ['彼後', '2 Peter', '普通書信'],
  '1JN': ['約壹', '1 John', '普通書信'],
  '2JN': ['約貳', '2 John', '普通書信'],
  '3JN': ['約參', '3 John', '普通書信'],
  JUD: ['猶', 'Jude', '普通書信'],
  REV: ['啟', 'Revelation', '啟示錄'],
};

function parse(xml) {
  const books = [];
  for (const [, id, body] of xml.matchAll(/<book id="([A-Z0-9]+)">([\s\S]*?)<\/book>/g)) {
    const name = clean((body.match(/<h>([\s\S]*?)<\/h>/) ?? [])[1] ?? '');
    const chapters = [];
    const parts = [...body.matchAll(/<c id="(\d+)"\s*\/?>([\s\S]*?)(?=<c id="\d+"\s*\/?>|$)/g)];
    for (const [, number, text] of parts) {
      const verses = [];
      for (const [, raw, content] of text.matchAll(/<v id="(\d+)"\s*\/?>([\s\S]*?)(?:<ve\s*\/>|<\/ve>)/g)) {
        const at = Number(raw);
        const verse = clean(content);
        if (!verse) continue;
        if (at !== verses.length + 1) {
          throw new Error(`${id} ${number}: 節號不連續（期待 ${verses.length + 1}，實際 ${at}）`);
        }
        verses.push(verse);
      }
      if (!verses.length) throw new Error(`${id} ${number}: 沒有經文`);
      chapters.push(verses);
    }
    if (!name) throw new Error(`${id}: 找不到書名`);
    if (!chapters.length) throw new Error(`${id}: 沒有章`);
    books.push({ id, name: NAME_FIXES[id] ?? name, chapters });
  }
  return books;
}

const books = parse(readFileSync(SOURCE, 'utf8'));

for (const book of books) {
  if (!BOOK_META[book.id]) throw new Error(`${book.id}: 少了徽章、英文名或類別`);
}

const index = {
  // Bump when the text file changes so a stale shelf is never read from the
  // Function's in-memory copy of the index.
  version: 4,
  version_label: '和合本（繁體，公有領域）',
  source: 'Chinese Union Version, traditional — seven1m/open-bibles, Public Domain',
  categories: CATEGORIES,
  total_chapters: books.reduce((sum, book) => sum + book.chapters.length, 0),
  total_verses: books.reduce((sum, book) => sum + book.chapters.reduce((n, c) => n + c.length, 0), 0),
  books: books.map((book, position) => ({
    id: book.id,
    name: book.name,
    order: position + 1,
    testament: TESTAMENT(position),
    badge: BOOK_META[book.id][0],
    en: BOOK_META[book.id][1],
    category: BOOK_META[book.id][2],
    shelf: CATEGORIES.indexOf(BOOK_META[book.id][2]),
    chapters: book.chapters.length,
    verses: book.chapters.reduce((n, c) => n + c.length, 0),
  })),
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'index.json'), `${JSON.stringify(index)}\n`);

const shelves = CATEGORIES.map((category) => ({ category, books: {} }));
for (const book of books) {
  shelves[CATEGORIES.indexOf(BOOK_META[book.id][2])].books[book.id]
    = { id: book.id, name: book.name, chapters: book.chapters };
}
const sizes = shelves.map((shelf, position) => {
  const body = JSON.stringify(shelf);
  writeFileSync(join(OUT, `shelf-${position}.json`), `${body}\n`);
  return body.length;
});

const bytes = books.reduce((sum, book) => sum + JSON.stringify(book).length, 0);
console.log(`books ${books.length}｜章 ${index.total_chapters}｜節 ${index.total_verses}｜約 ${(bytes / 1048576).toFixed(2)} MB`);
for (const [position, size] of sizes.entries()) {
  console.log(`shelf-${position} ${CATEGORIES[position]}｜${(size / 1024).toFixed(0)} KB`);
}
console.log(`-> ${OUT}`);
