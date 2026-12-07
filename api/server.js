const app = require('./src/app');
const { startMaintenance } = require('./src/maintenance');

const PORT = process.env.PORT || 3002;

app.listen(PORT, () => {
  startMaintenance();
  console.log(`🕰️  时光留声机 API 运行在 http://localhost:${PORT}`);
});
