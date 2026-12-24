'use strict';

const http = require('node:http');
const path = require('node:path');
const { createApp } = require('./app');
const { Store } = require('./store');

const port = Number(process.env.PORT || 3000);
const dataFile = process.env.SPENDWISE_DATA || path.join(__dirname, '..', 'data', 'spendwise.json');

const server = http.createServer(createApp(new Store(dataFile)));
server.listen(port, () => {
  console.log(`SpendWise running at http://localhost:${port} (data: ${dataFile})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
