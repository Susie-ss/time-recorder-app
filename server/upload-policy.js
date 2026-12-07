const path = require('path');

const MAX_FILE_SIZE = 20 * 1024 * 1024;

// Block HTML/SVG/JS and other executable types to avoid stored XSS on the upload origin.
const ALLOWED_EXTS = new Set([
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.bmp',
  '.pdf', '.doc', '.docx', '.txt', '.pages', '.rtf', '.csv', '.xls', '.xlsx', '.ppt', '.pptx',
  '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.webm',
  '.mp4', '.mov', '.m4v',
  '.zip'
]);

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) {
    const err = new Error('不支持的文件类型');
    err.status = 400;
    return cb(err);
  }
  cb(null, true);
}

module.exports = { fileFilter, MAX_FILE_SIZE };
