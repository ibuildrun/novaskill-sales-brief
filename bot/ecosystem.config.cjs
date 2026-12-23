// PM2: бот работает на хостинге под управлением PM2 (long polling).
module.exports = {
  apps: [
    {
      name: 'novaskill-bot',
      script: 'src/index.js',
      cwd: __dirname,
      time: true,
      max_memory_restart: '300M',
      env: { NODE_ENV: 'production' },
    },
  ],
};
