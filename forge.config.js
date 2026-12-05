const { join } = require('node:path');

const windowsIcon = join(__dirname, 'assets', 'icons', 'app.ico');
const macIcon = join(__dirname, 'assets', 'icons', 'app.icns');

module.exports = {
  packagerConfig: {
    asar: {
      unpack: '**/assets/icons/app-256.png',
    },
    icon: process.platform === 'darwin' ? macIcon : windowsIcon,
    appBundleId: 'com.floatingpomodoro.app',
    appCategoryType: 'public.app-category.productivity',
    win32metadata: {
      CompanyName: 'Floating Pomodoro',
      ProductName: 'Floating Pomodoro',
      FileDescription: 'Floating Pomodoro',
    },
    ignore: [
      /^\/\.agents(?:\/|$)/,
      /^\/\.github(?:\/|$)/,
      /^\/out(?:\/|$)/,
      /^\/plan(?:\/|$)/,
      /^\/scripts(?:\/|$)/,
      /^\/src\/(?!renderer(?:\/|$))/,
      /^\/src\/renderer\/index\.ts$/,
      /^\/(?:tests|dist\/tests)(?:\/|$)/,
      /^\/assets\/(?!(?:mark|logo)\.svg$|chime\.wav$|icons(?:$|\/app-256\.png$))/,
      /\.md$/,
      /^(?!\/assets\/icons\/app-256\.png$).*\.png$/,
      /^\/(?:forge\.config\.js|tsconfig\.json|\.node-version)$/,
    ],
  },
  makers: [
    { name: '@electron-forge/maker-zip', platforms: ['win32', 'darwin'] },
    {
      name: '@electron-forge/maker-dmg',
      platforms: ['darwin'],
      config: {
        icon: macIcon,
        format: 'ULFO',
      },
    },
    {
      name: '@electron-forge/maker-squirrel',
      platforms: ['win32'],
      config: {
        name: 'FloatingPomodoro',
        authors: 'Floating Pomodoro contributors',
        noMsi: true,
        iconUrl: 'https://raw.githubusercontent.com/ninjastorm24/floating-focus-timer/main/assets/icons/app.ico',
        setupIcon: windowsIcon,
      },
    },
  ],
};
