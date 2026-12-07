// Vercel Serverless Function entry point — the only function in /api.
// All server code lives in /server so Vercel does not turn every file into a function.
const app = require('../server/app');
module.exports = (req, res) => app(req, res);
