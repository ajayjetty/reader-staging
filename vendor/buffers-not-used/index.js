/* global module */
// `buffers@0.1.1` states no licence, so Reader does not install it. It is reached only through exceljs's streaming reader
// (exceljs > unzipper > binary), which Reader does not use: it opens workbooks with `xlsx.load`. The package must exist for
// that import to load. If anything ever called it, this says so instead of misbehaving.
module.exports = function Buffers() {
  throw new Error("exceljs's streaming reader is not available in Reader: it needs a package with no stated licence.");
};
