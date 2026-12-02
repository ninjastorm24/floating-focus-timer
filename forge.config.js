const { join } = require('node:path');

const windowsIcon = join(__dirname, 'assets', 'icons', 'app.ico');

module.exports = {
  packagerConfig: {
    asar: true,
    icon: windowsIcon,
    ignore: [
      /^\/\.agents(?:\/|$)/,
      /^\/\.github(?:\/|$)/,
      /^\/(?:brinstorm|referance)(?:\/|$)/,
      /^\/out(?:\/|$)/,
      /^\/plan(?:\/|$)/,
      /^\/scripts(?:\/|$)/,
      /^\/src\/(?!renderer(?:\/|$))/,
      /^\/src\/renderer\/index\.ts$/,
      /^\/(?:tests|dist\/tests)(?:\/|$)/,
      /^\/assets\/(?!(?:mark|logo)\.svg$|icons(?:$|\/app-256\.png$))/,
      /\.md$/,
      /^(?!\/assets\/icons\/app-256\.png$).*\.png$/,
      /^\/(?:forge\.config\.js|tsconfig\.json|\.node-version)$/,
    ],
  },
  makers: [
    { name: '@electron-forge/maker-zip', platforms: ['win32'] },
    {
      name: '@electron-forge/maker-squirrel',
      platforms: ['win32'],
      config: {
        name: 'FloatingPomodoro',
        authors: 'Floating Pomodoro contributors',
        noMsi: true,
        setupIcon: windowsIcon,
      },
    },
  ],
};
