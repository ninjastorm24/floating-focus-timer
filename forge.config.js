module.exports = {
  packagerConfig: {
    asar: true,
    ignore: [
      /^\/\.github(?:\/|$)/,
      /^\/brinstorm(?:\/|$)/,
      /^\/out(?:\/|$)/,
      /^\/plan(?:\/|$)/,
      /^\/src\/(?!renderer(?:\/|$))/,
      /^\/src\/renderer\/index\.ts$/,
      /^\/(?:tests|dist\/tests)(?:\/|$)/,
      /\.(?:md|png)$/,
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
      },
    },
  ],
};
