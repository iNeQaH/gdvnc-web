module.exports = {
  apps: [
    {
      name: 'gdvn-web',
      script: '.next/standalone/server.js',
      cwd: '/var/www/gdvnc-web-main',
      instances: 1,
      exec_mode: 'fork',
      node_args: '--max-old-space-size=420',
      max_memory_restart: '480M',
      env: {
        NODE_ENV: 'production',
        PORT: 8088,
        HOSTNAME: '127.0.0.1',
      },
    },
  ],
};
