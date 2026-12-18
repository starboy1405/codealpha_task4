const crypto = require('crypto');

function generateCode(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length];
  }
  return result;
}

function formatMeetingCode(raw) {
  const clean = (raw || generateCode(9)).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 9) {
    return `${clean.slice(0, 3)}-${clean.slice(3, 6)}-${clean.slice(6, 9)}`;
  }
  return clean;
}

function sanitizeUser(row) {
  if (!row) return null;
  const { password_hash, reset_token, reset_token_expires, ...safe } = row;
  return safe;
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function isValidUsername(username) {
  return typeof username === 'string' && /^[a-zA-Z0-9_.-]{3,30}$/.test(username.trim());
}

module.exports = {
  generateCode,
  formatMeetingCode,
  sanitizeUser,
  isValidEmail,
  isValidUsername
};
