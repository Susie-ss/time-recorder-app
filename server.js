const app = require('./server/app');
const { startMaintenance } = require('./server/maintenance');

const PORT = process.env.PORT || 3002;

app.listen(PORT, () => {
  startMaintenance();
  console.log(`🕰️  时光留声机 API 运行在 http://localhost:${PORT}`);
});
